import crypto from 'crypto';
import { Router, Response } from 'express';
import { db } from '../db/connection';
import { LocalPersistence } from '../db/localPersistence';
import { AuthenticatedRequest, authenticateToken, requirePermission } from '../middleware/auth';
import { broadcastSyncEvent } from './syncRoutes';
import {
  assignStudentCustomFee,
  getStudentFeeSummary,
  notifyParentAndStudentOnFeePayment
} from '../services/studentFeeService';

const router = Router();

const isProd = () => process.env.NODE_ENV === 'production';
const canUseStorage = (res: Response): boolean => {
  if (db.engine === 'PostgreSQL') return true;
  if (!isProd()) return true;
  res.status(503).json({
    error: 'PostgreSQL fee ledger is required in production; no demo fallback is used.',
    code: 'POSTGRES_REQUIRED'
  });
  return false;
};

const money = (n: number): number => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;
const NON_COLLECTED_STATUSES = new Set(['CANCELLED', 'VOID', 'FAILED', 'PENDING', 'REVERSED', 'REFUNDED']);
const isCollectedPaymentStatus = (status: unknown, isCancelled?: boolean): boolean => {
  if (isCancelled) return false;
  const norm = String(status || 'PAID').trim().toUpperCase();
  return !NON_COLLECTED_STATUSES.has(norm);
};

const canManageFeeStructures = (user: NonNullable<AuthenticatedRequest['user']>): boolean => {
  const role = String(user.role || '').trim().toLowerCase();
  if (['super admin', 'platform owner', 'school admin', 'principal'].includes(role)) return true;
  const perms = Array.isArray(user.permissions) ? user.permissions : [];
  const feePerm = perms.find((p: any) => String(p?.module || '').toLowerCase() === 'fees');
  return Boolean(feePerm?.manage_settings || feePerm?.configure || feePerm?.manage);
};

const canApproveFeeAdjustments = (user: NonNullable<AuthenticatedRequest['user']>): boolean => {
  const role = String(user.role || '').trim().toLowerCase();
  if (['super admin', 'platform owner', 'school admin', 'principal', 'accountant'].includes(role)) return true;
  const perms = Array.isArray(user.permissions) ? user.permissions : [];
  const feePerm = perms.find((p: any) => String(p?.module || '').toLowerCase() === 'fees');
  return Boolean(feePerm?.approve);
};

async function writeFeeAuditLog(
  institutionId: string,
  user: NonNullable<AuthenticatedRequest['user']>,
  action: string,
  details: string
) {
  const id = `audit-${crypto.randomUUID()}`;
  const ts = new Date().toISOString();
  if (db.engine === 'PostgreSQL') {
    await db.query(
      `INSERT INTO audit_logs (id, institution_id, action, category, actor_id, actor_name, actor_role, details, timestamp)
       VALUES ($1, $2, $3, 'FINANCE', $4, $5, $6, $7, NOW())`,
      [id, institutionId, action, user.id, user.fullName || user.username, user.role, details]
    ).catch(() => {});
  } else {
    const state = LocalPersistence.readState();
    state.audit_logs = state.audit_logs || [];
    state.audit_logs.unshift({
      id,
      institution_id: institutionId,
      action,
      category: 'FINANCE',
      actor_id: user.id,
      actor_name: user.fullName || user.username,
      actor_role: user.role,
      details,
      timestamp: ts
    });
    LocalPersistence.writeState(state);
  }
}

function resolveAcademicYearBounds(academicYear?: string | null) {
  const raw = String(academicYear || '').trim();
  const match = raw.match(/^(\d{4})\s*[-/]\s*(\d{2,4})$/);
  const now = new Date();
  const defaultStart = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  const startYear = match ? Number(match[1]) : defaultStart;
  const endYear = match
    ? (match[2].length === 2 ? Math.floor(startYear / 100) * 100 + Number(match[2]) : Number(match[2]))
    : startYear + 1;
  const months = [
    { key: `${startYear}-04`, monthNum: '04', label: `Apr ${startYear}`, short: 'Apr' },
    { key: `${startYear}-05`, monthNum: '05', label: `May ${startYear}`, short: 'May' },
    { key: `${startYear}-06`, monthNum: '06', label: `Jun ${startYear}`, short: 'Jun' },
    { key: `${startYear}-07`, monthNum: '07', label: `Jul ${startYear}`, short: 'Jul' },
    { key: `${startYear}-08`, monthNum: '08', label: `Aug ${startYear}`, short: 'Aug' },
    { key: `${startYear}-09`, monthNum: '09', label: `Sep ${startYear}`, short: 'Sep' },
    { key: `${startYear}-10`, monthNum: '10', label: `Oct ${startYear}`, short: 'Oct' },
    { key: `${startYear}-11`, monthNum: '11', label: `Nov ${startYear}`, short: 'Nov' },
    { key: `${startYear}-12`, monthNum: '12', label: `Dec ${startYear}`, short: 'Dec' },
    { key: `${endYear}-01`, monthNum: '01', label: `Jan ${endYear}`, short: 'Jan' },
    { key: `${endYear}-02`, monthNum: '02', label: `Feb ${endYear}`, short: 'Feb' },
    { key: `${endYear}-03`, monthNum: '03', label: `Mar ${endYear}`, short: 'Mar' }
  ];
  return {
    academicYear: `${startYear}-${endYear}`,
    startDate: `${startYear}-04-01`,
    endDate: `${endYear}-03-31`,
    months
  };
}

// ============================================================================
// 1. AUTHORITATIVE SUMMARY & DASHBOARD RECONCILIATION
// ============================================================================
router.get('/summary', authenticateToken, requirePermission('fees', 'view'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if (!canUseStorage(res)) return;
  try {
    const year = typeof req.query.academicYear === 'string' && req.query.academicYear !== 'ALL' ? req.query.academicYear : null;
    if (db.engine === 'PostgreSQL') {
      const rows = await db.query(
        `WITH inv AS (
          SELECT i.id, i.student_id, i.total_amount, COALESCE(SUM(pa.allocated_amount),0)::numeric(14,2) paid
          FROM fee_invoices i
          LEFT JOIN payment_allocations pa ON pa.institution_id=i.institution_id AND pa.invoice_id=i.id
          WHERE i.institution_id=$1 AND ($2::varchar IS NULL OR i.academic_year=$2)
            AND i.status NOT IN ('CANCELLED','VOID')
          GROUP BY i.id, i.student_id, i.total_amount
        ),
        legacy AS (
          SELECT COUNT(*)::int count, COALESCE(SUM(p.amount_paid),0)::numeric(14,2) amount
          FROM fee_payments p
          WHERE p.institution_id=$1
            AND COALESCE(p.is_cancelled,FALSE)=FALSE
            AND UPPER(COALESCE(p.status,'PAID')) NOT IN ('CANCELLED','VOID','FAILED','PENDING','REVERSED','REFUNDED')
            AND NOT EXISTS(SELECT 1 FROM payment_allocations a WHERE a.institution_id=p.institution_id AND a.payment_id=p.id)
        ),
        uninv_stu AS (
          SELECT
            s.id,
            COALESCE((
              SELECT SUM(p.amount_paid) FROM fee_payments p
              WHERE p.institution_id = s.institution_id
                AND p.student_id = s.id
                AND COALESCE(p.is_cancelled, FALSE) = FALSE
                AND UPPER(COALESCE(p.status, 'PAID')) NOT IN ('CANCELLED','VOID','FAILED','PENDING','REVERSED','REFUNDED')
            ), 0)::numeric(14,2) AS stu_paid,
            s.fee_total_assigned,
            s.fee_concession,
            s.fee_balance
          FROM students s
          WHERE s.institution_id = $1
            AND COALESCE(s.is_deleted, FALSE) = FALSE
            AND ($2::varchar IS NULL OR COALESCE(s.academic_year, '') = '' OR s.academic_year = $2)
            AND NOT EXISTS (
              SELECT 1 FROM fee_invoices fi
              WHERE fi.institution_id = s.institution_id
                AND fi.student_id = s.id
                AND ($2::varchar IS NULL OR fi.academic_year = $2)
                AND fi.status NOT IN ('CANCELLED', 'VOID')
            )
            AND (s.fee_total_assigned IS NOT NULL OR COALESCE(s.fee_balance, 0) > 0)
        ),
        uninv_totals AS (
          SELECT
            COALESCE(SUM(
              CASE
                WHEN u.fee_total_assigned IS NOT NULL THEN GREATEST(u.fee_total_assigned - COALESCE(u.fee_concession, 0), 0)
                ELSE COALESCE(u.fee_balance, 0) + u.stu_paid
              END
            ), 0)::numeric(14,2) AS extra_assessed
          FROM uninv_stu u
        )
        SELECT
          (SELECT COUNT(*)::int FROM inv) invoice_count,
          ((SELECT COALESCE(SUM(total_amount),0)::numeric(14,2) FROM inv) + uninv_totals.extra_assessed)::numeric(14,2) assessed,
          ((SELECT COALESCE(SUM(paid),0)::numeric(14,2) FROM inv) + legacy.amount)::numeric(14,2) collected,
          (SELECT COUNT(*)::int FROM students s WHERE s.institution_id=$1 AND COALESCE(s.is_deleted,FALSE)=FALSE) students,
          legacy.count legacy_receipts,
          legacy.amount legacy_amount
        FROM legacy, uninv_totals`,
        [req.user!.institutionId, year]
      );
      const r = rows[0] || {};
      const assessed = money(Number(r.assessed || 0));
      const collected = money(Number(r.collected || 0));
      const outstanding = money(Math.max(0, assessed - collected));
      res.json({
        source: 'postgresql_fee_invoices_and_payment_allocations',
        academicYear: year || 'ALL',
        students: Number(r.students || 0),
        invoiceCount: Number(r.invoice_count || 0),
        assessed,
        collected,
        outstanding,
        realizationRate: assessed > 0 ? Math.min(100, Math.round((collected / assessed) * 10000) / 100) : (collected > 0 ? 100 : 0),
        unallocatedLegacyReceipts: Number(r.legacy_receipts || 0),
        unallocatedLegacyAmount: Number(r.legacy_amount || 0)
      });
      return;
    }

    const state = LocalPersistence.readState();
    const instId = req.user!.institutionId;
    const invoices = (state.fee_invoices || []).filter(
      (i: any) => i.institution_id === instId && (!year || i.academic_year === year) && !['CANCELLED', 'VOID'].includes(String(i.status || '').toUpperCase())
    );
    const payments = (state.fee_payments || []).filter(
      (p: any) => p.institution_id === instId && (!year || !p.academic_year || p.academic_year === year) && isCollectedPaymentStatus(p.status, p.is_cancelled)
    );
    const adjustments = (state.fee_adjustments || []).filter((a: any) => a.institution_id === instId);
    const refundedTotal = adjustments
      .filter((a: any) => ['REFUND', 'REVERSAL'].includes(String(a.adjustment_type || '').toUpperCase()))
      .reduce((acc: number, a: any) => acc + Number(a.amount || 0), 0);

    const activeStudents = (state.students || []).filter((s: any) => String(s.institution_id || s.institutionId) === String(instId) && !s.is_deleted && !s.isDeleted);
    const invoicedStudentIds = new Set(invoices.map((i: any) => String(i.student_id)));
    const extraStudentAssessed = activeStudents.reduce((acc: number, stu: any) => {
      if (invoicedStudentIds.has(String(stu.id))) return acc;
      if (year && stu.academic_year && stu.academic_year !== year) return acc;
      const stuPayments = payments
        .filter((p: any) => String(p.student_id || p.studentId) === String(stu.id))
        .reduce((sAcc: number, p: any) => sAcc + Number(p.amount_paid ?? p.paidAmount ?? 0), 0);
      const rawAssigned = stu.fee_total_assigned ?? stu.feeTotalAssigned;
      if (rawAssigned !== null && rawAssigned !== undefined && rawAssigned !== '' && Number.isFinite(Number(rawAssigned))) {
        const concession = Number(stu.fee_concession ?? stu.feeConcession ?? 0);
        return acc + Math.max(0, Number(rawAssigned) - concession);
      }
      const rawBal = Number(stu.fee_balance ?? stu.feeBalance ?? 0);
      if (rawBal > 0) return acc + rawBal + stuPayments;
      return acc;
    }, 0);

    const invoiceAssessed = money(invoices.reduce((acc: number, i: any) => acc + Number(i.total_amount || 0), 0));
    const assessed = money(invoiceAssessed + extraStudentAssessed);
    const grossCollected = money(payments.reduce((acc: number, p: any) => acc + Number(p.amount_paid ?? p.paidAmount ?? 0), 0));
    const collected = money(Math.max(0, grossCollected - refundedTotal));
    const outstanding = money(Math.max(0, assessed - collected));
    const students = activeStudents.length;

    res.json({
      source: 'local_fee_ledger',
      academicYear: year || 'ALL',
      students,
      invoiceCount: invoices.length,
      assessed,
      collected,
      refunded: money(refundedTotal),
      outstanding,
      realizationRate: assessed > 0 ? Math.min(100, Math.round((collected / assessed) * 10000) / 100) : (collected > 0 ? 100 : 0)
    });
  } catch (e: any) {
    console.error('[Fee Ledger] summary failed:', e?.message || e);
    res.status(503).json({ error: 'Authoritative fee summary unavailable; no demo totals returned.', code: 'FEE_LEDGER_UNAVAILABLE' });
  }
});

// Dashboard Monthly Revenue Trend & Collection Ledger Reconciliation Endpoint
router.get('/reconciliation', authenticateToken, requirePermission('fees', 'view'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if (!canUseStorage(res)) return;
  try {
    const instId = req.user!.institutionId;
    const academicYearParam = typeof req.query.academicYear === 'string' && req.query.academicYear !== 'ALL' ? req.query.academicYear : null;
    const categoryParam = typeof req.query.category === 'string' && req.query.category !== 'All' ? req.query.category : null;
    const fromDate = typeof req.query.fromDate === 'string' ? req.query.fromDate : null;
    const toDate = typeof req.query.toDate === 'string' ? req.query.toDate : null;
    const bounds = resolveAcademicYearBounds(academicYearParam);

    let payments: any[] = [];
    let invoices: any[] = [];
    let adjustments: any[] = [];
    let studentsList: any[] = [];

    if (db.engine === 'PostgreSQL') {
      const [pRows, iRows, sRows] = await Promise.all([
        db.query(
          `SELECT id, student_id, student_name, admission_no, category, fee_head, amount_paid, due_amount,
                  payment_mode, status, is_cancelled, payment_date::text AS payment_date, created_at
           FROM fee_payments
           WHERE institution_id = $1
           ORDER BY COALESCE(payment_date, created_at::date) DESC`,
          [instId]
        ).catch(() => []),
        db.query(
          `SELECT id, student_id, academic_year, total_amount, status, issue_date::text AS issue_date, due_date::text AS due_date
           FROM fee_invoices
           WHERE institution_id = $1 AND status NOT IN ('CANCELLED', 'VOID')`,
          [instId]
        ).catch(() => []),
        db.query(
          `SELECT id, academic_year, fee_total_assigned, fee_concession, fee_balance, is_deleted
           FROM students
           WHERE institution_id = $1 AND COALESCE(is_deleted, FALSE) = FALSE`,
          [instId]
        ).catch(() => [])
      ]);
      payments = pRows;
      invoices = iRows;
      studentsList = sRows;
    } else {
      const state = LocalPersistence.readState();
      payments = (state.fee_payments || []).filter((p: any) => p.institution_id === instId);
      invoices = (state.fee_invoices || []).filter(
        (i: any) => i.institution_id === instId && !['CANCELLED', 'VOID'].includes(String(i.status || '').toUpperCase())
      );
      adjustments = (state.fee_adjustments || []).filter((a: any) => a.institution_id === instId);
      studentsList = (state.students || []).filter((s: any) => String(s.institution_id || s.institutionId) === String(instId) && !s.is_deleted && !s.isDeleted);
    }

    const matchesCategory = (item: any): boolean => {
      if (!categoryParam) return true;
      const needle = categoryParam.toLowerCase().replace(/\s*fee$/, '').trim();
      const cat = String(item.category || item.fee_head || item.feeHead || '').toLowerCase();
      return cat === categoryParam.toLowerCase() || (needle.length > 0 && cat.includes(needle));
    };

    const matchesDateBounds = (isoDate: string): boolean => {
      if (!isoDate) return !fromDate && !toDate;
      const d = isoDate.slice(0, 10);
      if (fromDate && d < fromDate) return false;
      if (toDate && d > toDate) return false;
      if (academicYearParam && !fromDate && !toDate) {
        return d >= bounds.startDate && d <= bounds.endDate;
      }
      return true;
    };

    // Valid collected payments ONLY (excludes Pending, Failed, Cancelled, Void, Reversed, Refunded)
    const collectedPayments = payments.filter((p: any) => {
      if (!isCollectedPaymentStatus(p.status, p.is_cancelled)) return false;
      if (!matchesCategory(p)) return false;
      const d = String(p.payment_date || p.date || p.created_at || '').slice(0, 10);
      return matchesDateBounds(d);
    });

    const excludedPaymentsCount = payments.length - collectedPayments.length;
    const refundedAmount = money(
      adjustments
        .filter((a: any) => ['REFUND', 'REVERSAL'].includes(String(a.adjustment_type || '').toUpperCase()))
        .filter((a: any) => {
          const d = String(a.created_at || '').slice(0, 10);
          return matchesDateBounds(d);
        })
        .reduce((acc: number, a: any) => acc + Number(a.amount || 0), 0)
    );

    const grossCollected = money(
      collectedPayments.reduce((acc: number, p: any) => acc + Number(p.amount_paid ?? p.paidAmount ?? 0), 0)
    );
    const totalCollected = money(Math.max(0, grossCollected - refundedAmount));

    // Pending dues computed ONLY from real invoices + real assigned student obligations (NEVER from fee structure catalog alone)
    const relevantInvoices = invoices.filter((i: any) => !academicYearParam || !i.academic_year || i.academic_year === academicYearParam);
    const invoiceAssessed = money(relevantInvoices.reduce((acc: number, i: any) => acc + Number(i.total_amount || 0), 0));
    const invoicedStudentIds = new Set(relevantInvoices.map((i: any) => String(i.student_id)));
    const uninvoicedStudentAssessed = !categoryParam
      ? money(studentsList.reduce((acc: number, stu: any) => {
          if (invoicedStudentIds.has(String(stu.id))) return acc;
          if (academicYearParam && stu.academic_year && stu.academic_year !== academicYearParam) return acc;
          const rawAssigned = stu.fee_total_assigned ?? stu.feeTotalAssigned;
          if (rawAssigned !== null && rawAssigned !== undefined && rawAssigned !== '' && Number.isFinite(Number(rawAssigned))) {
            const concession = Number(stu.fee_concession ?? stu.feeConcession ?? 0);
            return acc + Math.max(0, Number(rawAssigned) - concession);
          }
          const rawBal = Number(stu.fee_balance ?? stu.feeBalance ?? 0);
          if (rawBal > 0) {
            const stuPaid = collectedPayments
              .filter((p: any) => String(p.student_id || p.studentId) === String(stu.id))
              .reduce((pAcc: number, p: any) => pAcc + Number(p.amount_paid ?? p.paidAmount ?? 0), 0);
            return acc + rawBal + stuPaid;
          }
          return acc;
        }, 0))
      : 0;
    const effectiveAssessed = money(invoiceAssessed + uninvoicedStudentAssessed);
    const paymentRecordedDue = money(
      collectedPayments.reduce((acc: number, p: any) => acc + Number(p.due_amount ?? p.dueAmount ?? 0), 0)
    );
    const totalPending = effectiveAssessed > 0
      ? money(Math.max(0, effectiveAssessed - totalCollected))
      : paymentRecordedDue;
    const totalAssessed = effectiveAssessed > 0 ? effectiveAssessed : money(totalCollected + totalPending);
    const collectionEfficiency = totalAssessed > 0
      ? Math.min(100, Math.round((totalCollected / totalAssessed) * 10000) / 100)
      : (totalCollected > 0 ? 100 : 0);

    const monthlyTrend = bounds.months.map((m) => {
      const monthPayments = collectedPayments.filter((p: any) => {
        const d = String(p.payment_date || p.date || p.created_at || '').slice(0, 10);
        return d.startsWith(m.key) || (d.length >= 7 && d.slice(5, 7) === m.monthNum && !academicYearParam);
      });
      const collected = money(monthPayments.reduce((acc: number, p: any) => acc + Number(p.amount_paid ?? p.paidAmount ?? 0), 0));
      const monthInvoices = relevantInvoices.filter((i: any) => {
        const d = String(i.due_date || i.issue_date || '').slice(0, 10);
        return d.startsWith(m.key);
      });
      const monthInvoiceTotal = money(monthInvoices.reduce((acc: number, i: any) => acc + Number(i.total_amount || 0), 0));
      const pending = monthInvoiceTotal > 0
        ? money(Math.max(0, monthInvoiceTotal - collected))
        : money(monthPayments.reduce((acc: number, p: any) => acc + Number(p.due_amount ?? p.dueAmount ?? 0), 0));
      return {
        monthKey: m.key,
        month: m.label,
        shortMonth: m.short,
        collected,
        pending,
        totalExpected: money(collected + pending),
        transactionsCount: monthPayments.length
      };
    });

    const peakMonthObj = monthlyTrend.reduce((best, cur) => (cur.collected > (best?.collected || 0) ? cur : best), monthlyTrend[0]);
    const peakInflowMonth = peakMonthObj && peakMonthObj.collected > 0
      ? { month: peakMonthObj.month, amount: peakMonthObj.collected }
      : null;

    const categoryMap = new Map<string, { category: string; collected: number; transactionsCount: number }>();
    for (const p of collectedPayments) {
      const cat = String(p.category || p.fee_head || p.feeHead || 'Tuition Fee');
      const prev = categoryMap.get(cat) || { category: cat, collected: 0, transactionsCount: 0 };
      prev.collected = money(prev.collected + Number(p.amount_paid ?? p.paidAmount ?? 0));
      prev.transactionsCount += 1;
      categoryMap.set(cat, prev);
    }

    res.json({
      source: db.engine === 'PostgreSQL' ? 'postgresql_authoritative_ledger' : 'local_authoritative_ledger',
      academicYear: bounds.academicYear,
      category: categoryParam || 'All',
      reconciledAt: new Date().toISOString(),
      totals: {
        assessed: totalAssessed,
        collected: totalCollected,
        grossCollected,
        refunded: refundedAmount,
        pending: totalPending,
        collectionEfficiency,
        transactionsCount: collectedPayments.length,
        excludedNonCollectedCount: excludedPaymentsCount
      },
      peakInflowMonth,
      monthlyTrend,
      categoryBreakdown: Array.from(categoryMap.values())
    });
  } catch (e: any) {
    console.error('[Fee Ledger] reconciliation failed:', e?.message || e);
    res.status(503).json({
      error: 'Financial reconciliation data unavailable from database.',
      code: 'RECONCILIATION_UNAVAILABLE'
    });
  }
});

// ============================================================================
// 2. FEE STRUCTURES (ADMIN / SUPER ADMIN ONLY — ACCOUNTANT BLOCKED BY DEFAULT)
// ============================================================================
router.get('/structures', authenticateToken, requirePermission('fees', 'view'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if (!canUseStorage(res)) return;
  try {
    const instId = req.user!.institutionId;
    const academicYear = typeof req.query.academicYear === 'string' && req.query.academicYear !== 'All' ? req.query.academicYear : null;
    const classGrade = typeof req.query.classGrade === 'string' && req.query.classGrade !== 'All' ? req.query.classGrade : null;

    if (db.engine === 'PostgreSQL') {
      const rows = await db.query(
        `SELECT id, code, name, category, description, default_amount AS amount, frequency, is_optional AS "isOptional", is_active AS "isActive", created_at AS "createdAt"
         FROM fee_heads WHERE institution_id = $1 ORDER BY is_active DESC, name ASC`,
        [instId]
      );
      res.json({ source: 'postgresql', structures: rows, canManage: canManageFeeStructures(req.user!) });
      return;
    }

    const state = LocalPersistence.readState();
    let structures = (state.fee_structures || []).filter((s: any) => s.institution_id === instId);
    if (academicYear) structures = structures.filter((s: any) => !s.academicYear || s.academicYear === academicYear);
    if (classGrade) structures = structures.filter((s: any) => !s.classGrade || s.classGrade === 'All' || s.classGrade === classGrade);
    res.json({ source: 'local_ledger', structures, canManage: canManageFeeStructures(req.user!) });
  } catch (e: any) {
    console.error('[Fee Ledger] structures list failed:', e?.message || e);
    res.status(503).json({ error: 'Fee structures unavailable.', code: 'FEE_STRUCTURES_UNAVAILABLE' });
  }
});

router.post('/structures', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if (!canUseStorage(res)) return;
  const user = req.user!;
  if (!canManageFeeStructures(user)) {
    res.status(403).json({
      error: 'Only School Admin or Super Admin (or explicitly authorized fee configuration roles) can create fee structures.',
      code: 'FEE_STRUCTURE_FORBIDDEN'
    });
    return;
  }

  const b = req.body || {};
  const name = String(b.name || b.title || '').trim();
  const category = String(b.category || 'Tuition Fee').trim();
  const amount = money(Number(b.amount ?? b.defaultAmount ?? 0));
  const frequency = String(b.frequency || 'ANNUAL').trim().toUpperCase();
  const academicYear = String(b.academicYear || resolveAcademicYearBounds().academicYear).trim();
  const classGrade = String(b.classGrade || 'All').trim();
  const section = String(b.section || 'All').trim();
  const dueDate = b.dueDate ? String(b.dueDate).slice(0, 10) : null;
  const lateFeeAmount = money(Number(b.lateFeeAmount || 0));
  const lateFeeGraceDays = Math.max(0, Math.floor(Number(b.lateFeeGraceDays || 0)));
  const installments = Array.isArray(b.installments) ? b.installments : [];
  const concessionRules = String(b.concessionRules || '').trim() || null;
  const rawCode = String(b.code || name.replace(/[^A-Za-z0-9]+/g, '_').slice(0, 24)).toUpperCase();
  const code = rawCode.length >= 2 ? rawCode : `FEE_${Date.now().toString(36).toUpperCase()}`;

  if (!name || name.length > 128 || !Number.isFinite(amount) || amount < 0 || !['ONE_TIME', 'MONTHLY', 'QUARTERLY', 'TERM', 'ANNUAL'].includes(frequency)) {
    res.status(400).json({
      error: 'Valid fee name, non-negative amount, and frequency (ONE_TIME, MONTHLY, QUARTERLY, TERM, ANNUAL) are required.',
      code: 'INVALID_FEE_STRUCTURE'
    });
    return;
  }
  if (lateFeeAmount < 0) {
    res.status(400).json({ error: 'Late fee amount cannot be negative.', code: 'INVALID_LATE_FEE' });
    return;
  }

  try {
    const id = `feestruct-${crypto.randomUUID()}`;
    const metadataDescription = JSON.stringify({
      description: b.description || '',
      academicYear,
      classGrade,
      section,
      dueDate,
      lateFeeAmount,
      lateFeeGraceDays,
      installments,
      concessionRules
    });

    if (db.engine === 'PostgreSQL') {
      const rows = await db.query(
        `INSERT INTO fee_heads (id, institution_id, code, name, category, description, default_amount, frequency, is_optional, is_active, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, TRUE, $10)
         ON CONFLICT (institution_id, code) DO UPDATE SET
           name = EXCLUDED.name,
           category = EXCLUDED.category,
           description = EXCLUDED.description,
           default_amount = EXCLUDED.default_amount,
           frequency = EXCLUDED.frequency,
           is_optional = EXCLUDED.is_optional,
           is_active = TRUE,
           updated_at = NOW()
         RETURNING id, code, name, category, description, default_amount AS amount, frequency, is_optional AS "isOptional", is_active AS "isActive"`,
        [id, user.institutionId, code, name, category, metadataDescription, amount, frequency, Boolean(b.isOptional), user.id]
      );
      await writeFeeAuditLog(user.institutionId, user, 'FEE_STRUCTURE_CREATED', `Configured fee structure "${name}" (${category}, ₹${amount}, ${classGrade}/${section}, AY ${academicYear})`);
      res.status(201).json({
        success: true,
        source: 'postgresql',
        structure: {
          ...rows[0],
          academicYear,
          classGrade,
          section,
          dueDate,
          lateFeeAmount,
          lateFeeGraceDays,
          installments,
          concessionRules
        }
      });
      return;
    }

    const state = LocalPersistence.readState();
    state.fee_structures = state.fee_structures || [];
    const record = {
      id,
      institution_id: user.institutionId,
      code,
      name,
      title: name,
      category,
      description: String(b.description || ''),
      amount,
      defaultAmount: amount,
      frequency,
      academicYear,
      classGrade,
      section,
      dueDate,
      lateFeeAmount,
      lateFeeGraceDays,
      installments,
      concessionRules,
      isOptional: Boolean(b.isOptional),
      isActive: true,
      createdBy: user.id,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    state.fee_structures.push(record);
    LocalPersistence.writeState(state);
    await writeFeeAuditLog(user.institutionId, user, 'FEE_STRUCTURE_CREATED', `Created fee structure "${name}" (${category}, ₹${amount}, ${classGrade}/${section}, AY ${academicYear})`);
    res.status(201).json({ success: true, source: 'local_ledger', structure: record });
  } catch (e: any) {
    console.error('[Fee Ledger] structure create failed:', e?.message || e);
    res.status(503).json({ error: 'Fee structure could not be saved.', code: 'FEE_STRUCTURE_SAVE_FAILED' });
  }
});

router.put('/structures/:id', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if (!canUseStorage(res)) return;
  const user = req.user!;
  if (!canManageFeeStructures(user)) {
    res.status(403).json({ error: 'Only authorized administrators can edit fee structures.', code: 'FEE_STRUCTURE_FORBIDDEN' });
    return;
  }

  const structureId = String(req.params.id || '').trim();
  const b = req.body || {};

  try {
    if (db.engine === 'PostgreSQL') {
      const existing = await db.query('SELECT * FROM fee_heads WHERE id = $1 AND institution_id = $2', [structureId, user.institutionId]);
      if (!existing.length) {
        res.status(404).json({ error: 'Fee structure not found.', code: 'NOT_FOUND' });
        return;
      }
      const cur = existing[0];
      const nextName = b.name !== undefined ? String(b.name).trim() : cur.name;
      const nextAmount = b.amount !== undefined ? money(Number(b.amount)) : Number(cur.default_amount);
      if (!nextName || !Number.isFinite(nextAmount) || nextAmount < 0) {
        res.status(400).json({ error: 'Valid name and non-negative amount required.', code: 'INVALID_FEE_STRUCTURE' });
        return;
      }
      const rows = await db.query(
        `UPDATE fee_heads SET name=$1, category=$2, default_amount=$3, frequency=$4, is_optional=$5, is_active=$6, updated_at=NOW()
         WHERE id=$7 AND institution_id=$8
         RETURNING id, code, name, category, default_amount AS amount, frequency, is_optional AS "isOptional", is_active AS "isActive"`,
        [nextName, b.category ?? cur.category, nextAmount, b.frequency ?? cur.frequency, b.isOptional ?? cur.is_optional, b.isActive ?? cur.is_active, structureId, user.institutionId]
      );
      await writeFeeAuditLog(user.institutionId, user, 'FEE_STRUCTURE_UPDATED', `Updated fee structure "${nextName}" (₹${nextAmount})`);
      res.json({ success: true, source: 'postgresql', structure: rows[0] });
      return;
    }

    const state = LocalPersistence.readState();
    state.fee_structures = state.fee_structures || [];
    const idx = state.fee_structures.findIndex((s: any) => s.id === structureId && s.institution_id === user.institutionId);
    if (idx === -1) {
      res.status(404).json({ error: 'Fee structure not found.', code: 'NOT_FOUND' });
      return;
    }
    const updated = {
      ...state.fee_structures[idx],
      ...(b.name !== undefined ? { name: String(b.name).trim(), title: String(b.name).trim() } : {}),
      ...(b.category !== undefined ? { category: String(b.category).trim() } : {}),
      ...(b.amount !== undefined ? { amount: money(Number(b.amount)), defaultAmount: money(Number(b.amount)) } : {}),
      ...(b.frequency !== undefined ? { frequency: String(b.frequency).toUpperCase() } : {}),
      ...(b.academicYear !== undefined ? { academicYear: String(b.academicYear) } : {}),
      ...(b.classGrade !== undefined ? { classGrade: String(b.classGrade) } : {}),
      ...(b.section !== undefined ? { section: String(b.section) } : {}),
      ...(b.dueDate !== undefined ? { dueDate: b.dueDate } : {}),
      ...(b.lateFeeAmount !== undefined ? { lateFeeAmount: money(Number(b.lateFeeAmount)) } : {}),
      ...(b.lateFeeGraceDays !== undefined ? { lateFeeGraceDays: Math.max(0, Math.floor(Number(b.lateFeeGraceDays))) } : {}),
      ...(Array.isArray(b.installments) ? { installments: b.installments } : {}),
      ...(b.concessionRules !== undefined ? { concessionRules: b.concessionRules } : {}),
      ...(b.isActive !== undefined ? { isActive: Boolean(b.isActive) } : {}),
      updatedAt: new Date().toISOString()
    };
    state.fee_structures[idx] = updated;
    LocalPersistence.writeState(state);
    await writeFeeAuditLog(user.institutionId, user, 'FEE_STRUCTURE_UPDATED', `Updated fee structure "${updated.name}" (₹${updated.amount})`);
    res.json({ success: true, source: 'local_ledger', structure: updated });
  } catch (e: any) {
    console.error('[Fee Ledger] structure update failed:', e?.message || e);
    res.status(503).json({ error: 'Fee structure update failed.', code: 'FEE_STRUCTURE_UPDATE_FAILED' });
  }
});

// ============================================================================
// 3. LEGACY FEE HEADS & INVOICES
// ============================================================================
router.get('/fee-heads', authenticateToken, requirePermission('fees', 'view'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if (!canUseStorage(res)) return;
  try {
    if (db.engine === 'PostgreSQL') {
      const feeHeads = await db.query(
        'SELECT id,code,name,category,description,default_amount AS "defaultAmount",frequency,is_optional AS "isOptional",is_active AS "isActive" FROM fee_heads WHERE institution_id=$1 ORDER BY is_active DESC,name ASC',
        [req.user!.institutionId]
      );
      res.json({ source: 'postgresql', feeHeads });
      return;
    }
    const state = LocalPersistence.readState();
    const feeHeads = (state.fee_structures || []).filter((s: any) => s.institution_id === req.user!.institutionId);
    res.json({ source: 'local_ledger', feeHeads });
  } catch (e: any) {
    console.error('[Fee Ledger] fee heads failed:', e?.message || e);
    res.status(503).json({ error: 'Fee head configuration unavailable.', code: 'FEE_HEADS_UNAVAILABLE' });
  }
});

router.post('/fee-heads', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if (!canUseStorage(res)) return;
  if (!canManageFeeStructures(req.user!)) {
    res.status(403).json({ error: 'Only School Admin or Super Admin can modify fee heads.', code: 'FEE_HEAD_FORBIDDEN' });
    return;
  }
  const b = req.body || {};
  const code = String(b.code || '').trim().toUpperCase();
  const name = String(b.name || '').trim();
  const amount = Number(b.defaultAmount ?? b.default_amount);
  const frequency = String(b.frequency || 'ANNUAL').toUpperCase();
  if (!/^[A-Z0-9_-]{2,64}$/.test(code) || !name || name.length > 128 || !Number.isFinite(amount) || amount < 0 || !['ONE_TIME', 'MONTHLY', 'QUARTERLY', 'TERM', 'ANNUAL'].includes(frequency)) {
    res.status(400).json({ error: 'Valid fee code, name, amount and frequency are required.', code: 'INVALID_FEE_HEAD' });
    return;
  }
  try {
    if (db.engine === 'PostgreSQL') {
      const rows = await db.query(
        `INSERT INTO fee_heads(id,institution_id,code,name,category,description,default_amount,frequency,is_optional,is_active,created_by)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,TRUE,$10)
         ON CONFLICT(institution_id,code) DO UPDATE SET name=EXCLUDED.name,category=EXCLUDED.category,description=EXCLUDED.description,default_amount=EXCLUDED.default_amount,frequency=EXCLUDED.frequency,is_optional=EXCLUDED.is_optional,is_active=TRUE,updated_at=NOW()
         RETURNING id,code,name,category,description,default_amount AS "defaultAmount",frequency,is_optional AS "isOptional",is_active AS "isActive"`,
        ['feehead-' + crypto.randomUUID(), req.user!.institutionId, code, name, String(b.category || 'GENERAL').toUpperCase(), b.description || null, amount, frequency, Boolean(b.isOptional ?? b.is_optional), req.user!.id]
      );
      res.json({ success: true, source: 'postgresql', feeHead: rows[0] });
      return;
    }
    const state = LocalPersistence.readState();
    state.fee_structures = state.fee_structures || [];
    const existingIdx = state.fee_structures.findIndex((s: any) => s.institution_id === req.user!.institutionId && s.code === code);
    const feeHead = {
      id: existingIdx >= 0 ? state.fee_structures[existingIdx].id : 'feehead-' + crypto.randomUUID(),
      institution_id: req.user!.institutionId,
      code,
      name,
      category: String(b.category || 'GENERAL').toUpperCase(),
      description: b.description || null,
      amount,
      defaultAmount: amount,
      frequency,
      isOptional: Boolean(b.isOptional ?? b.is_optional),
      isActive: true
    };
    if (existingIdx >= 0) state.fee_structures[existingIdx] = feeHead;
    else state.fee_structures.push(feeHead);
    LocalPersistence.writeState(state);
    res.json({ success: true, source: 'local_ledger', feeHead });
  } catch (e: any) {
    console.error('[Fee Ledger] fee head save failed:', e?.message || e);
    res.status(503).json({ error: 'Fee head was not saved.', code: 'FEE_HEAD_SAVE_FAILED' });
  }
});

// ============================================================================
// 4. IDEMPOTENT FEE PAYMENT COLLECTION & AUDITED REVERSAL / REFUND / ADJUSTMENT
// ============================================================================
router.post('/payments', authenticateToken, requirePermission('fees', 'create'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if (!canUseStorage(res)) return;
  const user = req.user!;
  const b = req.body || {};
  const studentId = String(b.studentId || '').trim();
  const amountPaid = money(Number(b.amountPaid ?? b.paidAmount ?? 0));
  const paymentMode = String(b.paymentMode || b.mode || 'Cash').trim();
  const category = String(b.category || b.feeHead || 'Tuition Fee').trim();
  const feeHead = String(b.feeHead || category).trim();
  const academicYear = String(b.academicYear || resolveAcademicYearBounds().academicYear).trim();
  const idempotencyKey = b.idempotencyKey ? String(b.idempotencyKey).trim() : null;
  const paymentDate = String(b.date || b.paymentDate || new Date().toISOString().slice(0, 10)).slice(0, 10);

  if (!studentId || !Number.isFinite(amountPaid) || amountPaid <= 0) {
    res.status(400).json({ error: 'Valid studentId and positive amountPaid are required.', code: 'INVALID_PAYMENT' });
    return;
  }

  try {
    if (db.engine === 'PostgreSQL') {
      const result = await db.withTransaction(async (client: any) => {
        if (idempotencyKey) {
          const dup = await client.query(
            `SELECT * FROM fee_payments WHERE institution_id = $1 AND transaction_ref = $2 LIMIT 1`,
            [user.institutionId, `IDEMP:${idempotencyKey}`]
          );
          if (dup.rows.length > 0) {
            return { payment: dup.rows[0], idempotentReplay: true, feeSummary: await getStudentFeeSummary({ institutionId: user.institutionId, studentId, pgClient: client }) };
          }
        }
        const studentRes = await client.query(
          `SELECT * FROM students WHERE id = $1 AND institution_id = $2 AND COALESCE(is_deleted, FALSE) = FALSE FOR UPDATE`,
          [studentId, user.institutionId]
        );
        if (!studentRes.rows.length) {
          const err: any = new Error('Student not found in this school.');
          err.code = 'STUDENT_NOT_FOUND';
          throw err;
        }
        const stu = studentRes.rows[0];
        const beforeSummary = await getStudentFeeSummary({ institutionId: user.institutionId, studentId, pgClient: client });
        const suppliedTotal = b.totalFee !== undefined && b.totalFee !== null ? money(Number(b.totalFee)) : 0;
        const authoritativeTotalFee = beforeSummary && beforeSummary.netFee > 0
          ? beforeSummary.netFee
          : suppliedTotal > 0
            ? suppliedTotal
            : money((beforeSummary?.alreadyPaid || 0) + amountPaid);
        const alreadyPaidBefore = beforeSummary?.alreadyPaid || 0;
        const remainingBalance = money(Math.max(0, authoritativeTotalFee - (alreadyPaidBefore + amountPaid)));

        const paymentId = `pay-${crypto.randomUUID()}`;
        const receiptNo = String(b.receiptNo || `RCP-${new Date().getFullYear()}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`);
        const txRef = idempotencyKey ? `IDEMP:${idempotencyKey}` : (b.transactionRef || null);
        const inserted = await client.query(
          `INSERT INTO fee_payments (
             id, institution_id, student_id, student_name, admission_no, class_grade, receipt_no, category, fee_head,
             total_fee, amount_paid, due_amount, payment_mode, transaction_ref, status, is_cancelled, payment_date, collected_by, created_by
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,'PAID',FALSE,$15::date,$16,$17)
           RETURNING *`,
          [
            paymentId, user.institutionId, stu.id, `${stu.first_name || ''} ${stu.last_name || ''}`.trim(),
            stu.admission_no || '', stu.class_grade || '', receiptNo, category, feeHead, authoritativeTotalFee, amountPaid, remainingBalance,
            paymentMode, txRef, paymentDate, user.fullName || user.username, user.id
          ]
        );

        // Allocate against open student invoices & update remaining balance atomically
        let unallocated = amountPaid;
        const openInvoices = await client.query(
          `SELECT i.id, i.total_amount,
             GREATEST(i.total_amount - COALESCE((
               SELECT SUM(pa.allocated_amount) FROM payment_allocations pa
               WHERE pa.institution_id = i.institution_id AND pa.invoice_id = i.id
             ), 0), 0)::numeric(14,2) AS balance_due
           FROM fee_invoices i
           WHERE i.institution_id = $1 AND i.student_id = $2
             AND i.status NOT IN ('CANCELLED', 'VOID')
           ORDER BY i.issue_date ASC, i.created_at ASC
           FOR UPDATE OF i`,
          [user.institutionId, stu.id]
        );
        for (const inv of openInvoices.rows) {
          if (unallocated <= 0) break;
          const alloc = money(Math.min(unallocated, Number(inv.balance_due || 0)));
          if (alloc <= 0) continue;
          await client.query(
            `INSERT INTO payment_allocations (id, institution_id, payment_id, invoice_id, allocated_amount) VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING`,
            [`alloc-${crypto.randomUUID()}`, user.institutionId, paymentId, inv.id, alloc]
          );
          const nextInvStatus = alloc >= Number(inv.balance_due || 0) ? 'PAID' : 'PARTIALLY_PAID';
          await client.query(`UPDATE fee_invoices SET status = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2`, [nextInvStatus, inv.id]);
          unallocated = money(unallocated - alloc);
        }

        await client.query(
          `UPDATE students SET fee_balance = $1, version = COALESCE(version, 1) + 1, updated_at = NOW() WHERE id = $2 AND institution_id = $3`,
          [remainingBalance, stu.id, user.institutionId]
        );

        await client.query(
          `INSERT INTO financial_ledger (id, institution_id, entry_type, source_type, source_id, debit_amount, credit_amount, entry_date, reference_number, description, created_by)
           VALUES ($1,$2,'FEE_COLLECTED','FEE_PAYMENT',$3,0,$4,$5::date,$6,$7,$8)`,
          [
            `ledger-${crypto.randomUUID()}`, user.institutionId, paymentId, amountPaid, paymentDate, receiptNo,
            `Fee payment (${category}) collected for ${stu.first_name || ''} ${stu.last_name || ''}`.trim(), user.id
          ]
        );
        const afterSummary = await getStudentFeeSummary({ institutionId: user.institutionId, studentId: stu.id, pgClient: client });
        return { payment: inserted.rows[0], idempotentReplay: false, feeSummary: afterSummary };
      });

      if (!result.idempotentReplay) {
        await writeFeeAuditLog(user.institutionId, user, 'FEE_PAYMENT_COLLECTED', `Collected ₹${amountPaid} (${category}, ${paymentMode}) receipt ${result.payment.receipt_no}. Remaining: ₹${result.feeSummary?.remainingBalance ?? 0}`);
        if (result.feeSummary) {
          await notifyParentAndStudentOnFeePayment({
            institutionId: user.institutionId,
            studentId,
            payment: {
              id: String(result.payment.id),
              receiptNo: String(result.payment.receipt_no),
              amountPaid,
              paymentMode,
              paymentDate
            },
            feeSummary: result.feeSummary
          });
        }
        broadcastSyncEvent(user.institutionId, {
          type: 'RECORD_COMMITTED',
          entityType: 'fee_payment',
          recordId: String(result.payment.id),
          action: 'CREATE',
          version: 1,
          actorId: user.id,
          actorName: user.fullName || user.username
        });
      }
      res.status(result.idempotentReplay ? 200 : 201).json({ success: true, source: 'postgresql', ...result });
      return;
    }

    const state = LocalPersistence.readState();
    state.fee_payments = state.fee_payments || [];
    if (idempotencyKey) {
      const existing = state.fee_payments.find(
        (p: any) => p.institution_id === user.institutionId && p.idempotency_key === idempotencyKey
      );
      if (existing) {
        res.status(200).json({
          success: true,
          source: 'local_ledger',
          payment: existing,
          idempotentReplay: true,
          feeSummary: await getStudentFeeSummary({ institutionId: user.institutionId, studentId })
        });
        return;
      }
    }

    const stuIdx = (state.students || []).findIndex(
      (s: any) => String(s.id) === studentId && String(s.institution_id || s.institutionId) === user.institutionId && !s.is_deleted && !s.isDeleted
    );
    if (stuIdx === -1) {
      res.status(404).json({ error: 'Student not found in this school.', code: 'STUDENT_NOT_FOUND' });
      return;
    }
    const stu = state.students[stuIdx];
    const beforeSummary = await getStudentFeeSummary({ institutionId: user.institutionId, studentId });
    const suppliedTotal = b.totalFee !== undefined && b.totalFee !== null ? money(Number(b.totalFee)) : 0;
    const totalFee = beforeSummary && beforeSummary.netFee > 0
      ? beforeSummary.netFee
      : suppliedTotal > 0
        ? suppliedTotal
        : money((beforeSummary?.alreadyPaid || 0) + amountPaid);
    const alreadyPaidBefore = beforeSummary?.alreadyPaid || 0;
    const dueAmount = money(Math.max(0, totalFee - (alreadyPaidBefore + amountPaid)));

    const paymentId = `pay-${crypto.randomUUID()}`;
    const receiptNo = String(b.receiptNo || `RCP-${new Date().getFullYear()}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`);
    const studentName = `${stu.first_name || stu.firstName || ''} ${stu.last_name || stu.lastName || ''}`.trim() || stu.name || 'Student';
    const payment = {
      id: paymentId,
      institution_id: user.institutionId,
      student_id: stu.id,
      studentId: stu.id,
      student_name: studentName,
      studentName,
      admission_no: stu.admission_no || stu.admissionNo || '',
      admissionNo: stu.admission_no || stu.admissionNo || '',
      classGrade: stu.class_grade || stu.classGrade || '',
      section: stu.section || '',
      receipt_no: receiptNo,
      receiptNo,
      category,
      fee_head: feeHead,
      feeHead,
      academic_year: academicYear,
      total_fee: totalFee,
      totalFee,
      amount_paid: amountPaid,
      paidAmount: amountPaid,
      due_amount: dueAmount,
      dueAmount,
      payment_mode: paymentMode,
      mode: paymentMode,
      idempotency_key: idempotencyKey,
      status: 'PAID',
      is_cancelled: false,
      payment_date: paymentDate,
      date: paymentDate,
      remarks: String(b.remarks || ''),
      feeHeadsBreakdown: Array.isArray(b.feeHeadsBreakdown) ? b.feeHeadsBreakdown : [],
      collected_by: user.id,
      collected_by_name: user.fullName || user.username,
      adjustments: [],
      created_at: new Date().toISOString()
    };

    state.fee_payments.push(payment);
    state.students[stuIdx] = {
      ...stu,
      fee_balance: dueAmount,
      feeBalance: dueAmount,
      updated_at: new Date().toISOString()
    };
    const assignInv = (state.fee_invoices || []).find(
      (i: any) => i.institution_id === user.institutionId && i.id === `inv-assign-${stu.id}`
    );
    if (assignInv) {
      assignInv.status = dueAmount <= 0 ? 'PAID' : 'PARTIALLY_PAID';
      assignInv.updated_at = new Date().toISOString();
    }
    LocalPersistence.writeState(state);

    const feeSummary = (await getStudentFeeSummary({ institutionId: user.institutionId, studentId }))!;
    await writeFeeAuditLog(user.institutionId, user, 'FEE_PAYMENT_COLLECTED', `Collected ₹${amountPaid} (${category}, ${paymentMode}) for ${studentName} [${receiptNo}]. Remaining: ₹${feeSummary.remainingBalance}`);
    await notifyParentAndStudentOnFeePayment({
      institutionId: user.institutionId,
      studentId,
      payment: {
        id: paymentId,
        receiptNo,
        amountPaid,
        paymentMode,
        paymentDate
      },
      feeSummary
    });
    broadcastSyncEvent(user.institutionId, {
      type: 'RECORD_COMMITTED',
      entityType: 'fee_payment',
      recordId: paymentId,
      action: 'CREATE',
      version: 1,
      actorId: user.id,
      actorName: user.fullName || user.username
    });
    res.status(201).json({ success: true, source: 'local_ledger', payment, feeSummary, idempotentReplay: false });
  } catch (e: any) {
    const status = e?.code === 'STUDENT_NOT_FOUND' ? 404 : 503;
    res.status(status).json({ error: e?.message || 'Fee payment recording failed.', code: e?.code || 'PAYMENT_SAVE_FAILED' });
  }
});

// Audited Refund / Reversal / Adjustment (NEVER silently edits settled amount)
router.post('/payments/:paymentId/adjust', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if (!canUseStorage(res)) return;
  const user = req.user!;
  if (!canApproveFeeAdjustments(user)) {
    res.status(403).json({ error: 'You do not have permission to process fee refunds or adjustments.', code: 'ADJUSTMENT_FORBIDDEN' });
    return;
  }

  const paymentId = String(req.params.paymentId || '').trim();
  const b = req.body || {};
  const adjustmentType = String(b.adjustmentType || 'REFUND').trim().toUpperCase();
  const amount = money(Number(b.amount || 0));
  const reason = String(b.reason || '').trim();

  if (!['REFUND', 'REVERSAL', 'WAIVER_ADJUSTMENT'].includes(adjustmentType)) {
    res.status(400).json({ error: 'adjustmentType must be REFUND, REVERSAL, or WAIVER_ADJUSTMENT.', code: 'INVALID_ADJUSTMENT_TYPE' });
    return;
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    res.status(400).json({ error: 'Adjustment amount must be positive.', code: 'INVALID_AMOUNT' });
    return;
  }
  if (reason.length < 5) {
    res.status(400).json({ error: 'A detailed audit reason (minimum 5 characters) is required.', code: 'REASON_REQUIRED' });
    return;
  }

  try {
    const adjustmentId = `adj-${crypto.randomUUID()}`;
    const timestamp = new Date().toISOString();

    if (db.engine === 'PostgreSQL') {
      const existing = await db.query(
        'SELECT * FROM fee_payments WHERE id = $1 AND institution_id = $2',
        [paymentId, user.institutionId]
      );
      if (!existing.length) {
        res.status(404).json({ error: 'Fee payment record not found.', code: 'PAYMENT_NOT_FOUND' });
        return;
      }
      const p = existing[0];
      const originalPaid = money(Number(p.amount_paid || 0));
      if (amount > originalPaid) {
        res.status(400).json({ error: 'Adjustment amount cannot exceed original paid amount.', code: 'AMOUNT_EXCEEDS_PAID' });
        return;
      }
      const nextStatus = amount >= originalPaid ? (adjustmentType === 'REVERSAL' ? 'REVERSED' : 'REFUNDED') : 'ADJUSTED';
      await db.withTransaction(async (client: any) => {
        await client.query(
          `UPDATE fee_payments SET status = $1, is_cancelled = $2 WHERE id = $3 AND institution_id = $4`,
          [nextStatus, amount >= originalPaid, paymentId, user.institutionId]
        );
        await client.query(
          `INSERT INTO financial_ledger (id, institution_id, entry_type, source_type, source_id, debit_amount, credit_amount, entry_date, reference_number, description, created_by)
           VALUES ($1,$2,$3,'FEE_ADJUSTMENT',$4,$5,0,CURRENT_DATE,$6,$7,$8)`,
          [adjustmentId, user.institutionId, `FEE_${adjustmentType}`, paymentId, amount, p.receipt_no || paymentId, `${adjustmentType}: ${reason}`, user.id]
        );
      });
      await writeFeeAuditLog(user.institutionId, user, `FEE_PAYMENT_${adjustmentType}`, `Processed ${adjustmentType} of ₹${amount} on receipt ${p.receipt_no}: ${reason}`);
      res.status(201).json({
        success: true,
        source: 'postgresql',
        adjustment: { id: adjustmentId, paymentId, adjustmentType, amount, reason, status: nextStatus, processedBy: user.fullName || user.username, createdAt: timestamp }
      });
      return;
    }

    const state = LocalPersistence.readState();
    state.fee_payments = state.fee_payments || [];
    state.fee_adjustments = state.fee_adjustments || [];
    const idx = state.fee_payments.findIndex((p: any) => p.id === paymentId && p.institution_id === user.institutionId);
    if (idx === -1) {
      res.status(404).json({ error: 'Fee payment record not found.', code: 'PAYMENT_NOT_FOUND' });
      return;
    }
    const p = state.fee_payments[idx];
    const originalPaid = money(Number(p.amount_paid ?? p.paidAmount ?? 0));
    const alreadyAdjusted = money(
      state.fee_adjustments
        .filter((a: any) => a.payment_id === paymentId)
        .reduce((acc: number, a: any) => acc + Number(a.amount || 0), 0)
    );
    if (alreadyAdjusted + amount > originalPaid) {
      res.status(400).json({ error: 'Total adjustments cannot exceed original settled payment amount.', code: 'AMOUNT_EXCEEDS_PAID' });
      return;
    }

    const adjustment = {
      id: adjustmentId,
      institution_id: user.institutionId,
      payment_id: paymentId,
      receipt_no: p.receipt_no || p.receiptNo,
      adjustment_type: adjustmentType,
      amount,
      reason,
      processed_by: user.id,
      processed_by_name: user.fullName || user.username,
      created_at: timestamp
    };
    state.fee_adjustments.push(adjustment);

    // Original amount_paid stays immutable; only status & adjustment trail update
    const totalAdjusted = money(alreadyAdjusted + amount);
    const nextStatus = totalAdjusted >= originalPaid
      ? (adjustmentType === 'REVERSAL' ? 'REVERSED' : 'REFUNDED')
      : 'ADJUSTED';
    state.fee_payments[idx] = {
      ...p,
      status: nextStatus,
      is_cancelled: totalAdjusted >= originalPaid,
      adjustments: [...(p.adjustments || []), adjustment]
    };
    LocalPersistence.writeState(state);

    await writeFeeAuditLog(user.institutionId, user, `FEE_PAYMENT_${adjustmentType}`, `Processed ${adjustmentType} of ₹${amount} on receipt ${p.receipt_no}: ${reason}`);
    res.status(201).json({
      success: true,
      source: 'local_ledger',
      adjustment,
      payment: state.fee_payments[idx]
    });
  } catch (e: any) {
    console.error('[Fee Ledger] adjustment failed:', e?.message || e);
    res.status(503).json({ error: 'Fee adjustment could not be processed.', code: 'ADJUSTMENT_FAILED' });
  }
});

// ============================================================================
// 5. PARENT & STUDENT SELF-SERVICE FEE STATEMENT (STRICT 403 ISOLATION)
// ============================================================================
async function resolveAuthorizedSelfServiceStudentIds(user: NonNullable<AuthenticatedRequest['user']>): Promise<string[]> {
  const role = String(user.role || '').trim().toLowerCase();
  const instId = user.institutionId;

  if (db.engine === 'PostgreSQL') {
    if (role === 'student') {
      const rows = await db.query(
        `SELECT id FROM students WHERE institution_id = $1 AND COALESCE(is_deleted, FALSE) = FALSE
         AND (id = $2 OR user_id = $3 OR LOWER(COALESCE(email,'')) = LOWER($4))`,
        [instId, user.linkedEntityId || '', user.id, user.email || '']
      ).catch(() => []);
      return rows.map((r: any) => String(r.id));
    }
    if (role === 'parent') {
      const rows = await db.query(
        `SELECT DISTINCT s.id
         FROM students s
         LEFT JOIN parent_student_links psl ON psl.student_id = s.id AND psl.institution_id = s.institution_id
         WHERE s.institution_id = $1 AND COALESCE(s.is_deleted, FALSE) = FALSE
           AND (psl.parent_user_id = $2 OR s.id = $3 OR LOWER(COALESCE(s.parent_email,'')) = LOWER($4))`,
        [instId, user.id, user.linkedEntityId || '', user.email || '']
      ).catch(() => []);
      return rows.map((r: any) => String(r.id));
    }
    return [];
  }

  const state = LocalPersistence.readState();
  const students = (state.students || []).filter((s: any) => s.institution_id === instId && !s.is_deleted);
  const fullUser = (state.users || []).find((u: any) => u.id === user.id) || {};
  const linkedEntityId = user.linkedEntityId || fullUser.linked_entity_id || '';
  const userEmail = String(user.email || fullUser.email || '').trim().toLowerCase();
  const userPhone = String(fullUser.phone || '').replace(/\D/g, '');

  if (role === 'student') {
    return students
      .filter((s: any) =>
        s.id === linkedEntityId ||
        s.user_id === user.id ||
        (userEmail && String(s.email || '').trim().toLowerCase() === userEmail)
      )
      .map((s: any) => String(s.id));
  }
  if (role === 'parent') {
    const linkIds = new Set(
      (state.parent_student_links || [])
        .filter((l: any) => l.parent_user_id === user.id && l.institution_id === instId)
        .map((l: any) => String(l.student_id))
    );
    if (linkedEntityId) linkIds.add(String(linkedEntityId));
    return students
      .filter((s: any) => {
        if (linkIds.has(String(s.id))) return true;
        if (userEmail && String(s.parent_email || s.parentEmail || '').trim().toLowerCase() === userEmail) return true;
        const sParentPhone = String(s.parent_phone || s.parentPhone || '').replace(/\D/g, '');
        if (userPhone && sParentPhone && userPhone.slice(-10) === sParentPhone.slice(-10)) return true;
        return false;
      })
      .map((s: any) => String(s.id));
  }
  return [];
}

router.get('/my-fees', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if (!canUseStorage(res)) return;
  const user = req.user!;
  const role = String(user.role || '').trim().toLowerCase();
  const requestedStudentId = typeof req.query.studentId === 'string' ? req.query.studentId.trim() : null;

  try {
    let authorizedStudentIds: string[] = [];
    if (['parent', 'student'].includes(role)) {
      authorizedStudentIds = await resolveAuthorizedSelfServiceStudentIds(user);
      if (requestedStudentId && !authorizedStudentIds.includes(requestedStudentId)) {
        res.status(403).json({
          error: 'Access denied. You may only view fee records for your own account or linked children.',
          code: 'FEE_SELF_SERVICE_FORBIDDEN'
        });
        return;
      }
    } else if (['super admin', 'school admin', 'principal', 'accountant', 'cashier'].includes(role)) {
      authorizedStudentIds = requestedStudentId ? [requestedStudentId] : [];
    } else {
      res.status(403).json({ error: 'Not authorized to access student fee statements.', code: 'FORBIDDEN' });
      return;
    }

    const targetIds = requestedStudentId ? [requestedStudentId] : authorizedStudentIds;

    if (db.engine === 'PostgreSQL') {
      if (targetIds.length === 0) {
        res.json({ source: 'postgresql', students: [], structures: [], payments: [], summary: { totalAssessed: 0, totalPaid: 0, outstanding: 0 } });
        return;
      }
      const [studentRows, paymentRows, invoiceRows, structureRows] = await Promise.all([
        db.query('SELECT id, first_name, last_name, admission_no, class_grade, section FROM students WHERE institution_id = $1 AND id = ANY($2::text[])', [user.institutionId, targetIds]),
        db.query('SELECT * FROM fee_payments WHERE institution_id = $1 AND student_id = ANY($2::text[]) ORDER BY payment_date DESC', [user.institutionId, targetIds]),
        db.query("SELECT * FROM fee_invoices WHERE institution_id = $1 AND student_id = ANY($2::text[]) AND status NOT IN ('CANCELLED','VOID')", [user.institutionId, targetIds]),
        db.query('SELECT id, code, name, category, default_amount AS amount, frequency FROM fee_heads WHERE institution_id = $1 AND is_active = TRUE', [user.institutionId])
      ]);
      const totalPaid = money(paymentRows.filter((p: any) => isCollectedPaymentStatus(p.status, p.is_cancelled)).reduce((a: number, p: any) => a + Number(p.amount_paid || 0), 0));
      const totalAssessed = money(invoiceRows.reduce((a: number, i: any) => a + Number(i.total_amount || 0), 0));
      res.json({
        source: 'postgresql',
        students: studentRows,
        structures: structureRows,
        invoices: invoiceRows,
        payments: paymentRows,
        summary: { totalAssessed, totalPaid, outstanding: money(Math.max(0, totalAssessed - totalPaid)) }
      });
      return;
    }

    const state = LocalPersistence.readState();
    const targetSet = new Set(targetIds);
    const students = (state.students || []).filter((s: any) => s.institution_id === user.institutionId && targetSet.has(String(s.id)));
    const studentGrades = new Set(students.map((s: any) => String(s.class_grade || s.classGrade || '')));
    const structures = (state.fee_structures || []).filter(
      (st: any) => st.institution_id === user.institutionId && st.isActive !== false && (!st.classGrade || st.classGrade === 'All' || studentGrades.has(st.classGrade))
    );
    const payments = (state.fee_payments || []).filter((p: any) => p.institution_id === user.institutionId && targetSet.has(String(p.student_id || p.studentId)));
    const invoices = (state.fee_invoices || []).filter((i: any) => i.institution_id === user.institutionId && targetSet.has(String(i.student_id)) && !['CANCELLED', 'VOID'].includes(String(i.status || '').toUpperCase()));

    const totalPaid = money(payments.filter((p: any) => isCollectedPaymentStatus(p.status, p.is_cancelled)).reduce((a: number, p: any) => a + Number(p.amount_paid ?? p.paidAmount ?? 0), 0));
    const invoiceTotal = money(invoices.reduce((a: number, i: any) => a + Number(i.total_amount || 0), 0));
    const totalAssessed = invoiceTotal > 0 ? invoiceTotal : money(payments.reduce((a: number, p: any) => a + Number(p.total_fee ?? p.totalFee ?? p.amount_paid ?? 0), 0));
    const outstanding = money(Math.max(0, totalAssessed - totalPaid));

    res.json({
      source: 'local_ledger',
      students,
      structures,
      invoices,
      payments,
      summary: { totalAssessed, totalPaid, outstanding }
    });
  } catch (e: any) {
    console.error('[Fee Ledger] my-fees failed:', e?.message || e);
    res.status(503).json({ error: 'Personal fee ledger unavailable.', code: 'MY_FEES_UNAVAILABLE' });
  }
});

// ============================================================================
// 6. INVOICES & STUDENT STATEMENT
// ============================================================================
router.post('/invoices', authenticateToken, requirePermission('fees', 'create'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if (!canUseStorage(res)) return;
  const user = req.user!;
  const b = req.body || {};
  const studentId = String(b.studentId || '');
  const year = String(b.academicYear || '');
  const items = Array.isArray(b.items) ? b.items : [];
  const discount = Number(b.discountAmount || 0);
  const tax = Number(b.taxAmount || 0);
  if (!studentId || !/^\d{4}-\d{4}$/.test(year) || !items.length || items.length > 100 || !Number.isFinite(discount) || discount < 0 || !Number.isFinite(tax) || tax < 0) {
    res.status(400).json({ error: 'Student, academic year, valid discount/tax and invoice items are required.', code: 'INVALID_INVOICE' });
    return;
  }
  try {
    if (db.engine === 'PostgreSQL') {
      const result = await db.withTransaction(async (client: any) => {
        const student = await client.query('SELECT id,first_name,last_name FROM students WHERE id=$1 AND institution_id=$2 AND COALESCE(is_deleted,FALSE)=FALSE FOR UPDATE', [studentId, user.institutionId]);
        if (!student.rows.length) { const e: any = new Error('Student not found in this school.'); e.code = 'STUDENT_NOT_FOUND'; throw e; }
        const normalized: any[] = [];
        for (const item of items) {
          const headId = item.feeHeadId ? String(item.feeHeadId) : null;
          const qty = Number(item.quantity || 1); const unit = Number(item.unitAmount);
          if (!Number.isFinite(qty) || qty <= 0 || !Number.isFinite(unit) || unit < 0) { const e: any = new Error('Invalid invoice item quantity or amount.'); e.code = 'INVALID_ITEM'; throw e; }
          let name = String(item.name || '').trim();
          if (headId) {
            const head = await client.query('SELECT name,is_active FROM fee_heads WHERE id=$1 AND institution_id=$2', [headId, user.institutionId]);
            if (!head.rows.length || !head.rows[0].is_active) { const e: any = new Error('Fee head not found or inactive in this school.'); e.code = 'INVALID_HEAD'; throw e; }
            name = head.rows[0].name;
          }
          if (!name) { const e: any = new Error('Fee item name is required.'); e.code = 'INVALID_ITEM'; throw e; }
          normalized.push({ headId, name, qty, unit, line: Math.round(qty * unit * 100) / 100 });
        }
        const subtotal = Math.round(normalized.reduce((n, x) => n + x.line, 0) * 100) / 100;
        if (discount > subtotal) { const e: any = new Error('Discount cannot exceed invoice subtotal.'); e.code = 'INVALID_TOTAL'; throw e; }
        const total = Math.round((subtotal - discount + tax) * 100) / 100;
        const invoiceId = 'inv-' + crypto.randomUUID();
        const invoiceNo = String(b.invoiceNumber || ('INV-' + Date.now() + '-' + crypto.randomUUID().slice(0, 6).toUpperCase()));
        const invoice = await client.query("INSERT INTO fee_invoices(id,institution_id,student_id,invoice_number,academic_year,issue_date,due_date,subtotal,discount_amount,tax_amount,total_amount,status,notes,created_by) VALUES($1,$2,$3,$4,$5,COALESCE($6::date,CURRENT_DATE),$7::date,$8,$9,$10,$11,'ISSUED',$12,$13) RETURNING *", [invoiceId, user.institutionId, studentId, invoiceNo, year, b.issueDate || null, b.dueDate || null, subtotal, discount, tax, total, b.notes || null, user.id]);
        for (const item of normalized) { await client.query('INSERT INTO fee_invoice_items(id,institution_id,invoice_id,fee_head_id,fee_head_name,quantity,unit_amount,line_amount) VALUES($1,$2,$3,$4,$5,$6,$7,$8)', ['item-' + crypto.randomUUID(), user.institutionId, invoiceId, item.headId, item.name, item.qty, item.unit, item.line]); }
        if (total > 0) { await client.query("INSERT INTO financial_ledger(id,institution_id,entry_type,source_type,source_id,debit_amount,credit_amount,entry_date,reference_number,description,created_by) VALUES($1,$2,'FEE_ASSESSED','FEE_INVOICE',$3,$4,0,CURRENT_DATE,$5,$6,$7)", ['ledger-' + crypto.randomUUID(), user.institutionId, invoiceId, total, invoiceNo, 'Fee invoice assessed for ' + student.rows[0].first_name + ' ' + student.rows[0].last_name, user.id]); }
        return { invoice: invoice.rows[0], items: normalized };
      });
      res.status(201).json({ success: true, source: 'postgresql', ...result });
      return;
    }

    const state = LocalPersistence.readState();
    const stu = (state.students || []).find((s: any) => s.id === studentId && s.institution_id === user.institutionId && !s.is_deleted);
    if (!stu) { res.status(404).json({ error: 'Student not found in this school.', code: 'STUDENT_NOT_FOUND' }); return; }
    const normalized = items.map((item: any) => {
      const qty = Number(item.quantity || 1);
      const unit = Number(item.unitAmount || 0);
      return { headId: item.feeHeadId || null, name: String(item.name || 'Fee Item'), qty, unit, line: money(qty * unit) };
    });
    const subtotal = money(normalized.reduce((n: number, x: any) => n + x.line, 0));
    if (discount > subtotal) { res.status(400).json({ error: 'Discount cannot exceed invoice subtotal.', code: 'INVALID_TOTAL' }); return; }
    const total = money(subtotal - discount + tax);
    const invoiceId = 'inv-' + crypto.randomUUID();
    const invoiceNo = String(b.invoiceNumber || ('INV-' + Date.now() + '-' + crypto.randomUUID().slice(0, 6).toUpperCase()));
    const invoice = {
      id: invoiceId,
      institution_id: user.institutionId,
      student_id: studentId,
      invoice_number: invoiceNo,
      academic_year: year,
      issue_date: b.issueDate || new Date().toISOString().slice(0, 10),
      due_date: b.dueDate || null,
      subtotal,
      discount_amount: discount,
      tax_amount: tax,
      total_amount: total,
      status: 'ISSUED',
      notes: b.notes || null,
      items: normalized,
      created_by: user.id,
      created_at: new Date().toISOString()
    };
    state.fee_invoices = state.fee_invoices || [];
    state.fee_invoices.push(invoice);
    LocalPersistence.writeState(state);
    res.status(201).json({ success: true, source: 'local_ledger', invoice, items: normalized });
  } catch (e: any) {
    const status = e?.code === 'STUDENT_NOT_FOUND' ? 404 : ['INVALID_ITEM', 'INVALID_HEAD', 'INVALID_TOTAL'].includes(e?.code) ? 400 : e?.code === '23505' ? 409 : 503;
    res.status(status).json({ error: e?.message || 'Invoice creation failed.', code: e?.code || 'INVOICE_CREATE_FAILED' });
  }
});

router.get('/students/:studentId', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if (!canUseStorage(res)) return;
  const user = req.user!;
  const role = String(user.role || '').trim().toLowerCase();
  const targetStudentId = String(req.params.studentId || '').trim();

  // Strict Parent/Student isolation
  if (['parent', 'student'].includes(role)) {
    const allowedIds = await resolveAuthorizedSelfServiceStudentIds(user);
    if (!allowedIds.includes(targetStudentId)) {
      res.status(403).json({ error: 'Access denied to another student\'s fee ledger.', code: 'STUDENT_FEE_FORBIDDEN' });
      return;
    }
  } else if (!['super admin', 'platform owner', 'school admin', 'principal', 'accountant', 'cashier'].includes(role)) {
    const perms = Array.isArray(user.permissions) ? user.permissions : [];
    const canView = perms.some((p: any) => String(p?.module || '').toLowerCase() === 'fees' && p?.view);
    if (!canView) {
      res.status(403).json({ error: 'Not authorized to view student fee ledgers.', code: 'FORBIDDEN' });
      return;
    }
  }

  try {
    if (db.engine === 'PostgreSQL') {
      const student = await db.query('SELECT id,first_name,last_name,admission_no,class_grade FROM students WHERE id=$1 AND institution_id=$2 AND COALESCE(is_deleted,FALSE)=FALSE', [targetStudentId, user.institutionId]);
      if (!student.length) { res.status(404).json({ error: 'Student not found in this school.' }); return; }
      const [invoices, payments] = await Promise.all([
        db.query("SELECT i.*,COALESCE((SELECT SUM(a.allocated_amount) FROM payment_allocations a WHERE a.institution_id=i.institution_id AND a.invoice_id=i.id),0)::numeric(14,2) AS amount_paid,GREATEST(i.total_amount-COALESCE((SELECT SUM(a.allocated_amount) FROM payment_allocations a WHERE a.institution_id=i.institution_id AND a.invoice_id=i.id),0),0)::numeric(14,2) AS balance_due FROM fee_invoices i WHERE i.institution_id=$1 AND i.student_id=$2 ORDER BY i.issue_date DESC,i.created_at DESC", [user.institutionId, targetStudentId]),
        db.query('SELECT * FROM fee_payments WHERE institution_id=$1 AND student_id=$2 ORDER BY payment_date DESC', [user.institutionId, targetStudentId])
      ]);
      res.json({ source: 'postgresql', student: student[0], invoices, payments });
      return;
    }

    const state = LocalPersistence.readState();
    const student = (state.students || []).find((s: any) => s.id === targetStudentId && s.institution_id === user.institutionId && !s.is_deleted);
    if (!student) { res.status(404).json({ error: 'Student not found in this school.' }); return; }
    const invoices = (state.fee_invoices || []).filter((i: any) => i.institution_id === user.institutionId && i.student_id === targetStudentId);
    const payments = (state.fee_payments || []).filter((p: any) => p.institution_id === user.institutionId && (p.student_id === targetStudentId || p.studentId === targetStudentId));
    res.json({ source: 'local_ledger', student, invoices, payments });
  } catch (e: any) {
    console.error('[Fee Ledger] student statement failed:', e?.message || e);
    res.status(503).json({ error: 'Student fee statement unavailable.', code: 'STUDENT_FEE_UNAVAILABLE' });
  }
});

// Per-student authoritative fee summary (Total Assigned, Concession, Net Fee, Already Paid, Remaining Balance)
router.get('/students/:studentId/summary', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if (!canUseStorage(res)) return;
  const user = req.user!;
  const role = String(user.role || '').trim().toLowerCase();
  const targetStudentId = String(req.params.studentId || '').trim();

  if (['parent', 'student'].includes(role)) {
    const allowedIds = await resolveAuthorizedSelfServiceStudentIds(user);
    if (!allowedIds.includes(targetStudentId)) {
      res.status(403).json({ error: 'Access denied to another student\'s fee summary.', code: 'STUDENT_FEE_FORBIDDEN' });
      return;
    }
  } else if (!['super admin', 'platform owner', 'school admin', 'principal', 'vice principal', 'accountant', 'cashier'].includes(role)) {
    const perms = Array.isArray(user.permissions) ? user.permissions : [];
    const canView = perms.some((p: any) => String(p?.module || '').toLowerCase() === 'fees' && p?.view);
    if (!canView) {
      res.status(403).json({ error: 'Not authorized to view student fee summaries.', code: 'FORBIDDEN' });
      return;
    }
  }

  try {
    const summary = await getStudentFeeSummary({ institutionId: user.institutionId, studentId: targetStudentId });
    if (!summary) {
      res.status(404).json({ error: 'Student not found in this school.', code: 'STUDENT_NOT_FOUND' });
      return;
    }
    res.json({ success: true, summary });
  } catch (e: any) {
    res.status(503).json({ error: e?.message || 'Failed to compute student fee summary.', code: 'STUDENT_FEE_SUMMARY_FAILED' });
  }
});

// Admin-editable custom fee assignment per student
router.put('/students/:studentId/assignment', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if (!canUseStorage(res)) return;
  const user = req.user!;
  const role = String(user.role || '').trim().toLowerCase();
  const perms = Array.isArray(user.permissions) ? user.permissions : [];
  const canEditStudentFee =
    ['super admin', 'platform owner', 'school admin', 'principal', 'vice principal', 'accountant'].includes(role) ||
    perms.some((p: any) => String(p?.module || '').toLowerCase() === 'fees' && (p?.edit || p?.manage || p?.configure));

  if (!canEditStudentFee) {
    res.status(403).json({ error: 'Only Admin, Principal, or Accountant may edit a student\'s assigned fee.', code: 'FEE_ASSIGNMENT_FORBIDDEN' });
    return;
  }

  const targetStudentId = String(req.params.studentId || '').trim();
  const body = req.body || {};

  try {
    const summary = await assignStudentCustomFee({
      institutionId: user.institutionId,
      studentId: targetStudentId,
      breakdown: body.breakdown,
      totalFee: body.totalFee,
      concession: body.concession,
      notes: body.notes,
      academicYear: body.academicYear,
      actor: {
        id: user.id,
        fullName: user.fullName,
        username: user.username,
        role: user.role
      }
    });
    res.json({ success: true, summary });
  } catch (e: any) {
    const status = e?.code === 'STUDENT_NOT_FOUND' ? 404 : ['INVALID_FEE_AMOUNT', 'INVALID_CONCESSION_AMOUNT'].includes(e?.code) ? 400 : 503;
    res.status(status).json({ error: e?.message || 'Failed to update student fee assignment.', code: e?.code || 'FEE_ASSIGNMENT_FAILED' });
  }
});

export default router;