import {
  SchoolStoreData,
  TeacherStaff,
  RawBiometricPunch,
  ProcessedDailyAttendance,
  HalfDayApprovalRequest,
  AttendanceCorrectionRequest,
  StaffSalaryStructure,
  PayrollPunctualityPolicy,
  GeneratedMonthlyPayroll,
  ItemizedSalaryDeduction,
  DailyAttendanceStatus
} from '../types';

/**
 * Calculates exact calendar days in any month (Leap-year aware).
 * January: 31, February: 28 or 29, April: 30, etc.
 * Month is 0-indexed (0 = January, 9 = October).
 */
export function getDaysInMonth(year: number, monthIndex: number): number {
  return new Date(year, monthIndex + 1, 0).getDate();
}

/**
 * Calculates working days in a month (excluding Sundays).
 */
export function getWorkingDaysInMonth(year: number, monthIndex: number): number {
  const totalDays = getDaysInMonth(year, monthIndex);
  let workingDays = 0;
  for (let day = 1; day <= totalDays; day++) {
    const d = new Date(year, monthIndex, day);
    if (d.getDay() !== 0) { // 0 = Sunday
      workingDays++;
    }
  }
  return workingDays;
}

/**
 * Converts Indian Rupee amounts into clean English words.
 * e.g., 14032.26 -> "Rupees Fourteen Thousand Thirty-Two and Twenty-Six Paise Only"
 */
export function numberToIndianRupeesWords(num: number): string {
  if (num === 0) return 'Rupees Zero Only';

  const a = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten',
    'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'
  ];
  const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  const inWords = (n: number): string => {
    let str = '';
    if (n >= 10000000) {
      str += inWords(Math.floor(n / 10000000)) + ' Crore ';
      n %= 10000000;
    }
    if (n >= 100000) {
      str += inWords(Math.floor(n / 100000)) + ' Lakh ';
      n %= 100000;
    }
    if (n >= 1000) {
      str += inWords(Math.floor(n / 1000)) + ' Thousand ';
      n %= 1000;
    }
    if (n >= 100) {
      str += inWords(Math.floor(n / 100)) + ' Hundred ';
      n %= 100;
    }
    if (n > 0) {
      if (str !== '') str += 'and ';
      if (n < 20) {
        str += a[n];
      } else {
        str += b[Math.floor(n / 10)];
        if (n % 10 > 0) str += '-' + a[n % 10];
      }
    }
    return str.trim();
  };

  const rupees = Math.floor(num);
  const paise = Math.round((num - rupees) * 100);

  let result = 'Rupees ' + inWords(rupees);
  if (paise > 0) {
    result += ' and ' + inWords(paise) + ' Paise';
  }
  result += ' Only';
  return result;
}

/**
 * Default Institutional Payroll & Punctuality Policy
 */
export const DEFAULT_PAYROLL_POLICY: PayrollPunctualityPolicy = {
  salaryBasis: 'CALENDAR_DAYS',
  customDaysDefault: 30,
  gracePeriodMinutes: 10,
  lateThresholdMinutes: 10,
  lateDeductionMethod: 'PER_INSTANCE',
  lateFixedAmountPerInstance: 50,
  latePerMinuteRate: 2,
  lateFreeInstancesPerMonth: 3,
  earlyLeavingThresholdMinutes: 15,
  earlyLeavingDeductionMethod: 'FIXED_AMOUNT',
  earlyLeavingPenaltyPerInstance: 50,
  halfDayDeductionPercentage: 50,
  absentDeductionMethod: 'UNPAID_DAILY_RATE',
  leaveTypeRules: [
    { leaveType: 'Casual Leave', isDeductible: false },
    { leaveType: 'Sick Leave', isDeductible: false },
    { leaveType: 'Earned Leave', isDeductible: false },
    { leaveType: 'Paid Leave', isDeductible: false },
    { leaveType: 'Duty Leave', isDeductible: false },
    { leaveType: 'Maternity Leave', isDeductible: false },
    { leaveType: 'Compensatory Leave', isDeductible: false },
    { leaveType: 'Unpaid Leave', isDeductible: true },
    { leaveType: 'Leave Without Pay (LWP)', isDeductible: true },
    { leaveType: 'Other', isDeductible: true }
  ],
  overtimeAllowed: true,
  overtimeRatePerHour: 150
};

/**
 * Default Standard Faculty Salary Structure generator
 */
export function createDefaultSalaryStructure(staff: TeacherStaff | null | undefined): StaffSalaryStructure {
  // Keep the payroll editor renderable even when the store has no valid staff record.
  const safeStaff: TeacherStaff = staff && typeof staff === 'object'
    ? staff
    : ({
        id: 'unassigned',
        empId: '',
        name: 'Select Staff',
        department: '',
        designation: '',
        salaryBasic: 45000,
        salaryHra: 11250,
        salaryAllowances: 5400,
        joiningDate: '2023-06-01'
      } as TeacherStaff);
  const basic = safeStaff.salaryBasic || 45000;
  const hra = safeStaff.salaryHra || Math.round(basic * 0.25);
  const allowances = safeStaff.salaryAllowances || Math.round(basic * 0.12);
  const da = Math.round(basic * 0.08);
  const specialAllowance = Math.round(basic * 0.05);
  const conveyance = 1600;
  const medicalAllowance = 1250;
  const otherAllowances = allowances - (da + specialAllowance + conveyance + medicalAllowance) > 0
    ? allowances - (da + specialAllowance + conveyance + medicalAllowance)
    : 1000;

  const grossEarnings = basic + hra + da + specialAllowance + conveyance + medicalAllowance + otherAllowances;
  const pfAmount = Math.round(basic * 0.12);
  const esiAmount = grossEarnings <= 21000 ? Math.round(grossEarnings * 0.0075) : 0;
  const professionalTax = 200;
  const tdsAmount = grossEarnings > 80000 ? Math.round(grossEarnings * 0.1) : grossEarnings > 50000 ? Math.round(grossEarnings * 0.05) : 0;

  return {
    id: `sal-struct-${safeStaff.id}`,
    staffId: safeStaff.id,
    empId: safeStaff.empId,
    staffName: safeStaff.name,
    department: safeStaff.department,
    designation: safeStaff.designation,
    joiningDate: safeStaff.joiningDate || '2023-06-01',
    effectiveFrom: '2026-04-01',
    salaryBasis: 'CALENDAR_DAYS',
    monthlyGrossSalary: grossEarnings,
    basicSalary: basic,
    hra,
    da,
    specialAllowance,
    conveyance,
    medicalAllowance,
    otherAllowances,
    grossEarnings,
    pfPercentage: 12,
    pfAmount,
    esiPercentage: 0.75,
    esiAmount,
    professionalTax,
    tdsPercentage: grossEarnings > 80000 ? 10 : grossEarnings > 50000 ? 5 : 0,
    tdsAmount,
    loanDeduction: 0,
    advanceDeduction: 0,
    otherDeductions: 0,
    enabledComponents: {
      basic: true,
      hra: true,
      da: true,
      specialAllowance: true,
      conveyance: true,
      medicalAllowance: true,
      pf: true,
      esi: grossEarnings <= 21000,
      professionalTax: true,
      tds: tdsAmount > 0,
      loan: false,
      advance: false
    },
    updatedAt: new Date().toISOString(),
    updatedBy: 'Super Admin'
  };
}

/**
 * Parses time string HH:mm into total minutes from midnight
 */
export function timeStringToMinutes(timeStr: string): number {
  if (!timeStr) return 0;
  // Handle 12-hour AM/PM format
  const match12 = timeStr.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);
  if (match12) {
    let hours = parseInt(match12[1], 10);
    const minutes = parseInt(match12[2], 10);
    const meridian = match12[3]?.toUpperCase();
    if (meridian === 'PM' && hours < 12) hours += 12;
    if (meridian === 'AM' && hours === 12) hours = 0;
    return hours * 60 + minutes;
  }
  const parts = timeStr.split(':');
  return parseInt(parts[0] || '0', 10) * 60 + parseInt(parts[1] || '0', 10);
}

/**
 * Formats minutes from midnight into 12-hour AM/PM format
 */
export function minutesToTimeString(minutes: number): string {
  const h24 = Math.floor(minutes / 60) % 24;
  const m = minutes % 60;
  const meridian = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 || 12;
  return `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${meridian}`;
}

/**
 * Aggregates raw biometric punches into daily processed attendance
 * strictly adhering to biometric data preservation.
 */
export function processDailyBiometricAttendance(
  staff: TeacherStaff,
  dateStr: string,
  rawPunches: RawBiometricPunch[],
  halfDayApprovals: HalfDayApprovalRequest[] = [],
  policy: PayrollPunctualityPolicy = DEFAULT_PAYROLL_POLICY
): ProcessedDailyAttendance {
  const d = new Date(dateStr);
  const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const dayOfWeek = dayNames[d.getDay()];

  // Filter punches for this staff & date
  const dayPunches = rawPunches.filter(p => {
    return p.staffId === staff.id && p.timestamp.startsWith(dateStr);
  }).sort((a, b) => a.timestamp.localeCompare(b.timestamp));

  const expectedInMinutes = 9 * 60; // 09:00 AM (540m)
  const expectedOutMinutes = 18 * 60; // 06:00 PM (1080m)
  const expectedWorkingMinutes = expectedOutMinutes - expectedInMinutes; // 540m (9 hrs)

  // Check if it's a Sunday / Week-off
  if (d.getDay() === 0) {
    return {
      id: `pda-${staff.id}-${dateStr}`,
      staffId: staff.id,
      empId: staff.empId,
      staffName: staff.name,
      department: staff.department,
      date: dateStr,
      dayOfWeek,
      shiftName: 'Standard Faculty Shift',
      expectedIn: '09:00 AM',
      expectedOut: '06:00 PM',
      expectedWorkingMinutes: 0,
      actualWorkingMinutes: 0,
      lateMinutes: 0,
      earlyLeavingMinutes: 0,
      breakDurationMinutes: 0,
      status: 'WEEK_OFF',
      biometricPunchIds: []
    };
  }

  // If no punches recorded
  if (dayPunches.length === 0) {
    return {
      id: `pda-${staff.id}-${dateStr}`,
      staffId: staff.id,
      empId: staff.empId,
      staffName: staff.name,
      department: staff.department,
      date: dateStr,
      dayOfWeek,
      shiftName: 'Standard Faculty Shift',
      expectedIn: '09:00 AM',
      expectedOut: '06:00 PM',
      expectedWorkingMinutes,
      actualWorkingMinutes: 0,
      lateMinutes: 0,
      earlyLeavingMinutes: 0,
      breakDurationMinutes: 0,
      status: 'ABSENT',
      biometricPunchIds: []
    };
  }

  // We have punches
  const punchIds = dayPunches.map(p => p.id);
  const firstPunchTime = dayPunches[0].timestamp.split('T')[1]?.slice(0, 5) || '09:00';
  const firstPunchMinutes = timeStringToMinutes(firstPunchTime);

  // Missing punch check: only 1 punch recorded
  if (dayPunches.length === 1) {
    const isMorning = firstPunchMinutes < 14 * 60;
    return {
      id: `pda-${staff.id}-${dateStr}`,
      staffId: staff.id,
      empId: staff.empId,
      staffName: staff.name,
      department: staff.department,
      date: dateStr,
      dayOfWeek,
      shiftName: 'Standard Faculty Shift',
      expectedIn: '09:00 AM',
      expectedOut: '06:00 PM',
      expectedWorkingMinutes,
      firstIn: isMorning ? minutesToTimeString(firstPunchMinutes) : undefined,
      lastOut: !isMorning ? minutesToTimeString(firstPunchMinutes) : undefined,
      actualWorkingMinutes: 0,
      lateMinutes: isMorning ? Math.max(0, firstPunchMinutes - expectedInMinutes) : 0,
      earlyLeavingMinutes: 0,
      breakDurationMinutes: 0,
      status: 'MISSING_PUNCH',
      isMissingPunch: true,
      missingPunchType: isMorning ? 'NO_OUT' : 'NO_IN',
      biometricPunchIds: punchIds
    };
  }

  // Multiple punches: calculate First In and Last Out
  const lastPunchTime = dayPunches[dayPunches.length - 1].timestamp.split('T')[1]?.slice(0, 5) || '18:00';
  const lastPunchMinutes = timeStringToMinutes(lastPunchTime);

  // Working minutes = lastOut - firstIn (minus standard 45m break)
  const grossMinutes = Math.max(0, lastPunchMinutes - firstPunchMinutes);
  const breakMinutes = grossMinutes > 300 ? 45 : 0;
  const actualWorkingMinutes = Math.max(0, grossMinutes - breakMinutes);

  // Punctuality:
  // Late Minutes: if firstIn > expectedIn
  const lateMinutes = Math.max(0, firstPunchMinutes - expectedInMinutes);
  // Early Leaving Minutes: if lastOut < expectedOut
  const earlyLeavingMinutes = Math.max(0, expectedOutMinutes - lastPunchMinutes);

  // Check Half-Day Condition:
  // If working time between 210m (3.5 hrs) and 360m (6 hrs)
  const isPotentialHalfDay = actualWorkingMinutes >= 210 && actualWorkingMinutes < 360;

  // Check existing approval in store
  const existingHalfDayApproval = halfDayApprovals.find(
    a => a.staffId === staff.id && a.date === dateStr
  );

  let status: DailyAttendanceStatus = 'PRESENT';
  let isHalfDayDetected = false;
  let halfDayApprovalStatus: 'NONE' | 'PENDING' | 'APPROVED' | 'REJECTED' = 'NONE';

  if (isPotentialHalfDay) {
    isHalfDayDetected = true;
    if (existingHalfDayApproval) {
      if (existingHalfDayApproval.status === 'APPROVED') {
        status = 'HALF_DAY';
        halfDayApprovalStatus = 'APPROVED';
      } else if (existingHalfDayApproval.status === 'REJECTED') {
        status = existingHalfDayApproval.finalAttendanceStatus || 'PRESENT';
        halfDayApprovalStatus = 'REJECTED';
      } else {
        status = 'PENDING_APPROVAL';
        halfDayApprovalStatus = 'PENDING';
      }
    } else {
      status = 'PENDING_APPROVAL';
      halfDayApprovalStatus = 'PENDING';
    }
  }

  return {
    id: `pda-${staff.id}-${dateStr}`,
    staffId: staff.id,
    empId: staff.empId,
    staffName: staff.name,
    department: staff.department,
    date: dateStr,
    dayOfWeek,
    shiftName: 'Standard Faculty Shift',
    expectedIn: '09:00 AM',
    expectedOut: '06:00 PM',
    expectedWorkingMinutes,
    firstIn: minutesToTimeString(firstPunchMinutes),
    lastOut: minutesToTimeString(lastPunchMinutes),
    actualWorkingMinutes,
    lateMinutes,
    earlyLeavingMinutes,
    breakDurationMinutes: breakMinutes,
    status,
    isHalfDayDetected,
    halfDayApprovalStatus,
    biometricPunchIds: punchIds
  };
}

/**
 * Validates payroll readiness before generation or finalization.
 * Checks pending half-day requests, pending leaves, missing punches, and unapproved corrections.
 */
export function validatePayrollReadiness(
  monthName: string,
  year: number,
  store: SchoolStoreData
): {
  isValid: boolean;
  warnings: string[];
  errors: string[];
  pendingHalfDaysCount: number;
  pendingLeavesCount: number;
  missingPunchesCount: number;
  unapprovedCorrectionsCount: number;
} {
  const warnings: string[] = [];
  const errors: string[] = [];

  // 1. Pending Half-Days
  const pendingHalfDays = (store.halfDayApprovals || []).filter(
    h => h.status === 'PENDING'
  );

  // 2. Pending Leaves
  const pendingLeaves = (store.staffLeaveRequests || []).filter(
    l => l.status === 'Pending'
  );

  // 3. Missing Punches in processed daily attendance
  const missingPunches = (store.processedStaffAttendance || []).filter(
    a => a.status === 'MISSING_PUNCH' || a.isMissingPunch
  );

  // 4. Pending Attendance Corrections
  const pendingCorrections = (store.attendanceCorrections || []).filter(
    c => c.status === 'PENDING'
  );

  if (pendingHalfDays.length > 0) {
    warnings.push(
      `${pendingHalfDays.length} Half-Day attendance requests are pending administrative review.`
    );
  }

  if (pendingLeaves.length > 0) {
    warnings.push(
      `${pendingLeaves.length} Faculty leave applications are awaiting HR approval.`
    );
  }

  if (missingPunches.length > 0) {
    warnings.push(
      `${missingPunches.length} Unresolved Missing Punches detected in biometric log.`
    );
  }

  if (pendingCorrections.length > 0) {
    warnings.push(
      `${pendingCorrections.length} Attendance correction requests are awaiting HR review.`
    );
  }

  const hasCriticalBlockers = pendingHalfDays.length > 0 || pendingLeaves.length > 0;
  if (hasCriticalBlockers) {
    errors.push(
      'Payroll cannot be finalized until pending half-day and leave approval requests are resolved or administratively overridden.'
    );
  }

  return {
    isValid: errors.length === 0,
    warnings,
    errors,
    pendingHalfDaysCount: pendingHalfDays.length,
    pendingLeavesCount: pendingLeaves.length,
    missingPunchesCount: missingPunches.length,
    unapprovedCorrectionsCount: pendingCorrections.length
  };
}

/**
 * CORE PAYROLL CALCULATION ENGINE
 * Calculates an individual staff member's complete transparent monthly salary
 * taking into account calendar days, biometric attendance, punctuality, and leaves.
 */
export function calculateStaffMonthlyPayroll(
  staff: TeacherStaff,
  monthName: string,
  year: number,
  monthIndex: number, // 0 to 11
  attendanceList: ProcessedDailyAttendance[],
  leavesList: any[],
  halfDayApprovals: HalfDayApprovalRequest[],
  salaryStructure: StaffSalaryStructure,
  policy: PayrollPunctualityPolicy = DEFAULT_PAYROLL_POLICY
): GeneratedMonthlyPayroll {
  // 1. Calculate Days in Month (Dynamic, Leap-Year Aware)
  const calendarDaysInMonth = getDaysInMonth(year, monthIndex);
  const workingDaysCount = getWorkingDaysInMonth(year, monthIndex);

  // 2. Determine Effective Days Basis
  let effectiveDaysBasis = calendarDaysInMonth;
  if (policy.salaryBasis === 'WORKING_DAYS') {
    effectiveDaysBasis = workingDaysCount;
  } else if (policy.salaryBasis === 'CUSTOM_DAYS') {
    effectiveDaysBasis = policy.customDaysDefault || 30;
  }

  // 3. Daily Rate Calculation
  // Monthly Gross / effectiveDaysBasis
  const monthlyGrossSalary = salaryStructure.monthlyGrossSalary || 45000;
  const dailyRate = Math.round((monthlyGrossSalary / effectiveDaysBasis) * 100) / 100;

  // 4. Filter attendance for this employee in this month
  const monthPrefix = `${year}-${String(monthIndex + 1).padStart(2, '0')}`;
  const staffAttendance = attendanceList.filter(
    a => a.staffId === staff.id && a.date.startsWith(monthPrefix)
  );

  let presentDays = 0;
  let paidLeaveDays = 0;
  let unpaidLeaveDays = 0;
  let absentDays = 0;
  let halfDaysCount = 0;
  let lateInstancesCount = 0;
  let earlyLeavingCount = 0;
  let missingPunchesCount = 0;

  staffAttendance.forEach(att => {
    if (att.status === 'PRESENT') {
      presentDays++;
    } else if (att.status === 'HALF_DAY') {
      halfDaysCount++;
    } else if (att.status === 'ABSENT') {
      absentDays++;
    } else if (att.status === 'PAID_LEAVE') {
      paidLeaveDays++;
    } else if (att.status === 'UNPAID_LEAVE') {
      unpaidLeaveDays++;
    } else if (att.status === 'MISSING_PUNCH') {
      missingPunchesCount++;
    }

    // Punctuality checks:
    // If lateMinutes > gracePeriodMinutes
    if (att.lateMinutes > policy.gracePeriodMinutes) {
      lateInstancesCount++;
    }
    if (att.earlyLeavingMinutes > policy.earlyLeavingThresholdMinutes) {
      earlyLeavingCount++;
    }
  });

  // Reconcile approved leaves for this staff in this month
  const approvedLeaves = leavesList.filter(
    l => l.staffId === staff.id && l.status === 'Approved'
  );

  approvedLeaves.forEach(l => {
    // Determine if leave type is deductible according to policy
    const rule = policy.leaveTypeRules.find(r => r.leaveType.toLowerCase() === (l.leaveType || '').toLowerCase());
    const isDeductible = rule ? rule.isDeductible : (l.leaveType?.toLowerCase().includes('unpaid') || l.leaveType?.toLowerCase().includes('lwp'));

    const numDays = l.days || 1;
    if (isDeductible) {
      unpaidLeaveDays = Math.max(unpaidLeaveDays, numDays);
    } else {
      paidLeaveDays = Math.max(paidLeaveDays, numDays);
    }
  });

  // Itemized Deductions Array
  const itemizedDeductions: ItemizedSalaryDeduction[] = [];

  // A. UNPAID LEAVE DEDUCTION
  const unpaidLeaveDeduction = Math.round(unpaidLeaveDays * dailyRate * 100) / 100;
  if (unpaidLeaveDays > 0) {
    itemizedDeductions.push({
      id: `ded-unpaid-${Date.now()}-${staff.id}`,
      category: 'UNPAID_LEAVE',
      description: `Unpaid Leave (${unpaidLeaveDays} Days)`,
      amount: unpaidLeaveDeduction,
      calculationMethod: `${unpaidLeaveDays} Days × ₹${dailyRate.toFixed(2)}/day`,
      source: 'Approved Leave Registry (Unpaid Leaves)',
      date: new Date().toISOString().split('T')[0]
    });
  }

  // B. ABSENT DEDUCTION
  const absentDeduction = policy.absentDeductionMethod === 'UNPAID_DAILY_RATE'
    ? Math.round(absentDays * dailyRate * 100) / 100
    : 0;
  if (absentDays > 0 && absentDeduction > 0) {
    itemizedDeductions.push({
      id: `ded-absent-${Date.now()}-${staff.id}`,
      category: 'ABSENT',
      description: `Unexcused Absence (${absentDays} Days)`,
      amount: absentDeduction,
      calculationMethod: `${absentDays} Days × ₹${dailyRate.toFixed(2)}/day`,
      source: 'Biometric Daily Attendance Registry',
      date: new Date().toISOString().split('T')[0]
    });
  }

  // C. HALF-DAY DEDUCTION
  // Configurable percentage (e.g. 50%)
  const halfDayRate = dailyRate * (policy.halfDayDeductionPercentage / 100);
  const halfDayDeduction = Math.round(halfDaysCount * halfDayRate * 100) / 100;
  if (halfDaysCount > 0) {
    itemizedDeductions.push({
      id: `ded-halfday-${Date.now()}-${staff.id}`,
      category: 'HALF_DAY',
      description: `Approved Half-Day (${halfDaysCount} Instances)`,
      amount: halfDayDeduction,
      calculationMethod: `${halfDaysCount} × ${policy.halfDayDeductionPercentage}% of Daily Rate (₹${halfDayRate.toFixed(2)})`,
      source: 'Administrative Half-Day Approval Register',
      date: new Date().toISOString().split('T')[0]
    });
  }

  // D. LATE PUNCTUALITY DEDUCTION
  let lateDeduction = 0;
  if (policy.lateDeductionMethod === 'PER_INSTANCE') {
    const chargeableLate = Math.max(0, lateInstancesCount - policy.lateFreeInstancesPerMonth);
    lateDeduction = chargeableLate * policy.lateFixedAmountPerInstance;
    if (chargeableLate > 0) {
      itemizedDeductions.push({
        id: `ded-late-${Date.now()}-${staff.id}`,
        category: 'LATE',
        description: `Punctuality Infractions (${lateInstancesCount} Total, ${policy.lateFreeInstancesPerMonth} Grace Free)`,
        amount: lateDeduction,
        calculationMethod: `${chargeableLate} Chargeable Instances × ₹${policy.lateFixedAmountPerInstance}`,
        source: 'Biometric Punctuality Verification Engine',
        date: new Date().toISOString().split('T')[0]
      });
    }
  }

  // E. EARLY LEAVING DEDUCTION
  let earlyLeavingDeduction = 0;
  if (policy.earlyLeavingDeductionMethod === 'FIXED_AMOUNT' && earlyLeavingCount > 0) {
    earlyLeavingDeduction = earlyLeavingCount * policy.earlyLeavingPenaltyPerInstance;
    itemizedDeductions.push({
      id: `ded-early-${Date.now()}-${staff.id}`,
      category: 'EARLY_LEAVING',
      description: `Early Departure (${earlyLeavingCount} Instances)`,
      amount: earlyLeavingDeduction,
      calculationMethod: `${earlyLeavingCount} × ₹${policy.earlyLeavingPenaltyPerInstance}`,
      source: 'Biometric Gate Sensor Registry',
      date: new Date().toISOString().split('T')[0]
    });
  }

  // F. STATUTORY & INSTITUTIONAL DEDUCTIONS
  const statutoryPfDeduction = salaryStructure.pfAmount || Math.round(salaryStructure.basicSalary * 0.12);
  if (statutoryPfDeduction > 0) {
    itemizedDeductions.push({
      id: `ded-pf-${Date.now()}-${staff.id}`,
      category: 'PF',
      description: 'Employee Provident Fund (EPFO 12%)',
      amount: statutoryPfDeduction,
      calculationMethod: '12% of Basic Salary',
      source: 'Statutory Payroll Deductions',
      date: new Date().toISOString().split('T')[0]
    });
  }

  const statutoryEsiDeduction = salaryStructure.esiAmount || 0;
  if (statutoryEsiDeduction > 0) {
    itemizedDeductions.push({
      id: `ded-esi-${Date.now()}-${staff.id}`,
      category: 'ESI',
      description: 'Employee State Insurance (ESIC 0.75%)',
      amount: statutoryEsiDeduction,
      calculationMethod: '0.75% of Gross Salary',
      source: 'Statutory Healthcare Regulations',
      date: new Date().toISOString().split('T')[0]
    });
  }

  const statutoryTdsDeduction = salaryStructure.tdsAmount || 0;
  if (statutoryTdsDeduction > 0) {
    itemizedDeductions.push({
      id: `ded-tds-${Date.now()}-${staff.id}`,
      category: 'TDS',
      description: 'Tax Deducted at Source (Income Tax TDS)',
      amount: statutoryTdsDeduction,
      calculationMethod: 'Income Tax Slabs (Section 192)',
      source: 'Statutory Income Tax Deductions',
      date: new Date().toISOString().split('T')[0]
    });
  }

  const profTaxDeduction = salaryStructure.professionalTax || 200;
  if (profTaxDeduction > 0) {
    itemizedDeductions.push({
      id: `ded-pt-${Date.now()}-${staff.id}`,
      category: 'PROFESSIONAL_TAX',
      description: 'State Professional Tax (PT)',
      amount: profTaxDeduction,
      calculationMethod: 'Standard State PT Slab',
      source: 'State Treasury Act',
      date: new Date().toISOString().split('T')[0]
    });
  }

  const loanDeduction = salaryStructure.loanDeduction || 0;
  const advanceDeduction = salaryStructure.advanceDeduction || 0;
  const otherDeduction = salaryStructure.otherDeductions || 0;

  // Total Deductions
  const totalDeductions = Math.round(
    (unpaidLeaveDeduction +
      absentDeduction +
      halfDayDeduction +
      lateDeduction +
      earlyLeavingDeduction +
      statutoryPfDeduction +
      statutoryEsiDeduction +
      statutoryTdsDeduction +
      profTaxDeduction +
      loanDeduction +
      advanceDeduction +
      otherDeduction) * 100
  ) / 100;

  // Gross Earnings
  const grossEarnings = salaryStructure.grossEarnings || monthlyGrossSalary;
  const netSalary = Math.max(0, Math.round((grossEarnings - totalDeductions) * 100) / 100);

  // Masked sensitive fields for display & printable slip
  const rawAcct = staff.accountNumber || '409201992811';
  const accountNumberMasked = `•••• ${rawAcct.slice(-4)}`;
  const rawPan = staff.panNo || 'ABCPR1294K';
  const panMasked = `${rawPan.slice(0, 2)}•••••${rawPan.slice(-2)}`;
  const rawPf = staff.pfNumber || 'KN/BNG/0048192';
  const pfNumberMasked = `${rawPf.slice(0, 6)}••••••`;

  return {
    id: `pay-${year}-${String(monthIndex + 1).padStart(2, '0')}-${staff.id}`,
    month: monthName,
    year,
    monthIndex,
    staffId: staff.id,
    empId: staff.empId,
    staffName: staff.name,
    department: staff.department,
    designation: staff.designation,
    joiningDate: staff.joiningDate || '2023-06-01',
    bankName: staff.bankName || 'State Bank of India',
    accountNumberMasked,
    panMasked,
    pfNumberMasked,
    calendarDaysInMonth,
    workingDaysCount,
    effectiveDaysBasis,
    dailyRate,
    presentDays,
    paidLeaveDays,
    unpaidLeaveDays,
    absentDays,
    halfDaysCount,
    lateInstancesCount,
    earlyLeavingCount,
    overtimeHours: 0,
    missingPunchesCount,
    monthlyGrossSalary,
    basicSalary: salaryStructure.basicSalary,
    hra: salaryStructure.hra,
    da: salaryStructure.da,
    allowances: salaryStructure.otherAllowances + salaryStructure.specialAllowance + salaryStructure.conveyance,
    overtimePay: 0,
    grossEarnings,
    itemizedDeductions,
    unpaidLeaveDeduction,
    absentDeduction,
    halfDayDeduction,
    lateDeduction,
    earlyLeavingDeduction,
    statutoryPfDeduction,
    statutoryEsiDeduction,
    statutoryTdsDeduction,
    profTaxDeduction,
    loanDeduction,
    advanceDeduction,
    otherDeduction,
    totalDeductions,
    netSalary,
    netSalaryInWords: numberToIndianRupeesWords(netSalary),
    status: 'CALCULATED',
    calculatedAt: new Date().toISOString(),
    calculatedBy: 'Biometric Payroll Engine',
    isLocked: false
  };
}
