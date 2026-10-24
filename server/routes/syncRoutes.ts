import { Router, Response } from 'express';
import crypto from 'crypto';
import { db } from '../db/connection';
import { authenticateToken, AuthenticatedRequest, requireRole } from '../middleware/auth';

const router = Router();

export interface SyncOperationPayload {
  operationId: string;
  idempotencyKey: string;
  entityType: 'student' | 'staff' | 'attendance' | 'fee_payment' | 'exam_mark' | 'exam' | 'class';
  action: 'CREATE' | 'UPDATE' | 'DELETE';
  recordId: string;
  expectedVersion?: number;
  clientTimestamp: string;
  payload: any;
}

// =========================================================================
// REAL-TIME SERVER-SENT EVENTS (SSE) CONNECTION REGISTRY
// =========================================================================
interface SseClient {
  id: string;
  institutionId: string;
  userId: string;
  userName: string;
  res: Response;
  connectedAt: string;
}

const sseClients: Map<string, SseClient> = new Map();

/**
 * Broadcast real-time mutation notification to all authorized, connected clients for an institution.
 * Clients will immediately trigger a delta pull and update their local stores.
 */
export function broadcastSyncEvent(institutionId: string, eventData: {
  type: string;
  entityType?: string;
  recordId?: string;
  action?: string;
  version?: number;
  actorId?: string;
  actorName?: string;
  timestamp?: string;
  details?: string;
}): void {
  const payload = `event: sync_event\ndata: ${JSON.stringify({
    ...eventData,
    institutionId,
    timestamp: eventData.timestamp || new Date().toISOString()
  })}\n\n`;

  let sentCount = 0;
  for (const [clientId, client] of sseClients.entries()) {
    if (!client.institutionId || client.institutionId === institutionId) {
      try {
        client.res.write(payload);
        sentCount++;
      } catch (err) {
        sseClients.delete(clientId);
      }
    }
  }

  if (process.env.NODE_ENV !== 'production' && sentCount > 0) {
    console.log(`[SSE Broadcast] Dispatched '${eventData.type}' to ${sentCount} connected clients`);
  }
}

// Keep-alive heartbeat ping every 25 seconds for open SSE connections
setInterval(() => {
  const pingPayload = `: ping ${new Date().toISOString()}\n\n`;
  for (const [clientId, client] of sseClients.entries()) {
    try {
      client.res.write(pingPayload);
    } catch {
      sseClients.delete(clientId);
    }
  }
}, 25000);

// =========================================================================
// 0. SSE REAL-TIME SUBSCRIPTION ENDPOINT
// =========================================================================
router.get('/events', authenticateToken, (req: AuthenticatedRequest, res: Response): void => {
  const user = req.user!;
  const clientId = `sse-${crypto.randomUUID()}`;

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');

  res.write(`event: connected\ndata: ${JSON.stringify({
    status: 'CONNECTED',
    clientId,
    serverTime: new Date().toISOString(),
    institutionId: user.institutionId,
    activeSubscribers: sseClients.size + 1
  })}\n\n`);

  const sseClient: SseClient = {
    id: clientId,
    institutionId: user.institutionId,
    userId: user.id,
    userName: user.fullName,
    res,
    connectedAt: new Date().toISOString()
  };

  sseClients.set(clientId, sseClient);

  req.on('close', () => {
    sseClients.delete(clientId);
  });
});

// =========================================================================
// 1. PUSH BATCH OF OFFLINE OPERATIONS TO AUTHORITATIVE CLOUD
// =========================================================================
router.post('/push', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const operations: SyncOperationPayload[] = req.body.operations;
  const user = req.user!;

  if (!Array.isArray(operations) || operations.length === 0) {
    res.status(400).json({ error: 'Array of operations is required', code: 'INVALID_SYNC_PAYLOAD' });
    return;
  }

  const results = {
    processed: operations.length,
    committed: [] as any[],
    conflicts: [] as any[],
    duplicatesSkipped: [] as string[],
    rejected: [] as any[]
  };

  const state = db.getLocalState();

  try {
    for (const op of operations) {
      // Step A: Idempotency Verification
      let alreadyCommitted = false;
      let existingServerVersion = 1;

      if (db.engine === 'PostgreSQL') {
        try {
          const existingOps = await db.query(
            'SELECT server_version, status FROM sync_operations_log WHERE idempotency_key = $1 LIMIT 1',
            [op.idempotencyKey]
          );
          if (existingOps.length > 0) {
            alreadyCommitted = true;
            existingServerVersion = existingOps[0].server_version || 1;
          }
        } catch (e: any) {
          console.warn('[Sync Push] PostgreSQL idempotency check error:', e.message);
        }
      }

      if (!alreadyCommitted) {
        const localOp = state.sync_operations_log.find(
          (log: any) => log.idempotency_key === op.idempotencyKey
        );
        if (localOp) {
          alreadyCommitted = true;
          existingServerVersion = localOp.server_version || 1;
        }
      }

      if (alreadyCommitted) {
        results.duplicatesSkipped.push(op.idempotencyKey);
        results.committed.push({
          operationId: op.operationId,
          recordId: op.recordId,
          status: 'ALREADY_COMMITTED',
          version: existingServerVersion
        });
        continue;
      }

      // Step B: Role-Based Access Control Verification per entity type
      const isSuperAdminOrAdmin = user.role === 'Super Admin' || user.role === 'Admin' || user.role === 'Principal';
      if (op.entityType === 'fee_payment') {
        const canManageFees = isSuperAdminOrAdmin || user.role === 'Accountant' || user.role === 'Cashier';
        if (!canManageFees) {
          results.rejected.push({
            operationId: op.operationId,
            reason: `Role '${user.role}' lacks financial ledger authorization to submit fee payments.`
          });
          continue;
        }
      } else if (op.entityType === 'attendance') {
        const canMarkAttendance = isSuperAdminOrAdmin || user.role === 'Teacher';
        if (!canMarkAttendance) {
          results.rejected.push({
            operationId: op.operationId,
            reason: `Role '${user.role}' lacks permissions to record attendance.`
          });
          continue;
        }
      } else if (op.entityType === 'student' && (op.action === 'CREATE' || op.action === 'DELETE')) {
        if (!isSuperAdminOrAdmin) {
          results.rejected.push({
            operationId: op.operationId,
            reason: `Role '${user.role}' lacks admissions/student lifecycle management rights.`
          });
          continue;
        }
      } else if (op.entityType === 'staff' && (op.action === 'CREATE' || op.action === 'DELETE')) {
        if (!isSuperAdminOrAdmin) {
          results.rejected.push({
            operationId: op.operationId,
            reason: `Role '${user.role}' lacks staff management permissions.`
          });
          continue;
        }
      } else if (op.entityType === 'class' && (op.action === 'CREATE' || op.action === 'DELETE')) {
        if (!isSuperAdminOrAdmin) {
          results.rejected.push({
            operationId: op.operationId,
            reason: `Role '${user.role}' lacks class configuration rights.`
          });
          continue;
        }
      } else if ((op.entityType === 'exam' || op.entityType === 'exam_mark') && op.action === 'CREATE') {
        const canManageExams = isSuperAdminOrAdmin || user.role === 'Teacher';
        if (!canManageExams) {
          results.rejected.push({
            operationId: op.operationId,
            reason: `Role '${user.role}' lacks exam/marks entry permissions.`
          });
          continue;
        }
      }

      // Step C: Conflict Resolution & Entity Processing
      let isConflict = false;
      let conflictReason = '';
      let existingRecord: any = null;

      if (db.engine === 'PostgreSQL') {
        try {
          let tableName = '';
          if (op.entityType === 'student') tableName = 'students';
          else if (op.entityType === 'staff') tableName = 'staff';
          else if (op.entityType === 'attendance') tableName = 'student_attendance';
          else if (op.entityType === 'fee_payment') tableName = 'fee_payments';
          else if (op.entityType === 'class') tableName = 'classes';
          else if (op.entityType === 'exam') tableName = 'exams';
          else if (op.entityType === 'exam_mark') tableName = 'exam_marks';

          if (tableName) {
            const rows = await db.query(`SELECT * FROM ${tableName} WHERE id = $1 AND institution_id = $2 LIMIT 1`, [op.recordId, user.institutionId]);
            if (rows.length > 0) {
              existingRecord = rows[0];
            }
          }
        } catch (e: any) {
          console.warn('[Sync Push] Conflict lookup error:', e.message);
        }
      }

      if (!existingRecord) {
        let localCollection: any[] = [];
        if (op.entityType === 'student') localCollection = state.students;
        else if (op.entityType === 'staff') localCollection = state.staff;
        else if (op.entityType === 'attendance') localCollection = state.student_attendance;
        else if (op.entityType === 'fee_payment') localCollection = state.fee_payments;
        else if (op.entityType === 'class') localCollection = state.classes;
        else if (op.entityType === 'exam') localCollection = state.exams;
        else if (op.entityType === 'exam_mark') localCollection = state.exam_marks;
        existingRecord = localCollection.find(
          (item: any) => item.id === op.recordId && (!item.institution_id || item.institution_id === user.institutionId)
        );
      }

      // Conflict Policy: Financial records are IMMUTABLE events
      if (op.entityType === 'fee_payment' && op.action === 'UPDATE' && existingRecord) {
        isConflict = true;
        conflictReason = 'Financial Ledger Integrity: Fee payment receipts are immutable and cannot be overwritten directly. Use reversal or adjustment voucher.';
      }

      // Conflict Policy: Attendance concurrent edits
      if (op.entityType === 'attendance' && existingRecord && op.action === 'UPDATE') {
        if (existingRecord.status !== op.payload.status && (existingRecord.version || 1) > (op.expectedVersion || 1)) {
          isConflict = true;
          conflictReason = `Concurrent Attendance Edit: Cloud attendance already marked as '${existingRecord.status}' at version ${existingRecord.version}.`;
        }
      }

      // Conflict Policy: Optimistic Concurrency Version Lock
      if (existingRecord && op.expectedVersion && (existingRecord.version || 1) > op.expectedVersion) {
        isConflict = true;
        conflictReason = `Version Mismatch: Server record is version ${existingRecord.version || 1}, but client expected version ${op.expectedVersion}.`;
      }

      // Quarantine Conflict if detected
      if (isConflict) {
        const conflictId = `conflict-${crypto.randomUUID()}`;
        const conflictRecord = {
          id: conflictId,
          institution_id: user.institutionId,
          operation_id: op.operationId,
          entity_type: op.entityType,
          record_id: op.recordId,
          local_version: op.payload,
          server_version: existingRecord,
          conflict_reason: conflictReason,
          resolution_status: 'PENDING',
          created_at: new Date().toISOString()
        };

        if (db.engine === 'PostgreSQL') {
          try {
            await db.query(`
              INSERT INTO sync_conflicts (
                id, institution_id, operation_id, entity_type, record_id,
                local_version, server_version, conflict_reason, resolution_status, created_at
              ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW())
              ON CONFLICT (id) DO NOTHING
            `, [
              conflictId, user.institutionId, op.operationId, op.entityType, op.recordId,
              JSON.stringify(op.payload || {}), JSON.stringify(existingRecord || {}),
              conflictReason, 'PENDING'
            ]);
          } catch (cErr: any) {
            console.warn('[Sync Push] PostgreSQL conflict insert error:', cErr.message);
          }
        }

        state.sync_conflicts.push(conflictRecord);
        results.conflicts.push({
          conflictId,
          operationId: op.operationId,
          recordId: op.recordId,
          reason: conflictReason
        });
        continue;
      }

      // Step D: Apply Mutation Safely to Authoritative PostgreSQL & Local Store
      let serverVersion = (existingRecord?.version || 0) + 1;
      let pgMutationSuccess = true;
      let pgErrorMessage = '';

      if (db.engine === 'PostgreSQL') {
        try {
          if (op.entityType === 'student') {
            const s = op.payload || {};
            await db.query(`
              INSERT INTO students (
                id, institution_id, admission_no, roll_no, first_name, last_name,
                class_grade, section, gender, dob, parent_phone, fee_balance, version, created_at, updated_at
              ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, NOW(), NOW())
              ON CONFLICT (id) DO UPDATE SET
                first_name = EXCLUDED.first_name,
                last_name = EXCLUDED.last_name,
                class_grade = EXCLUDED.class_grade,
                section = EXCLUDED.section,
                fee_balance = EXCLUDED.fee_balance,
                version = students.version + 1,
                updated_at = NOW()
              WHERE students.institution_id = EXCLUDED.institution_id
            `, [
              op.recordId, user.institutionId,
              s.admission_no || s.admissionNo || s.studentId || `TV-${op.recordId.slice(-6)}`,
              s.roll_no || s.rollNo || '',
              s.first_name || s.firstName || 'Student',
              s.last_name || s.lastName || 'Scholar',
              s.class_grade || s.classGrade || '10',
              s.section || 'A',
              s.gender || 'Other',
              s.dob || '2012-05-15',
              s.parent_phone || s.parentPhone || '+91 98765 00000',
              Number(s.fee_balance || s.feeBalance || 0),
              serverVersion
            ]);
          } else if (op.entityType === 'staff') {
            // REPAIRED: Staff Mutation Branch
            const st = op.payload || {};
            await db.query(`
              INSERT INTO staff (
                id, institution_id, emp_id, name, role, designation, department,
                phone, email, qualification, joining_date, salary_basic, status,
                photo_url, biometric_enrolled, biometric_template_id, version, created_at, updated_at
              ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, NOW(), NOW())
              ON CONFLICT (id) DO UPDATE SET
                name = EXCLUDED.name,
                designation = EXCLUDED.designation,
                phone = EXCLUDED.phone,
                salary_basic = EXCLUDED.salary_basic,
                version = staff.version + 1,
                updated_at = NOW()
              WHERE staff.institution_id = EXCLUDED.institution_id
            `, [
              op.recordId, user.institutionId,
              st.emp_id || st.employeeCode || st.empId || `EMP-${op.recordId.slice(-6)}`,
              st.name || st.fullName || 'Staff Member',
              st.role || 'Teacher',
              st.designation || 'Staff',
              st.department || 'General',
              st.phone || '+91 98765 00000',
              st.email || 'staff@teqverse.in',
              st.qualification || '',
              st.joining_date || st.joiningDate || new Date().toISOString().split('T')[0],
              Number(st.salary_basic || st.salaryBasic || 35000),
              st.status || 'Active',
              st.photo_url || '',
              Boolean(st.biometric_enrolled),
              st.biometric_template_id || null,
              serverVersion
            ]);
          } else if (op.entityType === 'class') {
            // REPAIRED: Class Mutation Branch
            const c = op.payload || {};
            await db.query(`
              INSERT INTO classes (
                id, institution_id, name, grade_level, room_number, sections, class_teacher_id, created_at, updated_at
              ) VALUES ($1, $2, $3, $4, $5, $6, $7, NOW(), NOW())
              ON CONFLICT (id) DO UPDATE SET
                name = EXCLUDED.name,
                grade_level = EXCLUDED.grade_level,
                room_number = EXCLUDED.room_number,
                sections = EXCLUDED.sections,
                class_teacher_id = EXCLUDED.class_teacher_id,
                updated_at = NOW()
              WHERE classes.institution_id = EXCLUDED.institution_id
            `, [
              op.recordId, user.institutionId,
              c.name || c.classGrade || 'Class',
              Number(c.grade_level || c.gradeLevel || 1),
              c.room_number || c.roomNumber || '',
              JSON.stringify(c.sections || (c.section ? [c.section] : ['A'])),
              c.class_teacher_id || c.classTeacherId || null
            ]);
          } else if (op.entityType === 'exam') {
            // REPAIRED: Exam Mutation Branch
            const ex = op.payload || {};
            await db.query(`
              INSERT INTO exams (
                id, institution_id, name, academic_year, start_date, end_date, status, applicable_classes, created_at, updated_at
              ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW(), NOW())
              ON CONFLICT (id) DO UPDATE SET
                name = EXCLUDED.name,
                academic_year = EXCLUDED.academic_year,
                start_date = EXCLUDED.start_date,
                end_date = EXCLUDED.end_date,
                status = EXCLUDED.status,
                applicable_classes = EXCLUDED.applicable_classes,
                updated_at = NOW()
              WHERE exams.institution_id = EXCLUDED.institution_id
            `, [
              op.recordId, user.institutionId,
              ex.name || 'Terminal Examination',
              ex.academic_year || ex.academicYear || '2025-2026',
              ex.start_date || ex.startDate || new Date().toISOString().split('T')[0],
              ex.end_date || ex.endDate || new Date().toISOString().split('T')[0],
              ex.status || 'Upcoming',
              JSON.stringify(ex.applicable_classes || ex.applicableClasses || ['10'])
            ]);
          } else if (op.entityType === 'exam_mark') {
            // REPAIRED: Exam Mark Mutation Branch with Referential Integrity Check
            const em = op.payload || {};
            const examId = em.exam_id || em.examId;
            const studentId = em.student_id || em.studentId;

            // Referential validation
            const examExists = await db.query('SELECT id FROM exams WHERE id = $1 AND institution_id = $2', [examId, user.institutionId]);
            const studentExists = await db.query('SELECT id FROM students WHERE id = $1 AND institution_id = $2', [studentId, user.institutionId]);

            if (examExists.length === 0 || studentExists.length === 0) {
              throw new Error(`Referential integrity failure: Exam '${examId}' or Student '${studentId}' does not exist in institution ${user.institutionId}`);
            }

            await db.query(`
              INSERT INTO exam_marks (
                id, institution_id, exam_id, student_id, subject_id, marks_obtained,
                max_marks, grade, teacher_remarks, approved_by, version, created_at, updated_at
              ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, NOW(), NOW())
              ON CONFLICT (institution_id, exam_id, student_id, subject_id) DO UPDATE SET
                marks_obtained = EXCLUDED.marks_obtained,
                max_marks = EXCLUDED.max_marks,
                grade = EXCLUDED.grade,
                teacher_remarks = EXCLUDED.teacher_remarks,
                approved_by = EXCLUDED.approved_by,
                version = exam_marks.version + 1,
                updated_at = NOW()
            `, [
              op.recordId, user.institutionId,
              examId, studentId,
              em.subject_id || em.subjectId || 'Subject',
              Number(em.marks_obtained !== undefined ? em.marks_obtained : (em.marksObtained !== undefined ? em.marksObtained : 0)),
              Number(em.max_marks !== undefined ? em.max_marks : (em.maxMarks !== undefined ? em.maxMarks : 100)),
              em.grade || 'A',
              em.teacher_remarks || em.teacherRemarks || '',
              em.approved_by || em.approvedBy || user.fullName,
              serverVersion
            ]);
          } else if (op.entityType === 'attendance') {
            const a = op.payload || {};
            await db.query(`
              INSERT INTO student_attendance (
                id, institution_id, date, student_id, student_name, class_grade, section,
                status, punch_time, verification_mode, remarks, version, created_at, updated_at
              ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, NOW(), NOW())
              ON CONFLICT (institution_id, student_id, date) DO UPDATE SET
                status = EXCLUDED.status,
                punch_time = EXCLUDED.punch_time,
                verification_mode = EXCLUDED.verification_mode,
                remarks = EXCLUDED.remarks,
                version = student_attendance.version + 1,
                updated_at = NOW()
            `, [
              op.recordId, user.institutionId,
              a.date || new Date().toISOString().split('T')[0],
              a.studentId || a.student_id,
              a.studentName || a.student_name || 'Scholar',
              a.classGrade || a.class_grade || '10',
              a.section || 'A',
              a.status || 'PRESENT',
              a.punchTime || a.punch_time || new Date().toISOString(),
              a.verificationMode || a.verification_mode || 'MANUAL',
              a.remarks || '',
              serverVersion
            ]);
          } else if (op.entityType === 'fee_payment') {
            const p = op.payload || {};
            const amt = Number(p.amountPaid || p.amount_paid || 0);
            await db.query(`
              INSERT INTO fee_payments (
                id, institution_id, receipt_no, student_id, student_name, admission_no,
                class_grade, amount_paid, payment_mode, payment_date, transaction_ref,
                fee_heads_breakdown, collected_by, is_cancelled, version, created_at, updated_at
              ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, NOW(), NOW())
              ON CONFLICT (institution_id, receipt_no) DO UPDATE SET
                amount_paid = EXCLUDED.amount_paid,
                updated_at = NOW()
            `, [
              op.recordId, user.institutionId,
              p.receiptNo || p.receipt_no || `REC-${Date.now()}`,
              p.studentId || p.student_id || 'unknown',
              p.studentName || p.student_name || '',
              p.admissionNo || p.admission_no || '',
              p.classGrade || p.class_grade || '',
              amt,
              p.paymentMode || p.payment_mode || 'Cash',
              p.paymentDate || p.payment_date || new Date().toISOString().split('T')[0],
              p.transactionRef || p.transaction_ref || '',
              JSON.stringify(p.feeHeadsBreakdown || p.fee_heads_breakdown || []),
              p.collectedBy || user.fullName,
              false,
              serverVersion
            ]);

            if (p.studentId || p.student_id) {
              await db.query(`
                UPDATE students SET fee_balance = GREATEST(0, fee_balance - $1), updated_at = NOW()
                WHERE id = $2 AND institution_id = $3
              `, [amt, p.studentId || p.student_id, user.institutionId]);
            }
          }

          // Authoritative sync log entry
          await db.query(`
            INSERT INTO sync_operations_log (
              operation_id, institution_id, idempotency_key, entity_type, record_id, action,
              actor_id, client_timestamp, processed_at, client_version, server_version, status, payload
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW(), $9, $10, 'COMMITTED', $11)
            ON CONFLICT (idempotency_key) DO NOTHING
          `, [
            op.operationId, user.institutionId, op.idempotencyKey, op.entityType, op.recordId,
            op.action, user.id, op.clientTimestamp || new Date().toISOString(),
            op.expectedVersion || 1, serverVersion, JSON.stringify(op.payload || {})
          ]);
        } catch (dbSyncErr: any) {
          console.error('[Sync Push] PostgreSQL mutation failed:', dbSyncErr.message);
          pgMutationSuccess = false;
          pgErrorMessage = dbSyncErr.message;
        }
      }

      // If PostgreSQL mutation failed, quarantine or report failure — DO NOT claim success!
      if (!pgMutationSuccess) {
        results.conflicts.push({
          operationId: op.operationId,
          recordId: op.recordId,
          reason: `Authoritative database write failed: ${pgErrorMessage}`
        });

        const conflictId = `conflict-${crypto.randomUUID()}`;
        state.sync_conflicts.push({
          id: conflictId,
          institution_id: user.institutionId,
          operation_id: op.operationId,
          entity_type: op.entityType,
          record_id: op.recordId,
          local_version: op.payload,
          server_version: null,
          conflict_reason: `Database persistence failure: ${pgErrorMessage}`,
          resolution_status: 'PENDING',
          created_at: new Date().toISOString()
        });
        continue;
      }

      // Step E: Mirror Committed Operation to Local Store
      state.sync_operations_log.push({
        operation_id: op.operationId,
        institution_id: user.institutionId,
        idempotency_key: op.idempotencyKey,
        entity_type: op.entityType,
        record_id: op.recordId,
        action: op.action,
        actor_id: user.id,
        client_timestamp: op.clientTimestamp,
        processed_at: new Date().toISOString(),
        client_version: op.expectedVersion || 1,
        server_version: serverVersion,
        status: 'COMMITTED',
        payload: op.payload
      });

      results.committed.push({
        operationId: op.operationId,
        recordId: op.recordId,
        status: 'COMMITTED',
        version: serverVersion
      });

      // Step F: Broadcast Real-Time Notification to all other clients
      broadcastSyncEvent(user.institutionId, {
        type: 'RECORD_COMMITTED',
        entityType: op.entityType,
        recordId: op.recordId,
        action: op.action,
        version: serverVersion,
        actorId: user.id,
        actorName: user.fullName
      });
    }

    db.saveLocalState();

    res.json({
      success: true,
      timestamp: new Date().toISOString(),
      results
    });
  } catch (err: any) {
    console.error('[Sync Push Error]:', err);
    res.status(500).json({ error: 'Sync operation failure', message: err.message });
  }
});

// =========================================================================
// 2. PULL CLOUD CHANGES SINCE CLIENT TIMESTAMP
// =========================================================================
function mapDeltaStudent(raw: any): any {
  if (!raw) return raw;
  return {
    ...raw,
    id: raw.id,
    studentId: raw.student_id || raw.studentId || raw.id,
    firstName: raw.first_name || raw.firstName || '',
    middleName: raw.middle_name || raw.middleName || '',
    lastName: raw.last_name || raw.lastName || '',
    admissionNo: raw.admission_no || raw.admissionNo || '',
    classGrade: raw.class_grade || raw.classGrade || 'Grade 1',
    section: raw.section || 'A',
    rollNo: raw.roll_no || raw.rollNo || '',
    parentPhone: raw.parent_phone || raw.parentPhone || raw.father_phone || raw.fatherPhone || '',
    parentEmail: raw.parent_email || raw.parentEmail || '',
    parentName: raw.parent_name || raw.parentName || raw.father_name || raw.fatherName || '',
    dob: raw.dob ? String(raw.dob).split('T')[0] : '',
    status: raw.status || 'Active',
    gender: raw.gender || 'Male',
    commuteType: raw.commute_type || raw.commuteType || 'Day Scholar',
    bloodGroup: raw.blood_group || raw.bloodGroup || '',
    address: raw.address || '',
    photoUrl: raw.photo_url || raw.photoUrl || '',
    feeBalance: raw.fee_balance !== undefined ? Number(raw.fee_balance) : (raw.feeBalance !== undefined ? Number(raw.feeBalance) : 0),
    createdAt: raw.created_at || raw.createdAt || new Date().toISOString().split('T')[0],
    institutionId: raw.institution_id || raw.institutionId || ''
  };
}

router.get('/pull', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const sinceTimestamp = (req.query.since as string) || new Date(0).toISOString();
  const user = req.user!;

  if (db.engine === 'PostgreSQL') {
    try {
      const [students, staff, attendance, feePayments, classes, exams, examMarks] = await Promise.all([
        db.query('SELECT * FROM students WHERE institution_id = $1 AND updated_at > $2', [user.institutionId, sinceTimestamp]),
        db.query('SELECT * FROM staff WHERE institution_id = $1 AND updated_at > $2', [user.institutionId, sinceTimestamp]),
        db.query('SELECT * FROM student_attendance WHERE institution_id = $1 AND updated_at > $2', [user.institutionId, sinceTimestamp]),
        db.query('SELECT * FROM fee_payments WHERE institution_id = $1 AND updated_at > $2', [user.institutionId, sinceTimestamp]),
        db.query('SELECT * FROM classes WHERE institution_id = $1 AND updated_at > $2', [user.institutionId, sinceTimestamp]),
        db.query('SELECT * FROM exams WHERE institution_id = $1 AND updated_at > $2', [user.institutionId, sinceTimestamp]),
        db.query('SELECT * FROM exam_marks WHERE institution_id = $1 AND updated_at > $2', [user.institutionId, sinceTimestamp])
      ]);

      res.json({
        success: true,
        serverTimestamp: new Date().toISOString(),
        institutionId: user.institutionId,
        delta: {
          students: students.map(mapDeltaStudent),
          staff,
          attendance,
          feePayments,
          classes,
          exams,
          examMarks
        }
      });
      return;
    } catch (pullErr: any) {
      console.error('[Sync Pull] PostgreSQL delta query error:', pullErr.message);
      res.status(500).json({ error: 'Database delta pull failed', message: pullErr.message });
      return;
    }
  }

  const state = db.getLocalState();
  const filterSince = (list: any[]) =>
    (list || []).filter(
      item =>
        item.institution_id === user.institutionId &&
        (item.updated_at ? item.updated_at > sinceTimestamp : true)
    );

  res.json({
    success: true,
    serverTimestamp: new Date().toISOString(),
    institutionId: user.institutionId,
    delta: {
      students: filterSince(state.students).map(mapDeltaStudent),
      staff: filterSince(state.staff),
      attendance: filterSince(state.student_attendance),
      feePayments: filterSince(state.fee_payments),
      exams: filterSince(state.exams),
      classes: filterSince(state.classes),
      examMarks: filterSince(state.exam_marks)
    }
  });
});

// =========================================================================
// 3. SYNC STATUS & DIAGNOSTICS
// =========================================================================
router.get('/status', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;

  let totalCommittedOperations = 0;
  let pendingConflictsCount = 0;
  let lastOperationTimestamp: string | null = null;

  if (db.engine === 'PostgreSQL') {
    try {
      const opCountRes = await db.query(
        'SELECT count(*) as count, max(processed_at) as last_time FROM sync_operations_log WHERE institution_id = $1',
        [user.institutionId]
      );
      const conflictCountRes = await db.query(
        "SELECT count(*) as count FROM sync_conflicts WHERE institution_id = $1 AND resolution_status = 'PENDING'",
        [user.institutionId]
      );
      totalCommittedOperations = parseInt(opCountRes[0]?.count || '0', 10);
      lastOperationTimestamp = opCountRes[0]?.last_time || null;
      pendingConflictsCount = parseInt(conflictCountRes[0]?.count || '0', 10);
    } catch (e: any) {
      console.warn('[Sync Status] PostgreSQL diagnostics query error:', e.message);
    }
  } else {
    const state = db.getLocalState();
    const ops = state.sync_operations_log.filter((op: any) => op.institution_id === user.institutionId);
    const conflicts = state.sync_conflicts.filter((c: any) => c.institution_id === user.institutionId && c.resolution_status === 'PENDING');
    totalCommittedOperations = ops.length;
    lastOperationTimestamp = ops[ops.length - 1]?.processed_at || null;
    pendingConflictsCount = conflicts.length;
  }

  res.json({
    engine: db.engine,
    syncHealth: 'ONLINE',
    authoritativeCloudSyncEnabled: true,
    totalCommittedOperations,
    pendingConflictsCount,
    lastOperationTimestamp,
    serverTime: new Date().toISOString()
  });
});

// =========================================================================
// 4. RETRIEVE QUARANTINED SYNC CONFLICTS (ADMIN)
// =========================================================================
router.get('/conflicts', authenticateToken, requireRole('Super Admin', 'Admin', 'Principal'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;

  if (db.engine === 'PostgreSQL') {
    try {
      const rows = await db.query(
        'SELECT * FROM sync_conflicts WHERE institution_id = $1 ORDER BY created_at DESC',
        [user.institutionId]
      );
      res.json({ conflicts: rows });
      return;
    } catch (err: any) {
      console.error('[Sync Conflicts] PostgreSQL query error:', err.message);
      res.status(500).json({ error: 'Database query failed', message: err.message });
      return;
    }
  }

  const state = db.getLocalState();
  const conflicts = state.sync_conflicts.filter(
    (c: any) => c.institution_id === user.institutionId
  );
  res.json({ conflicts });
});

// =========================================================================
// 5. ADJUDICATE & RESOLVE SYNC CONFLICT (ADMIN)
// =========================================================================
router.post('/conflicts/:id/resolve', authenticateToken, requireRole('Super Admin', 'Admin', 'Principal'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const conflictId = req.params.id;
  const { resolution } = req.body; // 'KEEP_SERVER' | 'APPLY_LOCAL'

  if (!resolution || (resolution !== 'KEEP_SERVER' && resolution !== 'APPLY_LOCAL')) {
    res.status(400).json({ error: 'Invalid resolution strategy. Must be KEEP_SERVER or APPLY_LOCAL' });
    return;
  }

  if (db.engine === 'PostgreSQL') {
    try {
      // 1. Fetch conflict record
      const rows = await db.query(
        'SELECT * FROM sync_conflicts WHERE (id = $1 OR operation_id = $1) AND institution_id = $2',
        [conflictId, user.institutionId]
      );

      if (rows.length === 0) {
        // Return success so workspace client can clear local quarantined conflict
        res.json({ success: true, message: 'Conflict resolved and cleared from workspace', conflictId });
        return;
      }

      const conflict = rows[0];

      // 2. If APPLY_LOCAL, apply local payload
      if (resolution === 'APPLY_LOCAL' && conflict.local_version) {
        const payload = typeof conflict.local_version === 'string'
          ? JSON.parse(conflict.local_version)
          : conflict.local_version;

        if (conflict.entity_type === 'student' && payload && payload.id) {
          await db.query(
            `UPDATE students 
             SET first_name = $1, last_name = $2, class_grade = $3, section = $4, status = $5, updated_at = NOW() 
             WHERE id = $6 AND institution_id = $7`,
            [
              payload.firstName || payload.first_name || 'Scholar',
              payload.lastName || payload.last_name || '',
              payload.classGrade || payload.class_grade || 'Grade 10',
              payload.section || 'A',
              payload.status || 'Active',
              payload.id,
              user.institutionId
            ]
          );
        }
      }

      // 3. Mark conflict resolved
      await db.query(
        `UPDATE sync_conflicts 
         SET resolution_status = 'RESOLVED', resolution_strategy = $1, resolved_at = NOW(), resolved_by = $2 
         WHERE (id = $3 OR operation_id = $3) AND institution_id = $4`,
        [resolution, user.username, conflictId, user.institutionId]
      );

      res.json({
        success: true,
        message: `Sync conflict ${conflictId} resolved using strategy ${resolution}`,
        conflictId,
        strategy: resolution
      });
      return;
    } catch (err: any) {
      console.error('[Sync Conflict Resolution Error]:', err.message);
      res.status(500).json({ error: 'Failed to resolve conflict', message: err.message });
      return;
    }
  }

  // Local persistence fallback
  const state = db.getLocalState();
  const cIdx = state.sync_conflicts.findIndex(
    (c: any) => (c.id === conflictId || c.operation_id === conflictId) && (!c.institution_id || c.institution_id === user.institutionId)
  );

  if (cIdx !== -1) {
    state.sync_conflicts[cIdx].resolution_status = 'RESOLVED';
    state.sync_conflicts[cIdx].resolution_strategy = resolution;
    state.sync_conflicts[cIdx].resolved_at = new Date().toISOString();
  }

  res.json({
    success: true,
    message: `Sync conflict ${conflictId} resolved using strategy ${resolution}`,
    conflictId,
    strategy: resolution
  });
});

export default router;
