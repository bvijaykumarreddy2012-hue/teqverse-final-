import { Router, Response } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { S3Client, PutObjectCommand, GetObjectCommand, ListObjectsV2Command } from '@aws-sdk/client-s3';
import { db } from '../db/connection';
import { authenticateToken, AuthenticatedRequest, requireRole, hasUserPermission } from '../middleware/auth';

const router = Router();
let cachedSyncPublicTables: Set<string> | null = null;
function createBackupObjectClient(): S3Client | null {
  const { R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY } = process.env;
  if (!R2_ACCOUNT_ID || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY) return null;
  return new S3Client({
    region: 'auto',
    endpoint: `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId: R2_ACCESS_KEY_ID, secretAccessKey: R2_SECRET_ACCESS_KEY }
  });
}

async function readObjectBody(body: any): Promise<Buffer> {
  if (!body) throw new Error('Backup object has no body');
  if (typeof body.transformToByteArray === 'function') return Buffer.from(await body.transformToByteArray());
  const chunks: Buffer[] = [];
  for await (const chunk of body) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  return Buffer.concat(chunks);
}

function isServerlessRuntime(): boolean {
  return process.env.VERCEL === '1' || process.env.AWS_LAMBDA_FUNCTION_NAME !== undefined;
}


/**
 * Normalize client date values before writing to PostgreSQL DATE columns.
 * Spreadsheet imports and older offline clients may send Excel serial dates
 * (for example, 41673) instead of ISO date strings.
 */
export function normalizeSyncDate(value: unknown, fallback: string): string {
  if (value === null || value === undefined || value === '') return fallback;

  const toValidIsoDate = (year: number, month: number, day: number): string | null => {
    if (!Number.isInteger(year) || year < 1900 || year > 2200) return null;
    const date = new Date(Date.UTC(year, month - 1, day));
    if (
      date.getUTCFullYear() !== year ||
      date.getUTCMonth() !== month - 1 ||
      date.getUTCDate() !== day
    ) return null;
    return date.toISOString().slice(0, 10);
  };

  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return fallback;
    return toValidIsoDate(value.getUTCFullYear(), value.getUTCMonth() + 1, value.getUTCDate()) || fallback;
  }

  const raw = String(value).trim();
  if (!raw) return fallback;

  // Excel's 1900 date system uses 1899-12-30 as its serial-day epoch.
  // Match digits with single regex escapes; otherwise "41673" is parsed by
  // JavaScript as year 41673 and PostgreSQL receives an invalid date fragment.
  if (/^\d+(?:\.\d+)?$/.test(raw)) {
    const serial = Number(raw);
    if (!Number.isFinite(serial) || serial < 1 || serial > 100000) return fallback;
    const date = new Date(Date.UTC(1899, 11, 30) + Math.round(serial) * 86400000);
    return toValidIsoDate(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate()) || fallback;
  }

  // Preserve ISO calendar dates without timezone shifting.
  const isoMatch = raw.match(/^(\d{4})-(\d{2})-(\d{2})(?:$|T)/);
  if (isoMatch) {
    return toValidIsoDate(Number(isoMatch[1]), Number(isoMatch[2]), Number(isoMatch[3])) || fallback;
  }

  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return fallback;
  return toValidIsoDate(parsed.getUTCFullYear(), parsed.getUTCMonth() + 1, parsed.getUTCDate()) || fallback;
}

export interface SyncOperationPayload {
  operationId: string;
  idempotencyKey: string;
  entityType:
    | 'student'
    | 'staff'
    | 'attendance'
    | 'fee_payment'
    | 'exam_mark'
    | 'exam'
    | 'class'
    | 'permission_settings'
    | 'admission_enquiry'
    | 'homework_assignment'
    | 'support_ticket'
    | 'library_book'
    | 'library_circulation'
    | 'transport_vehicle'
    | 'hostel_allocation'
    | 'hostel_leave'
    | 'school_event'
    | 'campus_voucher'
    | 'inventory_asset';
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
    if (client.institutionId && client.institutionId === institutionId) {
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

// Local development may use SSE. Production Vercel uses bounded delta polling
// because serverless functions cannot own durable in-memory subscriber sockets.
if (process.env.NODE_ENV !== 'production') {
  const sseHeartbeat = setInterval(() => {
    const pingPayload = `: ping ${new Date().toISOString()}\n\n`;
    for (const [clientId, client] of sseClients.entries()) {
      try {
        client.res.write(pingPayload);
      } catch {
        sseClients.delete(clientId);
      }
    }
  }, 25000);

  // Keep the heartbeat active while the server is running, but do not let this
  // background timer prevent one-off scripts and test processes from exiting.
  sseHeartbeat.unref?.();
}

// =========================================================================
// 0. SSE REAL-TIME SUBSCRIPTION ENDPOINT
// =========================================================================
router.get('/events', authenticateToken, (req: AuthenticatedRequest, res: Response): void => {
  if (process.env.NODE_ENV === 'production') {
    res.status(410).json({
      error: 'Realtime streaming is not available on serverless production.',
      code: 'REALTIME_STREAM_UNAVAILABLE',
      fallback: 'POLLING'
    });
    return;
  }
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
      if (!op || !op.operationId || !op.idempotencyKey || !op.entityType || !op.action || !op.recordId) {
        results.rejected.push({
          operationId: op?.operationId || 'unknown',
          recordId: op?.recordId || 'unknown',
          code: 'INVALID_OPERATION',
          reason: 'Missing required sync operation fields (operationId, idempotencyKey, entityType, action, recordId).'
        });
        continue;
      }

      // Step A: Idempotency Verification
      let alreadyCommitted = false;
      let existingServerVersion = 1;

      if (db.engine === 'PostgreSQL') {
        try {
          const existingOps = await db.query(
            'SELECT server_version, status, institution_id FROM sync_operations_log WHERE idempotency_key = $1 LIMIT 1',
            [op.idempotencyKey]
          );
          if (existingOps.length > 0) {
            if (existingOps[0].institution_id && existingOps[0].institution_id !== user.institutionId) {
              results.rejected.push({
                operationId: op.operationId,
                recordId: op.recordId,
                code: 'TENANT_VIOLATION',
                reason: 'Idempotency key belongs to another institution.'
              });
              continue;
            }
            if (existingOps[0].status === 'COMMITTED') {
              alreadyCommitted = true;
              existingServerVersion = existingOps[0].server_version || 1;
            }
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
          if (localOp.institution_id && localOp.institution_id !== user.institutionId) {
            results.rejected.push({
              operationId: op.operationId,
              recordId: op.recordId,
              code: 'TENANT_VIOLATION',
              reason: 'Idempotency key belongs to another institution.'
            });
            continue;
          }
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

      // Every sync entity/action must pass the same tenant-specific permission
      // service used by REST routes. The legacy role allow-list below is an additional
      // guard, never a substitute for explicit custom-role permissions.
      const syncPermissionModule: Record<string, string> = {
        student: 'students', staff: 'staff', attendance: 'attendance', fee_payment: 'fees',
        class: 'classes', exam: 'exams', exam_mark: 'exams', permission_settings: 'roles',
        admission_enquiry: 'admissions', homework_assignment: 'learning-hub',
        support_ticket: ['parent', 'student'].includes(String(user.role || '').toLowerCase()) ? 'parent-portal' : 'requests',
        library_book: 'library', library_circulation: 'library', transport_vehicle: 'transport',
        hostel_allocation: 'hostel', hostel_leave: 'hostel', school_event: 'events',
        campus_voucher: 'accounts', inventory_asset: 'inventory'
      };
      const permissionModule = syncPermissionModule[op.entityType];
      const permissionAction = op.action === 'CREATE' ? 'create'
        : op.action === 'UPDATE' ? 'edit'
        : op.action === 'DELETE' ? 'delete' : null;
      if (!permissionModule || !permissionAction) {
        results.rejected.push({ operationId: op.operationId, recordId: op.recordId,
          code: 'UNSUPPORTED_ENTITY_OR_ACTION', reason: 'The requested sync entity/action is not supported.' });
        continue;
      }
      if (!await hasUserPermission(user, permissionModule, permissionAction)) {
        results.rejected.push({ operationId: op.operationId, recordId: op.recordId,
          code: 'FORBIDDEN_ACTION', module: permissionModule, action: permissionAction,
          reason: `Role '${user.role}' lacks the required ${permissionModule}:${permissionAction} permission for sync.` });
        continue;
      }

      // Portal accounts may only submit new support requests for their linked students.
      if (['parent', 'student'].includes(String(user.role || '').trim().toLowerCase())) {
        if (op.entityType !== 'support_ticket' || op.action !== 'CREATE') {
          results.rejected.push({ operationId: op.operationId, recordId: op.recordId,
            code: 'PORTAL_WRITE_RESTRICTED',
            reason: 'Parent and Student accounts may only submit a new portal support request.' });
          continue;
        }
        const linkedIds = new Set<string>((user.linkedStudentIds || []).map(value => String(value || '').trim()).filter(Boolean));
        if (String(user.role || '').trim().toLowerCase() === 'student') {
          const ownId = String(user.studentId || user.linkedEntityId || '').trim();
          if (ownId) linkedIds.add(ownId);
        } else {
          const guardianId = String(user.linkedEntityId || '').trim();
          if (guardianId && db.engine === 'PostgreSQL') {
            const links = await db.query(
              'SELECT student_id FROM student_guardians WHERE institution_id = $1 AND guardian_id = $2',
              [user.institutionId, guardianId]
            );
            links.forEach((row: any) => linkedIds.add(String(row.student_id)));
          }
        }
        const payloadStudentId = String(op.payload?.studentId || op.payload?.student_id || '').trim();
        if (!payloadStudentId || !linkedIds.has(payloadStudentId)) {
          results.rejected.push({ operationId: op.operationId, recordId: op.recordId,
            code: 'PORTAL_STUDENT_LINK_REQUIRED',
            reason: 'A portal support request must reference a student linked to the authenticated account.' });
          continue;
        }
      }

      // DELETE operations must use the same granular permission matrix as REST endpoints.
      // This check runs before the legacy role allow-list so elevated job titles cannot
      // bypass an explicitly denied module.delete grant through offline sync.
      const deletePermissionModule: Record<string, string> = {
        student: 'students',
        staff: 'staff',
        class: 'classes',
        exam: 'exams',
        exam_mark: 'exams'
      };
      if (op.action === 'DELETE' && deletePermissionModule[op.entityType]) {
        const moduleKey = deletePermissionModule[op.entityType];
        const canDelete = await hasUserPermission(user, moduleKey, 'delete');
        if (!canDelete) {
          results.rejected.push({
            operationId: op.operationId,
            recordId: op.recordId,
            code: 'FORBIDDEN_ACTION',
            module: moduleKey,
            action: 'delete',
            reason: `Role '${user.role}' lacks the required ${moduleKey}:delete permission for sync deletion.`
          });
          continue;
        }
      }

      // Step B: Role-Based Access Control Verification per entity type
      const isSuperAdminOrAdmin = [
        'Super Admin',
        'School Admin',
        'Admin',
        'Principal',
        'Vice Principal',
        'Administrative Officer'
      ].includes(user.role);

      if (op.entityType === 'fee_payment') {
        const canManageFees = isSuperAdminOrAdmin || user.role === 'Accountant' || user.role === 'Cashier';
        if (!canManageFees) {
          results.rejected.push({
            operationId: op.operationId,
            recordId: op.recordId,
            code: 'INSUFFICIENT_ROLE_PRIVILEGES',
            reason: `Role '${user.role}' lacks financial ledger authorization to submit fee payments.`
          });
          continue;
        }
      } else if (op.entityType === 'attendance') {
        const canMarkAttendance = isSuperAdminOrAdmin || user.role === 'Teacher' || user.role === 'Class Teacher';
        if (!canMarkAttendance) {
          results.rejected.push({
            operationId: op.operationId,
            recordId: op.recordId,
            code: 'INSUFFICIENT_ROLE_PRIVILEGES',
            reason: `Role '${user.role}' lacks permissions to record attendance.`
          });
          continue;
        }
      } else if (op.entityType === 'student') {
        const canCreateOrUpdateStudent =
          isSuperAdminOrAdmin || user.role === 'Receptionist' || user.role === 'Class Teacher';
        if (op.action === 'DELETE' && !isSuperAdminOrAdmin) {
          results.rejected.push({
            operationId: op.operationId,
            recordId: op.recordId,
            code: 'INSUFFICIENT_ROLE_PRIVILEGES',
            reason: `Role '${user.role}' lacks student deletion rights.`
          });
          continue;
        }
        if ((op.action === 'CREATE' || op.action === 'UPDATE') && !canCreateOrUpdateStudent) {
          results.rejected.push({
            operationId: op.operationId,
            recordId: op.recordId,
            code: 'INSUFFICIENT_ROLE_PRIVILEGES',
            reason: `Role '${user.role}' lacks admissions/student lifecycle management rights.`
          });
          continue;
        }
      } else if (op.entityType === 'staff') {
        if (!isSuperAdminOrAdmin) {
          results.rejected.push({
            operationId: op.operationId,
            recordId: op.recordId,
            code: 'INSUFFICIENT_ROLE_PRIVILEGES',
            reason: `Role '${user.role}' lacks staff management permissions.`
          });
          continue;
        }
      } else if (op.entityType === 'class') {
        if (!isSuperAdminOrAdmin) {
          results.rejected.push({
            operationId: op.operationId,
            recordId: op.recordId,
            code: 'INSUFFICIENT_ROLE_PRIVILEGES',
            reason: `Role '${user.role}' lacks class configuration rights.`
          });
          continue;
        }
      } else if (op.entityType === 'exam' || op.entityType === 'exam_mark') {
        const canManageExams = isSuperAdminOrAdmin || user.role === 'Teacher' || user.role === 'Class Teacher';
        if (!canManageExams) {
          results.rejected.push({
            operationId: op.operationId,
            recordId: op.recordId,
            code: 'INSUFFICIENT_ROLE_PRIVILEGES',
            reason: `Role '${user.role}' lacks exam/marks entry permissions.`
          });
          continue;
        }
      } else if (
        op.entityType === 'permission_settings' ||
        op.entityType === 'admission_enquiry' ||
        op.entityType === 'homework_assignment' ||
        op.entityType === 'support_ticket' ||
        op.entityType === 'library_book' ||
        op.entityType === 'library_circulation' ||
        op.entityType === 'transport_vehicle' ||
        op.entityType === 'hostel_allocation' ||
        op.entityType === 'hostel_leave' ||
        op.entityType === 'school_event' ||
        op.entityType === 'campus_voucher' ||
        op.entityType === 'inventory_asset'
      ) {
        // Authenticated institutional users are permitted to sync domain modules for their tenant.
      } else {
        results.rejected.push({
          operationId: op.operationId,
          recordId: op.recordId,
          code: 'UNSUPPORTED_ENTITY',
          reason: `Unsupported sync entityType '${op.entityType}'.`
        });
        continue;
      }

      // Step C: Cross-Tenant Collision Check, Referential Ownership & Conflict Detection
      let isConflict = false;
      let conflictReason = '';
      let existingRecord: any = null;
      let crossTenantCollision = false;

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
          else if (op.entityType === 'library_book') tableName = 'library_books';
          else if (op.entityType === 'library_circulation') tableName = 'library_circulations';
          else if (op.entityType === 'transport_vehicle') tableName = 'transport_vehicles';
          else if (op.entityType === 'hostel_allocation') tableName = 'hostel_allocations';
          else if (op.entityType === 'hostel_leave') tableName = 'hostel_leaves';
          else if (op.entityType === 'admission_enquiry') tableName = 'admission_enquiries';
          else if (op.entityType === 'homework_assignment') tableName = 'homework_assignments';
          else if (op.entityType === 'school_event') tableName = 'school_events';
          else if (op.entityType === 'campus_voucher') tableName = 'campus_vouchers';
          else if (op.entityType === 'inventory_asset') tableName = 'inventory_assets';

          if (tableName) {
            const anyRows = await db.query(`SELECT * FROM ${tableName} WHERE id = $1 LIMIT 1`, [op.recordId]);
            if (anyRows.length > 0) {
              if (anyRows[0].institution_id && anyRows[0].institution_id !== user.institutionId) {
                crossTenantCollision = true;
              } else {
                existingRecord = anyRows[0];
              }
            }
          }
        } catch (e: any) {
          console.warn('[Sync Push] Conflict lookup error:', e.message);
        }
      }

      let localCollection: any[] = [];
      if (op.entityType === 'student') localCollection = state.students;
      else if (op.entityType === 'staff') localCollection = state.staff;
      else if (op.entityType === 'attendance') localCollection = state.student_attendance;
      else if (op.entityType === 'fee_payment') localCollection = state.fee_payments;
      else if (op.entityType === 'class') localCollection = state.classes;
      else if (op.entityType === 'exam') localCollection = state.exams;
      else if (op.entityType === 'exam_mark') localCollection = state.exam_marks;
      else if (op.entityType === 'permission_settings') localCollection = (state as any).permission_settings || [];
      else if (op.entityType === 'admission_enquiry') localCollection = (state as any).admission_enquiries || [];
      else if (op.entityType === 'homework_assignment') localCollection = (state as any).homework_assignments || [];
      else if (op.entityType === 'support_ticket') localCollection = (state as any).support_tickets || [];
      else if (op.entityType === 'library_book') localCollection = (state as any).library_books || [];
      else if (op.entityType === 'library_circulation') localCollection = (state as any).library_circulations || [];
      else if (op.entityType === 'transport_vehicle') localCollection = (state as any).transport_vehicles || [];
      else if (op.entityType === 'hostel_allocation') localCollection = (state as any).hostel_allocations || [];
      else if (op.entityType === 'hostel_leave') localCollection = (state as any).hostel_leaves || [];
      else if (op.entityType === 'school_event') localCollection = (state as any).school_events || [];
      else if (op.entityType === 'campus_voucher') localCollection = (state as any).campus_vouchers || [];
      else if (op.entityType === 'inventory_asset') localCollection = (state as any).inventory_assets || [];

      const anyLocalRecord = localCollection.find((item: any) => item.id === op.recordId);
      if (anyLocalRecord) {
        if (anyLocalRecord.institution_id && anyLocalRecord.institution_id !== user.institutionId) {
          crossTenantCollision = true;
        } else if (!existingRecord && anyLocalRecord.institution_id === user.institutionId) {
          existingRecord = anyLocalRecord;
        }
      }

      if (crossTenantCollision) {
        results.rejected.push({
          operationId: op.operationId,
          recordId: op.recordId,
          code: 'TENANT_VIOLATION',
          reason: `Cross-tenant violation: Record '${op.recordId}' belongs to another institution.`
        });
        continue;
      }

      // Referential ownership validation for dependent entities (attendance, fee_payment, exam_mark)
      if (op.entityType === 'attendance') {
        const a = op.payload || {};
        const studentId = a.studentId || a.student_id;
        if (!studentId) {
          results.rejected.push({
            operationId: op.operationId,
            recordId: op.recordId,
            code: 'VALIDATION_ERROR',
            reason: 'Attendance sync payload requires studentId.'
          });
          continue;
        }
        let studentOwned = state.students.some(
          (s: any) => s.id === studentId && s.institution_id === user.institutionId
        );
        if (!studentOwned && db.engine === 'PostgreSQL') {
          const sRows = await db.query('SELECT id FROM students WHERE id = $1 AND institution_id = $2 LIMIT 1', [
            studentId,
            user.institutionId
          ]);
          studentOwned = sRows.length > 0;
        }
        if (!studentOwned) {
          results.rejected.push({
            operationId: op.operationId,
            recordId: op.recordId,
            code: 'TENANT_OR_INTEGRITY_VIOLATION',
            reason: `Student '${studentId}' does not exist in institution '${user.institutionId}'.`
          });
          continue;
        }
      } else if (op.entityType === 'fee_payment') {
        const p = op.payload || {};
        const studentId = p.studentId || p.student_id;
        const receiptNo = p.receiptNo || p.receipt_no;
        if (!studentId) {
          results.rejected.push({
            operationId: op.operationId,
            recordId: op.recordId,
            code: 'VALIDATION_ERROR',
            reason: 'Fee payment sync payload requires studentId.'
          });
          continue;
        }
        let studentOwned = state.students.some(
          (s: any) => s.id === studentId && s.institution_id === user.institutionId
        );
        if (!studentOwned && db.engine === 'PostgreSQL') {
          const sRows = await db.query('SELECT id FROM students WHERE id = $1 AND institution_id = $2 LIMIT 1', [
            studentId,
            user.institutionId
          ]);
          studentOwned = sRows.length > 0;
        }
        if (!studentOwned) {
          results.rejected.push({
            operationId: op.operationId,
            recordId: op.recordId,
            code: 'TENANT_OR_INTEGRITY_VIOLATION',
            reason: `Student '${studentId}' does not exist in institution '${user.institutionId}'.`
          });
          continue;
        }

        // Check duplicate receipt_no idempotency within the same institution
        if (op.action === 'CREATE' && receiptNo) {
          let existingReceipt = state.fee_payments.find(
            (fp: any) => fp.institution_id === user.institutionId && fp.receipt_no === receiptNo
          );
          if (!existingReceipt && db.engine === 'PostgreSQL') {
            const rRows = await db.query(
              'SELECT * FROM fee_payments WHERE institution_id = $1 AND receipt_no = $2 LIMIT 1',
              [user.institutionId, receiptNo]
            );
            if (rRows.length > 0) existingReceipt = rRows[0];
          }
          if (existingReceipt) {
            results.duplicatesSkipped.push(op.idempotencyKey);
            results.committed.push({
              operationId: op.operationId,
              recordId: existingReceipt.id || op.recordId,
              status: 'ALREADY_COMMITTED',
              version: existingReceipt.version || 1
            });
            continue;
          }
        }
      } else if (op.entityType === 'exam_mark') {
        const em = op.payload || {};
        const examId = em.exam_id || em.examId;
        const studentId = em.student_id || em.studentId;
        if (!examId || !studentId) {
          results.rejected.push({
            operationId: op.operationId,
            recordId: op.recordId,
            code: 'VALIDATION_ERROR',
            reason: 'Exam mark sync payload requires examId and studentId.'
          });
          continue;
        }
        let examOwned = state.exams.some((ex: any) => ex.id === examId && ex.institution_id === user.institutionId);
        let studentOwned = state.students.some(
          (s: any) => s.id === studentId && s.institution_id === user.institutionId
        );
        if (db.engine === 'PostgreSQL') {
          if (!examOwned) {
            const eRows = await db.query('SELECT id FROM exams WHERE id = $1 AND institution_id = $2 LIMIT 1', [
              examId,
              user.institutionId
            ]);
            examOwned = eRows.length > 0;
          }
          if (!studentOwned) {
            const sRows = await db.query('SELECT id FROM students WHERE id = $1 AND institution_id = $2 LIMIT 1', [
              studentId,
              user.institutionId
            ]);
            studentOwned = sRows.length > 0;
          }
        }
        if (!examOwned || !studentOwned) {
          results.rejected.push({
            operationId: op.operationId,
            recordId: op.recordId,
            code: 'TENANT_OR_INTEGRITY_VIOLATION',
            reason: `Exam '${examId}' or Student '${studentId}' does not exist in institution '${user.institutionId}'.`
          });
          continue;
        }
      }

      // Conflict Policy: Financial records are IMMUTABLE events
      if (op.entityType === 'fee_payment' && (op.action === 'UPDATE' || op.action === 'DELETE') && existingRecord) {
        isConflict = true;
        conflictReason = 'Financial Ledger Integrity: Fee payment receipts are immutable and cannot be overwritten or deleted directly. Use reversal or adjustment voucher.';
      }

      // Conflict Policy: Attendance concurrent edits
      if (op.entityType === 'attendance' && existingRecord && op.action === 'UPDATE') {
        if (existingRecord.status !== op.payload?.status && (existingRecord.version || 1) > (op.expectedVersion || 1)) {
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
            await db.query(
              `INSERT INTO sync_operations_log (
                operation_id, institution_id, idempotency_key, entity_type, record_id, action,
                actor_id, client_timestamp, processed_at, client_version, server_version, status, payload
              ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW(), $9, $10, 'CONFLICT', $11)
              ON CONFLICT (idempotency_key) DO NOTHING`,
              [
                op.operationId,
                user.institutionId,
                op.idempotencyKey,
                op.entityType,
                op.recordId,
                op.action,
                user.id,
                op.clientTimestamp || new Date().toISOString(),
                op.expectedVersion || 1,
                existingRecord?.version || 1,
                JSON.stringify(op.payload || {})
              ]
            );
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
      const nowIso = new Date().toISOString();
      let serverVersion = (existingRecord?.version || 0) + 1;
      let pgMutationSuccess = true;
      let pgErrorMessage = '';

      if (db.engine === 'PostgreSQL') {
        try {
          if (op.action === 'DELETE') {
            let tableName = '';
            if (op.entityType === 'student') tableName = 'students';
            else if (op.entityType === 'staff') tableName = 'staff';
            else if (op.entityType === 'class') tableName = 'classes';
            else if (op.entityType === 'exam') tableName = 'exams';
            else if (op.entityType === 'exam_mark') tableName = 'exam_marks';
            else if (op.entityType === 'attendance') tableName = 'student_attendance';
            else if (op.entityType === 'library_book') tableName = 'library_books';
            else if (op.entityType === 'transport_vehicle') tableName = 'transport_vehicles';
            else if (op.entityType === 'hostel_allocation') tableName = 'hostel_allocations';
            else if (op.entityType === 'hostel_leave') tableName = 'hostel_leaves';
            else if (op.entityType === 'admission_enquiry') tableName = 'admission_enquiries';
            else if (op.entityType === 'homework_assignment') tableName = 'homework_assignments';
            else if (op.entityType === 'school_event') tableName = 'school_events';
            if (tableName) {
              await db.query(`DELETE FROM ${tableName} WHERE id = $1 AND institution_id = $2`, [
                op.recordId,
                user.institutionId
              ]);
            }
          } else if (op.entityType === 'student') {
            const s = op.payload || {};
            let admissionNo = s.admission_no || s.admissionNo || s.studentId || `TV-${op.recordId.slice(-6)}`;
            // Prevent uk_student_admission collision if another student in this institution already uses this admission_no
            const admRows = await db.query(
              'SELECT id FROM students WHERE institution_id = $1 AND admission_no = $2 AND id <> $3 LIMIT 1',
              [user.institutionId, admissionNo, op.recordId]
            );
            if (admRows.length > 0) {
              admissionNo = `${admissionNo}-${op.recordId.slice(-4)}`;
            }

            const isDeletedVal = Boolean(s.is_deleted ?? s.isDeleted ?? false);
            const commuteVal = s.commute_type || s.commuteType || 'Day Scholar';
            const transportOptedVal = Boolean(s.transport_opted ?? s.transportOpted ?? String(commuteVal).includes('Bus'));
            await db.query(`
              INSERT INTO students (
                id, institution_id, admission_no, student_id, roll_no, first_name, middle_name, last_name,
                class_grade, section, gender, dob, blood_group, parent_name,
                parent_phone, parent_email, father_name, father_phone, mother_name, mother_phone,
                emergency_contact, address, city, state, pincode, commute_type, transport_opted,
                bus_route, bus_route_no, bus_stop, hostel_block, hostel_room_no, hostel_bed_no,
                previous_school, admission_date, academic_year, medical_alerts, status, photo_url,
                fee_balance, is_deleted, version, created_at, updated_at
              ) VALUES (
                $1, $2, $3, $4, $5, $6, $7, $8,
                $9, $10, $11, $12, $13, $14,
                $15, $16, $17, $18, $19, $20,
                $21, $22, $23, $24, $25, $26, $27,
                $28, $29, $30, $31, $32, $33,
                $34, $35, $36, $37, $38, $39,
                $40, $41, $42, NOW(), NOW()
              )
              ON CONFLICT (id) DO UPDATE SET
                admission_no = EXCLUDED.admission_no,
                student_id = COALESCE(EXCLUDED.student_id, students.student_id),
                roll_no = EXCLUDED.roll_no,
                first_name = EXCLUDED.first_name,
                middle_name = COALESCE(EXCLUDED.middle_name, students.middle_name),
                last_name = EXCLUDED.last_name,
                class_grade = EXCLUDED.class_grade,
                section = EXCLUDED.section,
                gender = EXCLUDED.gender,
                dob = EXCLUDED.dob,
                blood_group = COALESCE(EXCLUDED.blood_group, students.blood_group),
                parent_name = COALESCE(EXCLUDED.parent_name, students.parent_name),
                parent_phone = EXCLUDED.parent_phone,
                parent_email = COALESCE(EXCLUDED.parent_email, students.parent_email),
                father_name = COALESCE(EXCLUDED.father_name, students.father_name),
                father_phone = COALESCE(EXCLUDED.father_phone, students.father_phone),
                mother_name = COALESCE(EXCLUDED.mother_name, students.mother_name),
                mother_phone = COALESCE(EXCLUDED.mother_phone, students.mother_phone),
                emergency_contact = COALESCE(EXCLUDED.emergency_contact, students.emergency_contact),
                address = COALESCE(EXCLUDED.address, students.address),
                city = COALESCE(EXCLUDED.city, students.city),
                state = COALESCE(EXCLUDED.state, students.state),
                pincode = COALESCE(EXCLUDED.pincode, students.pincode),
                commute_type = COALESCE(EXCLUDED.commute_type, students.commute_type),
                transport_opted = EXCLUDED.transport_opted,
                bus_route = COALESCE(EXCLUDED.bus_route, students.bus_route),
                bus_route_no = COALESCE(EXCLUDED.bus_route_no, students.bus_route_no),
                bus_stop = COALESCE(EXCLUDED.bus_stop, students.bus_stop),
                hostel_block = COALESCE(EXCLUDED.hostel_block, students.hostel_block),
                hostel_room_no = COALESCE(EXCLUDED.hostel_room_no, students.hostel_room_no),
                hostel_bed_no = COALESCE(EXCLUDED.hostel_bed_no, students.hostel_bed_no),
                previous_school = COALESCE(EXCLUDED.previous_school, students.previous_school),
                admission_date = COALESCE(EXCLUDED.admission_date, students.admission_date),
                academic_year = COALESCE(EXCLUDED.academic_year, students.academic_year),
                medical_alerts = COALESCE(EXCLUDED.medical_alerts, students.medical_alerts),
                status = EXCLUDED.status,
                photo_url = COALESCE(EXCLUDED.photo_url, students.photo_url),
                fee_balance = EXCLUDED.fee_balance,
                is_deleted = EXCLUDED.is_deleted,
                version = students.version + 1,
                updated_at = NOW()
              WHERE students.institution_id = EXCLUDED.institution_id
            `, [
              op.recordId,
              user.institutionId,
              admissionNo,
              s.student_id || s.studentId || op.recordId,
              s.roll_no || s.rollNo || '',
              s.first_name || s.firstName || 'Student',
              s.middle_name || s.middleName || null,
              s.last_name || s.lastName || 'Scholar',
              s.class_grade || s.classGrade || '10',
              s.section || 'A',
              s.gender || 'Other',
              normalizeSyncDate(s.dob, '2012-05-15'),
              s.blood_group || s.bloodGroup || null,
              s.parent_name || s.parentName || s.fatherName || null,
              s.parent_phone || s.parentPhone || '+91 98765 00000',
              s.parent_email || s.parentEmail || null,
              s.father_name || s.fatherName || s.parentName || null,
              s.father_phone || s.fatherPhone || s.parentPhone || null,
              s.mother_name || s.motherName || null,
              s.mother_phone || s.motherPhone || null,
              s.emergency_contact || s.emergencyContact || null,
              s.address || null,
              s.city || null,
              s.state || null,
              s.pincode || null,
              commuteVal,
              transportOptedVal,
              s.bus_route || s.busRoute || null,
              s.bus_route_no || s.busRouteNo || null,
              s.bus_stop || s.busStop || null,
              s.hostel_block || s.hostelBlock || null,
              s.hostel_room_no || s.hostelRoomNo || null,
              s.hostel_bed_no || s.hostelBedNo || null,
              s.previous_school || s.previousSchool || null,
              s.admission_date || s.admissionDate || null,
              s.academic_year || s.academicYear || null,
              s.medical_alerts || s.medicalAlerts || null,
              s.status || 'Active',
              s.photo_url || s.photoUrl || null,
              Number(s.fee_balance !== undefined ? s.fee_balance : (s.feeBalance !== undefined ? s.feeBalance : 0)),
              isDeletedVal,
              serverVersion
            ]);
          } else if (op.entityType === 'staff') {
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
            const em = op.payload || {};
            const examId = em.exam_id || em.examId;
            const studentId = em.student_id || em.studentId;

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
              ON CONFLICT (institution_id, receipt_no) DO NOTHING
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
          } else if (op.entityType === 'library_book') {
            const b = op.payload || {};
            await db.query(`
              INSERT INTO library_books (
                id, institution_id, title, author, isbn, accession_no, category,
                shelf_no, total_copies, available_copies, status, version, created_at, updated_at
              ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, NOW(), NOW())
              ON CONFLICT (id) DO UPDATE SET
                title = EXCLUDED.title,
                author = EXCLUDED.author,
                isbn = EXCLUDED.isbn,
                accession_no = EXCLUDED.accession_no,
                category = EXCLUDED.category,
                shelf_no = EXCLUDED.shelf_no,
                total_copies = EXCLUDED.total_copies,
                available_copies = EXCLUDED.available_copies,
                status = EXCLUDED.status,
                version = library_books.version + 1,
                updated_at = NOW()
              WHERE library_books.institution_id = EXCLUDED.institution_id
            `, [
              op.recordId, user.institutionId,
              b.title || 'Book Title', b.author || 'Author', b.isbn || '', b.accessionNo || b.accession_no || '',
              b.category || 'Academic', b.shelfNo || b.shelf_no || b.shelfLocation || b.shelf_location || 'A-1',
              Number(b.totalCopies ?? b.total_copies ?? 1), Number(b.availableCopies ?? b.available_copies ?? 1),
              b.status || 'Available', serverVersion
            ]);
          } else if (op.entityType === 'library_circulation') {
            const lc = op.payload || {};
            await db.query(`
              INSERT INTO library_circulations (
                id, institution_id, book_id, book_title, accession_no, borrower_type, borrower_id,
                borrower_name, class_or_dept, issue_date, due_date, return_date, renewal_count, fine_amount, status, remarks, version, created_at, updated_at
              ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, NOW(), NOW())
              ON CONFLICT (id) DO UPDATE SET
                return_date = EXCLUDED.return_date,
                renewal_count = EXCLUDED.renewal_count,
                fine_amount = EXCLUDED.fine_amount,
                status = EXCLUDED.status,
                remarks = EXCLUDED.remarks,
                version = library_circulations.version + 1,
                updated_at = NOW()
              WHERE library_circulations.institution_id = EXCLUDED.institution_id
            `, [
              op.recordId, user.institutionId,
              lc.bookId || lc.book_id || '', lc.bookTitle || lc.book_title || '',
              lc.accessionNo || lc.accession_no || '',
              lc.borrowerType || lc.borrower_type || 'Student', lc.borrowerId || lc.borrower_id || '',
              lc.borrowerName || lc.borrower_name || '', lc.classOrDept || lc.class_or_dept || '',
              lc.issueDate || lc.issue_date || nowIso.split('T')[0],
              lc.dueDate || lc.due_date || nowIso.split('T')[0], lc.returnDate || lc.return_date || null,
              Number(lc.renewalCount ?? lc.renewal_count ?? 0),
              Number(lc.fineAmount ?? lc.fine_amount ?? 0), lc.status || 'Issued', lc.remarks || '',
              serverVersion
            ]);
          } else if (op.entityType === 'transport_vehicle') {
            const v = op.payload || {};
            await db.query(`
              INSERT INTO transport_vehicles (
                id, institution_id, bus_no, registration_no, route_name, stops, driver_name, driver_phone,
                capacity, occupied, status, fitness_expiry, insurance_expiry, monthly_fee, version, created_at, updated_at
              ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, NOW(), NOW())
              ON CONFLICT (id) DO UPDATE SET
                bus_no = EXCLUDED.bus_no,
                registration_no = EXCLUDED.registration_no,
                route_name = EXCLUDED.route_name,
                stops = EXCLUDED.stops,
                driver_name = EXCLUDED.driver_name,
                driver_phone = EXCLUDED.driver_phone,
                capacity = EXCLUDED.capacity,
                occupied = EXCLUDED.occupied,
                status = EXCLUDED.status,
                monthly_fee = EXCLUDED.monthly_fee,
                version = transport_vehicles.version + 1,
                updated_at = NOW()
              WHERE transport_vehicles.institution_id = EXCLUDED.institution_id
            `, [
              op.recordId, user.institutionId,
              v.busNo || v.bus_no || 'BUS-01', v.registrationNo || v.registration_no || '',
              v.routeName || v.route_name || '', JSON.stringify(Array.isArray(v.stops) ? v.stops : []),
              v.driverName || v.driver_name || '', v.driverPhone || v.driver_phone || '',
              Number(v.capacity || 40), Number(v.occupied || 0), v.status || 'On Route',
              v.fitnessExpiry || v.fitness_expiry || null, v.insuranceExpiry || v.insurance_expiry || null,
              Number(v.monthlyFee ?? v.monthly_fee ?? 0), serverVersion
            ]);
          } else if (op.entityType === 'hostel_allocation') {
            const ha = op.payload || {};
            await db.query(`
              INSERT INTO hostel_allocations (
                id, institution_id, student_id, student_name, class_grade, gender, block_name,
                room_no, bed_no, warden_name, mess_plan, parent_phone, room_type, hostel_fee, fee_paid, status, version, created_at, updated_at
              ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, NOW(), NOW())
              ON CONFLICT (id) DO UPDATE SET
                block_name = EXCLUDED.block_name,
                room_no = EXCLUDED.room_no,
                bed_no = EXCLUDED.bed_no,
                mess_plan = EXCLUDED.mess_plan,
                fee_paid = EXCLUDED.fee_paid,
                status = EXCLUDED.status,
                version = hostel_allocations.version + 1,
                updated_at = NOW()
              WHERE hostel_allocations.institution_id = EXCLUDED.institution_id
            `, [
              op.recordId, user.institutionId,
              ha.studentId || ha.student_id || '', ha.studentName || ha.student_name || '',
              ha.classGrade || ha.class_grade || '', ha.gender || 'Male',
              ha.block || ha.blockName || ha.block_name || 'Block A', ha.roomNo || ha.room_no || '101',
              ha.bedNo || ha.bed_no || 'B1', ha.wardenName || ha.warden_name || '',
              ha.messPlan || ha.mess_plan || 'Veg', ha.parentPhone || ha.parent_phone || '',
              ha.roomType || ha.room_type || 'Non-AC (4 Sharing)', Number(ha.hostelFee ?? ha.hostel_fee ?? 0),
              Boolean(ha.feePaid ?? ha.fee_paid ?? false), ha.status || 'In Hostel', serverVersion
            ]);
          } else if (op.entityType === 'hostel_leave') {
            const hl = op.payload || {};
            await db.query(`
              INSERT INTO hostel_leaves (
                id, institution_id, hostel_student_id, student_name, room_no, block_name,
                leave_type, reason, out_date, out_time, expected_return_date, expected_return_time,
                actual_return_date, guardian_name, guardian_phone, status, approved_by, version, created_at, updated_at
              ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, NOW(), NOW())
              ON CONFLICT (id) DO UPDATE SET
                actual_return_date = EXCLUDED.actual_return_date,
                status = EXCLUDED.status,
                approved_by = EXCLUDED.approved_by,
                version = hostel_leaves.version + 1,
                updated_at = NOW()
              WHERE hostel_leaves.institution_id = EXCLUDED.institution_id
            `, [
              op.recordId, user.institutionId,
              hl.hostelStudentId || hl.hostel_student_id || '', hl.studentName || hl.student_name || '',
              hl.roomNo || hl.room_no || '', hl.block || hl.blockName || hl.block_name || '',
              hl.leaveType || hl.leave_type || 'Weekend Pass', hl.reason || '',
              hl.outDate || hl.out_date || nowIso.split('T')[0], hl.outTime || hl.out_time || '09:00',
              hl.expectedReturnDate || hl.expected_return_date || nowIso.split('T')[0],
              hl.expectedReturnTime || hl.expected_return_time || '18:00',
              hl.actualReturnDate || hl.actual_return_date || null,
              hl.guardianName || hl.guardian_name || '', hl.guardianPhone || hl.guardian_phone || '',
              hl.status || 'Approved', hl.approvedBy || hl.approved_by || user.fullName, serverVersion
            ]);
          } else if (op.entityType === 'admission_enquiry') {
            const enq = op.payload || {};
            await db.query(`
              INSERT INTO admission_enquiries (
                id, institution_id, enquiry_no, student_name, applying_for_class, parent_name,
                parent_phone, parent_email, previous_school, source, status, follow_up_date, remarks, assigned_to, version, created_at, updated_at
              ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, NOW(), NOW())
              ON CONFLICT (id) DO UPDATE SET
                student_name = EXCLUDED.student_name,
                applying_for_class = EXCLUDED.applying_for_class,
                parent_name = EXCLUDED.parent_name,
                parent_phone = EXCLUDED.parent_phone,
                status = EXCLUDED.status,
                follow_up_date = EXCLUDED.follow_up_date,
                remarks = EXCLUDED.remarks,
                version = admission_enquiries.version + 1,
                updated_at = NOW()
              WHERE admission_enquiries.institution_id = EXCLUDED.institution_id
            `, [
              op.recordId, user.institutionId,
              enq.enquiryNo || enq.enquiry_no || `ENQ-${Date.now()}`,
              enq.studentName || enq.student_name || '', enq.applyingForClass || enq.applying_for_class || enq.classGrade || 'Grade 1',
              enq.parentName || enq.parent_name || '', enq.parentPhone || enq.parent_phone || '',
              enq.parentEmail || enq.parent_email || '', enq.previousSchool || enq.previous_school || '',
              enq.source || 'Walk-In', enq.status || 'New', enq.followUpDate || enq.follow_up_date || null,
              enq.remarks || enq.notes || '', enq.assignedTo || enq.assigned_to || user.fullName, serverVersion
            ]);
          } else if (op.entityType === 'homework_assignment') {
            const hw = op.payload || {};
            await db.query(`
              INSERT INTO homework_assignments (
                id, institution_id, title, subject, class_grade, section, description,
                due_date, assigned_by, attachment_url, max_marks, status, version, created_at, updated_at
              ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, NOW(), NOW())
              ON CONFLICT (id) DO UPDATE SET
                title = EXCLUDED.title,
                subject = EXCLUDED.subject,
                description = EXCLUDED.description,
                due_date = EXCLUDED.due_date,
                status = EXCLUDED.status,
                version = homework_assignments.version + 1,
                updated_at = NOW()
              WHERE homework_assignments.institution_id = EXCLUDED.institution_id
            `, [
              op.recordId, user.institutionId,
              hw.title || 'Homework Assignment', hw.subject || 'General',
              hw.classGrade || hw.class_grade || 'Grade 10', hw.section || 'A',
              hw.description || '', hw.dueDate || hw.due_date || nowIso.split('T')[0],
              hw.assignedBy || hw.assigned_by || user.fullName, hw.attachmentUrl || hw.attachment_url || '',
              Number(hw.maxMarks ?? hw.max_marks ?? 100), hw.status || 'Active', serverVersion
            ]);
          } else if (op.entityType === 'school_event') {
            const ev = op.payload || {};
            await db.query(`
              INSERT INTO school_events (
                id, institution_id, title, date, category, description, audience, location, organizer, version, created_at, updated_at
              ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NOW(), NOW())
              ON CONFLICT (id) DO UPDATE SET
                title = EXCLUDED.title,
                date = EXCLUDED.date,
                category = EXCLUDED.category,
                description = EXCLUDED.description,
                audience = EXCLUDED.audience,
                location = EXCLUDED.location,
                version = school_events.version + 1,
                updated_at = NOW()
              WHERE school_events.institution_id = EXCLUDED.institution_id
            `, [
              op.recordId, user.institutionId,
              ev.title || 'School Event', ev.date || nowIso.split('T')[0],
              ev.category || 'Academic', ev.description || '', ev.audience || 'All',
              ev.location || 'Main Campus', ev.organizer || user.fullName, serverVersion
            ]);
          } else if (op.entityType === 'campus_voucher') {
            const vc = op.payload || {};
            await db.query(`
              INSERT INTO campus_vouchers (
                id, institution_id, voucher_no, date, category, type, description,
                amount, payment_mode, authorized_by, created_at
              ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NOW())
              ON CONFLICT (id) DO UPDATE SET
                description = EXCLUDED.description,
                amount = EXCLUDED.amount,
                payment_mode = EXCLUDED.payment_mode
              WHERE campus_vouchers.institution_id = EXCLUDED.institution_id
            `, [
              op.recordId, user.institutionId,
              vc.voucherNo || vc.voucher_no || `VCH-${Date.now()}`,
              vc.date || nowIso.split('T')[0], vc.category || 'Operational',
              vc.type || 'Expense', vc.description || '', Number(vc.amount || 0),
              vc.paymentMode || vc.payment_mode || 'Bank Transfer',
              vc.authorizedBy || vc.authorized_by || user.fullName
            ]);
          } else if (op.entityType === 'inventory_asset') {
            const ia = op.payload || {};
            await db.query(`
              INSERT INTO inventory_assets (
                id, institution_id, item_name, category, quantity, unit, location, condition_status, last_updated, created_at
              ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW())
              ON CONFLICT (id) DO UPDATE SET
                item_name = EXCLUDED.item_name,
                category = EXCLUDED.category,
                quantity = EXCLUDED.quantity,
                location = EXCLUDED.location,
                condition_status = EXCLUDED.condition_status,
                last_updated = EXCLUDED.last_updated
              WHERE inventory_assets.institution_id = EXCLUDED.institution_id
            `, [
              op.recordId, user.institutionId,
              ia.itemName || ia.item_name || 'Asset', ia.category || 'General',
              Number(ia.quantity || 1), ia.unit || 'Units', ia.location || 'Store Room',
              ia.condition || ia.conditionStatus || ia.condition_status || 'Good',
              nowIso.split('T')[0]
            ]);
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
            op.action, user.id, op.clientTimestamp || nowIso,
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
          created_at: nowIso
        });
        continue;
      }

      // Step E: Mirror Committed Entity Mutation & Operation Log to Local Store
      if (op.action === 'DELETE') {
        if (op.entityType === 'student') {
          state.students = state.students.filter(
            (s: any) => !(s.id === op.recordId && s.institution_id === user.institutionId)
          );
        } else if (op.entityType === 'staff') {
          state.staff = state.staff.filter(
            (st: any) => !(st.id === op.recordId && st.institution_id === user.institutionId)
          );
        } else if (op.entityType === 'class') {
          state.classes = state.classes.filter(
            (c: any) => !(c.id === op.recordId && c.institution_id === user.institutionId)
          );
        } else if (op.entityType === 'exam') {
          state.exams = state.exams.filter(
            (ex: any) => !(ex.id === op.recordId && ex.institution_id === user.institutionId)
          );
        } else if (op.entityType === 'exam_mark') {
          state.exam_marks = state.exam_marks.filter(
            (em: any) => !(em.id === op.recordId && em.institution_id === user.institutionId)
          );
        } else if (op.entityType === 'attendance') {
          state.student_attendance = state.student_attendance.filter(
            (a: any) => !(a.id === op.recordId && a.institution_id === user.institutionId)
          );
        } else if (op.entityType === 'library_book') {
          state.library_books = (state.library_books || []).filter(
            (b: any) => !(b.id === op.recordId && b.institution_id === user.institutionId)
          );
        } else if (op.entityType === 'transport_vehicle') {
          state.transport_vehicles = (state.transport_vehicles || []).filter(
            (v: any) => !(v.id === op.recordId && v.institution_id === user.institutionId)
          );
        } else if (op.entityType === 'hostel_allocation') {
          state.hostel_allocations = (state.hostel_allocations || []).filter(
            (h: any) => !(h.id === op.recordId && h.institution_id === user.institutionId)
          );
        } else if (op.entityType === 'school_event') {
          state.school_events = (state.school_events || []).filter(
            (ev: any) => !(ev.id === op.recordId && ev.institution_id === user.institutionId)
          );
        }
      } else if (op.entityType === 'student') {
        const s = op.payload || {};
        const idx = state.students.findIndex(
          (item: any) => item.id === op.recordId && item.institution_id === user.institutionId
        );
        const studentRecord = {
          ...(idx !== -1 ? state.students[idx] : {}),
          ...s,
          id: op.recordId,
          institution_id: user.institutionId,
          admission_no: s.admission_no || s.admissionNo || s.studentId || (idx !== -1 ? state.students[idx].admission_no : `TV-${op.recordId.slice(-6)}`),
          student_id: s.student_id || s.studentId || (idx !== -1 ? state.students[idx].student_id : op.recordId),
          roll_no: s.roll_no || s.rollNo || (idx !== -1 ? state.students[idx].roll_no : ''),
          first_name: s.first_name || s.firstName || (idx !== -1 ? state.students[idx].first_name : 'Student'),
          middle_name: s.middle_name ?? s.middleName ?? (idx !== -1 ? state.students[idx].middle_name : ''),
          last_name: s.last_name || s.lastName || (idx !== -1 ? state.students[idx].last_name : 'Scholar'),
          class_grade: s.class_grade || s.classGrade || (idx !== -1 ? state.students[idx].class_grade : '10'),
          section: s.section || (idx !== -1 ? state.students[idx].section : 'A'),
          gender: s.gender || (idx !== -1 ? state.students[idx].gender : 'Other'),
          dob: s.dob || (idx !== -1 ? state.students[idx].dob : '2012-05-15'),
          blood_group: s.blood_group ?? s.bloodGroup ?? (idx !== -1 ? state.students[idx].blood_group : ''),
          parent_name: s.parent_name ?? s.parentName ?? s.fatherName ?? (idx !== -1 ? state.students[idx].parent_name : ''),
          parent_phone: s.parent_phone || s.parentPhone || (idx !== -1 ? state.students[idx].parent_phone : '+91 98765 00000'),
          parent_email: s.parent_email ?? s.parentEmail ?? (idx !== -1 ? state.students[idx].parent_email : ''),
          father_name: s.father_name ?? s.fatherName ?? s.parentName ?? (idx !== -1 ? state.students[idx].father_name : ''),
          father_phone: s.father_phone ?? s.fatherPhone ?? s.parentPhone ?? (idx !== -1 ? state.students[idx].father_phone : ''),
          mother_name: s.mother_name ?? s.motherName ?? (idx !== -1 ? state.students[idx].mother_name : ''),
          mother_phone: s.mother_phone ?? s.motherPhone ?? (idx !== -1 ? state.students[idx].mother_phone : ''),
          emergency_contact: s.emergency_contact ?? s.emergencyContact ?? (idx !== -1 ? state.students[idx].emergency_contact : ''),
          address: s.address ?? (idx !== -1 ? state.students[idx].address : ''),
          city: s.city ?? (idx !== -1 ? state.students[idx].city : ''),
          state: s.state ?? (idx !== -1 ? state.students[idx].state : ''),
          pincode: s.pincode ?? (idx !== -1 ? state.students[idx].pincode : ''),
          commute_type: s.commute_type || s.commuteType || (idx !== -1 ? state.students[idx].commute_type : 'Day Scholar'),
          transport_opted: Boolean(s.transport_opted ?? s.transportOpted ?? (idx !== -1 ? state.students[idx].transport_opted : false)),
          bus_route: s.bus_route ?? s.busRoute ?? (idx !== -1 ? state.students[idx].bus_route : ''),
          bus_route_no: s.bus_route_no ?? s.busRouteNo ?? (idx !== -1 ? state.students[idx].bus_route_no : ''),
          bus_stop: s.bus_stop ?? s.busStop ?? (idx !== -1 ? state.students[idx].bus_stop : ''),
          hostel_block: s.hostel_block ?? s.hostelBlock ?? (idx !== -1 ? state.students[idx].hostel_block : ''),
          hostel_room_no: s.hostel_room_no ?? s.hostelRoomNo ?? (idx !== -1 ? state.students[idx].hostel_room_no : ''),
          hostel_bed_no: s.hostel_bed_no ?? s.hostelBedNo ?? (idx !== -1 ? state.students[idx].hostel_bed_no : ''),
          previous_school: s.previous_school ?? s.previousSchool ?? (idx !== -1 ? state.students[idx].previous_school : ''),
          academic_year: s.academic_year ?? s.academicYear ?? (idx !== -1 ? state.students[idx].academic_year : ''),
          photo_url: s.photo_url ?? s.photoUrl ?? (idx !== -1 ? state.students[idx].photo_url : ''),
          is_deleted: Boolean(s.is_deleted ?? s.isDeleted ?? (idx !== -1 ? state.students[idx].is_deleted : false)),
          fee_balance: Number(
            s.fee_balance !== undefined
              ? s.fee_balance
              : s.feeBalance !== undefined
              ? s.feeBalance
              : idx !== -1
              ? state.students[idx].fee_balance || 0
              : 0
          ),
          status: s.status || (idx !== -1 ? state.students[idx].status : 'Active'),
          version: serverVersion,
          created_at: idx !== -1 ? state.students[idx].created_at : nowIso,
          updated_at: nowIso
        };
        if (idx !== -1) state.students[idx] = studentRecord;
        else state.students.push(studentRecord);
      } else if (op.entityType === 'staff') {
        const st = op.payload || {};
        const idx = state.staff.findIndex(
          (item: any) => item.id === op.recordId && item.institution_id === user.institutionId
        );
        const staffRecord = {
          ...(idx !== -1 ? state.staff[idx] : {}),
          ...st,
          id: op.recordId,
          institution_id: user.institutionId,
          emp_id: st.emp_id || st.employeeCode || st.empId || (idx !== -1 ? state.staff[idx].emp_id : `EMP-${op.recordId.slice(-6)}`),
          name: st.name || st.fullName || (idx !== -1 ? state.staff[idx].name : 'Staff Member'),
          role: st.role || (idx !== -1 ? state.staff[idx].role : 'Teacher'),
          designation: st.designation || (idx !== -1 ? state.staff[idx].designation : 'Staff'),
          department: st.department || (idx !== -1 ? state.staff[idx].department : 'General'),
          phone: st.phone || (idx !== -1 ? state.staff[idx].phone : '+91 98765 00000'),
          email: st.email || (idx !== -1 ? state.staff[idx].email : 'staff@teqverse.in'),
          salary_basic: Number(st.salary_basic || st.salaryBasic || (idx !== -1 ? state.staff[idx].salary_basic : 35000)),
          status: st.status || (idx !== -1 ? state.staff[idx].status : 'Active'),
          version: serverVersion,
          created_at: idx !== -1 ? state.staff[idx].created_at : nowIso,
          updated_at: nowIso
        };
        if (idx !== -1) state.staff[idx] = staffRecord;
        else state.staff.push(staffRecord);
      } else if (op.entityType === 'class') {
        const c = op.payload || {};
        const idx = state.classes.findIndex(
          (item: any) => item.id === op.recordId && item.institution_id === user.institutionId
        );
        const classRecord = {
          ...(idx !== -1 ? state.classes[idx] : {}),
          ...c,
          id: op.recordId,
          institution_id: user.institutionId,
          name: c.name || c.classGrade || (idx !== -1 ? state.classes[idx].name : 'Class'),
          grade_level: Number(c.grade_level || c.gradeLevel || (idx !== -1 ? state.classes[idx].grade_level : 1)),
          room_number: c.room_number || c.roomNumber || (idx !== -1 ? state.classes[idx].room_number : ''),
          sections: c.sections || (c.section ? [c.section] : idx !== -1 ? state.classes[idx].sections : ['A']),
          class_teacher_id: c.class_teacher_id || c.classTeacherId || (idx !== -1 ? state.classes[idx].class_teacher_id : null),
          version: serverVersion,
          created_at: idx !== -1 ? state.classes[idx].created_at : nowIso,
          updated_at: nowIso
        };
        if (idx !== -1) state.classes[idx] = classRecord;
        else state.classes.push(classRecord);
      } else if (op.entityType === 'exam') {
        const ex = op.payload || {};
        const idx = state.exams.findIndex(
          (item: any) => item.id === op.recordId && item.institution_id === user.institutionId
        );
        const examRecord = {
          ...(idx !== -1 ? state.exams[idx] : {}),
          ...ex,
          id: op.recordId,
          institution_id: user.institutionId,
          name: ex.name || (idx !== -1 ? state.exams[idx].name : 'Terminal Examination'),
          academic_year: ex.academic_year || ex.academicYear || (idx !== -1 ? state.exams[idx].academic_year : '2025-2026'),
          start_date: ex.start_date || ex.startDate || (idx !== -1 ? state.exams[idx].start_date : nowIso.split('T')[0]),
          end_date: ex.end_date || ex.endDate || (idx !== -1 ? state.exams[idx].end_date : nowIso.split('T')[0]),
          status: ex.status || (idx !== -1 ? state.exams[idx].status : 'Upcoming'),
          applicable_classes: ex.applicable_classes || ex.applicableClasses || (idx !== -1 ? state.exams[idx].applicable_classes : ['10']),
          version: serverVersion,
          created_at: idx !== -1 ? state.exams[idx].created_at : nowIso,
          updated_at: nowIso
        };
        if (idx !== -1) state.exams[idx] = examRecord;
        else state.exams.push(examRecord);
      } else if (op.entityType === 'exam_mark') {
        const em = op.payload || {};
        const examId = em.exam_id || em.examId;
        const studentId = em.student_id || em.studentId;
        const subjectId = em.subject_id || em.subjectId || 'Subject';
        const idx = state.exam_marks.findIndex(
          (item: any) =>
            item.institution_id === user.institutionId &&
            (item.id === op.recordId ||
              (item.exam_id === examId && item.student_id === studentId && item.subject_id === subjectId))
        );
        const markRecord = {
          ...(idx !== -1 ? state.exam_marks[idx] : {}),
          ...em,
          id: idx !== -1 ? state.exam_marks[idx].id : op.recordId,
          institution_id: user.institutionId,
          exam_id: examId,
          student_id: studentId,
          subject_id: subjectId,
          marks_obtained: Number(
            em.marks_obtained !== undefined ? em.marks_obtained : em.marksObtained !== undefined ? em.marksObtained : 0
          ),
          max_marks: Number(
            em.max_marks !== undefined ? em.max_marks : em.maxMarks !== undefined ? em.maxMarks : 100
          ),
          grade: em.grade || 'A',
          teacher_remarks: em.teacher_remarks || em.teacherRemarks || '',
          approved_by: em.approved_by || em.approvedBy || user.fullName,
          version: serverVersion,
          created_at: idx !== -1 ? state.exam_marks[idx].created_at : nowIso,
          updated_at: nowIso
        };
        if (idx !== -1) state.exam_marks[idx] = markRecord;
        else state.exam_marks.push(markRecord);
      } else if (op.entityType === 'attendance') {
        const a = op.payload || {};
        const studentId = a.studentId || a.student_id;
        const dateStr = a.date || nowIso.split('T')[0];
        const idx = state.student_attendance.findIndex(
          (item: any) =>
            item.institution_id === user.institutionId &&
            (item.id === op.recordId || (item.student_id === studentId && item.date === dateStr))
        );
        const attRecord = {
          ...(idx !== -1 ? state.student_attendance[idx] : {}),
          ...a,
          id: idx !== -1 ? state.student_attendance[idx].id : op.recordId,
          institution_id: user.institutionId,
          date: dateStr,
          student_id: studentId,
          student_name: a.studentName || a.student_name || 'Scholar',
          class_grade: a.classGrade || a.class_grade || '10',
          section: a.section || 'A',
          status: a.status || 'PRESENT',
          punch_time: a.punchTime || a.punch_time || nowIso,
          verification_mode: a.verificationMode || a.verification_mode || 'MANUAL',
          remarks: a.remarks || '',
          version: serverVersion,
          created_at: idx !== -1 ? state.student_attendance[idx].created_at : nowIso,
          updated_at: nowIso
        };
        if (idx !== -1) state.student_attendance[idx] = attRecord;
        else state.student_attendance.push(attRecord);
      } else if (op.entityType === 'fee_payment') {
        const p = op.payload || {};
        const studentId = p.studentId || p.student_id;
        const amt = Number(p.amountPaid || p.amount_paid || 0);
        const receiptNo = p.receiptNo || p.receipt_no || `REC-${Date.now()}`;
        const paymentRecord = {
          ...p,
          id: op.recordId,
          institution_id: user.institutionId,
          receipt_no: receiptNo,
          student_id: studentId,
          student_name: p.studentName || p.student_name || '',
          admission_no: p.admissionNo || p.admission_no || '',
          class_grade: p.classGrade || p.class_grade || '',
          amount_paid: amt,
          payment_mode: p.paymentMode || p.payment_mode || 'Cash',
          payment_date: p.paymentDate || p.payment_date || nowIso.split('T')[0],
          transaction_ref: p.transactionRef || p.transaction_ref || '',
          fee_heads_breakdown: p.feeHeadsBreakdown || p.fee_heads_breakdown || [],
          collected_by: p.collectedBy || user.fullName,
          is_cancelled: false,
          version: serverVersion,
          created_at: nowIso,
          updated_at: nowIso
        };
        state.fee_payments.push(paymentRecord);

        const sIdx = state.students.findIndex(
          (s: any) => s.id === studentId && s.institution_id === user.institutionId
        );
        if (sIdx !== -1) {
          state.students[sIdx].fee_balance = Math.max(0, Number(state.students[sIdx].fee_balance || 0) - amt);
          state.students[sIdx].updated_at = nowIso;
        }
      } else if (
        op.entityType === 'permission_settings' ||
        op.entityType === 'admission_enquiry' ||
        op.entityType === 'homework_assignment' ||
        op.entityType === 'support_ticket' ||
        op.entityType === 'library_book' ||
        op.entityType === 'library_circulation' ||
        op.entityType === 'transport_vehicle' ||
        op.entityType === 'hostel_allocation' ||
        op.entityType === 'hostel_leave' ||
        op.entityType === 'school_event' ||
        op.entityType === 'campus_voucher' ||
        op.entityType === 'inventory_asset'
      ) {
        const collectionKeyMap: Record<string, string> = {
          permission_settings: 'permission_settings',
          admission_enquiry: 'admission_enquiries',
          homework_assignment: 'homework_assignments',
          support_ticket: 'support_tickets',
          library_book: 'library_books',
          library_circulation: 'library_circulations',
          transport_vehicle: 'transport_vehicles',
          hostel_allocation: 'hostel_allocations',
          hostel_leave: 'hostel_leaves',
          school_event: 'school_events',
          campus_voucher: 'campus_vouchers',
          inventory_asset: 'inventory_assets'
        };
        const collectionKey = collectionKeyMap[op.entityType] || 'support_tickets';
        if (!Array.isArray((state as any)[collectionKey])) {
          (state as any)[collectionKey] = [];
        }
        const list: any[] = (state as any)[collectionKey];
        const idx = list.findIndex(
          (item: any) => item.id === op.recordId && item.institution_id === user.institutionId
        );
        const rec = {
          ...(idx !== -1 ? list[idx] : {}),
          ...(op.payload || {}),
          id: op.recordId,
          institution_id: user.institutionId,
          version: serverVersion,
          created_at: idx !== -1 ? list[idx].created_at : nowIso,
          updated_at: nowIso
        };
        if (idx !== -1) list[idx] = rec;
        else list.unshift(rec);
      }

      state.sync_operations_log.push({
        operation_id: op.operationId,
        institution_id: user.institutionId,
        idempotency_key: op.idempotencyKey,
        entity_type: op.entityType,
        record_id: op.recordId,
        action: op.action,
        actor_id: user.id,
        client_timestamp: op.clientTimestamp,
        processed_at: nowIso,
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
    publicId: raw.public_id || raw.publicId || null,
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
    fatherName: raw.father_name || raw.fatherName || '',
    fatherPhone: raw.father_phone || raw.fatherPhone || '',
    motherName: raw.mother_name || raw.motherName || '',
    motherPhone: raw.mother_phone || raw.motherPhone || '',
    emergencyContact: raw.emergency_contact || raw.emergencyContact || '',
    city: raw.city || '',
    state: raw.state || '',
    pincode: raw.pincode || '',
    dob: raw.dob ? String(raw.dob).split('T')[0] : '',
    status: raw.status || 'Active',
    gender: raw.gender || 'Male',
    commuteType: raw.commute_type || raw.commuteType || 'Day Scholar',
    transportOpted: Boolean(raw.transport_opted ?? raw.transportOpted ?? String(raw.commute_type || raw.commuteType || '').includes('Bus')),
    busRoute: raw.bus_route || raw.busRoute || '',
    busRouteNo: raw.bus_route_no || raw.busRouteNo || '',
    busStop: raw.bus_stop || raw.busStop || '',
    hostelBlock: raw.hostel_block || raw.hostelBlock || '',
    hostelRoomNo: raw.hostel_room_no || raw.hostelRoomNo || '',
    hostelBedNo: raw.hostel_bed_no || raw.hostelBedNo || '',
    previousSchool: raw.previous_school || raw.previousSchool || '',
    previousBoard: raw.previous_board || raw.previousBoard || '',
    tcNumber: raw.tc_number || raw.tcNumber || '',
    admissionDate: raw.admission_date || raw.admissionDate || '',
    academicYear: raw.academic_year || raw.academicYear || '',
    medicalAlerts: raw.medical_alerts || raw.medicalAlerts || '',
    bloodGroup: raw.blood_group || raw.bloodGroup || '',
    address: raw.address || '',
    photoUrl: raw.photo_url || raw.photoUrl || '',
    feeBalance: raw.fee_balance !== undefined ? Number(raw.fee_balance) : (raw.feeBalance !== undefined ? Number(raw.feeBalance) : 0),
    feeTotalAssigned: raw.fee_total_assigned !== null && raw.fee_total_assigned !== undefined && raw.fee_total_assigned !== '' ? Number(raw.fee_total_assigned) : (raw.feeTotalAssigned !== null && raw.feeTotalAssigned !== undefined && raw.feeTotalAssigned !== '' ? Number(raw.feeTotalAssigned) : undefined),
    feeConcession: raw.fee_concession !== null && raw.fee_concession !== undefined && raw.fee_concession !== '' ? Number(raw.fee_concession) : (raw.feeConcession !== null && raw.feeConcession !== undefined && raw.feeConcession !== '' ? Number(raw.feeConcession) : 0),
    feeBreakdown: (() => {
      const b = raw.fee_breakdown ?? raw.feeBreakdown;
      if (!b) return {};
      if (typeof b === 'string') {
        try { const p = JSON.parse(b); return p && typeof p === 'object' && !Array.isArray(p) ? p : {}; } catch { return {}; }
      }
      return typeof b === 'object' && !Array.isArray(b) ? b : {};
    })(),
    feeNotes: raw.fee_notes || raw.feeNotes || '',
    feeUpdatedAt: raw.fee_updated_at || raw.feeUpdatedAt || null,
    isDeleted: Boolean(raw.is_deleted ?? raw.isDeleted ?? false),
    createdAt: raw.created_at || raw.createdAt || new Date().toISOString().split('T')[0],
    institutionId: raw.institution_id || raw.institutionId || ''
  };
}

router.get('/pull', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const rawSince = req.query.since as string | undefined;
  let sinceTimestamp = new Date(0).toISOString();
  if (rawSince && rawSince !== '0') {
    const parsedNum = Number(rawSince);
    const d = !isNaN(parsedNum) ? new Date(parsedNum) : new Date(rawSince);
    if (!isNaN(d.getTime())) {
      sinceTimestamp = d.toISOString();
    }
  }
  const user = req.user!;
  const normalizedRole = String(user.role || '').trim().toLowerCase();

  // Apply the same least-privilege permission matrix to sync downloads as to REST
  // endpoints. A tenant match alone does not authorize a role to download every module.
  const scopeDeltaForRole = async (source: any): Promise<any> => {
    const moduleByField: Record<string, string> = {
      students: 'students', staff: 'staff', attendance: 'attendance', feePayments: 'fees',
      classes: 'classes', exams: 'exams', examMarks: 'exams', documents: 'documents',
      virtualMeetings: 'meetings', serviceRequests: 'requests', documentRequests: 'documents',
      payrollRecords: 'payroll', libraryBooks: 'library', libraryCirculations: 'library',
      transportVehicles: 'transport', hostelAllocations: 'hostel', hostelLeaves: 'hostel',
      schoolEvents: 'events', campusVouchers: 'accounts', inventoryAssets: 'inventory',
      timetables: 'timetable', permissionSettings: 'roles', admissionEnquiries: 'admissions',
      homeworkAssignments: 'learning-hub', supportTickets: 'requests'
    };
    const permittedModules: Record<string, boolean> = {};
    // Student visibility also controls the aggregate student counters, even when
    // this delta contains no changed student rows.
    const requiredModules = new Set<string>(['students']);
    for (const [field, module] of Object.entries(moduleByField)) {
      if (Array.isArray(source[field]) && source[field].length > 0) requiredModules.add(module);
    }
    const deletedModuleByField: Record<string, string> = {
      students: 'students', staff: 'staff', classes: 'classes', exams: 'exams'
    };
    for (const [field, module] of Object.entries(deletedModuleByField)) {
      if (Array.isArray(source.deletedIds?.[field]) && source.deletedIds[field].length > 0) requiredModules.add(module);
    }
    await Promise.all(Array.from(requiredModules).map(async module => {
      permittedModules[module] = await hasUserPermission(user, module, 'view');
    }));
    const scoped = { ...source };
    for (const field of Object.keys(moduleByField)) {
      if (!permittedModules[moduleByField[field]]) scoped[field] = [];
    }
    const deleted = { ...(source.deletedIds || {}) };
    if (!permittedModules.students) deleted.students = [];
    if (!permittedModules.staff) deleted.staff = [];
    if (!permittedModules.classes) deleted.classes = [];
    if (!permittedModules.exams) deleted.exams = [];
    scoped.deletedIds = deleted;

    // Teachers and Class Teachers are restricted to their assigned class. If the
    // authenticated identity has no class assignment, fail closed with no roster.
    if (normalizedRole === 'teacher' || normalizedRole === 'class teacher') {
      const grade = String(user.classGrade || '').trim().toLowerCase();
      let assignedStudents: any[] = [];
      if (grade && db.engine === 'PostgreSQL') {
        assignedStudents = await db.query(
          'SELECT id FROM students WHERE institution_id = $1 AND LOWER(TRIM(class_grade)) = $2 AND COALESCE(is_deleted, FALSE) = FALSE',
          [user.institutionId, grade]
        );
      } else if (grade) {
        assignedStudents = (db.getLocalState().students || []).filter((row: any) =>
          String(row.institution_id || row.institutionId || '') === user.institutionId &&
          String(row.class_grade || row.classGrade || '').trim().toLowerCase() === grade &&
          !row.is_deleted && !row.isDeleted
        );
      }
      const studentIds = new Set(assignedStudents.map((row: any) => String(row.id)));
      const belongs = (row: any) => studentIds.has(String(row.student_id || row.studentId || ''));
      scoped.students = (scoped.students || []).filter((row: any) =>
        String(row.class_grade || row.classGrade || '').trim().toLowerCase() === grade && Boolean(grade));
      scoped.attendance = (scoped.attendance || []).filter(belongs);
      scoped.feePayments = [];
      scoped.examMarks = (scoped.examMarks || []).filter(belongs);
      scoped.exams = (scoped.exams || []).filter((row: any) => {
        const classes = row.applicable_classes || row.applicableClasses || [];
        return Array.isArray(classes) && classes.some((value: any) => String(value).trim().toLowerCase() === grade);
      });
      scoped.classes = (scoped.classes || []).filter((row: any) =>
        String(row.name || row.class_name || '').trim().toLowerCase() === grade);
      scoped.timetables = (scoped.timetables || []).filter((row: any) =>
        String(row.class_name || row.className || '').trim().toLowerCase() === grade);
      scoped.authoritativeCounts = {
        totalStudents: assignedStudents.length,
        nonDeletedStudents: assignedStudents.length,
        activeStudents: assignedStudents.length
      };
    } else if (!permittedModules.students) {
      scoped.authoritativeCounts = { totalStudents: 0, nonDeletedStudents: 0, activeStudents: 0 };
    }

    // A regular Staff login is a self-service identity, not an HR administrator.
    // The shared attendance delta is student attendance, so never expose it to Staff.
    // Payroll and requests are limited to the linked employee/user; missing linkage
    // fails closed rather than returning the entire school's payroll or ticket queue.
    if (normalizedRole === 'staff') {
      const ownIds = new Set([user.linkedEntityId, user.id].map(value => String(value || '').trim()).filter(Boolean));
      scoped.attendance = [];
      scoped.payrollRecords = (scoped.payrollRecords || []).filter((row: any) =>
        [row.staff_id, row.staffId, row.employee_id, row.employeeId, row.user_id, row.userId]
          .some(value => value != null && ownIds.has(String(value).trim()))
      );
      const ownsRequest = (row: any) =>
        [row.requester_id, row.requesterId, row.created_by, row.createdBy, row.created_by_id, row.user_id, row.userId, row.staff_id, row.staffId]
          .some(value => value != null && ownIds.has(String(value).trim()));
      scoped.serviceRequests = (scoped.serviceRequests || []).filter(ownsRequest);
      scoped.supportTickets = (scoped.supportTickets || []).filter(ownsRequest);
    }
    return scoped;
  };

  // Parent and Student accounts must never receive the school-wide sync snapshot.
  // Resolve their linked student IDs from the authenticated database identity, then
  // return only those students and their own attendance, fee, marks, homework, fleet, hostel and class schedule.
  if (normalizedRole === 'parent' || normalizedRole === 'student') {
    const emptyDelta = {
      students: [], staff: [], attendance: [], feePayments: [], classes: [], exams: [], examMarks: [],
      documents: [], virtualMeetings: [], serviceRequests: [], documentRequests: [], payrollRecords: [],
      libraryBooks: [], libraryCirculations: [], transportVehicles: [], hostelAllocations: [], hostelLeaves: [],
      schoolEvents: [], campusVouchers: [], inventoryAssets: [], timetables: [],
      permissionSettings: [], admissionEnquiries: [], homeworkAssignments: [], supportTickets: [],
      deletedIds: { students: [], staff: [], classes: [], exams: [] },
      authoritativeCounts: { totalStudents: 0, nonDeletedStudents: 0, activeStudents: 0 }
    };

    const normalizeClassMatch = (a: unknown, b: unknown) => {
      const sA = String(a || '').trim().toLowerCase().replace(/^(grade|class|std)\s+/i, '');
      const sB = String(b || '').trim().toLowerCase().replace(/^(grade|class|std)\s+/i, '');
      return Boolean(sA && sB && sA === sB);
    };

    const sanitizeStaffForPortal = (st: any) => ({
      id: st.id,
      name: st.name || st.fullName || '',
      role: st.role || 'Teacher',
      designation: st.designation || st.role || 'Teacher',
      department: st.department || 'Academic',
      email: st.email || '',
      phone: st.phone || '',
      assignedClasses: st.assigned_classes || st.assignedClasses || []
    });

    try {
      const linkedIds = new Set<string>((user.linkedStudentIds || []).map(value => String(value || '').trim()).filter(Boolean));
      if (normalizedRole === 'student') {
        const ownStudentId = String(user.studentId || user.linkedEntityId || '').trim();
        if (ownStudentId) linkedIds.add(ownStudentId);
      } else {
        if (user.studentId) linkedIds.add(String(user.studentId).trim());
        const guardianId = String(user.linkedEntityId || '').trim();
        if (db.engine === 'PostgreSQL') {
          const guardianLinks = await db.query(
            `SELECT DISTINCT sg.student_id
               FROM student_guardians sg
               LEFT JOIN guardian_profiles gp ON gp.id = sg.guardian_id AND gp.institution_id = sg.institution_id
              WHERE sg.institution_id = $1
                AND (gp.linked_user_id = $2 OR ($3 <> '' AND sg.guardian_id = $3))`,
            [user.institutionId, user.id, guardianId]
          ).catch(() => []);
          guardianLinks.forEach((row: any) => row.student_id && linkedIds.add(String(row.student_id)));
          const pslLinks = await db.query(
            `SELECT student_id FROM parent_student_links WHERE institution_id = $1 AND parent_user_id = $2`,
            [user.institutionId, user.id]
          ).catch(() => []);
          pslLinks.forEach((row: any) => row.student_id && linkedIds.add(String(row.student_id)));
        } else {
          const localState = db.getLocalState();
          const guardianIds = new Set<string>(guardianId ? [guardianId] : []);
          for (const gp of localState.guardian_profiles || []) {
            if (String(gp.institution_id) === String(user.institutionId) && String(gp.linked_user_id || '') === String(user.id)) {
              guardianIds.add(String(gp.id));
            }
          }
          for (const sg of localState.student_guardians || []) {
            if (String(sg.institution_id) === String(user.institutionId) && guardianIds.has(String(sg.guardian_id)) && sg.student_id) {
              linkedIds.add(String(sg.student_id));
            }
          }
          for (const psl of localState.parent_student_links || []) {
            if (String(psl.institution_id) === String(user.institutionId) && String(psl.parent_user_id) === String(user.id) && psl.student_id) {
              linkedIds.add(String(psl.student_id));
            }
          }
        }
      }

      const requestedStudentIds = Array.from(linkedIds).filter(Boolean);
      if (!requestedStudentIds.length) {
        res.json({ success: true, serverTimestamp: new Date().toISOString(), institutionId: user.institutionId, authoritativeCounts: emptyDelta.authoritativeCounts, delta: emptyDelta, changes: emptyDelta });
        return;
      }

      if (db.engine !== 'PostgreSQL') {
        const localState = db.getLocalState();
        const allowSet = new Set(requestedStudentIds);
        const ownedStudents = (localState.students || []).filter(
          (row: any) => String(row.institution_id || row.institutionId) === String(user.institutionId) && allowSet.has(String(row.id)) && !row.is_deleted && !row.isDeleted
        );
        if (!ownedStudents.length) {
          res.json({ success: true, serverTimestamp: new Date().toISOString(), institutionId: user.institutionId, authoritativeCounts: emptyDelta.authoritativeCounts, delta: emptyDelta, changes: emptyDelta });
          return;
        }
        const sinceOk = (item: any) => (item.updated_at ? item.updated_at > sinceTimestamp : true);
        const instMatch = (item: any) => String(item.institution_id || item.institutionId) === String(user.institutionId);
        const ownedIdSet = new Set(ownedStudents.map((s: any) => String(s.id)));
        const ownedClassGrades = ownedStudents.map((s: any) => String(s.class_grade || s.classGrade || '')).filter(Boolean);
        const ownedSections = ownedStudents.map((s: any) => String(s.section || 'A')).filter(Boolean);
        const ownedRoutes = ownedStudents.map((s: any) => String(s.bus_route || s.busRoute || '').trim().toLowerCase()).filter(Boolean);
        const ownedRouteNos = ownedStudents.map((s: any) => String(s.bus_route_no || s.busRouteNo || '').trim().toLowerCase()).filter(Boolean);

        const matchedClasses = (localState.classes || []).filter((c: any) => instMatch(c) && ownedClassGrades.some((g) => normalizeClassMatch(c.name || c.className, g)));
        const teacherIdSet = new Set(matchedClasses.map((c: any) => String(c.class_teacher_id || c.classTeacherId || '')).filter(Boolean));
        const matchedStaff = (localState.staff || [])
          .filter((st: any) => instMatch(st) && !st.is_deleted && !st.isDeleted && teacherIdSet.has(String(st.id)))
          .map(sanitizeStaffForPortal);

        const matchedVehicles = (localState.transport_vehicles || []).filter((v: any) => {
          if (!instMatch(v)) return false;
          const rName = String(v.route_name || v.routeName || '').trim().toLowerCase();
          const vNo = String(v.vehicle_no || v.vehicleNo || '').trim().toLowerCase();
          return ownedRoutes.some((r) => rName === r || rName.includes(r)) || ownedRouteNos.some((rn) => vNo === rn || rName.includes(rn));
        });

        const matchedHomework = (localState.homework_assignments || []).filter((hw: any) => {
          if (!instMatch(hw) || !sinceOk(hw)) return false;
          const hwClass = hw.class_grade || hw.classGrade || '';
          const hwSec = String(hw.section || '').trim().toLowerCase();
          return ownedStudents.some((stu: any) =>
            normalizeClassMatch(hwClass, stu.class_grade || stu.classGrade) &&
            (!hwSec || hwSec === 'all' || hwSec === String(stu.section || 'A').trim().toLowerCase())
          );
        });

        const matchedHostels = (localState.hostel_allocations || []).filter(
          (h: any) => instMatch(h) && ownedIdSet.has(String(h.student_id || h.studentId)) && sinceOk(h)
        );
        const matchedTimetables = (localState.class_timetables || [])
          .filter((tt: any) => {
            if (!instMatch(tt) || !sinceOk(tt)) return false;
            const clsName = matchedClasses.find((c: any) => String(c.id) === String(tt.class_id || tt.classId))?.name || tt.class_name || tt.className || '';
            return ownedClassGrades.some((g) => normalizeClassMatch(clsName, g)) &&
              ownedSections.some((sec) => sec.toLowerCase() === String(tt.section || 'A').trim().toLowerCase());
          })
          .map((tt: any) => ({ ...tt, class_name: matchedClasses.find((c: any) => String(c.id) === String(tt.class_id || tt.classId))?.name || tt.class_name || '' }));

        const localRestrictedDelta = {
          ...emptyDelta,
          students: ownedStudents.filter(sinceOk).map(mapDeltaStudent),
          staff: matchedStaff,
          attendance: (localState.student_attendance || []).filter((a: any) => instMatch(a) && ownedIdSet.has(String(a.student_id || a.studentId)) && sinceOk(a)),
          feePayments: (localState.fee_payments || []).filter((p: any) => instMatch(p) && ownedIdSet.has(String(p.student_id || p.studentId)) && sinceOk(p)),
          classes: matchedClasses,
          exams: (localState.exams || []).filter((e: any) => instMatch(e) && sinceOk(e)),
          examMarks: (localState.exam_marks || []).filter((m: any) => instMatch(m) && ownedIdSet.has(String(m.student_id || m.studentId)) && sinceOk(m)),
          transportVehicles: matchedVehicles,
          hostelAllocations: matchedHostels,
          timetables: matchedTimetables,
          homeworkAssignments: matchedHomework,
          schoolEvents: (localState.school_events || []).filter((e: any) => instMatch(e) && sinceOk(e) && String(e.status || 'Published').toLowerCase() === 'published'),
          authoritativeCounts: {
            totalStudents: ownedStudents.length,
            nonDeletedStudents: ownedStudents.length,
            activeStudents: ownedStudents.filter((row: any) => String(row.status || 'Active').toLowerCase() === 'active').length
          }
        };
        res.json({
          success: true,
          serverTimestamp: new Date().toISOString(),
          institutionId: user.institutionId,
          authoritativeCounts: localRestrictedDelta.authoritativeCounts,
          delta: localRestrictedDelta,
          changes: localRestrictedDelta
        });
        return;
      }

      const ownedStudents = await db.query(
        'SELECT * FROM students WHERE institution_id = $1 AND id = ANY($2::varchar[]) AND COALESCE(is_deleted, FALSE) = FALSE',
        [user.institutionId, requestedStudentIds]
      );
      const ownedStudentIds = ownedStudents.map((row: any) => String(row.id));
      if (!ownedStudentIds.length) {
        res.json({ success: true, serverTimestamp: new Date().toISOString(), institutionId: user.institutionId, authoritativeCounts: emptyDelta.authoritativeCounts, delta: emptyDelta, changes: emptyDelta });
        return;
      }

      const classNames = Array.from(new Set(ownedStudents.map((row: any) => String(row.class_grade || '').trim()).filter(Boolean)));
      const sections = Array.from(new Set(ownedStudents.map((row: any) => String(row.section || '').trim()).filter(Boolean)));
      const [
        changedStudents, attendance, feePayments, examMarks, exams, timetableRows, classRows, allVehicles, homeworkRows, hostelRows, staffRows, schoolEvents, deletedOps
      ] = await Promise.all([
        db.query('SELECT * FROM students WHERE institution_id = $1 AND id = ANY($2::varchar[]) AND updated_at > $3 AND COALESCE(is_deleted, FALSE) = FALSE', [user.institutionId, ownedStudentIds, sinceTimestamp]),
        db.query('SELECT * FROM student_attendance WHERE institution_id = $1 AND student_id = ANY($2::varchar[]) AND updated_at > $3', [user.institutionId, ownedStudentIds, sinceTimestamp]),
        db.query('SELECT * FROM fee_payments WHERE institution_id = $1 AND student_id = ANY($2::varchar[]) AND updated_at > $3', [user.institutionId, ownedStudentIds, sinceTimestamp]),
        db.query('SELECT * FROM exam_marks WHERE institution_id = $1 AND student_id = ANY($2::varchar[]) AND updated_at > $3', [user.institutionId, ownedStudentIds, sinceTimestamp]),
        classNames.length
          ? db.query(`SELECT * FROM exams WHERE institution_id = $1 AND updated_at > $2 AND EXISTS (SELECT 1 FROM jsonb_array_elements_text(COALESCE(applicable_classes, '[]'::jsonb)) AS class_item(value) WHERE class_item.value = ANY($3::text[]))`, [user.institutionId, sinceTimestamp, classNames])
          : Promise.resolve([]),
        classNames.length && sections.length
          ? db.query(`SELECT ct.id, ct.institution_id, ct.class_id, c.name AS class_name, ct.section, ct.schedule, ct.updated_at FROM class_timetables ct JOIN classes c ON c.id = ct.class_id AND c.institution_id = ct.institution_id WHERE ct.institution_id = $1 AND c.name = ANY($2::varchar[]) AND ct.section = ANY($3::varchar[]) AND ct.updated_at > $4`, [user.institutionId, classNames, sections, sinceTimestamp])
          : Promise.resolve([]),
        classNames.length
          ? db.query(`SELECT id, institution_id, name, grade_level, room_number, sections, class_teacher_id FROM classes WHERE institution_id = $1 AND name = ANY($2::varchar[])`, [user.institutionId, classNames]).catch(() => [])
          : Promise.resolve([]),
        db.query(`SELECT * FROM transport_vehicles WHERE institution_id = $1`, [user.institutionId]).catch(() => []),
        classNames.length
          ? db.query(`SELECT * FROM homework_assignments WHERE institution_id = $1 AND class_grade = ANY($2::varchar[]) AND updated_at > $3`, [user.institutionId, classNames, sinceTimestamp]).catch(() => [])
          : Promise.resolve([]),
        db.query(`SELECT * FROM hostel_allocations WHERE institution_id = $1 AND student_id = ANY($2::varchar[]) AND updated_at > $3`, [user.institutionId, ownedStudentIds, sinceTimestamp]).catch(() => []),
        db.query(`SELECT id, name, role, designation, department, email, phone, assigned_classes FROM staff WHERE institution_id = $1 AND COALESCE(is_deleted, FALSE) = FALSE`, [user.institutionId]).catch(() => []),
        db.query(`SELECT * FROM school_events WHERE institution_id = $1 AND updated_at > $2 AND LOWER(status) = 'published' AND (audience ILIKE '%all%' OR audience ILIKE '%student%' OR audience ILIKE '%parent%')`, [user.institutionId, sinceTimestamp]).catch(() => []),
        db.query(`SELECT entity_type, record_id FROM sync_operations_log WHERE institution_id = $1 AND action = 'DELETE' AND entity_type = 'student' AND record_id = ANY($2::varchar[]) AND processed_at > $3`, [user.institutionId, requestedStudentIds, sinceTimestamp])
      ]);

      const teacherIds = new Set(classRows.map((c: any) => String(c.class_teacher_id || '')).filter(Boolean));
      const matchedStaff = staffRows.filter((st: any) => teacherIds.has(String(st.id))).map(sanitizeStaffForPortal);
      const ownedRoutes = ownedStudents.map((s: any) => String(s.bus_route || '').trim().toLowerCase()).filter(Boolean);
      const ownedRouteNos = ownedStudents.map((s: any) => String(s.bus_route_no || '').trim().toLowerCase()).filter(Boolean);
      const matchedVehicles = allVehicles.filter((v: any) => {
        const rName = String(v.route_name || '').trim().toLowerCase();
        const vNo = String(v.vehicle_no || '').trim().toLowerCase();
        return ownedRoutes.some((r) => rName === r || rName.includes(r)) || ownedRouteNos.some((rn) => vNo === rn || rName.includes(rn));
      });
      const matchedHomework = homeworkRows.filter((hw: any) => {
        const hwSec = String(hw.section || '').trim().toLowerCase();
        return !hwSec || hwSec === 'all' || sections.some((sec) => sec.toLowerCase() === hwSec);
      });

      const deletedIds = deletedOps.map((row: any) => String(row.record_id));
      const activeCount = ownedStudents.filter((row: any) => String(row.status || '').toLowerCase() === 'active').length;
      const authoritativeCounts = { totalStudents: ownedStudents.length, nonDeletedStudents: ownedStudents.length, activeStudents: activeCount };
      const restrictedDelta = {
        ...emptyDelta,
        students: changedStudents.map(mapDeltaStudent),
        staff: matchedStaff,
        attendance,
        feePayments,
        classes: classRows,
        exams,
        examMarks,
        transportVehicles: matchedVehicles,
        hostelAllocations: hostelRows,
        schoolEvents,
        timetables: timetableRows,
        homeworkAssignments: matchedHomework,
        deletedIds: { students: deletedIds, staff: [], classes: [], exams: [] },
        authoritativeCounts
      };
      res.json({ success: true, serverTimestamp: new Date().toISOString(), institutionId: user.institutionId, authoritativeCounts, delta: restrictedDelta, changes: restrictedDelta });
      return;
    } catch (restrictedPullError: any) {
      console.error('[Sync Pull] Restricted student/parent query failed:', restrictedPullError?.message || restrictedPullError);
      res.status(503).json({ error: 'Linked student portal data is temporarily unavailable.', code: 'STUDENT_PORTAL_SYNC_FAILED' });
      return;
    }
  }

  if (db.engine === 'PostgreSQL') {
    try {
      const snapshot = await db.withTransaction(async (client) => {
        if (!cachedSyncPublicTables) {
          const tblRes = await client.query(
            `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'`
          );
          cachedSyncPublicTables = new Set<string>(tblRes.rows.map((r: any) => String(r.table_name)));
        }
        const has = (table: string) => cachedSyncPublicTables!.has(table);
        const agg = (table: string, sql: string) =>
          has(table) ? `COALESCE((SELECT json_agg(t) FROM (${sql}) t), '[]'::json)` : `'[]'::json`;

        const batchedSql = `
          SELECT json_build_object(
            'students', ${agg('students', 'SELECT * FROM students WHERE institution_id = $1 AND updated_at > $2')},
            'staff', ${agg('staff', 'SELECT * FROM staff WHERE institution_id = $1 AND updated_at > $2')},
            'attendance', ${agg('student_attendance', 'SELECT * FROM student_attendance WHERE institution_id = $1 AND updated_at > $2')},
            'feePayments', ${agg('fee_payments', 'SELECT * FROM fee_payments WHERE institution_id = $1 AND updated_at > $2')},
            'classes', ${agg('classes', 'SELECT * FROM classes WHERE institution_id = $1 AND updated_at > $2')},
            'exams', ${agg('exams', 'SELECT * FROM exams WHERE institution_id = $1 AND updated_at > $2')},
            'examMarks', ${agg('exam_marks', 'SELECT * FROM exam_marks WHERE institution_id = $1 AND updated_at > $2')},
            'documents', ${agg('documents', 'SELECT * FROM documents WHERE institution_id = $1 AND updated_at > $2 AND is_deleted = FALSE')},
            'virtualMeetings', ${agg('virtual_meetings', 'SELECT * FROM virtual_meetings WHERE institution_id = $1 AND updated_at > $2')},
            'serviceRequests', ${agg('service_requests', 'SELECT * FROM service_requests WHERE institution_id = $1 AND updated_at > $2')},
            'documentRequests', ${agg('document_requests', 'SELECT * FROM document_requests WHERE institution_id = $1 AND updated_at > $2')},
            'payrollRecords', ${agg('payroll_records', 'SELECT * FROM payroll_records WHERE institution_id = $1 AND updated_at > $2')},
            'libraryBooks', ${agg('library_books', 'SELECT * FROM library_books WHERE institution_id = $1 AND updated_at > $2')},
            'libraryCirculations', ${agg('library_circulations', 'SELECT * FROM library_circulations WHERE institution_id = $1 AND updated_at > $2')},
            'transportVehicles', ${agg('transport_vehicles', 'SELECT * FROM transport_vehicles WHERE institution_id = $1 AND updated_at > $2')},
            'hostelAllocations', ${agg('hostel_allocations', 'SELECT * FROM hostel_allocations WHERE institution_id = $1 AND updated_at > $2')},
            'hostelLeaves', ${agg('hostel_leaves', 'SELECT * FROM hostel_leaves WHERE institution_id = $1 AND updated_at > $2')},
            'admissionEnquiriesTbl', ${agg('admission_enquiries', 'SELECT * FROM admission_enquiries WHERE institution_id = $1 AND updated_at > $2')},
            'homeworkAssignmentsTbl', ${agg('homework_assignments', 'SELECT * FROM homework_assignments WHERE institution_id = $1 AND updated_at > $2')},
            'schoolEvents', ${agg('school_events', 'SELECT * FROM school_events WHERE institution_id = $1 AND updated_at > $2')},
            'campusVouchers', ${agg('campus_vouchers', 'SELECT * FROM campus_vouchers WHERE institution_id = $1 AND created_at > $2')},
            'inventoryAssets', ${agg('inventory_assets', 'SELECT * FROM inventory_assets WHERE institution_id = $1 AND created_at > $2')},
            'deletedOps', ${agg('sync_operations_log', "SELECT entity_type, record_id, payload FROM sync_operations_log WHERE institution_id = $1 AND action = 'DELETE' AND processed_at > $2")},
            'syncExtRows', ${agg('sync_operations_log', "SELECT entity_type, record_id, payload, processed_at FROM sync_operations_log WHERE institution_id = $1 AND entity_type IN ('permission_settings', 'admission_enquiry', 'homework_assignment', 'support_ticket') AND processed_at > $2 ORDER BY processed_at DESC")},
            'timetableRows', ${has('class_timetables') && has('classes') ? `COALESCE((SELECT json_agg(t) FROM (SELECT ct.id, ct.class_id, c.name AS class_name, ct.section, ct.schedule, ct.updated_at FROM class_timetables ct JOIN classes c ON c.id = ct.class_id AND c.institution_id = ct.institution_id WHERE ct.institution_id = $1 AND ct.updated_at > $2) t), '[]'::json)` : `'[]'::json`},
            'studentCounts', ${has('students') ? `(SELECT json_build_object('total', COUNT(*)::int, 'active', COUNT(*) FILTER (WHERE COALESCE(is_deleted, FALSE) = FALSE AND status = 'Active')::int, 'non_deleted', COUNT(*) FILTER (WHERE COALESCE(is_deleted, FALSE) = FALSE)::int) FROM students WHERE institution_id = $1)` : `json_build_object('total', 0, 'active', 0, 'non_deleted', 0)`}
          ) AS snapshot
        `;

        const result = await client.query(batchedSql, [user.institutionId, sinceTimestamp]);
        return result.rows[0]?.snapshot || {};
      }, user.institutionId);

      const students = Array.isArray(snapshot.students) ? snapshot.students : [];
      const staff = Array.isArray(snapshot.staff) ? snapshot.staff : [];
      const attendance = Array.isArray(snapshot.attendance) ? snapshot.attendance : [];
      const feePayments = Array.isArray(snapshot.feePayments) ? snapshot.feePayments : [];
      const classes = Array.isArray(snapshot.classes) ? snapshot.classes : [];
      const exams = Array.isArray(snapshot.exams) ? snapshot.exams : [];
      const examMarks = Array.isArray(snapshot.examMarks) ? snapshot.examMarks : [];
      const documents = Array.isArray(snapshot.documents) ? snapshot.documents : [];
      const virtualMeetings = Array.isArray(snapshot.virtualMeetings) ? snapshot.virtualMeetings : [];
      const serviceRequests = Array.isArray(snapshot.serviceRequests) ? snapshot.serviceRequests : [];
      const documentRequests = Array.isArray(snapshot.documentRequests) ? snapshot.documentRequests : [];
      const payrollRecords = Array.isArray(snapshot.payrollRecords) ? snapshot.payrollRecords : [];
      const libraryBooks = Array.isArray(snapshot.libraryBooks) ? snapshot.libraryBooks : [];
      const libraryCirculations = Array.isArray(snapshot.libraryCirculations) ? snapshot.libraryCirculations : [];
      const transportVehicles = Array.isArray(snapshot.transportVehicles) ? snapshot.transportVehicles : [];
      const hostelAllocations = Array.isArray(snapshot.hostelAllocations) ? snapshot.hostelAllocations : [];
      const hostelLeaves = Array.isArray(snapshot.hostelLeaves) ? snapshot.hostelLeaves : [];
      const admissionEnquiriesTbl = Array.isArray(snapshot.admissionEnquiriesTbl) ? snapshot.admissionEnquiriesTbl : [];
      const homeworkAssignmentsTbl = Array.isArray(snapshot.homeworkAssignmentsTbl) ? snapshot.homeworkAssignmentsTbl : [];
      const schoolEvents = Array.isArray(snapshot.schoolEvents) ? snapshot.schoolEvents : [];
      const campusVouchers = Array.isArray(snapshot.campusVouchers) ? snapshot.campusVouchers : [];
      const inventoryAssets = Array.isArray(snapshot.inventoryAssets) ? snapshot.inventoryAssets : [];
      const deletedOps = Array.isArray(snapshot.deletedOps) ? snapshot.deletedOps : [];
      const syncExtRows = Array.isArray(snapshot.syncExtRows) ? snapshot.syncExtRows : [];
      const timetableRows = Array.isArray(snapshot.timetableRows) ? snapshot.timetableRows : [];
      const studentCountObj = snapshot.studentCounts || {};

      const isPermanentStudentDelete = (d: any) => {
        if (d.entity_type !== 'student') return false;
        try {
          const p = typeof d.payload === 'string' ? JSON.parse(d.payload) : d.payload;
          if (p && p.permanent === false) return false;
        } catch {}
        return true;
      };

      const deletedIds = {
        students: deletedOps.filter(isPermanentStudentDelete).map((d: any) => d.record_id),
        staff: deletedOps.filter((d: any) => d.entity_type === 'staff').map((d: any) => d.record_id),
        classes: deletedOps.filter((d: any) => d.entity_type === 'class').map((d: any) => d.record_id),
        exams: deletedOps.filter((d: any) => d.entity_type === 'exam').map((d: any) => d.record_id)
      };

      const authoritativeCounts = {
        totalStudents: Number(studentCountObj.total || 0),
        nonDeletedStudents: Number(studentCountObj.non_deleted || 0),
        activeStudents: Number(studentCountObj.active || 0)
      };

      const extractLatestByType = (t: string) => {
        const seen = new Set<string>();
        const out: any[] = [];
        for (const r of syncExtRows) {
          if (r.entity_type === t && !seen.has(r.record_id)) {
            seen.add(r.record_id);
            const p = typeof r.payload === 'string' ? JSON.parse(r.payload) : r.payload;
            out.push({ ...p, id: r.record_id, updated_at: r.processed_at });
          }
        }
        return out;
      };

      const deltaPayload = {
        students: students.map(mapDeltaStudent),
        staff,
        attendance,
        feePayments,
        classes,
        exams,
        examMarks,
        documents,
        virtualMeetings,
        serviceRequests,
        documentRequests,
        payrollRecords,
        libraryBooks,
        libraryCirculations,
        transportVehicles,
        hostelAllocations,
        hostelLeaves,
        schoolEvents,
        campusVouchers,
        inventoryAssets,
        timetables: timetableRows,
        permissionSettings: extractLatestByType('permission_settings'),
        admissionEnquiries: admissionEnquiriesTbl.length > 0 ? admissionEnquiriesTbl : extractLatestByType('admission_enquiry'),
        homeworkAssignments: homeworkAssignmentsTbl.length > 0 ? homeworkAssignmentsTbl : extractLatestByType('homework_assignment'),
        supportTickets: extractLatestByType('support_ticket'),
        deletedIds,
        authoritativeCounts
      };

      const roleScopedDelta = await scopeDeltaForRole(deltaPayload);
      res.json({
        success: true,
        serverTimestamp: new Date().toISOString(),
        institutionId: user.institutionId,
        authoritativeCounts: roleScopedDelta.authoritativeCounts,
        delta: roleScopedDelta,
        changes: roleScopedDelta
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

  const deletedOpsLocal = (state.sync_operations_log || []).filter(
    (op: any) =>
      op.institution_id === user.institutionId &&
      op.action === 'DELETE' &&
      (op.processed_at ? op.processed_at > sinceTimestamp : true)
  );
  const localTenantStudents = (state.students || []).filter(
    (s: any) => (s.institution_id || s.institutionId) === user.institutionId
  );
  const localNonDeleted = localTenantStudents.filter((s: any) => !s.is_deleted && !s.isDeleted);
  const localAuthoritativeCounts = {
    totalStudents: localTenantStudents.length,
    nonDeletedStudents: localNonDeleted.length,
    activeStudents: localNonDeleted.filter((s: any) => (s.status || 'Active') === 'Active').length
  };

  const localDelta = {
    students: filterSince(state.students).map(mapDeltaStudent),
    staff: filterSince(state.staff),
    attendance: filterSince(state.student_attendance),
    feePayments: filterSince(state.fee_payments),
    exams: filterSince(state.exams),
    classes: filterSince(state.classes),
    examMarks: filterSince(state.exam_marks),
    documents: filterSince(state.documents).filter((d: any) => !d.is_deleted),
    virtualMeetings: filterSince(state.virtual_meetings),
    serviceRequests: filterSince(state.service_requests),
    documentRequests: filterSince(state.document_requests),
    payrollRecords: filterSince(state.payroll_records),
    libraryBooks: filterSince(state.library_books || []),
    libraryCirculations: filterSince(state.library_circulations || []),
    transportVehicles: filterSince(state.transport_vehicles || []),
    hostelAllocations: filterSince(state.hostel_allocations || []),
    hostelLeaves: filterSince(state.hostel_leaves || []),
    schoolEvents: filterSince(state.school_events || []),
    campusVouchers: filterSince(state.campus_vouchers || []),
    inventoryAssets: filterSince(state.inventory_assets || []),
    timetables: (state.class_timetables || []).filter((item: any) => (item.institution_id || item.institutionId) === user.institutionId && (item.updated_at ? item.updated_at > sinceTimestamp : true)).map((item: any) => ({ ...item, class_name: (state.classes || []).find((cls: any) => cls.id === item.class_id)?.name || '' })),
    permissionSettings: filterSince((state as any).permission_settings || []),
    admissionEnquiries: filterSince((state as any).admission_enquiries || []),
    homeworkAssignments: filterSince((state as any).homework_assignments || []),
    supportTickets: filterSince((state as any).support_tickets || []),
    deletedIds: {
      students: deletedOpsLocal.filter((d: any) => d.entity_type === 'student' && d.payload?.permanent !== false).map((d: any) => d.record_id),
      staff: deletedOpsLocal.filter((d: any) => d.entity_type === 'staff').map((d: any) => d.record_id),
      classes: deletedOpsLocal.filter((d: any) => d.entity_type === 'class').map((d: any) => d.record_id),
      exams: deletedOpsLocal.filter((d: any) => d.entity_type === 'exam').map((d: any) => d.record_id)
    },
    authoritativeCounts: localAuthoritativeCounts
  };

  scopeDeltaForRole(localDelta).then(roleScopedDelta => {
    res.json({
      success: true,
      serverTimestamp: new Date().toISOString(),
      institutionId: user.institutionId,
      authoritativeCounts: roleScopedDelta.authoritativeCounts,
      delta: roleScopedDelta,
      changes: roleScopedDelta
    });
  }).catch((scopeError: any) => {
    console.error('[Sync Pull] Role-scoped local sync query failed:', scopeError?.message || scopeError);
    res.status(503).json({ error: 'Role-scoped sync data is temporarily unavailable.', code: 'SYNC_PERMISSION_SCOPE_FAILED' });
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
        "SELECT count(*) as count FROM sync_conflicts WHERE institution_id = $1 AND COALESCE(resolution_status, 'PENDING') = 'PENDING' AND id NOT LIKE 'conf-test-%' AND record_id <> 'std-conflict-rec-1'",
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
    const conflicts = state.sync_conflicts.filter(
      (c: any) =>
        c.institution_id === user.institutionId &&
        (c.resolution_status || 'PENDING') === 'PENDING' &&
        c.status !== 'RESOLVED' &&
        !String(c.id || '').startsWith('conf-test-') &&
        c.record_id !== 'std-conflict-rec-1'
    );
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
router.get('/conflicts', authenticateToken, requireRole('Super Admin', 'School Admin', 'Principal'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;

  const state = db.getLocalState();
  if (Array.isArray(state.sync_conflicts)) {
    const beforeLen = state.sync_conflicts.length;
    state.sync_conflicts = state.sync_conflicts.filter(
      (c: any) =>
        !String(c.id || '').startsWith('conf-test-') &&
        c.record_id !== 'std-conflict-rec-1' &&
        (c.resolution_status || 'PENDING') === 'PENDING' &&
        c.status !== 'RESOLVED'
    );
    if (state.sync_conflicts.length !== beforeLen) {
      db.saveLocalState();
    }
  }

  if (db.engine === 'PostgreSQL') {
    try {
      await db.query(
        "DELETE FROM sync_conflicts WHERE id LIKE 'conf-test-%' OR record_id = 'std-conflict-rec-1' OR COALESCE(resolution_status, 'PENDING') = 'RESOLVED'"
      );
      const rows = await db.query(
        "SELECT * FROM sync_conflicts WHERE institution_id = $1 AND COALESCE(resolution_status, 'PENDING') = 'PENDING' ORDER BY created_at DESC",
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

  const conflicts = (state.sync_conflicts || []).filter(
    (c: any) =>
      c.institution_id === user.institutionId &&
      (c.resolution_status || 'PENDING') === 'PENDING' &&
      c.status !== 'RESOLVED'
  );
  res.json({ conflicts });
});

// =========================================================================
// 5. ADJUDICATE & RESOLVE SYNC CONFLICT (ADMIN)
// =========================================================================
router.post('/conflicts/:id/resolve', authenticateToken, requireRole('Super Admin', 'School Admin', 'Principal'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const conflictId = req.params.id;
  const { resolution } = req.body; // 'KEEP_SERVER' | 'APPLY_LOCAL'

  if (!resolution || (resolution !== 'KEEP_SERVER' && resolution !== 'APPLY_LOCAL')) {
    res.status(400).json({ error: 'Invalid resolution strategy. Must be KEEP_SERVER or APPLY_LOCAL' });
    return;
  }

  if (db.engine === 'PostgreSQL') {
    try {
      // 1. Fetch conflict record strictly scoped to user's institution
      const rows = await db.query(
        'SELECT * FROM sync_conflicts WHERE (id = $1 OR operation_id = $1) AND institution_id = $2',
        [conflictId, user.institutionId]
      );

      if (rows.length === 0) {
        res.status(404).json({ error: 'Conflict record not found in your institution', code: 'NOT_FOUND' });
        return;
      }

      const conflict = rows[0];

      // 2. If APPLY_LOCAL, apply local payload
      if (resolution === 'APPLY_LOCAL' && conflict.local_version) {
        const payload = typeof conflict.local_version === 'string'
          ? JSON.parse(conflict.local_version)
          : conflict.local_version;

        if (conflict.entity_type === 'student' && payload) {
          const targetId = conflict.record_id || payload.id;
          await db.query(
            `UPDATE students 
             SET first_name = $1, last_name = $2, class_grade = $3, section = $4, status = $5, version = version + 1, updated_at = NOW() 
             WHERE id = $6 AND institution_id = $7`,
            [
              payload.firstName || payload.first_name || 'Scholar',
              payload.lastName || payload.last_name || '',
              payload.classGrade || payload.class_grade || 'Grade 10',
              payload.section || 'A',
              payload.status || 'Active',
              targetId,
              user.institutionId
            ]
          );
        }
      }

      // 3. Mark conflict resolved
      try {
        await db.query(
          `UPDATE sync_conflicts 
           SET resolution_status = 'RESOLVED', resolution_strategy = $1, resolved_at = NOW(), resolved_by = $2 
           WHERE (id = $3 OR operation_id = $3) AND institution_id = $4`,
          [resolution, user.username, conflictId, user.institutionId]
        );
      } catch (colErr: any) {
        if (colErr.message && colErr.message.includes('resolution_strategy')) {
          await db.query(
            `UPDATE sync_conflicts 
             SET resolution_status = 'RESOLVED', resolved_at = NOW(), resolved_by = $1 
             WHERE (id = $2 OR operation_id = $2) AND institution_id = $3`,
            [user.username, conflictId, user.institutionId]
          );
        } else {
          throw colErr;
        }
      }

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

  // Local persistence fallback — strictly scoped to user.institutionId
  const state = db.getLocalState();
  const cIdx = state.sync_conflicts.findIndex(
    (c: any) => (c.id === conflictId || c.operation_id === conflictId) && c.institution_id === user.institutionId
  );

  if (cIdx === -1) {
    res.status(404).json({ error: 'Conflict record not found in your institution', code: 'NOT_FOUND' });
    return;
  }

  const conflict = state.sync_conflicts[cIdx];
  if (resolution === 'APPLY_LOCAL' && conflict.local_version) {
    const payload = typeof conflict.local_version === 'string'
      ? JSON.parse(conflict.local_version)
      : conflict.local_version;
    const targetId = conflict.record_id || payload?.id;
    if (conflict.entity_type === 'student' && targetId) {
      const sIdx = state.students.findIndex(
        (s: any) => s.id === targetId && s.institution_id === user.institutionId
      );
      if (sIdx !== -1) {
        state.students[sIdx] = {
          ...state.students[sIdx],
          ...payload,
          id: targetId,
          institution_id: user.institutionId,
          first_name: payload.firstName || payload.first_name || state.students[sIdx].first_name,
          last_name: payload.lastName || payload.last_name || state.students[sIdx].last_name,
          class_grade: payload.classGrade || payload.class_grade || state.students[sIdx].class_grade,
          section: payload.section || state.students[sIdx].section,
          status: payload.status || state.students[sIdx].status,
          version: (state.students[sIdx].version || 1) + 1,
          updated_at: new Date().toISOString()
        };
      }
    }
  }

  state.sync_conflicts[cIdx].resolution_status = 'RESOLVED';
  state.sync_conflicts[cIdx].resolution_strategy = resolution;
  state.sync_conflicts[cIdx].resolved_by = user.username;
  state.sync_conflicts[cIdx].resolved_at = new Date().toISOString();
  db.saveLocalState();

  res.json({
    success: true,
    message: `Sync conflict ${conflictId} resolved using strategy ${resolution}`,
    conflictId,
    strategy: resolution
  });
});

// =========================================================================
// 8. ENTERPRISE DAILY DATABASE SNAPSHOT & CLOUDFLARE R2 UPLOAD ENDPOINT
// =========================================================================
router.post('/backup/upload', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const user = req.user!;
    const institutionId = user.institutionId || 'INST-001';

    const { snapshotData, checksum, clientTimestamp } = req.body || {};

    let payloadBuffer: Buffer;
    let finalChecksum: string;

    if (snapshotData) {
      const stringified = typeof snapshotData === 'string' ? snapshotData : JSON.stringify(snapshotData);
      payloadBuffer = Buffer.from(stringified, 'utf-8');
      finalChecksum = checksum || crypto.createHash('sha256').update(payloadBuffer).digest('hex');
    } else {
      // Export current institution state snapshot from database/local state
      let dumpState: any = {};
      if (db.engine === 'PostgreSQL') {
        const studentRes = await db.query('SELECT * FROM students WHERE institution_id = $1', [institutionId]).catch(() => []);
        const staffRes = await db.query('SELECT * FROM staff WHERE institution_id = $1', [institutionId]).catch(() => []);
        const attendanceRes = await db.query('SELECT * FROM student_attendance WHERE institution_id = $1', [institutionId]).catch(async () => {
          return await db.query('SELECT * FROM attendance_records WHERE institution_id = $1', [institutionId]).catch(() => []);
        });
        const paymentRes = await db.query('SELECT * FROM fee_payments WHERE institution_id = $1', [institutionId]).catch(() => []);
        dumpState = {
          institutionId,
          students: Array.isArray(studentRes) ? studentRes : (studentRes as any)?.rows || [],
          staff: Array.isArray(staffRes) ? staffRes : (staffRes as any)?.rows || [],
          attendance: Array.isArray(attendanceRes) ? attendanceRes : (attendanceRes as any)?.rows || [],
          payments: Array.isArray(paymentRes) ? paymentRes : (paymentRes as any)?.rows || [],
          snapshotTimestamp: new Date().toISOString()
        };
      } else {
        const local = db.getLocalState();
        dumpState = {
          institutionId,
          students: (local.students || []).filter((s: any) => s.institution_id === institutionId),
          staff: (local.staff || []).filter((s: any) => s.institution_id === institutionId),
          attendance: (local.attendance_records || []).filter((a: any) => a.institution_id === institutionId),
          payments: (local.fee_payments || []).filter((p: any) => p.institution_id === institutionId),
          snapshotTimestamp: new Date().toISOString()
        };
      }

      // Encrypt snapshot buffer with AES-256 cipher
      const secretKey = crypto.createHash('sha256').update(process.env.JWT_SECRET || 'teqverse-backup-secret-key-2026').digest();
      const iv = crypto.randomBytes(16);
      const cipher = crypto.createCipheriv('aes-256-cbc', secretKey, iv);
      const encryptedData = Buffer.concat([cipher.update(JSON.stringify(dumpState), 'utf8'), cipher.final()]);
      payloadBuffer = Buffer.concat([iv, encryptedData]);
      finalChecksum = crypto.createHash('sha256').update(payloadBuffer).digest('hex');
    }

    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const snapshotId = `backup-${institutionId}-${timestamp}`;
    const r2Key = `backups/${institutionId}/${snapshotId}.enc`;

    let r2Uploaded = false;
    let r2Location = `/api/v1/sync/backup/snapshots/${snapshotId}`;

    if (
      process.env.R2_ACCOUNT_ID &&
      process.env.R2_ACCESS_KEY_ID &&
      process.env.R2_SECRET_ACCESS_KEY &&
      process.env.R2_BUCKET_NAME
    ) {
      try {
        const s3 = new S3Client({
          region: 'auto',
          endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
          credentials: {
            accessKeyId: process.env.R2_ACCESS_KEY_ID!,
            secretAccessKey: process.env.R2_SECRET_ACCESS_KEY!
          }
        });
        await s3.send(
          new PutObjectCommand({
            Bucket: process.env.R2_BUCKET_NAME,
            Key: r2Key,
            Body: payloadBuffer,
            ContentType: 'application/octet-stream',
            Metadata: {
              institutionId,
              snapshotId,
              sha256: finalChecksum,
              uploadedBy: user.username
            }
          })
        );
        r2Uploaded = true;
        r2Location = `r2://${process.env.R2_BUCKET_NAME}/${r2Key}`;
      } catch (r2Err: any) {
        console.warn('[R2 Backup Upload Notice]: Could not upload to Cloudflare R2 bucket directly:', r2Err.message);
      }
    }

    // Vercel/serverless filesystems are ephemeral and read-only outside /tmp.
    // Never persist institutional backups under /var/task; production requires durable object storage.
    const isServerless = process.env.VERCEL === '1' || process.env.AWS_LAMBDA_FUNCTION_NAME !== undefined;
    if (isServerless && !r2Uploaded) {
      res.status(503).json({
        success: false,
        code: 'BACKUP_OBJECT_STORAGE_UNAVAILABLE',
        error: 'Durable backup storage is not configured or the object upload failed.',
        requiredEnvironment: ['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET_NAME'],
        message: 'Configure Cloudflare R2 credentials for the Production environment and retry. No backup was saved to ephemeral serverless disk.'
      });
      return;
    }

    // Local disk is supported only for persistent non-serverless deployments.
    if (!isServerless) {
      const backupDir = path.join(process.cwd(), 'data', 'backups', institutionId);
      fs.mkdirSync(backupDir, { recursive: true });
      const localBackupFile = path.join(backupDir, `${snapshotId}.enc`);
      fs.writeFileSync(localBackupFile, payloadBuffer);
    }

    // Save audit log entry
    if (db.engine === 'PostgreSQL') {
      try {
        await db.query(
          `INSERT INTO audit_logs (id, institution_id, action, category, actor_id, actor_name, actor_role, details, timestamp, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW(), NOW())`,
          [
            `audit-${crypto.randomUUID()}`,
            institutionId,
            'DATABASE_BACKUP_UPLOADED',
            'System',
            user.id || 'system',
            user.fullName || user.username || 'System Admin',
            user.role || 'Super Admin',
            JSON.stringify({ snapshotId, r2Key, sizeBytes: payloadBuffer.length, sha256: finalChecksum, r2Uploaded })
          ]
        );
      } catch {}
    }

    res.json({
      success: true,
      snapshotId,
      r2Key,
      r2Uploaded,
      r2Location,
      sizeBytes: payloadBuffer.length,
      sha256Checksum: finalChecksum,
      timestamp: new Date().toISOString(),
      message: r2Uploaded
        ? 'Encrypted database snapshot uploaded to Cloudflare R2 successfully'
        : 'Encrypted database snapshot stored in local encrypted vault'
    });
  } catch (err: any) {
    console.error('[Backup Upload Error]:', err);
    res.status(500).json({ error: 'Failed to complete encrypted database backup', message: err.message });
  }
});

router.get('/backup/status', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const institutionId = req.user!.institutionId || 'INST-001';
    const r2Configured = Boolean(process.env.R2_BUCKET_NAME && createBackupObjectClient());
    let backups: any[] = [];
    if (r2Configured) {
      const client = createBackupObjectClient()!;
      const result = await client.send(new ListObjectsV2Command({
        Bucket: process.env.R2_BUCKET_NAME!, Prefix: `backups/${institutionId}/`, MaxKeys: 100
      }));
      backups = (result.Contents || []).filter((item: any) => item.Key?.endsWith('.enc')).map((item: any) => ({
        snapshotId: path.basename(item.Key!, '.enc'), filename: path.basename(item.Key!),
        objectKey: item.Key, sizeBytes: item.Size || 0,
        sizeMb: `${((item.Size || 0) / (1024 * 1024)).toFixed(2)} MB`,
        createdAt: item.LastModified?.toISOString?.() || null, storage: 'CLOUDFLARE_R2'
      })).sort((a: any, b: any) => String(b.createdAt).localeCompare(String(a.createdAt)));
    } else if (!isServerlessRuntime()) {
      const backupDir = path.join(process.cwd(), 'data', 'backups', institutionId);
      if (fs.existsSync(backupDir)) backups = fs.readdirSync(backupDir).filter(f => f.endsWith('.enc')).map(filename => {
        const stats = fs.statSync(path.join(backupDir, filename));
        return { snapshotId: filename.replace(/\\.enc$/, ''), filename, sizeBytes: stats.size,
          sizeMb: `${(stats.size / (1024 * 1024)).toFixed(2)} MB`, createdAt: stats.mtime.toISOString(), storage: 'LOCAL_DISK' };
      }).sort((a: any, b: any) => b.createdAt.localeCompare(a.createdAt));
    }
    res.json({ success: true, institutionId, storageProvider: r2Configured ? 'CLOUDFLARE_R2' : (isServerlessRuntime() ? 'NOT_CONFIGURED' : 'LOCAL_DISK'),
      storageAvailable: r2Configured || !isServerlessRuntime(), r2Configured, lastBackup: backups[0] || null,
      totalSnapshots: backups.length, snapshots: backups.slice(0, 10),
      ...(isServerlessRuntime() && !r2Configured ? { code: 'BACKUP_OBJECT_STORAGE_UNAVAILABLE', requiredEnvironment: ['R2_ACCOUNT_ID','R2_ACCESS_KEY_ID','R2_SECRET_ACCESS_KEY','R2_BUCKET_NAME'] } : {}) });
  } catch (err: any) {
    res.status(503).json({ success: false, code: 'BACKUP_STORAGE_LIST_FAILED', error: 'Failed to retrieve backup status from durable storage', message: err.message });
  }
});

function decryptOrParseSnapshotBuffer(buf: Buffer): any {
  // 1. Try direct JSON parse (when client uploaded JSON snapshotData)
  try {
    const str = buf.toString('utf8');
    if (str.trim().startsWith('{')) {
      return JSON.parse(str);
    }
  } catch {}

  // 2. Decrypt AES-256-CBC (first 16 bytes = IV)
  if (buf.length <= 16) {
    throw new Error('Encrypted snapshot buffer is truncated or invalid');
  }
  const secretKey = crypto
    .createHash('sha256')
    .update(process.env.JWT_SECRET || 'teqverse-backup-secret-key-2026')
    .digest();
  const iv = buf.subarray(0, 16);
  const encrypted = buf.subarray(16);
  const decipher = crypto.createDecipheriv('aes-256-cbc', secretKey, iv);
  const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
  return JSON.parse(decrypted.toString('utf8'));
}

router.get('/backup/verify/:snapshotId', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const institutionId = req.user!.institutionId || 'INST-001';
    const rawSnapshotId = path.basename(String(req.params.snapshotId || '')).replace(/\\.enc$/, '');
    let buf: Buffer;
    const client = createBackupObjectClient();
    if (client && process.env.R2_BUCKET_NAME) {
      const key = `backups/${institutionId}/${rawSnapshotId}.enc`;
      const object = await client.send(new GetObjectCommand({ Bucket: process.env.R2_BUCKET_NAME, Key: key }));
      buf = await readObjectBody(object.Body);
    } else if (!isServerlessRuntime()) {
      const backupFile = path.join(process.cwd(), 'data', 'backups', institutionId, `${rawSnapshotId}.enc`);
      if (!fs.existsSync(backupFile)) { res.status(404).json({ error: 'Backup snapshot not found for this institution', snapshotId: rawSnapshotId }); return; }
      buf = fs.readFileSync(backupFile);
    } else {
      res.status(503).json({ success: false, code: 'BACKUP_OBJECT_STORAGE_UNAVAILABLE', error: 'Durable backup storage is not configured.' }); return;
    }
    const sha256Checksum = crypto.createHash('sha256').update(buf).digest('hex');
    const parsed = decryptOrParseSnapshotBuffer(buf);
    if (parsed.institutionId && parsed.institutionId !== institutionId) { res.status(403).json({ verified: false, error: 'Cross-tenant backup access blocked' }); return; }
    res.json({ verified: true, snapshotId: rawSnapshotId, institutionId, sizeBytes: buf.length, sha256Checksum,
      recordCounts: { students: Array.isArray(parsed.students) ? parsed.students.length : 0, staff: Array.isArray(parsed.staff) ? parsed.staff.length : 0,
        attendance: Array.isArray(parsed.attendance) ? parsed.attendance.length : 0, payments: Array.isArray(parsed.payments) ? parsed.payments.length : 0 },
      snapshotTimestamp: parsed.snapshotTimestamp || null });
  } catch (err: any) {
    const missing = err?.name === 'NoSuchKey' || err?.$metadata?.httpStatusCode === 404;
    res.status(missing ? 404 : 400).json({ verified: false, error: 'Snapshot verification failed', message: err.message });
  }
});

router.post(
  '/backup/restore',
  authenticateToken,
  requireRole('Super Admin', 'School Admin', 'Principal'),
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    try {
      const user = req.user!;
      const institutionId = user.institutionId || 'INST-001';
      const { snapshotId, snapshotData, expectedChecksum } = req.body || {};

      let parsed: any = null;
      let verifiedChecksum = '';

      if (snapshotId) {
        const cleanId = path.basename(String(snapshotId)).replace(/\.enc$/, '');
        let buf: Buffer;
        const client = createBackupObjectClient();
        if (client && process.env.R2_BUCKET_NAME) {
          const object = await client.send(new GetObjectCommand({ Bucket: process.env.R2_BUCKET_NAME, Key: `backups/${institutionId}/${cleanId}.enc` }));
          buf = await readObjectBody(object.Body);
        } else if (!isServerlessRuntime()) {
          const backupFile = path.join(process.cwd(), 'data', 'backups', institutionId, `${cleanId}.enc`);
          if (!fs.existsSync(backupFile)) { res.status(404).json({ error: 'Backup snapshot file not found for institution', snapshotId: cleanId }); return; }
          buf = fs.readFileSync(backupFile);
        } else {
          res.status(503).json({ success: false, code: 'BACKUP_OBJECT_STORAGE_UNAVAILABLE', error: 'Durable backup storage is not configured.' }); return;
        }
        verifiedChecksum = crypto.createHash('sha256').update(buf).digest('hex');
        if (expectedChecksum && expectedChecksum !== verifiedChecksum) {
          res.status(400).json({
            error: 'Snapshot SHA-256 checksum mismatch; restore aborted to protect data integrity',
            expectedChecksum,
            actualChecksum: verifiedChecksum
          });
          return;
        }
        parsed = decryptOrParseSnapshotBuffer(buf);
      } else if (snapshotData) {
        const rawStr = typeof snapshotData === 'string' ? snapshotData : JSON.stringify(snapshotData);
        const buf = Buffer.from(rawStr, 'utf8');
        verifiedChecksum = crypto.createHash('sha256').update(buf).digest('hex');
        parsed = typeof snapshotData === 'string' ? JSON.parse(snapshotData) : snapshotData;
      } else {
        res.status(400).json({ error: 'Provide snapshotId or snapshotData to restore' });
        return;
      }

      if (parsed.institutionId && parsed.institutionId !== institutionId) {
        res.status(403).json({ error: 'Cross-tenant restore blocked: Snapshot belongs to another institution' });
        return;
      }

      let restoredStudents = 0;
      let restoredStaff = 0;
      const studentsToRestore = Array.isArray(parsed.students) ? parsed.students : [];
      const staffToRestore = Array.isArray(parsed.staff) ? parsed.staff : [];

      if (db.engine === 'PostgreSQL') {
        for (const s of studentsToRestore) {
          if (!s || !s.id) continue;
          const admissionNo = s.admission_no || s.admissionNo || `TV-${String(s.id).slice(-6)}`;
          await db.query(
            `INSERT INTO students (
              id, institution_id, admission_no, roll_no, first_name, last_name,
              class_grade, section, gender, dob, parent_phone, fee_balance, status, is_deleted, version, created_at, updated_at
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, NOW(), NOW())
            ON CONFLICT (id) DO UPDATE SET
              first_name = EXCLUDED.first_name,
              last_name = EXCLUDED.last_name,
              class_grade = EXCLUDED.class_grade,
              section = EXCLUDED.section,
              parent_phone = EXCLUDED.parent_phone,
              fee_balance = EXCLUDED.fee_balance,
              status = EXCLUDED.status,
              is_deleted = EXCLUDED.is_deleted,
              updated_at = NOW()
            WHERE students.institution_id = EXCLUDED.institution_id`,
            [
              s.id,
              institutionId,
              admissionNo,
              s.roll_no || s.rollNo || '',
              s.first_name || s.firstName || 'Student',
              s.last_name || s.lastName || '',
              s.class_grade || s.classGrade || 'Grade 1',
              s.section || 'A',
              s.gender || 'Male',
              s.dob || '2012-05-15',
              s.parent_phone || s.parentPhone || '+91 98765 00000',
              Number(s.fee_balance ?? s.feeBalance ?? 0),
              s.status || 'Active',
              Boolean(s.is_deleted ?? s.isDeleted ?? false),
              Number(s.version || 1)
            ]
          ).catch(() => {});
          restoredStudents++;
        }

        for (const st of staffToRestore) {
          if (!st || !st.id) continue;
          await db.query(
            `INSERT INTO staff (
              id, institution_id, emp_id, name, role, designation, department, phone, email, salary_basic, status, version, created_at, updated_at
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, NOW(), NOW())
            ON CONFLICT (id) DO UPDATE SET
              name = EXCLUDED.name,
              designation = EXCLUDED.designation,
              phone = EXCLUDED.phone,
              salary_basic = EXCLUDED.salary_basic,
              status = EXCLUDED.status,
              updated_at = NOW()
            WHERE staff.institution_id = EXCLUDED.institution_id`,
            [
              st.id,
              institutionId,
              st.emp_id || st.empId || `EMP-${String(st.id).slice(-6)}`,
              st.name || 'Staff Member',
              st.role || 'Teacher',
              st.designation || 'Faculty',
              st.department || 'Academic',
              st.phone || '',
              st.email || '',
              Number(st.salary_basic ?? st.salaryBasic ?? 35000),
              st.status || 'Active',
              Number(st.version || 1)
            ]
          ).catch(() => {});
          restoredStaff++;
        }

        await db.query(
          `INSERT INTO audit_logs (id, institution_id, action, category, actor_id, actor_name, actor_role, details, timestamp, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW(), NOW())`,
          [
            `audit-${crypto.randomUUID()}`,
            institutionId,
            'DATABASE_BACKUP_RESTORED',
            'System',
            user.id || 'system',
            user.fullName || user.username || 'System Admin',
            user.role || 'Super Admin',
            JSON.stringify({ snapshotId: snapshotId || 'inline', restoredStudents, restoredStaff, sha256: verifiedChecksum })
          ]
        ).catch(() => {});
      }

      const local = db.getLocalState();
      for (const s of studentsToRestore) {
        if (!s || !s.id) continue;
        const idx = local.students.findIndex((item: any) => item.id === s.id && item.institution_id === institutionId);
        const rec = { ...s, institution_id: institutionId, updated_at: new Date().toISOString() };
        if (idx !== -1) local.students[idx] = rec;
        else local.students.push(rec);
        if (db.engine !== 'PostgreSQL') restoredStudents++;
      }
      for (const st of staffToRestore) {
        if (!st || !st.id) continue;
        const idx = local.staff.findIndex((item: any) => item.id === st.id && item.institution_id === institutionId);
        const rec = { ...st, institution_id: institutionId, updated_at: new Date().toISOString() };
        if (idx !== -1) local.staff[idx] = rec;
        else local.staff.push(rec);
        if (db.engine !== 'PostgreSQL') restoredStaff++;
      }
      db.saveLocalState();

      res.json({
        success: true,
        snapshotId: snapshotId || 'inline',
        institutionId,
        sha256Checksum: verifiedChecksum,
        restoredCounts: {
          students: restoredStudents,
          staff: restoredStaff
        },
        restoredAt: new Date().toISOString()
      });
    } catch (err: any) {
      console.error('[Backup Restore Error]:', err);
      res.status(500).json({ error: 'Failed to restore backup snapshot', message: err.message });
    }
  }
);

export default router;

