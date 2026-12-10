import crypto from 'crypto';
import { Router, Response } from 'express';
import { db } from '../db/connection';
import { LocalPersistence } from '../db/localPersistence';
import { AuthenticatedRequest, authenticateToken } from '../middleware/auth';
import { mapPgStudentToClient } from './erpRoutes';
import { broadcastSyncEvent } from './syncRoutes';
import {
  getStudentFeeSummary,
  isCollectedFeePayment,
  notifyParentAndStudentOnFeePayment
} from '../services/studentFeeService';

const router = Router();

const ADMIN_PREVIEW_ROLES = new Set([
  'super admin',
  'platform owner',
  'school admin',
  'principal',
  'vice principal',
  'teacher'
]);

const money = (value: unknown): number => {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? Math.round((n + Number.EPSILON) * 100) / 100 : 0;
};

function parseJsonArray(val: unknown): any[] {
  if (Array.isArray(val)) return val;
  if (typeof val === 'string' && val.trim().startsWith('[')) {
    try {
      const parsed = JSON.parse(val);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

function normalizeGradeForCompare(grade: unknown): string {
  return String(grade || '')
    .trim()
    .toLowerCase()
    .replace(/^(grade|class|std)\s+/i, '')
    .trim();
}

function classMatches(a: unknown, b: unknown): boolean {
  const sA = String(a || '').trim().toLowerCase();
  const sB = String(b || '').trim().toLowerCase();
  if (!sA || !sB) return false;
  return sA === sB || normalizeGradeForCompare(sA) === normalizeGradeForCompare(sB);
}

function computeLetterGrade(pct: number): string {
  if (pct >= 91) return 'A+';
  if (pct >= 81) return 'A';
  if (pct >= 71) return 'B+';
  if (pct >= 61) return 'B';
  if (pct >= 51) return 'C+';
  if (pct >= 41) return 'C';
  if (pct >= 33) return 'D';
  return 'Needs Support';
}

async function resolvePortalAccess(user: NonNullable<AuthenticatedRequest['user']>): Promise<{
  isAdminPreview: boolean;
  allowedStudentIds: string[];
}> {
  const roleLower = String(user.role || '').trim().toLowerCase();
  if (ADMIN_PREVIEW_ROLES.has(roleLower)) {
    return { isAdminPreview: true, allowedStudentIds: [] };
  }
  if (!['parent', 'student'].includes(roleLower)) {
    return { isAdminPreview: false, allowedStudentIds: [] };
  }

  const ids = new Set<string>(
    (user.linkedStudentIds || []).map((v) => String(v || '').trim()).filter(Boolean)
  );
  if (roleLower === 'student') {
    const sid = String(user.studentId || user.linkedEntityId || '').trim();
    if (sid) ids.add(sid);
  } else {
    const linkedEntity = String(user.linkedEntityId || '').trim();
    if (user.studentId) ids.add(String(user.studentId).trim());
    if (linkedEntity && linkedEntity.startsWith('stu-')) ids.add(linkedEntity);
  }

  if (db.engine === 'PostgreSQL') {
    const uRows = await db.query(
      `SELECT student_id, linked_entity_id, linked_student_ids FROM users WHERE id = $1 AND institution_id = $2 LIMIT 1`,
      [user.id, user.institutionId]
    ).catch(() => []);
    if (uRows[0]) {
      const row = uRows[0];
      if (row.student_id) ids.add(String(row.student_id));
      parseJsonArray(row.linked_student_ids).forEach((v) => v && ids.add(String(v)));
      if (roleLower === 'student' && row.linked_entity_id) ids.add(String(row.linked_entity_id));
    }

    if (roleLower === 'parent') {
      const guardianId = String(user.linkedEntityId || '').trim();
      const guardianRows = await db.query(
        `SELECT DISTINCT sg.student_id
           FROM student_guardians sg
           LEFT JOIN guardian_profiles gp
             ON gp.id = sg.guardian_id AND gp.institution_id = sg.institution_id
          WHERE sg.institution_id = $1
            AND (gp.linked_user_id = $2 OR ($3 <> '' AND sg.guardian_id = $3))`,
        [user.institutionId, user.id, guardianId]
      ).catch(() => []);
      guardianRows.forEach((r: any) => r.student_id && ids.add(String(r.student_id)));

      const pslRows = await db.query(
        `SELECT student_id FROM parent_student_links WHERE institution_id = $1 AND parent_user_id = $2`,
        [user.institutionId, user.id]
      ).catch(() => []);
      pslRows.forEach((r: any) => r.student_id && ids.add(String(r.student_id)));
    }
    return { isAdminPreview: false, allowedStudentIds: Array.from(ids) };
  }

  const state = LocalPersistence.readState();
  const uRow = (state.users || []).find(
    (u: any) => String(u.id) === String(user.id) && String(u.institution_id || u.institutionId) === String(user.institutionId)
  );
  if (uRow) {
    if (uRow.student_id || uRow.studentId) ids.add(String(uRow.student_id || uRow.studentId));
    parseJsonArray(uRow.linked_student_ids || uRow.linkedStudentIds).forEach((v) => v && ids.add(String(v)));
    if (roleLower === 'student' && (uRow.linked_entity_id || uRow.linkedEntityId)) {
      ids.add(String(uRow.linked_entity_id || uRow.linkedEntityId));
    }
  }
  if (roleLower === 'parent') {
    const guardianId = String(user.linkedEntityId || '').trim();
    const matchingGuardianIds = new Set<string>(guardianId ? [guardianId] : []);
    for (const gp of state.guardian_profiles || []) {
      if (String(gp.institution_id) === String(user.institutionId) && String(gp.linked_user_id || '') === String(user.id)) {
        matchingGuardianIds.add(String(gp.id));
      }
    }
    for (const sg of state.student_guardians || []) {
      if (String(sg.institution_id) === String(user.institutionId) && matchingGuardianIds.has(String(sg.guardian_id))) {
        if (sg.student_id) ids.add(String(sg.student_id));
      }
    }
    for (const psl of state.parent_student_links || []) {
      if (String(psl.institution_id) === String(user.institutionId) && String(psl.parent_user_id) === String(user.id)) {
        if (psl.student_id) ids.add(String(psl.student_id));
      }
    }
  }

  return { isAdminPreview: false, allowedStudentIds: Array.from(ids) };
}

// GET /api/v1/portal/my-overview?studentId=...
router.get('/my-overview', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const requestedStudentId = typeof req.query.studentId === 'string' ? req.query.studentId.trim() : '';

  try {
    const access = await resolvePortalAccess(user);
    const roleLower = String(user.role || '').trim().toLowerCase();

    if (!access.isAdminPreview && !['parent', 'student'].includes(roleLower)) {
      res.status(403).json({ error: 'Not authorized to access the student/parent portal.', code: 'PORTAL_FORBIDDEN' });
      return;
    }

    if (!access.isAdminPreview && requestedStudentId && !access.allowedStudentIds.includes(requestedStudentId)) {
      res.status(403).json({ error: 'Access denied to another student\'s portal records.', code: 'FORBIDDEN_STUDENT_ACCESS' });
      return;
    }

    let rawStudents: any[] = [];
    if (db.engine === 'PostgreSQL') {
      if (access.isAdminPreview) {
        rawStudents = requestedStudentId
          ? await db.query(
              `SELECT * FROM students WHERE institution_id = $1 AND id = $2 AND COALESCE(is_deleted, FALSE) = FALSE LIMIT 1`,
              [user.institutionId, requestedStudentId]
            )
          : await db.query(
              `SELECT * FROM students WHERE institution_id = $1 AND COALESCE(is_deleted, FALSE) = FALSE ORDER BY created_at DESC LIMIT 25`,
              [user.institutionId]
            );
      } else if (access.allowedStudentIds.length > 0) {
        rawStudents = await db.query(
          `SELECT * FROM students WHERE institution_id = $1 AND id = ANY($2::varchar[]) AND COALESCE(is_deleted, FALSE) = FALSE ORDER BY first_name ASC`,
          [user.institutionId, access.allowedStudentIds]
        );
      }
    } else {
      const state = LocalPersistence.readState();
      const instStudents = (state.students || []).filter(
        (s: any) => String(s.institution_id || s.institutionId) === String(user.institutionId) && !s.is_deleted && !s.isDeleted
      );
      if (access.isAdminPreview) {
        rawStudents = requestedStudentId
          ? instStudents.filter((s: any) => String(s.id) === requestedStudentId)
          : instStudents.slice(0, 25);
      } else {
        const allowSet = new Set(access.allowedStudentIds);
        rawStudents = instStudents.filter((s: any) => allowSet.has(String(s.id)));
      }
    }

    const mappedChildren = rawStudents.map(mapPgStudentToClient);
    if (!mappedChildren.length) {
      res.json({
        success: true,
        children: [],
        activeStudent: null,
        parents: null,
        institution: null,
        classInfo: null,
        timetable: [],
        fees: null,
        progressReport: { exams: [], examMarks: [], summary: { totalMarksObtained: 0, totalMaxMarks: 0, averagePercentage: 0, overallGrade: 'N/A', subjectsCount: 0, passedSubjects: 0 } },
        hallTickets: [],
        attendance: { totalDays: 0, presentDays: 0, absentDays: 0, lateDays: 0, rate: 0, recentRecords: [] },
        homework: [],
        fleet: { commuteType: 'Day Scholar', transportOpted: false, busRoute: '', busRouteNo: '', busStop: '', vehicle: null, hostel: null },
        notifications: [],
        schoolEvents: []
      });
      return;
    }

    const activeStudent = requestedStudentId
      ? mappedChildren.find((c) => String(c.id) === requestedStudentId) || mappedChildren[0]
      : mappedChildren[0];
    const activeStudentId = String(activeStudent.id);

    let instRow: any = null;
    let classRows: any[] = [];
    let staffRows: any[] = [];
    let timetableRows: any[] = [];
    let attendanceRows: any[] = [];
    let examRows: any[] = [];
    let markRows: any[] = [];
    let hallTicketRows: any[] = [];
    let homeworkRows: any[] = [];
    let vehicleRows: any[] = [];
    let hostelRows: any[] = [];
    let guardianRows: any[] = [];
    let notifRows: any[] = [];
    let eventRows: any[] = [];

    if (db.engine === 'PostgreSQL') {
      const [
        iRes,
        cRes,
        stRes,
        ttRes,
        attRes,
        exRes,
        mkRes,
        htRes,
        hwRes,
        vehRes,
        hosRes,
        gdnRes,
        nRes,
        evRes
      ] = await Promise.all([
        db.query(`SELECT id, name, code, affiliation_no, board, phone, email, address, city, state, academic_year, logo_url, primary_color, settings FROM institutions WHERE id = $1 LIMIT 1`, [user.institutionId]).catch(() => []),
        db.query(`SELECT id, name, grade_level, room_number, sections, class_teacher_id FROM classes WHERE institution_id = $1`, [user.institutionId]).catch(() => []),
        db.query(`SELECT id, name, role, designation, email, phone, assigned_classes FROM staff WHERE institution_id = $1 AND COALESCE(is_deleted, FALSE) = FALSE`, [user.institutionId]).catch(() => []),
        db.query(`SELECT ct.id, ct.class_id, c.name AS class_name, ct.section, ct.schedule, ct.updated_at FROM class_timetables ct JOIN classes c ON c.id = ct.class_id AND c.institution_id = ct.institution_id WHERE ct.institution_id = $1`, [user.institutionId]).catch(() => []),
        db.query(`SELECT * FROM student_attendance WHERE institution_id = $1 AND student_id = $2 ORDER BY date DESC LIMIT 90`, [user.institutionId, activeStudentId]).catch(() => []),
        db.query(`SELECT * FROM exams WHERE institution_id = $1 ORDER BY start_date DESC`, [user.institutionId]).catch(() => []),
        db.query(`SELECT * FROM exam_marks WHERE institution_id = $1 AND student_id = $2 ORDER BY created_at DESC`, [user.institutionId, activeStudentId]).catch(() => []),
        db.query(
          `SELECT ht.*, e.name AS exam_name, e.start_date, e.end_date, e.academic_year
             FROM hall_tickets ht
             LEFT JOIN exams e ON e.id = ht.exam_id AND e.institution_id = ht.institution_id
            WHERE ht.institution_id = $1 AND ht.student_id = $2
            ORDER BY ht.created_at DESC`,
          [user.institutionId, activeStudentId]
        ).catch(() => []),
        db.query(`SELECT * FROM homework_assignments WHERE institution_id = $1 ORDER BY due_date DESC`, [user.institutionId]).catch(() => []),
        db.query(`SELECT * FROM transport_vehicles WHERE institution_id = $1`, [user.institutionId]).catch(() => []),
        db.query(`SELECT * FROM hostel_allocations WHERE institution_id = $1 AND student_id = $2`, [user.institutionId, activeStudentId]).catch(() => []),
        db.query(
          `SELECT gp.id, gp.public_id, gp.full_name, gp.phone, gp.email, sg.relationship, sg.is_primary
             FROM student_guardians sg
             JOIN guardian_profiles gp ON gp.id = sg.guardian_id AND gp.institution_id = sg.institution_id
            WHERE sg.institution_id = $1 AND sg.student_id = $2
            ORDER BY sg.is_primary DESC, gp.created_at ASC`,
          [user.institutionId, activeStudentId]
        ).catch(() => []),
        db.query(`SELECT * FROM in_app_notifications WHERE institution_id = $1 AND recipient_user_id = $2 ORDER BY created_at DESC LIMIT 25`, [user.institutionId, user.id]).catch(() => []),
        db.query(`SELECT * FROM school_events WHERE institution_id = $1 AND LOWER(COALESCE(status, 'published')) = 'published' ORDER BY start_date DESC LIMIT 20`, [user.institutionId]).catch(() => [])
      ]);
      instRow = iRes[0] || null;
      classRows = cRes;
      staffRows = stRes;
      timetableRows = ttRes;
      attendanceRows = attRes;
      examRows = exRes;
      markRows = mkRes;
      hallTicketRows = htRes;
      homeworkRows = hwRes;
      vehicleRows = vehRes;
      hostelRows = hosRes;
      guardianRows = gdnRes;
      notifRows = nRes;
      eventRows = evRes;
    } else {
      const state = LocalPersistence.readState();
      const instFilter = (arr: any[]) => (arr || []).filter((item) => String(item.institution_id || item.institutionId) === String(user.institutionId));
      instRow = (state.institutions || []).find((i: any) => String(i.id) === String(user.institutionId)) || null;
      classRows = instFilter(state.classes || []);
      staffRows = instFilter(state.staff || []).filter((s: any) => !s.is_deleted && !s.isDeleted);
      timetableRows = instFilter(state.class_timetables || []).map((tt: any) => ({
        ...tt,
        class_name: classRows.find((c: any) => String(c.id) === String(tt.class_id || tt.classId))?.name || tt.class_name || tt.className || ''
      }));
      attendanceRows = instFilter(state.student_attendance || state.attendance || []).filter(
        (a: any) => String(a.student_id || a.studentId) === activeStudentId
      );
      examRows = instFilter(state.exams || []);
      markRows = instFilter(state.exam_marks || []).filter(
        (m: any) => String(m.student_id || m.studentId) === activeStudentId
      );
      hallTicketRows = instFilter(state.hall_tickets || [])
        .filter((ht: any) => String(ht.student_id || ht.studentId) === activeStudentId)
        .map((ht: any) => {
          const ex = examRows.find((e: any) => String(e.id) === String(ht.exam_id || ht.examId));
          return {
            ...ht,
            exam_name: ex?.name || ht.exam_name || '',
            start_date: ex?.start_date || ex?.startDate || '',
            end_date: ex?.end_date || ex?.endDate || '',
            academic_year: ex?.academic_year || ex?.academicYear || ''
          };
        });
      homeworkRows = instFilter(state.homework_assignments || []);
      vehicleRows = instFilter(state.transport_vehicles || []);
      hostelRows = instFilter(state.hostel_allocations || []).filter(
        (h: any) => String(h.student_id || h.studentId) === activeStudentId
      );
      const stuGuardianLinks = instFilter(state.student_guardians || []).filter(
        (sg: any) => String(sg.student_id) === activeStudentId
      );
      const localGuardians = instFilter(state.guardian_profiles || []);
      guardianRows = stuGuardianLinks.map((sg: any) => {
        const gp = localGuardians.find((g: any) => String(g.id) === String(sg.guardian_id)) || {};
        return {
          id: gp.id || sg.guardian_id,
          public_id: gp.public_id || null,
          full_name: gp.full_name || '',
          phone: gp.phone || '',
          email: gp.email || '',
          relationship: sg.relationship || 'Guardian',
          is_primary: Boolean(sg.is_primary)
        };
      });
      notifRows = instFilter(state.notifications || state.in_app_notifications || []).filter(
        (n: any) => String(n.recipient_user_id || n.recipientUserId) === String(user.id)
      ).slice(0, 25);
      eventRows = instFilter(state.school_events || []).filter(
        (e: any) => String(e.status || 'Published').toLowerCase() === 'published'
      );
    }

    const matchedClass = classRows.find((c: any) => classMatches(c.name || c.className, activeStudent.classGrade)) || null;
    const matchedTeacher = matchedClass
      ? staffRows.find((st: any) => String(st.id) === String(matchedClass.class_teacher_id || matchedClass.classTeacherId)) ||
        staffRows.find((st: any) => parseJsonArray(st.assigned_classes || st.assignedClasses).some((ac) => classMatches(ac, activeStudent.classGrade)))
      : staffRows.find((st: any) => parseJsonArray(st.assigned_classes || st.assignedClasses).some((ac) => classMatches(ac, activeStudent.classGrade))) || null;

    const classInfo = {
      id: matchedClass?.id || null,
      className: activeStudent.classGrade,
      section: activeStudent.section || 'A',
      rollNo: activeStudent.rollNo || '',
      academicYear: activeStudent.academicYear || instRow?.academic_year || instRow?.academicYear || '',
      roomNumber: matchedClass?.room_number || matchedClass?.roomNumber || '',
      classTeacher: matchedTeacher
        ? {
            id: matchedTeacher.id,
            name: matchedTeacher.name || matchedTeacher.fullName || '',
            phone: matchedTeacher.phone || '',
            email: matchedTeacher.email || '',
            designation: matchedTeacher.designation || matchedTeacher.role || 'Class Teacher',
            role: matchedTeacher.role || 'Teacher'
          }
        : null
    };

    // Timetable rows matching this student's class & section
    const matchedTimetableDoc = timetableRows.find(
      (tt: any) =>
        classMatches(tt.class_name || tt.className || '', activeStudent.classGrade) &&
        String(tt.section || 'A').trim().toLowerCase() === String(activeStudent.section || 'A').trim().toLowerCase()
    ) || timetableRows.find((tt: any) => classMatches(tt.class_name || tt.className || '', activeStudent.classGrade));

    const scheduleArr = parseJsonArray(matchedTimetableDoc?.schedule);
    const timetable = scheduleArr.map((slot: any, idx: number) => ({
      id: slot.id || `tt-${idx}`,
      day: String(slot.day || slot.dayOfWeek || 'Monday'),
      period: String(slot.period || slot.slot || idx + 1),
      startTime: String(slot.startTime || slot.start_time || ''),
      endTime: String(slot.endTime || slot.end_time || ''),
      subject: String(slot.subject || slot.subjectName || ''),
      teacherName: String(slot.teacherName || slot.teacher_name || ''),
      room: String(slot.room || slot.roomNo || classInfo.roomNumber || '')
    }));

    // Fees (authoritative summary)
    const fees = await getStudentFeeSummary({
      institutionId: user.institutionId,
      studentId: activeStudentId
    });

    // Progress Report (Exam Marks & Attendance)
    const examById = new Map<string, any>(examRows.map((e: any) => [String(e.id), e]));
    const normalizedMarks = markRows.map((m: any) => {
      const ex = examById.get(String(m.exam_id || m.examId));
      const marksObtained = money(m.marks_obtained ?? m.marksObtained ?? 0);
      const maxMarks = Math.max(1, money(m.max_marks ?? m.maxMarks ?? 100));
      const pct = Math.round((marksObtained / maxMarks) * 1000) / 10;
      return {
        id: m.id,
        examId: m.exam_id || m.examId,
        examName: ex?.name || 'Assessment',
        academicYear: ex?.academic_year || ex?.academicYear || classInfo.academicYear,
        subject: m.subject_id || m.subjectId || m.subject || 'Subject',
        marksObtained,
        maxMarks,
        percentage: pct,
        grade: m.grade || computeLetterGrade(pct),
        teacherRemarks: m.teacher_remarks || m.teacherRemarks || ''
      };
    });

    const totalMarksObtained = money(normalizedMarks.reduce((a, b) => a + b.marksObtained, 0));
    const totalMaxMarks = money(normalizedMarks.reduce((a, b) => a + b.maxMarks, 0));
    const averagePercentage = totalMaxMarks > 0 ? Math.round((totalMarksObtained / totalMaxMarks) * 1000) / 10 : 0;
    const passedSubjects = normalizedMarks.filter((m) => m.percentage >= 33).length;

    const studentExams = examRows.filter((e: any) => {
      const appClasses = parseJsonArray(e.applicable_classes || e.applicableClasses);
      if (!appClasses.length) return normalizedMarks.some((m) => String(m.examId) === String(e.id));
      return appClasses.some((c: any) => classMatches(c, activeStudent.classGrade));
    });

    // Attendance summary
    const presentDays = attendanceRows.filter((a: any) => ['present', 'p'].includes(String(a.status || '').trim().toLowerCase())).length;
    const absentDays = attendanceRows.filter((a: any) => ['absent', 'a'].includes(String(a.status || '').trim().toLowerCase())).length;
    const lateDays = attendanceRows.filter((a: any) => ['late', 'l', 'half-day', 'half day'].includes(String(a.status || '').trim().toLowerCase())).length;
    const totalDays = attendanceRows.length;
    const attendanceRate = totalDays > 0 ? Math.round(((presentDays + lateDays) / totalDays) * 1000) / 10 : 0;

    // Homework filtered for student's class & section
    const homework = homeworkRows
      .filter((hw: any) => {
        const hwClass = hw.class_grade || hw.classGrade || '';
        const hwSec = String(hw.section || '').trim().toLowerCase();
        const stuSec = String(activeStudent.section || '').trim().toLowerCase();
        return classMatches(hwClass, activeStudent.classGrade) && (!hwSec || hwSec === 'all' || hwSec === stuSec);
      })
      .map((hw: any) => ({
        id: hw.id,
        title: hw.title || 'Assignment',
        subject: hw.subject || '',
        classGrade: hw.class_grade || hw.classGrade || activeStudent.classGrade,
        section: hw.section || activeStudent.section,
        teacherName: hw.teacher_name || hw.teacherName || '',
        assignedDate: hw.assigned_date ? String(hw.assigned_date).slice(0, 10) : (hw.assignedDate || ''),
        dueDate: hw.due_date ? String(hw.due_date).slice(0, 10) : (hw.dueDate || ''),
        description: hw.description || '',
        attachmentUrl: hw.attachment_url || hw.attachmentUrl || '',
        status: hw.status || 'Published'
      }));

    // Fleet / Transport & Hostel details
    const routeNeedle = String(activeStudent.busRoute || '').trim().toLowerCase();
    const routeNoNeedle = String(activeStudent.busRouteNo || '').trim().toLowerCase();
    const matchedVehicle = (activeStudent.transportOpted || routeNeedle || routeNoNeedle)
      ? vehicleRows.find((v: any) => {
          const rName = String(v.route_name || v.routeName || '').trim().toLowerCase();
          const vNo = String(v.vehicle_no || v.vehicleNo || '').trim().toLowerCase();
          return (routeNeedle && (rName === routeNeedle || rName.includes(routeNeedle) || routeNeedle.includes(rName))) ||
            (routeNoNeedle && (vNo === routeNoNeedle || rName.includes(routeNoNeedle)));
        }) || null
      : null;

    const activeHostel = hostelRows.find((h: any) => String(h.status || 'Active').toLowerCase() !== 'vacated') || hostelRows[0] || null;
    const fleet = {
      commuteType: activeStudent.commuteType || 'Day Scholar',
      transportOpted: Boolean(activeStudent.transportOpted),
      busRoute: activeStudent.busRoute || matchedVehicle?.route_name || matchedVehicle?.routeName || '',
      busRouteNo: activeStudent.busRouteNo || matchedVehicle?.vehicle_no || matchedVehicle?.vehicleNo || '',
      busStop: activeStudent.busStop || '',
      vehicle: matchedVehicle
        ? {
            id: matchedVehicle.id,
            vehicleNo: matchedVehicle.vehicle_no || matchedVehicle.vehicleNo || '',
            routeName: matchedVehicle.route_name || matchedVehicle.routeName || '',
            driverName: matchedVehicle.driver_name || matchedVehicle.driverName || '',
            driverPhone: matchedVehicle.driver_phone || matchedVehicle.driverPhone || '',
            emergencyContact: matchedVehicle.emergency_contact || matchedVehicle.emergencyContact || '',
            stops: parseJsonArray(matchedVehicle.stops),
            transportFee: money(matchedVehicle.transport_fee ?? matchedVehicle.transportFee ?? 0),
            status: matchedVehicle.status || 'Active'
          }
        : null,
      hostel: activeHostel || activeStudent.hostelBlock || activeStudent.hostelRoomNo
        ? {
            id: activeHostel?.id || null,
            blockName: activeHostel?.block_name || activeHostel?.blockName || activeStudent.hostelBlock || '',
            roomNo: activeHostel?.room_no || activeHostel?.roomNo || activeStudent.hostelRoomNo || '',
            bedNo: activeHostel?.bed_no || activeHostel?.bedNo || activeStudent.hostelBedNo || '',
            status: activeHostel?.status || 'Active',
            hostelFee: money(activeHostel?.hostel_fee ?? activeHostel?.hostelFee ?? 0),
            guardianPhone: activeHostel?.guardian_phone || activeHostel?.guardianPhone || '',
            checkInDate: activeHostel?.check_in_date ? String(activeHostel.check_in_date).slice(0, 10) : (activeHostel?.checkInDate || '')
          }
        : null
    };

    const parents = {
      father: {
        name: activeStudent.fatherName || activeStudent.parentName || '',
        phone: activeStudent.fatherPhone || activeStudent.parentPhone || '',
        email: activeStudent.fatherEmail || activeStudent.parentEmail || '',
        occupation: activeStudent.fatherOccupation || ''
      },
      mother: {
        name: activeStudent.motherName || '',
        phone: activeStudent.motherPhone || '',
        email: activeStudent.motherEmail || '',
        occupation: activeStudent.motherOccupation || ''
      },
      guardian: {
        name: activeStudent.guardianName || '',
        relation: activeStudent.guardianRelation || '',
        phone: activeStudent.guardianPhone || ''
      },
      guardians: guardianRows.map((g: any) => ({
        id: g.id,
        publicId: g.public_id || null,
        fullName: g.full_name,
        phone: g.phone,
        email: g.email,
        relationship: g.relationship,
        isPrimary: Boolean(g.is_primary)
      }))
    };

    const schoolEvents = eventRows
      .filter((e: any) => {
        const aud = String(e.audience || 'All').toLowerCase();
        return aud.includes('all') || aud.includes('student') || aud.includes('parent');
      })
      .map((e: any) => ({
        id: e.id,
        title: e.title,
        category: e.category || 'Circular',
        startDate: e.start_date ? String(e.start_date).slice(0, 10) : (e.startDate || ''),
        endDate: e.end_date ? String(e.end_date).slice(0, 10) : (e.endDate || ''),
        venue: e.venue || '',
        audience: e.audience || 'All',
        description: e.description || '',
        organizer: e.organizer || ''
      }));

    res.json({
      success: true,
      children: mappedChildren.map((c) => ({
        id: c.id,
        publicId: c.publicId || null,
        name: `${c.firstName} ${c.lastName}`.trim(),
        admissionNo: c.admissionNo,
        classGrade: c.classGrade,
        section: c.section,
        rollNo: c.rollNo,
        photoUrl: c.photoUrl,
        status: c.status,
        feeBalance: c.feeBalance
      })),
      activeStudent,
      parents,
      institution: instRow
        ? {
            id: instRow.id,
            name: instRow.name || '',
            code: instRow.code || '',
            affiliationNo: instRow.affiliation_no || instRow.affiliationNo || '',
            board: instRow.board || 'CBSE',
            phone: instRow.phone || '',
            email: instRow.email || '',
            address: instRow.address || '',
            city: instRow.city || '',
            state: instRow.state || '',
            academicYear: instRow.academic_year || instRow.academicYear || '',
            logoUrl: instRow.logo_url || instRow.logoUrl || '',
            primaryColor: instRow.primary_color || instRow.primaryColor || instRow.settings?.primaryColor || '#0ea5e9',
            tagline: instRow.tagline || instRow.settings?.tagline || '',
            principalName: instRow.principalName || instRow.settings?.principalName || '',
            fontFamily: instRow.fontFamily || instRow.settings?.fontFamily || 'Outfit'
          }
        : null,
      classInfo,
      timetable,
      fees,
      progressReport: {
        exams: studentExams.map((e: any) => ({
          id: e.id,
          name: e.name,
          academicYear: e.academic_year || e.academicYear || '',
          startDate: e.start_date ? String(e.start_date).slice(0, 10) : '',
          endDate: e.end_date ? String(e.end_date).slice(0, 10) : '',
          status: e.status || 'Upcoming'
        })),
        examMarks: normalizedMarks,
        summary: {
          totalMarksObtained,
          totalMaxMarks,
          averagePercentage,
          overallGrade: normalizedMarks.length > 0 ? computeLetterGrade(averagePercentage) : 'N/A',
          subjectsCount: normalizedMarks.length,
          passedSubjects
        }
      },
      hallTickets: hallTicketRows.map((ht: any) => ({
        id: ht.id,
        examId: ht.exam_id || ht.examId,
        examName: ht.exam_name || ht.examName || examById.get(String(ht.exam_id || ht.examId))?.name || 'Examination',
        academicYear: ht.academic_year || ht.academicYear || classInfo.academicYear,
        startDate: ht.start_date ? String(ht.start_date).slice(0, 10) : '',
        endDate: ht.end_date ? String(ht.end_date).slice(0, 10) : '',
        hallTicketNo: ht.hall_ticket_no || ht.hallTicketNo || '',
        seatNumber: ht.seat_number || ht.seatNumber || '',
        examCenter: ht.exam_center || ht.examCenter || 'Campus Main Examination Hall',
        status: ht.status || 'Generated',
        generatedBy: ht.generated_by || ht.generatedBy || ''
      })),
      attendance: {
        totalDays,
        presentDays,
        absentDays,
        lateDays,
        rate: attendanceRate,
        recentRecords: attendanceRows.slice(0, 30).map((a: any) => ({
          id: a.id,
          date: a.date ? String(a.date).slice(0, 10) : '',
          status: a.status,
          punchTime: a.punch_time || a.punchTime || '',
          remarks: a.remarks || ''
        }))
      },
      homework,
      fleet,
      notifications: notifRows.map((n: any) => ({
        id: n.id,
        title: n.title,
        body: n.body || n.message || '',
        category: n.category || 'GENERAL',
        priority: n.priority || 'NORMAL',
        isRead: Boolean(n.is_read ?? n.isRead ?? false),
        actionUrl: n.action_url || n.actionUrl || '',
        createdAt: n.created_at || n.createdAt || ''
      })),
      schoolEvents
    });
  } catch (err: any) {
    console.error('[Portal API] /my-overview failed:', err?.message || err);
    res.status(503).json({ error: 'Student portal overview is temporarily unavailable.', code: 'PORTAL_UNAVAILABLE' });
  }
});

// POST /api/v1/portal/pay-fee
router.post('/pay-fee', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const body = req.body || {};
  const roleLower = String(user.role || '').trim().toLowerCase();
  const studentId = String(body.studentId || '').trim();
  const amountPaid = money(body.amountPaid ?? body.amount ?? 0);
  const paymentMode = String(body.paymentMode || 'UPI').trim() || 'UPI';
  const feeHead = String(body.feeHead || body.category || 'Tuition Fee').trim() || 'Tuition Fee';
  const paymentDate = String(body.paymentDate || new Date().toISOString().slice(0, 10)).slice(0, 10);
  const transactionRef = String(body.transactionRef || `ONL-${Date.now().toString().slice(-6)}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`).trim();
  const id = String(body.id || `pay-${crypto.randomUUID()}`);
  const receiptNo = String(body.receiptNo || `REC-ONL-${Date.now().toString().slice(-7)}`);

  if (!studentId) {
    res.status(400).json({ error: 'Student ID is required for fee payment.', code: 'STUDENT_ID_REQUIRED' });
    return;
  }
  if (!Number.isFinite(amountPaid) || amountPaid <= 0) {
    res.status(400).json({ error: 'Payment amount must be a positive number.', code: 'INVALID_PAYMENT_AMOUNT' });
    return;
  }

  try {
    const access = await resolvePortalAccess(user);
    const canAdminPay = ADMIN_PREVIEW_ROLES.has(roleLower) || roleLower === 'accountant' || roleLower === 'cashier';
    if (!canAdminPay && !['parent', 'student'].includes(roleLower)) {
      res.status(403).json({ error: 'Not authorized to submit portal fee payments.', code: 'PORTAL_PAYMENT_FORBIDDEN' });
      return;
    }
    if (!canAdminPay && !access.allowedStudentIds.includes(studentId)) {
      res.status(403).json({ error: 'Access denied to pay fees for an unlinked student.', code: 'FORBIDDEN_STUDENT_ACCESS' });
      return;
    }

    const preSummary = await getStudentFeeSummary({ institutionId: user.institutionId, studentId });
    if (!preSummary) {
      res.status(404).json({ error: 'Student record not found in this school.', code: 'STUDENT_NOT_FOUND' });
      return;
    }

    const totalFeeSnapshot = preSummary.netFee > 0 ? preSummary.netFee : Math.max(amountPaid, preSummary.alreadyPaid + amountPaid);
    const computedRemaining = Math.max(0, money(totalFeeSnapshot - (preSummary.alreadyPaid + amountPaid)));
    let afterSummary = preSummary;
    let newPayment: any = null;

    if (db.engine === 'PostgreSQL') {
      await db.withTransaction(async (client: any) => {
        const stuRows = (
          await client.query(
            `SELECT id, first_name, last_name, admission_no, class_grade FROM students WHERE id = $1 AND institution_id = $2 AND COALESCE(is_deleted, FALSE) = FALSE FOR UPDATE`,
            [studentId, user.institutionId]
          )
        ).rows;
        if (!stuRows.length) {
          const err: any = new Error('Student not found in this school.');
          err.code = 'STUDENT_NOT_FOUND';
          throw err;
        }
        const stu = stuRows[0];
        const sName = `${stu.first_name || ''} ${stu.last_name || ''}`.trim() || preSummary.studentName;
        const admNo = stu.admission_no || preSummary.admissionNo;
        const cls = stu.class_grade || preSummary.classGrade;

        const replay = await client.query(
          `SELECT * FROM fee_payments WHERE institution_id = $1 AND (id = $2 OR receipt_no = $3 OR ($4 <> '' AND transaction_ref = $4)) LIMIT 1 FOR UPDATE`,
          [user.institutionId, id, receiptNo, transactionRef]
        );
        if (replay.rows.length) {
          newPayment = replay.rows[0];
          return;
        }

        const inserted = await client.query(
          `INSERT INTO fee_payments (
             id, institution_id, receipt_no, student_id, student_name, admission_no, class_grade,
             fee_head, category, total_fee, amount_paid, due_amount, payment_mode, payment_date,
             transaction_ref, fee_heads_breakdown, collected_by, status, is_cancelled, version, created_at, updated_at
           ) VALUES (
             $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16::jsonb, $17, 'PAID', FALSE, 1, NOW(), NOW()
           ) RETURNING *`,
          [
            id, user.institutionId, receiptNo, studentId, sName, admNo, cls,
            feeHead, feeHead, totalFeeSnapshot, amountPaid, computedRemaining, paymentMode, paymentDate,
            transactionRef, JSON.stringify([{ head: feeHead, amount: amountPaid }]), user.fullName || user.username || 'Portal Online'
          ]
        );
        newPayment = inserted.rows[0];

        // Allocate against oldest open invoices
        let left = amountPaid;
        const openInvoices = await client.query(
          `SELECT i.id, i.invoice_number,
             GREATEST(i.total_amount - COALESCE((SELECT SUM(pa.allocated_amount) FROM payment_allocations pa WHERE pa.institution_id = i.institution_id AND pa.invoice_id = i.id), 0), 0)::numeric(14,2) AS balance_due
           FROM fee_invoices i
           WHERE i.institution_id = $1 AND i.student_id = $2 AND i.status NOT IN ('CANCELLED', 'VOID')
             AND GREATEST(i.total_amount - COALESCE((SELECT SUM(pa.allocated_amount) FROM payment_allocations pa WHERE pa.institution_id = i.institution_id AND pa.invoice_id = i.id), 0), 0) > 0
           ORDER BY i.issue_date ASC, i.created_at ASC FOR UPDATE OF i`,
          [user.institutionId, studentId]
        );
        for (const inv of openInvoices.rows) {
          if (left <= 0) break;
          const allocAmt = Math.min(left, Number(inv.balance_due || 0));
          if (allocAmt <= 0) continue;
          const allocId = `alloc-${crypto.randomUUID()}`;
          await client.query(
            `INSERT INTO payment_allocations (id, institution_id, payment_id, invoice_id, allocated_amount) VALUES ($1,$2,$3,$4,$5)`,
            [allocId, user.institutionId, id, inv.id, allocAmt]
          );
          await client.query(
            `INSERT INTO financial_ledger (id,institution_id,entry_type,source_type,source_id,debit_amount,credit_amount,entry_date,reference_number,description,created_by)
             VALUES ($1,$2,'FEE_PAYMENT_ALLOCATED','PAYMENT_ALLOCATION',$3,0,$4,$5,$6,$7,$8)`,
            [`ledger-${crypto.randomUUID()}`, user.institutionId, allocId, allocAmt, paymentDate, receiptNo, `Portal payment ${receiptNo} allocated to ${inv.invoice_number}`, user.id]
          );
          left = money(left - allocAmt);
        }

        afterSummary = (await getStudentFeeSummary({ institutionId: user.institutionId, studentId, pgClient: client }))!;
        await client.query(
          `UPDATE students SET fee_balance = $1, updated_at = NOW() WHERE id = $2 AND institution_id = $3`,
          [afterSummary.remainingBalance, studentId, user.institutionId]
        );
        await client.query(
          `UPDATE fee_invoices SET status = CASE WHEN $1 <= 0 THEN 'PAID' ELSE 'PARTIALLY_PAID' END, updated_at = CURRENT_TIMESTAMP
            WHERE id = $2 AND institution_id = $3`,
          [afterSummary.remainingBalance, `inv-assign-${studentId}`, user.institutionId]
        ).catch(() => {});
        await client.query(
          `INSERT INTO audit_logs (id, institution_id, action, category, actor_id, actor_name, actor_role, details, timestamp)
           VALUES ($1, $2, 'PORTAL_FEE_PAYMENT', 'FINANCE', $3, $4, $5, $6, NOW())`,
          [
            `audit-${crypto.randomUUID()}`, user.institutionId, user.id, user.fullName || user.username, user.role,
            `Portal online fee payment ₹${amountPaid} for ${sName} (${admNo}) Receipt #${receiptNo}. Remaining Balance: ₹${afterSummary.remainingBalance}`
          ]
        );
      }, user.institutionId);
    } else {
      const state = LocalPersistence.readState();
      state.fee_payments = state.fee_payments || [];
      const stu = (state.students || []).find(
        (s: any) => String(s.id) === studentId && String(s.institution_id || s.institutionId) === String(user.institutionId) && !s.is_deleted
      );
      if (!stu) {
        res.status(404).json({ error: 'Student not found in this school.', code: 'STUDENT_NOT_FOUND' });
        return;
      }
      newPayment = {
        id,
        institution_id: user.institutionId,
        receipt_no: receiptNo,
        student_id: studentId,
        student_name: preSummary.studentName,
        admission_no: preSummary.admissionNo,
        class_grade: preSummary.classGrade,
        fee_head: feeHead,
        category: feeHead,
        total_fee: totalFeeSnapshot,
        amount_paid: amountPaid,
        due_amount: computedRemaining,
        payment_mode: paymentMode,
        payment_date: paymentDate,
        transaction_ref: transactionRef,
        fee_heads_breakdown: [{ head: feeHead, amount: amountPaid }],
        collected_by: user.fullName || user.username || 'Portal Online',
        status: 'PAID',
        is_cancelled: false,
        version: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      };
      state.fee_payments.push(newPayment);
      LocalPersistence.writeState(state);

      afterSummary = (await getStudentFeeSummary({ institutionId: user.institutionId, studentId }))!;
      newPayment.due_amount = afterSummary.remainingBalance;
      stu.fee_balance = afterSummary.remainingBalance;
      stu.feeBalance = afterSummary.remainingBalance;
      const assignInv = (state.fee_invoices || []).find(
        (inv: any) => String(inv.id) === `inv-assign-${studentId}` && String(inv.institution_id) === String(user.institutionId)
      );
      if (assignInv) {
        assignInv.status = afterSummary.remainingBalance <= 0 && afterSummary.netFee > 0 ? 'PAID' : 'PARTIALLY_PAID';
        assignInv.updated_at = new Date().toISOString();
      }
      state.audit_logs = state.audit_logs || [];
      state.audit_logs.unshift({
        id: `audit-${crypto.randomUUID()}`,
        institution_id: user.institutionId,
        action: 'PORTAL_FEE_PAYMENT',
        category: 'FINANCE',
        actor_id: user.id,
        actor_name: user.fullName || user.username,
        actor_role: user.role,
        details: `Portal online fee payment ₹${amountPaid} for ${preSummary.studentName} (${preSummary.admissionNo}) Receipt #${receiptNo}. Remaining Balance: ₹${afterSummary.remainingBalance}`,
        timestamp: new Date().toISOString()
      });
      LocalPersistence.writeState(state);
    }

    const notificationResult = await notifyParentAndStudentOnFeePayment({
      institutionId: user.institutionId,
      studentId,
      payment: { id, receiptNo, amountPaid, paymentMode, paymentDate },
      feeSummary: afterSummary
    });

    broadcastSyncEvent(user.institutionId, {
      type: 'RECORD_COMMITTED',
      entityType: 'fee_payment',
      recordId: id,
      action: 'CREATE',
      version: 1,
      details: `Portal fee payment ₹${amountPaid} Receipt #${receiptNo}`,
      actorId: user.id,
      actorName: user.fullName || user.username
    });

    res.status(201).json({
      success: true,
      payment: newPayment,
      feeSummary: afterSummary,
      notificationResult
    });
  } catch (err: any) {
    console.error('[Portal API] /pay-fee failed:', err?.message || err);
    res.status(503).json({ error: err?.message || 'Portal fee payment failed.', code: err?.code || 'PORTAL_PAYMENT_FAILED' });
  }
});

export default router;
