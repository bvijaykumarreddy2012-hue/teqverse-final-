import { db } from '../db/connection';
import { createInAppNotification } from '../routes/serviceRequestRoutes';

export interface PendingFeeReminderResult {
  studentsEvaluated: number;
  recipientsNotified: number;
  duplicatesSkipped: number;
  evaluatedAt: string;
}

/**
 * Sends one outstanding-fee reminder per student/recipient per school-local day.
 * Uses the current fee balance as the authoritative signal; it does not invent
 * fee due dates or send reminders for students with a zero balance.
 */
export async function evaluatePendingFeeReminders(
  targetInstitutionId?: string
): Promise<PendingFeeReminderResult> {
  const result: PendingFeeReminderResult = {
    studentsEvaluated: 0,
    recipientsNotified: 0,
    duplicatesSkipped: 0,
    evaluatedAt: new Date().toISOString()
  };

  const dateKey = new Date().toISOString().slice(0, 10);
  let institutions: string[] = [];
  if (targetInstitutionId) {
    institutions = [targetInstitutionId];
  } else if (db.engine === 'PostgreSQL') {
    const rows = await db.query('SELECT id FROM institutions');
    institutions = rows.map((row: any) => String(row.id));
  } else {
    const state = db.getLocalState();
    institutions = Array.from(new Set((state.students || [])
      .map((student: any) => String(student.institution_id || student.institutionId || ''))
      .filter(Boolean)));
  }

  for (const institutionId of institutions) {
    let students: any[] = [];
    if (db.engine === 'PostgreSQL') {
      students = await db.query(
        `SELECT id, first_name, last_name, class_grade, section, fee_balance
         FROM students
         WHERE institution_id = $1
           AND COALESCE(is_deleted, FALSE) = FALSE
           AND LOWER(COALESCE(status, 'active')) NOT IN ('inactive', 'deleted', 'withdrawn')
           AND COALESCE(fee_balance, 0) > 0
         ORDER BY class_grade, section, first_name`,
        [institutionId]
      );
    } else {
      students = (db.getLocalState().students || []).filter((student: any) =>
        String(student.institution_id || student.institutionId) === institutionId &&
        student.is_deleted !== true && student.isDeleted !== true &&
        !['inactive', 'deleted', 'withdrawn'].includes(String(student.status || 'active').toLowerCase()) &&
        Number(student.fee_balance ?? student.feeBalance ?? 0) > 0
      );
    }

    for (const student of students) {
      result.studentsEvaluated += 1;
      const studentId = String(student.id);
      const studentName = [
        student.first_name || student.firstName,
        student.last_name || student.lastName
      ].filter(Boolean).join(' ') || 'Student';
      const balance = Number(student.fee_balance ?? student.feeBalance ?? 0);
      let recipients: Array<{ id: string; role: string }> = [];

      if (db.engine === 'PostgreSQL') {
        recipients = await db.query(
          `SELECT id, role FROM users
           WHERE institution_id = $1 AND is_active = TRUE
             AND (
               (role = 'Parent' AND (linked_entity_id = $2 OR linked_student_ids ? $2))
               OR (role = 'Student' AND (student_id = $2 OR linked_entity_id = $2))
             )`,
          [institutionId, studentId]
        );
      } else {
        recipients = (db.getLocalState().users || []).filter((candidate: any) => {
          const linked = String(candidate.student_id || candidate.studentId || candidate.linked_entity_id || candidate.linkedEntityId || '');
          const linkedMany = candidate.linked_student_ids || candidate.linkedStudentIds || [];
          return String(candidate.institution_id || candidate.institutionId) === institutionId &&
            candidate.is_active !== false && candidate.isActive !== false &&
            ((candidate.role === 'Parent' && (linked === studentId || linkedMany.includes(studentId))) ||
             (candidate.role === 'Student' && linked === studentId));
        }).map((candidate: any) => ({ id: candidate.id, role: candidate.role }));
      }

      const reminderKey = `pending-fee:${studentId}:${dateKey}`;
      for (const recipient of recipients) {
        let duplicate = false;
        if (db.engine === 'PostgreSQL') {
          const prior = await db.query(
            `SELECT id FROM in_app_notifications
             WHERE institution_id = $1 AND recipient_user_id = $2
               AND category = 'FEES'
               AND data_payload->>'reminderKey' = $3
             LIMIT 1`,
            [institutionId, recipient.id, reminderKey]
          );
          duplicate = prior.length > 0;
        } else {
          duplicate = (db.getLocalState().notifications || []).some((notification: any) =>
            String(notification.institution_id || notification.institutionId) === institutionId &&
            String(notification.recipient_user_id || notification.recipientUserId) === String(recipient.id) &&
            notification.category === 'FEES' &&
            (notification.data_payload || notification.dataPayload || {}).reminderKey === reminderKey
          );
        }

        if (duplicate) {
          result.duplicatesSkipped += 1;
          continue;
        }

        await createInAppNotification({
          institutionId,
          recipientUserId: recipient.id,
          recipientRole: recipient.role,
          title: `Pending Fee Reminder: ${studentName}`,
          body: `Outstanding school fee balance for ${studentName} (${student.class_grade || student.classGrade || ''}-${student.section || 'A'}) is ₹${balance.toLocaleString('en-IN')}. Please contact the school accounts office for payment details.`,
          category: 'FEES',
          priority: 'HIGH',
          actionUrl: '/fees',
          dataPayload: {
            type: 'PENDING_FEE_REMINDER',
            studentId,
            studentName,
            classGrade: student.class_grade || student.classGrade || '',
            section: student.section || 'A',
            feeBalance: balance,
            reminderDate: dateKey,
            reminderKey
          }
        });
        result.recipientsNotified += 1;
      }
    }
  }

  return result;
}
