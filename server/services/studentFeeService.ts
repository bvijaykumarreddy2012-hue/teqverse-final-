import crypto from 'crypto';
import { db } from '../db/connection';
import { LocalPersistence } from '../db/localPersistence';
import { createInAppNotification } from '../routes/serviceRequestRoutes';
import { broadcastSyncEvent } from '../routes/syncRoutes';
import { isValidEmailAddress, sendFeePaymentReceiptEmail } from './emailService';

const money = (value: unknown): number => {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + Number.EPSILON) * 100) / 100;
};

const NON_COLLECTED_STATUSES = new Set([
  'CANCELLED',
  'VOID',
  'FAILED',
  'PENDING',
  'REVERSED',
  'REFUNDED'
]);

export function isCollectedFeePayment(status: unknown, isCancelled?: unknown): boolean {
  if (isCancelled === true || isCancelled === 'true') return false;
  const norm = String(status || 'PAID').trim().toUpperCase();
  return !NON_COLLECTED_STATUSES.has(norm);
}

export function normalizeFeeBreakdown(raw: unknown): Record<string, number> {
  let obj: any = raw;
  if (typeof obj === 'string') {
    try {
      obj = JSON.parse(obj);
    } catch {
      obj = {};
    }
  }
  const clean: Record<string, number> = {};
  if (Array.isArray(obj)) {
    for (const item of obj) {
      if (!item || typeof item !== 'object') continue;
      const key = String(item.head || item.name || item.label || item.category || '').trim();
      const val = money(item.amount ?? item.value ?? 0);
      if (key && val >= 0) {
        clean[key] = money((clean[key] || 0) + val);
      }
    }
    return clean;
  }
  if (!obj || typeof obj !== 'object') return {};
  for (const [k, v] of Object.entries(obj)) {
    const key = String(k || '').trim();
    const val = money(v);
    if (key && val >= 0) {
      clean[key] = val;
    }
  }
  return clean;
}

export function resolveCurrentAcademicYear(): string {
  const now = new Date();
  const startYear = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  return `${startYear}-${startYear + 1}`;
}

export interface StudentFeeSummary {
  studentId: string;
  studentName: string;
  admissionNo: string;
  classGrade: string;
  section: string;
  academicYear: string;
  totalFee: number;
  totalFeeAssigned: number;
  concession: number;
  netFee: number;
  alreadyPaid: number;
  remainingBalance: number;
  hasAssignedFee: boolean;
  breakdown: Record<string, number>;
  feeBreakdown: Record<string, number>;
  feeNotes: string;
  notes: string;
  feeUpdatedAt: string | null;
  status: 'Unassigned' | 'Paid' | 'Partial' | 'Pending';
  payments: any[];
}

export function computeStudentFeeSummaryFromRecords(
  student: any,
  payments: any[],
  invoices: any[]
): StudentFeeSummary {
  const studentId = String(student.id);
  const studentName = `${student.first_name ?? student.firstName ?? ''} ${student.last_name ?? student.lastName ?? ''}`.trim() || 'Student';
  const admissionNo = String(student.admission_no ?? student.admissionNo ?? '');
  const classGrade = String(student.class_grade ?? student.classGrade ?? '');
  const section = String(student.section ?? 'A');
  const academicYear = String(student.academic_year ?? student.academicYear ?? resolveCurrentAcademicYear());

  const activePayments = (payments || []).filter((p: any) =>
    isCollectedFeePayment(p.status, p.is_cancelled ?? p.isCancelled)
  );
  const alreadyPaid = money(
    activePayments.reduce((acc: number, p: any) => acc + money(p.amount_paid ?? p.paidAmount ?? 0), 0)
  );

  const breakdown = normalizeFeeBreakdown(student.fee_breakdown ?? student.feeBreakdown);
  const breakdownSum = money(Object.values(breakdown).reduce((acc, v) => acc + money(v), 0));

  const rawAssigned = student.fee_total_assigned ?? student.feeTotalAssigned;
  const hasExplicitAssigned = rawAssigned !== null && rawAssigned !== undefined && rawAssigned !== '' && Number.isFinite(Number(rawAssigned));
  const concession = money(Math.max(0, Number(student.fee_concession ?? student.feeConcession ?? 0)));

  const activeInvoices = (invoices || []).filter(
    (inv: any) => !['CANCELLED', 'VOID'].includes(String(inv.status || '').toUpperCase())
  );
  const nonAssignInvoices = activeInvoices.filter(
    (inv: any) => !String(inv.id || '').startsWith('inv-assign-') && !String(inv.invoice_number || '').startsWith('ASSIGN-')
  );
  const invoiceAssessed = money(
    (nonAssignInvoices.length > 0 ? nonAssignInvoices : activeInvoices).reduce(
      (acc: number, inv: any) => acc + money(inv.total_amount ?? 0),
      0
    )
  );

  const rawFeeBalance = money(Math.max(0, Number(student.fee_balance ?? student.feeBalance ?? 0)));

  let totalFee = 0;
  let netFee = 0;
  let hasAssignedFee = false;

  if (hasExplicitAssigned) {
    totalFee = money(Math.max(0, Number(rawAssigned)));
    netFee = money(Math.max(0, totalFee - concession));
    hasAssignedFee = true;
  } else if (breakdownSum > 0) {
    totalFee = breakdownSum;
    netFee = money(Math.max(0, totalFee - concession));
    hasAssignedFee = true;
  } else if (invoiceAssessed > 0) {
    totalFee = money(invoiceAssessed + concession);
    netFee = invoiceAssessed;
    hasAssignedFee = true;
  } else if (rawFeeBalance > 0 || alreadyPaid > 0) {
    const inferredTotal = money(
      Math.max(
        alreadyPaid + rawFeeBalance,
        ...activePayments.map((p: any) => money(p.total_fee ?? p.totalFee ?? p.totalAmount ?? 0))
      )
    );
    totalFee = inferredTotal;
    netFee = money(Math.max(0, inferredTotal - concession));
    hasAssignedFee = inferredTotal > 0;
  }

  const remainingBalance = hasExplicitAssigned || breakdownSum > 0 || invoiceAssessed > 0
    ? money(Math.max(0, netFee - alreadyPaid))
    : money(Math.max(rawFeeBalance, Math.max(0, netFee - alreadyPaid)));

  let status: StudentFeeSummary['status'] = 'Unassigned';
  if (hasAssignedFee || alreadyPaid > 0 || remainingBalance > 0) {
    if (remainingBalance <= 0 && (netFee > 0 || alreadyPaid > 0)) {
      status = 'Paid';
    } else if (alreadyPaid > 0 && remainingBalance > 0) {
      status = 'Partial';
    } else if (remainingBalance > 0) {
      status = 'Pending';
    }
  }

  const resolvedNotes = String(student.fee_notes ?? student.feeNotes ?? '');
  return {
    studentId,
    studentName,
    admissionNo,
    classGrade,
    section,
    academicYear,
    totalFee,
    totalFeeAssigned: totalFee,
    concession,
    netFee,
    alreadyPaid,
    remainingBalance,
    hasAssignedFee,
    breakdown,
    feeBreakdown: breakdown,
    feeNotes: resolvedNotes,
    notes: resolvedNotes,
    feeUpdatedAt: student.fee_updated_at || student.feeUpdatedAt || null,
    status,
    payments
  };
}

export async function getStudentFeeSummary(params: {
  institutionId: string;
  studentId: string;
  pgClient?: any;
}): Promise<StudentFeeSummary | null> {
  const { institutionId, studentId, pgClient } = params;
  if (db.engine === 'PostgreSQL') {
    const exec = pgClient
      ? (sql: string, args: any[]) => pgClient.query(sql, args).then((r: any) => r.rows)
      : (sql: string, args: any[]) => db.query(sql, args);

    const students = await exec(
      `SELECT * FROM students WHERE id = $1 AND institution_id = $2 AND COALESCE(is_deleted, FALSE) = FALSE LIMIT 1`,
      [studentId, institutionId]
    );
    if (!students.length) return null;

    const [payments, invoices] = await Promise.all([
      exec(
        `SELECT * FROM fee_payments WHERE institution_id = $1 AND student_id = $2 ORDER BY payment_date DESC, created_at DESC`,
        [institutionId, studentId]
      ).catch(() => []),
      exec(
        `SELECT * FROM fee_invoices WHERE institution_id = $1 AND student_id = $2 AND status NOT IN ('CANCELLED', 'VOID')`,
        [institutionId, studentId]
      ).catch(() => [])
    ]);

    return computeStudentFeeSummaryFromRecords(students[0], payments, invoices);
  }

  const state = LocalPersistence.readState();
  const student = (state.students || []).find(
    (s: any) => String(s.id) === String(studentId) && String(s.institution_id || s.institutionId) === String(institutionId) && !s.is_deleted && !s.isDeleted
  );
  if (!student) return null;

  const payments = (state.fee_payments || []).filter(
    (p: any) =>
      String(p.institution_id || p.institutionId) === String(institutionId) &&
      String(p.student_id || p.studentId) === String(studentId)
  );
  const invoices = (state.fee_invoices || []).filter(
    (inv: any) =>
      String(inv.institution_id || inv.institutionId) === String(institutionId) &&
      String(inv.student_id) === String(studentId) &&
      !['CANCELLED', 'VOID'].includes(String(inv.status || '').toUpperCase())
  );

  return computeStudentFeeSummaryFromRecords(student, payments, invoices);
}

export async function assignStudentCustomFee(params: {
  institutionId: string;
  studentId: string;
  breakdown?: Record<string, number>;
  totalFee?: number;
  concession?: number;
  notes?: string;
  academicYear?: string;
  actor: { id: string; fullName?: string; username?: string; role: string };
}): Promise<StudentFeeSummary> {
  const { institutionId, studentId, actor } = params;
  const cleanBreakdown = normalizeFeeBreakdown(params.breakdown);
  const breakdownSum = money(Object.values(cleanBreakdown).reduce((a, b) => a + b, 0));
  const rawTotal = params.totalFee !== undefined && params.totalFee !== null && params.totalFee !== ('' as any)
    ? money(Number(params.totalFee))
    : breakdownSum;
  if (!Number.isFinite(rawTotal) || rawTotal < 0) {
    const err: any = new Error('Total fee must be a valid non-negative number.');
    err.code = 'INVALID_FEE_AMOUNT';
    throw err;
  }

  const rawConcession = money(Number(params.concession ?? 0));
  if (!Number.isFinite(rawConcession) || rawConcession < 0 || rawConcession > rawTotal) {
    const err: any = new Error('Concession must be between 0 and total assigned fee.');
    err.code = 'INVALID_CONCESSION_AMOUNT';
    throw err;
  }

  const netFee = money(Math.max(0, rawTotal - rawConcession));
  const cleanNotes = String(params.notes || '').trim().slice(0, 1000);
  const updatedAt = new Date().toISOString();
  const assignInvoiceId = `inv-assign-${studentId}`;

  if (db.engine === 'PostgreSQL') {
    const summary = await db.withTransaction(async (client: any) => {
      const stuRows = (
        await client.query(
          `SELECT * FROM students WHERE id = $1 AND institution_id = $2 AND COALESCE(is_deleted, FALSE) = FALSE FOR UPDATE`,
          [studentId, institutionId]
        )
      ).rows;
      if (!stuRows.length) {
        const err: any = new Error('Student not found in this school.');
        err.code = 'STUDENT_NOT_FOUND';
        throw err;
      }
      const stu = stuRows[0];
      const payRows = (
        await client.query(
          `SELECT * FROM fee_payments WHERE institution_id = $1 AND student_id = $2`,
          [institutionId, studentId]
        )
      ).rows;
      const alreadyPaid = money(
        payRows
          .filter((p: any) => isCollectedFeePayment(p.status, p.is_cancelled))
          .reduce((acc: number, p: any) => acc + money(p.amount_paid), 0)
      );
      const remainingBalance = money(Math.max(0, netFee - alreadyPaid));
      const academicYear = String(params.academicYear || stu.academic_year || resolveCurrentAcademicYear());

      await client.query(
        `UPDATE students
            SET fee_total_assigned = $1,
                fee_concession = $2,
                fee_breakdown = $3::jsonb,
                fee_notes = $4,
                fee_balance = $5,
                fee_updated_at = NOW(),
                version = COALESCE(version, 1) + 1,
                updated_at = NOW()
          WHERE id = $6 AND institution_id = $7`,
        [rawTotal, rawConcession, JSON.stringify(cleanBreakdown), cleanNotes || null, remainingBalance, studentId, institutionId]
      );

      // Keep assignment fee invoice synchronized for ledger reporting
      const invStatus = remainingBalance <= 0 && netFee > 0 ? 'PAID' : alreadyPaid > 0 ? 'PARTIALLY_PAID' : 'ISSUED';
      const invoiceNumber = `ASSIGN-${stu.admission_no || studentId.slice(0, 16)}`;
      await client.query(
        `INSERT INTO fee_invoices (
           id, institution_id, student_id, invoice_number, academic_year, issue_date,
           subtotal, discount_amount, tax_amount, total_amount, status, notes, metadata, created_by
         ) VALUES ($1, $2, $3, $4, $5, CURRENT_DATE, $6, $7, 0, $8, $9, $10, $11::jsonb, $12)
         ON CONFLICT (id) DO UPDATE SET
           subtotal = EXCLUDED.subtotal,
           discount_amount = EXCLUDED.discount_amount,
           total_amount = EXCLUDED.total_amount,
           status = EXCLUDED.status,
           notes = EXCLUDED.notes,
           metadata = EXCLUDED.metadata,
           updated_at = CURRENT_TIMESTAMP`,
        [
          assignInvoiceId,
          institutionId,
          studentId,
          invoiceNumber,
          academicYear,
          rawTotal,
          rawConcession,
          netFee,
          invStatus,
          cleanNotes || null,
          JSON.stringify({ isCustomStudentFeeAssignment: true, breakdown: cleanBreakdown }),
          actor.id
        ]
      );

      await client.query(
        `INSERT INTO audit_logs (id, institution_id, action, category, actor_id, actor_name, actor_role, details, timestamp)
         VALUES ($1, $2, 'STUDENT_FEE_ASSIGNED', 'FINANCE', $3, $4, $5, $6, NOW())`,
        [
          `audit-${crypto.randomUUID()}`,
          institutionId,
          actor.id,
          actor.fullName || actor.username || 'Admin',
          actor.role,
          `Set custom fee for ${stu.first_name} ${stu.last_name} (${stu.admission_no}): Total ₹${rawTotal}, Concession ₹${rawConcession}, Net ₹${netFee}, Remaining ₹${remainingBalance}`
        ]
      );

      return getStudentFeeSummary({ institutionId, studentId, pgClient: client });
    }, institutionId);

    broadcastSyncEvent(institutionId, {
      type: 'RECORD_COMMITTED',
      entityType: 'student',
      recordId: studentId,
      action: 'UPDATE',
      version: 2,
      actorId: actor.id,
      actorName: actor.fullName || actor.username
    });

    return summary!;
  }

  const state = LocalPersistence.readState();
  const idx = (state.students || []).findIndex(
    (s: any) => String(s.id) === String(studentId) && String(s.institution_id || s.institutionId) === String(institutionId) && !s.is_deleted && !s.isDeleted
  );
  if (idx === -1) {
    const err: any = new Error('Student not found in this school.');
    err.code = 'STUDENT_NOT_FOUND';
    throw err;
  }

  const stu = state.students[idx];
  const payments = (state.fee_payments || []).filter(
    (p: any) =>
      String(p.institution_id || p.institutionId) === String(institutionId) &&
      String(p.student_id || p.studentId) === String(studentId)
  );
  const alreadyPaid = money(
    payments
      .filter((p: any) => isCollectedFeePayment(p.status, p.is_cancelled ?? p.isCancelled))
      .reduce((acc: number, p: any) => acc + money(p.amount_paid ?? p.paidAmount ?? 0), 0)
  );
  const remainingBalance = money(Math.max(0, netFee - alreadyPaid));
  const academicYear = String(params.academicYear || stu.academic_year || stu.academicYear || resolveCurrentAcademicYear());

  state.students[idx] = {
    ...stu,
    fee_total_assigned: rawTotal,
    feeTotalAssigned: rawTotal,
    fee_concession: rawConcession,
    feeConcession: rawConcession,
    fee_breakdown: cleanBreakdown,
    feeBreakdown: cleanBreakdown,
    fee_notes: cleanNotes,
    feeNotes: cleanNotes,
    fee_balance: remainingBalance,
    feeBalance: remainingBalance,
    fee_updated_at: updatedAt,
    feeUpdatedAt: updatedAt,
    updated_at: updatedAt
  };

  state.fee_invoices = state.fee_invoices || [];
  const invIdx = state.fee_invoices.findIndex(
    (i: any) => String(i.id) === assignInvoiceId && String(i.institution_id) === String(institutionId)
  );
  const invStatus = remainingBalance <= 0 && netFee > 0 ? 'PAID' : alreadyPaid > 0 ? 'PARTIALLY_PAID' : 'ISSUED';
  const invoiceRecord = {
    id: assignInvoiceId,
    institution_id: institutionId,
    student_id: studentId,
    invoice_number: `ASSIGN-${stu.admission_no || stu.admissionNo || studentId.slice(0, 16)}`,
    academic_year: academicYear,
    issue_date: updatedAt.slice(0, 10),
    subtotal: rawTotal,
    discount_amount: rawConcession,
    tax_amount: 0,
    total_amount: netFee,
    status: invStatus,
    notes: cleanNotes || null,
    metadata: { isCustomStudentFeeAssignment: true, breakdown: cleanBreakdown },
    created_by: actor.id,
    created_at: invIdx >= 0 ? state.fee_invoices[invIdx].created_at : updatedAt,
    updated_at: updatedAt
  };
  if (invIdx >= 0) state.fee_invoices[invIdx] = invoiceRecord;
  else state.fee_invoices.push(invoiceRecord);

  state.audit_logs = state.audit_logs || [];
  state.audit_logs.unshift({
    id: `audit-${crypto.randomUUID()}`,
    institution_id: institutionId,
    action: 'STUDENT_FEE_ASSIGNED',
    category: 'FINANCE',
    actor_id: actor.id,
    actor_name: actor.fullName || actor.username || 'Admin',
    actor_role: actor.role,
    details: `Set custom fee for ${stu.first_name || stu.firstName} ${stu.last_name || stu.lastName} (${stu.admission_no || stu.admissionNo}): Total ₹${rawTotal}, Concession ₹${rawConcession}, Net ₹${netFee}, Remaining ₹${remainingBalance}`,
    timestamp: updatedAt
  });

  LocalPersistence.writeState(state);

  broadcastSyncEvent(institutionId, {
    type: 'RECORD_COMMITTED',
    entityType: 'student',
    recordId: studentId,
    action: 'UPDATE',
    version: 2,
    actorId: actor.id,
    actorName: actor.fullName || actor.username
  });

  return (await getStudentFeeSummary({ institutionId, studentId }))!;
}

export async function resolveStudentLinkedAccountRecipients(
  institutionId: string,
  studentId: string
): Promise<Array<{ id: string; role: string; email?: string; fullName?: string }>> {
  const byUserId = new Map<string, { id: string; role: string; email?: string; fullName?: string }>();

  const parseArray = (val: any): string[] => {
    if (Array.isArray(val)) return val.map(String);
    if (typeof val === 'string' && val.trim().startsWith('[')) {
      try {
        const parsed = JSON.parse(val);
        return Array.isArray(parsed) ? parsed.map(String) : [];
      } catch {
        return [];
      }
    }
    return [];
  };

  if (db.engine === 'PostgreSQL') {
    const userRows = await db.query(
      `SELECT DISTINCT u.id, u.role, u.email, u.full_name
         FROM users u
         LEFT JOIN student_guardians sg
           ON sg.institution_id = $1 AND sg.student_id = $2
         LEFT JOIN guardian_profiles gp
           ON gp.id = sg.guardian_id AND gp.institution_id = $1
         LEFT JOIN parent_student_links psl
           ON psl.institution_id = $1 AND psl.student_id = $2
        WHERE u.institution_id = $1
          AND COALESCE(u.is_active, TRUE) = TRUE
          AND (
            (LOWER(u.role) = 'student' AND (u.student_id = $2 OR u.linked_entity_id = $2))
            OR (LOWER(u.role) = 'parent' AND (
              u.linked_entity_id = $2
              OR u.student_id = $2
              OR COALESCE(u.linked_student_ids, '[]'::jsonb) ? $2
              OR gp.linked_user_id = u.id
              OR psl.parent_user_id = u.id
            ))
          )`,
      [institutionId, studentId]
    ).catch(() => []);

    for (const row of userRows) {
      byUserId.set(String(row.id), {
        id: String(row.id),
        role: String(row.role),
        email: row.email ? String(row.email) : undefined,
        fullName: row.full_name ? String(row.full_name) : undefined
      });
    }
    return Array.from(byUserId.values());
  }

  const state = LocalPersistence.readState();
  const stu = (state.students || []).find(
    (s: any) => String(s.id) === String(studentId) && String(s.institution_id || s.institutionId) === String(institutionId)
  );
  const guardianLinkedUserIds = new Set<string>();
  const guardianIds = new Set(
    (state.student_guardians || [])
      .filter((sg: any) => String(sg.institution_id) === String(institutionId) && String(sg.student_id) === String(studentId))
      .map((sg: any) => String(sg.guardian_id))
  );
  for (const gp of state.guardian_profiles || []) {
    if (String(gp.institution_id) === String(institutionId) && guardianIds.has(String(gp.id)) && gp.linked_user_id) {
      guardianLinkedUserIds.add(String(gp.linked_user_id));
    }
  }
  const pslUserIds = new Set(
    (state.parent_student_links || [])
      .filter((l: any) => String(l.institution_id) === String(institutionId) && String(l.student_id) === String(studentId))
      .map((l: any) => String(l.parent_user_id))
  );
  const stuEmails = new Set(
    [stu?.parent_email, stu?.parentEmail, stu?.father_email, stu?.fatherEmail, stu?.mother_email, stu?.motherEmail]
      .map((v) => String(v || '').trim().toLowerCase())
      .filter(isValidEmailAddress)
  );

  for (const u of state.users || []) {
    if (u.is_active === false || u.isActive === false || u.is_deleted || u.deleted_at) continue;
    const roleLower = String(u.role || '').trim().toLowerCase();
    const uInst = String(u.institution_id || u.institutionId || '');
    const linkedSingle = String(u.student_id || u.studentId || u.linked_entity_id || u.linkedEntityId || '');
    const linkedMany = parseArray(u.linked_student_ids || u.linkedStudentIds);
    const matchesStu =
      roleLower === 'student' && uInst === String(institutionId) && linkedSingle === String(studentId);
    const matchesParent =
      roleLower === 'parent' &&
      (linkedSingle === String(studentId) ||
        linkedMany.includes(String(studentId)) ||
        guardianLinkedUserIds.has(String(u.id)) ||
        pslUserIds.has(String(u.id)) ||
        (uInst === String(institutionId) && u.email && stuEmails.has(String(u.email).trim().toLowerCase())));

    if (matchesStu || matchesParent) {
      byUserId.set(String(u.id), {
        id: String(u.id),
        role: String(u.role),
        email: u.email ? String(u.email) : undefined,
        fullName: String(u.full_name || u.fullName || '')
      });
    }
  }

  return Array.from(byUserId.values());
}

export async function notifyParentAndStudentOnFeePayment(params: {
  institutionId: string;
  studentId: string;
  payment: {
    id: string;
    receiptNo: string;
    amountPaid: number;
    paymentMode: string;
    paymentDate: string;
  };
  feeSummary: StudentFeeSummary;
}): Promise<{ notificationsSent: number; emailsSent: number }> {
  const { institutionId, studentId, payment, feeSummary } = params;
  const recipients = await resolveStudentLinkedAccountRecipients(institutionId, studentId);
  const fmt = (n: number) => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

  let notificationsSent = 0;
  for (const rec of recipients) {
    try {
      await createInAppNotification({
        institutionId,
        recipientUserId: rec.id,
        recipientRole: rec.role,
        title: `Fee Payment Confirmed — Receipt #${payment.receiptNo}`,
        body: `Payment of ${fmt(payment.amountPaid)} for ${feeSummary.studentName} (${feeSummary.classGrade}) via ${payment.paymentMode} on ${payment.paymentDate} is confirmed. Total Paid: ${fmt(feeSummary.alreadyPaid)} | Remaining Balance: ${fmt(feeSummary.remainingBalance)}.`,
        category: 'FEES',
        priority: 'HIGH',
        actionUrl: `/fees/receipt/${payment.receiptNo}`,
        sendPush: true,
        dedupeKey: `fee-payment:${payment.id}:${rec.id}`,
        dedupeWindowMinutes: 1440,
        dataPayload: {
          paymentId: payment.id,
          receiptNo: payment.receiptNo,
          studentId,
          studentName: feeSummary.studentName,
          amountPaid: payment.amountPaid,
          totalFee: feeSummary.netFee,
          totalPaidToDate: feeSummary.alreadyPaid,
          remainingBalance: feeSummary.remainingBalance,
          paymentMode: payment.paymentMode,
          paymentDate: payment.paymentDate,
          status: 'CONFIRMED'
        }
      });
      notificationsSent += 1;
    } catch (err: any) {
      console.warn('[StudentFeeService] Failed to notify recipient:', rec.id, err?.message || err);
    }
  }

  // Send fee confirmation receipt email to parent email(s)
  const parentEmails = new Set<string>();
  let primaryParentName = 'Parent / Guardian';

  if (db.engine === 'PostgreSQL') {
    const sRows = await db.query(
      `SELECT parent_name, parent_email, father_name, father_email, mother_email FROM students WHERE id = $1 AND institution_id = $2 LIMIT 1`,
      [studentId, institutionId]
    ).catch(() => []);
    if (sRows[0]) {
      primaryParentName = String(sRows[0].father_name || sRows[0].parent_name || primaryParentName);
      [sRows[0].parent_email, sRows[0].father_email, sRows[0].mother_email].forEach((e) => {
        if (isValidEmailAddress(e)) parentEmails.add(String(e).trim().toLowerCase());
      });
    }
  } else {
    const state = LocalPersistence.readState();
    const stu = (state.students || []).find(
      (s: any) => String(s.id) === String(studentId) && String(s.institution_id || s.institutionId) === String(institutionId)
    );
    if (stu) {
      primaryParentName = String(stu.father_name || stu.fatherName || stu.parent_name || stu.parentName || primaryParentName);
      [stu.parent_email, stu.parentEmail, stu.father_email, stu.fatherEmail, stu.mother_email, stu.motherEmail].forEach((e) => {
        if (isValidEmailAddress(e)) parentEmails.add(String(e).trim().toLowerCase());
      });
    }
  }

  for (const rec of recipients) {
    if (rec.role.toLowerCase() === 'parent' && isValidEmailAddress(rec.email)) {
      parentEmails.add(String(rec.email).trim().toLowerCase());
    }
  }

  let emailsSent = 0;
  for (const email of parentEmails) {
    const delivery = await sendFeePaymentReceiptEmail({
      to: email,
      parentName: primaryParentName,
      studentName: feeSummary.studentName,
      classGrade: feeSummary.classGrade,
      receiptNo: payment.receiptNo,
      amountPaid: payment.amountPaid,
      totalFee: feeSummary.netFee,
      totalPaidToDate: feeSummary.alreadyPaid,
      remainingBalance: feeSummary.remainingBalance,
      paymentMode: payment.paymentMode,
      paymentDate: payment.paymentDate,
      institutionId
    });
    if (delivery.sent) emailsSent += 1;
  }

  return { notificationsSent, emailsSent };
}
