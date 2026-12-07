import crypto from 'crypto';
import { Router, Response } from 'express';
import { db } from '../db/connection';
import { AuthenticatedRequest, authenticateToken, requirePermission } from '../middleware/auth';

const router = Router();
const postgresOnly = (res: Response): boolean => {
  if (db.engine === 'PostgreSQL') return true;
  res.status(503).json({ error: 'PostgreSQL payroll is required; local/demo payroll is disabled.', code: 'POSTGRES_REQUIRED' });
  return false;
};
const money = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;
const validMonth = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
const monthDates = (month: string) => {
  const [year, monthNumber] = month.split('-').map(Number);
  const start = new Date(Date.UTC(year, monthNumber - 1, 1));
  const end = new Date(Date.UTC(year, monthNumber, 0));
  return { year, monthNumber, start: start.toISOString().slice(0, 10), end: end.toISOString().slice(0, 10), days: end.getUTCDate() };
};
const isWorkingDay = (isoDate: string): boolean => new Date(isoDate + 'T00:00:00Z').getUTCDay() !== 0;

async function buildPayrollPreview(institutionId: string, month: string) {
  const dates = monthDates(month);
  const [staffRows, attendanceRows, leaveRows, existingRows] = await Promise.all([
    db.query(`SELECT id, name, emp_id, department, designation, joining_date, salary_basic, status
      FROM staff WHERE institution_id=$1 AND COALESCE(status,'Active') <> 'Inactive' ORDER BY name ASC`, [institutionId]),
    db.query(`SELECT staff_id, date::text AS attendance_date, UPPER(REPLACE(status,' ','_')) AS status
      FROM staff_attendance WHERE institution_id=$1 AND date >= $2::date AND date <= $3::date`, [institutionId, dates.start, dates.end]),
    db.query(`SELECT staff_id, leave_type, start_date::text AS start_date, end_date::text AS end_date, status
      FROM staff_leaves WHERE institution_id=$1 AND UPPER(status) IN ('APPROVED','ACCEPTED')
        AND start_date <= $3::date AND end_date >= $2::date`, [institutionId, dates.start, dates.end]),
    db.query('SELECT staff_id FROM payroll_records WHERE institution_id=$1 AND payroll_month=$2', [institutionId, month])
  ]);
  const attendanceByStaff = new Map<string, Map<string, string>>();
  for (const row of attendanceRows) {
    if (!attendanceByStaff.has(String(row.staff_id))) attendanceByStaff.set(String(row.staff_id), new Map());
    attendanceByStaff.get(String(row.staff_id))!.set(String(row.attendance_date).slice(0, 10), String(row.status));
  }
  const leavesByStaff = new Map<string, Array<{ start: string; end: string; type: string }>>();
  for (const row of leaveRows) {
    const key = String(row.staff_id);
    if (!leavesByStaff.has(key)) leavesByStaff.set(key, []);
    leavesByStaff.get(key)!.push({ start: String(row.start_date).slice(0, 10), end: String(row.end_date).slice(0, 10), type: String(row.leave_type || 'Leave') });
  }
  const existing = new Set(existingRows.map((r: any) => String(r.staff_id)));
  const staff = staffRows.map((member: any) => {
    const id = String(member.id);
    const salary = Number(member.salary_basic || 0);
    const joined = String(member.joining_date || dates.start).slice(0, 10);
    const first = joined > dates.start ? joined : dates.start;
    const daily = salary / dates.days;
    const attendance = attendanceByStaff.get(id) || new Map<string, string>();
    const leaves = leavesByStaff.get(id) || [];
    let expectedWorkdays = 0, presentDays = 0, halfDays = 0, absentDays = 0, approvedLeaveDays = 0, missingDays = 0;
    const unknownStatuses: Array<{ date: string; status: string }> = [];
    for (let cursor = new Date(first + 'T00:00:00Z'); cursor.toISOString().slice(0, 10) <= dates.end; cursor.setUTCDate(cursor.getUTCDate() + 1)) {
      const day = cursor.toISOString().slice(0, 10);
      if (!isWorkingDay(day)) continue;
      expectedWorkdays++;
      const status = attendance.get(day);
      const approvedLeave = leaves.some(l => l.start <= day && l.end >= day);
      if (!status && approvedLeave) { approvedLeaveDays++; continue; }
      if (!status) { missingDays++; continue; }
      if (['PRESENT','ON_TIME','LATE','WORK_FROM_HOME'].includes(status)) { presentDays++; continue; }
      if (['HALF_DAY','HALFDAY'].includes(status)) { halfDays++; continue; }
      if (['ABSENT','A'].includes(status)) { absentDays++; continue; }
      if (['LEAVE','ON_LEAVE'].includes(status) && approvedLeave) { approvedLeaveDays++; continue; }
      if (['HOLIDAY','WEEK_OFF','WEEKEND'].includes(status)) continue;
      unknownStatuses.push({ date: day, status });
    }
    const unpaidUnits = absentDays + halfDays * 0.5;
    const deductions = money(unpaidUnits * daily);
    const gross = money(salary);
    const net = money(Math.max(0, gross - deductions));
    return {
      staffId: id, staffName: member.name, employeeId: member.emp_id, department: member.department,
      designation: member.designation, joiningDate: joined, basicSalary: money(salary),
      calendarDays: dates.days, expectedWorkdays, presentDays, halfDays, absentDays, approvedLeaveDays,
      missingDays, unknownStatuses, unpaidUnits, attendanceDeduction: deductions,
      allowances: 0, otherDeductions: 0, grossSalary: gross, netSalary: net,
      alreadyGenerated: existing.has(id), canGenerate: salary > 0 && missingDays === 0 && unknownStatuses.length === 0 && !existing.has(id)
    };
  });
  return {
    source: 'postgresql_staff_attendance_and_payroll_records',
    month, periodStart: dates.start, periodEnd: dates.end,
    policy: { salaryBasis: 'CALENDAR_DAYS', divisor: dates.days, weeklyOff: 'SUNDAY', absentDeduction: 'UNPAID_DAILY_RATE', halfDayDeduction: '50%', approvedLeave: 'Paid when approved', latePenalty: 'Not applied by this endpoint; requires configured payroll policy' },
    totals: {
      staffCount: staff.length,
      readyCount: staff.filter((s: any) => s.canGenerate).length,
      missingAttendanceCount: staff.reduce((n: number, s: any) => n + s.missingDays, 0),
      grossSalary: money(staff.reduce((n: number, s: any) => n + s.grossSalary, 0)),
      attendanceDeductions: money(staff.reduce((n: number, s: any) => n + s.attendanceDeduction, 0)),
      netSalary: money(staff.reduce((n: number, s: any) => n + s.netSalary, 0))
    },
    staff
  };
}

router.get('/preview', authenticateToken, requirePermission('payroll', 'view'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if (!postgresOnly(res)) return;
  const month = req.query.month;
  if (!validMonth(month)) { res.status(400).json({ error: 'month must be YYYY-MM.', code: 'INVALID_PAYROLL_MONTH' }); return; }
  try {
    const preview = await buildPayrollPreview(req.user!.institutionId, month);
    res.json(preview);
  } catch (error: any) {
    console.error('[Payroll] Preview failed:', error?.message || error);
    res.status(503).json({ error: 'Payroll preview unavailable from PostgreSQL.', code: 'PAYROLL_PREVIEW_UNAVAILABLE' });
  }
});

router.post('/generate', authenticateToken, requirePermission('payroll', 'create'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if (!postgresOnly(res)) return;
  const month = req.body?.month;
  if (!validMonth(month)) { res.status(400).json({ error: 'month must be YYYY-MM.', code: 'INVALID_PAYROLL_MONTH' }); return; }
  const dates = monthDates(month);
  const today = new Date().toISOString().slice(0, 10);
  if (dates.end >= today) { res.status(409).json({ error: 'Payroll can only be generated after the month is complete and attendance is closed.', code: 'PAYROLL_PERIOD_NOT_CLOSED' }); return; }
  try {
    const result = await db.withTransaction(async (client: any) => {
      const preview = await buildPayrollPreview(req.user!.institutionId, month);
      const blocked = preview.staff.filter((s: any) => !s.canGenerate);
      if (blocked.length) {
        const error: any = new Error('Payroll generation blocked: configure salary and complete attendance for every working day; resolve unknown attendance statuses or existing payroll rows.');
        error.code = 'PAYROLL_NOT_READY';
        error.blocked = blocked.map((s: any) => ({ staffId: s.staffId, staffName: s.staffName, missingDays: s.missingDays, unknownStatuses: s.unknownStatuses, alreadyGenerated: s.alreadyGenerated, basicSalary: s.basicSalary }));
        throw error;
      }
      const saved = [];
      for (const s of preview.staff) {
        const slip = 'PAY-' + month.replace('-', '') + '-' + crypto.randomUUID().slice(0, 8).toUpperCase();
        const breakdown = {
          source: 'staff_attendance',
          periodStart: dates.start, periodEnd: dates.end,
          presentDays: s.presentDays, halfDays: s.halfDays, absentDays: s.absentDays,
          approvedLeaveDays: s.approvedLeaveDays, missingDays: s.missingDays,
          unpaidUnits: s.unpaidUnits, attendanceDeduction: s.attendanceDeduction,
          policy: preview.policy
        };
        const rows = await client.query(`INSERT INTO payroll_records(
          id,institution_id,payroll_slip_no,staff_id,staff_name,emp_id,department,designation,
          payroll_month,paid_days,leave_deduction_days,basic_salary,allowances,deductions,
          gross_salary,net_salary,salary_breakdown,payment_status,payment_mode,payment_date,created_by
        ) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,0,$13,$14,$15,$16,'CALCULATED',NULL,CURRENT_DATE,$17)
        RETURNING id,payroll_slip_no,staff_id,staff_name,payroll_month,basic_salary,deductions,gross_salary,net_salary,payment_status,salary_breakdown`,
        ['payroll-'+crypto.randomUUID(),req.user!.institutionId,slip,s.staffId,s.staffName,s.employeeId,s.department,s.designation,month,
          Math.max(0,dates.days-s.absentDays-s.halfDays),s.absentDays,s.basicSalary,s.attendanceDeduction,s.grossSalary,s.netSalary,
          JSON.stringify(breakdown),req.user!.id]);
        saved.push(rows.rows[0]);
      }
      await client.query(`INSERT INTO audit_logs(id,institution_id,action,category,actor_id,actor_name,actor_role,details,timestamp)
        VALUES($1,$2,'PAYROLL_GENERATED','HR',$3,$4,$5,$6,NOW())`,
        ['audit-'+crypto.randomUUID(),req.user!.institutionId,req.user!.id,req.user!.fullName,req.user!.role,
          `Generated attendance-based payroll for ${month}; ${saved.length} staff records. Not marked as paid.`]);
      return saved;
    });
    res.status(201).json({ success: true, source: 'postgresql', status: 'CALCULATED', paid: false, count: result.length, payroll: result });
  } catch (error: any) {
    if (error?.code === 'PAYROLL_NOT_READY') { res.status(409).json({ error: error.message, code: error.code, blocked: error.blocked }); return; }
    if (error?.code === '23505') { res.status(409).json({ error: 'Payroll already exists for one or more staff members in this month.', code: 'PAYROLL_ALREADY_EXISTS' }); return; }
    console.error('[Payroll] Generation failed:', error?.message || error);
    res.status(503).json({ error: 'Payroll was not generated; no staff salary was marked paid.', code: 'PAYROLL_GENERATION_FAILED' });
  }
});

router.get('/records', authenticateToken, requirePermission('payroll', 'view'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if (!postgresOnly(res)) return;
  const month = req.query.month;
  if (month !== undefined && !validMonth(month)) { res.status(400).json({ error: 'month must be YYYY-MM.', code: 'INVALID_PAYROLL_MONTH' }); return; }
  try {
    const params: any[] = [req.user!.institutionId];
    let where = 'institution_id=$1';
    if (month) { params.push(month); where += ' AND payroll_month=$2'; }
    const payroll = await db.query(`SELECT id,payroll_slip_no AS "slipNo",staff_id AS "staffId",staff_name AS "staffName",emp_id AS "employeeId",department,designation,payroll_month AS month,paid_days AS "paidDays",leave_deduction_days AS "leaveDeductionDays",basic_salary AS "basicSalary",allowances,deductions,gross_salary AS "grossSalary",net_salary AS "netSalary",salary_breakdown AS "salaryBreakdown",payment_status AS status,payment_mode AS "paymentMode",payment_date AS "paymentDate",transaction_ref AS "transactionRef",created_at AS "createdAt" FROM payroll_records WHERE ${where} ORDER BY payroll_month DESC,staff_name ASC`, params);
    res.json({ source: 'postgresql', payroll });
  } catch (error: any) {
    console.error('[Payroll] Records fetch failed:', error?.message || error);
    res.status(503).json({ error: 'Saved payroll records unavailable.', code: 'PAYROLL_RECORDS_UNAVAILABLE' });
  }
});

export default router;
