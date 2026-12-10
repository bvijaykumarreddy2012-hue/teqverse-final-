import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { db } from '../db/connection';
import { authenticateToken, AuthenticatedRequest } from '../middleware/auth';
import { broadcastSyncEvent } from './syncRoutes';

const router = Router();

const MAX_FILE_SIZE_BYTES = 15 * 1024 * 1024; // 15 MB
const SIGNING_SECRET = process.env.DOCUMENT_SIGNING_SECRET || process.env.JWT_SECRET || '';

export interface AllowedFileTypeSpec {
  mimeTypes: string[];
  extensions: string[];
  validateMagicBytes: (buf: Buffer) => boolean;
}

const ALLOWED_SPECS: AllowedFileTypeSpec[] = [
  {
    mimeTypes: ['application/pdf'],
    extensions: ['.pdf'],
    validateMagicBytes: (buf: Buffer) =>
      buf.length >= 4 && buf[0] === 0x25 && buf[1] === 0x50 && buf[2] === 0x44 && buf[3] === 0x46 // %PDF
  },
  {
    mimeTypes: ['image/png'],
    extensions: ['.png'],
    validateMagicBytes: (buf: Buffer) =>
      buf.length >= 8 &&
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a
  },
  {
    mimeTypes: ['image/jpeg', 'image/jpg'],
    extensions: ['.jpg', '.jpeg'],
    validateMagicBytes: (buf: Buffer) =>
      buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff
  },
  {
    mimeTypes: ['image/webp'],
    extensions: ['.webp'],
    validateMagicBytes: (buf: Buffer) =>
      buf.length >= 12 &&
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
  },
  {
    mimeTypes: [
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/zip'
    ],
    extensions: ['.docx', '.xlsx'],
    validateMagicBytes: (buf: Buffer) =>
      buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04 // PK..
  },
  {
    mimeTypes: ['text/csv', 'text/plain', 'application/csv'],
    extensions: ['.csv', '.txt'],
    validateMagicBytes: (buf: Buffer) => {
      if (buf.length === 0) return false;
      if (buf.length >= 2 && buf[0] === 0x4d && buf[1] === 0x5a) return false; // Windows PE
      if (buf.length >= 4 && buf[0] === 0x7f && buf[1] === 0x45 && buf[2] === 0x4c && buf[3] === 0x46) return false; // ELF
      const sample = buf.subarray(0, Math.min(buf.length, 512)).toString('utf8').toLowerCase();
      if (sample.includes('<script') || sample.includes('<?php')) return false;
      return true;
    }
  }
];

function isR2Configured(): boolean {
  return Boolean(
    process.env.R2_ACCOUNT_ID &&
      process.env.R2_ACCESS_KEY_ID &&
      process.env.R2_SECRET_ACCESS_KEY &&
      process.env.R2_BUCKET_NAME
  );
}

function getR2Client(): S3Client | null {
  if (!isR2Configured()) return null;
  return new S3Client({
    region: 'auto',
    endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: process.env.R2_ACCESS_KEY_ID!,
      secretAccessKey: process.env.R2_SECRET_ACCESS_KEY!
    }
  });
}

function isLocalDirectoryWritable(dirPath: string): boolean {
  try {
    if (!fs.existsSync(dirPath)) {
      fs.mkdirSync(dirPath, { recursive: true });
    }
    fs.accessSync(dirPath, fs.constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

function getLocalVaultRoot(): string | null {
  if (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    // In Vercel serverless environment, /tmp is writable
    const tmpVault = path.join('/tmp', 'teqverse-doc-vault');
    if (isLocalDirectoryWritable(tmpVault)) return tmpVault;
    return null;
  }

  const defaultVault = process.env.LOCAL_VAULT_PATH || path.join(process.cwd(), 'data', 'document-vault');
  if (isLocalDirectoryWritable(defaultVault)) {
    return defaultVault;
  }

  const tmpVault = path.join('/tmp', 'teqverse-doc-vault');
  if (isLocalDirectoryWritable(tmpVault)) {
    return tmpVault;
  }

  return null;
}

function sanitizeFileName(rawName: string): string {
  const base = path.basename(rawName || 'document.bin').replace(/[^A-Za-z0-9._-]/g, '_');
  return base.slice(0, 120) || 'document.bin';
}

function hasSigningSecret(): boolean {
  return SIGNING_SECRET.length >= 32;
}

function createSignedDownloadToken(docId: string, institutionId: string, expiresAtMs: number): string {
  if (!hasSigningSecret()) throw new Error('DOCUMENT_SIGNING_SECRET or a strong JWT_SECRET (32+ characters) must be configured.');
  const payload = `${docId}:${institutionId}:${expiresAtMs}`;
  return crypto.createHmac('sha256', SIGNING_SECRET).update(payload).digest('hex');
}

function verifySignedDownloadToken(docId: string, institutionId: string, expiresAtMs: number, signature: string): boolean {
  const expected = createSignedDownloadToken(docId, institutionId, expiresAtMs);
  if (expected.length !== signature.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(signature, 'hex'));
  } catch {
    return false;
  }
}

async function getAllowedStudentIdsForCaller(user: {
  id: string;
  role: string;
  institutionId: string;
}): Promise<string[] | null> {
  if (user.role !== 'Parent' && user.role !== 'Student') {
    return null;
  }

  const allowed = new Set<string>();
  if (db.engine === 'PostgreSQL') {
    try {
      const rows = await db.query(
        'SELECT student_id, linked_student_ids FROM users WHERE id = $1 AND institution_id = $2 LIMIT 1',
        [user.id, user.institutionId]
      );
      if (rows.length !== 1) return [];
      if (rows[0].student_id) allowed.add(String(rows[0].student_id));
      const linked = typeof rows[0].linked_student_ids === 'string'
        ? JSON.parse(rows[0].linked_student_ids || '[]')
        : rows[0].linked_student_ids || [];
      if (Array.isArray(linked)) linked.forEach((id: string) => allowed.add(String(id)));
      return Array.from(allowed);
    } catch (error: any) {
      console.error('[DocumentRoutes] Linked-student authorization lookup failed:', error?.message || error);
      return [];
    }
  }

  const state = db.getLocalState();
  const localUser = (state.users || []).find(
    (u: any) => u.id === user.id && u.institution_id === user.institutionId
  );
  if (localUser?.student_id) allowed.add(String(localUser.student_id));
  if (Array.isArray(localUser?.linked_student_ids)) localUser.linked_student_ids.forEach((id: string) => allowed.add(String(id)));
  return Array.from(allowed);
}

async function checkDocumentAccess(
  doc: any,
  user: { id: string; role: string; institutionId: string },
  requireWrite = false
): Promise<{ allowed: boolean; status: number; code: string; error: string }> {
  if (!doc || doc.is_deleted) {
    return { allowed: false, status: 404, code: 'DOCUMENT_NOT_FOUND', error: 'Document not found.' };
  }

  if (doc.institution_id !== user.institutionId) {
    return {
      allowed: false,
      status: 403,
      code: 'TENANT_ISOLATION_VIOLATION',
      error: 'Cross-tenant access denied: Document belongs to another institution.'
    };
  }

  const isAdminOrStaff = [
    'Super Admin',
    'School Admin',
    'Admin',
    'Principal',
    'Vice Principal',
    'Administrative Officer',
    'Teacher',
    'Class Teacher',
    'Accountant',
    'Cashier',
    'Receptionist',
    'HR Manager',
    'Librarian'
  ].includes(user.role);

  if (requireWrite) {
    if (isAdminOrStaff || doc.uploaded_by === user.id) {
      return { allowed: true, status: 200, code: 'OK', error: '' };
    }
    return {
      allowed: false,
      status: 403,
      code: 'INSUFFICIENT_ROLE_PRIVILEGES',
      error: 'You do not have permission to modify or delete this document.'
    };
  }

  if (isAdminOrStaff) {
    return { allowed: true, status: 200, code: 'OK', error: '' };
  }

  // Student / Parent roles
  if (doc.access_scope === 'PUBLIC' || doc.access_scope === 'INSTITUTION' || doc.category === 'CIRCULAR' || doc.category === 'HOMEWORK') {
    return { allowed: true, status: 200, code: 'OK', error: '' };
  }

  if (doc.uploaded_by === user.id) {
    return { allowed: true, status: 200, code: 'OK', error: '' };
  }

  const allowedStudentIds = (await getAllowedStudentIdsForCaller(user)) || [];
  if (doc.entity_type === 'student' && doc.entity_id) {
    if (allowedStudentIds.includes(String(doc.entity_id))) {
      return { allowed: true, status: 200, code: 'OK', error: '' };
    }
    return {
      allowed: false,
      status: 403,
      code: user.role === 'Parent' ? 'FORBIDDEN_NOT_GUARDIAN' : 'FORBIDDEN_NOT_OWNER',
      error:
        user.role === 'Parent'
          ? 'Access denied: You can only view documents belonging to your linked children.'
          : 'Access denied: You can only view your own student documents.'
    };
  }

  return {
    allowed: false,
    status: 403,
    code: 'FORBIDDEN_DOCUMENT_ACCESS',
    error: 'You do not have permission to access this restricted document.'
  };
}

function parseUploadBuffer(body: any): Buffer | null {
  if (!body) return null;
  if (Buffer.isBuffer(body)) return body;
  const rawContent = body.contentBase64 || body.fileBase64 || body.dataUrl || body.content;
  if (typeof rawContent !== 'string' || !rawContent.trim()) return null;

  const trimmed = rawContent.trim();
  const base64Match = trimmed.match(/^data:[^;]+;base64,(.+)$/i);
  if (base64Match) {
    return Buffer.from(base64Match[1], 'base64');
  }
  if (body.encoding === 'utf8' || body.encoding === 'text') {
    return Buffer.from(trimmed, 'utf8');
  }
  return Buffer.from(trimmed, 'base64');
}

function validateFileBuffer(
  fileName: string,
  mimeType: string,
  buf: Buffer
): { valid: boolean; status: number; code: string; error: string } {
  if (!buf || buf.length === 0) {
    return { valid: false, status: 400, code: 'EMPTY_FILE', error: 'Uploaded file payload is empty (0 bytes).' };
  }
  if (buf.length > MAX_FILE_SIZE_BYTES) {
    return {
      valid: false,
      status: 413,
      code: 'FILE_TOO_LARGE',
      error: `File size (${buf.length} bytes) exceeds maximum allowed limit of ${MAX_FILE_SIZE_BYTES} bytes (15 MB).`
    };
  }

  const ext = path.extname(fileName || '').toLowerCase();
  const normalizedMime = (mimeType || '').toLowerCase().trim();

  const matchingSpec = ALLOWED_SPECS.find(
    spec => spec.extensions.includes(ext) && spec.mimeTypes.includes(normalizedMime)
  );

  if (!matchingSpec) {
    return {
      valid: false,
      status: 400,
      code: 'INVALID_FILE_TYPE',
      error: `Unsupported or mismatched file extension ('${ext}') and MIME type ('${normalizedMime}'). Allowed: PDF, PNG, JPG/JPEG, WEBP, DOCX, XLSX, CSV, TXT.`
    };
  }

  if (!matchingSpec.validateMagicBytes(buf)) {
    return {
      valid: false,
      status: 400,
      code: 'MAGIC_BYTE_MISMATCH',
      error: `File binary header (magic bytes) does not match declared file type '${normalizedMime}' (${ext}). Spoofed or corrupted files are rejected.`
    };
  }

  return { valid: true, status: 200, code: 'OK', error: '' };
}

async function fetchDocumentById(docId: string): Promise<any | null> {
  if (db.engine === 'PostgreSQL') {
    try {
      const rows = await db.query('SELECT * FROM documents WHERE id = $1 LIMIT 1', [docId]);
      return rows.length > 0 ? rows[0] : null;
    } catch (err: any) {
      console.error('[DocumentRoutes] PostgreSQL fetch failed; refusing local fallback:', err?.message || err);
      return null;
    }
  }
  const state = db.getLocalState();
  return (state.documents || []).find((d: any) => d.id === docId) || null;
}

// ============================================================================
// 1. GET STORAGE STATUS & CONFIGURATION
// ============================================================================
router.get('/storage-status', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const r2Ready = isR2Configured();
  const pgReady = db.engine === 'PostgreSQL';
  const localRoot = getLocalVaultRoot();

  let activeProvider = 'NONE';
  if (r2Ready) activeProvider = 'CLOUDFLARE_R2';
  else if (pgReady) activeProvider = 'POSTGRES_BYTEA';
  else if (localRoot) activeProvider = 'LOCAL_VAULT';

  res.json({
    activeProvider,
    cloudflareR2Configured: r2Ready,
    r2BucketName: process.env.R2_BUCKET_NAME || null,
    postgresPersistenceConfigured: pgReady,
    localVaultWritable: Boolean(localRoot),
    localVaultDirectory: localRoot || 'NONE (Read-Only Runtime)',
    maxFileSizeBytes: MAX_FILE_SIZE_BYTES,
    allowedExtensions: ['.pdf', '.png', '.jpg', '.jpeg', '.webp', '.docx', '.xlsx', '.csv', '.txt'],
    signedUrlSupported: true
  });
});

// ============================================================================
// 2. LIST DOCUMENTS FOR INSTITUTION (SCOPED BY ROLE & OWNERSHIP)
// ============================================================================
router.get('/', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const { category, entityType, entityId } = req.query;

  let docs: any[] = [];
  if (db.engine === 'PostgreSQL') {
    try {
      docs = await db.query(
        'SELECT * FROM documents WHERE institution_id = $1 AND is_deleted = FALSE ORDER BY created_at DESC',
        [user.institutionId]
      );
    } catch (err: any) {
      console.error('[DocumentRoutes] PostgreSQL list failed:', err?.message || err);
      res.status(503).json({ error: 'Document storage is temporarily unavailable. Please retry.', code: 'DOCUMENT_DATABASE_UNAVAILABLE' });
      return;
    }
  } else {
    const state = db.getLocalState();
    docs = (state.documents || []).filter(
      (d: any) => d.institution_id === user.institutionId && !d.is_deleted
    );
  }

  if (!hasSigningSecret()) {
    res.status(503).json({ error: 'Secure document signing is not configured. Contact the school administrator.', code: 'DOCUMENT_SIGNING_NOT_CONFIGURED' });
    return;
  }

  const accessibleDocs: any[] = [];
  for (const doc of docs) {
    if (category && doc.category !== category) continue;
    if (entityType && doc.entity_type !== entityType) continue;
    if (entityId && doc.entity_id !== entityId) continue;

    const access = await checkDocumentAccess(doc, user, false);
    if (access.allowed) {
      const expiresAtMs = Date.now() + 15 * 60 * 1000;
      const sig = createSignedDownloadToken(doc.id, user.institutionId, expiresAtMs);
      accessibleDocs.push({
        ...doc,
        downloadUrl: `/api/v1/documents/${doc.id}/download?expires=${expiresAtMs}&sig=${sig}`
      });
    }
  }

  res.json({
    documents: accessibleDocs,
    total: accessibleDocs.length
  });
});

// ============================================================================
// 3. UPLOAD NEW DOCUMENT (MULTI-TIER PERSISTENT STORAGE: R2 -> POSTGRES -> LOCAL)
// ============================================================================
router.post(['/upload', '/'], authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  // Do not accept or persist a document when a secure download URL cannot be issued.
  if (!hasSigningSecret()) {
    res.status(503).json({
      error: 'Secure document signing is not configured.',
      code: 'DOCUMENT_SIGNING_NOT_CONFIGURED'
    });
    return;
  }

  const user = req.user!;
  const {
    title,
    category = 'General',
    entityType = 'institution',
    entityId = null,
    fileName,
    mimeType,
    accessScope = 'INSTITUTION',
    studentName: bodyStudentName,
    classSection: bodyClassSection
  } = req.body || {};

  if (!fileName || !mimeType) {
    res.status(400).json({
      error: 'fileName and mimeType are required.',
      code: 'MISSING_FILE_METADATA'
    });
    return;
  }

  const normalizedEntityType = String(entityType || '').toLowerCase();
  const effectiveAccessScope = (normalizedEntityType === 'student' || normalizedEntityType === 'admission_draft') ? 'PRIVATE' : accessScope;
  let linkedStudentRecord: any = null;

  if (normalizedEntityType === 'admission_draft' && (user.role === 'Parent' || user.role === 'Student')) {
    res.status(403).json({
      error: 'Admission draft documents can only be uploaded by authorized school staff.',
      code: 'FORBIDDEN_ADMISSION_DRAFT_UPLOAD'
    });
    return;
  }

  if (normalizedEntityType === 'student') {
    if (!entityId) {
      res.status(400).json({ error: 'entityId is required for student documents.', code: 'STUDENT_ID_REQUIRED' });
      return;
    }
    if (db.engine !== 'PostgreSQL') {
      res.status(503).json({ error: 'Student documents require the authoritative PostgreSQL database.', code: 'DATABASE_NOT_READY' });
      return;
    }
    try {
      const studentRows = await db.query(
        'SELECT id, first_name, last_name, class_grade, section FROM students WHERE id = $1 AND institution_id = $2 AND COALESCE(is_deleted, FALSE) = FALSE LIMIT 1',
        [String(entityId), user.institutionId]
      );
      if (!studentRows.length) {
        res.status(404).json({ error: 'Student not found in this institution.', code: 'STUDENT_NOT_FOUND' });
        return;
      }
      linkedStudentRecord = studentRows[0];
    } catch (error: any) {
      console.error('[DocumentRoutes] Student ownership lookup failed:', error?.message || error);
      res.status(503).json({ error: 'Unable to verify the student against the school database. Please retry.', code: 'STUDENT_LOOKUP_FAILED' });
      return;
    }
  }

  const fileBuffer = parseUploadBuffer(req.body);
  if (!fileBuffer) {
    res.status(400).json({
      error: 'Binary file content (contentBase64 or dataUrl) is required.',
      code: 'MISSING_FILE_CONTENT'
    });
    return;
  }

  const validation = validateFileBuffer(fileName, mimeType, fileBuffer);
  if (!validation.valid) {
    res.status(validation.status).json({
      error: validation.error,
      code: validation.code
    });
    return;
  }

  // Ownership check if Parent/Student uploads for a specific student
  if ((user.role === 'Parent' || user.role === 'Student') && String(entityType).toLowerCase() === 'student' && entityId) {
    const allowedIds = (await getAllowedStudentIdsForCaller(user)) || [];
    if (!allowedIds.includes(String(entityId))) {
      res.status(403).json({
        error: 'You can only upload documents for your own linked student profile.',
        code: user.role === 'Parent' ? 'FORBIDDEN_NOT_GUARDIAN' : 'FORBIDDEN_NOT_OWNER'
      });
      return;
    }
  }

  const docId = `doc-${crypto.randomUUID()}`;
  const rawCleanFileName = sanitizeFileName(fileName);

  // Requirement 7: Standardized naming (e.g. Vijay_5B_Aadhaar.jpg) with anti-path-traversal protection
  let cleanFileName = rawCleanFileName;
  if (String(entityType).toLowerCase() === 'student') {
    let studentName = String(bodyStudentName || req.body.customStudentName || req.body.student_name || '').trim();
    let classSection = String(bodyClassSection || req.body.classGrade || '').trim();

    if (linkedStudentRecord) {
      if (!studentName) studentName = [linkedStudentRecord.first_name, linkedStudentRecord.last_name].filter(Boolean).join(' ');
      if (!classSection) {
        const grade = String(linkedStudentRecord.class_grade || '').replace(/[^A-Za-z0-9]/g, '');
        const sec = String(linkedStudentRecord.section || '').replace(/[^A-Za-z0-9]/g, '');
        classSection = grade ? (sec ? `${grade}${sec}` : grade) : '';
      }
    }

    if (studentName) {
      const cleanStudent = studentName.split(' ')[0].replace(/[^A-Za-z0-9]/g, '');
      const cleanSec = classSection.replace(/[^A-Za-z0-9]/g, '');
      const cleanCat = String(category || 'Document').replace(/[^A-Za-z0-9]/g, '');
      const ext = path.extname(rawCleanFileName) || '.jpg';
      cleanFileName = `${cleanStudent}${cleanSec ? `_${cleanSec}` : ''}_${cleanCat}${ext}`;
    }
  }

  const sha256Checksum = crypto.createHash('sha256').update(fileBuffer).digest('hex');
  const objectKey = `${docId}_${cleanFileName}`;
  const base64Content = fileBuffer.toString('base64');
  const nowIso = new Date().toISOString();

  let storageProvider = 'NONE';
  let uploadedToR2 = false;

  // Tier 1: Cloudflare R2 Persistent Object Storage
  if (isR2Configured()) {
    try {
      const r2 = getR2Client()!;
      await r2.send(
        new PutObjectCommand({
          Bucket: process.env.R2_BUCKET_NAME!,
          Key: objectKey,
          Body: fileBuffer,
          ContentType: mimeType.toLowerCase().trim(),
          Metadata: {
            institutionId: user.institutionId,
            docId,
            sha256Checksum
          }
        })
      );
      storageProvider = 'CLOUDFLARE_R2';
      uploadedToR2 = true;
    } catch (r2Err: any) {
      console.warn('[DocumentRoutes] Cloudflare R2 upload error, attempting database fallback:', r2Err.message);
    }
  }

  // Tier 2: PostgreSQL Database Binary Storage (if R2 not configured or R2 upload failed)
  if (!uploadedToR2 && db.engine === 'PostgreSQL') {
    storageProvider = 'POSTGRES_BYTEA';
  }

  // Tier 3: Local Writable Vault (Development Mode)
  if (!uploadedToR2 && db.engine !== 'PostgreSQL') {
    const localVault = getLocalVaultRoot();
    if (localVault) {
      try {
        const instDir = path.join(localVault, user.institutionId.replace(/[^A-Za-z0-9_-]/g, '_'));
        if (!fs.existsSync(instDir)) {
          fs.mkdirSync(instDir, { recursive: true });
        }
        const filePath = path.join(instDir, objectKey);
        fs.writeFileSync(filePath, fileBuffer);
        storageProvider = 'LOCAL_VAULT';
      } catch (fsErr: any) {
        res.status(500).json({
          error: `Failed to write document bytes to storage vault: ${fsErr.message}`,
          code: 'STORAGE_WRITE_ERROR'
        });
        return;
      }
    } else {
      res.status(503).json({
        error: 'Persistent document storage is not configured for production environment. Please configure Cloudflare R2 credentials (R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME) or PostgreSQL database URL.',
        code: 'STORAGE_CONFIG_ERROR'
      });
      return;
    }
  }

  const docRecord = {
    id: docId,
    institution_id: user.institutionId,
    title: (title || cleanFileName).trim(),
    category,
    entity_type: entityType,
    entity_id: entityId ? String(entityId) : null,
    file_name: cleanFileName,
    mime_type: mimeType.toLowerCase().trim(),
    size_bytes: fileBuffer.length,
    sha256_checksum: sha256Checksum,
    storage_provider: storageProvider,
    object_key: objectKey,
    uploaded_by: user.id,
    uploaded_by_name: user.fullName || user.username,
    uploaded_by_role: user.role,
    access_scope: effectiveAccessScope,
    is_deleted: false,
    version: 1,
    owner_type: entityType,
    owner_id: entityId ? String(entityId) : '',
    original_filename: cleanFileName,
    extension: path.extname(cleanFileName || '').toLowerCase(),
    visibility: effectiveAccessScope,
    is_archived: false,
    file_data_base64: base64Content,
    created_at: nowIso,
    updated_at: nowIso
  };

  if (db.engine === 'PostgreSQL') {
    try {
      await db.query(
        `INSERT INTO documents (
          id, institution_id, title, category, entity_type, entity_id,
          file_name, mime_type, size_bytes, sha256_checksum, storage_provider,
          object_key, uploaded_by, uploaded_by_name, uploaded_by_role,
          access_scope, is_deleted, version,
          owner_type, owner_id, original_filename, extension, visibility, is_archived,
          file_data_bytea, file_data_base64, created_at, updated_at
        ) VALUES (
          $1, $2, $3, $4, $5, $6,
          $7, $8, $9, $10, $11,
          $12, $13, $14, $15,
          $16, FALSE, 1,
          $17, $18, $19, $20, $21, FALSE,
          $22, $23, NOW(), NOW()
        )`,
        [
          docRecord.id,
          docRecord.institution_id,
          docRecord.title,
          docRecord.category,
          docRecord.entity_type,
          docRecord.entity_id,
          docRecord.file_name,
          docRecord.mime_type,
          docRecord.size_bytes,
          docRecord.sha256_checksum,
          docRecord.storage_provider,
          docRecord.object_key,
          docRecord.uploaded_by,
          docRecord.uploaded_by_name,
          docRecord.uploaded_by_role,
          docRecord.access_scope,
          docRecord.owner_type,
          docRecord.owner_id,
          docRecord.original_filename,
          docRecord.extension,
          docRecord.visibility,
          fileBuffer,
          base64Content
        ]
      );
    } catch (dbErr: any) {
      // Compensating Transaction Cleanup: Remove uploaded R2 object if DB insert failed
      if (uploadedToR2) {
        try {
          const r2 = getR2Client();
          if (r2) {
            await r2.send(
              new DeleteObjectCommand({
                Bucket: process.env.R2_BUCKET_NAME!,
                Key: objectKey
              })
            );
          }
        } catch {
          // Cleanup error ignored
        }
      }

      res.status(500).json({
        error: `Database metadata persistence failed: ${dbErr.message}`,
        code: 'DB_ERROR'
      });
      return;
    }
  }

  const state = db.getLocalState();
  if (!Array.isArray(state.documents)) state.documents = [];
  state.documents.unshift(docRecord);
  db.saveLocalState();

  const expiresAtMs = Date.now() + 15 * 60 * 1000;
  const sig = createSignedDownloadToken(docRecord.id, user.institutionId, expiresAtMs);

  broadcastSyncEvent(user.institutionId, {
    type: 'ENTITY_MUTATED',
    entityType: 'document',
    recordId: docRecord.id,
    action: 'CREATE',
    actorId: user.id,
    actorName: user.fullName
  });

  res.status(201).json({
    success: true,
    document: {
      ...docRecord,
      file_data_base64: undefined, // Do not bloat response payload with raw base64
      downloadUrl: `/api/v1/documents/${docRecord.id}/download?expires=${expiresAtMs}&sig=${sig}`
    }
  });
});

// ============================================================================
// 4. GENERATE SHORT-LIVED SIGNED DOWNLOAD URL
// ============================================================================
router.get('/:id/signed-url', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const docId = req.params.id;
  if (!hasSigningSecret()) {
    res.status(503).json({ error: 'Secure document signing is not configured.', code: 'DOCUMENT_SIGNING_NOT_CONFIGURED' });
    return;
  }
  const expiresInSeconds = Math.min(Math.max(Number(req.query.expiresIn) || 900, 1), 86400);

  const doc = await fetchDocumentById(docId);
  const access = await checkDocumentAccess(doc, user, false);
  if (!access.allowed) {
    res.status(access.status).json({ error: access.error, code: access.code });
    return;
  }

  const expiresAtMs = Date.now() + expiresInSeconds * 1000;
  const sig = createSignedDownloadToken(doc.id, doc.institution_id, expiresAtMs);

  res.json({
    documentId: doc.id,
    expiresAt: new Date(expiresAtMs).toISOString(),
    expiresAtMs,
    signature: sig,
    signedUrl: `/api/v1/documents/${doc.id}/download?expires=${expiresAtMs}&sig=${sig}`
  });
});

// ============================================================================
// 5. DOWNLOAD / PREVIEW DOCUMENT BYTES (SUPPORTS SIGNED URL OR BEARER TOKEN)
// ============================================================================
router.get(['/:id/download', '/:id/view'], async (req: Request, res: Response): Promise<void> => {
  const docId = req.params.id;
  const { expires, sig, inline } = req.query;

  const doc = await fetchDocumentById(docId);
  if (!doc || doc.is_deleted) {
    res.status(404).json({ error: 'Document not found.', code: 'DOCUMENT_NOT_FOUND' });
    return;
  }

  // Path A: Signed URL verification
  if (expires && sig) {
    if (!hasSigningSecret()) {
      res.status(503).json({ error: 'Secure document signing is not configured.', code: 'DOCUMENT_SIGNING_NOT_CONFIGURED' });
      return;
    }
    const expiresMs = Number(expires);
    if (isNaN(expiresMs) || Date.now() > expiresMs) {
      res.status(403).json({
        error: 'Signed download URL has expired. Request a new signed URL.',
        code: 'EXPIRED_SIGNED_URL'
      });
      return;
    }

    const validSig = verifySignedDownloadToken(doc.id, doc.institution_id, expiresMs, String(sig));
    if (!validSig) {
      res.status(403).json({
        error: 'Invalid cryptographic signature on download URL.',
        code: 'INVALID_SIGNED_URL'
      });
      return;
    }
  } else {
    // Path B: Require authenticated Bearer token
    await new Promise<void>(resolve => {
      authenticateToken(req as AuthenticatedRequest, res, () => resolve());
    });
    if (res.headersSent) return;

    const user = (req as AuthenticatedRequest).user!;
    const access = await checkDocumentAccess(doc, user, false);
    if (!access.allowed) {
      res.status(access.status).json({ error: access.error, code: access.code });
      return;
    }
  }

  let fileBytes: Buffer | null = null;

  // Retrieve bytes from Tier 1 (Cloudflare R2)
  if (doc.storage_provider === 'CLOUDFLARE_R2' && isR2Configured()) {
    try {
      const r2 = getR2Client()!;
      const r2Res = await r2.send(
        new GetObjectCommand({
          Bucket: process.env.R2_BUCKET_NAME!,
          Key: doc.object_key
        })
      );
      if (r2Res.Body) {
        const chunks: Uint8Array[] = [];
        for await (const chunk of r2Res.Body as any) {
          chunks.push(chunk);
        }
        fileBytes = Buffer.concat(chunks);
      }
    } catch (r2FetchErr: any) {
      console.warn('[DocumentRoutes] R2 fetch error, falling back to database bytea:', r2FetchErr.message);
    }
  }

  // Retrieve bytes from Tier 2 (PostgreSQL Database)
  if (!fileBytes && db.engine === 'PostgreSQL') {
    try {
      const rows = await db.query(
        'SELECT file_data_bytea, file_data_base64 FROM documents WHERE id = $1 LIMIT 1',
        [doc.id]
      );
      if (rows.length > 0) {
        if (rows[0].file_data_bytea) {
          fileBytes = Buffer.isBuffer(rows[0].file_data_bytea)
            ? rows[0].file_data_bytea
            : Buffer.from(rows[0].file_data_bytea);
        } else if (rows[0].file_data_base64) {
          fileBytes = Buffer.from(rows[0].file_data_base64, 'base64');
        }
      }
    } catch (dbFetchErr: any) {
      console.warn('[DocumentRoutes] PostgreSQL binary fetch error:', dbFetchErr.message);
    }
  }

  // Retrieve bytes from Tier 3 (Local Vault)
  if (!fileBytes) {
    const localVault = getLocalVaultRoot();
    if (localVault) {
      const vaultPath = path.join(
        localVault,
        doc.institution_id.replace(/[^A-Za-z0-9_-]/g, '_'),
        doc.object_key
      );
      if (fs.existsSync(vaultPath)) {
        fileBytes = fs.readFileSync(vaultPath);
      }
    }
  }

  // Retrieve bytes from local state base64 fallback
  if (!fileBytes && doc.file_data_base64) {
    fileBytes = Buffer.from(doc.file_data_base64, 'base64');
  }

  if (!fileBytes || fileBytes.length === 0) {
    res.status(404).json({
      error: 'Binary document content not found in persistent object storage or database vault.',
      code: 'STORAGE_OBJECT_MISSING'
    });
    return;
  }

  const actualSha256 = crypto.createHash('sha256').update(fileBytes).digest('hex');
  const isInlineView = inline === 'true' || req.path.endsWith('/view');

  res.setHeader('Content-Type', doc.mime_type || 'application/octet-stream');
  res.setHeader('Content-Length', String(fileBytes.length));
  res.setHeader('X-Document-SHA256', actualSha256);
  res.setHeader(
    'Content-Disposition',
    `${isInlineView ? 'inline' : 'attachment'}; filename="${doc.file_name}"`
  );
  res.status(200).send(fileBytes);
});

// ============================================================================
// 6. REPLACE DOCUMENT BYTES / METADATA
// ============================================================================
router.put('/:id', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const docId = req.params.id;
  const doc = await fetchDocumentById(docId);

  const access = await checkDocumentAccess(doc, user, true);
  if (!access.allowed) {
    res.status(access.status).json({ error: access.error, code: access.code });
    return;
  }

  const { title, fileName, mimeType, category } = req.body || {};
  const newFileName = fileName ? sanitizeFileName(fileName) : doc.file_name;
  const newMimeType = (mimeType || doc.mime_type).toLowerCase().trim();
  const newTitle = (title || doc.title).trim();
  const newCategory = category || doc.category || 'General';

  let newSize = doc.size_bytes;
  let newSha256 = doc.sha256_checksum;
  let newObjectKey = doc.object_key;
  let base64Content = doc.file_data_base64;
  let newBuffer = parseUploadBuffer(req.body);

  if (newBuffer) {
    const validation = validateFileBuffer(newFileName, newMimeType, newBuffer);
    if (!validation.valid) {
      res.status(validation.status).json({ error: validation.error, code: validation.code });
      return;
    }
    newSize = newBuffer.length;
    newSha256 = crypto.createHash('sha256').update(newBuffer).digest('hex');
    newObjectKey = `${docId}_v${(doc.version || 1) + 1}_${newFileName}`;
    base64Content = newBuffer.toString('base64');

    if (isR2Configured()) {
      try {
        const r2 = getR2Client()!;
        await r2.send(
          new PutObjectCommand({
            Bucket: process.env.R2_BUCKET_NAME!,
            Key: newObjectKey,
            Body: newBuffer,
            ContentType: newMimeType
          })
        );
      } catch (e: any) {
        console.warn('[DocumentRoutes] R2 replace upload error:', e.message);
      }
    }
  }

  const nextVersion = (doc.version || 1) + 1;
  const nowIso = new Date().toISOString();

  if (db.engine === 'PostgreSQL') {
    if (newBuffer) {
      await db.query(
        `UPDATE documents
         SET title = $1, category = $2, file_name = $3, mime_type = $4, size_bytes = $5,
             sha256_checksum = $6, object_key = $7, version = $8,
             file_data_bytea = $9, file_data_base64 = $10, updated_at = NOW()
         WHERE id = $11 AND institution_id = $12`,
        [
          newTitle,
          newCategory,
          newFileName,
          newMimeType,
          newSize,
          newSha256,
          newObjectKey,
          nextVersion,
          newBuffer,
          base64Content,
          docId,
          user.institutionId
        ]
      );
    } else {
      await db.query(
        `UPDATE documents
         SET title = $1, category = $2, file_name = $3, mime_type = $4, updated_at = NOW()
         WHERE id = $5 AND institution_id = $6`,
        [newTitle, newCategory, newFileName, newMimeType, docId, user.institutionId]
      );
    }
  }

  const state = db.getLocalState();
  const idx = (state.documents || []).findIndex(
    (d: any) => d.id === docId && d.institution_id === user.institutionId
  );
  const updatedDoc = {
    ...doc,
    title: newTitle,
    category: newCategory,
    file_name: newFileName,
    mime_type: newMimeType,
    size_bytes: newSize,
    sha256_checksum: newSha256,
    object_key: newObjectKey,
    version: nextVersion,
    file_data_base64: base64Content,
    updated_at: nowIso
  };
  if (idx !== -1) {
    state.documents[idx] = updatedDoc;
    db.saveLocalState();
  }

  res.json({
    success: true,
    document: {
      ...updatedDoc,
      file_data_base64: undefined
    }
  });
});

// ============================================================================
// 7. DELETE DOCUMENT
// ============================================================================
router.delete('/:id', authenticateToken, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const docId = req.params.id;
  const doc = await fetchDocumentById(docId);

  const access = await checkDocumentAccess(doc, user, true);
  if (!access.allowed) {
    res.status(access.status).json({ error: access.error, code: access.code });
    return;
  }

  if (db.engine === 'PostgreSQL') {
    await db.query(
      'UPDATE documents SET is_deleted = TRUE, updated_at = NOW() WHERE id = $1 AND institution_id = $2',
      [docId, user.institutionId]
    );
  } else {
    const state = db.getLocalState();
    const idx = (state.documents || []).findIndex(
      (d: any) => d.id === docId && d.institution_id === user.institutionId
    );
    if (idx !== -1) {
      state.documents[idx].is_deleted = true;
      state.documents[idx].updated_at = new Date().toISOString();
      db.saveLocalState();
    }
  }

  // Delete underlying R2 object if configured
  if (doc.storage_provider === 'CLOUDFLARE_R2' && isR2Configured()) {
    try {
      const r2 = getR2Client()!;
      await r2.send(
        new DeleteObjectCommand({
          Bucket: process.env.R2_BUCKET_NAME!,
          Key: doc.object_key
        })
      );
    } catch {
      // Ignore delete errors
    }
  }

  // Remove binary file from local vault if present
  const localVault = getLocalVaultRoot();
  if (localVault) {
    try {
      const vaultPath = path.join(
        localVault,
        doc.institution_id.replace(/[^A-Za-z0-9_-]/g, '_'),
        doc.object_key
      );
      if (fs.existsSync(vaultPath)) {
        fs.unlinkSync(vaultPath);
      }
    } catch {
      // Ignore unlink errors
    }
  }

  res.json({ success: true, id: docId, status: 'DELETED' });
});

export default router;
