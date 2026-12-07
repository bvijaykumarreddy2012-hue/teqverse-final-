import { Router, Response } from 'express';
import crypto from 'crypto';
import { db } from '../db/connection';
import { AuthenticatedRequest, authenticateToken } from '../middleware/auth';
import { createInAppNotification } from './serviceRequestRoutes';

const router = Router();
// This router is mounted directly at /api/v1/learning; authenticate every endpoint here.
router.use(authenticateToken);
const EDIT_ROLES = new Set(['super admin','school admin','admin','principal','vice principal','academic coordinator','teacher','class teacher']);
let ready: Promise<void> | null = null;

async function ensureSchema() {
  if (db.engine !== 'PostgreSQL') throw new Error('Learning Hub requires PostgreSQL.');
  if (!ready) ready = db.query(`
    CREATE TABLE IF NOT EXISTS learning_courses (
      id VARCHAR(64) PRIMARY KEY, institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
      title VARCHAR(200) NOT NULL, description TEXT NOT NULL DEFAULT '', subject VARCHAR(120), class_grade VARCHAR(80),
      cover_url TEXT, visibility VARCHAR(20) NOT NULL DEFAULT 'INTERNAL', status VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
      created_by VARCHAR(64) NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), archived_at TIMESTAMPTZ
    );
    CREATE INDEX IF NOT EXISTS idx_learning_courses_tenant ON learning_courses(institution_id,status);
    CREATE TABLE IF NOT EXISTS learning_batches (
      id VARCHAR(64) PRIMARY KEY, institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
      course_id VARCHAR(64) REFERENCES learning_courses(id) ON DELETE SET NULL, name VARCHAR(160) NOT NULL,
      class_grade VARCHAR(80), section VARCHAR(40), start_date DATE, end_date DATE,
      status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE', created_by VARCHAR(64) NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_learning_batches_tenant ON learning_batches(institution_id,status);
    CREATE TABLE IF NOT EXISTS learning_lessons (
      id VARCHAR(64) PRIMARY KEY, institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
      course_id VARCHAR(64) NOT NULL REFERENCES learning_courses(id) ON DELETE CASCADE, title VARCHAR(200) NOT NULL,
      description TEXT NOT NULL DEFAULT '', lesson_type VARCHAR(24) NOT NULL DEFAULT 'NOTE', content_url TEXT,
      content_text TEXT, duration_minutes INTEGER, sort_order INTEGER NOT NULL DEFAULT 0,
      is_published BOOLEAN NOT NULL DEFAULT FALSE, created_by VARCHAR(64) NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS learning_enrollments (
      id VARCHAR(64) PRIMARY KEY, institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
      batch_id VARCHAR(64) NOT NULL REFERENCES learning_batches(id) ON DELETE CASCADE, student_id VARCHAR(64) NOT NULL,
      enrolled_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
      UNIQUE(institution_id,batch_id,student_id)
    );
    CREATE TABLE IF NOT EXISTS learning_assignments (
      id VARCHAR(64) PRIMARY KEY, institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
      course_id VARCHAR(64) REFERENCES learning_courses(id) ON DELETE SET NULL,
      batch_id VARCHAR(64) REFERENCES learning_batches(id) ON DELETE SET NULL, title VARCHAR(200) NOT NULL,
      instructions TEXT NOT NULL DEFAULT '', due_at TIMESTAMPTZ, max_marks NUMERIC(10,2) NOT NULL DEFAULT 100,
      attachment_url TEXT, status VARCHAR(20) NOT NULL DEFAULT 'PUBLISHED', created_by VARCHAR(64) NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS learning_submissions (
      id VARCHAR(64) PRIMARY KEY, institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
      assignment_id VARCHAR(64) NOT NULL REFERENCES learning_assignments(id) ON DELETE CASCADE,
      student_id VARCHAR(64) NOT NULL, answer_text TEXT NOT NULL DEFAULT '', attachment_url TEXT,
      submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), marks_awarded NUMERIC(10,2), teacher_feedback TEXT,
      graded_by VARCHAR(64), graded_at TIMESTAMPTZ, status VARCHAR(20) NOT NULL DEFAULT 'SUBMITTED',
      UNIQUE(institution_id,assignment_id,student_id)
    );
    CREATE TABLE IF NOT EXISTS learning_tests (
      id VARCHAR(64) PRIMARY KEY, institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
      course_id VARCHAR(64) REFERENCES learning_courses(id) ON DELETE SET NULL,
      batch_id VARCHAR(64) REFERENCES learning_batches(id) ON DELETE SET NULL, title VARCHAR(200) NOT NULL,
      instructions TEXT NOT NULL DEFAULT '', duration_minutes INTEGER NOT NULL DEFAULT 30,
      total_marks NUMERIC(10,2) NOT NULL DEFAULT 0, starts_at TIMESTAMPTZ, ends_at TIMESTAMPTZ,
      questions JSONB NOT NULL DEFAULT '[]'::jsonb, status VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
      created_by VARCHAR(64) NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS learning_test_attempts (
      id VARCHAR(64) PRIMARY KEY, institution_id VARCHAR(64) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
      test_id VARCHAR(64) NOT NULL REFERENCES learning_tests(id) ON DELETE CASCADE,
      student_id VARCHAR(64) NOT NULL, answers JSONB NOT NULL DEFAULT '{}'::jsonb, score NUMERIC(10,2),
      started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), submitted_at TIMESTAMPTZ,
      status VARCHAR(20) NOT NULL DEFAULT 'IN_PROGRESS', UNIQUE(institution_id,test_id,student_id)
    );
  `).then(()=>undefined).catch(e=>{ready=null;throw e;});
  await ready;
}
const tenant=(req:AuthenticatedRequest)=>String(req.user?.institutionId||'');
const actor=(req:AuthenticatedRequest)=>String(req.user?.id||'');
const normalizedRole=(req:AuthenticatedRequest)=>String(req.user?.role||'').trim().toLowerCase();
const canEdit=(req:AuthenticatedRequest)=>EDIT_ROLES.has(normalizedRole(req));
const makeId=()=>crypto.randomUUID();
const textValue=(v:unknown,max=200)=>typeof v==='string'&&v.trim().length>0&&v.trim().length<=max?v.trim():null;
const error=(res:Response,status:number,message:string)=>res.status(status).json({success:false,error:message});
const isLearner=(req:AuthenticatedRequest)=>['student','parent'].includes(normalizedRole(req));

/**
 * Resolve active student and guardian login accounts for a tenant-scoped list
 * of student profile IDs. No role-wide broadcast is used for learner alerts.
 */
async function notifyLinkedLearners(params: {
  studentIds: string[];
  title: string;
  body: string;
  category: string;
  actionUrl: string;
  dataPayload: Record<string, unknown>;
  institutionId: string;
}): Promise<void> {
  const studentIds = Array.from(new Set(params.studentIds.map(String).filter(Boolean)));
  if (!studentIds.length) return;
  const recipients = await db.query(`SELECT DISTINCT u.id, u.role
    FROM users u
    WHERE u.institution_id = $1
      AND COALESCE(u.is_active, TRUE) = TRUE
      AND COALESCE(u.is_locked, FALSE) = FALSE
      AND LOWER(COALESCE(u.status, 'active')) NOT IN ('inactive','suspended','deactivated','locked')
      AND LOWER(u.role) IN ('student','parent')
      AND EXISTS (
        SELECT 1 FROM students s
        WHERE s.institution_id = u.institution_id
          AND s.id = ANY($2::text[])
          AND COALESCE(s.is_deleted,FALSE)=FALSE
          AND (
            u.student_id IN (s.id, s.student_id)
            OR u.linked_entity_id IN (s.id, s.student_id)
            OR COALESCE(u.linked_student_ids,'[]'::jsonb) @> jsonb_build_array(s.id)
            OR (s.student_id IS NOT NULL AND COALESCE(u.linked_student_ids,'[]'::jsonb) @> jsonb_build_array(s.student_id))
          )
      )`, [params.institutionId, studentIds]);
  for (const recipient of recipients) {
    try {
      await createInAppNotification({
        institutionId: params.institutionId,
        recipientUserId: String(recipient.id),
        recipientRole: String(recipient.role),
        title: params.title,
        body: params.body,
        category: params.category,
        actionUrl: params.actionUrl,
        dataPayload: params.dataPayload
      });
    } catch (notificationError: any) {
      console.warn('[LearningHub] Learner notification could not be persisted:', notificationError?.message || notificationError);
    }
  }
}

/**
 * Resolve only student profiles explicitly linked to the authenticated account.
 * The lookup is tenant-scoped and supports the single-student legacy fields plus
 * the multi-child linked_student_ids JSON array used by parent accounts.
 */
async function linkedStudentIds(req:AuthenticatedRequest):Promise<string[]> {
  const rows=await db.query(`SELECT DISTINCT s.id
    FROM students s
    JOIN users u ON u.id=$1 AND u.institution_id=$2
    WHERE s.institution_id=$2 AND COALESCE(s.is_deleted,FALSE)=FALSE
      AND (
        u.student_id=s.id OR u.student_id=s.student_id
        OR u.linked_entity_id=s.id OR u.linked_entity_id=s.student_id
        OR COALESCE(u.linked_student_ids,'[]'::jsonb) @> jsonb_build_array(s.id)
        OR (s.student_id IS NOT NULL AND COALESCE(u.linked_student_ids,'[]'::jsonb) @> jsonb_build_array(s.student_id))
      )
    ORDER BY s.id`,[actor(req),tenant(req)]);
  return rows.map((row:any)=>String(row.id)).filter(Boolean);
}

router.use(async (_req,res,next)=>{
  try { await ensureSchema(); next(); }
  catch(e:any) { console.error('[LearningHub] unavailable:',e.message); res.status(503).json({success:false,code:'LEARNING_DATABASE_UNAVAILABLE',error:'Learning Hub database is unavailable.'}); }
});

router.get('/overview',async(req:AuthenticatedRequest,res:Response)=>{
  try {
    const learner=isLearner(req), studentIds=learner?await linkedStudentIds(req):[];
    const [row]=await db.query(`SELECT
      (SELECT COUNT(*)::int FROM learning_courses c WHERE c.institution_id=$1 AND c.archived_at IS NULL
        AND (NOT $2 OR EXISTS (SELECT 1 FROM learning_batches b JOIN learning_enrollments e
          ON e.institution_id=b.institution_id AND e.batch_id=b.id
          WHERE b.institution_id=c.institution_id AND b.course_id=c.id AND b.status='ACTIVE'
            AND e.status='ACTIVE' AND e.student_id=ANY($3::text[])))) courses,
      (SELECT COUNT(*)::int FROM learning_batches b WHERE b.institution_id=$1 AND b.status='ACTIVE'
        AND (NOT $2 OR EXISTS (SELECT 1 FROM learning_enrollments e WHERE e.institution_id=b.institution_id
          AND e.batch_id=b.id AND e.status='ACTIVE' AND e.student_id=ANY($3::text[])))) batches,
      (SELECT COUNT(*)::int FROM learning_assignments a WHERE a.institution_id=$1 AND a.status='PUBLISHED'
        AND (NOT $2 OR EXISTS (SELECT 1 FROM learning_batches b JOIN learning_enrollments e
          ON e.institution_id=b.institution_id AND e.batch_id=b.id
          WHERE b.institution_id=a.institution_id AND b.status='ACTIVE' AND e.status='ACTIVE'
            AND e.student_id=ANY($3::text[]) AND (b.id=a.batch_id OR (a.batch_id IS NULL AND a.course_id IS NOT NULL AND b.course_id=a.course_id))))) assignments,
      (SELECT COUNT(*)::int FROM learning_tests t WHERE t.institution_id=$1 AND t.status='PUBLISHED'
        AND (NOT $2 OR EXISTS (SELECT 1 FROM learning_batches b JOIN learning_enrollments e
          ON e.institution_id=b.institution_id AND e.batch_id=b.id
          WHERE b.institution_id=t.institution_id AND b.status='ACTIVE' AND e.status='ACTIVE'
            AND e.student_id=ANY($3::text[]) AND (b.id=t.batch_id OR (t.batch_id IS NULL AND t.course_id IS NOT NULL AND b.course_id=t.course_id))))) tests,
      (SELECT COUNT(*)::int FROM learning_submissions WHERE institution_id=$1
        AND (NOT $2 OR student_id=ANY($3::text[]))) submissions`,[tenant(req),learner,studentIds]);
    res.json({success:true,overview:row});
  } catch { error(res,500,'Unable to load Learning Hub overview.'); }
});

router.get('/courses',async(req:AuthenticatedRequest,res:Response)=>{
  try {
    const learner=isLearner(req), studentIds=learner?await linkedStudentIds(req):[];
    const courses=await db.query(`SELECT c.*,
      (SELECT COUNT(*)::int FROM learning_lessons l WHERE l.institution_id=c.institution_id AND l.course_id=c.id AND (l.is_published=TRUE OR $2=FALSE)) lesson_count
      FROM learning_courses c WHERE c.institution_id=$1 AND c.archived_at IS NULL
        AND (NOT $2 OR EXISTS (SELECT 1 FROM learning_batches b JOIN learning_enrollments e
          ON e.institution_id=b.institution_id AND e.batch_id=b.id
          WHERE b.institution_id=c.institution_id AND b.course_id=c.id AND b.status='ACTIVE'
            AND e.status='ACTIVE' AND e.student_id=ANY($3::text[])))
      ORDER BY c.updated_at DESC LIMIT 200`,[tenant(req),learner,studentIds]);
    res.json({success:true,courses});
  } catch { error(res,500,'Unable to load courses.'); }
});

router.post('/courses',async(req:AuthenticatedRequest,res:Response)=>{
  if(!canEdit(req)) return error(res,403,'Your role cannot create courses.');
  const title=textValue(req.body?.title); if(!title) return error(res,400,'Course title is required.');
  try {
    const [course]=await db.query(`INSERT INTO learning_courses(id,institution_id,title,description,subject,class_grade,visibility,created_by)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [makeId(),tenant(req),title,String(req.body?.description||'').slice(0,10000),textValue(req.body?.subject,120),
       textValue(req.body?.classGrade,80),req.body?.visibility==='PUBLIC'?'PUBLIC':'INTERNAL',actor(req)]);
    res.status(201).json({success:true,course});
  } catch { error(res,500,'Unable to create course.'); }
});

router.get('/courses/:courseId/lessons',async(req:AuthenticatedRequest,res:Response)=>{
  try {
    const learner=isLearner(req), studentIds=learner?await linkedStudentIds(req):[];
    if(learner&&!studentIds.length) return error(res,404,'Course not found.');
    const lessons=await db.query(`SELECT l.* FROM learning_lessons l JOIN learning_courses c
      ON c.id=l.course_id AND c.institution_id=l.institution_id
      WHERE l.institution_id=$1 AND l.course_id=$2 AND (l.is_published=TRUE OR $3=TRUE)
        AND (NOT $4 OR EXISTS (SELECT 1 FROM learning_batches b JOIN learning_enrollments e
          ON e.institution_id=b.institution_id AND e.batch_id=b.id
          WHERE b.institution_id=c.institution_id AND b.course_id=c.id AND b.status='ACTIVE'
            AND e.status='ACTIVE' AND e.student_id=ANY($5::text[])))
      ORDER BY l.sort_order,l.created_at`,[tenant(req),req.params.courseId,canEdit(req),learner,studentIds]);
    res.json({success:true,lessons});
  } catch { error(res,500,'Unable to load lessons.'); }
});

router.post('/courses/:courseId/lessons',async(req:AuthenticatedRequest,res:Response)=>{
  if(!canEdit(req)) return error(res,403,'Your role cannot add lessons.');
  const title=textValue(req.body?.title); if(!title) return error(res,400,'Lesson title is required.');
  const kind=['VIDEO','PDF','NOTE','LINK'].includes(req.body?.lessonType)?req.body.lessonType:'NOTE';
  try {
    const [course]=await db.query('SELECT id FROM learning_courses WHERE id=$1 AND institution_id=$2 AND archived_at IS NULL',[req.params.courseId,tenant(req)]);
    if(!course) return error(res,404,'Course not found.');
    const [lesson]=await db.query(`INSERT INTO learning_lessons(id,institution_id,course_id,title,description,lesson_type,content_url,content_text,duration_minutes,sort_order,is_published,created_by)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,
      [makeId(),tenant(req),req.params.courseId,title,String(req.body?.description||'').slice(0,5000),kind,
       textValue(req.body?.contentUrl,2048),String(req.body?.contentText||'').slice(0,50000),
       Number.isInteger(req.body?.durationMinutes)?Math.min(600,Math.max(0,req.body.durationMinutes)):null,
       Number.isInteger(req.body?.sortOrder)?req.body.sortOrder:0,req.body?.isPublished===true,actor(req)]);
    res.status(201).json({success:true,lesson});
  } catch { error(res,500,'Unable to create lesson.'); }
});

router.get('/batches',async(req:AuthenticatedRequest,res:Response)=>{
  try {
    const learner=isLearner(req), studentIds=learner?await linkedStudentIds(req):[];
    const batches=await db.query(`SELECT b.*,c.title course_title,
      CASE WHEN $2 THEN (SELECT COUNT(*)::int FROM learning_enrollments e WHERE e.institution_id=b.institution_id AND e.batch_id=b.id AND e.status='ACTIVE' AND e.student_id=ANY($3::text[]))
        ELSE (SELECT COUNT(*)::int FROM learning_enrollments e WHERE e.institution_id=b.institution_id AND e.batch_id=b.id AND e.status='ACTIVE') END student_count
      FROM learning_batches b LEFT JOIN learning_courses c ON c.id=b.course_id AND c.institution_id=b.institution_id
      WHERE b.institution_id=$1 AND (NOT $2 OR EXISTS (SELECT 1 FROM learning_enrollments e
        WHERE e.institution_id=b.institution_id AND e.batch_id=b.id AND e.status='ACTIVE' AND e.student_id=ANY($3::text[])))
      ORDER BY b.created_at DESC LIMIT 200`,[tenant(req),learner,studentIds]);
    res.json({success:true,batches});
  } catch { error(res,500,'Unable to load batches.'); }
});

router.post('/batches',async(req:AuthenticatedRequest,res:Response)=>{
  if(!canEdit(req)) return error(res,403,'Your role cannot create batches.');
  const name=textValue(req.body?.name,160); if(!name) return error(res,400,'Batch name is required.');
  const courseId=textValue(req.body?.courseId,64);
  try {
    if(courseId && !(await db.query('SELECT id FROM learning_courses WHERE id=$1 AND institution_id=$2',[courseId,tenant(req)])).length) return error(res,404,'Course not found.');
    const [batch]=await db.query(`INSERT INTO learning_batches(id,institution_id,course_id,name,class_grade,section,start_date,end_date,created_by)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [makeId(),tenant(req),courseId,name,textValue(req.body?.classGrade,80),textValue(req.body?.section,40),req.body?.startDate||null,req.body?.endDate||null,actor(req)]);
    res.status(201).json({success:true,batch});
  } catch { error(res,500,'Unable to create batch.'); }
});

router.post('/batches/:batchId/enrollments',async(req:AuthenticatedRequest,res:Response)=>{
  if(!canEdit(req)) return error(res,403,'Your role cannot enroll students.');
  const isStudent=normalizedRole(req)==='student';
  const requestedStudentId=textValue(req.body?.studentId,64);
  if(!isStudent&&!requestedStudentId) return error(res,400,'Select a linked student profile.');
  try {
    const [batch]=await db.query("SELECT id FROM learning_batches WHERE id=$1 AND institution_id=$2 AND status='ACTIVE'",[req.params.batchId,tenant(req)]);
    if(!batch) return error(res,404,'Batch not found.');
    const studentRows=isStudent
      ? await db.query('SELECT s.id FROM students s JOIN users u ON u.institution_id=s.institution_id AND u.id=$1 WHERE s.institution_id=$2 AND COALESCE(s.is_deleted,FALSE)=FALSE AND (u.student_id=s.id OR u.linked_entity_id=s.id OR u.linked_student_ids @> jsonb_build_array(s.id)) LIMIT 1',[actor(req),tenant(req)])
      : await db.query('SELECT id FROM students WHERE institution_id=$1 AND (id=$2 OR student_id=$2) AND COALESCE(is_deleted,FALSE)=FALSE',[tenant(req),requestedStudentId]);
    const [student]=studentRows;
    if(!student) return error(res,404,'Linked student profile not found.');
    const [enrollment]=await db.query(`INSERT INTO learning_enrollments(id,institution_id,batch_id,student_id) VALUES($1,$2,$3,$4)
      ON CONFLICT(institution_id,batch_id,student_id) DO UPDATE SET status='ACTIVE' RETURNING *`,
      [makeId(),tenant(req),req.params.batchId,student.id]);
    res.status(201).json({success:true,enrollment});
  } catch { error(res,500,'Unable to enroll student.'); }
});

router.get('/assignments',async(req:AuthenticatedRequest,res:Response)=>{
  try {
    const learner=isLearner(req), studentIds=learner?await linkedStudentIds(req):[];
    const assignments=await db.query(`SELECT a.*,(SELECT COUNT(*)::int FROM learning_submissions s
      WHERE s.institution_id=a.institution_id AND s.assignment_id=a.id AND (NOT $2 OR s.student_id=ANY($3::text[]))) submission_count
      FROM learning_assignments a WHERE a.institution_id=$1 AND (a.status='PUBLISHED' OR $4=TRUE)
        AND (NOT $2 OR EXISTS (SELECT 1 FROM learning_batches b JOIN learning_enrollments e
          ON e.institution_id=b.institution_id AND e.batch_id=b.id
          WHERE b.institution_id=a.institution_id AND b.status='ACTIVE' AND e.status='ACTIVE'
            AND e.student_id=ANY($3::text[]) AND (b.id=a.batch_id OR (a.batch_id IS NULL AND a.course_id IS NOT NULL AND b.course_id=a.course_id))))
      ORDER BY a.due_at NULLS LAST,a.created_at DESC LIMIT 200`,[tenant(req),learner,studentIds,canEdit(req)]);
    res.json({success:true,assignments});
  } catch { error(res,500,'Unable to load assignments.'); }
});

router.post('/assignments',async(req:AuthenticatedRequest,res:Response)=>{
  if(!canEdit(req)) return error(res,403,'Your role cannot create assignments.');
  const title=textValue(req.body?.title); if(!title) return error(res,400,'Assignment title is required.');
  const courseId=textValue(req.body?.courseId,64),batchId=textValue(req.body?.batchId,64);
  const marks=Number(req.body?.maxMarks??100); if(!Number.isFinite(marks)||marks<=0||marks>100000) return error(res,400,'Invalid maximum marks.');
  try {
    if(courseId && !(await db.query('SELECT id FROM learning_courses WHERE id=$1 AND institution_id=$2',[courseId,tenant(req)])).length) return error(res,404,'Course not found.');
    if(batchId && !(await db.query('SELECT id FROM learning_batches WHERE id=$1 AND institution_id=$2',[batchId,tenant(req)])).length) return error(res,404,'Batch not found.');
    const [assignment]=await db.query(`INSERT INTO learning_assignments(id,institution_id,course_id,batch_id,title,instructions,due_at,max_marks,attachment_url,created_by)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
      [makeId(),tenant(req),courseId,batchId,title,String(req.body?.instructions||'').slice(0,20000),req.body?.dueAt||null,marks,textValue(req.body?.attachmentUrl,2048),actor(req)]);
    if (String(assignment.status || '').toUpperCase() === 'PUBLISHED') {
      const enrolled = await db.query(`SELECT DISTINCT e.student_id
        FROM learning_enrollments e
        JOIN learning_batches b ON b.id=e.batch_id AND b.institution_id=e.institution_id
        WHERE e.institution_id=$1 AND e.status='ACTIVE' AND b.status='ACTIVE'
          AND (b.id=$2 OR ($2::text IS NULL AND $3::text IS NOT NULL AND b.course_id=$3))`,
        [tenant(req), assignment.batch_id || batchId, assignment.course_id || courseId]);
      await notifyLinkedLearners({
        institutionId: tenant(req),
        studentIds: enrolled.map((row:any)=>String(row.student_id)),
        title: 'New homework assigned',
        body: `New assignment "${assignment.title}" has been published${assignment.due_at ? ` and is due ${new Date(assignment.due_at).toLocaleString()}` : ''}.`,
        category: 'HOMEWORK',
        actionUrl: '/learning/assignments',
        dataPayload: { assignmentId: assignment.id, courseId: assignment.course_id, batchId: assignment.batch_id }
      });
    }
    res.status(201).json({success:true,assignment});
  } catch { error(res,500,'Unable to create assignment.'); }
});

router.post('/assignments/:assignmentId/submissions',async(req:AuthenticatedRequest,res:Response)=>{
  const role=normalizedRole(req);
  if(!['student','parent'].includes(role)) return error(res,403,'Only student/parent accounts can submit assignments.');
  const requestedStudentId=textValue(req.body?.studentId,64);
  if(role==='parent'&&!requestedStudentId) return error(res,400,'Select a linked student profile.');
  try {
    const [assignment]=await db.query("SELECT id,batch_id,course_id,due_at FROM learning_assignments WHERE id=$1 AND institution_id=$2 AND status='PUBLISHED'",[req.params.assignmentId,tenant(req)]);
    if(!assignment) return error(res,404,'Assignment not found.');
    if(assignment.due_at && new Date(assignment.due_at).getTime()<Date.now()) return error(res,403,'Assignment submission deadline has passed.');
    const studentRows=role==='student'
      ? await db.query(`SELECT s.id FROM students s JOIN users u ON u.institution_id=s.institution_id AND u.id=$1
          WHERE s.institution_id=$2 AND COALESCE(s.is_deleted,FALSE)=FALSE
            AND (u.student_id=s.id OR u.linked_entity_id=s.id OR u.linked_student_ids @> jsonb_build_array(s.id))
          LIMIT 1`,[actor(req),tenant(req)])
      : await db.query('SELECT id FROM students WHERE institution_id=$1 AND (id=$2 OR student_id=$2) AND COALESCE(is_deleted,FALSE)=FALSE',[tenant(req),requestedStudentId]);
    const [student]=studentRows;
    if(!student) return error(res,404,role==='student'?'Linked student profile not found.':'Student not found in this institution.');
    const [linked]=await db.query('SELECT 1 FROM users WHERE id=$1 AND institution_id=$2 AND (student_id=$3 OR linked_entity_id=$3 OR linked_student_ids @> $4::jsonb) LIMIT 1',[actor(req),tenant(req),student.id,JSON.stringify([student.id])]);
    if(!linked) return error(res,403,'You can submit only for your linked student profile.');
    if(!assignment.batch_id&&!assignment.course_id) return error(res,403,'This assignment is not assigned to an enrolled batch or course.');
    const [eligibleEnrollment]=await db.query(`SELECT 1 FROM learning_batches b
      JOIN learning_enrollments e ON e.institution_id=b.institution_id AND e.batch_id=b.id
      WHERE b.institution_id=$1 AND b.status='ACTIVE' AND e.status='ACTIVE' AND e.student_id=$2
        AND (b.id=$3 OR ($3::text IS NULL AND b.course_id=$4)) LIMIT 1`,
      [tenant(req),student.id,assignment.batch_id,assignment.course_id]);
    if(!eligibleEnrollment) return error(res,403,'Student is not enrolled in this assignment batch or course.');
    const [submission]=await db.query(`INSERT INTO learning_submissions(id,institution_id,assignment_id,student_id,answer_text,attachment_url)
      VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(institution_id,assignment_id,student_id)
      DO UPDATE SET answer_text=EXCLUDED.answer_text,attachment_url=EXCLUDED.attachment_url,submitted_at=NOW(),status='SUBMITTED' RETURNING *`,
      [makeId(),tenant(req),req.params.assignmentId,student.id,String(req.body?.answerText||'').slice(0,30000),textValue(req.body?.attachmentUrl,2048)]);
    const [assignmentOwner] = await db.query(
      'SELECT id, title, created_by FROM learning_assignments WHERE id=$1 AND institution_id=$2',
      [req.params.assignmentId, tenant(req)]
    );
    if (assignmentOwner?.created_by) {
      const [teacher] = await db.query(
        'SELECT id, role FROM users WHERE id=$1 AND institution_id=$2 AND COALESCE(is_active,TRUE)=TRUE AND COALESCE(is_locked,FALSE)=FALSE',
        [assignmentOwner.created_by, tenant(req)]
      );
      if (teacher) {
        try {
          await createInAppNotification({
            institutionId: tenant(req),
            recipientUserId: String(teacher.id),
            recipientRole: String(teacher.role),
            title: 'Homework submitted',
            body: `A student submitted "${assignmentOwner.title}" for review.`,
            category: 'HOMEWORK_SUBMISSION',
            actionUrl: '/learning/assignments',
            dataPayload: { assignmentId: req.params.assignmentId, submissionId: submission.id, studentId: student.id }
          });
        } catch (notificationError: any) {
          console.warn('[LearningHub] Teacher submission notification failed:', notificationError?.message || notificationError);
        }
      }
    }
    res.status(201).json({success:true,submission});
  } catch { error(res,500,'Unable to submit assignment.'); }
});


router.get('/assignments/:assignmentId/submissions',async(req:AuthenticatedRequest,res:Response)=>{
  if(!canEdit(req)) return error(res,403,'Only teaching staff can review submissions.');
  try{
    const [assignment]=await db.query('SELECT id,title,max_marks FROM learning_assignments WHERE id=$1 AND institution_id=$2',[req.params.assignmentId,tenant(req)]);
    if(!assignment) return error(res,404,'Assignment not found.');
    const submissions=await db.query(`SELECT s.id,s.student_id,s.answer_text,s.attachment_url,s.submitted_at,s.marks_awarded,s.teacher_feedback,s.status,s.graded_at
      FROM learning_submissions s
      WHERE s.institution_id=$1 AND s.assignment_id=$2 ORDER BY s.submitted_at DESC LIMIT 500`,[tenant(req),req.params.assignmentId]);
    res.json({success:true,assignment,submissions});
  }catch{error(res,500,'Unable to load assignment submissions.');}
});

router.patch('/assignments/:assignmentId/submissions/:submissionId/grade',async(req:AuthenticatedRequest,res:Response)=>{
  if(!canEdit(req)) return error(res,403,'Only teaching staff can grade submissions.');
  const marks=Number(req.body?.marksAwarded),feedback=String(req.body?.teacherFeedback||'').slice(0,10000);
  if(!Number.isFinite(marks)||marks<0) return error(res,400,'Enter valid marks awarded.');
  try{
    const [assignment]=await db.query('SELECT max_marks FROM learning_assignments WHERE id=$1 AND institution_id=$2',[req.params.assignmentId,tenant(req)]);
    if(!assignment) return error(res,404,'Assignment not found.');
    if(marks>Number(assignment.max_marks)) return error(res,400,'Marks cannot exceed maximum marks.');
    const [submission]=await db.query(`UPDATE learning_submissions SET marks_awarded=$1,teacher_feedback=$2,graded_by=$3,graded_at=NOW(),status='GRADED'
      WHERE id=$4 AND assignment_id=$5 AND institution_id=$6 RETURNING id,assignment_id,student_id,marks_awarded,teacher_feedback,graded_by,graded_at,status`,
      [marks,feedback,actor(req),req.params.submissionId,req.params.assignmentId,tenant(req)]);
    if(!submission) return error(res,404,'Submission not found.');
    await notifyLinkedLearners({
      institutionId: tenant(req),
      studentIds: [String(submission.student_id)],
      title: 'Homework graded',
      body: `Your assignment has been graded. Marks awarded: ${submission.marks_awarded}.`,
      category: 'HOMEWORK_GRADED',
      actionUrl: '/learning/assignments',
      dataPayload: { assignmentId: req.params.assignmentId, submissionId: submission.id, marksAwarded: submission.marks_awarded }
    });
    res.json({success:true,submission});
  }catch{error(res,500,'Unable to save grade.');}
});

router.get('/tests',async(req:AuthenticatedRequest,res:Response)=>{
  try {
    const learner=isLearner(req), studentIds=learner?await linkedStudentIds(req):[];
    const tests=await db.query(`SELECT id,course_id,batch_id,title,instructions,duration_minutes,total_marks,starts_at,ends_at,status,created_at
      FROM learning_tests t WHERE t.institution_id=$1 AND (t.status='PUBLISHED' OR $4=TRUE)
        AND (NOT $2 OR EXISTS (SELECT 1 FROM learning_batches b JOIN learning_enrollments e
          ON e.institution_id=b.institution_id AND e.batch_id=b.id
          WHERE b.institution_id=t.institution_id AND b.status='ACTIVE' AND e.status='ACTIVE'
            AND e.student_id=ANY($3::text[]) AND (b.id=t.batch_id OR (t.batch_id IS NULL AND t.course_id IS NOT NULL AND b.course_id=t.course_id))))
      ORDER BY starts_at NULLS LAST,created_at DESC LIMIT 200`,[tenant(req),learner,studentIds,canEdit(req)]);
    res.json({success:true,tests});
  } catch { error(res,500,'Unable to load tests.'); }
});

router.post('/tests',async(req:AuthenticatedRequest,res:Response)=>{
  if(!canEdit(req)) return error(res,403,'Your role cannot create tests.');
  const title=textValue(req.body?.title); if(!title) return error(res,400,'Test title is required.');
  const questions=Array.isArray(req.body?.questions)?req.body.questions.slice(0,250).map((q:any)=>({
    id:textValue(q?.id,64)||makeId(),prompt:textValue(q?.prompt,2000)||'',
    type:['MCQ','TRUE_FALSE','SHORT_ANSWER'].includes(q?.type)?q.type:'MCQ',
    options:Array.isArray(q?.options)?q.options.slice(0,8).map((v:any)=>String(v).slice(0,500)):[],
    correctOptionIndex:Number.isInteger(q?.correctOptionIndex)&&q.correctOptionIndex>=0&&q.correctOptionIndex<8?q.correctOptionIndex:null,
    marks:Number.isFinite(Number(q?.marks))&&Number(q.marks)>0?Number(q.marks):1
  })):[];
  const total=questions.reduce((n:number,q:any)=>n+q.marks,0);
  try {
    const [test]=await db.query(`INSERT INTO learning_tests(id,institution_id,course_id,batch_id,title,instructions,duration_minutes,total_marks,starts_at,ends_at,questions,status,created_by)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12,$13)
      RETURNING id,course_id,batch_id,title,duration_minutes,total_marks,starts_at,ends_at,status,created_at`,
      [makeId(),tenant(req),textValue(req.body?.courseId,64),textValue(req.body?.batchId,64),title,String(req.body?.instructions||'').slice(0,10000),
       Math.min(600,Math.max(1,Number(req.body?.durationMinutes)||30)),total,req.body?.startsAt||null,req.body?.endsAt||null,
       JSON.stringify(questions),req.body?.publish===true?'PUBLISHED':'DRAFT',actor(req)]);
    if (String(test.status || '').toUpperCase() === 'PUBLISHED') {
      const enrolled = await db.query(`SELECT DISTINCT e.student_id
        FROM learning_enrollments e
        JOIN learning_batches b ON b.id=e.batch_id AND b.institution_id=e.institution_id
        WHERE e.institution_id=$1 AND e.status='ACTIVE' AND b.status='ACTIVE'
          AND (b.id=$2 OR ($2::text IS NULL AND $3::text IS NOT NULL AND b.course_id=$3))`,
        [tenant(req), test.batch_id || textValue(req.body?.batchId,64), test.course_id || textValue(req.body?.courseId,64)]);
      await notifyLinkedLearners({
        institutionId: tenant(req),
        studentIds: enrolled.map((row:any)=>String(row.student_id)),
        title: 'New test published',
        body: `The test "${test.title}" is now available${test.starts_at ? ` from ${new Date(test.starts_at).toLocaleString()}` : ''}.`,
        category: 'EXAM',
        actionUrl: '/learning/tests',
        dataPayload: { testId: test.id, courseId: test.course_id, batchId: test.batch_id, startsAt: test.starts_at, endsAt: test.ends_at }
      });
    }
    res.status(201).json({success:true,test});
  } catch { error(res,500,'Unable to create test.'); }
});


router.get('/tests/:testId',async(req:AuthenticatedRequest,res:Response)=>{
  try{
    const learner=isLearner(req), studentIds=learner?await linkedStudentIds(req):[];
    const [test]=await db.query(`SELECT * FROM learning_tests t WHERE t.id=$1 AND t.institution_id=$2
      AND (t.status='PUBLISHED' OR $3=TRUE)
      AND (NOT $4 OR EXISTS (SELECT 1 FROM learning_batches b JOIN learning_enrollments e
        ON e.institution_id=b.institution_id AND e.batch_id=b.id
        WHERE b.institution_id=t.institution_id AND b.status='ACTIVE' AND e.status='ACTIVE'
          AND e.student_id=ANY($5::text[]) AND (b.id=t.batch_id OR (t.batch_id IS NULL AND t.course_id IS NOT NULL AND b.course_id=t.course_id))) )`,
      [req.params.testId,tenant(req),canEdit(req),learner,studentIds]);
    if(!test) return error(res,404,'Test not found.');
    const questions=Array.isArray(test.questions)?test.questions:[];
    res.json({success:true,test:{id:test.id,title:test.title,instructions:test.instructions,duration_minutes:test.duration_minutes,total_marks:test.total_marks,starts_at:test.starts_at,ends_at:test.ends_at,status:test.status,questions:canEdit(req)?questions:questions.map((q:any)=>({id:q.id,prompt:q.prompt,type:q.type,options:q.options,marks:q.marks}))}});
  }catch{error(res,500,'Unable to load test.');}
});

router.post('/tests/:testId/attempts',async(req:AuthenticatedRequest,res:Response)=>{
  if(normalizedRole(req)!=='student') return error(res,403,'Only student accounts can start a test.');
  try{
    const studentIds=await linkedStudentIds(req);
    if(studentIds.length!==1) return error(res,403,'Student account must be linked to exactly one active student profile.');
    const student={id:studentIds[0]};
    const [test]=await db.query("SELECT id,batch_id,course_id,duration_minutes,starts_at,ends_at,status FROM learning_tests WHERE id=$1 AND institution_id=$2 AND status='PUBLISHED'",[req.params.testId,tenant(req)]);
    if(!test) return error(res,404,'Published test not found.');
    if(!test.batch_id&&!test.course_id) return error(res,403,'This test is not assigned to an enrolled batch or course.');
    const [eligibleEnrollment]=await db.query(`SELECT 1 FROM learning_batches b
      JOIN learning_enrollments e ON e.institution_id=b.institution_id AND e.batch_id=b.id
      WHERE b.institution_id=$1 AND b.status='ACTIVE' AND e.status='ACTIVE' AND e.student_id=$2
        AND (b.id=$3 OR ($3::text IS NULL AND b.course_id=$4)) LIMIT 1`,
      [tenant(req),student.id,test.batch_id,test.course_id]);
    if(!eligibleEnrollment) return error(res,403,'Student is not enrolled in this test batch or course.');
    const now=Date.now();
    if(test.starts_at&&new Date(test.starts_at).getTime()>now) return error(res,403,'Test has not started yet.');
    if(test.ends_at&&new Date(test.ends_at).getTime()<now) return error(res,403,'Test submission window has ended.');
    if(test.batch_id&&!(await db.query("SELECT 1 FROM learning_enrollments WHERE institution_id=$1 AND batch_id=$2 AND student_id=$3 AND status='ACTIVE'",[tenant(req),test.batch_id,student.id])).length) return error(res,403,'You are not enrolled in this test batch.');
    const [attempt]=await db.query(`INSERT INTO learning_test_attempts(id,institution_id,test_id,student_id)
      VALUES($1,$2,$3,$4) ON CONFLICT(institution_id,test_id,student_id) DO UPDATE SET test_id=EXCLUDED.test_id
      RETURNING id,test_id,student_id,started_at,submitted_at,status`,[makeId(),tenant(req),test.id,student.id]);
    if(attempt.status==='SUBMITTED') return res.status(409).json({success:false,error:'This test has already been submitted.',attempt});
    res.status(201).json({success:true,attempt,expiresAt:new Date(new Date(attempt.started_at).getTime()+Number(test.duration_minutes)*60000).toISOString()});
  }catch{error(res,500,'Unable to start test attempt.');}
});

router.post('/tests/:testId/attempts/submit',async(req:AuthenticatedRequest,res:Response)=>{
  if(normalizedRole(req)!=='student') return error(res,403,'Only student accounts can submit a test.');
  const answers=req.body?.answers;
  if(!answers||typeof answers!=='object'||Array.isArray(answers)) return error(res,400,'Answers must be an object keyed by question ID.');
  try{
    const studentIds=await linkedStudentIds(req);
    if(studentIds.length!==1) return error(res,403,'Student account must be linked to exactly one active student profile.');
    const student={id:studentIds[0]};
    const [test]=await db.query("SELECT id,batch_id,course_id,duration_minutes,questions FROM learning_tests WHERE id=$1 AND institution_id=$2 AND status='PUBLISHED'",[req.params.testId,tenant(req)]);
    if(!test) return error(res,404,'Published test not found.');
    if(!test.batch_id&&!test.course_id) return error(res,403,'This test is not assigned to an enrolled batch or course.');
    const [eligibleEnrollment]=await db.query(`SELECT 1 FROM learning_batches b
      JOIN learning_enrollments e ON e.institution_id=b.institution_id AND e.batch_id=b.id
      WHERE b.institution_id=$1 AND b.status='ACTIVE' AND e.status='ACTIVE' AND e.student_id=$2
        AND (b.id=$3 OR ($3::text IS NULL AND b.course_id=$4)) LIMIT 1`,
      [tenant(req),student.id,test.batch_id,test.course_id]);
    if(!eligibleEnrollment) return error(res,403,'Student is not enrolled in this test batch or course.');
    const [attempt]=await db.query("SELECT * FROM learning_test_attempts WHERE institution_id=$1 AND test_id=$2 AND student_id=$3",[tenant(req),test.id,student.id]);
    if(!attempt) return error(res,404,'Start the test before submitting answers.');
    if(attempt.status==='SUBMITTED') return error(res,409,'This test has already been submitted.');
    const deadline=new Date(attempt.started_at).getTime()+Number(test.duration_minutes)*60000;
    if(Date.now()>deadline+30000) return error(res,403,'Test duration has expired.');
    const questions=Array.isArray(test.questions)?test.questions:[];
    let score=0;
    for(const q of questions){
      if(q.type==='MCQ'||q.type==='TRUE_FALSE'){
        const answer=answers[q.id];
        if(q.correctOptionIndex!==null&&q.correctOptionIndex!==undefined&&Number(answer)===Number(q.correctOptionIndex)) score+=Number(q.marks)||0;
      }
    }
    const [saved]=await db.query(`UPDATE learning_test_attempts SET answers=$1::jsonb,score=$2,submitted_at=NOW(),status='SUBMITTED'
      WHERE id=$3 AND institution_id=$4 AND status='IN_PROGRESS' RETURNING id,test_id,student_id,score,started_at,submitted_at,status`,
      [JSON.stringify(answers),score,attempt.id,tenant(req)]);
    res.json({success:true,attempt:saved});
  }catch{error(res,500,'Unable to submit test.');}
});

router.get('/analytics',async(req:AuthenticatedRequest,res:Response)=>{
  try {
    const learner=isLearner(req), studentIds=learner?await linkedStudentIds(req):[];
    const [analytics]=await db.query(`SELECT
      (SELECT COUNT(*)::int FROM learning_enrollments WHERE institution_id=$1 AND status='ACTIVE'
        AND (NOT $2 OR student_id=ANY($3::text[]))) active_enrollments,
      (SELECT COUNT(*)::int FROM learning_submissions WHERE institution_id=$1
        AND (NOT $2 OR student_id=ANY($3::text[]))) submissions,
      (SELECT COUNT(*)::int FROM learning_submissions WHERE institution_id=$1 AND status='GRADED'
        AND (NOT $2 OR student_id=ANY($3::text[]))) graded_submissions,
      (SELECT COUNT(*)::int FROM learning_test_attempts WHERE institution_id=$1 AND status='SUBMITTED'
        AND (NOT $2 OR student_id=ANY($3::text[]))) completed_tests,
      (SELECT ROUND(AVG(score),2) FROM learning_test_attempts WHERE institution_id=$1 AND score IS NOT NULL
        AND (NOT $2 OR student_id=ANY($3::text[]))) average_test_score`,[tenant(req),learner,studentIds]);
    res.json({success:true,analytics});
  } catch { error(res,500,'Unable to load learning analytics.'); }
});

export default router;
