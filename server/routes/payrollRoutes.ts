import crypto from 'crypto';
import { Router, Response } from 'express';
import { db } from '../db/connection';
import { LocalPersistence } from '../db/localPersistence';
import { AuthenticatedRequest, authenticateToken, requirePermission } from '../middleware/auth';

const router = Router();

const isProd = () => process.env.NODE_ENV === 'production';
const canUseStorage = (res: Response): boolean => {
  if (db.engine === 'PostgreSQL') return true;
  if (!isProd()) return true;
  res.status(503).json({ error: 'PostgreSQL payroll is required in production; local/demo payroll is disabled.', code: 'POSTGRES_REQUIRED' });
  return false;
};

const money = (n: number): number => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;
const validMonth = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
const monthDates = (month: string) => {
  const [year, monthNumber] = month.split('-').map(Number);
  const start = new Date(Date.UTC(year, monthNumber - 1, 1));
  const end = new Date(Date.UTC(year, monthNumber, 0));
  return { year, monthNumber, start: start.toISOString().slice(0, 10), end: end.toISOString().slice(0, 10), days: end.getUTCDate() };
};
const isWorkingDay = (isoDate: string): boolean => new Date(isoDate + 'T00:00:00Z').getUTCDay() !== 0;

const isPayrollAdmin = (user: NonNullable<AuthenticatedRequest['user']>): boolean => {
  const role = String(user.role || '').trim().toLowerCase();
  if (['super admin', 'platform owner', 'school admin', 'principal', 'hr/staff admin'].includes(role)) return true;
  const perms = Array.isArray(user.permissions) ? user.permissions : [];
  const p = perms.find((x: any) => String(x?.module || '').toLowerCase() === 'payroll');
  return Boolean(p?.manage_settings || p?.approve || p?.manage);
};

const isPayrollProcessor = (user: NonNullable<AuthenticatedRequest['user']>): boolean => {
  if (isPayrollAdmin(user)) return true;
  const role = String(user.role || '').trim().toLowerCase();
  if (['accountant', 'cashier'].includes(role)) return true;
  const perms = Array.isArray(user.permissions) ? user.permissions : [];
  const p = perms.find((x: any) => String(x?.module || '').toLowerCase() === 'payroll');
  return Boolean(p?.create || p?.edit);
};

async function writePayrollAuditLog(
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
       VALUES ($1, $2, $3, 'HR', $4, $5, $6, $7, NOW())`,
      [id, institutionId, action, user.id, user.fullName || user.username, user.role, details]
    ).catch(() => {});
  } else {
    const state = LocalPersistence.readState();
    state.audit_logs = state.audit_logs || [];
    state.audit_logs.unshift({
      id,
      institution_id: institutionId,
      action,
      category: 'HR',
      actor_id: user.id,
      actor_name: user.fullName || user.username,
      actor_role: user.role,
      details,
      timestamp: ts
    });
    LocalPersistence.writeState(state);
  }
}

async function resolveOwnStaffRecord(user: NonNullable<AuthenticatedRequest['user']>): Promise<any | null> {
  const instId = user.institutionId;
  if (db.engine === 'PostgreSQL') {
    const rows = await db.query(
      `SELECT id, name, emp_id, department, designation, email, phone, joining_date, salary_basic, status
       FROM staff
       WHERE institution_id = $1
         AND (id = $2 OR LOWER(COALESCE(email,'')) = LOWER($3))
       LIMIT 1`,
      [instId, user.linkedEntityId || '', user.email || '']
    ).catch(() => []);
    return rows[0] || null;
  }

  const state = LocalPersistence.readState();
  const fullUser = (state.users || []).find((u: any) => u.id === user.id) || {};
  const linkedId = user.linkedEntityId || fullUser.linked_entity_id || '';
  const email = String(user.email || fullUser.email || '').trim().toLowerCase();
  const phone = String(fullUser.phone || '').replace(/\D/g, '');
  const staffList = (state.staff || []).filter((s: any) => s.institution_id === instId);

  return staffList.find((s: any) => {
    if (linkedId && s.id === linkedId) return true;
    if (s.user_id && s.user_id === user.id) return true;
    if (email && String(s.email || '').trim().toLowerCase() === email) return true;
    const sPhone = String(s.phone || '').replace(/\D/g, '');
    if (phone && sPhone && phone.slice(-10) === sPhone.slice(-10)) return true;
    return false;
  }) || null;
}

function normalizeStructure(input: any, staff: any) {
  const basicSalary = money(Number(input.basicSalary ?? input.basic_salary ?? staff?.salary_basic ?? staff?.salaryBasic ?? 0));
  const hra = money(Number(input.hra ?? 0));
  const da = money(Number(input.da ?? 0));
  const travelAllowance = money(Number(input.travelAllowance ?? 0));
  const medicalAllowance = money(Number(input.medicalAllowance ?? 0));
  const specialAllowance = money(Number(input.specialAllowance ?? 0));
  const totalAllowances = money(hra + da + travelAllowance + medicalAllowance + specialAllowance);
  const pfDeduction = money(Number(input.pfDeduction ?? 0));
  const esiDeduction = money(Number(input.esiDeduction ?? 0));
  const tdsDeduction = money(Number(input.tdsDeduction ?? 0));
  const otherDeductions = money(Number(input.otherDeductions ?? 0));
  const totalDeductions = money(pfDeduction + esiDeduction + tdsDeduction + otherDeductions);
  const grossSalary = money(basicSalary + totalAllowances);
  const netSalary = money(Math.max(0, grossSalary - totalDeductions));
  return {
    staffId: String(input.staffId || staff?.id || ''),
    staffName: String(staff?.name || input.staffName || ''),
    employeeId: String(staff?.emp_id || staff?.empId || input.employeeId || ''),
    department: String(staff?.department || input.department || ''),
    designation: String(staff?.designation || input.designation || ''),
    payFrequency: String(input.payFrequency || 'MONTHLY').toUpperCase(),
    effectiveFrom: String(input.effectiveFrom || new Date().toISOString().slice(0, 10)).slice(0, 10),
    basicSalary,
    hra,
    da,
    travelAllowance,
    medicalAllowance,
    specialAllowance,
    totalAllowances,
    pfDeduction,
    esiDeduction,
    tdsDeduction,
    otherDeductions,
    totalDeductions,
    grossSalary,
    netSalary,
    bankAccountLast4: input.bankAccountLast4 ? String(input.bankAccountLast4).slice(-4) : null,
    ifscCode: input.ifscCode ? String(input.ifscCode).trim().toUpperCase() : null
  };
}

// ============================================================================
// 1. SALARY STRUCTURES (ADMIN / SUPER ADMIN MUTATE; ACCOUNTANT VIEW)
// ============================================================================
router.get('/structures', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if (!canUseStorage(res)) return;
  const user = req.user!;
  if (!isPayrollProcessor(user)) {
    res.status(403).json({ error: 'Only authorized Payroll Admin or Accountant can view all staff salary structures.', code: 'PAYROLL_FORBIDDEN' });
    return;
  }

  try {
    if (db.engine === 'PostgreSQL') {
      const staffRows = await db.query(
        `SELECT id, name, emp_id, department, designation, joining_date, salary_basic, status
         FROM staff WHERE institution_id = $1 ORDER BY name ASC`,
        [user.institutionId]
      );
      const structures = staffRows.map((s: any) => normalizeStructure({ staffId: s.id, basicSalary: Number(s.salary_basic || 0) }, s));
      res.json({ source: 'postgresql', structures, canManage: isPayrollAdmin(user) });
      return;
    }

    const state = LocalPersistence.readState();
    const staffList = (state.staff || []).filter((s: any) => s.institution_id === user.institutionId);
    const saved = (state.salary_structures || []).filter((st: any) => st.institution_id === user.institutionId);
    const savedByStaff = new Map(saved.map((st: any) => [String(st.staffId), st]));
    const structures = staffList.map((s: any) => {
      const found = savedByStaff.get(String(s.id));
      return normalizeStructure(found || { staffId: s.id, basicSalary: Number(s.salary_basic || s.salaryBasic || 0) }, s);
    });
    res.json({ source: 'local_payroll', structures, canManage: isPayrollAdmin(user) });
  } catch (e: any) {
    console.error('[Payroll] structures list failed:', e?.message || e);
    res.status(503).json({ error: 'Salary structures unavailable.', code: 'SALARY_STRUCTURES_UNAVAILABLE' });
  }
});

router.post('/structures', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if (!canUseStorage(res)) return;
  const user = req.user!;
  if (!isPayrollAdmin(user)) {
    res.status(403).json({ error: 'Only School Admin / Super Admin / HR Admin can create or edit salary structures.', code: 'SALARY_STRUCTURE_FORBIDDEN' });
    return;
  }

  const b = req.body || {};
  const staffId = String(b.staffId || '').trim();
  const basicSalary = Number(b.basicSalary ?? -1);
  if (!staffId || !Number.isFinite(basicSalary) || basicSalary < 0) {
    res.status(400).json({ error: 'Valid staffId and non-negative basicSalary are required.', code: 'INVALID_SALARY_STRUCTURE' });
    return;
  }

  try {
    if (db.engine === 'PostgreSQL') {
      const staffRows = await db.query('SELECT * FROM staff WHERE id = $1 AND institution_id = $2', [staffId, user.institutionId]);
      if (!staffRows.length) {
        res.status(404).json({ error: 'Staff member not found in this school.', code: 'STAFF_NOT_FOUND' });
        return;
      }
      const normalized = normalizeStructure(b, staffRows[0]);
      await db.query('UPDATE staff SET salary_basic = $1 WHERE id = $2 AND institution_id = $3', [normalized.basicSalary, staffId, user.institutionId]);
      await writePayrollAuditLog(user.institutionId, user, 'SALARY_STRUCTURE_SAVED', `Updated salary structure for ${normalized.staffName} (Basic ₹${normalized.basicSalary}, Net ₹${normalized.netSalary})`);
      res.status(201).json({ success: true, source: 'postgresql', structure: normalized });
      return;
    }

    const state = LocalPersistence.readState();
    const staff = (state.staff || []).find((s: any) => s.id === staffId && s.institution_id === user.institutionId);
    if (!staff) {
      res.status(404).json({ error: 'Staff member not found in this school.', code: 'STAFF_NOT_FOUND' });
      return;
    }
    const normalized = {
      ...normalizeStructure(b, staff),
      id: `salstruct-${staffId}`,
      institution_id: user.institutionId,
      updatedBy: user.id,
      updatedAt: new Date().toISOString()
    };
    staff.salary_basic = normalized.basicSalary;
    staff.salaryBasic = normalized.basicSalary;
    state.salary_structures = state.salary_structures || [];
    const idx = state.salary_structures.findIndex((st: any) => st.institution_id === user.institutionId && st.staffId === staffId);
    if (idx >= 0) state.salary_structures[idx] = normalized;
    else state.salary_structures.push(normalized);
    LocalPersistence.writeState(state);

    await writePayrollAuditLog(user.institutionId, user, 'SALARY_STRUCTURE_SAVED', `Saved salary structure for ${normalized.staffName} (Basic ₹${normalized.basicSalary}, Gross ₹${normalized.grossSalary}, Net ₹${normalized.netSalary})`);
    res.status(201).json({ success: true, source: 'local_payroll', structure: normalized });
  } catch (e: any) {
    console.error('[Payroll] structure save failed:', e?.message || e);
    res.status(503).json({ error: 'Salary structure could not be saved.', code: 'SALARY_STRUCTURE_SAVE_FAILED' });
  }
});

// ============================================================================
// 2. PAYROLL PREVIEW & GENERATION
// ============================================================================
async function buildPayrollPreview(institutionId: string, month: string) {
  const dates = monthDates(month);
  if (db.engine === 'PostgreSQL') {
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
        if (['PRESENT', 'ON_TIME', 'LATE', 'WORK_FROM_HOME'].includes(status)) { presentDays++; continue; }
        if (['HALF_DAY', 'HALFDAY'].includes(status)) { halfDays++; continue; }
        if (['ABSENT', 'A'].includes(status)) { absentDays++; continue; }
        if (['LEAVE', 'ON_LEAVE'].includes(status) && approvedLeave) { approvedLeaveDays++; continue; }
        if (['HOLIDAY', 'WEEK_OFF', 'WEEKEND'].includes(status)) continue;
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

  const state = LocalPersistence.readState();
  const staffRows = (state.staff || []).filter((s: any) => s.institution_id === institutionId && String(s.status || 'Active') !== 'Inactive');
  const structures = (state.salary_structures || []).filter((st: any) => st.institution_id === institutionId);
  const existing = new Set((state.payroll_records || []).filter((p: any) => p.institution_id === institutionId && p.payroll_month === month).map((p: any) => String(p.staff_id)));
  const staff = staffRows.map((member: any) => {
    const struct = normalizeStructure(structures.find((st: any) => st.staffId === member.id) || { staffId: member.id, basicSalary: Number(member.salary_basic || member.salaryBasic || 0) }, member);
    return {
      staffId: String(member.id),
      staffName: member.name,
      employeeId: member.emp_id || member.empId || '',
      department: member.department || '',
      designation: member.designation || '',
      joiningDate: String(member.joining_date || dates.start).slice(0, 10),
      basicSalary: struct.basicSalary,
      allowances: struct.totalAllowances,
      otherDeductions: struct.totalDeductions,
      attendanceDeduction: 0,
      calendarDays: dates.days,
      expectedWorkdays: dates.days,
      presentDays: dates.days,
      halfDays: 0,
      absentDays: 0,
      approvedLeaveDays: 0,
      missingDays: 0,
      unknownStatuses: [],
      grossSalary: struct.grossSalary,
      netSalary: struct.netSalary,
      salaryBreakdown: struct,
      alreadyGenerated: existing.has(String(member.id)),
      canGenerate: struct.basicSalary > 0 && !existing.has(String(member.id))
    };
  });

  return {
    source: 'local_payroll_engine',
    month, periodStart: dates.start, periodEnd: dates.end,
    totals: {
      staffCount: staff.length,
      readyCount: staff.filter((s: any) => s.canGenerate).length,
      missingAttendanceCount: 0,
      grossSalary: money(staff.reduce((n: number, s: any) => n + s.grossSalary, 0)),
      attendanceDeductions: 0,
      netSalary: money(staff.reduce((n: number, s: any) => n + s.netSalary, 0))
    },
    staff
  };
}

router.get('/preview', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if (!canUseStorage(res)) return;
  if (!isPayrollProcessor(req.user!)) {
    res.status(403).json({ error: 'Not authorized to preview institution payroll.', code: 'PAYROLL_FORBIDDEN' });
    return;
  }
  const month = req.query.month;
  if (!validMonth(month)) { res.status(400).json({ error: 'month must be YYYY-MM.', code: 'INVALID_PAYROLL_MONTH' }); return; }
  try {
    const preview = await buildPayrollPreview(req.user!.institutionId, month);
    res.json(preview);
  } catch (error: any) {
    console.error('[Payroll] Preview failed:', error?.message || error);
    res.status(503).json({ error: 'Payroll preview unavailable.', code: 'PAYROLL_PREVIEW_UNAVAILABLE' });
  }
});

router.post('/generate', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if (!canUseStorage(res)) return;
  const user = req.user!;
  if (!isPayrollProcessor(user)) {
    res.status(403).json({ error: 'Not authorized to generate payroll.', code: 'PAYROLL_FORBIDDEN' });
    return;
  }
  const month = req.body?.month;
  if (!validMonth(month)) { res.status(400).json({ error: 'month must be YYYY-MM.', code: 'INVALID_PAYROLL_MONTH' }); return; }
  const dates = monthDates(month);
  const today = new Date().toISOString().slice(0, 10);
  const allowOpenPeriod = Boolean(req.body?.allowCurrentMonth && isPayrollAdmin(user));
  if (dates.end >= today && !allowOpenPeriod && db.engine === 'PostgreSQL') {
    res.status(409).json({ error: 'Payroll can only be generated after the month is complete and attendance is closed.', code: 'PAYROLL_PERIOD_NOT_CLOSED' });
    return;
  }

  try {
    if (db.engine === 'PostgreSQL') {
      const result = await db.withTransaction(async (client: any) => {
        const preview = await buildPayrollPreview(user.institutionId, month);
        const blocked = preview.staff.filter((s: any) => !s.canGenerate);
        if (blocked.length) {
          const error: any = new Error('Payroll generation blocked: configure salary and complete attendance for every working day.');
          error.code = 'PAYROLL_NOT_READY';
          error.blocked = blocked.map((s: any) => ({ staffId: s.staffId, staffName: s.staffName, missingDays: s.missingDays, alreadyGenerated: s.alreadyGenerated, basicSalary: s.basicSalary }));
          throw error;
        }
        const saved = [];
        for (const s of preview.staff) {
          const slip = 'PAY-' + month.replace('-', '') + '-' + crypto.randomUUID().slice(0, 8).toUpperCase();
          const breakdown = {
            source: 'staff_attendance',
            periodStart: dates.start, periodEnd: dates.end,
            presentDays: s.presentDays, halfDays: s.halfDays, absentDays: s.absentDays,
            approvedLeaveDays: s.approvedLeaveDays, attendanceDeduction: s.attendanceDeduction
          };
          const rows = await client.query(
            `INSERT INTO payroll_records(
              id,institution_id,payroll_slip_no,staff_id,staff_name,emp_id,department,designation,
              payroll_month,paid_days,leave_deduction_days,basic_salary,allowances,deductions,
              gross_salary,net_salary,salary_breakdown,payment_status,payment_mode,payment_date,created_by
            ) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,'CALCULATED',NULL,CURRENT_DATE,$18)
            RETURNING id,payroll_slip_no AS "slipNo",staff_id AS "staffId",staff_name AS "staffName",payroll_month AS month,basic_salary AS "basicSalary",allowances,deductions,gross_salary AS "grossSalary",net_salary AS "netSalary",payment_status AS status,salary_breakdown AS "salaryBreakdown"`,
            ['payroll-' + crypto.randomUUID(), user.institutionId, slip, s.staffId, s.staffName, s.employeeId, s.department, s.designation, month,
              Math.max(0, dates.days - s.absentDays - s.halfDays), s.absentDays, s.basicSalary, s.allowances, s.attendanceDeduction + s.otherDeductions, s.grossSalary, s.netSalary,
              JSON.stringify(breakdown), user.id]
          );
          saved.push(rows.rows[0]);
        }
        return saved;
      });
      await writePayrollAuditLog(user.institutionId, user, 'PAYROLL_GENERATED', `Generated payroll for ${month} (${result.length} staff records)`);
      res.status(201).json({ success: true, source: 'postgresql', status: 'CALCULATED', paid: false, count: result.length, payroll: result });
      return;
    }

    const preview = await buildPayrollPreview(user.institutionId, month);
    const readyStaff = preview.staff.filter((s: any) => s.canGenerate);
    if (!readyStaff.length) {
      res.status(409).json({
        error: 'No eligible staff with configured salary available for this payroll month (or payroll already generated).',
        code: 'PAYROLL_NOT_READY'
      });
      return;
    }

    const state = LocalPersistence.readState();
    state.payroll_records = state.payroll_records || [];
    const saved = [];
    for (const s of readyStaff) {
      const slipNo = 'PAY-' + month.replace('-', '') + '-' + crypto.randomUUID().slice(0, 8).toUpperCase();
      const record = {
        id: 'payroll-' + crypto.randomUUID(),
        institution_id: user.institutionId,
        payroll_slip_no: slipNo,
        slipNo,
        staff_id: s.staffId,
        staffId: s.staffId,
        staff_name: s.staffName,
        staffName: s.staffName,
        emp_id: s.employeeId,
        employeeId: s.employeeId,
        department: s.department,
        designation: s.designation,
        payroll_month: month,
        month,
        paid_days: dates.days,
        paidDays: dates.days,
        leave_deduction_days: 0,
        basic_salary: s.basicSalary,
        basicSalary: s.basicSalary,
        allowances: s.allowances,
        deductions: money(s.otherDeductions + s.attendanceDeduction),
        gross_salary: s.grossSalary,
        grossSalary: s.grossSalary,
        net_salary: s.netSalary,
        netSalary: s.netSalary,
        salary_breakdown: s.salaryBreakdown || {},
        salaryBreakdown: s.salaryBreakdown || {},
        payment_status: 'CALCULATED',
        status: 'CALCULATED',
        payment_mode: null,
        paymentMode: null,
        payment_date: null,
        paymentDate: null,
        transaction_ref: null,
        transactionRef: null,
        adjustments: [],
        created_by: user.id,
        created_at: new Date().toISOString()
      };
      state.payroll_records.push(record);
      saved.push(record);
    }
    LocalPersistence.writeState(state);
    await writePayrollAuditLog(user.institutionId, user, 'PAYROLL_GENERATED', `Generated payroll for ${month} (${saved.length} staff records)`);
    res.status(201).json({ success: true, source: 'local_payroll', status: 'CALCULATED', paid: false, count: saved.length, payroll: saved });
  } catch (error: any) {
    if (error?.code === 'PAYROLL_NOT_READY') { res.status(409).json({ error: error.message, code: error.code, blocked: error.blocked }); return; }
    if (error?.code === '23505') { res.status(409).json({ error: 'Payroll already exists for one or more staff members in this month.', code: 'PAYROLL_ALREADY_EXISTS' }); return; }
    console.error('[Payroll] Generation failed:', error?.message || error);
    res.status(503).json({ error: 'Payroll generation failed.', code: 'PAYROLL_GENERATION_FAILED' });
  }
});

// ============================================================================
// 3. EDIT PENDING PAYROLL (IMMUTABLE ONCE PAID), APPROVE, PAY & AUDITED ADJUST
// ============================================================================
router.put('/records/:id', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if (!canUseStorage(res)) return;
  const user = req.user!;
  if (!isPayrollAdmin(user)) {
    res.status(403).json({ error: 'Only School Admin / Super Admin / HR Admin can edit pending payroll records.', code: 'PAYROLL_EDIT_FORBIDDEN' });
    return;
  }
  const id = String(req.params.id || '').trim();
  const b = req.body || {};

  try {
    if (db.engine === 'PostgreSQL') {
      const existing = await db.query('SELECT * FROM payroll_records WHERE id = $1 AND institution_id = $2', [id, user.institutionId]);
      if (!existing.length) { res.status(404).json({ error: 'Payroll record not found.' }); return; }
      const rec = existing[0];
      if (String(rec.payment_status || '').toUpperCase() === 'PAID') {
        res.status(409).json({ error: 'Paid payroll records are immutable. Use the audited adjustment workflow instead.', code: 'IMMUTABLE_PAID_PAYROLL' });
        return;
      }
      const basic = b.basicSalary !== undefined ? money(Number(b.basicSalary)) : Number(rec.basic_salary);
      const allowances = b.allowances !== undefined ? money(Number(b.allowances)) : Number(rec.allowances || 0);
      const deductions = b.deductions !== undefined ? money(Number(b.deductions)) : Number(rec.deductions || 0);
      const gross = money(basic + allowances);
      const net = money(Math.max(0, gross - deductions));
      const updated = await db.query(
        `UPDATE payroll_records SET basic_salary=$1, allowances=$2, deductions=$3, gross_salary=$4, net_salary=$5
         WHERE id=$6 AND institution_id=$7 RETURNING *`,
        [basic, allowances, deductions, gross, net, id, user.institutionId]
      );
      await writePayrollAuditLog(user.institutionId, user, 'PAYROLL_RECORD_UPDATED', `Edited pending payroll ${rec.payroll_slip_no}: Net ₹${net}`);
      res.json({ success: true, source: 'postgresql', record: updated[0] });
      return;
    }

    const state = LocalPersistence.readState();
    state.payroll_records = state.payroll_records || [];
    const idx = state.payroll_records.findIndex((r: any) => r.id === id && r.institution_id === user.institutionId);
    if (idx === -1) { res.status(404).json({ error: 'Payroll record not found.' }); return; }
    const rec = state.payroll_records[idx];
    if (String(rec.payment_status || rec.status || '').toUpperCase() === 'PAID') {
      res.status(409).json({ error: 'Paid payroll records are immutable. Use the audited adjustment workflow instead.', code: 'IMMUTABLE_PAID_PAYROLL' });
      return;
    }
    const basic = b.basicSalary !== undefined ? money(Number(b.basicSalary)) : Number(rec.basic_salary ?? rec.basicSalary ?? 0);
    const allowances = b.allowances !== undefined ? money(Number(b.allowances)) : Number(rec.allowances || 0);
    const deductions = b.deductions !== undefined ? money(Number(b.deductions)) : Number(rec.deductions || 0);
    const gross = money(basic + allowances);
    const net = money(Math.max(0, gross - deductions));
    const updated = {
      ...rec,
      basic_salary: basic, basicSalary: basic,
      allowances, deductions,
      gross_salary: gross, grossSalary: gross,
      net_salary: net, netSalary: net,
      updated_at: new Date().toISOString()
    };
    state.payroll_records[idx] = updated;
    LocalPersistence.writeState(state);
    await writePayrollAuditLog(user.institutionId, user, 'PAYROLL_RECORD_UPDATED', `Edited pending payroll ${rec.payroll_slip_no}: Net ₹${net}`);
    res.json({ success: true, source: 'local_payroll', record: updated });
  } catch (e: any) {
    console.error('[Payroll] edit failed:', e?.message || e);
    res.status(503).json({ error: 'Payroll record update failed.', code: 'PAYROLL_UPDATE_FAILED' });
  }
});

router.post('/records/:id/approve', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if (!canUseStorage(res)) return;
  const user = req.user!;
  if (!isPayrollAdmin(user)) {
    res.status(403).json({ error: 'Only School Admin / Super Admin can approve payroll.', code: 'PAYROLL_APPROVE_FORBIDDEN' });
    return;
  }
  const id = String(req.params.id || '').trim();

  try {
    if (db.engine === 'PostgreSQL') {
      const existing = await db.query('SELECT * FROM payroll_records WHERE id = $1 AND institution_id = $2', [id, user.institutionId]);
      if (!existing.length) { res.status(404).json({ error: 'Payroll record not found.' }); return; }
      if (String(existing[0].payment_status || '').toUpperCase() === 'PAID') {
        res.status(409).json({ error: 'Payroll record is already PAID.', code: 'ALREADY_PAID' });
        return;
      }
      const updated = await db.query("UPDATE payroll_records SET payment_status='APPROVED' WHERE id=$1 AND institution_id=$2 RETURNING *", [id, user.institutionId]);
      await writePayrollAuditLog(user.institutionId, user, 'PAYROLL_APPROVED', `Approved payroll ${existing[0].payroll_slip_no} for ${existing[0].staff_name}`);
      res.json({ success: true, source: 'postgresql', record: updated[0] });
      return;
    }

    const state = LocalPersistence.readState();
    const idx = (state.payroll_records || []).findIndex((r: any) => r.id === id && r.institution_id === user.institutionId);
    if (idx === -1) { res.status(404).json({ error: 'Payroll record not found.' }); return; }
    const rec = state.payroll_records[idx];
    if (String(rec.payment_status || rec.status || '').toUpperCase() === 'PAID') {
      res.status(409).json({ error: 'Payroll record is already PAID.', code: 'ALREADY_PAID' });
      return;
    }
    state.payroll_records[idx] = {
      ...rec,
      payment_status: 'APPROVED',
      status: 'APPROVED',
      approved_by: user.id,
      approved_by_name: user.fullName || user.username,
      approved_at: new Date().toISOString()
    };
    LocalPersistence.writeState(state);
    await writePayrollAuditLog(user.institutionId, user, 'PAYROLL_APPROVED', `Approved payroll ${rec.payroll_slip_no} for ${rec.staff_name}`);
    res.json({ success: true, source: 'local_payroll', record: state.payroll_records[idx] });
  } catch (e: any) {
    console.error('[Payroll] approve failed:', e?.message || e);
    res.status(503).json({ error: 'Payroll approval failed.', code: 'PAYROLL_APPROVE_FAILED' });
  }
});

router.post('/records/:id/pay', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if (!canUseStorage(res)) return;
  const user = req.user!;
  if (!isPayrollProcessor(user)) {
    res.status(403).json({ error: 'Not authorized to record salary payout.', code: 'PAYROLL_PAY_FORBIDDEN' });
    return;
  }
  const id = String(req.params.id || '').trim();
  const paymentMode = String(req.body?.paymentMode || 'Bank Transfer').trim();
  const transactionRef = String(req.body?.transactionRef || `SAL-${Date.now().toString(36).toUpperCase()}`).trim();
  const paymentDate = String(req.body?.paymentDate || new Date().toISOString().slice(0, 10)).slice(0, 10);

  try {
    if (db.engine === 'PostgreSQL') {
      const existing = await db.query('SELECT * FROM payroll_records WHERE id = $1 AND institution_id = $2', [id, user.institutionId]);
      if (!existing.length) { res.status(404).json({ error: 'Payroll record not found.' }); return; }
      const rec = existing[0];
      if (String(rec.payment_status || '').toUpperCase() === 'PAID') {
        res.status(200).json({ success: true, source: 'postgresql', record: rec, alreadyPaid: true });
        return;
      }
      const updated = await db.query(
        `UPDATE payroll_records SET payment_status='PAID', payment_mode=$1, transaction_ref=$2, payment_date=$3::date
         WHERE id=$4 AND institution_id=$5 RETURNING *`,
        [paymentMode, transactionRef, paymentDate, id, user.institutionId]
      );
      await writePayrollAuditLog(user.institutionId, user, 'PAYROLL_PAID', `Marked payroll ${rec.payroll_slip_no} (${rec.staff_name}, ₹${rec.net_salary}) as PAID via ${paymentMode} [${transactionRef}]`);
      res.json({ success: true, source: 'postgresql', record: updated[0] });
      return;
    }

    const state = LocalPersistence.readState();
    const idx = (state.payroll_records || []).findIndex((r: any) => r.id === id && r.institution_id === user.institutionId);
    if (idx === -1) { res.status(404).json({ error: 'Payroll record not found.' }); return; }
    const rec = state.payroll_records[idx];
    if (String(rec.payment_status || rec.status || '').toUpperCase() === 'PAID') {
      res.status(200).json({ success: true, source: 'local_payroll', record: rec, alreadyPaid: true });
      return;
    }
    state.payroll_records[idx] = {
      ...rec,
      payment_status: 'PAID',
      status: 'PAID',
      payment_mode: paymentMode,
      paymentMode,
      transaction_ref: transactionRef,
      transactionRef,
      payment_date: paymentDate,
      paymentDate,
      paid_by: user.id,
      paid_by_name: user.fullName || user.username,
      paid_at: new Date().toISOString()
    };
    LocalPersistence.writeState(state);
    await writePayrollAuditLog(user.institutionId, user, 'PAYROLL_PAID', `Marked payroll ${rec.payroll_slip_no} (${rec.staff_name}, ₹${rec.net_salary}) as PAID via ${paymentMode} [${transactionRef}]`);
    res.json({ success: true, source: 'local_payroll', record: state.payroll_records[idx] });
  } catch (e: any) {
    console.error('[Payroll] pay failed:', e?.message || e);
    res.status(503).json({ error: 'Payroll disbursement failed.', code: 'PAYROLL_PAY_FAILED' });
  }
});

router.post('/records/:id/adjust', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if (!canUseStorage(res)) return;
  const user = req.user!;
  if (!isPayrollAdmin(user)) {
    res.status(403).json({ error: 'Only School Admin / Super Admin can post audited salary adjustments.', code: 'PAYROLL_ADJUST_FORBIDDEN' });
    return;
  }
  const id = String(req.params.id || '').trim();
  const adjustmentType = String(req.body?.adjustmentType || 'ARREAR_CREDIT').trim().toUpperCase();
  const amount = money(Number(req.body?.amount || 0));
  const reason = String(req.body?.reason || '').trim();

  if (!['ARREAR_CREDIT', 'RECOVERY_DEBIT', 'REVERSAL'].includes(adjustmentType) || !Number.isFinite(amount) || amount <= 0 || reason.length < 5) {
    res.status(400).json({ error: 'Valid adjustmentType (ARREAR_CREDIT, RECOVERY_DEBIT, REVERSAL), positive amount, and audit reason (min 5 chars) are required.', code: 'INVALID_PAYROLL_ADJUSTMENT' });
    return;
  }

  try {
    const adjustment = {
      id: `payadj-${crypto.randomUUID()}`,
      payrollRecordId: id,
      adjustmentType,
      amount,
      reason,
      createdBy: user.id,
      createdByName: user.fullName || user.username,
      createdAt: new Date().toISOString()
    };

    if (db.engine === 'PostgreSQL') {
      const existing = await db.query('SELECT * FROM payroll_records WHERE id = $1 AND institution_id = $2', [id, user.institutionId]);
      if (!existing.length) { res.status(404).json({ error: 'Payroll record not found.' }); return; }
      const breakdown = typeof existing[0].salary_breakdown === 'string'
        ? JSON.parse(existing[0].salary_breakdown || '{}')
        : (existing[0].salary_breakdown || {});
      breakdown.adjustments = [...(breakdown.adjustments || []), adjustment];
      await db.query('UPDATE payroll_records SET salary_breakdown = $1 WHERE id = $2 AND institution_id = $3', [JSON.stringify(breakdown), id, user.institutionId]);
      await writePayrollAuditLog(user.institutionId, user, `PAYROLL_${adjustmentType}`, `Audited ${adjustmentType} of ₹${amount} on slip ${existing[0].payroll_slip_no}: ${reason}`);
      res.status(201).json({ success: true, source: 'postgresql', adjustment });
      return;
    }

    const state = LocalPersistence.readState();
    const idx = (state.payroll_records || []).findIndex((r: any) => r.id === id && r.institution_id === user.institutionId);
    if (idx === -1) { res.status(404).json({ error: 'Payroll record not found.' }); return; }
    const rec = state.payroll_records[idx];
    // Original settled amounts remain immutable; adjustment is appended to audit trail
    state.payroll_records[idx] = {
      ...rec,
      adjustments: [...(rec.adjustments || []), adjustment]
    };
    LocalPersistence.writeState(state);
    await writePayrollAuditLog(user.institutionId, user, `PAYROLL_${adjustmentType}`, `Audited ${adjustmentType} of ₹${amount} on slip ${rec.payroll_slip_no}: ${reason}`);
    res.status(201).json({ success: true, source: 'local_payroll', adjustment, record: state.payroll_records[idx] });
  } catch (e: any) {
    console.error('[Payroll] adjustment failed:', e?.message || e);
    res.status(503).json({ error: 'Salary adjustment could not be recorded.', code: 'PAYROLL_ADJUST_FAILED' });
  }
});

// ============================================================================
// 4. STAFF / TEACHER SELF-SERVICE SALARY HISTORY & PAYSLIP (STRICT 403 ISOLATION)
// ============================================================================
router.get('/my-salaries', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if (!canUseStorage(res)) return;
  const user = req.user!;
  const month = typeof req.query.month === 'string' && validMonth(req.query.month) ? req.query.month : null;
  const fromMonth = typeof req.query.fromMonth === 'string' && validMonth(req.query.fromMonth) ? req.query.fromMonth : null;
  const toMonth = typeof req.query.toMonth === 'string' && validMonth(req.query.toMonth) ? req.query.toMonth : null;
  const requestedStaffId = typeof req.query.staffId === 'string' ? req.query.staffId.trim() : null;

  try {
    const ownStaff = await resolveOwnStaffRecord(user);
    if (requestedStaffId && (!ownStaff || requestedStaffId !== String(ownStaff.id))) {
      res.status(403).json({
        error: 'Access denied. Staff members may only view their own salary history and payslips.',
        code: 'SELF_SALARY_FORBIDDEN'
      });
      return;
    }

    if (!ownStaff) {
      res.json({
        source: db.engine === 'PostgreSQL' ? 'postgresql' : 'local_payroll',
        staff: null,
        salaryStructure: null,
        records: [],
        summary: { totalPaid: 0, totalGross: 0, totalDeductions: 0, latestNetSalary: 0, monthsCount: 0 }
      });
      return;
    }

    let records: any[] = [];
    let structure: any = null;

    if (db.engine === 'PostgreSQL') {
      const params: any[] = [user.institutionId, String(ownStaff.id)];
      let where = 'institution_id=$1 AND staff_id=$2';
      if (month) { params.push(month); where += ` AND payroll_month=$${params.length}`; }
      if (fromMonth) { params.push(fromMonth); where += ` AND payroll_month>=$${params.length}`; }
      if (toMonth) { params.push(toMonth); where += ` AND payroll_month<=$${params.length}`; }
      records = await db.query(
        `SELECT id,payroll_slip_no AS "slipNo",staff_id AS "staffId",staff_name AS "staffName",emp_id AS "employeeId",department,designation,
                payroll_month AS month,paid_days AS "paidDays",leave_deduction_days AS "leaveDeductionDays",
                basic_salary AS "basicSalary",allowances,deductions,gross_salary AS "grossSalary",net_salary AS "netSalary",
                salary_breakdown AS "salaryBreakdown",payment_status AS status,payment_mode AS "paymentMode",
                payment_date AS "paymentDate",transaction_ref AS "transactionRef",created_at AS "createdAt"
         FROM payroll_records WHERE ${where} ORDER BY payroll_month DESC`,
        params
      );
      structure = normalizeStructure({ staffId: ownStaff.id, basicSalary: Number(ownStaff.salary_basic || 0) }, ownStaff);
    } else {
      const state = LocalPersistence.readState();
      records = (state.payroll_records || []).filter((r: any) => {
        if (r.institution_id !== user.institutionId) return false;
        if (String(r.staff_id || r.staffId) !== String(ownStaff.id)) return false;
        const m = String(r.payroll_month || r.month || '');
        if (month && m !== month) return false;
        if (fromMonth && m < fromMonth) return false;
        if (toMonth && m > toMonth) return false;
        return true;
      }).sort((a: any, b: any) => String(b.payroll_month || b.month).localeCompare(String(a.payroll_month || a.month)));

      const savedStruct = (state.salary_structures || []).find(
        (st: any) => st.institution_id === user.institutionId && String(st.staffId) === String(ownStaff.id)
      );
      structure = normalizeStructure(savedStruct || { staffId: ownStaff.id, basicSalary: Number(ownStaff.salary_basic || ownStaff.salaryBasic || 0) }, ownStaff);
    }

    const totalPaid = money(records.filter((r: any) => String(r.status || r.payment_status || '').toUpperCase() === 'PAID').reduce((a: number, r: any) => a + Number(r.netSalary ?? r.net_salary ?? 0), 0));
    const totalGross = money(records.reduce((a: number, r: any) => a + Number(r.grossSalary ?? r.gross_salary ?? 0), 0));
    const totalDeductions = money(records.reduce((a: number, r: any) => a + Number(r.deductions ?? 0), 0));

    res.json({
      source: db.engine === 'PostgreSQL' ? 'postgresql' : 'local_payroll',
      staff: {
        id: ownStaff.id,
        name: ownStaff.name,
        employeeId: ownStaff.emp_id || ownStaff.empId || '',
        department: ownStaff.department || '',
        designation: ownStaff.designation || ''
      },
      salaryStructure: structure,
      records,
      summary: {
        totalPaid,
        totalGross,
        totalDeductions,
        latestNetSalary: records.length > 0 ? Number(records[0].netSalary ?? records[0].net_salary ?? 0) : structure.netSalary,
        monthsCount: records.length
      }
    });
  } catch (e: any) {
    console.error('[Payroll] my-salaries failed:', e?.message || e);
    res.status(503).json({ error: 'Personal salary history unavailable.', code: 'MY_SALARIES_UNAVAILABLE' });
  }
});

router.get('/records/:id/slip', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if (!canUseStorage(res)) return;
  const user = req.user!;
  const id = String(req.params.id || '').trim();

  try {
    let record: any = null;
    if (db.engine === 'PostgreSQL') {
      const rows = await db.query(
        `SELECT id,payroll_slip_no AS "slipNo",staff_id AS "staffId",staff_name AS "staffName",emp_id AS "employeeId",department,designation,
                payroll_month AS month,paid_days AS "paidDays",leave_deduction_days AS "leaveDeductionDays",
                basic_salary AS "basicSalary",allowances,deductions,gross_salary AS "grossSalary",net_salary AS "netSalary",
                salary_breakdown AS "salaryBreakdown",payment_status AS status,payment_mode AS "paymentMode",
                payment_date AS "paymentDate",transaction_ref AS "transactionRef",created_at AS "createdAt"
         FROM payroll_records WHERE id=$1 AND institution_id=$2`,
        [id, user.institutionId]
      );
      record = rows[0] || null;
    } else {
      const state = LocalPersistence.readState();
      record = (state.payroll_records || []).find((r: any) => r.id === id && r.institution_id === user.institutionId) || null;
    }

    if (!record) {
      res.status(404).json({ error: 'Salary slip not found.', code: 'SLIP_NOT_FOUND' });
      return;
    }

    if (!isPayrollProcessor(user)) {
      const ownStaff = await resolveOwnStaffRecord(user);
      if (!ownStaff || String(record.staffId || record.staff_id) !== String(ownStaff.id)) {
        res.status(403).json({ error: 'Access denied. You may only download your own salary slip.', code: 'SLIP_FORBIDDEN' });
        return;
      }
    }

    res.json({
      source: db.engine === 'PostgreSQL' ? 'postgresql' : 'local_payroll',
      slip: record
    });
  } catch (e: any) {
    console.error('[Payroll] slip fetch failed:', e?.message || e);
    res.status(503).json({ error: 'Salary slip unavailable.', code: 'SLIP_UNAVAILABLE' });
  }
});

// ============================================================================
// 5. ALL PAYROLL RECORDS (AUTO-SCOPED FOR NON-ADMIN STAFF)
// ============================================================================
router.get('/records', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if (!canUseStorage(res)) return;
  const user = req.user!;
  const month = req.query.month;
  if (month !== undefined && !validMonth(month)) { res.status(400).json({ error: 'month must be YYYY-MM.', code: 'INVALID_PAYROLL_MONTH' }); return; }
  const requestedStaffId = typeof req.query.staffId === 'string' ? req.query.staffId.trim() : null;

  try {
    let enforceStaffId: string | null = requestedStaffId;
    if (!isPayrollProcessor(user)) {
      const ownStaff = await resolveOwnStaffRecord(user);
      if (requestedStaffId && (!ownStaff || requestedStaffId !== String(ownStaff.id))) {
        res.status(403).json({ error: 'Access denied to other staff payroll records.', code: 'PAYROLL_FORBIDDEN' });
        return;
      }
      if (!ownStaff) {
        res.json({ source: db.engine === 'PostgreSQL' ? 'postgresql' : 'local_payroll', payroll: [] });
        return;
      }
      enforceStaffId = String(ownStaff.id);
    }

    if (db.engine === 'PostgreSQL') {
      const params: any[] = [user.institutionId];
      let where = 'institution_id=$1';
      if (month) { params.push(month); where += ` AND payroll_month=$${params.length}`; }
      if (enforceStaffId) { params.push(enforceStaffId); where += ` AND staff_id=$${params.length}`; }
      const payroll = await db.query(
        `SELECT id,payroll_slip_no AS "slipNo",staff_id AS "staffId",staff_name AS "staffName",emp_id AS "employeeId",department,designation,
                payroll_month AS month,paid_days AS "paidDays",leave_deduction_days AS "leaveDeductionDays",
                basic_salary AS "basicSalary",allowances,deductions,gross_salary AS "grossSalary",net_salary AS "netSalary",
                salary_breakdown AS "salaryBreakdown",payment_status AS status,payment_mode AS "paymentMode",
                payment_date AS "paymentDate",transaction_ref AS "transactionRef",created_at AS "createdAt"
         FROM payroll_records WHERE ${where} ORDER BY payroll_month DESC,staff_name ASC`,
        params
      );
      res.json({ source: 'postgresql', payroll });
      return;
    }

    const state = LocalPersistence.readState();
    let payroll = (state.payroll_records || []).filter((r: any) => r.institution_id === user.institutionId);
    if (month) payroll = payroll.filter((r: any) => (r.payroll_month || r.month) === month);
    if (enforceStaffId) payroll = payroll.filter((r: any) => String(r.staff_id || r.staffId) === enforceStaffId);
    payroll.sort((a: any, b: any) => String(b.payroll_month || b.month).localeCompare(String(a.payroll_month || a.month)));
    res.json({ source: 'local_payroll', payroll });
  } catch (error: any) {
    console.error('[Payroll] Records fetch failed:', error?.message || error);
    res.status(503).json({ error: 'Saved payroll records unavailable.', code: 'PAYROLL_RECORDS_UNAVAILABLE' });
  }
});

export default router;
