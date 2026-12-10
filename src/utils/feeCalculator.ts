import { FeePayment, SchoolStoreData, Student } from '../types';

const NON_COLLECTED_STATUSES = new Set([
  'CANCELLED',
  'VOID',
  'FAILED',
  'PENDING',
  'REVERSED',
  'REFUNDED'
]);

const roundMoney = (val: unknown): number => {
  const n = Number(val ?? 0);
  if (!Number.isFinite(n)) return 0;
  return Math.round((n + Number.EPSILON) * 100) / 100;
};

export function isValidCollectedPayment(payment: any): boolean {
  if (!payment) return false;
  if (payment.isCancelled || payment.is_cancelled) return false;
  const status = String(payment.status || 'Paid').trim().toUpperCase();
  return !NON_COLLECTED_STATUSES.has(status);
}

export function getPaymentPaidAmount(payment: any): number {
  return Math.max(0, roundMoney(payment?.paidAmount ?? payment?.amount_paid ?? payment?.amountPaid ?? 0));
}

export function getStudentBreakdownSum(student: Student): number {
  const bd = student?.feeBreakdown || (student as any)?.fee_breakdown;
  if (!bd || typeof bd !== 'object' || Array.isArray(bd)) return 0;
  return roundMoney(
    Object.values(bd).reduce((sum: number, v: any) => {
      const num = Number(v ?? 0);
      return sum + (Number.isFinite(num) && num > 0 ? num : 0);
    }, 0)
  );
}

export interface StudentFeeSnapshot {
  totalAssigned: number;
  concession: number;
  netFee: number;
  totalPaid: number;
  remainingBalance: number;
  status: 'Paid' | 'Partial' | 'Pending' | 'Overdue' | 'Not Assigned';
  paymentsCount: number;
}

export function computeStudentFeeSnapshot(
  student: Student,
  payments: FeePayment[] = [],
  feeHeads: any[] = [],
  studentOptIns?: Record<string, boolean>
): StudentFeeSnapshot {
  const validPayments = (payments || []).filter(
    (p: any) =>
      isValidCollectedPayment(p) &&
      (String(p.studentId || p.student_id || '') === String(student.id || '') ||
        (student.admissionNo && String(p.admissionNo || p.admission_no || '') === String(student.admissionNo)))
  );

  const totalPaid = roundMoney(validPayments.reduce((sum, p) => sum + getPaymentPaidAmount(p), 0));

  const rawAssigned = student.feeTotalAssigned ?? (student as any).fee_total_assigned;
  const breakdownSum = getStudentBreakdownSum(student);

  let totalAssigned = 0;
  if (rawAssigned !== undefined && rawAssigned !== null && rawAssigned !== '' && Number(rawAssigned) >= 0) {
    totalAssigned = roundMoney(rawAssigned);
  } else if (breakdownSum > 0) {
    totalAssigned = breakdownSum;
  } else if (studentOptIns && feeHeads?.length) {
    // Fallback only if explicit opt-ins are active in the current session
    let optSum = 0;
    Object.entries(studentOptIns).forEach(([colKey, checked]) => {
      if (!checked) return;
      const head = feeHeads.find(
        (h) =>
          String(h?.category || '').toLowerCase().includes(colKey.toLowerCase()) ||
          String(h?.title || h?.name || '').toLowerCase().includes(colKey.toLowerCase())
      );
      if (head) optSum += Number(head.amount ?? head.defaultAmount ?? 0);
    });
    totalAssigned = roundMoney(optSum);
  }

  const concession = Math.max(
    0,
    roundMoney(student.feeConcession ?? (student as any).fee_concession ?? 0)
  );

  let netFee = Math.max(0, roundMoney(totalAssigned - concession));

  // If no explicit fee assignment exists yet, preserve any stored remaining balance or payment totalFee
  if (netFee === 0) {
    const rawBalance = Number(student.feeBalance ?? (student as any).fee_balance ?? 0);
    const maxPaymentTotal = validPayments.reduce((mx, p: any) => {
      const tf = Number(p.totalAmount ?? p.totalFee ?? p.total_fee ?? 0);
      return tf > mx ? tf : mx;
    }, 0);
    if (maxPaymentTotal > 0) {
      netFee = roundMoney(maxPaymentTotal);
      totalAssigned = roundMoney(maxPaymentTotal + concession);
    } else if (rawBalance > 0) {
      netFee = roundMoney(totalPaid + rawBalance);
      totalAssigned = roundMoney(netFee + concession);
    }
  }

  const remainingBalance = Math.max(0, roundMoney(netFee - totalPaid));
  const hasFeeConfigured = netFee > 0 || totalPaid > 0;
  const status: StudentFeeSnapshot['status'] = !hasFeeConfigured
    ? 'Not Assigned'
    : remainingBalance === 0
      ? 'Paid'
      : totalPaid > 0
        ? 'Partial'
        : remainingBalance > 5000
          ? 'Overdue'
          : 'Pending';

  return {
    totalAssigned,
    concession,
    netFee,
    totalPaid,
    remainingBalance,
    status,
    paymentsCount: validPayments.length
  };
}

export function computeStoreFeeTotals(store: Partial<SchoolStoreData>) {
  const students = Array.isArray(store.students) ? store.students.filter((s) => !s?.isDeleted && !(s as any)?.is_deleted) : [];
  const payments = Array.isArray(store.payments)
    ? store.payments
    : Array.isArray(store.feePayments)
      ? store.feePayments
      : [];
  const feeHeads = Array.isArray(store.feeHeads) ? store.feeHeads : [];

  const validPayments = payments.filter(isValidCollectedPayment);
  const collected = roundMoney(validPayments.reduce((sum, p) => sum + getPaymentPaidAmount(p), 0));

  let assessed = 0;
  let outstanding = 0;
  let studentsWithDuesCount = 0;

  const matchedPaymentIds = new Set<string>();
  for (const stu of students) {
    const snap = computeStudentFeeSnapshot(stu, validPayments, feeHeads);
    assessed += snap.netFee;
    outstanding += snap.remainingBalance;
    if (snap.remainingBalance > 0) studentsWithDuesCount += 1;

    validPayments.forEach((p: any) => {
      if (
        String(p.studentId || p.student_id || '') === String(stu.id || '') ||
        (stu.admissionNo && String(p.admissionNo || p.admission_no || '') === String(stu.admissionNo))
      ) {
        if (p.id) matchedPaymentIds.add(String(p.id));
      }
    });
  }

  // Include orphan payments whose student isn't in store.students
  for (const p of validPayments as any[]) {
    if (p.id && matchedPaymentIds.has(String(p.id))) continue;
    const paid = getPaymentPaidAmount(p);
    const due = Math.max(0, roundMoney(p.dueAmount ?? p.due_amount ?? 0));
    assessed += paid + due;
    outstanding += due;
    if (due > 0) studentsWithDuesCount += 1;
  }

  assessed = roundMoney(Math.max(assessed, collected));
  outstanding = roundMoney(outstanding);
  const realizationRate =
    assessed > 0
      ? Math.min(100, Math.round((collected / assessed) * 100))
      : collected > 0
        ? 100
        : 0;

  return {
    assessed,
    collected,
    outstanding,
    realizationRate,
    studentsWithDuesCount,
    transactionsCount: validPayments.length
  };
}
