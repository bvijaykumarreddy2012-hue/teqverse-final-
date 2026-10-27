import crypto from 'crypto';
import { db } from '../db/connection';
import { createInAppNotification } from '../routes/serviceRequestRoutes';

export interface AttendanceDefaulter {
  studentId: string;
  studentName: string;
  admissionNo: string;
  classGrade: string;
  section: string;
  totalDays: number;
  presentDays: number;
  absentDays: number;
  percentage: number;
  shortfallDays: number;
  parentName?: string;
  parentPhone?: string;
  lastRecordedDate?: string;
}

export interface EvaluationResult {
  defaulters: AttendanceDefaulter[];
  totalStudentsEvaluated: number;
  newAlertsIssued: number;
  evaluatedAt: string;
}

/**
 * Calculates student attendance across the current term/month and identifies
 * any scholar whose attendance percentage has fallen below the 75% statutory threshold.
 */
export async function getAttendanceDefaulters(
  institutionId: string,
  minWorkingDays: number = 3
): Promise<AttendanceDefaulter[]> {
  const defaulters: AttendanceDefaulter[] = [];

  if (db.engine === 'PostgreSQL') {
    try {
      // Query aggregated student attendance from PostgreSQL
      const query = `
        WITH student_metrics AS (
          SELECT 
            sa.student_id,
            sa.student_name,
            sa.class_grade,
            sa.section,
            COUNT(sa.id)::int AS total_days,
            SUM(CASE 
              WHEN UPPER(sa.status) IN ('PRESENT') THEN 1 
              WHEN UPPER(sa.status) IN ('LATE', 'HALF_DAY', 'HALF DAY') THEN 0.5 
              ELSE 0 
            END)::float AS present_days,
            SUM(CASE 
              WHEN UPPER(sa.status) IN ('ABSENT') THEN 1 
              ELSE 0 
            END)::int AS absent_days,
            MAX(sa.date)::text AS last_date
          FROM student_attendance sa
          WHERE sa.institution_id = $1
          GROUP BY sa.student_id, sa.student_name, sa.class_grade, sa.section
        )
        SELECT 
          sm.*,
          s.admission_no,
          s.parent_name,
          s.parent_phone,
          s.father_phone,
          s.emergency_contact
        FROM student_metrics sm
        LEFT JOIN students s ON s.id = sm.student_id AND s.institution_id = $1
        WHERE sm.total_days >= $2
        ORDER BY sm.class_grade ASC, sm.section ASC, sm.student_name ASC
      `;

      const rows = await db.query(query, [institutionId, minWorkingDays]);

      for (const row of rows) {
        const total = Number(row.total_days) || 0;
        const present = Number(row.present_days) || 0;
        const absent = Number(row.absent_days) || 0;
        const pct = total > 0 ? Math.round((present / total) * 1000) / 10 : 0;

        if (pct < 75.0) {
          // Formula: (present + x) / (total + x) >= 0.75 => x = ceil(3 * total - 4 * present)
          const needed = Math.max(1, Math.ceil(3 * total - 4 * present));
          defaulters.push({
            studentId: row.student_id,
            studentName: row.student_name || 'Scholar',
            admissionNo: row.admission_no || '',
            classGrade: row.class_grade || '',
            section: row.section || 'A',
            totalDays: total,
            presentDays: present,
            absentDays: absent,
            percentage: pct,
            shortfallDays: needed,
            parentName: row.parent_name || 'Guardian',
            parentPhone: row.parent_phone || row.father_phone || row.emergency_contact || '',
            lastRecordedDate: row.last_date || ''
          });
        }
      }
      return defaulters;
    } catch (err: any) {
      console.error('[AttendanceAlertService] PostgreSQL query error:', err.message);
      // Fallback to local state evaluation below
    }
  }

  // Local state / SQLite fallback
  const state = db.getLocalState();
  const records = (state.student_attendance || []).filter(
    (a: any) => (a.institution_id || a.institutionId) === institutionId
  );
  const students = (state.students || []).filter(
    (s: any) => (s.institution_id || s.institutionId) === institutionId
  );
  const studentMap = new Map<string, any>(students.map((s: any) => [s.id, s]));

  const grouped = new Map<string, { total: number; present: number; absent: number; name: string; class: string; sec: string; lastDate: string }>();

  for (const r of records) {
    const sid = r.student_id || r.studentId;
    if (!sid) continue;

    if (!grouped.has(sid)) {
      grouped.set(sid, {
        total: 0,
        present: 0,
        absent: 0,
        name: r.student_name || r.studentName || 'Scholar',
        class: r.class_grade || r.classGrade || '',
        sec: r.section || 'A',
        lastDate: r.date || ''
      });
    }

    const g = grouped.get(sid)!;
    g.total += 1;
    const st = String(r.status || '').toUpperCase();
    if (st === 'PRESENT') {
      g.present += 1;
    } else if (st === 'LATE' || st === 'HALF_DAY' || st === 'HALF DAY') {
      g.present += 0.5;
    } else {
      g.absent += 1;
    }
    if (r.date && (!g.lastDate || r.date > g.lastDate)) {
      g.lastDate = r.date;
    }
  }

  for (const [sid, g] of grouped.entries()) {
    if (g.total >= minWorkingDays) {
      const pct = Math.round((g.present / g.total) * 1000) / 10;
      if (pct < 75.0) {
        const student = studentMap.get(sid) || {};
        const needed = Math.max(1, Math.ceil(3 * g.total - 4 * g.present));
        defaulters.push({
          studentId: sid,
          studentName: student.name || `${student.firstName || ''} ${student.lastName || ''}`.trim() || g.name,
          admissionNo: student.admissionNo || student.admission_no || '',
          classGrade: student.classGrade || student.class_grade || g.class,
          section: student.section || g.sec,
          totalDays: g.total,
          presentDays: g.present,
          absentDays: g.absent,
          percentage: pct,
          shortfallDays: needed,
          parentName: student.parentName || student.fatherName || 'Guardian',
          parentPhone: student.parentPhone || student.fatherPhone || student.emergencyContact || '',
          lastRecordedDate: g.lastDate
        });
      }
    }
  }

  return defaulters;
}

/**
 * Evaluates attendance across all institutions or a specific institution,
 * generating in-app notifications for administrators and returning metrics.
 */
export async function evaluateAttendanceAlerts(
  targetInstitutionId?: string
): Promise<EvaluationResult> {
  const result: EvaluationResult = {
    defaulters: [],
    totalStudentsEvaluated: 0,
    newAlertsIssued: 0,
    evaluatedAt: new Date().toISOString()
  };

  // Determine institutions to evaluate
  let institutions: string[] = [];
  if (targetInstitutionId) {
    institutions = [targetInstitutionId];
  } else if (db.engine === 'PostgreSQL') {
    try {
      const instRows = await db.query('SELECT id FROM institutions');
      institutions = instRows.map(r => r.id);
    } catch {
      institutions = ['inst-default'];
    }
  } else {
    institutions = ['inst-default'];
  }

  if (institutions.length === 0) institutions = ['inst-default'];

  for (const instId of institutions) {
    const defaulters = await getAttendanceDefaulters(instId, 3);
    result.defaulters.push(...defaulters);
    result.totalStudentsEvaluated += defaulters.length;

    // Find admin users for this institution to notify
    let adminUserIds: { id: string; role: string }[] = [];
    if (db.engine === 'PostgreSQL') {
      try {
        const admins = await db.query(
          `SELECT id, role FROM users 
           WHERE institution_id = $1 
             AND role IN ('Super Admin', 'School Admin', 'Principal', 'Admin')
             AND is_locked = false`,
          [instId]
        );
        adminUserIds = admins.map(a => ({ id: a.id, role: a.role }));
      } catch (err: any) {
        console.error('[AttendanceAlertService] Failed fetching admin users:', err.message);
      }
    } else {
      const state = db.getLocalState();
      const admins = (state.users || []).filter(
        (u: any) =>
          (u.institution_id || u.institutionId) === instId &&
          ['Super Admin', 'School Admin', 'Principal', 'Admin'].includes(u.role)
      );
      adminUserIds = admins.map((a: any) => ({ id: a.id, role: a.role }));
    }

    if (adminUserIds.length === 0) {
      // Default placeholder admin ID for single-admin offline mode
      adminUserIds = [{ id: 'usr-admin-default', role: 'School Admin' }];
    }

    // Process each defaulter with 24h deduplication
    for (const d of defaulters) {
      // Check if alert already sent in the last 24 hours
      let alreadyAlerted = false;
      const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);

      if (db.engine === 'PostgreSQL') {
        try {
          const recent = await db.query(
            `SELECT id FROM in_app_notifications 
             WHERE institution_id = $1 
               AND category = 'ATTENDANCE_DEFICIT'
               AND (data_payload->>'studentId' = $2 OR title LIKE $3)
               AND created_at >= $4
             LIMIT 1`,
            [instId, d.studentId, `%${d.studentName}%`, oneDayAgo]
          );
          if (recent.length > 0) {
            alreadyAlerted = true;
          }
        } catch {
          // If check fails, avoid duplicate spam by treating as alerted if error
        }
      } else {
        const state = db.getLocalState();
        const recent = (state.notifications || []).find(
          (n: any) =>
            (n.institution_id || n.institutionId) === instId &&
            n.category === 'ATTENDANCE_DEFICIT' &&
            (n.data_payload?.studentId === d.studentId || n.title?.includes(d.studentName)) &&
            new Date(n.created_at) >= oneDayAgo
        );
        if (recent) alreadyAlerted = true;
      }

      if (!alreadyAlerted) {
        // Dispatch notification to primary administrative roles
        for (const admin of adminUserIds) {
          try {
            await createInAppNotification({
              institutionId: instId,
              recipientUserId: admin.id,
              recipientRole: admin.role,
              title: `⚠️ Attendance Deficit (<75%): ${d.studentName} (${d.classGrade}-${d.section})`,
              body: `Term attendance is ${d.percentage}% (${d.presentDays}/${d.totalDays} days). Scholar requires ${d.shortfallDays} consecutive present days to achieve the 75% CBSE/State norm. Parent phone: ${d.parentPhone || 'Not on file'}.`,
              category: 'ATTENDANCE_DEFICIT',
              priority: 'HIGH',
              actionUrl: `/attendance?classGrade=${encodeURIComponent(d.classGrade)}&section=${encodeURIComponent(d.section)}`,
              dataPayload: {
                studentId: d.studentId,
                studentName: d.studentName,
                admissionNo: d.admissionNo,
                classGrade: d.classGrade,
                section: d.section,
                percentage: d.percentage,
                totalDays: d.totalDays,
                presentDays: d.presentDays,
                absentDays: d.absentDays,
                shortfallDays: d.shortfallDays,
                parentPhone: d.parentPhone
              }
            });
            result.newAlertsIssued += 1;
          } catch (notifErr: any) {
            console.warn('[AttendanceAlertService] Failed creating alert notification:', notifErr.message);
          }
        }
      }
    }
  }

  return result;
}
