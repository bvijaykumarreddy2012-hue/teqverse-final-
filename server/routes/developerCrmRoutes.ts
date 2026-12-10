import { Router, Response, NextFunction } from 'express';
import crypto from 'crypto';
import tls from 'node:tls';
import fs from 'node:fs/promises';
import path from 'node:path';
import { S3Client, PutObjectCommand, GetObjectCommand, ListObjectsV2Command, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { db } from '../db/connection';
import { authenticateToken, AuthenticatedRequest, requireRole } from '../middleware/auth';
import { ensureLicenseSchema } from '../services/licenseAuthority';
import { DEFAULT_ROLE_PERMISSIONS } from '../../src/services/permissionService';
import { ensurePlatformDataProtectionSchema } from '../services/platformDataProtection';
import { APP_VERSION } from '../../src/version';

const router = Router();

/**
 * Platform-owner authorization is deliberately stricter than the school
 * "Super Admin" role. The configured owner identity must match the active
 * PostgreSQL user, root institution, and platform-owner designation.
 */
async function requirePlatformOwner(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  const configuredOwnerId = String(process.env.TEQVERSE_PLATFORM_OWNER_USER_ID || '').trim();
  const configuredOwnerInstitutionId = String(process.env.TEQVERSE_PLATFORM_OWNER_INSTITUTION_ID || 'inst-teqverse-main').trim();
  if (!configuredOwnerId || !req.user || db.engine !== 'PostgreSQL' ||
      String(req.user.id) !== configuredOwnerId ||
      String(req.user.institutionId) !== configuredOwnerInstitutionId ||
      String(req.user.role || '').toLowerCase() !== 'platform owner') {
    res.status(403).json({ error: 'This account is not the configured TEQVERSE Platform Owner.', code: 'PLATFORM_OWNER_REQUIRED' });
    return;
  }
  try {
    const rows = await db.query(
      `SELECT u.id
         FROM users u
         JOIN institutions i ON i.id = u.institution_id
        WHERE u.id = $1
          AND u.institution_id = $2
          AND (i.id = 'inst-teqverse-main' OR LOWER(COALESCE(i.code,'')) = 'teqverse-01')
          AND COALESCE(u.is_active,FALSE) = TRUE
          AND LOWER(COALESCE(u.status,'')) = 'active'
        LIMIT 1`,
      [configuredOwnerId, configuredOwnerInstitutionId]
    );
    if (!rows.length) {
      res.status(403).json({ error: 'The configured Platform Owner account is not active in the platform institution.', code: 'PLATFORM_OWNER_REQUIRED' });
      return;
    }
    next();
  } catch (error: any) {
    console.error('[Platform Owner Authorization]', error?.message || error);
    res.status(503).json({ error: 'Platform Owner authorization is temporarily unavailable.', code: 'PLATFORM_OWNER_AUTH_UNAVAILABLE' });
  }
}
const ALLOWED_CLIENT_PERMISSIONS = new Set(['client.licenses.manage','client.view', 'client.support', 'client.tasks', 'client.mail.read', 'client.mail.reply', 'client.mail.send', 'app.health.view', 'app.logs.view', 'release.request', 'client.students.view', 'client.staff.view', 'client.data.export', 'client.data.import', 'client.roles.view', 'client.roles.manage', 'client.finance.view', 'client.quotations.manage', 'client.payments.view', 'client.backups.manage', 'client.audit.view', 'client.documents.manage']);

function audit(actorId: string, action: string, targetType: string, targetId: string, details: Record<string, unknown> = {}) {
  return db.query(
    `INSERT INTO developer_audit_events (id, actor_user_id, action, target_type, target_id, details)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
    [crypto.randomUUID(), actorId, action, targetType, targetId, JSON.stringify(details)]
  );
}

function validExpiry(value: unknown): Date | null {
  if (value === undefined || value === null || value === '') return null;
  const date = new Date(String(value));
  if (!Number.isFinite(date.getTime()) || date.getTime() <= Date.now()) return null;
  return date;
}

function certificateName(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value.filter(Boolean).join(', ') || undefined;
  return value || undefined;
}

let controlCentreSchemaReady: Promise<void> | null = null;
async function ensureControlCentreSchema(): Promise<void> {
  if (!controlCentreSchemaReady) controlCentreSchemaReady = (async () => {
    await db.query(`CREATE TABLE IF NOT EXISTS developer_application_errors (
      id varchar(64) PRIMARY KEY,
      institution_id varchar(128) NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
      actor_user_id varchar(128),
      source varchar(32) NOT NULL DEFAULT 'frontend',
      severity varchar(16) NOT NULL DEFAULT 'error',
      error_code varchar(128),
      message text NOT NULL,
      stack text,
      route varchar(512),
      method varchar(12),
      status_code integer,
      app_version varchar(64),
      user_agent varchar(512),
      created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
      resolved_at timestamptz,
      resolved_by varchar(128),
      resolution_note text
    )`);
    await db.query(`CREATE INDEX IF NOT EXISTS idx_developer_application_errors_tenant_time
      ON developer_application_errors(institution_id, created_at DESC)`);
    await db.query(`CREATE TABLE IF NOT EXISTS developer_client_quotations (
      id varchar(64) PRIMARY KEY, institution_id varchar(128) NOT NULL REFERENCES institutions(id),
      quotation_no varchar(64) NOT NULL UNIQUE, title varchar(256) NOT NULL, items jsonb NOT NULL DEFAULT '[]'::jsonb,
      subtotal numeric(14,2) NOT NULL DEFAULT 0, tax_amount numeric(14,2) NOT NULL DEFAULT 0,
      discount_amount numeric(14,2) NOT NULL DEFAULT 0, total_amount numeric(14,2) NOT NULL DEFAULT 0,
      currency varchar(8) NOT NULL DEFAULT 'INR', status varchar(32) NOT NULL DEFAULT 'DRAFT',
      valid_until date, notes text, created_by varchar(128) NOT NULL, created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP)`);
    await db.query(`CREATE INDEX IF NOT EXISTS idx_dev_quotes_institution ON developer_client_quotations(institution_id, created_at DESC)`);
    await db.query(`CREATE TABLE IF NOT EXISTS developer_client_payments (
      id varchar(64) PRIMARY KEY, institution_id varchar(128) NOT NULL REFERENCES institutions(id),
      quotation_id varchar(64) REFERENCES developer_client_quotations(id), amount numeric(14,2) NOT NULL,
      currency varchar(8) NOT NULL DEFAULT 'INR', payment_method varchar(64), provider varchar(64),
      transaction_reference varchar(256) NOT NULL, status varchar(32) NOT NULL DEFAULT 'PENDING',
      paid_at timestamptz, verified_by varchar(128), notes text, created_by varchar(128) NOT NULL,
      created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(provider, transaction_reference))`);
    await db.query(`CREATE INDEX IF NOT EXISTS idx_dev_payments_institution ON developer_client_payments(institution_id, created_at DESC)`);
    await db.query(`CREATE TABLE IF NOT EXISTS developer_backup_schedules (
      institution_id varchar(128) PRIMARY KEY REFERENCES institutions(id), enabled boolean NOT NULL DEFAULT true,
      full_interval_hours integer NOT NULL DEFAULT 24, incremental_interval_minutes integer NOT NULL DEFAULT 60,
      retention_days integer NOT NULL DEFAULT 30, last_full_at timestamptz, last_incremental_at timestamptz,
      updated_by varchar(128), updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP)`);
    await db.query(`CREATE TABLE IF NOT EXISTS developer_backup_runs (
      id varchar(64) PRIMARY KEY, institution_id varchar(128) NOT NULL REFERENCES institutions(id),
      snapshot_id varchar(180) NOT NULL UNIQUE, backup_type varchar(24) NOT NULL,
      storage_key text NOT NULL, sha256 varchar(64) NOT NULL, size_bytes bigint NOT NULL,
      table_count integer NOT NULL DEFAULT 0, record_count bigint NOT NULL DEFAULT 0,
      status varchar(24) NOT NULL DEFAULT 'COMPLETED', created_by varchar(128),
      created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP, verified_at timestamptz, error text)`);
    await db.query(`CREATE INDEX IF NOT EXISTS idx_dev_backup_runs_institution ON developer_backup_runs(institution_id, created_at DESC)`);
    await db.query(`CREATE TABLE IF NOT EXISTS developer_platform_backup_schedules (
      id varchar(16) PRIMARY KEY CHECK (id = 'platform'), enabled boolean NOT NULL DEFAULT true,
      full_interval_hours integer NOT NULL DEFAULT 24, incremental_interval_minutes integer NOT NULL DEFAULT 60,
      retention_days integer NOT NULL DEFAULT 36500, last_full_at timestamptz, last_incremental_at timestamptz,
      updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP)`);
    await db.query(`INSERT INTO developer_platform_backup_schedules(id) VALUES('platform') ON CONFLICT(id) DO NOTHING`);
    await db.query(`CREATE TABLE IF NOT EXISTS developer_platform_backup_runs (
      id varchar(64) PRIMARY KEY, snapshot_id varchar(180) NOT NULL UNIQUE, backup_type varchar(24) NOT NULL,
      storage_key text NOT NULL, sha256 varchar(64) NOT NULL, size_bytes bigint NOT NULL,
      table_count integer NOT NULL DEFAULT 0, record_count bigint NOT NULL DEFAULT 0,
      status varchar(24) NOT NULL DEFAULT 'COMPLETED', created_by varchar(128),
      created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP, verified_at timestamptz, error text)`);
    await db.query('CREATE INDEX IF NOT EXISTS idx_dev_platform_backup_runs_created ON developer_platform_backup_runs(created_at DESC)');
    await db.query(`CREATE SEQUENCE IF NOT EXISTS developer_client_code_seq START WITH 1 INCREMENT BY 1`);
    await db.query(`CREATE TABLE IF NOT EXISTS developer_client_codes (
      institution_id varchar(128) PRIMARY KEY REFERENCES institutions(id) ON DELETE CASCADE,
      client_code varchar(32) NOT NULL UNIQUE,
      created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`);
    await db.query(`INSERT INTO developer_client_codes (institution_id, client_code)
      SELECT i.id, 'TEQ-CL-' || LPAD(nextval('developer_client_code_seq')::text, 6, '0')
        FROM institutions i
       WHERE i.id <> 'teqverse-platform'
         AND UPPER(COALESCE(i.code,'')) <> 'TEQVERSE-PLATFORM'
         AND NOT EXISTS (SELECT 1 FROM developer_client_codes c WHERE c.institution_id = i.id)
       ORDER BY i.created_at NULLS FIRST, i.id
      ON CONFLICT (institution_id) DO NOTHING`);
  })().catch(error => { controlCentreSchemaReady = null; throw error; });
  return controlCentreSchemaReady;
}
interface BackupStorageConfig {
  provider: 'hostinger' | 'r2' | 'neon';
  endpoint: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  host: string;
  region: string;
  directory: string;
}

function backupStorageConfig(): BackupStorageConfig {
  const provider = String(process.env.BACKUP_STORAGE_PROVIDER || 'hostinger').trim().toLowerCase();
  if (provider === 'hostinger') {
    // Keep encrypted backups outside public_html. HOME is the hosting account's
    // persistent filesystem; operators may override this with an absolute path.
    const directory = path.resolve(String(
      process.env.HOSTINGER_BACKUP_DIR ||
      path.join(process.env.HOME || process.cwd(), '.teqverse-private-backups')
    ));
    if (directory === path.resolve(process.cwd(), 'public_html') ||
        directory.startsWith(path.resolve(process.cwd(), 'public_html') + path.sep)) {
      throw Object.assign(new Error('Hostinger backup directory must be outside the public web root.'), { code: 'BACKUP_DIRECTORY_PUBLICLY_ACCESSIBLE' });
    }
    return { provider: 'hostinger', endpoint: '', bucket: '', accessKeyId: '', secretAccessKey: '', host: '', region: '', directory };
  }

  const bucket = String(provider === 'neon'
    ? process.env.NEON_BACKUP_BUCKET || 'teqverse-erp-backups'
    : process.env.R2_BUCKET_NAME || '').trim();
  const accessKeyId = String(provider === 'neon'
    ? process.env.AWS_ACCESS_KEY_ID || process.env.NEON_STORAGE_ACCESS_KEY_ID || ''
    : process.env.R2_ACCESS_KEY_ID || '').trim();
  const secretAccessKey = String(provider === 'neon'
    ? process.env.AWS_SECRET_ACCESS_KEY || process.env.NEON_STORAGE_SECRET_ACCESS_KEY || ''
    : process.env.R2_SECRET_ACCESS_KEY || '').trim();
  const endpoint = String(provider === 'neon'
    ? process.env.AWS_ENDPOINT_URL_S3 || process.env.NEON_STORAGE_ENDPOINT || ''
    : process.env.R2_ENDPOINT || (process.env.R2_ACCOUNT_ID ? `https://${String(process.env.R2_ACCOUNT_ID).trim()}.r2.cloudflarestorage.com` : '')).trim();
  const region = String(provider === 'neon' ? process.env.AWS_REGION || 'us-east-2' : 'auto').trim();
  if (provider !== 'r2' && provider !== 'neon') {
    throw Object.assign(new Error('BACKUP_STORAGE_PROVIDER must be hostinger, r2, or neon.'), { code: 'BACKUP_STORAGE_PROVIDER_INVALID' });
  }
  const missing = [
    ...(!endpoint ? [provider === 'neon' ? 'AWS_ENDPOINT_URL_S3' : 'R2_ACCOUNT_ID or R2_ENDPOINT'] : []),
    ...(!accessKeyId ? [provider === 'neon' ? 'AWS_ACCESS_KEY_ID' : 'R2_ACCESS_KEY_ID'] : []),
    ...(!secretAccessKey ? [provider === 'neon' ? 'AWS_SECRET_ACCESS_KEY' : 'R2_SECRET_ACCESS_KEY'] : []),
    ...(!bucket ? [provider === 'neon' ? 'NEON_BACKUP_BUCKET' : 'R2_BUCKET_NAME'] : [])
  ];
  if (missing.length) throw Object.assign(new Error('Durable backup storage is not configured.'), { code: 'BACKUP_STORAGE_NOT_CONFIGURED', missing });
  let parsed: URL;
  try { parsed = new URL(endpoint); } catch {
    throw Object.assign(new Error('Backup storage endpoint must be a valid HTTPS URL.'), { code: 'BACKUP_STORAGE_ENDPOINT_INVALID' });
  }
  const validHost = provider === 'neon'
    ? parsed.hostname.toLowerCase().endsWith('.storage.c-7.us-east-2.aws.neon.tech') || parsed.hostname.toLowerCase().endsWith('.storage.neon.tech')
    : parsed.hostname.toLowerCase().endsWith('.r2.cloudflarestorage.com');
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.search || parsed.hash ||
      !validHost || (parsed.pathname !== '/' && parsed.pathname !== '')) {
    throw Object.assign(new Error('Backup storage endpoint must be an HTTPS endpoint for the selected provider.'), { code: 'BACKUP_STORAGE_ENDPOINT_INVALID' });
  }
  return { provider: provider as 'r2'|'neon', endpoint: parsed.origin, host: parsed.hostname, bucket, accessKeyId, secretAccessKey, region, directory: '' };
}
function probeTls(host: string): Promise<{
  ok: boolean; protocol?: string; code?: string; message?: string;
  remoteAddress?: string; authorizationError?: string;
  certificate?: { subject?: string; issuer?: string; validFrom?: string; validTo?: string; fingerprint256?: string };
}> {
  return new Promise(resolve => {
    let settled = false;
    const finish = (result: {
      ok: boolean; protocol?: string; code?: string; message?: string;
      remoteAddress?: string; authorizationError?: string;
      certificate?: { subject?: string; issuer?: string; validFrom?: string; validTo?: string; fingerprint256?: string };
    }) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };
    const socket = tls.connect({ host, port: 443, servername: host, minVersion: 'TLSv1.2', rejectUnauthorized: true }, () => {
      const peer = socket.getPeerCertificate();
      const certificate = peer && Object.keys(peer).length ? {
        subject: certificateName(peer.subject?.CN),
        issuer: certificateName(peer.issuer?.CN),
        validFrom: peer.valid_from,
        validTo: peer.valid_to,
        fingerprint256: peer.fingerprint256
      } : undefined;
      const protocol = socket.getProtocol() || undefined;
      const remoteAddress = socket.remoteAddress;
      socket.end();
      finish({ ok: true, protocol, remoteAddress, certificate });
    });
    socket.setTimeout(7000, () => socket.destroy(new Error('TLS handshake timed out')));
    socket.once('error', error => {
      let certificate: { subject?: string; issuer?: string; validFrom?: string; validTo?: string; fingerprint256?: string } | undefined;
      try {
        const peer = socket.getPeerCertificate();
        if (peer && Object.keys(peer).length) certificate = {
          subject: certificateName(peer.subject?.CN),
          issuer: certificateName(peer.issuer?.CN),
          validFrom: peer.valid_from,
          validTo: peer.valid_to,
          fingerprint256: peer.fingerprint256
        };
      } catch { /* Peer certificate may be unavailable after an early handshake failure. */ }
      finish({
        ok: false,
        code: (error as NodeJS.ErrnoException).code || 'TLS_ERROR',
        message: error.message,
        remoteAddress: socket.remoteAddress,
        authorizationError: typeof socket.authorizationError === 'string' ? socket.authorizationError : undefined,
        certificate
      });
    });
  });
}

let backupStorageTlsCheck: { key: string; promise: Promise<void> } | null = null;
let backupStorageTlsFailureKey: string | null = null;
let backupStorageTlsFailureUntil = 0;
let backupStorageTlsLastFailure: unknown = null;
const BACKUP_TLS_FAILURE_COOLDOWN_MS = 5 * 60 * 1000;

async function verifyBackupStorageTls(config: BackupStorageConfig, forceFreshCheck = false): Promise<void> {
  const checkKey = `${config.provider}:${config.host}`;
  if (!forceFreshCheck && backupStorageTlsFailureKey === checkKey &&
      backupStorageTlsFailureUntil > Date.now() && backupStorageTlsLastFailure) {
    throw backupStorageTlsLastFailure;
  }
  if (backupStorageTlsFailureUntil <= Date.now() || backupStorageTlsFailureKey !== checkKey) {
    backupStorageTlsFailureKey = null;
    backupStorageTlsFailureUntil = 0;
    backupStorageTlsLastFailure = null;
  }
  if (!forceFreshCheck && backupStorageTlsCheck?.key === checkKey) {
    return backupStorageTlsCheck.promise;
  }

  const checkPromise = (async () => {
    const configured = await probeTls(config.host);
    if (configured.ok) {
      if (backupStorageTlsFailureKey === checkKey) {
        backupStorageTlsFailureKey = null;
        backupStorageTlsFailureUntil = 0;
        backupStorageTlsLastFailure = null;
      }
      console.log(`[Developer Backup Storage] ${config.provider.toUpperCase()} TLS handshake verified (${config.host}, ${configured.protocol || 'TLS'}).`);
      return;
    }

    if (config.provider === 'neon') {
      console.error(`[Developer Backup Storage] Neon Object Storage TLS failed (${config.host}, ${configured.code || 'TLS_ERROR'}). ${configured.message || ''}`);
      throw Object.assign(new Error(`Neon Object Storage TLS verification failed for ${config.host}. Check endpoint availability and Hostinger outbound HTTPS connectivity.`), { code: 'BACKUP_NEON_TLS_HANDSHAKE_FAILED' });
    }
    const [generic, cloudflareControl, publicHttpsControl] = await Promise.all([
      probeTls('r2.cloudflarestorage.com'),
      probeTls('cloudflare.com'),
      probeTls('example.com')
    ]);
    const describe = (label: string, result: Awaited<ReturnType<typeof probeTls>>) => {
      const certificate = result.certificate
        ? `, cert subject=${result.certificate.subject || 'unknown'}, issuer=${result.certificate.issuer || 'unknown'}, validTo=${result.certificate.validTo || 'unknown'}, fingerprint256=${result.certificate.fingerprint256 || 'unknown'}`
        : '';
      return `${label}=${result.ok ? 'OK' : result.code || 'TLS_ERROR'}${result.protocol ? `/${result.protocol}` : ''}${result.remoteAddress ? ` remote=${result.remoteAddress}` : ''}${result.authorizationError ? ` authorization=${result.authorizationError}` : ''}${certificate}`;
    };
    console.error(
      `[Developer Backup Storage] R2 TLS diagnostic: configured host ${config.host} (${describe('configured', configured)}); ${describe('generic-r2', generic)}; ${describe('cloudflare-control', cloudflareControl)}; ${describe('public-https-control', publicHttpsControl)}. No credentials or account identifiers are logged.`
    );
    const controlsReachable = cloudflareControl.ok && publicHttpsControl.ok;
    const guidance = controlsReachable
      ? 'General outbound HTTPS works; investigate the R2 endpoint/account endpoint configuration and Cloudflare R2 service status.'
      : 'General outbound HTTPS TLS checks also fail; investigate Hostinger outbound TLS interception, CA trust store, or host-level networking before changing R2 configuration.';
    throw Object.assign(new Error(`R2 TLS handshake failed for ${config.host}. ${guidance}`), { code: 'BACKUP_R2_TLS_HANDSHAKE_FAILED' });
  })().catch(error => {
    if (backupStorageTlsCheck?.promise === checkPromise) {
      backupStorageTlsCheck = null;
      backupStorageTlsFailureKey = checkKey;
      backupStorageTlsLastFailure = error;
      backupStorageTlsFailureUntil = Date.now() + BACKUP_TLS_FAILURE_COOLDOWN_MS;
    }
    throw error;
  });
  backupStorageTlsCheck = { key: checkKey, promise: checkPromise };
  return checkPromise;
}

function backupObjectClient(config: BackupStorageConfig): S3Client {
  return new S3Client({
    region: config.region,
    endpoint: config.endpoint,
    // R2 is S3-compatible; path-style addressing avoids bucket-prefixed TLS/SNI.
    forcePathStyle: true,
    maxAttempts: 3,
    requestHandler: { connectionTimeout: 8000, socketTimeout: 15000 },
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
    credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey }
  });
}
function safeBackupPath(config: BackupStorageConfig, storageKey: string): string {
  const parts = storageKey.split('/');
  if (!parts.length || parts.some(part => !part || part === '.' || part === '..' || !/^[a-zA-Z0-9._-]+$/.test(part))) {
    throw Object.assign(new Error('Invalid backup storage key.'), { code: 'BACKUP_STORAGE_KEY_INVALID' });
  }
  const target = path.resolve(config.directory, ...parts);
  if (!target.startsWith(config.directory + path.sep)) {
    throw Object.assign(new Error('Backup path escaped the configured storage directory.'), { code: 'BACKUP_STORAGE_KEY_INVALID' });
  }
  return target;
}
async function writeBackupObject(config: BackupStorageConfig, storageKey: string, payload: Buffer): Promise<void> {
  if (config.provider !== 'hostinger') {
    const client = backupObjectClient(config);
    await client.send(new PutObjectCommand({ Bucket: config.bucket, Key: storageKey, Body: payload, ContentType: 'application/octet-stream' }));
    return;
  }
  const target = safeBackupPath(config, storageKey);
  await fs.mkdir(path.dirname(target), { recursive: true, mode: 0o700 });
  await fs.chmod(path.dirname(target), 0o700);
  await fs.writeFile(target, payload, { flag: 'wx', mode: 0o600 });
}
async function readBackupObject(config: BackupStorageConfig, storageKey: string): Promise<Buffer> {
  if (config.provider !== 'hostinger') {
    const object = await backupObjectClient(config).send(new GetObjectCommand({ Bucket: config.bucket, Key: storageKey }));
    return readS3Body(object.Body);
  }
  return fs.readFile(safeBackupPath(config, storageKey));
}
async function listBackupObjects(config: BackupStorageConfig, prefix: string): Promise<Array<{key:string; lastModified:Date}>> {
  if (config.provider !== 'hostinger') {
    const result = await backupObjectClient(config).send(new ListObjectsV2Command({ Bucket: config.bucket, Prefix: prefix, MaxKeys: 1000 }));
    return (result.Contents || []).filter(item => Boolean(item.Key)).map(item => ({ key: String(item.Key), lastModified: item.LastModified || new Date(0) }));
  }
  const directory = safeBackupPath(config, prefix + 'placeholder').replace(/placeholder$/, '');
  let entries: any[] = [];
  try { entries = await fs.readdir(directory, { withFileTypes: true }); }
  catch (error: any) { if (error?.code === 'ENOENT') return []; throw error; }
  const result: Array<{key:string;lastModified:Date}> = [];
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith('.enc')) continue;
    const key = prefix + entry.name;
    const stat = await fs.stat(safeBackupPath(config, key));
    result.push({ key, lastModified: stat.mtime });
  }
  return result;
}
async function deleteBackupObject(config: BackupStorageConfig, storageKey: string): Promise<void> {
  if (config.provider !== 'hostinger') {
    await backupObjectClient(config).send(new DeleteObjectCommand({ Bucket: config.bucket, Key: storageKey }));
    return;
  }
  await fs.unlink(safeBackupPath(config, storageKey));
}
function backupEncryptionKey(): Buffer {
  const secret = process.env.TEQVERSE_BACKUP_ENCRYPTION_KEY || process.env.JWT_SECRET;
  if (!secret || secret.length < 32) throw Object.assign(new Error('Set TEQVERSE_BACKUP_ENCRYPTION_KEY (32+ characters) or a strong JWT_SECRET.'), { code: 'BACKUP_ENCRYPTION_KEY_MISSING' });
  return crypto.createHash('sha256').update(secret).digest();
}
async function readS3Body(body: any): Promise<Buffer> {
  if (!body) throw new Error('Backup object has no body');
  if (typeof body.transformToByteArray === 'function') return Buffer.from(await body.transformToByteArray());
  const chunks: Buffer[] = [];
  for await (const chunk of body) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks);
}
async function createInstitutionBackup(institutionId: string, actorId: string, backupType: 'PRE_CHANGE'|'FULL'|'INCREMENTAL', forceFreshTlsCheck = false): Promise<any> {
  return db.runWithTenantContext(institutionId, async () => {
  await ensureControlCentreSchema();
  const key = backupEncryptionKey();
  const storage = backupStorageConfig();
  if (storage.provider !== 'hostinger') await verifyBackupStorageTls(storage, forceFreshTlsCheck);
  const tables = await db.query(`SELECT c.table_name,
      BOOL_OR(c.column_name = 'updated_at') AS has_updated_at,
      BOOL_OR(c.column_name = 'created_at') AS has_created_at
    FROM information_schema.columns c
    JOIN information_schema.tables t
      ON t.table_schema = c.table_schema AND t.table_name = c.table_name
     AND t.table_type = 'BASE TABLE'
    WHERE c.table_schema = 'public' AND c.column_name IN ('institution_id','updated_at','created_at')
    GROUP BY c.table_name
    HAVING BOOL_OR(c.column_name = 'institution_id')
    ORDER BY c.table_name`);
  const scheduleRows = await db.query('SELECT last_incremental_at FROM developer_backup_schedules WHERE institution_id = $1', [institutionId]);
  const watermark = backupType === 'INCREMENTAL' ? scheduleRows[0]?.last_incremental_at : null;
  const data: Record<string, any[]> = {};
  let recordCount = 0;
  for (const table of tables) {
    const tableName = String(table.table_name);
    if (!/^[a-zA-Z0-9_]+$/.test(tableName) || tableName.startsWith('developer_backup_')) continue;
    const hasUpdated = table.has_updated_at || table.has_created_at;
    const timestampColumn = table.has_updated_at ? 'updated_at' : 'created_at';
    const rows = backupType === 'INCREMENTAL' && watermark && hasUpdated
      ? await db.query(`SELECT * FROM "${tableName}" WHERE institution_id = $1 AND "${timestampColumn}" >= $2`, [institutionId, watermark])
      : await db.query(`SELECT * FROM "${tableName}" WHERE institution_id = $1`, [institutionId]);
    if (rows.length) { data[tableName] = rows; recordCount += rows.length; }
  }
  const snapshot = { formatVersion: 1, institutionId, backupType, createdAt: new Date().toISOString(), tables: data };
  const plaintext = Buffer.from(JSON.stringify(snapshot));
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const payload = Buffer.concat([Buffer.from('TVB1'), iv, cipher.getAuthTag(), encrypted]);
  const checksum = crypto.createHash('sha256').update(payload).digest('hex');
  const snapshotId = `tvb-${institutionId}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
  const storageKey = `backups/${institutionId}/${snapshotId}.enc`;
  await writeBackupObject(storage, storageKey, payload);
  const storedPayload = await readBackupObject(storage, storageKey);
  const storedChecksum = crypto.createHash('sha256').update(storedPayload).digest('hex');
  if (storedChecksum !== checksum) throw Object.assign(new Error('Uploaded backup failed read-after-write SHA-256 verification.'), { code: 'BACKUP_READBACK_CHECKSUM_MISMATCH' });
  await db.query(`INSERT INTO developer_backup_runs
    (id,institution_id,snapshot_id,backup_type,storage_key,sha256,size_bytes,table_count,record_count,status,created_by,verified_at)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'COMPLETED',$10,CURRENT_TIMESTAMP)`,
    [crypto.randomUUID(), institutionId, snapshotId, backupType, storageKey, checksum, payload.length, Object.keys(data).length, recordCount, actorId]);
  if (backupType === 'FULL') await db.query(`INSERT INTO developer_backup_schedules(institution_id,last_full_at,last_incremental_at)
    VALUES($1,CURRENT_TIMESTAMP,NULL) ON CONFLICT(institution_id) DO UPDATE SET last_full_at=CURRENT_TIMESTAMP, updated_at=CURRENT_TIMESTAMP`, [institutionId]);
  if (backupType === 'INCREMENTAL') await db.query(`INSERT INTO developer_backup_schedules(institution_id,last_incremental_at)
    VALUES($1,CURRENT_TIMESTAMP) ON CONFLICT(institution_id) DO UPDATE SET last_incremental_at=CURRENT_TIMESTAMP, updated_at=CURRENT_TIMESTAMP`, [institutionId]);
  // Never silently delete historical recovery points. Archival is a separate approved operation.
  return { snapshotId, storageKey, sha256: checksum, sizeBytes: payload.length, tableCount: Object.keys(data).length, recordCount, backupType };
  });
}
async function createPlatformBackup(actorId: string, backupType: 'FULL'|'INCREMENTAL'): Promise<any> {
  await ensureControlCentreSchema();
  const key = backupEncryptionKey();
  const storage = backupStorageConfig();
  if (storage.provider !== 'hostinger') await verifyBackupStorageTls(storage);
  const scheduleRows = await db.query("SELECT last_incremental_at FROM developer_platform_backup_schedules WHERE id='platform' LIMIT 1");
  const watermark = backupType === 'INCREMENTAL' ? scheduleRows[0]?.last_incremental_at : null;
  const catalog = await db.query(`
    SELECT t.table_name, BOOL_OR(c.column_name='institution_id') AS has_institution_id,
           BOOL_OR(c.column_name='updated_at') AS has_updated_at, BOOL_OR(c.column_name='created_at') AS has_created_at
      FROM information_schema.tables t JOIN information_schema.columns c ON c.table_schema=t.table_schema AND c.table_name=t.table_name
     WHERE t.table_schema='public' AND t.table_type='BASE TABLE'
       AND t.table_name NOT LIKE 'developer_backup_%' AND t.table_name NOT LIKE 'developer_platform_backup_%'
     GROUP BY t.table_name HAVING NOT BOOL_OR(c.column_name='institution_id') OR t.table_name='teqverse_data_change_events'
     ORDER BY t.table_name`);
  const tables: Record<string, any[]> = {}; let recordCount=0;
  for (const item of catalog) {
    const name=String(item.table_name); if (!/^[a-zA-Z0-9_]+$/.test(name)) continue;
    const hasTime=Boolean(item.has_updated_at||item.has_created_at), timeCol=item.has_updated_at?'updated_at':'created_at';
    let rows:any[];
    if(name==='teqverse_data_change_events') rows=backupType==='INCREMENTAL'&&watermark
      ? await db.query(`SELECT * FROM "${name}" WHERE institution_id IS NULL AND created_at >= $1 ORDER BY event_id`,[watermark])
      : await db.query(`SELECT * FROM "${name}" WHERE institution_id IS NULL ORDER BY event_id`);
    else if(item.has_institution_id) rows=backupType==='INCREMENTAL'&&watermark&&hasTime
      ? await db.query(`SELECT * FROM "${name}" WHERE institution_id IS NULL AND "${timeCol}" >= $1`,[watermark])
      : await db.query(`SELECT * FROM "${name}" WHERE institution_id IS NULL`);
    else if(backupType==='INCREMENTAL'&&watermark&&hasTime) rows=await db.query(`SELECT * FROM "${name}" WHERE "${timeCol}" >= $1`,[watermark]);
    else rows=await db.query(`SELECT * FROM "${name}"`);
    if(rows.length){tables[name]=rows;recordCount+=rows.length;}
  }
  const snapshot={formatVersion:1,scope:'PLATFORM',institutionId:null,backupType,createdAt:new Date().toISOString(),tables};
  const plain=Buffer.from(JSON.stringify(snapshot)),iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',key,iv);
  const encrypted=Buffer.concat([cipher.update(plain),cipher.final()]),payload=Buffer.concat([Buffer.from('TVB1'),iv,cipher.getAuthTag(),encrypted]);
  const checksum=crypto.createHash('sha256').update(payload).digest('hex');
  const snapshotId=`tvp-${Date.now()}-${crypto.randomBytes(6).toString('hex')}`,storageKey=`backups/platform/${snapshotId}.enc`;
  await writeBackupObject(storage,storageKey,payload);
  const readback=await readBackupObject(storage,storageKey);
  if(crypto.createHash('sha256').update(readback).digest('hex')!==checksum) throw Object.assign(new Error('Platform backup read-after-write checksum mismatch.'),{code:'PLATFORM_BACKUP_READBACK_CHECKSUM_MISMATCH'});
  await db.query(`INSERT INTO developer_platform_backup_runs
    (id,snapshot_id,backup_type,storage_key,sha256,size_bytes,table_count,record_count,status,created_by,verified_at)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,'COMPLETED',$9,CURRENT_TIMESTAMP)`,
    [crypto.randomUUID(),snapshotId,backupType,storageKey,checksum,payload.length,Object.keys(tables).length,recordCount,actorId]);
  await db.query("UPDATE developer_platform_backup_schedules SET last_full_at=CASE WHEN $1='FULL' THEN CURRENT_TIMESTAMP ELSE last_full_at END,last_incremental_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id='platform'",[backupType]);
  return {snapshotId,storageKey,sha256:checksum,sizeBytes:payload.length,tableCount:Object.keys(tables).length,recordCount,backupType,scope:'PLATFORM'};
}

async function requireActiveDeveloper(userId: string): Promise<boolean> {
  const rows = await db.query(`SELECT id FROM platform_developers WHERE user_id=$1 AND status='ACTIVE'
    AND (expires_at IS NULL OR expires_at>CURRENT_TIMESTAMP) LIMIT 1`, [userId]);
  return rows.length > 0;
}
router.use(authenticateToken, async (_req, res, next) => {
  if (db.engine !== 'PostgreSQL') {
    res.status(503).json({ error: 'Developer CRM requires the authoritative PostgreSQL database', code: 'DEVELOPER_CRM_DATABASE_REQUIRED' });
    return;
  }
  try { await ensureControlCentreSchema(); next(); }
  catch (error: any) { console.error('[Developer Control Centre Schema]', error?.message || error); res.status(503).json({ error: 'Developer control-centre schema is unavailable', code: 'DEVELOPER_CONTROL_SCHEMA_UNAVAILABLE' }); }
});

// Owner-only: developer directory
router.get('/owner/developers', requirePlatformOwner, async (_req: AuthenticatedRequest, res: Response) => {
  try {
    const rows = await db.query(
      `SELECT d.id, d.user_id, u.full_name, u.email, u.username, d.status, d.expires_at,
              d.created_at, d.revoked_at,
              (SELECT COUNT(*)::int FROM developer_client_grants g WHERE g.developer_id = d.id AND g.is_active = TRUE) AS active_client_grants
       FROM platform_developers d
       JOIN users u ON u.id = d.user_id
       ORDER BY d.created_at DESC`
    );
    res.json({ success: true, developers: rows });
  } catch (error: any) {
    res.status(503).json({ error: 'Developer directory unavailable', code: 'DEVELOPER_CRM_UNAVAILABLE' });
  }
});

// Owner-only: create a dedicated platform Developer account and send a one-time activation link.
router.post('/owner/developers/invite', requirePlatformOwner, async (req: AuthenticatedRequest, res: Response) => {
  const fullName = String(req.body?.fullName || '').trim();
  const email = String(req.body?.email || '').trim().toLowerCase();
  if (!fullName || fullName.length > 256 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({ error: 'A valid full name and email address are required', code: 'INVALID_DEVELOPER_INVITE' });
    return;
  }

  const resendKey = process.env.RESEND_API_KEY;
  const fromEmail = process.env.RESEND_FROM_EMAIL;
  if (!resendKey || !fromEmail) {
    res.status(503).json({ error: 'Developer invitation email is not configured. Configure Resend before inviting accounts.', code: 'DEVELOPER_EMAIL_NOT_CONFIGURED' });
    return;
  }

  try {
    const existing = await db.query(
      'SELECT id, role FROM users WHERE LOWER(email) = $1 LIMIT 1',
      [email]
    );
    if (existing.length) {
      res.status(409).json({ error: 'An account with this email already exists. Do not elevate an existing school account; use a separately provisioned Developer identity.', code: 'DEVELOPER_EMAIL_EXISTS' });
      return;
    }

    const platformRows = await db.query(
      `INSERT INTO institutions (id, code, name, academic_year, country, city, state)
       VALUES ('teqverse-platform', 'TEQVERSE-PLATFORM', 'TEQVERSE Platform', '2026-2027', 'India', 'Hyderabad', 'Telangana')
       ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name
       RETURNING id`
    );
    const institutionId = String(platformRows[0].id);
    const userId = crypto.randomUUID();
    const developerId = crypto.randomUUID();
    const username = `dev-${crypto.randomBytes(5).toString('hex')}`;
    const activationToken = `act-${crypto.randomBytes(32).toString('hex')}`;
    const activationExpiresAt = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString();

    await db.query(
      `INSERT INTO users
        (id, institution_id, username, email, password_hash, password_salt, full_name, role,
         designation, status, is_active, activation_token, activation_expires_at, created_by)
       VALUES ($1, $2, $3, $4, NULL, NULL, $5, 'Developer',
         'Platform Developer', 'Pending Activation', FALSE, $6, $7, $8)`,
      [userId, institutionId, username, email, fullName, activationToken, activationExpiresAt, req.user!.id]
    );

    const developerRows = await db.query(
      `INSERT INTO platform_developers (id, user_id, status, created_by_user_id)
       VALUES ($1, $2, 'ACTIVE', $3)
       RETURNING id, user_id, status, expires_at, created_at`,
      [developerId, userId, req.user!.id]
    );

    const publicAppUrl = (process.env.PUBLIC_APP_URL || 'https://teqverse.in').replace(/\/$/, '');
    const activationUrl = `${publicAppUrl}/?activate=${encodeURIComponent(activationToken)}`;
    const safeName = fullName.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char] || char));
    const mail = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: fromEmail,
        to: [email],
        subject: 'Activate your TEQVERSE Developer account',
        html: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;color:#172033"><h2>TEQVERSE Developer invitation</h2><p>Hello ${safeName},</p><p>A dedicated Developer account has been created for you. Set your private password using the secure, single-use link below.</p><p><a href="${activationUrl}" style="display:inline-block;padding:12px 20px;background:#2563eb;color:#fff;text-decoration:none;border-radius:8px">Activate Developer Account</a></p><p>This link expires in 48 hours and can only be used once. If you were not expecting this invitation, you can ignore this email.</p></div>`
      })
    });

    if (!mail.ok) {
      const detail = await mail.text().catch(() => '');
      console.error('[Developer Invite Email] Resend failed:', mail.status, detail.slice(0, 300));
      await db.query("UPDATE platform_developers SET status = 'REVOKED', revoked_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = $1", [developerId]);
      await db.query("UPDATE users SET status = 'Invite Failed', is_active = FALSE, activation_token = NULL, activation_expires_at = NULL, updated_at = CURRENT_TIMESTAMP WHERE id = $1", [userId]);
      await audit(req.user!.id, 'DEVELOPER_INVITE_EMAIL_FAILED', 'developer', developerId);
      res.status(503).json({ error: 'Invitation email could not be sent. The unactivated account has been disabled.', code: 'DEVELOPER_INVITE_EMAIL_FAILED' });
      return;
    }

    await audit(req.user!.id, 'DEVELOPER_INVITED', 'developer', developerId, { email, username });
    res.status(201).json({
      success: true,
      message: 'Developer invitation sent. The recipient must set a password using the one-time email link.',
      developer: { ...developerRows[0], full_name: fullName, email, username, activation_expires_at: activationExpiresAt }
    });
  } catch (error: any) {
    console.error('[Developer Invite] Failed:', error?.message || error);
    res.status(503).json({ error: 'Could not create Developer invitation', code: 'DEVELOPER_INVITE_FAILED' });
  }
});

// Owner-only: activate an existing application user as a developer.
// The user account must already exist; this endpoint never creates credentials or elevates a school role.
router.post('/owner/developers', requirePlatformOwner, async (req: AuthenticatedRequest, res: Response) => {
  const userId = String(req.body?.userId || '').trim();
  const expiryInput = req.body?.expiresAt;
  const expiresAt = validExpiry(expiryInput);
  if (!userId || (expiryInput && !expiresAt)) {
    res.status(400).json({ error: 'A valid existing userId and optional future expiresAt are required', code: 'INVALID_DEVELOPER_INPUT' });
    return;
  }
  try {
    const users = await db.query(
      'SELECT id, role FROM users WHERE id = $1 LIMIT 1',
      [userId]
    );
    if (!users.length) {
      res.status(404).json({ error: 'User account not found', code: 'USER_NOT_FOUND' });
      return;
    }
    if (String(users[0].role || '').trim().toLowerCase() !== 'developer') {
      res.status(409).json({ error: 'Only a separately provisioned Developer-role account can be activated. Existing school roles are never elevated by this endpoint.', code: 'DEVELOPER_ROLE_REQUIRED' });
      return;
    }
    const id = crypto.randomUUID();
    const rows = await db.query(
      `INSERT INTO platform_developers (id, user_id, status, expires_at, created_by_user_id)
       VALUES ($1, $2, 'ACTIVE', $3, $4)
       ON CONFLICT (user_id) DO UPDATE SET status = 'ACTIVE', expires_at = EXCLUDED.expires_at,
         revoked_at = NULL, updated_at = CURRENT_TIMESTAMP
       RETURNING id, user_id, status, expires_at, created_at`,
      [id, userId, expiresAt, req.user!.id]
    );
    await audit(req.user!.id, 'DEVELOPER_ACTIVATED', 'developer', rows[0].id);
    res.status(201).json({ success: true, developer: rows[0] });
  } catch (error: any) {
    res.status(503).json({ error: 'Could not activate developer', code: 'DEVELOPER_WRITE_FAILED' });
  }
});

// Owner-only: suspend/revoke developer access and all client grants.
router.patch('/owner/developers/:developerId/status', requirePlatformOwner, async (req: AuthenticatedRequest, res: Response) => {
  const status = String(req.body?.status || '').toUpperCase();
  if (!['ACTIVE', 'SUSPENDED', 'REVOKED'].includes(status)) {
    res.status(400).json({ error: 'Status must be ACTIVE, SUSPENDED, or REVOKED', code: 'INVALID_STATUS' });
    return;
  }
  try {
    const rows = await db.query(
      `UPDATE platform_developers SET status = $2,
         revoked_at = CASE WHEN $2 = 'REVOKED' THEN CURRENT_TIMESTAMP ELSE NULL END,
         updated_at = CURRENT_TIMESTAMP WHERE id = $1
       RETURNING id, user_id, status, expires_at`,
      [req.params.developerId, status]
    );
    if (!rows.length) {
      res.status(404).json({ error: 'Developer not found', code: 'DEVELOPER_NOT_FOUND' });
      return;
    }
    if (status !== 'ACTIVE') {
      await db.query('UPDATE developer_client_grants SET is_active = FALSE, updated_at = CURRENT_TIMESTAMP WHERE developer_id = $1', [req.params.developerId]);
    }
    await audit(req.user!.id, 'DEVELOPER_STATUS_CHANGED', 'developer', req.params.developerId, { status });
    res.json({ success: true, developer: rows[0] });
  } catch {
    res.status(503).json({ error: 'Could not update developer status', code: 'DEVELOPER_WRITE_FAILED' });
  }
});

// Owner-only: list client institutions without exposing school users or student data.
router.get('/owner/clients', requirePlatformOwner, async (_req: AuthenticatedRequest, res: Response) => {
  try {
    const rows = await db.query(
      `SELECT i.id, i.code, i.name, i.city, i.state,
              (SELECT COUNT(*)::int FROM developer_client_grants g WHERE g.institution_id = i.id AND g.is_active = TRUE) AS active_developer_grants
       FROM institutions i WHERE i.id <> 'teqverse-platform' AND UPPER(COALESCE(i.code,'')) <> 'TEQVERSE-PLATFORM' ORDER BY i.name`
    );
    res.json({ success: true, clients: rows });
  } catch {
    res.status(503).json({ error: 'Client directory unavailable', code: 'DEVELOPER_CRM_UNAVAILABLE' });
  }
});

// Owner-only: grant narrowly scoped client capabilities to a developer.
router.put('/owner/developers/:developerId/clients/:institutionId', requirePlatformOwner, async (req: AuthenticatedRequest, res: Response) => {
  const requested = Array.isArray(req.body?.permissions) ? req.body.permissions.map((p: unknown) => String(p)) : [];
  const permissions = [...new Set(requested)];
  if (!permissions.length || permissions.some((p: string) => !ALLOWED_CLIENT_PERMISSIONS.has(p))) {
    res.status(400).json({ error: 'Provide one or more supported, explicit permissions', code: 'INVALID_GRANT' });
    return;
  }
  const expiresAt = validExpiry(req.body?.expiresAt);
  if (req.body?.expiresAt && !expiresAt) {
    res.status(400).json({ error: 'Grant expiry must be a future date', code: 'INVALID_EXPIRY' });
    return;
  }
  try {
    const developers = await db.query(
      `SELECT id FROM platform_developers WHERE id = $1 AND status = 'ACTIVE'
       AND (expires_at IS NULL OR expires_at > CURRENT_TIMESTAMP) LIMIT 1`,
      [req.params.developerId]
    );
    const clients = await db.query('SELECT id FROM institutions WHERE id = $1 LIMIT 1', [req.params.institutionId]);
    if (!developers.length || !clients.length) {
      res.status(404).json({ error: 'Active developer or client not found', code: 'GRANT_TARGET_NOT_FOUND' });
      return;
    }
    const rows = await db.query(
      `INSERT INTO developer_client_grants
        (id, developer_id, institution_id, permissions, expires_at, granted_by_user_id, is_active)
       VALUES ($1, $2, $3, $4::jsonb, $5, $6, TRUE)
       ON CONFLICT (developer_id, institution_id) DO UPDATE SET
         permissions = EXCLUDED.permissions, expires_at = EXCLUDED.expires_at,
         granted_by_user_id = EXCLUDED.granted_by_user_id, is_active = TRUE, updated_at = CURRENT_TIMESTAMP
       RETURNING id, developer_id, institution_id, permissions, expires_at, is_active`,
      [crypto.randomUUID(), req.params.developerId, req.params.institutionId, JSON.stringify(permissions), expiresAt, req.user!.id]
    );
    await audit(req.user!.id, 'CLIENT_GRANT_UPDATED', 'developer_client_grant', rows[0].id, { permissions });
    res.json({ success: true, grant: rows[0] });
  } catch {
    res.status(503).json({ error: 'Could not save client grant', code: 'GRANT_WRITE_FAILED' });
  }
});


router.post('/owner/developers/:developerId/clients/bulk', requirePlatformOwner, async (req: AuthenticatedRequest, res: Response) => {
  const institutionIds = Array.isArray(req.body?.institutionIds) ? [...new Set(req.body.institutionIds.map((value: unknown) => String(value).trim()).filter(Boolean))] : [];
  const requested = Array.isArray(req.body?.permissions) ? req.body.permissions.map((value: unknown) => String(value)) : [];
  const permissions = [...new Set(requested)];
  if (!institutionIds.length || institutionIds.length > 250 || !permissions.length || permissions.some((permission: string) => !ALLOWED_CLIENT_PERMISSIONS.has(permission))) {
    res.status(400).json({ success: false, error: 'Choose 1–250 institutions and at least one supported permission.', code: 'INVALID_BULK_GRANT' });
    return;
  }
  const expiresAt = validExpiry(req.body?.expiresAt);
  if (req.body?.expiresAt && !expiresAt) {
    res.status(400).json({ success: false, error: 'Grant expiry must be a future date.', code: 'INVALID_EXPIRY' });
    return;
  }
  try {
    const developers = await db.query(
      "SELECT id FROM platform_developers WHERE id = $1 AND status = 'ACTIVE' AND (expires_at IS NULL OR expires_at > CURRENT_TIMESTAMP) LIMIT 1",
      [req.params.developerId]
    );
    if (!developers.length) {
      res.status(404).json({ success: false, error: 'Active Developer not found.', code: 'DEVELOPER_NOT_FOUND' });
      return;
    }
    const clients = await db.query('SELECT id FROM institutions WHERE id = ANY($1::varchar[])', [institutionIds]);
    if (clients.length !== institutionIds.length) {
      res.status(404).json({ success: false, error: 'One or more selected institutions do not exist.', code: 'BULK_GRANT_CLIENT_NOT_FOUND' });
      return;
    }
    const granted = await db.withTransaction(async (client: any) => {
      const results = [];
      for (const institutionId of institutionIds) {
        const rows = await client.query(
          "INSERT INTO developer_client_grants (id, developer_id, institution_id, permissions, expires_at, granted_by_user_id, is_active) VALUES ($1,$2,$3,$4::jsonb,$5,$6,TRUE) ON CONFLICT (developer_id,institution_id) DO UPDATE SET permissions=EXCLUDED.permissions, expires_at=EXCLUDED.expires_at, granted_by_user_id=EXCLUDED.granted_by_user_id, is_active=TRUE, updated_at=CURRENT_TIMESTAMP RETURNING id, institution_id",
          [crypto.randomUUID(), req.params.developerId, institutionId, JSON.stringify(permissions), expiresAt, req.user!.id]
        );
        results.push(rows[0]);
      }
      return results;
    });
    await audit(req.user!.id, 'CLIENT_GRANTS_BULK_UPDATED', 'developer', req.params.developerId, { institutionIds, permissions, count: granted.length });
    res.json({ success: true, updated: granted.length, grants: granted });
  } catch (error: any) {
    console.error('[Developer Bulk Client Grant]', error?.message || error);
    res.status(503).json({ success: false, error: 'Bulk client permissions could not be saved.', code: 'BULK_GRANT_WRITE_FAILED' });
  }
});

// Owner-only: revoke a single client grant.
router.delete('/owner/developers/:developerId/clients/:institutionId', requirePlatformOwner, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const rows = await db.query(
      `UPDATE developer_client_grants SET is_active = FALSE, updated_at = CURRENT_TIMESTAMP
       WHERE developer_id = $1 AND institution_id = $2 RETURNING id`,
      [req.params.developerId, req.params.institutionId]
    );
    if (!rows.length) {
      res.status(404).json({ error: 'Client grant not found', code: 'GRANT_NOT_FOUND' });
      return;
    }
    await audit(req.user!.id, 'CLIENT_GRANT_REVOKED', 'developer_client_grant', rows[0].id);
    res.json({ success: true });
  } catch {
    res.status(503).json({ error: 'Could not revoke client grant', code: 'GRANT_WRITE_FAILED' });
  }
});

// Developer view: every request re-checks active status and grant expiry in PostgreSQL.
router.get('/me/clients', requireRole('Developer'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    await ensureControlCentreSchema();
    await ensureLicenseSchema();
    const rows = await db.query(
      `SELECT i.id,c.client_code AS code,i.name,i.city,i.state,i.email,i.phone,g.permissions,g.expires_at AS grant_expires_at,
              g.is_active,i.created_at,l.expires_at AS subscription_expires_at,l.status AS subscription_status,l.plan AS subscription_plan
         FROM institutions i JOIN developer_client_codes c ON c.institution_id=i.id
         JOIN developer_client_grants g ON g.institution_id=i.id
         LEFT JOIN teqverse_institution_licenses l ON l.institution_id=i.id
         JOIN platform_developers d ON d.id=g.developer_id AND d.user_id=$1
        WHERE i.id<>'teqverse-platform' AND UPPER(COALESCE(i.code,''))<>'TEQVERSE-PLATFORM'
          AND d.status='ACTIVE' AND (d.expires_at IS NULL OR d.expires_at>CURRENT_TIMESTAMP)
        ORDER BY i.name`,
      [req.user!.id]
    );
    const status = await db.query(
      `SELECT status, expires_at FROM platform_developers WHERE user_id = $1 LIMIT 1`,
      [req.user!.id]
    );
    if (!status.length || status[0].status !== 'ACTIVE' || (status[0].expires_at && new Date(status[0].expires_at).getTime() <= Date.now())) {
      res.status(403).json({ error: 'Developer access is not active', code: 'DEVELOPER_ACCESS_DENIED' });
      return;
    }
    res.json({ success: true, clients: rows });
  } catch {
    res.status(503).json({ error: 'Developer workspace unavailable', code: 'DEVELOPER_CRM_UNAVAILABLE' });
  }
});


/**
 * Developer client administration. These operations change only this
 * Developer's grant; institution data and school administrator accounts are
 * never deleted by removing a client from the Developer workspace.
 */
async function hasDeveloperClientPermission(userId:string,institutionId:string,permission:string):Promise<boolean>{
  const rows=await db.query(`SELECT g.permissions
    FROM developer_client_grants g
    JOIN platform_developers d ON d.id=g.developer_id
    WHERE g.institution_id=$1 AND d.user_id=$2 AND d.status='ACTIVE'
      AND (d.expires_at IS NULL OR d.expires_at>CURRENT_TIMESTAMP)
      AND g.is_active=TRUE AND (g.expires_at IS NULL OR g.expires_at>CURRENT_TIMESTAMP)
    LIMIT 1`,[institutionId,userId]);
  if(!rows.length)return false;
  let permissions:unknown=rows[0].permissions;
  if(typeof permissions==='string'){try{permissions=JSON.parse(permissions);}catch{permissions=[];}}
  return Array.isArray(permissions)&&permissions.map(String).includes(permission);
}

router.put('/me/clients/:institutionId', requireRole('Developer'), async (req: AuthenticatedRequest, res: Response) => {
  const institutionId=String(req.params.institutionId||'').trim();
  const name=String(req.body?.name||'').trim();
  const email=String(req.body?.email||'').trim().toLowerCase();
  const phone=String(req.body?.phone||'').trim();
  const city=String(req.body?.city||'').trim();
  const state=String(req.body?.state||'').trim();
  const country=String(req.body?.country||'').trim();
  if(!institutionId||!name||name.length>180||email.length>254||phone.length>40||city.length>120||state.length>120||country.length>120|| (email&&!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email))){
    res.status(400).json({success:false,error:'Provide a valid institution name and valid contact/location fields.',code:'INVALID_CLIENT_DETAILS'});return;
  }
  try{
    if(!(await requireActiveDeveloper(req.user!.id))){res.status(403).json({success:false,error:'Active Developer access required.',code:'DEVELOPER_ACCESS_DENIED'});return;}
    await ensureControlCentreSchema();
    if(!(await hasDeveloperClientPermission(req.user!.id,institutionId,'client.profile.manage'))){
      res.status(403).json({success:false,error:'Your active client grant does not include institution profile management.',code:'CLIENT_PERMISSION_DENIED',requiredPermission:'client.profile.manage'});return;
    }
    const rows=await db.query(`UPDATE institutions SET name=$1,email=NULLIF($2,''),phone=NULLIF($3,''),city=NULLIF($4,''),state=NULLIF($5,''),country=NULLIF($6,'')
      WHERE id=$7 AND id NOT IN ('teqverse-platform','inst-teqverse-main') RETURNING id,name,email,phone,city,state,country`,
      [name,email,phone,city,state,country,institutionId]);
    if(!rows.length){res.status(404).json({success:false,error:'Institution was not found.',code:'CLIENT_NOT_FOUND'});return;}
    await audit(req.user!.id,'DEVELOPER_CLIENT_DETAILS_UPDATED','institution',institutionId,{fields:['name','email','phone','city','state','country']});
    res.json({success:true,client:rows[0]});
  }catch(error:any){console.error('[Developer Client Update]',error?.message||error);res.status(503).json({success:false,error:'Client details could not be updated.',code:'CLIENT_UPDATE_FAILED'});}
});

router.patch('/me/clients/:institutionId/status', requireRole('Developer'), async (req: AuthenticatedRequest, res: Response) => {
  const institutionId=String(req.params.institutionId||'').trim();
  const isActive=req.body?.isActive;
  if(!institutionId||typeof isActive!=='boolean'){res.status(400).json({success:false,error:'A valid client ID and boolean isActive value are required.',code:'INVALID_CLIENT_STATUS'});return;}
  try{
    if(!(await requireActiveDeveloper(req.user!.id))){res.status(403).json({success:false,error:'Active Developer access required.',code:'DEVELOPER_ACCESS_DENIED'});return;}
    await ensureControlCentreSchema();
    if(!(await hasDeveloperClientPermission(req.user!.id,institutionId,'client.grants.manage'))){
      res.status(403).json({success:false,error:'Your active client grant does not include grant administration.',code:'CLIENT_PERMISSION_DENIED',requiredPermission:'client.grants.manage'});return;
    }
    const rows=await db.query(`UPDATE developer_client_grants g SET is_active=$1
      FROM platform_developers d WHERE g.institution_id=$2 AND d.id=g.developer_id AND d.user_id=$3
      AND d.status='ACTIVE' AND (d.expires_at IS NULL OR d.expires_at>CURRENT_TIMESTAMP)
      RETURNING g.institution_id,g.is_active,g.expires_at`,[isActive,institutionId,req.user!.id]);
    if(!rows.length){res.status(404).json({success:false,error:'Assigned client grant was not found.',code:'CLIENT_GRANT_NOT_FOUND'});return;}
    await audit(req.user!.id,isActive?'DEVELOPER_CLIENT_ACTIVATED':'DEVELOPER_CLIENT_DEACTIVATED','institution',institutionId,{is_active:isActive});
    res.json({success:true,institutionId,isActive:rows[0].is_active,grant_expires_at:rows[0].expires_at});
  }catch(error:any){console.error('[Developer Client Status]',error?.message||error);res.status(503).json({success:false,error:'Client status could not be changed.',code:'CLIENT_STATUS_UPDATE_FAILED'});}
});

router.delete('/me/clients/:institutionId', requireRole('Developer'), async (req: AuthenticatedRequest, res: Response) => {
  const institutionId=String(req.params.institutionId||'').trim();
  if(!institutionId||['teqverse-platform','inst-teqverse-main'].includes(institutionId)){res.status(400).json({success:false,error:'This institution cannot be removed from client management.',code:'INVALID_CLIENT_ID'});return;}
  try{
    if(!(await requireActiveDeveloper(req.user!.id))){res.status(403).json({success:false,error:'Active Developer access required.',code:'DEVELOPER_ACCESS_DENIED'});return;}
    await ensureControlCentreSchema();
    if(!(await hasDeveloperClientPermission(req.user!.id,institutionId,'client.grants.manage'))){
      res.status(403).json({success:false,error:'Your active client grant does not include grant administration.',code:'CLIENT_PERMISSION_DENIED',requiredPermission:'client.grants.manage'});return;
    }
    const rows=await db.query(`UPDATE developer_client_grants g SET is_active=FALSE
      FROM platform_developers d WHERE g.institution_id=$1 AND d.id=g.developer_id AND d.user_id=$2
      RETURNING g.institution_id`,[institutionId,req.user!.id]);
    if(!rows.length){res.status(404).json({success:false,error:'Assigned client grant was not found.',code:'CLIENT_GRANT_NOT_FOUND'});return;}
    await audit(req.user!.id,'DEVELOPER_CLIENT_REMOVED','institution',institutionId,{scope:'developer_grant_only',institution_data_preserved:true});
    res.json({success:true,removed:true,institutionDataPreserved:true,message:'Client access removed. School data and accounts were preserved.'});
  }catch(error:any){console.error('[Developer Client Remove]',error?.message||error);res.status(503).json({success:false,error:'Client access could not be removed.',code:'CLIENT_REMOVE_FAILED'});}
});




/**
 * Developer-wide client onboarding. The Developer role is the platform's
 * operational owner for school onboarding: verified self-registrations are
 * visible globally, and approval grants the active Developer full client
 * operations capabilities. School records remain tenant-scoped in workspace APIs.
 */

/** Scalable, grant-scoped platform aggregates for the Developer command center. */
router.get('/me/command-center', requireRole('Developer'), async (req: AuthenticatedRequest, res: Response) => {
  const search = String(req.query.search || '').trim().slice(0, 160);
  const limit = Math.min(100, Math.max(10, Number.parseInt(String(req.query.limit || '25'), 10) || 25));
  const page = Math.max(1, Number.parseInt(String(req.query.page || '1'), 10) || 1);
  const offset = (page - 1) * limit;
  const status = String(req.query.status || 'ALL').toUpperCase();
  if (!['ALL', 'ONLINE', 'OFFLINE', 'NEVER_SYNCED'].includes(status)) {
    res.status(400).json({ success:false, error:'Invalid connectivity filter.', code:'INVALID_CONNECTIVITY_FILTER' });
    return;
  }
  try {
    if (!(await requireActiveDeveloper(req.user!.id))) {
      res.status(403).json({ success:false, error:'Active Developer access required.', code:'DEVELOPER_ACCESS_DENIED' });
      return;
    }
    // Initialize presence storage before reading it. Heartbeat traffic may not have
    // occurred yet after a deployment or for a newly registered school.
    await db.query(`CREATE TABLE IF NOT EXISTS user_presence_heartbeats (
      institution_id varchar(128) NOT NULL,
      user_id varchar(128) NOT NULL,
      session_id varchar(128) NOT NULL,
      client_type varchar(24) NOT NULL DEFAULT 'web',
      last_seen_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (institution_id, user_id, session_id)
    )`);
    await db.query(`CREATE INDEX IF NOT EXISTS idx_user_presence_tenant_seen
      ON user_presence_heartbeats(institution_id, last_seen_at DESC)`);

    const summaryRows = await db.query(`
      WITH assigned AS (
        SELECT i.id FROM institutions i
        JOIN developer_client_grants g ON g.institution_id=i.id AND g.is_active=TRUE
        JOIN platform_developers d ON d.id=g.developer_id AND d.user_id=$1
        WHERE i.id NOT IN ('teqverse-platform','inst-teqverse-main')
          AND UPPER(COALESCE(i.code,'')) NOT IN ('TEQVERSE-PLATFORM','TEQVERSE-01')
          AND d.status='ACTIVE' AND (d.expires_at IS NULL OR d.expires_at>CURRENT_TIMESTAMP)
      )
      SELECT COUNT(*)::int AS total_schools,
        COALESCE(SUM((SELECT COUNT(*) FROM students s WHERE s.institution_id=a.id AND COALESCE(s.is_deleted,FALSE)=FALSE)),0)::int AS total_students,
        COALESCE(SUM((SELECT COUNT(*) FROM staff st WHERE st.institution_id=a.id)),0)::int AS total_staff,
        COALESCE(SUM((SELECT COUNT(*) FROM users u WHERE u.institution_id=a.id)),0)::int AS total_accounts,
        COALESCE(SUM((SELECT COUNT(DISTINCT p.user_id) FROM user_presence_heartbeats p JOIN user_sessions us ON us.institution_id=p.institution_id AND us.user_id=p.user_id AND us.id=p.session_id AND COALESCE(us.is_revoked,FALSE)=FALSE AND us.expires_at>CURRENT_TIMESTAMP WHERE p.institution_id=a.id AND p.last_seen_at>=CURRENT_TIMESTAMP-INTERVAL '2 minutes')),0)::int AS recently_active_accounts,
        COALESCE(SUM((SELECT COUNT(*) FROM user_sessions us WHERE us.institution_id=a.id AND COALESCE(us.is_revoked,FALSE)=FALSE AND us.expires_at>CURRENT_TIMESTAMP)),0)::int AS active_sessions,
        COALESCE(SUM((SELECT COUNT(*) FROM sync_operations_log sol WHERE sol.institution_id=a.id AND sol.processed_at>=CURRENT_TIMESTAMP-INTERVAL '5 minutes')),0)::int AS sync_events_5m
      FROM assigned a
    `, [req.user!.id]);
    const rows = await db.query(`
      WITH assigned AS (
        SELECT i.id,i.code,i.name,i.city,i.state,i.country,i.created_at,c.client_code,g.permissions,g.expires_at,g.is_active,
          (SELECT COUNT(*)::int FROM students s WHERE s.institution_id=i.id AND COALESCE(s.is_deleted,FALSE)=FALSE) AS student_count,
          (SELECT COUNT(*)::int FROM staff st WHERE st.institution_id=i.id) AS staff_count,
          (SELECT COUNT(*)::int FROM users u WHERE u.institution_id=i.id) AS account_count,
          (SELECT COUNT(DISTINCT p.user_id)::int FROM user_presence_heartbeats p JOIN user_sessions us ON us.institution_id=p.institution_id AND us.user_id=p.user_id AND us.id=p.session_id AND COALESCE(us.is_revoked,FALSE)=FALSE AND us.expires_at>CURRENT_TIMESTAMP WHERE p.institution_id=i.id AND p.last_seen_at>=CURRENT_TIMESTAMP-INTERVAL '2 minutes') AS recently_active_accounts,
          (SELECT COUNT(*)::int FROM user_sessions us WHERE us.institution_id=i.id AND COALESCE(us.is_revoked,FALSE)=FALSE AND us.expires_at>CURRENT_TIMESTAMP) AS active_sessions,
          (SELECT MAX(p.last_seen_at) FROM user_presence_heartbeats p JOIN user_sessions us ON us.institution_id=p.institution_id AND us.user_id=p.user_id AND us.id=p.session_id AND COALESCE(us.is_revoked,FALSE)=FALSE AND us.expires_at>CURRENT_TIMESTAMP WHERE p.institution_id=i.id) AS last_sync_at
        FROM institutions i
        JOIN developer_client_codes c ON c.institution_id=i.id
        JOIN developer_client_grants g ON g.institution_id=i.id
        JOIN platform_developers d ON d.id=g.developer_id AND d.user_id=$1
        WHERE i.id NOT IN ('teqverse-platform','inst-teqverse-main')
          AND UPPER(COALESCE(i.code,'')) NOT IN ('TEQVERSE-PLATFORM','TEQVERSE-01')
          AND d.status='ACTIVE' AND (d.expires_at IS NULL OR d.expires_at>CURRENT_TIMESTAMP)
      )
      SELECT *,CASE WHEN last_sync_at>=CURRENT_TIMESTAMP-INTERVAL '2 minutes' THEN 'ONLINE'
        WHEN last_sync_at IS NULL THEN 'NEVER_SYNCED' ELSE 'OFFLINE' END AS connectivity_status
      FROM assigned
      WHERE ($2='' OR LOWER(CONCAT_WS(' ',name,client_code,code,id,city,state)) LIKE '%'||LOWER($2)||'%')
        AND ($3='ALL' OR ($3='ONLINE' AND last_sync_at>=CURRENT_TIMESTAMP-INTERVAL '2 minutes')
          OR ($3='OFFLINE' AND last_sync_at<CURRENT_TIMESTAMP-INTERVAL '2 minutes')
          OR ($3='NEVER_SYNCED' AND last_sync_at IS NULL))
      ORDER BY name LIMIT $4 OFFSET $5
    `, [req.user!.id,search,status,limit,offset]);
    const countRows = await db.query(`
      SELECT COUNT(*)::int AS total FROM institutions i
      JOIN developer_client_codes c ON c.institution_id=i.id
      JOIN developer_client_grants g ON g.institution_id=i.id
      JOIN platform_developers d ON d.id=g.developer_id AND d.user_id=$1
      WHERE i.id NOT IN ('teqverse-platform','inst-teqverse-main')
        AND UPPER(COALESCE(i.code,'')) NOT IN ('TEQVERSE-PLATFORM','TEQVERSE-01')
        AND d.status='ACTIVE' AND (d.expires_at IS NULL OR d.expires_at>CURRENT_TIMESTAMP)
        AND (g.expires_at IS NULL OR g.expires_at>CURRENT_TIMESTAMP)
        AND ($2='' OR LOWER(CONCAT_WS(' ',i.name,c.client_code,i.code,i.id,i.city,i.state)) LIKE '%'||LOWER($2)||'%')
        AND ($3='ALL'
          OR ($3='ONLINE' AND EXISTS(SELECT 1 FROM user_presence_heartbeats p JOIN user_sessions us ON us.institution_id=p.institution_id AND us.user_id=p.user_id AND us.id=p.session_id AND COALESCE(us.is_revoked,FALSE)=FALSE AND us.expires_at>CURRENT_TIMESTAMP WHERE p.institution_id=i.id AND p.last_seen_at>=CURRENT_TIMESTAMP-INTERVAL '2 minutes'))
          OR ($3='OFFLINE' AND EXISTS(SELECT 1 FROM user_presence_heartbeats p WHERE p.institution_id=i.id) AND NOT EXISTS(SELECT 1 FROM user_presence_heartbeats p JOIN user_sessions us ON us.institution_id=p.institution_id AND us.user_id=p.user_id AND us.id=p.session_id AND COALESCE(us.is_revoked,FALSE)=FALSE AND us.expires_at>CURRENT_TIMESTAMP WHERE p.institution_id=i.id AND p.last_seen_at>=CURRENT_TIMESTAMP-INTERVAL '2 minutes'))
          OR ($3='NEVER_SYNCED' AND NOT EXISTS(SELECT 1 FROM user_presence_heartbeats p WHERE p.institution_id=i.id)))
    `, [req.user!.id,search,status]);
    const [onlinePeopleRows,offlinePeopleRows,syncTrendRows] = await Promise.all([
      db.query(`
        SELECT DISTINCT ON (u.id,i.id) u.id AS user_id,COALESCE(NULLIF(u.full_name,''),u.username) AS full_name,
          u.username,u.role,i.id AS institution_id,i.name AS institution_name,p.client_type,p.last_seen_at,TRUE AS is_online
        FROM user_presence_heartbeats p
        JOIN user_sessions us ON us.institution_id=p.institution_id AND us.user_id=p.user_id AND us.id=p.session_id
          AND COALESCE(us.is_revoked,FALSE)=FALSE AND us.expires_at>CURRENT_TIMESTAMP
        JOIN users u ON u.id=p.user_id AND u.institution_id=p.institution_id AND COALESCE(u.is_active,TRUE)=TRUE
        JOIN institutions i ON i.id=p.institution_id
        JOIN developer_client_grants g ON g.institution_id=i.id AND g.is_active=TRUE
          AND (g.expires_at IS NULL OR g.expires_at>CURRENT_TIMESTAMP)
        JOIN platform_developers d ON d.id=g.developer_id AND d.user_id=$1 AND d.status='ACTIVE'
          AND (d.expires_at IS NULL OR d.expires_at>CURRENT_TIMESTAMP)
        WHERE p.last_seen_at>=CURRENT_TIMESTAMP-INTERVAL '2 minutes'
        ORDER BY u.id,i.id,p.last_seen_at DESC LIMIT 50
      `,[req.user!.id]),
      db.query(`
        SELECT u.id AS user_id,COALESCE(NULLIF(u.full_name,''),u.username) AS full_name,u.username,u.role,
          i.id AS institution_id,i.name AS institution_name,p.last_seen_at,FALSE AS is_online
        FROM users u JOIN institutions i ON i.id=u.institution_id
        JOIN developer_client_grants g ON g.institution_id=i.id AND g.is_active=TRUE
          AND (g.expires_at IS NULL OR g.expires_at>CURRENT_TIMESTAMP)
        JOIN platform_developers d ON d.id=g.developer_id AND d.user_id=$1 AND d.status='ACTIVE'
          AND (d.expires_at IS NULL OR d.expires_at>CURRENT_TIMESTAMP)
        LEFT JOIN LATERAL (SELECT last_seen_at FROM user_presence_heartbeats ph
          WHERE ph.institution_id=i.id AND ph.user_id=u.id ORDER BY last_seen_at DESC LIMIT 1) p ON TRUE
        WHERE COALESCE(u.is_active,TRUE)=TRUE
          AND (p.last_seen_at IS NULL OR p.last_seen_at<CURRENT_TIMESTAMP-INTERVAL '2 minutes')
        ORDER BY p.last_seen_at DESC NULLS LAST,u.full_name LIMIT 50
      `,[req.user!.id]),
      db.query(`
        SELECT date_trunc('hour',sol.processed_at) AS hour,COUNT(*)::int AS operations
        FROM sync_operations_log sol
        JOIN developer_client_grants g ON g.institution_id=sol.institution_id AND g.is_active=TRUE
          AND (g.expires_at IS NULL OR g.expires_at>CURRENT_TIMESTAMP)
        JOIN platform_developers d ON d.id=g.developer_id AND d.user_id=$1 AND d.status='ACTIVE'
          AND (d.expires_at IS NULL OR d.expires_at>CURRENT_TIMESTAMP)
        WHERE sol.processed_at>=CURRENT_TIMESTAMP-INTERVAL '24 hours'
        GROUP BY date_trunc('hour',sol.processed_at) ORDER BY hour
      `,[req.user!.id])
    ]);
    const summary=summaryRows[0]||{};
    const total=Number(countRows[0]?.total||0);
    await audit(req.user!.id,'DEVELOPER_COMMAND_CENTER_VIEWED','platform','assigned_clients',{page,limit,status,searchLength:search.length});
    res.json({success:true,generatedAt:new Date().toISOString(),summary:{
      totalSchools:Number(summary.total_schools||0),totalStudents:Number(summary.total_students||0),
      totalStaff:Number(summary.total_staff||0),totalAccounts:Number(summary.total_accounts||0),
      recentlyActiveAccounts:Number(summary.recently_active_accounts||0),activeSessions:Number(summary.active_sessions||0),
      syncEvents5m:Number(summary.sync_events_5m||0),
      onlinePeople:Number(summary.recently_active_accounts||0),
      notCurrentlyOnlinePeople:Math.max(0,Number(summary.total_accounts||0)-Number(summary.recently_active_accounts||0))
    },onlinePeople:onlinePeopleRows.map((row:any)=>({...row,is_online:true})),
      offlinePeople:offlinePeopleRows.map((row:any)=>({...row,is_online:false})),
      syncTrend:syncTrendRows.map((row:any)=>({hour:row.hour,operations:Number(row.operations||0)})),
      clients:rows.map((row:any)=>({id:row.id,code:row.client_code||row.code,name:row.name,city:row.city,state:row.state,country:row.country,
      permissions:row.permissions,grant_expires_at:row.expires_at,created_at:row.created_at,is_active:row.is_active===true,student_count:Number(row.student_count||0),staff_count:Number(row.staff_count||0),
      account_count:Number(row.account_count||0),recently_active_accounts:Number(row.recently_active_accounts||0),
      active_sessions:Number(row.active_sessions||0),last_sync_at:row.last_sync_at,connectivity_status:row.connectivity_status})),
      pagination:{page,limit,total,pages:Math.ceil(total/limit)},
      presenceDefinition:'Online means an authenticated account on a visible, recently active device sent a heartbeat within the last two minutes. Background tabs and idle devices do not refresh presence.'});
  } catch(error:any) {
    console.error('[Developer Command Center]',error?.message||error);
    res.status(503).json({success:false,error:'Developer command-center metrics are temporarily unavailable.',code:'DEVELOPER_COMMAND_CENTER_UNAVAILABLE'});
  }
});

router.get('/me/registrations', requireRole('Developer'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!(await requireActiveDeveloper(req.user!.id))) {
      res.status(403).json({ success: false, error: 'Active Developer access required.', code: 'DEVELOPER_ACCESS_DENIED' });
      return;
    }
    const rows = await db.query(
      `SELECT i.id AS institution_id, c.client_code AS school_code, i.name AS school_name,
              i.email AS school_email, i.phone, i.address, i.city, i.state, i.country,
              i.created_at AS registered_at, u.id AS admin_user_id,
              u.full_name AS contact_name, u.username, u.email AS admin_email,
              u.status AS approval_status, u.is_active, u.updated_at AS status_updated_at,
              COALESCE(g.is_active,FALSE) AND (g.expires_at IS NULL OR g.expires_at>CURRENT_TIMESTAMP) AS developer_grant_active,
              COALESCE(jsonb_array_length(g.permissions),0) AS granted_capabilities
         FROM institutions i
         JOIN users u ON u.institution_id=i.id AND LOWER(COALESCE(u.role,''))='school admin'
         LEFT JOIN developer_client_codes c ON c.institution_id=i.id
         LEFT JOIN platform_developers d ON d.user_id=$1
         LEFT JOIN developer_client_grants g ON g.institution_id=i.id AND g.developer_id=d.id
        WHERE i.id NOT IN ('teqverse-platform','inst-teqverse-main')
          AND UPPER(COALESCE(i.code,'')) NOT IN ('TEQVERSE-PLATFORM','TEQVERSE-01')
        ORDER BY CASE WHEN LOWER(COALESCE(u.status,''))='pending developer approval' THEN 0
                      WHEN LOWER(COALESCE(u.status,''))='active' AND COALESCE(u.is_active,FALSE)=TRUE THEN 1
                      ELSE 2 END, i.created_at DESC`,
      [req.user!.id]
    );
    const summary = {
      total: rows.length,
      pending: rows.filter((row: any) => String(row.approval_status || '').toLowerCase() === 'pending developer approval').length,
      approved: rows.filter((row: any) => String(row.approval_status || '').toLowerCase() === 'active' && row.is_active === true).length,
      rejected: rows.filter((row: any) => String(row.approval_status || '').toLowerCase() === 'rejected').length,
      assigned: rows.filter((row: any) => row.developer_grant_active === true).length
    };
    res.json({ success: true, registrations: rows, summary });
  } catch (error: any) {
    console.error('[Developer Global Client Directory]', error?.message || error);
    res.status(503).json({ success: false, error: 'Global client registration directory is temporarily unavailable.', code: 'DEVELOPER_REGISTRATION_DIRECTORY_UNAVAILABLE' });
  }
});

router.post('/me/registrations/:institutionId/review', requireRole('Developer'), async (req: AuthenticatedRequest, res: Response) => {
  const institutionId = String(req.params.institutionId || '').trim();
  const decision = String(req.body?.decision || '').trim().toLowerCase();
  const reason = String(req.body?.reason || '').trim().slice(0, 2000);
  if (!institutionId || !['approve','reject'].includes(decision) || (decision === 'reject' && reason.length < 5)) {
    res.status(400).json({ success: false, error: 'Choose approve or reject; rejection requires a reason of at least 5 characters.', code: 'INVALID_REGISTRATION_REVIEW' });
    return;
  }
  try {
    if (!(await requireActiveDeveloper(req.user!.id))) {
      res.status(403).json({ success: false, error: 'Active Developer access required.', code: 'DEVELOPER_ACCESS_DENIED' });
      return;
    }
    const result = await db.withTransaction(async (client: any) => {
      const found = await client.query(
        `SELECT u.id,u.status,u.is_active,i.name
           FROM users u JOIN institutions i ON i.id=u.institution_id
          WHERE u.institution_id=$1 AND LOWER(COALESCE(u.role,''))='school admin'
            AND i.id NOT IN ('teqverse-platform','inst-teqverse-main')
          ORDER BY u.created_at ASC LIMIT 1 FOR UPDATE OF u`,
        [institutionId]
      );
      if (!found.length) return null;
      const current = String(found[0].status || '').toLowerCase();
      if (current !== 'pending developer approval') {
        throw Object.assign(new Error('Only email-verified registrations awaiting Developer approval can be reviewed.'), { code: 'REGISTRATION_NOT_PENDING' });
      }
      const status = decision === 'approve' ? 'Active' : 'Rejected';
      const updated = await client.query(
        'UPDATE users SET status=$1,is_active=$2,updated_at=CURRENT_TIMESTAMP WHERE id=$3 RETURNING id,username,email,status,is_active',
        [status, decision === 'approve', found[0].id]
      );
      let grant = null;
      if (decision === 'approve') {
        const developer = await client.query(
          "SELECT id FROM platform_developers WHERE user_id=$1 AND status='ACTIVE' AND (expires_at IS NULL OR expires_at>CURRENT_TIMESTAMP) LIMIT 1",
          [req.user!.id]
        );
        if (!developer.length) throw Object.assign(new Error('Active Developer record was not found.'), { code: 'DEVELOPER_ACCESS_DENIED' });
        const permissions = [...ALLOWED_CLIENT_PERMISSIONS];
        const grants = await client.query(
          `INSERT INTO developer_client_grants
            (id,developer_id,institution_id,permissions,expires_at,granted_by_user_id,is_active)
           VALUES ($1,$2,$3,$4::jsonb,NULL,$5,TRUE)
           ON CONFLICT (developer_id,institution_id) DO UPDATE SET
             permissions=EXCLUDED.permissions,expires_at=NULL,granted_by_user_id=EXCLUDED.granted_by_user_id,
             is_active=TRUE,updated_at=CURRENT_TIMESTAMP
           RETURNING id,permissions,is_active`,
          [crypto.randomUUID(),developer[0].id,institutionId,JSON.stringify(permissions),req.user!.id]
        );
        grant = grants[0];
      }
      await client.query(
        `INSERT INTO developer_audit_events(id,actor_user_id,action,target_type,target_id,details)
         VALUES($1,$2,$3,'institution',$4,$5::jsonb)`,
        [crypto.randomUUID(),req.user!.id,decision==='approve'?'DEVELOPER_SCHOOL_REGISTRATION_APPROVED':'DEVELOPER_SCHOOL_REGISTRATION_REJECTED',
         institutionId,JSON.stringify({schoolName:found[0].name,reason:reason||null,adminUserId:found[0].id,fullDeveloperGrant:decision==='approve'})]
      );
      return { registration: updated[0], grant };
    });
    if (!result) { res.status(404).json({ success:false,error:'School registration was not found.',code:'REGISTRATION_NOT_FOUND' }); return; }
    res.json({ success:true,decision,registration:result.registration,grant:result.grant,developerGrantCreated:Boolean(result.grant) });
  } catch (error: any) {
    if (error?.code === 'REGISTRATION_NOT_PENDING' || error?.code === 'DEVELOPER_ACCESS_DENIED') {
      res.status(error.code === 'DEVELOPER_ACCESS_DENIED' ? 403 : 409).json({ success:false,error:error.message,code:error.code });
      return;
    }
    console.error('[Developer Registration Review]',error?.message||error);
    res.status(503).json({ success:false,error:'Registration review could not be saved.',code:'REGISTRATION_REVIEW_FAILED' });
  }
});

router.post('/me/registrations/:institutionId/grant-access', requireRole('Developer'), async (req: AuthenticatedRequest, res: Response) => {
  const institutionId = String(req.params.institutionId || '').trim();
  try {
    if (!(await requireActiveDeveloper(req.user!.id))) {
      res.status(403).json({ success:false,error:'Active Developer access required.',code:'DEVELOPER_ACCESS_DENIED' });
      return;
    }
    const school = await db.query(
      `SELECT i.id FROM institutions i JOIN users u ON u.institution_id=i.id
        WHERE i.id=$1 AND LOWER(COALESCE(u.role,''))='school admin'
          AND LOWER(COALESCE(u.status,''))='active' AND COALESCE(u.is_active,FALSE)=TRUE
        LIMIT 1`,
      [institutionId]
    );
    if (!school.length) { res.status(409).json({ success:false,error:'Only an approved and active school can receive Developer workspace access.',code:'SCHOOL_NOT_APPROVED' }); return; }
    const developer = await db.query(
      "SELECT id FROM platform_developers WHERE user_id=$1 AND status='ACTIVE' AND (expires_at IS NULL OR expires_at>CURRENT_TIMESTAMP) LIMIT 1",
      [req.user!.id]
    );
    if (!developer.length) { res.status(403).json({ success:false,error:'Active Developer access required.',code:'DEVELOPER_ACCESS_DENIED' }); return; }
    const permissions = [...ALLOWED_CLIENT_PERMISSIONS];
    const grants = await db.query(
      `INSERT INTO developer_client_grants(id,developer_id,institution_id,permissions,expires_at,granted_by_user_id,is_active)
       VALUES($1,$2,$3,$4::jsonb,NULL,$5,TRUE)
       ON CONFLICT(developer_id,institution_id) DO UPDATE SET permissions=EXCLUDED.permissions,expires_at=NULL,
         granted_by_user_id=EXCLUDED.granted_by_user_id,is_active=TRUE,updated_at=CURRENT_TIMESTAMP
       RETURNING id,permissions,is_active`,
      [crypto.randomUUID(),developer[0].id,institutionId,JSON.stringify(permissions),req.user!.id]
    );
    await audit(req.user!.id,'DEVELOPER_FULL_CLIENT_ACCESS_GRANTED','developer_client_grant',grants[0].id,{institutionId,permissions});
    res.json({success:true,grant:grants[0]});
  } catch (error:any) {
    console.error('[Developer Grant Client Access]',error?.message||error);
    res.status(503).json({success:false,error:'Developer client access could not be granted.',code:'DEVELOPER_GRANT_FAILED'});
  }
});

/**
 * Client-scoped support APIs. Each handler revalidates the developer identity,
 * active grant, expiry and exact permission in PostgreSQL. The institution ID
 * is never accepted as authority by itself.
 */
async function requireClientGrant(req: AuthenticatedRequest, res: Response, next: NextFunction, permission: string): Promise<void> {
  const institutionId = String(req.params.institutionId || '').trim();
  if (!institutionId) {
    res.status(400).json({ success: false, error: 'Client institution ID is required.', code: 'CLIENT_ID_REQUIRED' });
    return;
  }
  try {
    const rows = await db.query(
      `SELECT d.id AS developer_id,g.permissions FROM platform_developers d
         JOIN developer_client_grants g ON g.developer_id=d.id
        WHERE d.user_id=$1 AND d.status='ACTIVE' AND (d.expires_at IS NULL OR d.expires_at>CURRENT_TIMESTAMP)
          AND g.institution_id=$2 AND g.is_active=TRUE AND (g.expires_at IS NULL OR g.expires_at>CURRENT_TIMESTAMP)
        LIMIT 1`,
      [req.user!.id,institutionId]
    );
    if(!rows.length){res.status(403).json({success:false,error:'An active grant for this school is required.',code:'DEVELOPER_ACCESS_DENIED'});return;}
    const grantedPermissions=Array.isArray(rows[0].permissions)?rows[0].permissions.map(String):[];
    if(!grantedPermissions.includes(permission)){res.status(403).json({success:false,error:'Your school grant does not include this permission.',code:'CLIENT_PERMISSION_DENIED',requiredPermission:permission});return;}
    // Every Developer-initiated write to client data must have a durable pre-change snapshot.
    if (['POST','PUT','PATCH','DELETE'].includes(req.method.toUpperCase())) {
      try {
        const preChange = await createInstitutionBackup(institutionId, req.user!.id, 'PRE_CHANGE');
        (req as any).preChangeBackup = preChange;
      } catch (backupError: any) {
        console.error('[Developer Pre-change Backup]', backupError?.message || backupError);
        res.status(503).json({ success: false, error: 'The required pre-change backup could not be completed. The client change was blocked.', code: backupError?.code || 'PRE_CHANGE_BACKUP_FAILED' });
        return;
      }
    }
    (req as any).developerClientGrant = { developer_id: rows[0].developer_id, institution_id: institutionId, permissions: grantedPermissions };
    db.runWithTenantContext(institutionId, () => next());
  } catch (error: any) {
    console.error('[Developer Client Grant Check]', error?.message || error);
    res.status(503).json({ success: false, error: 'Client permission verification is temporarily unavailable.', code: 'CLIENT_GRANT_CHECK_UNAVAILABLE' });
  }
}

router.get('/me/clients/:institutionId/support/requests', requireRole('Developer'), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  await requireClientGrant(req, res, async () => {
    try {
      const limit = Math.min(100, Math.max(1, Number.parseInt(String(req.query.limit || '50'), 10) || 50));
      const offset = Math.max(0, Number.parseInt(String(req.query.offset || '0'), 10) || 0);
      const rows = await db.query(
        `SELECT id, request_no, requester_name, requester_role, type, category, subject,
                priority, status, assigned_department, assigned_to_name, created_at, updated_at
           FROM service_requests
          WHERE institution_id = $1
          ORDER BY created_at DESC
          LIMIT $2 OFFSET $3`,
        [req.params.institutionId, limit, offset]
      );
      await audit(req.user!.id, 'DEVELOPER_SUPPORT_REQUESTS_VIEWED', 'institution', req.params.institutionId, { count: rows.length });
      res.json({ success: true, requests: rows, pagination: { limit, offset, returned: rows.length } });
    } catch (error: any) {
      console.error('[Developer Support Requests]', error?.message || error);
      res.status(503).json({ success: false, error: 'Support requests are temporarily unavailable.', code: 'SUPPORT_REQUESTS_UNAVAILABLE' });
    }
  }, 'client.support');
});

router.get('/me/clients/:institutionId/support/requests/:requestId', requireRole('Developer'), async (req: AuthenticatedRequest, res: Response) => {
  const institutionId = String(req.params.institutionId);
  try {
    if (!(await requireActiveDeveloper(req.user!.id))) { res.status(403).json({ success: false, error: 'Active Developer access required.', code: 'DEVELOPER_ACCESS_DENIED' }); return; }
    const rows = await db.queryWithTenantContext(institutionId,
      'SELECT id, request_no, requester_name, requester_role, type, category, subject, description, priority, status, assigned_department, assigned_to_name, resolution_remarks, rejection_reason, created_at, updated_at FROM service_requests WHERE id = $1 AND institution_id = $2 LIMIT 1',
      [req.params.requestId, institutionId]
    );
    if (!rows.length) { res.status(404).json({ success: false, error: 'Support request not found.', code: 'SUPPORT_REQUEST_NOT_FOUND' }); return; }
    const replies = await db.queryWithTenantContext(institutionId,
      `SELECT id, author_name, author_role, message, status_transition, created_at
         FROM request_replies WHERE request_id = $1 AND institution_id = $2
           AND is_internal_remark = FALSE ORDER BY created_at ASC`,
      [req.params.requestId, institutionId]
    );
    await audit(req.user!.id, 'DEVELOPER_SUPPORT_REQUEST_OPENED', 'service_request', req.params.requestId);
    res.json({ success: true, request: rows[0], replies });
  } catch (error: any) {
    console.error('[Developer Support Request Detail]', error?.message || error);
    res.status(503).json({ success: false, error: 'Support request details are temporarily unavailable.', code: 'SUPPORT_REQUEST_UNAVAILABLE' });
  }
});

router.post('/me/clients/:institutionId/support/requests/:requestId/replies', requireRole('Developer'), async (req: AuthenticatedRequest, res: Response) => {
  const institutionId = String(req.params.institutionId);
  const message = String(req.body?.message || '').trim();
  if (!message || message.length > 10000) { res.status(400).json({ success: false, error: 'Reply must contain 1–10,000 characters.', code: 'INVALID_SUPPORT_REPLY' }); return; }
  try {
    if (!(await requireActiveDeveloper(req.user!.id))) { res.status(403).json({ success: false, error: 'Active Developer access required.', code: 'DEVELOPER_ACCESS_DENIED' }); return; }
    await createInstitutionBackup(institutionId, req.user!.id, 'PRE_CHANGE');
    const tickets = await db.queryWithTenantContext(institutionId,'SELECT id, status FROM service_requests WHERE id = $1 AND institution_id = $2 LIMIT 1', [req.params.requestId, institutionId]);
    if (!tickets.length) { res.status(404).json({ success: false, error: 'Support request not found.', code: 'SUPPORT_REQUEST_NOT_FOUND' }); return; }
    const replyId = `reply-${crypto.randomUUID()}`;
    await db.queryWithTenantContext(institutionId,
      `INSERT INTO request_replies (id, institution_id, request_id, author_user_id, author_name, author_role, is_internal_remark, message, created_at)
       VALUES ($1, $2, $3, $4, $5, 'Developer', FALSE, $6, CURRENT_TIMESTAMP)`,
      [replyId, institutionId, req.params.requestId, req.user!.id, req.user!.fullName || req.user!.username, message]
    );
    await audit(req.user!.id, 'DEVELOPER_SUPPORT_REPLY_SENT', 'service_request', req.params.requestId);
    res.status(201).json({ success: true, replyId, message: 'Support reply recorded.' });
  } catch (error: any) {
    console.error('[Developer Support Reply]', error?.message || error);
    res.status(503).json({ success: false, error: 'Support reply could not be saved.', code: 'SUPPORT_REPLY_FAILED' });
  }
});

router.put('/me/clients/:institutionId/support/requests/:requestId/status', requireRole('Developer'), async (req: AuthenticatedRequest, res: Response) => {
  const institutionId = String(req.params.institutionId);
  const status = String(req.body?.status || '');
  const allowed = ['Acknowledged', 'In Progress', 'Waiting for Parent/Student', 'Resolved', 'Closed'];
  if (!allowed.includes(status)) { res.status(400).json({ success: false, error: 'Unsupported support status.', code: 'INVALID_SUPPORT_STATUS' }); return; }
  const remarks = String(req.body?.remarks || '').trim().slice(0, 2000);
  try {
    if (!(await requireActiveDeveloper(req.user!.id))) { res.status(403).json({ success: false, error: 'Active Developer access required.', code: 'DEVELOPER_ACCESS_DENIED' }); return; }
    await createInstitutionBackup(institutionId, req.user!.id, 'PRE_CHANGE');
    const tickets = await db.queryWithTenantContext(institutionId,'SELECT status FROM service_requests WHERE id = $1 AND institution_id = $2 LIMIT 1', [req.params.requestId, institutionId]);
    if (!tickets.length) { res.status(404).json({ success: false, error: 'Support request not found.', code: 'SUPPORT_REQUEST_NOT_FOUND' }); return; }
    const previous = String(tickets[0].status || 'Submitted');
    await db.queryWithTenantContext(institutionId,
      `UPDATE service_requests SET status = $1, resolution_remarks = CASE WHEN $1 = 'Resolved' AND $2 <> '' THEN $2 ELSE resolution_remarks END,
        resolved_by = CASE WHEN $1 = 'Resolved' THEN $3 ELSE resolved_by END,
        resolved_at = CASE WHEN $1 = 'Resolved' THEN CURRENT_TIMESTAMP ELSE resolved_at END,
        updated_at = CURRENT_TIMESTAMP WHERE id = $4 AND institution_id = $5`,
      [status, remarks, req.user!.fullName || req.user!.username, req.params.requestId, institutionId]
    );
    await db.queryWithTenantContext(institutionId,
      `INSERT INTO request_replies (id, institution_id, request_id, author_user_id, author_name, author_role, is_internal_remark, message, status_transition, created_at)
       VALUES ($1, $2, $3, $4, $5, 'Developer', FALSE, $6, $7, CURRENT_TIMESTAMP)`,
      [`reply-${crypto.randomUUID()}`, institutionId, req.params.requestId, req.user!.id, req.user!.fullName || req.user!.username, remarks || `Status updated to ${status}`, `${previous} -> ${status}`]
    );
    await audit(req.user!.id, 'DEVELOPER_SUPPORT_STATUS_CHANGED', 'service_request', req.params.requestId, { previous, status });
    res.json({ success: true, status });
  } catch (error: any) {
    console.error('[Developer Support Status]', error?.message || error);
    res.status(503).json({ success: false, error: 'Support status could not be updated.', code: 'SUPPORT_STATUS_UPDATE_FAILED' });
  }
});

// Developer view: open any registered client workspace after revalidating the active platform Developer identity.
router.get('/me/clients/:institutionId/security-alerts', requireRole('Developer'), async (req: AuthenticatedRequest, res: Response) => {
  await requireClientGrant(req,res,async()=>{
    try {
      await db.query(`CREATE TABLE IF NOT EXISTS teqverse_login_security_alerts (
        id varchar(64) PRIMARY KEY, institution_id varchar(128), attempted_identifier varchar(320) NOT NULL,
        reason varchar(64) NOT NULL, request_path varchar(512) NOT NULL, ip_address varchar(128),
        user_agent text, created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`);
      const rows=await db.query(`SELECT id,institution_id,attempted_identifier,reason,request_path,ip_address,user_agent,created_at
        FROM teqverse_login_security_alerts WHERE institution_id=$1 ORDER BY created_at DESC LIMIT 100`,[req.params.institutionId]);
      res.json({success:true,alerts:rows});
    } catch {
      res.status(503).json({success:false,error:'School login security alerts are unavailable.',code:'SECURITY_ALERTS_UNAVAILABLE'});
    }
  },'client.audit.view');
});

router.get('/me/clients/:institutionId/workspace', requireRole('Developer'), async (req: AuthenticatedRequest, res: Response) => {
  const institutionId = String(req.params.institutionId || '').trim();
  if (!institutionId) {
    res.status(400).json({ success: false, error: 'A client institution ID is required.', code: 'CLIENT_ID_REQUIRED' });
    return;
  }
  try {
    const active = await requireActiveDeveloper(req.user!.id);
    if (!active) { res.status(403).json({ success: false, error: 'Developer access is not active.', code: 'DEVELOPER_ACCESS_DENIED' }); return; }
    await ensureControlCentreSchema();
    const rows = await db.query(
      `SELECT i.id,c.client_code AS code,i.name,i.email,i.phone,i.city,i.state,i.country,g.permissions,g.expires_at AS grant_expires_at
         FROM institutions i JOIN developer_client_codes c ON c.institution_id=i.id
         JOIN developer_client_grants g ON g.institution_id=i.id
         JOIN platform_developers d ON d.id=g.developer_id AND d.user_id=$2
        WHERE i.id=$1 AND i.id<>'teqverse-platform' AND d.status='ACTIVE'
          AND (d.expires_at IS NULL OR d.expires_at>CURRENT_TIMESTAMP)
          AND g.is_active=TRUE
          AND (g.expires_at IS NULL OR g.expires_at>CURRENT_TIMESTAMP) LIMIT 1`,
      [institutionId,req.user!.id]
    );
    if (!rows.length) {
      res.status(403).json({ success: false, error: 'You do not have active client workspace access.', code: 'CLIENT_GRANT_ACCESS_DENIED' });
      return;
    }
    const row = rows[0];
    await audit(req.user!.id, 'DEVELOPER_CLIENT_WORKSPACE_OPENED', 'institution', institutionId);
    res.json({
      success: true,
      client: { id: row.id, code: row.code, name: row.name, email: row.email, phone: row.phone, city: row.city, state: row.state, country: row.country },
      permissions: Array.isArray(row.permissions) ? row.permissions : [],
      grant_expires_at: row.grant_expires_at
    });
  } catch (error: any) {
    console.error('[Developer Client Workspace]', error?.message || error);
    res.status(503).json({ success: false, error: 'Client workspace is temporarily unavailable.', code: 'CLIENT_WORKSPACE_UNAVAILABLE' });
  }
});

/**
 * Owner platform overview. Counts are read from the authoritative PostgreSQL
 * database; school rows are tenant-level aggregates, never client-supplied.
 */
router.get('/owner/targets', requirePlatformOwner, async (_req: AuthenticatedRequest, res: Response) => {
  try {
    await db.query(`CREATE TABLE IF NOT EXISTS developer_platform_targets (
      target_key varchar(80) PRIMARY KEY, target_value integer NOT NULL CHECK(target_value >= 0),
      updated_by_user_id varchar(128), updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`);
    const rows=await db.query('SELECT target_key,target_value,updated_at FROM developer_platform_targets WHERE target_key=$1 LIMIT 1',['monthly_school_registrations']);
    res.json({success:true,target:rows[0]||null});
  } catch {
    res.status(503).json({success:false,error:'Platform targets are unavailable.',code:'PLATFORM_TARGETS_UNAVAILABLE'});
  }
});
router.put('/owner/targets', requirePlatformOwner, async (req: AuthenticatedRequest, res: Response) => {
  const value=Number(req.body?.monthlySchoolRegistrations);
  if(!Number.isInteger(value)||value<0||value>1000000){res.status(400).json({success:false,error:'Monthly school registration target must be a whole number from 0 to 1,000,000.',code:'INVALID_TARGET'});return;}
  try {
    await db.query(`CREATE TABLE IF NOT EXISTS developer_platform_targets (
      target_key varchar(80) PRIMARY KEY, target_value integer NOT NULL CHECK(target_value >= 0),
      updated_by_user_id varchar(128), updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`);
    const rows=await db.query(`INSERT INTO developer_platform_targets(target_key,target_value,updated_by_user_id)
      VALUES('monthly_school_registrations',$1,$2)
      ON CONFLICT(target_key) DO UPDATE SET target_value=EXCLUDED.target_value,updated_by_user_id=EXCLUDED.updated_by_user_id,updated_at=CURRENT_TIMESTAMP
      RETURNING target_key,target_value,updated_at`,[value,req.user!.id]);
    await audit(req.user!.id,'PLATFORM_TARGET_UPDATED','platform_target','monthly_school_registrations',{value});
    res.json({success:true,target:rows[0]});
  } catch {
    res.status(503).json({success:false,error:'Platform target could not be saved.',code:'PLATFORM_TARGET_SAVE_FAILED'});
  }
});

router.get('/owner/security-alerts', requirePlatformOwner, async (_req: AuthenticatedRequest, res: Response) => {
  try {
    await db.query(`CREATE TABLE IF NOT EXISTS teqverse_login_security_alerts (
      id varchar(64) PRIMARY KEY, institution_id varchar(128), attempted_identifier varchar(320) NOT NULL,
      reason varchar(64) NOT NULL, request_path varchar(512) NOT NULL, ip_address varchar(128),
      user_agent text, created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`);
    const rows = await db.query(`SELECT a.id,a.institution_id,i.name AS institution_name,i.code AS institution_code,
      a.attempted_identifier,a.reason,a.request_path,a.ip_address,a.user_agent,a.created_at
      FROM teqverse_login_security_alerts a LEFT JOIN institutions i ON i.id=a.institution_id
      ORDER BY a.created_at DESC LIMIT 100`);
    res.json({success:true,alerts:rows});
  } catch (error:any) {
    res.status(503).json({success:false,error:'Login security alerts are unavailable.',code:'SECURITY_ALERTS_UNAVAILABLE'});
  }
});

router.get('/owner/overview', requirePlatformOwner, async (_req: AuthenticatedRequest, res: Response) => {
  try {
    // Ensure the authoritative license tables exist before reading trial/expiry state.
    await ensureLicenseSchema();
    const [summary, schools, duplicateEmails, duplicateNames] = await Promise.all([
      db.query(`
        SELECT
          COUNT(*)::int AS total_schools,
          COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM users u WHERE u.institution_id=institutions.id AND LOWER(COALESCE(u.role,''))='school admin' AND COALESCE(u.is_active,FALSE)=FALSE))::int AS approval_pending,
          COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM users u WHERE u.institution_id=institutions.id AND LOWER(COALESCE(u.role,''))='school admin' AND COALESCE(u.is_active,FALSE)=TRUE))::int AS approved,
          COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM users u WHERE u.institution_id=institutions.id AND LOWER(COALESCE(u.role,''))='school admin' AND LOWER(COALESCE(u.status,'')) IN ('suspended','terminated','deactivated')))::int AS suspended_or_terminated,
          (SELECT COUNT(*)::int FROM users u JOIN institutions ui ON ui.id = u.institution_id WHERE ui.id <> 'teqverse-platform' AND UPPER(COALESCE(ui.code,'')) <> 'TEQVERSE-PLATFORM') AS total_users,
          (SELECT COUNT(*)::int FROM institutions i JOIN teqverse_institution_licenses l ON l.institution_id=i.id
            WHERE i.id <> 'teqverse-platform' AND UPPER(COALESCE(i.code,'')) <> 'TEQVERSE-PLATFORM'
              AND l.status='TRIAL' AND (l.expires_at IS NULL OR l.expires_at > NOW())) AS active_trials,
          (SELECT COUNT(*)::int FROM institutions i JOIN teqverse_institution_licenses l ON l.institution_id=i.id
            WHERE i.id <> 'teqverse-platform' AND UPPER(COALESCE(i.code,'')) <> 'TEQVERSE-PLATFORM'
              AND l.status='ACTIVE' AND (l.expires_at IS NULL OR l.expires_at > NOW())) AS active_licenses,
          (SELECT COUNT(*)::int FROM institutions i JOIN teqverse_institution_licenses l ON l.institution_id=i.id
            WHERE i.id <> 'teqverse-platform' AND UPPER(COALESCE(i.code,'')) <> 'TEQVERSE-PLATFORM'
              AND (l.status IN ('EXPIRED','REVOKED','SUSPENDED') OR (l.status IN ('TRIAL','ACTIVE') AND l.expires_at <= NOW()))) AS expired_or_blocked_licenses,
          (SELECT COUNT(*)::int FROM institutions i JOIN teqverse_institution_licenses l ON l.institution_id=i.id
            WHERE i.id <> 'teqverse-platform' AND UPPER(COALESCE(i.code,'')) <> 'TEQVERSE-PLATFORM'
              AND l.status IN ('TRIAL','ACTIVE') AND l.expires_at > NOW() AND l.expires_at <= NOW() + INTERVAL '7 days') AS licenses_expiring_7_days
        FROM institutions WHERE id <> 'teqverse-platform' AND UPPER(COALESCE(code,'')) <> 'TEQVERSE-PLATFORM'
      `),
      db.query(`
        SELECT i.id, i.code, i.name, i.email, i.phone, i.city, i.state, i.country,
               i.created_at,
               COUNT(DISTINCT u.id)::int AS user_count,
               COUNT(DISTINCT u.id) FILTER (WHERE COALESCE(u.is_active,FALSE)=TRUE)::int AS active_user_count,
               COUNT(DISTINCT u.id) FILTER (WHERE LOWER(COALESCE(u.status,'')) LIKE '%pending%')::int AS pending_user_count,
               CASE
                 WHEN l.institution_id IS NULL THEN 'NOT_INITIALIZED'
                 WHEN l.status IN ('TRIAL','ACTIVE') AND l.expires_at IS NOT NULL AND l.expires_at <= NOW() THEN 'EXPIRED'
                 ELSE l.status
               END AS license_status,
               l.plan AS license_plan,
               l.expires_at AS license_expires_at,
               l.is_evaluation AS is_evaluation,
               CASE WHEN l.expires_at IS NULL THEN NULL
                    ELSE GREATEST(0, CEIL(EXTRACT(EPOCH FROM (l.expires_at - NOW())) / 86400)::int)
               END AS license_days_remaining
        FROM institutions i
        LEFT JOIN users u ON u.institution_id=i.id
        LEFT JOIN teqverse_institution_licenses l ON l.institution_id=i.id
        WHERE i.id <> 'teqverse-platform' AND UPPER(COALESCE(i.code,'')) <> 'TEQVERSE-PLATFORM'
        GROUP BY i.id, l.institution_id, l.status, l.plan, l.expires_at, l.is_evaluation
        ORDER BY i.created_at DESC NULLS LAST
      `),
      db.query(`
        SELECT LOWER(TRIM(email)) AS email, COUNT(*)::int AS occurrences,
               ARRAY_AGG(name ORDER BY name) AS school_names
        FROM institutions WHERE id <> 'teqverse-platform' AND UPPER(COALESCE(code,'')) <> 'TEQVERSE-PLATFORM' AND NULLIF(TRIM(email),'') IS NOT NULL
        GROUP BY LOWER(TRIM(email)) HAVING COUNT(*) > 1
        ORDER BY COUNT(*) DESC
      `),
      db.query(`
        SELECT REGEXP_REPLACE(LOWER(COALESCE(name,'')),'[^a-z0-9]','','g') AS normalized_name,
               COUNT(*)::int AS occurrences, ARRAY_AGG(name ORDER BY name) AS school_names
        FROM institutions WHERE id <> 'teqverse-platform' AND UPPER(COALESCE(code,'')) <> 'TEQVERSE-PLATFORM' AND NULLIF(TRIM(name),'') IS NOT NULL
        GROUP BY REGEXP_REPLACE(LOWER(COALESCE(name,'')),'[^a-z0-9]','','g')
        HAVING COUNT(*) > 1 ORDER BY COUNT(*) DESC
      `)
    ]);
    // Gather real platform-wide operational, sync, and notification metrics across client institutions.
    const safeScalar = async <T,>(sql: string, fallback: T): Promise<T> => {
      try {
        const rows = await db.query(sql);
        const val = rows?.[0]?.val;
        return val !== undefined && val !== null ? (val as T) : fallback;
      } catch {
        return fallback;
      }
    };

    const [
      totalStudents,
      totalStaff,
      totalParents,
      totalClasses,
      totalAttendanceRecords,
      todayAttendanceRecords,
      totalFeeCollected,
      totalFeePending,
      totalExams,
      unreadNotifications,
      pendingSyncConflicts,
      activeSessions,
      recentAuditEvents24h
    ] = await Promise.all([
      safeScalar<number>(`SELECT COUNT(*)::int AS val FROM students s JOIN institutions i ON i.id = s.institution_id WHERE i.id <> 'teqverse-platform' AND UPPER(COALESCE(i.code,'')) <> 'TEQVERSE-PLATFORM' AND COALESCE(s.is_deleted,FALSE) = FALSE`, 0),
      safeScalar<number>(`SELECT COUNT(*)::int AS val FROM staff st JOIN institutions i ON i.id = st.institution_id WHERE i.id <> 'teqverse-platform' AND UPPER(COALESCE(i.code,'')) <> 'TEQVERSE-PLATFORM'`, 0),
      safeScalar<number>(`SELECT COUNT(*)::int AS val FROM users u JOIN institutions i ON i.id = u.institution_id WHERE i.id <> 'teqverse-platform' AND UPPER(COALESCE(i.code,'')) <> 'TEQVERSE-PLATFORM' AND LOWER(COALESCE(u.role,'')) = 'parent'`, 0),
      safeScalar<number>(`SELECT COUNT(*)::int AS val FROM classes c JOIN institutions i ON i.id = c.institution_id WHERE i.id <> 'teqverse-platform' AND UPPER(COALESCE(i.code,'')) <> 'TEQVERSE-PLATFORM'`, 0),
      safeScalar<number>(`SELECT COUNT(*)::int AS val FROM student_attendance a JOIN institutions i ON i.id = a.institution_id WHERE i.id <> 'teqverse-platform'`, 0),
      safeScalar<number>(`SELECT COUNT(*)::int AS val FROM student_attendance a JOIN institutions i ON i.id = a.institution_id WHERE i.id <> 'teqverse-platform' AND a.attendance_date = CURRENT_DATE`, 0),
      safeScalar<number>(`SELECT COALESCE(SUM(fp.amount_paid),0)::float8 AS val FROM fee_payments fp JOIN institutions i ON i.id = fp.institution_id WHERE i.id <> 'teqverse-platform' AND COALESCE(fp.is_cancelled,FALSE) = FALSE`, 0),
      safeScalar<number>(`SELECT COALESCE(SUM(GREATEST(0, COALESCE(s.fee_balance,0))),0)::float8 AS val FROM students s JOIN institutions i ON i.id = s.institution_id WHERE i.id <> 'teqverse-platform' AND COALESCE(s.is_deleted,FALSE) = FALSE`, 0),
      safeScalar<number>(`SELECT COUNT(*)::int AS val FROM exams e JOIN institutions i ON i.id = e.institution_id WHERE i.id <> 'teqverse-platform'`, 0),
      safeScalar<number>(`SELECT COUNT(*)::int AS val FROM in_app_notifications n WHERE COALESCE(n.is_read,FALSE) = FALSE`, 0),
      safeScalar<number>(`SELECT COUNT(*)::int AS val FROM sync_conflicts sc WHERE UPPER(COALESCE(sc.resolution_status,'PENDING')) = 'PENDING'`, 0),
      safeScalar<number>(`SELECT COUNT(*)::int AS val FROM user_sessions us WHERE COALESCE(us.is_revoked,FALSE) = FALSE AND us.expires_at > CURRENT_TIMESTAMP`, 0),
      safeScalar<number>(`SELECT COUNT(*)::int AS val FROM audit_logs al WHERE al.created_at >= NOW() - INTERVAL '24 hours'`, 0)
    ]);

    const summaryPayload = {
      ...(summary[0] || {}),
      total_students: totalStudents,
      total_staff: totalStaff,
      total_parents: totalParents,
      total_classes: totalClasses,
      total_attendance_records: totalAttendanceRecords,
      today_attendance_records: todayAttendanceRecords,
      total_fee_collected: Number(totalFeeCollected || 0),
      total_fee_pending: Number(totalFeePending || 0),
      total_exams: totalExams,
      unread_notifications: unreadNotifications,
      pending_sync_conflicts: pendingSyncConflicts,
      active_sessions: activeSessions,
      recent_audit_events_24h: recentAuditEvents24h
    };

    res.json({
      success: true,
      generatedAt: new Date().toISOString(),
      summary: summaryPayload,
      platformHealth: {
        apiStatus: 'HEALTHY',
        dbEngine: db.engine,
        webVersion: APP_VERSION.versionName,
        webVersionCode: APP_VERSION.versionCode,
        apkVersion: APP_VERSION.versionName,
        apkVersionCode: APP_VERSION.versionCode,
        checkedAt: new Date().toISOString()
      },
      schools,
      duplicateAlerts: { emails: duplicateEmails, schoolNames: duplicateNames }
    });
  } catch (error: any) {
    console.error('[Owner Overview]', error?.message || error);
    res.status(503).json({ success: false, error: 'Platform overview is temporarily unavailable.', code: 'OWNER_OVERVIEW_UNAVAILABLE' });
  }
});



// Owner-only: consolidated client operations, sync/connectivity and staff monitoring.
// "ONLINE" means the school has reported a successful sync in the last five minutes;
// absence of a recent sync is never treated as proof that the school is currently online.
router.get('/owner/clients/:institutionId/monitoring', requirePlatformOwner, async (req: AuthenticatedRequest, res: Response) => {
  const institutionId = String(req.params.institutionId || '').trim();
  if (!institutionId) {
    res.status(400).json({ error: 'A client institution ID is required', code: 'CLIENT_ID_REQUIRED' });
    return;
  }
  try {
    const clients = await db.query(
      `SELECT i.id, i.code, i.name, i.email, i.phone, i.city, i.state, i.country, i.created_at,
              (SELECT COUNT(*)::int FROM students s WHERE s.institution_id = i.id AND COALESCE(s.is_deleted,FALSE) = FALSE) AS student_count,
              (SELECT COUNT(*)::int FROM staff st WHERE st.institution_id = i.id) AS staff_count,
              (SELECT COUNT(*)::int FROM classes c WHERE c.institution_id = i.id) AS class_count,
              (SELECT COUNT(*)::int FROM users u WHERE u.institution_id = i.id) AS account_count,
              (SELECT COUNT(*)::int FROM users u WHERE u.institution_id = i.id AND COALESCE(u.is_active,FALSE) = TRUE AND LOWER(COALESCE(u.status,'')) = 'active') AS active_account_count,
              (SELECT COUNT(*)::int FROM student_attendance a WHERE a.institution_id = i.id) AS attendance_records,
              (SELECT COUNT(*)::int FROM fee_payments fp WHERE fp.institution_id = i.id) AS fee_payment_records,
              (SELECT COALESCE(SUM(fp.amount_paid),0)::numeric FROM fee_payments fp WHERE fp.institution_id = i.id AND COALESCE(fp.is_cancelled,FALSE) = FALSE) AS collected_fees,
              (SELECT COUNT(*)::int FROM documents d WHERE d.institution_id = i.id AND COALESCE(d.is_archived,FALSE) = FALSE) AS document_count,
              (SELECT COUNT(*)::int FROM sync_conflicts sc WHERE sc.institution_id = i.id AND UPPER(COALESCE(sc.resolution_status,'PENDING')) = 'PENDING') AS pending_sync_conflicts,
              (SELECT MAX(sol.processed_at) FROM sync_operations_log sol WHERE sol.institution_id = i.id) AS last_sync_at,
              (SELECT COUNT(*)::int FROM user_sessions us WHERE us.institution_id = i.id AND COALESCE(us.is_revoked,FALSE) = FALSE AND us.expires_at > CURRENT_TIMESTAMP) AS active_sessions
         FROM institutions i WHERE i.id = $1 LIMIT 1`,
      [institutionId]
    );
    if (!clients.length) {
      res.status(404).json({ error: 'Client institution not found', code: 'CLIENT_NOT_FOUND' });
      return;
    }
    const client = clients[0];
    const lastSyncMs = client.last_sync_at ? new Date(client.last_sync_at).getTime() : 0;
    const recentSync = lastSyncMs > 0 && Date.now() - lastSyncMs <= 2 * 60 * 1000;
    client.connectivity_status = recentSync ? 'ONLINE' : (client.last_sync_at ? 'OFFLINE' : 'NEVER_SYNCED');

    const staff = await db.query(
      `SELECT st.id, st.emp_id, st.name, st.role, st.designation, st.department,
              st.phone, st.email, st.status, st.joining_date,
              u.id AS account_id, u.username, u.is_active AS account_is_active,
              u.status AS account_status, u.last_login_at,
              (SELECT MAX(p.last_seen_at) FROM user_presence_heartbeats p
                JOIN user_sessions us ON us.institution_id=p.institution_id AND us.user_id=p.user_id AND us.id=p.session_id
                  AND COALESCE(us.is_revoked,FALSE)=FALSE AND us.expires_at>CURRENT_TIMESTAMP
                WHERE p.institution_id = st.institution_id AND p.user_id = u.id) AS last_sync_at
         FROM staff st
         LEFT JOIN users u ON u.institution_id = st.institution_id AND u.linked_entity_id = st.id
        WHERE st.institution_id = $1
        ORDER BY st.name
        LIMIT 5000`,
      [institutionId]
    );
    const recentStaff = staff.map((member: any) => {
      const syncMs = member.last_sync_at ? new Date(member.last_sync_at).getTime() : 0;
      return {
        ...member,
        presence_status: syncMs > 0 && Date.now() - syncMs <= 2 * 60 * 1000
          ? 'ONLINE'
          : (member.account_id && member.account_is_active ? 'ACCOUNT_ACTIVE' : 'OFFLINE')
      };
    });

    const accounts = await db.query(
      `SELECT u.id, u.username, u.full_name, u.email, u.phone, u.role, u.designation,
              u.status, u.is_active, u.last_login_at, u.created_at,
              (SELECT MAX(p.last_seen_at) FROM user_presence_heartbeats p
                JOIN user_sessions us ON us.institution_id=p.institution_id AND us.user_id=p.user_id AND us.id=p.session_id
                  AND COALESCE(us.is_revoked,FALSE)=FALSE AND us.expires_at>CURRENT_TIMESTAMP
                WHERE p.institution_id = u.institution_id AND p.user_id = u.id) AS last_sync_at
         FROM users u
        WHERE u.institution_id = $1
        ORDER BY u.role, u.full_name
        LIMIT 10000`,
      [institutionId]
    );

    await audit(req.user!.id, 'CLIENT_MONITORING_VIEWED', 'institution', institutionId);
    res.json({
      success: true,
      generatedAt: new Date().toISOString(),
      client,
      staff: recentStaff,
      accounts,
      definitions: {
        online: 'An authenticated, recently active device sent a heartbeat within the last two minutes.',
        offline: 'A previous authenticated heartbeat exists, but none was received within the last two minutes.',
        neverSynced: 'No authenticated device heartbeat has been recorded for this client.'
      }
    });
  } catch (error: any) {
    console.error('[Client Monitoring]', error?.message || error);
    res.status(503).json({ error: 'Client monitoring data is temporarily unavailable', code: 'CLIENT_MONITORING_UNAVAILABLE' });
  }
});

function csvCell(value: unknown): string {
  let text = value === null || value === undefined ? '' :
    (typeof value === 'object' ? JSON.stringify(value) : String(value));
  // Prevent spreadsheet formula execution when a CSV is opened in Excel/Sheets.
  if (/^[\\s]*[=+@-]/.test(text)) text = "'" + text;
  return '"' + text.replace(/"/g, '""') + '"';
}

const CLIENT_EXPORTS: Record<string, { filename: string; sql: string; columns: string[] }> = {
  accounts: {
    filename: 'accounts',
    columns: ['id','username','full_name','email','phone','role','designation','status','is_active','last_login_at','created_at'],
    sql: `SELECT id, username, full_name, email, phone, role, designation, status, is_active, last_login_at, created_at
          FROM users WHERE institution_id = $1 ORDER BY role, full_name LIMIT 100000`
  },
  students: {
    filename: 'students',
    columns: ['id','admission_no','roll_no','first_name','last_name','class_grade','section','gender','dob','blood_group','parent_name','parent_phone','parent_email','father_name','father_phone','mother_name','mother_phone','emergency_contact','address','commute_type','status','fee_balance','created_at','updated_at'],
    sql: `SELECT id, admission_no, roll_no, first_name, last_name, class_grade, section, gender, dob, blood_group, parent_name, parent_phone, parent_email, father_name, father_phone, mother_name, mother_phone, emergency_contact, address, commute_type, status, fee_balance, created_at, updated_at
          FROM students WHERE institution_id = $1 AND COALESCE(is_deleted,FALSE) = FALSE ORDER BY class_grade, section, roll_no LIMIT 100000`
  },
  staff: {
    filename: 'staff',
    columns: ['id','emp_id','name','role','designation','department','phone','email','qualification','joining_date','status','created_at','updated_at'],
    sql: `SELECT id, emp_id, name, role, designation, department, phone, email, qualification, joining_date, status, created_at, updated_at
          FROM staff WHERE institution_id = $1 ORDER BY name LIMIT 100000`
  },
  attendance: {
    filename: 'student-attendance',
    columns: ['id','date','student_id','student_name','class_grade','section','status','punch_time','verification_mode','remarks','created_at'],
    sql: `SELECT id, date, student_id, student_name, class_grade, section, status, punch_time, verification_mode, remarks, created_at
          FROM student_attendance WHERE institution_id = $1 ORDER BY date, class_grade, section LIMIT 100000`
  },
  fee_payments: {
    filename: 'fee-payments',
    columns: ['id','receipt_no','student_id','student_name','admission_no','class_grade','amount_paid','payment_mode','payment_date','transaction_ref','fee_heads_breakdown','collected_by','is_cancelled','cancellation_reason','created_at'],
    sql: `SELECT id, receipt_no, student_id, student_name, admission_no, class_grade, amount_paid, payment_mode, payment_date, transaction_ref, fee_heads_breakdown, collected_by, is_cancelled, cancellation_reason, created_at
          FROM fee_payments WHERE institution_id = $1 ORDER BY payment_date, receipt_no LIMIT 100000`
  }
};

// Owner-only: export one client dataset as a spreadsheet-safe CSV.
// Sensitive Aadhaar numbers, passwords, session tokens and biometric templates are intentionally excluded.
router.get('/owner/clients/:institutionId/export/:dataset', requirePlatformOwner, async (req: AuthenticatedRequest, res: Response) => {
  const institutionId = String(req.params.institutionId || '').trim();
  const dataset = String(req.params.dataset || '').trim().toLowerCase();
  const spec = CLIENT_EXPORTS[dataset];
  if (!institutionId || !spec) {
    res.status(400).json({ error: 'Choose a supported dataset: accounts, students, staff, attendance, fee_payments', code: 'INVALID_EXPORT_DATASET' });
    return;
  }
  try {
    const client = await db.query('SELECT id, code, name FROM institutions WHERE id = $1 LIMIT 1', [institutionId]);
    if (!client.length) {
      res.status(404).json({ error: 'Client institution not found', code: 'CLIENT_NOT_FOUND' });
      return;
    }
    const rows = await db.query(spec.sql, [institutionId]);
    const csv = [
      spec.columns.map(csvCell).join(','),
      ...rows.map((row: any) => spec.columns.map(column => csvCell(row[column])).join(','))
    ].join('\\r\\n');
    await audit(req.user!.id, 'CLIENT_DATA_EXPORTED', 'institution', institutionId, { dataset, rowCount: rows.length });
    res.json({
      success: true,
      filename: `TEQVERSE_${String(client[0].code || institutionId).replace(/[^a-zA-Z0-9_-]/g, '_')}_${spec.filename}.csv`,
      rowCount: rows.length,
      csv
    });
  } catch (error: any) {
    console.error('[Client Data Export]', error?.message || error);
    res.status(503).json({ error: 'Client data export failed', code: 'CLIENT_EXPORT_FAILED' });
  }
});

// Owner-only: review all developer tasks with developer and client labels.
router.get('/owner/tasks', requirePlatformOwner, async (_req: AuthenticatedRequest, res: Response) => {
  try {
    const rows = await db.query(
      `SELECT t.id, t.developer_id, t.institution_id, t.title, t.description, t.priority,
              t.status, t.due_at, t.created_at, t.updated_at,
              u.full_name AS developer_name, i.name AS client_name
         FROM developer_client_tasks t
         JOIN platform_developers d ON d.id = t.developer_id
         JOIN users u ON u.id = d.user_id
         JOIN institutions i ON i.id = t.institution_id
        ORDER BY CASE t.status WHEN 'BLOCKED' THEN 0 WHEN 'IN_PROGRESS' THEN 1 WHEN 'TODO' THEN 2 ELSE 3 END,
                 CASE t.priority WHEN 'URGENT' THEN 0 WHEN 'HIGH' THEN 1 WHEN 'MEDIUM' THEN 2 ELSE 3 END,
                 t.due_at NULLS LAST, t.created_at DESC
        LIMIT 500`
    );
    res.json({ success: true, tasks: rows });
  } catch (error: any) {
    console.error('[Owner Developer Tasks]', error?.message || error);
    res.status(503).json({ success: false, error: 'Developer task assignments are temporarily unavailable.', code: 'OWNER_TASKS_UNAVAILABLE' });
  }
});

// Owner-only: assign a tracked task to a developer for one explicitly granted client.
router.post('/owner/developers/:developerId/tasks', requirePlatformOwner, async (req: AuthenticatedRequest, res: Response) => {
  const institutionId = String(req.body?.institutionId || '').trim();
  const title = String(req.body?.title || '').trim();
  const description = String(req.body?.description || '').trim();
  const priority = String(req.body?.priority || 'MEDIUM').toUpperCase();
  const dueAt = req.body?.dueAt ? new Date(String(req.body.dueAt)) : null;
  if (!institutionId || !title || title.length > 200 || description.length > 5000 || !['LOW','MEDIUM','HIGH','URGENT'].includes(priority) || (req.body?.dueAt && (!dueAt || !Number.isFinite(dueAt.getTime())))) { res.status(400).json({ success: false, error: 'Provide a client, title, valid priority and optional due date.', code: 'INVALID_DEVELOPER_TASK' }); return; }
  try {
    const grants = await db.query("SELECT d.id FROM platform_developers d JOIN developer_client_grants g ON g.developer_id = d.id WHERE d.id = $1 AND d.status = 'ACTIVE' AND (d.expires_at IS NULL OR d.expires_at > CURRENT_TIMESTAMP) AND g.institution_id = $2 AND g.is_active = TRUE AND (g.expires_at IS NULL OR g.expires_at > CURRENT_TIMESTAMP) AND COALESCE(g.permissions, '[]'::jsonb) @> '[\"client.tasks\"]'::jsonb LIMIT 1", [req.params.developerId, institutionId]);
    if (!grants.length) { res.status(403).json({ success: false, error: 'Developer must have an active client.tasks grant for this institution.', code: 'CLIENT_PERMISSION_DENIED' }); return; }
    const id = crypto.randomUUID();
    const rows = await db.query("INSERT INTO developer_client_tasks (id, developer_id, institution_id, title, description, priority, status, due_at, created_by_user_id) VALUES ($1,$2,$3,$4,$5,$6,'TODO',$7,$8) RETURNING id, developer_id, institution_id, title, description, priority, status, due_at, created_at, updated_at", [id, req.params.developerId, institutionId, title, description, priority, dueAt, req.user!.id]);
    await audit(req.user!.id, 'DEVELOPER_TASK_CREATED', 'developer_client_task', id, { institutionId, developerId: req.params.developerId, priority });
    res.status(201).json({ success: true, task: rows[0] });
  } catch (error: any) { console.error('[Developer Task Create]', error?.message || error); res.status(503).json({ success: false, error: 'Task could not be assigned.', code: 'DEVELOPER_TASK_CREATE_FAILED' }); }
});

router.get('/me/clients/:institutionId/tasks', requireRole('Developer'), async (req: AuthenticatedRequest, res: Response) => {
  await requireClientGrant(req, res, async () => {
    try {
      const developerId = String((req as any).developerClientGrant.developer_id);
      const rows = await db.query("SELECT id, title, description, priority, status, due_at, created_at, updated_at, completed_at FROM developer_client_tasks WHERE developer_id = $1 AND institution_id = $2 ORDER BY CASE priority WHEN 'URGENT' THEN 0 WHEN 'HIGH' THEN 1 WHEN 'MEDIUM' THEN 2 ELSE 3 END, due_at NULLS LAST, created_at DESC LIMIT 200", [developerId, req.params.institutionId]);
      await audit(req.user!.id, 'DEVELOPER_TASKS_VIEWED', 'institution', req.params.institutionId, { count: rows.length });
      res.json({ success: true, tasks: rows });
    } catch (error: any) { console.error('[Developer Task List]', error?.message || error); res.status(503).json({ success: false, error: 'Tasks are temporarily unavailable.', code: 'DEVELOPER_TASKS_UNAVAILABLE' }); }
  }, 'client.tasks');
});

router.patch('/me/clients/:institutionId/tasks/:taskId/status', requireRole('Developer'), async (req: AuthenticatedRequest, res: Response) => {
  const status = String(req.body?.status || '').toUpperCase();
  if (!['TODO','IN_PROGRESS','BLOCKED','DONE'].includes(status)) { res.status(400).json({ success: false, error: 'Status must be TODO, IN_PROGRESS, BLOCKED, or DONE.', code: 'INVALID_DEVELOPER_TASK_STATUS' }); return; }
  await requireClientGrant(req, res, async () => {
    try {
      const developerId = String((req as any).developerClientGrant.developer_id);
      const existing = await db.query('SELECT id, status FROM developer_client_tasks WHERE id = $1 AND developer_id = $2 AND institution_id = $3 LIMIT 1', [req.params.taskId, developerId, req.params.institutionId]);
      if (!existing.length) { res.status(404).json({ success: false, error: 'Task not found in this client workspace.', code: 'DEVELOPER_TASK_NOT_FOUND' }); return; }
      const previous = String(existing[0].status);
      const updated = await db.query("UPDATE developer_client_tasks SET status = $1, completed_at = CASE WHEN $1 = 'DONE' THEN CURRENT_TIMESTAMP ELSE NULL END, updated_at = CURRENT_TIMESTAMP WHERE id = $2 AND developer_id = $3 AND institution_id = $4 RETURNING id, status, updated_at, completed_at", [status, req.params.taskId, developerId, req.params.institutionId]);
      await audit(req.user!.id, 'DEVELOPER_TASK_STATUS_CHANGED', 'developer_client_task', req.params.taskId, { institutionId: req.params.institutionId, previous, status });
      res.json({ success: true, task: updated[0] });
    } catch (error: any) { console.error('[Developer Task Status]', error?.message || error); res.status(503).json({ success: false, error: 'Task status could not be updated.', code: 'DEVELOPER_TASK_UPDATE_FAILED' }); }
  }, 'client.tasks');
});

/** Institution-scoped, read-only operational diagnostics for assigned developers. */
router.get('/me/clients/:institutionId/overview', requireRole('Developer'), async (req: AuthenticatedRequest, res: Response) => {
  await requireClientGrant(req, res, async () => {
    const institutionId = String(req.params.institutionId);
    try {
      const rows = await db.query(
        `SELECT i.id, i.code, i.name,
          (SELECT COUNT(*)::int FROM students s WHERE s.institution_id=i.id AND COALESCE(s.is_deleted,FALSE)=FALSE) AS students,
          (SELECT COUNT(*)::int FROM staff st WHERE st.institution_id=i.id) AS staff,
          (SELECT COUNT(*)::int FROM classes c WHERE c.institution_id=i.id) AS classes,
          (SELECT COUNT(*)::int FROM users u WHERE u.institution_id=i.id) AS accounts,
          (SELECT COUNT(*)::int FROM service_requests sr WHERE sr.institution_id=i.id AND LOWER(COALESCE(sr.status,'')) NOT IN ('resolved','closed')) AS open_support_requests,
          (SELECT COUNT(*)::int FROM sync_conflicts sc WHERE sc.institution_id=i.id AND UPPER(COALESCE(sc.resolution_status,'PENDING'))='PENDING') AS pending_sync_conflicts,
          (SELECT MAX(sol.processed_at) FROM sync_operations_log sol WHERE sol.institution_id=i.id) AS last_sync_at
         FROM institutions i WHERE i.id=$1 LIMIT 1`,
        [institutionId]
      );
      if (!rows.length) { res.status(404).json({ success:false, error:'Client institution not found.', code:'CLIENT_NOT_FOUND' }); return; }
      await audit(req.user!.id, 'DEVELOPER_CLIENT_OVERVIEW_VIEWED', 'institution', institutionId);
      res.json({ success:true, generatedAt:new Date().toISOString(), overview:rows[0] });
    } catch (error:any) {
      console.error('[Developer Client Overview]', error?.message || error);
      res.status(503).json({ success:false, error:'Client overview is temporarily unavailable.', code:'CLIENT_OVERVIEW_UNAVAILABLE' });
    }
  }, 'client.view');
});

router.get('/me/clients/:institutionId/health', requireRole('Developer'), async (req: AuthenticatedRequest, res: Response) => {
  await requireClientGrant(req, res, async () => {
    const institutionId = String(req.params.institutionId);
    try {
      const rows = await db.query(
        `SELECT
          (SELECT MAX(processed_at) FROM sync_operations_log WHERE institution_id=$1) AS last_sync_at,
          (SELECT COUNT(*)::int FROM sync_operations_log WHERE institution_id=$1 AND processed_at >= NOW()-INTERVAL '24 hours') AS sync_operations_24h,
          (SELECT COUNT(*)::int FROM sync_conflicts WHERE institution_id=$1 AND UPPER(COALESCE(resolution_status,'PENDING'))='PENDING') AS pending_conflicts,
          (SELECT COUNT(*)::int FROM users WHERE institution_id=$1 AND COALESCE(is_active,FALSE)=TRUE) AS active_accounts,
          (SELECT COUNT(*)::int FROM user_sessions WHERE institution_id=$1 AND COALESCE(is_revoked,FALSE)=FALSE AND expires_at>CURRENT_TIMESTAMP) AS active_sessions`,
        [institutionId]
      );
      const health = rows[0] || {};
      const lastSync = health.last_sync_at ? new Date(health.last_sync_at).getTime() : 0;
      health.sync_status = !lastSync ? 'NEVER_SYNCED' : (Date.now()-lastSync <= 5*60*1000 ? 'RECENT' : 'STALE');
      await audit(req.user!.id, 'DEVELOPER_CLIENT_HEALTH_VIEWED', 'institution', institutionId);
      res.json({ success:true, generatedAt:new Date().toISOString(), health });
    } catch (error:any) {
      console.error('[Developer Client Health]', error?.message || error);
      res.status(503).json({ success:false, error:'Client health is temporarily unavailable.', code:'CLIENT_HEALTH_UNAVAILABLE' });
    }
  }, 'app.health.view');
});

// Developer client monitoring: all reads are tenant-scoped and revalidate the
// Developer grant on every request. Sync recency is the only reliable online signal;
// a non-revoked login session alone does not prove that a person is currently online.
router.get('/me/clients/:institutionId/monitoring', requireRole('Developer'), async (req: AuthenticatedRequest, res: Response) => {
  const institutionId = String(req.params.institutionId || '').trim();
  if (!institutionId) {
    res.status(400).json({ success: false, error: 'A client institution ID is required.', code: 'CLIENT_ID_REQUIRED' });
    return;
  }
  await requireClientGrant(req, res, async () => {
    try {
      const [clientRows, staffRows, accountRows, activityRows, syncRows] = await Promise.all([
        db.queryWithTenantContext(institutionId, `
          SELECT i.id, i.code, i.name, i.city, i.state, i.country,
                 (SELECT COUNT(*)::int FROM students s WHERE s.institution_id=i.id AND COALESCE(s.is_deleted,FALSE)=FALSE) AS student_count,
                 (SELECT COUNT(*)::int FROM staff st WHERE st.institution_id=i.id) AS staff_count,
                 (SELECT COUNT(*)::int FROM users u WHERE u.institution_id=i.id) AS account_count,
                 (SELECT COUNT(*)::int FROM user_sessions us WHERE us.institution_id=i.id AND COALESCE(us.is_revoked,FALSE)=FALSE AND us.expires_at>CURRENT_TIMESTAMP) AS active_sessions,
                 (SELECT MAX(sol.processed_at) FROM sync_operations_log sol WHERE sol.institution_id=i.id) AS last_sync_at,
                 (SELECT COUNT(*)::int FROM sync_operations_log sol WHERE sol.institution_id=i.id AND sol.processed_at>=CURRENT_TIMESTAMP-INTERVAL '24 hours') AS sync_operations_24h
            FROM institutions i WHERE i.id=$1 LIMIT 1
        `, [institutionId]),
        db.queryWithTenantContext(institutionId, `
          SELECT st.id, st.emp_id, st.name, st.role, st.designation, st.department,
                 st.phone, st.email, st.status, u.id AS account_id, u.username,
                 u.full_name, u.email AS account_email, u.role AS account_role,
                 u.status AS account_status, u.is_active AS account_is_active,
                 u.last_login_at,
                 (SELECT MAX(sol.processed_at) FROM sync_operations_log sol
                   WHERE sol.institution_id=st.institution_id AND sol.actor_id=u.id) AS last_activity_at,
                 (SELECT COUNT(*)::int FROM user_sessions us WHERE us.institution_id=st.institution_id
                   AND us.user_id=u.id AND COALESCE(us.is_revoked,FALSE)=FALSE AND us.expires_at>CURRENT_TIMESTAMP) AS active_sessions
            FROM staff st
            LEFT JOIN users u ON u.institution_id=st.institution_id AND u.linked_entity_id=st.id
           WHERE st.institution_id=$1 ORDER BY st.name LIMIT 5000
        `, [institutionId]),
        db.queryWithTenantContext(institutionId, `
          SELECT u.id, u.username, u.full_name, u.email, u.phone, u.role, u.designation,
                 u.status, u.is_active, u.last_login_at, u.created_at,
                 (SELECT MAX(sol.processed_at) FROM sync_operations_log sol
                   WHERE sol.institution_id=u.institution_id AND sol.actor_id=u.id) AS last_activity_at,
                 (SELECT COUNT(*)::int FROM user_sessions us WHERE us.institution_id=u.institution_id
                   AND us.user_id=u.id AND COALESCE(us.is_revoked,FALSE)=FALSE AND us.expires_at>CURRENT_TIMESTAMP) AS active_sessions
            FROM users u WHERE u.institution_id=$1
           ORDER BY u.role,u.full_name LIMIT 10000
        `, [institutionId]),
        db.queryWithTenantContext(institutionId, `
          SELECT id,user_id,actor_name,actor_role,event_type,details,timestamp
            FROM user_audit_events WHERE institution_id=$1
           ORDER BY timestamp DESC LIMIT 100
        `, [institutionId]),
        db.queryWithTenantContext(institutionId, `
          SELECT operation_id,entity_type,record_id,action,actor_id,processed_at,
                 client_version,server_version,status
            FROM sync_operations_log WHERE institution_id=$1
           ORDER BY processed_at DESC NULLS LAST LIMIT 100
        `, [institutionId])
      ]);
      if (!clientRows.length) {
        res.status(404).json({ success:false, error:'Client institution not found.', code:'CLIENT_NOT_FOUND' });
        return;
      }
      const now = Date.now();
      const isRecentlyActive = (value: unknown) => {
        const timestamp = value ? new Date(String(value)).getTime() : 0;
        return timestamp > 0 && now - timestamp >= 0 && now - timestamp <= 5 * 60 * 1000;
      };
      const staff = staffRows.map((member: any) => ({
        ...member,
        presence_status: isRecentlyActive(member.last_activity_at) ? 'ONLINE'
          : (member.account_id && member.account_is_active && String(member.account_status || '').toLowerCase() === 'active' ? 'ACCOUNT_ACTIVE' : 'OFFLINE')
      }));
      const accounts = accountRows.map((account: any) => ({
        ...account,
        presence_status: isRecentlyActive(account.last_activity_at) ? 'ONLINE'
          : (account.is_active && String(account.status || '').toLowerCase() === 'active' ? 'ACCOUNT_ACTIVE' : 'OFFLINE')
      }));
      const client = clientRows[0];
      client.connectivity_status = isRecentlyActive(client.last_sync_at)
        ? 'ONLINE' : (client.last_sync_at ? 'OFFLINE' : 'NEVER_SYNCED');
      const summary = {
        totalStaff: staff.length,
        onlineStaff: staff.filter((item: any) => item.presence_status === 'ONLINE').length,
        activeStaffAccounts: staff.filter((item: any) => item.presence_status === 'ACCOUNT_ACTIVE').length,
        offlineStaff: staff.filter((item: any) => item.presence_status === 'OFFLINE').length,
        totalAccounts: accounts.length,
        onlineAccounts: accounts.filter((item: any) => item.presence_status === 'ONLINE').length,
        activeSessions: Number(client.active_sessions || 0),
        syncOperations24h: Number(client.sync_operations_24h || 0)
      };
      await audit(req.user!.id, 'DEVELOPER_CLIENT_MONITORING_VIEWED', 'institution', institutionId, { staffCount:staff.length, activityCount:activityRows.length });
      res.json({
        success:true, generatedAt:new Date().toISOString(), client, summary,
        staff, accounts, activity:activityRows, syncOperations:syncRows,
        definitions:{
          online:'A successful sync operation by this account was processed within the last five minutes.',
          accountActive:'The account is enabled, but no successful sync was recorded in the last five minutes. This does not prove the person is online.',
          offline:'The account is inactive or has no recent successful sync.',
          clientOnline:'At least one successful sync operation was processed for this institution within the last five minutes.',
          activeSessions:'Non-revoked sessions that have not expired. A session count is not a live-presence signal.'
        }
      });
    } catch (error:any) {
      console.error('[Developer Client Monitoring]', error?.message || error);
      res.status(503).json({ success:false, error:'Client monitoring data is temporarily unavailable.', code:'CLIENT_MONITORING_UNAVAILABLE' });
    }
  }, 'app.health.view');
});

/**
 * Consolidated health snapshot for one selected client. Tenant data stays
 * scoped to the institution and no credentials, payloads or personal records
 * are returned. Host-level control-panel logs are deliberately not fabricated.
 */
router.get('/me/clients/:institutionId/platform-health', requireRole('Developer'), async (req: AuthenticatedRequest, res: Response) => {
  const institutionId=String(req.params.institutionId||'').trim();
  await requireClientGrant(req,res,async()=>{
    const checks:any={};
    const safeQuery=async(key:string,work:()=>Promise<any>)=>{try{checks[key]={status:'healthy',data:await work()};}catch(error:any){checks[key]={status:'unavailable',error:String(error?.message||'Diagnostic query unavailable').slice(0,240)};}};
    await Promise.all([
      safeQuery('applicationErrors',async()=>{const rows=await db.queryWithTenantContext(institutionId,
        `SELECT COUNT(*)::int AS total,
          COUNT(*) FILTER(WHERE resolved_at IS NULL)::int AS unresolved,
          COUNT(*) FILTER(WHERE created_at>=CURRENT_TIMESTAMP-INTERVAL '24 hours')::int AS last24h,
          COUNT(*) FILTER(WHERE severity IN ('fatal','error') AND resolved_at IS NULL)::int AS openErrors
         FROM developer_application_errors WHERE institution_id=$1`,[institutionId]);return rows[0]||{total:0,unresolved:0,last24h:0,openErrors:0};}),
      safeQuery('sync',async()=>{const rows=await db.queryWithTenantContext(institutionId,
        `SELECT COUNT(*) FILTER(WHERE processed_at>=CURRENT_TIMESTAMP-INTERVAL '24 hours')::int AS operations24h,
          COUNT(*) FILTER(WHERE processed_at>=CURRENT_TIMESTAMP-INTERVAL '24 hours' AND LOWER(COALESCE(status,'')) IN ('failed','error','rejected','dead_letter'))::int AS failures24h,
          MAX(processed_at) AS lastOperationAt
         FROM sync_operations_log WHERE institution_id=$1`,[institutionId]);return rows[0]||{};}),
      safeQuery('database',async()=>{const rows=await db.query(
        `SELECT current_database() AS database_name,pg_size_pretty(pg_database_size(current_database())) AS database_size,
          (SELECT COUNT(*)::int FROM pg_stat_activity WHERE datname=current_database() AND state='active') AS active_queries,
          (SELECT setting::int FROM pg_settings WHERE name='max_connections') AS max_connections`);return rows[0]||{};})
    ]);
    const mem=process.memoryUsage();
    const runtime={status:'healthy',nodeVersion:process.version,uptimeSeconds:Math.floor(process.uptime()),
      memory:{rssBytes:mem.rss,heapUsedBytes:mem.heapUsed,heapTotalBytes:mem.heapTotal},
      environment:String(process.env.NODE_ENV||'unknown')};
    const result={success:true,generatedAt:new Date().toISOString(),institutionId,
      services:{api:{status:'healthy',runtime},database:checks.database?.status==='healthy'?{status:'healthy',...checks.database.data}:{status:'degraded',error:checks.database?.error||'Database metrics unavailable'},
        applicationErrors:checks.applicationErrors,sync:checks.sync,
        hosting:{status:'runtime_visible',provider:'Hostinger application runtime',controlPanelLogs:'not_connected',note:'Application process metrics are available. Hostinger deployment/build and raw server logs require a separately configured Hostinger API connection.'}},
      checks};
    await audit(req.user!.id,'DEVELOPER_PLATFORM_HEALTH_VIEWED','institution',institutionId,{databaseStatus:result.services.database.status});
    res.json(result);
  },'app.logs.view');
});

router.get('/me/clients/:institutionId/logs', requireRole('Developer'), async (req: AuthenticatedRequest, res: Response) => {
  await requireClientGrant(req, res, async () => {
    const institutionId = String(req.params.institutionId);
    const limit = Math.min(100, Math.max(1, Number.parseInt(String(req.query.limit || '50'), 10) || 50));
    try {
      const rows = await db.query(
        `SELECT operation_id, entity_type, record_id, action, actor_id,
                processed_at, client_version, server_version, status
           FROM sync_operations_log WHERE institution_id=$1
          ORDER BY processed_at DESC NULLS LAST LIMIT $2`,
        [institutionId, limit]
      );
      await audit(req.user!.id, 'DEVELOPER_CLIENT_LOGS_VIEWED', 'institution', institutionId, { count:rows.length });
      res.json({ success:true, logs:rows, pagination:{ limit, returned:rows.length } });
    } catch (error:any) {
      console.error('[Developer Client Logs]', error?.message || error);
      res.status(503).json({ success:false, error:'Client application logs are temporarily unavailable.', code:'CLIENT_LOGS_UNAVAILABLE' });
    }
  }, 'app.logs.view');
});



/**
 * Developer diagnostics and client reports. The endpoint deliberately returns
 * operational metadata only: no sync payloads, student details, or report body text.
 */
router.get('/me/clients/:institutionId/diagnostics', requireRole('Developer'), async (req: AuthenticatedRequest, res: Response) => {
  const institutionId = String(req.params.institutionId || '').trim();
  if (!institutionId) {
    res.status(400).json({ success:false, error:'A client institution ID is required.', code:'CLIENT_ID_REQUIRED' });
    return;
  }
  const fromRaw = String(req.query.from || '').trim();
  const toRaw = String(req.query.to || '').trim();
  const fromDate = fromRaw ? new Date(fromRaw) : new Date(Date.now() - 24 * 60 * 60 * 1000);
  const toDate = toRaw ? new Date(toRaw) : new Date();
  if (!Number.isFinite(fromDate.getTime()) || !Number.isFinite(toDate.getTime()) ||
      fromDate >= toDate || toDate.getTime() - fromDate.getTime() > 90 * 24 * 60 * 60 * 1000) {
    res.status(400).json({ success:false, error:'Choose a valid date range of no more than 90 days.', code:'INVALID_DIAGNOSTICS_DATE_RANGE' });
    return;
  }
  await requireClientGrant(req, res, async () => {
    try {
      const rangeStart = fromDate.toISOString();
      const rangeEnd = toDate.toISOString();
      const [summaryRows, trendRows, failures, conflicts, conflictSummaryRows, reports] = await Promise.all([
        db.queryWithTenantContext(institutionId, `
          SELECT
            COUNT(*) FILTER (WHERE processed_at >= $2::timestamptz AND processed_at < $3::timestamptz)::int AS operations_in_range,
            COUNT(*) FILTER (WHERE processed_at >= $2::timestamptz AND processed_at < $3::timestamptz
              AND LOWER(COALESCE(status,'')) IN ('failed','error','rejected','dead_letter'))::int AS failures_in_range,
            COUNT(*) FILTER (WHERE processed_at >= $2::timestamptz AND processed_at < $3::timestamptz
              AND LOWER(COALESCE(status,'')) IN ('success','succeeded','completed','processed','synced','done'))::int AS successes_in_range,
            COUNT(*) FILTER (WHERE processed_at >= CURRENT_TIMESTAMP-INTERVAL '24 hours')::int AS operations_24h,
            COUNT(*) FILTER (WHERE processed_at >= CURRENT_TIMESTAMP-INTERVAL '24 hours'
              AND LOWER(COALESCE(status,'')) IN ('failed','error','rejected','dead_letter'))::int AS failures_24h,
            COUNT(*) FILTER (WHERE processed_at >= CURRENT_TIMESTAMP-INTERVAL '7 days'
              AND LOWER(COALESCE(status,'')) IN ('failed','error','rejected','dead_letter'))::int AS failures_7d,
            MAX(processed_at) AS last_operation_at
          FROM sync_operations_log WHERE institution_id=$1
        `, [institutionId, rangeStart, rangeEnd]),
        db.queryWithTenantContext(institutionId, `
          SELECT COALESCE(s.bucket,c.bucket) AS bucket,
                 COALESCE(s.operations,0)::int AS operations,
                 COALESCE(s.successes,0)::int AS successes,
                 COALESCE(s.failures,0)::int AS failures,
                 COALESCE(c.conflicts,0)::int AS conflicts
            FROM (
              SELECT date_trunc('hour', processed_at) AS bucket,
                     COUNT(*)::int AS operations,
                     COUNT(*) FILTER (WHERE LOWER(COALESCE(status,'')) IN ('success','succeeded','completed','processed','synced','done'))::int AS successes,
                     COUNT(*) FILTER (WHERE LOWER(COALESCE(status,'')) IN ('failed','error','rejected','dead_letter'))::int AS failures
                FROM sync_operations_log
               WHERE institution_id=$1 AND processed_at >= $2::timestamptz AND processed_at < $3::timestamptz
               GROUP BY date_trunc('hour', processed_at)
            ) s
            FULL OUTER JOIN (
              SELECT date_trunc('hour', created_at) AS bucket, COUNT(*)::int AS conflicts
                FROM sync_conflicts
               WHERE institution_id=$1 AND created_at >= $2::timestamptz AND created_at < $3::timestamptz
               GROUP BY date_trunc('hour', created_at)
            ) c ON c.bucket=s.bucket
           ORDER BY bucket ASC
        `, [institutionId, rangeStart, rangeEnd]),
        db.queryWithTenantContext(institutionId, `
          SELECT operation_id, entity_type, record_id, action, actor_id, processed_at,
                 client_version, server_version, status
            FROM sync_operations_log
           WHERE institution_id=$1
             AND processed_at >= $2::timestamptz AND processed_at < $3::timestamptz
             AND LOWER(COALESCE(status,'')) IN ('failed','error','rejected','dead_letter')
           ORDER BY processed_at DESC NULLS LAST LIMIT 50
        `, [institutionId, rangeStart, rangeEnd]),
        db.queryWithTenantContext(institutionId, `
          SELECT id, operation_id, entity_type, record_id, conflict_reason,
                 resolution_status, created_at, resolved_at
            FROM sync_conflicts WHERE institution_id=$1
              AND created_at >= $2::timestamptz AND created_at < $3::timestamptz
           ORDER BY created_at DESC NULLS LAST LIMIT 50
        `, [institutionId, rangeStart, rangeEnd]),
        db.queryWithTenantContext(institutionId, `
          SELECT COUNT(*)::int AS total_conflicts,
                 COUNT(*) FILTER (WHERE UPPER(COALESCE(resolution_status,'PENDING'))='PENDING')::int AS pending_conflicts
            FROM sync_conflicts WHERE institution_id=$1 AND created_at >= $2::timestamptz AND created_at < $3::timestamptz
        `, [institutionId, rangeStart, rangeEnd]),
        db.queryWithTenantContext(institutionId, `
          SELECT id, request_no, requester_name, requester_role, type, category,
                 subject, priority, status, assigned_to_name, created_at, updated_at
            FROM service_requests WHERE institution_id=$1
           ORDER BY updated_at DESC NULLS LAST LIMIT 50
        `, [institutionId])
      ]);
      const summary = summaryRows[0] || {};
      summary.pending_conflicts = Number(conflictSummaryRows[0]?.pending_conflicts || 0);
      summary.total_conflicts = Number(conflictSummaryRows[0]?.total_conflicts || 0);
      summary.open_client_reports = reports.filter((item:any) =>
        !['resolved','closed','rejected'].includes(String(item.status || '').toLowerCase())
      ).length;
      await audit(req.user!.id, 'DEVELOPER_CLIENT_DIAGNOSTICS_VIEWED', 'institution', institutionId, {
        failureCount: failures.length, conflictCount: conflicts.length, reportCount: reports.length
      });
      res.json({
        success:true, generatedAt:new Date().toISOString(), institutionId, dateRange:{ from:rangeStart, to:rangeEnd }, summary,
        hourlyTrend:trendRows, failures, conflicts, reports,
        definitions:{
          failures:'Sync operations whose recorded status is failed, error, rejected, or dead_letter.',
          reports:'School service requests and complaints; report descriptions and attachments are intentionally excluded.',
          trend:'Hourly sync operation totals, explicitly recognized successful statuses, recorded failures, and sync conflicts for the selected date range. Unknown statuses are not counted as success or failure.'
        }
      });
    } catch (error:any) {
      console.error('[Developer Client Diagnostics]', error?.message || error);
      res.status(503).json({ success:false, error:'Client diagnostics are temporarily unavailable.', code:'CLIENT_DIAGNOSTICS_UNAVAILABLE' });
    }
  }, 'app.logs.view');
});

// Authenticated clients can report sanitized frontend/API failures. Tenant identity
// is always taken from the verified session, never from a request-supplied institution ID.
router.post('/telemetry/errors', authenticateToken, async (req: AuthenticatedRequest, res: Response) => {
  const institutionId = String(req.user?.institutionId || '').trim();
  const message = String(req.body?.message || '').trim().slice(0, 1200);
  const source = ['frontend','api','unhandled_rejection','window_error','error_boundary'].includes(String(req.body?.source))
    ? String(req.body.source) : 'frontend';
  const severity = ['error','warning','fatal'].includes(String(req.body?.severity))
    ? String(req.body.severity) : 'error';
  if (!institutionId || !message) {
    res.status(400).json({ success:false, error:'An authenticated institution and error message are required.', code:'INVALID_ERROR_TELEMETRY' });
    return;
  }
  try {
    const recent = await db.query(
      `SELECT COUNT(*)::int AS count FROM developer_application_errors
        WHERE actor_user_id=$1 AND created_at >= CURRENT_TIMESTAMP-INTERVAL '1 minute'`,
      [req.user!.id]
    );
    if (Number(recent[0]?.count || 0) >= 30) {
      res.status(429).json({ success:false, error:'Error reporting rate limit reached.', code:'ERROR_TELEMETRY_RATE_LIMIT' });
      return;
    }
    const cleanRoute = String(req.body?.route || '').split('?')[0].slice(0, 512);
    const redactSecrets = (value: unknown, limit: number) => String(value || '')
      .replace(/(Bearer\s+)[^\s]+/gi, '$1[REDACTED]')
      .replace(/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '[REDACTED_TOKEN]')
      .slice(0, limit);
    const safeMessage = redactSecrets(message, 1200);
    const stack = redactSecrets(req.body?.stack, 6000);
    const rows = await db.query(
      `INSERT INTO developer_application_errors
        (id,institution_id,actor_user_id,source,severity,error_code,message,stack,route,method,status_code,app_version,user_agent)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
       RETURNING id,created_at`,
      [crypto.randomUUID(), institutionId, req.user!.id, source, severity,
       String(req.body?.errorCode || '').slice(0,128) || null, safeMessage, stack || null,
       cleanRoute || null, String(req.body?.method || '').toUpperCase().slice(0,12) || null,
       Number.isInteger(req.body?.statusCode) ? req.body.statusCode : null,
       String(req.body?.appVersion || '').slice(0,64) || null,
       String(req.headers['user-agent'] || '').slice(0,512) || null]
    );
    res.status(202).json({ success:true, errorId:rows[0].id, recordedAt:rows[0].created_at });
  } catch (error:any) {
    console.error('[Application Error Telemetry]', error?.message || error);
    res.status(503).json({ success:false, error:'Application error could not be recorded.', code:'ERROR_TELEMETRY_UNAVAILABLE' });
  }
});

// Developer error history is always scoped to the selected client and a live grant.
router.get('/me/clients/:institutionId/application-errors', requireRole('Developer'), async (req: AuthenticatedRequest, res: Response) => {
  const institutionId = String(req.params.institutionId || '').trim();
  const limit = Math.min(100, Math.max(1, Number.parseInt(String(req.query.limit || '25'), 10) || 25));
  const page = Math.max(1, Number.parseInt(String(req.query.page || '1'), 10) || 1);
  const offset = (page - 1) * limit;
  const source = String(req.query.source || 'ALL').slice(0, 32);
  const severity = String(req.query.severity || 'ALL').toUpperCase();
  const search = String(req.query.search || '').trim().slice(0, 160);
  const from = String(req.query.from || '').trim();
  const to = String(req.query.to || '').trim();
  const validDate = (value:string) => !value || (Number.isFinite(Date.parse(value)) && value.length <= 40);
  if (!validDate(from) || !validDate(to) || !['ALL','OPEN','FATAL'].includes(severity)) {
    res.status(400).json({success:false,error:'Invalid application log filters.',code:'INVALID_LOG_FILTERS'}); return;
  }
  await requireClientGrant(req, res, async () => {
    try {
      const filterSql = ` AND ($2::timestamptz IS NULL OR created_at >= $2::timestamptz)
        AND ($3::timestamptz IS NULL OR created_at <= $3::timestamptz)
        AND ($4='ALL' OR source=$4)
        AND ($5='ALL' OR ($5='OPEN' AND resolved_at IS NULL) OR ($5='FATAL' AND LOWER(severity) IN ('fatal','error')))
        AND ($6='' OR CONCAT_WS(' ',message,route,error_code,source,method,status_code::text) ILIKE '%'||$6||'%')`;
      const filterValues = [institutionId, from || null, to || null, source, severity, search];
      const [rows, countRows, summary] = await Promise.all([
        db.queryWithTenantContext(institutionId,
          `SELECT id,source,severity,error_code,message,stack,route,method,status_code,app_version,created_at,resolved_at,resolution_note
             FROM developer_application_errors WHERE institution_id=$1 ${filterSql}
            ORDER BY created_at DESC LIMIT $7 OFFSET $8`, [...filterValues, limit, offset]),
        db.queryWithTenantContext(institutionId,
          `SELECT COUNT(*)::int AS total FROM developer_application_errors WHERE institution_id=$1 ${filterSql}`, filterValues),
        db.queryWithTenantContext(institutionId,
          `SELECT COUNT(*)::int AS total,
                  COUNT(*) FILTER (WHERE resolved_at IS NULL)::int AS unresolved,
                  COUNT(*) FILTER (WHERE created_at >= CURRENT_TIMESTAMP-INTERVAL '24 hours')::int AS last_24h
             FROM developer_application_errors WHERE institution_id=$1`, [institutionId])
      ]);
      const total = Number(countRows[0]?.total || 0);
      await audit(req.user!.id,'DEVELOPER_APPLICATION_ERRORS_VIEWED','institution',institutionId,{page,limit,total,source,severity,hasSearch:!!search});
      res.json({success:true,errors:rows,summary:summary[0]||{total:0,unresolved:0,last_24h:0},pagination:{page,limit,total,pages:Math.ceil(total/limit)},generatedAt:new Date().toISOString()});
    } catch (error:any) {
      console.error('[Developer Application Errors]',error?.message||error);
      res.status(503).json({success:false,error:'Application error history is temporarily unavailable.',code:'APPLICATION_ERRORS_UNAVAILABLE'});
    }
  }, 'app.logs.view');
});

router.patch('/me/clients/:institutionId/application-errors/:errorId/resolve', requireRole('Developer'), async (req: AuthenticatedRequest, res: Response) => {
  const institutionId = String(req.params.institutionId || '').trim();
  const errorId = String(req.params.errorId || '').trim();
  const note = String(req.body?.resolutionNote || '').trim().slice(0, 1000);
  if (!institutionId || !errorId || note.length < 5) {
    res.status(400).json({ success: false, error: 'A resolution note of at least 5 characters is required.', code: 'INVALID_ERROR_RESOLUTION' });
    return;
  }
  await requireClientGrant(req, res, async () => {
    try {
      const updated = await db.queryWithTenantContext(institutionId,
        `UPDATE developer_application_errors
            SET resolved_at = CURRENT_TIMESTAMP, resolved_by = $1, resolution_note = $2
          WHERE id = $3 AND institution_id = $4 AND resolved_at IS NULL
          RETURNING id, resolved_at, resolved_by, resolution_note`,
        [req.user!.id, note, errorId, institutionId]);
      if (!updated.length) {
        const existing = await db.queryWithTenantContext(institutionId,
          'SELECT id, resolved_at FROM developer_application_errors WHERE id=$1 AND institution_id=$2 LIMIT 1',
          [errorId, institutionId]);
        if (!existing.length) {
          res.status(404).json({ success: false, error: 'Application error was not found for this client.', code: 'APPLICATION_ERROR_NOT_FOUND' });
          return;
        }
        res.status(409).json({ success: false, error: 'This application error has already been resolved.', code: 'APPLICATION_ERROR_ALREADY_RESOLVED' });
        return;
      }
      await audit(req.user!.id, 'DEVELOPER_APPLICATION_ERROR_RESOLVED', 'application_error', errorId, { institutionId, resolutionNote: note });
      res.json({ success: true, error: updated[0] });
    } catch (error: any) {
      console.error('[Developer Application Error Resolution]', error?.message || error);
      res.status(503).json({ success: false, error: 'Application error resolution could not be saved.', code: 'APPLICATION_ERROR_RESOLUTION_FAILED' });
    }
  }, 'app.logs.view');
});

/**
 * Developer data console: institution-scoped aggregate counts, exports and
 * controlled student/staff imports. All requests revalidate a per-client grant.
 */
router.get('/me/clients/:institutionId/data-summary', requireRole('Developer'), async (req: AuthenticatedRequest, res: Response) => {
  await requireClientGrant(req, res, async () => {
    const institutionId = String(req.params.institutionId);
    try {
      const rows = await db.query(`
        SELECT
          (SELECT COUNT(*)::int FROM students WHERE institution_id=$1 AND COALESCE(is_deleted,FALSE)=FALSE) AS students,
          (SELECT COUNT(*)::int FROM students WHERE institution_id=$1 AND COALESCE(is_deleted,FALSE)=FALSE AND LOWER(COALESCE(status,'active'))='active') AS active_students,
          (SELECT COUNT(*)::int FROM staff WHERE institution_id=$1) AS staff,
          (SELECT COUNT(*)::int FROM staff WHERE institution_id=$1 AND LOWER(COALESCE(status,'active'))='active') AS active_staff,
          (SELECT COUNT(*)::int FROM classes WHERE institution_id=$1) AS classes,
          (SELECT COUNT(*)::int FROM users WHERE institution_id=$1) AS accounts
      `, [institutionId]);
      await audit(req.user!.id, 'DEVELOPER_CLIENT_DATA_SUMMARY_VIEWED', 'institution', institutionId);
      const granted = (req as any).developerClientGrant?.permissions;
      const permissions = Array.isArray(granted) ? granted : (typeof granted === 'string' ? JSON.parse(granted) : []);
      const counts = rows[0] || {};
      const inventoryTables = await db.query(`SELECT table_name FROM information_schema.columns
        WHERE table_schema='public' AND column_name='institution_id' GROUP BY table_name ORDER BY table_name`);
      const tableCounts: Array<{ table: string; count: number }> = [];
      for (const entry of inventoryTables) {
        const tableName = String(entry.table_name || '');
        if (!/^[a-zA-Z0-9_]+$/.test(tableName) || tableName.startsWith('developer_backup_')) continue;
        const countRows = await db.query(`SELECT COUNT(*)::int AS count FROM "${tableName}" WHERE institution_id=$1`, [institutionId]);
        tableCounts.push({ table: tableName, count: Number(countRows[0]?.count || 0) });
      }
      await audit(req.user!.id, 'DEVELOPER_CLIENT_DATA_INVENTORY_VIEWED', 'institution', institutionId, { tables: tableCounts.length });
      res.json({ success:true, summary:{
        students:permissions.includes('client.students.view') ? counts.students : null,
        active_students:permissions.includes('client.students.view') ? counts.active_students : null,
        staff:permissions.includes('client.staff.view') ? counts.staff : null,
        active_staff:permissions.includes('client.staff.view') ? counts.active_staff : null,
        classes:counts.classes, accounts:counts.accounts, tableCounts
      }, generatedAt:new Date().toISOString() });
    } catch (error:any) {
      console.error('[Developer Data Summary]', error?.message || error);
      res.status(503).json({ success:false, error:'Client data summary is unavailable.', code:'CLIENT_DATA_SUMMARY_UNAVAILABLE' });
    }
  }, 'client.view');
});

router.get('/me/clients/:institutionId/data-export/:dataset', requireRole('Developer'), async (req: AuthenticatedRequest, res: Response) => {
  await requireClientGrant(req, res, async () => {
    const institutionId = String(req.params.institutionId);
    const dataset = String(req.params.dataset || '').toLowerCase();
    const spec = CLIENT_EXPORTS[dataset];
    if (!spec || !['students','staff'].includes(dataset)) {
      res.status(400).json({ success:false, error:'Unsupported export dataset.', code:'INVALID_EXPORT_DATASET' });
      return;
    }
    try {
      const grantPermissions = (req as any).developerClientGrant?.permissions;
      const granted = Array.isArray(grantPermissions) ? grantPermissions : (typeof grantPermissions === 'string' ? JSON.parse(grantPermissions) : []);
      const requiredView = dataset === 'students' ? 'client.students.view' : 'client.staff.view';
      if (!granted.includes(requiredView)) { res.status(403).json({ success:false, error:'Dataset view permission is required in addition to export permission.', code:'CLIENT_PERMISSION_DENIED' }); return; }
      const client = await db.query('SELECT code FROM institutions WHERE id=$1 LIMIT 1', [institutionId]);
      if (!client.length) { res.status(404).json({ success:false, error:'Client institution not found.', code:'CLIENT_NOT_FOUND' }); return; }
      const rows = await db.query(spec.sql, [institutionId]);
      const csv = [spec.columns.map(csvCell).join(','), ...rows.map((row:any)=>spec.columns.map(column=>csvCell(row[column])).join(','))].join('\\r\\n');
      await audit(req.user!.id, 'DEVELOPER_CLIENT_DATA_EXPORTED', 'institution', institutionId, { dataset, rowCount:rows.length });
      res.json({ success:true, filename:`TEQVERSE_${String(client[0].code || institutionId).replace(/[^a-zA-Z0-9_-]/g,'_')}_${spec.filename}.csv`, rowCount:rows.length, csv });
    } catch (error:any) {
      console.error('[Developer Data Export]', error?.message || error);
      res.status(503).json({ success:false, error:'Client data export failed.', code:'CLIENT_DATA_EXPORT_FAILED' });
    }
  }, 'client.data.export');
});

router.post('/me/clients/:institutionId/data-import/:dataset', requireRole('Developer'), async (req: AuthenticatedRequest, res: Response) => {
  await requireClientGrant(req, res, async () => {
    const institutionId = String(req.params.institutionId);
    const dataset = String(req.params.dataset || '').toLowerCase();
    const records = req.body?.records;
    if (!['students','staff'].includes(dataset) || !Array.isArray(records) || records.length < 1 || records.length > 500) {
      res.status(400).json({ success:false, error:'Import 1–500 student or staff rows per batch.', code:'INVALID_IMPORT_BATCH' });
      return;
    }
    const clean = (value: unknown, max=256) => String(value ?? '').trim().slice(0,max);
    const required = dataset === 'students'
      ? ['admission_no','first_name','last_name','class_grade','gender']
      : ['emp_id','name','role','designation','department','phone','email','joining_date'];
    const invalid = records.findIndex((row:any) => !row || typeof row !== 'object' || required.some(key => !clean(row[key])));
    if (invalid >= 0) {
      res.status(400).json({ success:false, error:`Row ${invalid+1} is missing required fields: ${required.join(', ')}.`, code:'IMPORT_VALIDATION_FAILED', row:invalid+1 });
      return;
    }
    try {
      let imported = 0;
      let skipped = 0;
      await db.withTransaction(async (client:any) => {
        for (const row of records as Record<string,unknown>[]) {
          if (dataset === 'students') {
            const result = await client.query(`
              INSERT INTO students
                (id,institution_id,admission_no,roll_no,first_name,last_name,class_grade,section,gender,dob,blood_group,parent_name,parent_phone,parent_email,father_name,father_phone,mother_name,mother_phone,emergency_contact,address,commute_type,status,created_at,updated_at)
              VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)
              ON CONFLICT (institution_id,admission_no) DO NOTHING
            `, [crypto.randomUUID(),institutionId,clean(row.admission_no,128),clean(row.roll_no,64)||null,clean(row.first_name,128),clean(row.last_name,128),clean(row.class_grade,64),clean(row.section,32)||'A',clean(row.gender,32),clean(row.dob,32)||null,clean(row.blood_group,16)||null,clean(row.parent_name)||null,clean(row.parent_phone,64)||null,clean(row.parent_email)||null,clean(row.father_name)||null,clean(row.father_phone,64)||null,clean(row.mother_name)||null,clean(row.mother_phone,64)||null,clean(row.emergency_contact,64)||null,clean(row.address,2000)||null,clean(row.commute_type,64)||'Day Scholar',clean(row.status,32)||'Active']);
            if (result.rowCount) imported += 1; else skipped += 1;
          } else {
            const result = await client.query(`
              INSERT INTO staff
                (id,institution_id,emp_id,name,role,designation,department,phone,email,qualification,joining_date,status,created_at,updated_at)
              VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)
              ON CONFLICT (institution_id,emp_id) DO NOTHING
            `, [crypto.randomUUID(),institutionId,clean(row.emp_id,128),clean(row.name),clean(row.role,64),clean(row.designation,128),clean(row.department,128),clean(row.phone,64),clean(row.email,256),clean(row.qualification)||null,clean(row.joining_date,32),clean(row.status,32)||'Active']);
            if (result.rowCount) imported += 1; else skipped += 1;
          }
        }
      });
      await audit(req.user!.id, 'DEVELOPER_CLIENT_DATA_IMPORTED', 'institution', institutionId, { dataset, imported, skipped });
      res.status(200).json({ success:true, imported, skipped, total:records.length, message:'Import completed. Duplicate admission/employee IDs were safely skipped.' });
    } catch (error:any) {
      console.error('[Developer Data Import]', error?.message || error);
      res.status(503).json({ success:false, error:'Import failed; the database transaction was rolled back.', code:'CLIENT_DATA_IMPORT_FAILED' });
    }
  }, 'client.data.import');
});


const ERP_PERMISSION_ACTIONS = ['view', 'create', 'edit', 'delete', 'approve', 'export', 'print'] as const;
const ERP_PERMISSION_MODULES = Array.from(new Set(
  Object.values(DEFAULT_ROLE_PERMISSIONS).flatMap(matrix => Object.keys(matrix).filter(key => key !== 'all'))
)).sort();

function normalizeErpRolePermissions(input: unknown[]): Array<{ module: string; [action: string]: boolean | string }> | null {
  const output: Array<{ module: string; [action: string]: boolean | string }> = [];
  const seen = new Set<string>();
  for (const raw of input) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const entry = raw as Record<string, unknown>;
    const module = String(entry.module || '').trim();
    if (!ERP_PERMISSION_MODULES.includes(module) || seen.has(module)) return null;
    seen.add(module);
    const normalized: { module: string; [action: string]: boolean | string } = { module };
    for (const action of ERP_PERMISSION_ACTIONS) {
      if (entry[action] !== undefined && typeof entry[action] !== 'boolean') return null;
      normalized[action] = entry[action] === true;
    }
    output.push(normalized);
  }
  return output;
}

router.get('/me/clients/:institutionId/roles', requireRole('Developer'), async (req: AuthenticatedRequest, res: Response) => {
  await requireClientGrant(req, res, async () => {
    const institutionId = String(req.params.institutionId);
    try {
      const rows = await db.query(
        'SELECT id, name, description, is_system, is_active, permissions, created_at, updated_at FROM roles WHERE institution_id = $1 ORDER BY is_system DESC, name ASC',
        [institutionId]
      );
      await audit(req.user!.id, 'DEVELOPER_CLIENT_ROLES_VIEWED', 'institution', institutionId, { roleCount: rows.length });
      res.json({ success: true, roles: rows, permissionCatalog: { modules: ERP_PERMISSION_MODULES, actions: ERP_PERMISSION_ACTIONS } });
    } catch (error: any) {
      console.error('[Developer Client Roles]', error?.message || error);
      res.status(503).json({ success: false, error: 'Institution roles are unavailable.', code: 'CLIENT_ROLES_UNAVAILABLE' });
    }
  }, 'client.roles.view');
});

router.post('/me/clients/:institutionId/roles', requireRole('Developer'), async (req: AuthenticatedRequest, res: Response) => {
  await requireClientGrant(req, res, async () => {
    const institutionId = String(req.params.institutionId);
    const name = String(req.body?.name || '').trim();
    const description = String(req.body?.description || '').trim().slice(0, 1000);
    const permissions = req.body?.permissions;
    if (!name || name.length > 128 || !Array.isArray(permissions)) {
      res.status(400).json({ success: false, error: 'Role name and permission list are required.', code: 'INVALID_ROLE_INPUT' });
      return;
    }
    const normalized = normalizeErpRolePermissions(permissions);
    if (!normalized) {
      res.status(400).json({ success: false, error: 'Permission matrix contains unsupported modules or actions.', code: 'INVALID_ROLE_PERMISSIONS' });
      return;
    }
    try {
      const rows = await db.query(
        'INSERT INTO roles (id, institution_id, name, description, is_system, is_active, permissions) VALUES ($1, $2, $3, $4, FALSE, TRUE, $5::jsonb) RETURNING id, name, description, is_system, is_active, permissions, created_at, updated_at',
        [crypto.randomUUID(), institutionId, name, description || null, JSON.stringify(normalized)]
      );
      await audit(req.user!.id, 'DEVELOPER_CLIENT_ROLE_CREATED', 'role', rows[0].id, { institutionId, name, permissionCount: normalized.length });
      res.status(201).json({ success: true, role: rows[0] });
    } catch (error: any) {
      if (error?.code === '23505') {
        res.status(409).json({ success: false, error: 'A role with this name already exists in this school.', code: 'ROLE_NAME_EXISTS' });
        return;
      }
      console.error('[Developer Create Client Role]', error?.message || error);
      res.status(503).json({ success: false, error: 'Role could not be created.', code: 'CLIENT_ROLE_CREATE_FAILED' });
    }
  }, 'client.roles.manage');
});

router.put('/me/clients/:institutionId/roles/:roleId', requireRole('Developer'), async (req: AuthenticatedRequest, res: Response) => {
  await requireClientGrant(req, res, async () => {
    const institutionId = String(req.params.institutionId);
    const roleId = String(req.params.roleId);
    if (!Array.isArray(req.body?.permissions)) {
      res.status(400).json({ success: false, error: 'A permission matrix is required.', code: 'INVALID_ROLE_PERMISSIONS' });
      return;
    }
    const normalized = normalizeErpRolePermissions(req.body.permissions);
    if (!normalized) {
      res.status(400).json({ success: false, error: 'Permission matrix contains unsupported modules or actions.', code: 'INVALID_ROLE_PERMISSIONS' });
      return;
    }
    try {
      const rows = await db.query(
        'UPDATE roles SET permissions = $1::jsonb, updated_at = CURRENT_TIMESTAMP WHERE id = $2 AND institution_id = $3 AND COALESCE(is_active, TRUE) = TRUE RETURNING id, name, description, is_system, is_active, permissions, created_at, updated_at',
        [JSON.stringify(normalized), roleId, institutionId]
      );
      if (!rows.length) {
        res.status(404).json({ success: false, error: 'Role not found in this institution.', code: 'CLIENT_ROLE_NOT_FOUND' });
        return;
      }
      await audit(req.user!.id, 'DEVELOPER_CLIENT_ROLE_PERMISSIONS_UPDATED', 'role', roleId, { institutionId, roleName: rows[0].name, isSystem: rows[0].is_system, permissionCount: normalized.length });
      res.json({ success: true, role: rows[0] });
    } catch (error: any) {
      console.error('[Developer Update Client Role]', error?.message || error);
      res.status(503).json({ success: false, error: 'Role permissions could not be updated.', code: 'CLIENT_ROLE_UPDATE_FAILED' });
    }
  }, 'client.roles.manage');
});


router.get('/me/clients/:institutionId/users', requireRole('Developer'), async (req: AuthenticatedRequest, res: Response) => {
  await requireClientGrant(req, res, async () => {
    const institutionId = String(req.params.institutionId);
    try {
      const rows = await db.query(
        `SELECT u.id, u.username, u.full_name, u.role, u.role_id, u.status, u.is_active,
                CASE WHEN jsonb_typeof(COALESCE(u.permissions, '[]'::jsonb)) = 'array'
                  THEN jsonb_array_length(COALESCE(u.permissions, '[]'::jsonb)) > 0 ELSE FALSE END AS has_direct_permission_overrides,
                r.name AS assigned_role_name
           FROM users u
           LEFT JOIN roles r ON r.id = u.role_id AND r.institution_id = u.institution_id
          WHERE u.institution_id = $1
          ORDER BY u.full_name ASC, u.username ASC
          LIMIT 1000`,
        [institutionId]
      );
      await audit(req.user!.id, 'DEVELOPER_CLIENT_USERS_VIEWED', 'institution', institutionId, { userCount: rows.length });
      res.json({ success: true, users: rows });
    } catch (error: any) {
      console.error('[Developer Client Users]', error?.message || error);
      res.status(503).json({ success: false, error: 'Institution user assignments are unavailable.', code: 'CLIENT_USERS_UNAVAILABLE' });
    }
  }, 'client.roles.view');
});

router.put('/me/clients/:institutionId/users/:userId/role', requireRole('Developer'), async (req: AuthenticatedRequest, res: Response) => {
  await requireClientGrant(req, res, async () => {
    const institutionId = String(req.params.institutionId);
    const userId = String(req.params.userId);
    const roleId = String(req.body?.roleId || '').trim();
    const inheritRolePermissions = req.body?.inheritRolePermissions === true;
    if (!roleId) {
      res.status(400).json({ success: false, error: 'Select a role before assigning it.', code: 'ROLE_ASSIGNMENT_REQUIRED' });
      return;
    }
    try {
      const roleRows = await db.query(
        'SELECT id, name FROM roles WHERE id = $1 AND institution_id = $2 AND COALESCE(is_active, TRUE) = TRUE LIMIT 1',
        [roleId, institutionId]
      );
      if (!roleRows.length) {
        res.status(404).json({ success: false, error: 'The selected role is not active in this institution.', code: 'CLIENT_ROLE_NOT_FOUND' });
        return;
      }
      const userRows = await db.query(
        `UPDATE users
            SET role_id = $1,
                role = $2,
                permissions = CASE WHEN $3 = TRUE THEN '[]'::jsonb ELSE COALESCE(permissions, '[]'::jsonb) END,
                updated_at = CURRENT_TIMESTAMP
          WHERE id = $4 AND institution_id = $5
          RETURNING id, username, full_name, role, role_id, status, is_active,
                    CASE WHEN jsonb_typeof(COALESCE(permissions, '[]'::jsonb)) = 'array'
                      THEN jsonb_array_length(COALESCE(permissions, '[]'::jsonb)) > 0 ELSE FALSE END AS has_direct_permission_overrides`,
        [roleId, roleRows[0].name, inheritRolePermissions, userId, institutionId]
      );
      if (!userRows.length) {
        res.status(404).json({ success: false, error: 'User not found in this institution.', code: 'CLIENT_USER_NOT_FOUND' });
        return;
      }
      await audit(req.user!.id, 'DEVELOPER_CLIENT_USER_ROLE_ASSIGNED', 'user', userId, {
        institutionId, roleId, roleName: roleRows[0].name, inheritedRolePermissions: inheritRolePermissions
      });
      res.json({ success: true, user: userRows[0] });
    } catch (error: any) {
      console.error('[Developer Assign Client User Role]', error?.message || error);
      res.status(503).json({ success: false, error: 'User role assignment could not be saved.', code: 'CLIENT_USER_ROLE_ASSIGNMENT_FAILED' });
    }
  }, 'client.roles.manage');
});


/* -------------------------------------------------------------------------- */
/* Developer Control Centre: client finance, quotations, payments and backups */
/* -------------------------------------------------------------------------- */

router.get('/me/clients/:institutionId/finance', requireRole('Developer'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const institutionId = String(req.params.institutionId || '');
    if (!(await requireActiveDeveloper(req.user!.id))) { res.status(403).json({ success: false, code: 'DEVELOPER_ACCESS_DENIED' }); return; }
    const [quotations, payments] = await Promise.all([
      db.queryWithTenantContext(institutionId,'SELECT * FROM developer_client_quotations WHERE institution_id=$1 ORDER BY created_at DESC LIMIT 200', [institutionId]),
      db.queryWithTenantContext(institutionId,'SELECT * FROM developer_client_payments WHERE institution_id=$1 ORDER BY created_at DESC LIMIT 200', [institutionId])
    ]);
    await audit(req.user!.id, 'CLIENT_FINANCE_VIEWED', 'institution', institutionId);
    res.json({ success: true, quotations, payments });
  } catch (error: any) { res.status(503).json({ success: false, error: 'Client finance data unavailable', code: 'CLIENT_FINANCE_UNAVAILABLE' }); }
});

router.post('/me/clients/:institutionId/quotations', requireRole('Developer'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const institutionId = String(req.params.institutionId || '');
    if (!(await requireActiveDeveloper(req.user!.id))) { res.status(403).json({ success: false, code: 'DEVELOPER_ACCESS_DENIED' }); return; }
    await createInstitutionBackup(institutionId, req.user!.id, 'PRE_CHANGE');
    const title = String(req.body?.title || '').trim();
    const items = Array.isArray(req.body?.items) ? req.body.items.slice(0, 100) : [];
    const subtotal = Number(req.body?.subtotal);
    const taxAmount = Number(req.body?.taxAmount || 0);
    const discountAmount = Number(req.body?.discountAmount || 0);
    const totalAmount = Number(req.body?.totalAmount);
    if (!title || title.length > 256 || !items.length || ![subtotal,taxAmount,discountAmount,totalAmount].every(Number.isFinite) ||
        subtotal < 0 || taxAmount < 0 || discountAmount < 0 || totalAmount < 0 ||
        Math.abs(totalAmount - (subtotal + taxAmount - discountAmount)) > 0.02) {
      res.status(400).json({ success: false, error: 'Provide a title, line items and a valid non-negative INR total.', code: 'INVALID_QUOTATION' }); return;
    }
    const institution = await db.queryWithTenantContext(institutionId,'SELECT id FROM institutions WHERE id=$1 AND id <> $2 LIMIT 1', [institutionId, 'teqverse-platform']);
    if (!institution.length) { res.status(404).json({ success: false, code: 'CLIENT_NOT_FOUND' }); return; }
    const quotationNo = `TVQ-${new Date().getFullYear()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const rows = await db.queryWithTenantContext(institutionId,`INSERT INTO developer_client_quotations
      (id,institution_id,quotation_no,title,items,subtotal,tax_amount,discount_amount,total_amount,currency,status,valid_until,notes,created_by)
      VALUES($1,$2,$3,$4,$5::jsonb,$6,$7,$8,$9,'INR',$10,$11,$12,$13) RETURNING *`,
      [crypto.randomUUID(),institutionId,quotationNo,title,JSON.stringify(items),subtotal,taxAmount,discountAmount,totalAmount,
       ['DRAFT','SENT','ACCEPTED','REJECTED','EXPIRED'].includes(String(req.body?.status).toUpperCase()) ? String(req.body.status).toUpperCase() : 'DRAFT',
       req.body?.validUntil || null,String(req.body?.notes || '').slice(0,4000),req.user!.id]);
    await audit(req.user!.id, 'CLIENT_QUOTATION_CREATED', 'quotation', rows[0].id, { institutionId, quotationNo, totalAmount });
    res.status(201).json({ success: true, quotation: rows[0] });
  } catch (error: any) { console.error('[Developer Quotation]', error?.message || error); res.status(503).json({ success: false, error: 'Quotation could not be created', code: 'QUOTATION_CREATE_FAILED' }); }
});

router.put('/me/clients/:institutionId/quotations/:quotationId/status', requireRole('Developer'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const institutionId = String(req.params.institutionId || '');
    if (!(await requireActiveDeveloper(req.user!.id))) { res.status(403).json({ success: false, code: 'DEVELOPER_ACCESS_DENIED' }); return; }
    await createInstitutionBackup(institutionId, req.user!.id, 'PRE_CHANGE');
    const status = String(req.body?.status || '').toUpperCase();
    if (!['DRAFT','SENT','ACCEPTED','REJECTED','EXPIRED'].includes(status)) { res.status(400).json({ success: false, code: 'INVALID_QUOTATION_STATUS' }); return; }
    const rows = await db.queryWithTenantContext(institutionId,`UPDATE developer_client_quotations SET status=$1,updated_at=CURRENT_TIMESTAMP
      WHERE id=$2 AND institution_id=$3 RETURNING *`,[status,req.params.quotationId,institutionId]);
    if (!rows.length) { res.status(404).json({ success: false, code: 'QUOTATION_NOT_FOUND' }); return; }
    await audit(req.user!.id,'CLIENT_QUOTATION_STATUS_CHANGED','quotation',req.params.quotationId,{institutionId,status});
    res.json({success:true,quotation:rows[0]});
  } catch (error:any) { res.status(503).json({success:false,code:'QUOTATION_STATUS_UPDATE_FAILED'}); }
});

router.post('/me/clients/:institutionId/payments', requireRole('Developer'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const institutionId = String(req.params.institutionId || '');
    if (!(await requireActiveDeveloper(req.user!.id))) { res.status(403).json({ success: false, code: 'DEVELOPER_ACCESS_DENIED' }); return; }
    await createInstitutionBackup(institutionId, req.user!.id, 'PRE_CHANGE');
    const amount = Number(req.body?.amount);
    const reference = String(req.body?.transactionReference || '').trim();
    const status = 'PENDING'; // Only verified provider callbacks may mark receipt.
    if (!Number.isFinite(amount) || amount <= 0 || amount > 1000000000 || !reference || reference.length > 256 ||
        !['PENDING','PAID','FAILED','REFUNDED','PARTIALLY_PAID'].includes(status)) {
      res.status(400).json({ success: false, error: 'Valid amount, transaction reference and payment status are required.', code: 'INVALID_PAYMENT' }); return;
    }
    const quotationId = req.body?.quotationId ? String(req.body.quotationId) : null;
    if (quotationId) {
      const quote = await db.queryWithTenantContext(institutionId,'SELECT id FROM developer_client_quotations WHERE id=$1 AND institution_id=$2 LIMIT 1', [quotationId,institutionId]);
      if (!quote.length) { res.status(404).json({ success: false, code: 'QUOTATION_NOT_FOUND' }); return; }
    }
    const rows = await db.queryWithTenantContext(institutionId,`INSERT INTO developer_client_payments
      (id,institution_id,quotation_id,amount,currency,payment_method,provider,transaction_reference,status,paid_at,verified_by,notes,created_by)
      VALUES($1,$2,$3,$4,'INR',$5,$6,$7,$8,CASE WHEN $8='PAID' THEN CURRENT_TIMESTAMP ELSE NULL END,
      CASE WHEN $8='PAID' THEN $9 ELSE NULL END,$10,$9) RETURNING *`,
      [crypto.randomUUID(),institutionId,quotationId,amount,String(req.body?.paymentMethod || '').slice(0,64),
       String(req.body?.provider || '').slice(0,64),reference,status,req.user!.id,String(req.body?.notes || '').slice(0,2000)]);
    await audit(req.user!.id, 'CLIENT_PAYMENT_RECORDED', 'payment', rows[0].id, { institutionId, amount, status, reference });
    res.status(201).json({ success: true, payment: rows[0], warning: 'A payment marked PAID is an administrative record; verify the provider transaction independently before confirming receipt.' });
  } catch (error: any) { console.error('[Developer Payment]', error?.message || error); res.status(503).json({ success: false, error: 'Payment record could not be created', code: 'PAYMENT_CREATE_FAILED' }); }
});

router.get('/me/clients/:institutionId/backups', requireRole('Developer'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const institutionId = String(req.params.institutionId || '');
    if (!(await requireActiveDeveloper(req.user!.id))) { res.status(403).json({ success: false, code: 'DEVELOPER_ACCESS_DENIED' }); return; }
    const [runs,schedules] = await Promise.all([
      db.queryWithTenantContext(institutionId,'SELECT id,snapshot_id,backup_type,sha256,size_bytes,table_count,record_count,status,created_at,verified_at,error FROM developer_backup_runs WHERE institution_id=$1 ORDER BY created_at DESC LIMIT 100',[institutionId]),
      db.queryWithTenantContext(institutionId,'SELECT * FROM developer_backup_schedules WHERE institution_id=$1 LIMIT 1',[institutionId])
    ]);
    res.json({ success: true, backups: runs, schedule: schedules[0] || { enabled: true, full_interval_hours: 24, incremental_interval_minutes: 60, retention_days: 30 } });
  } catch (error: any) { res.status(503).json({ success: false, error: 'Backup history unavailable', code: 'BACKUP_HISTORY_UNAVAILABLE' }); }
});

router.put('/me/clients/:institutionId/backups/schedule', requireRole('Developer'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const institutionId = String(req.params.institutionId || '');
    if (!(await requireActiveDeveloper(req.user!.id))) { res.status(403).json({ success: false, code: 'DEVELOPER_ACCESS_DENIED' }); return; }
    const fullHours = Number(req.body?.fullIntervalHours ?? 24);
    const incrementalMinutes = Number(req.body?.incrementalIntervalMinutes ?? 60);
    const retentionDays = Number(req.body?.retentionDays ?? 30);
    if (!Number.isInteger(fullHours) || fullHours < 1 || fullHours > 168 ||
        !Number.isInteger(incrementalMinutes) || incrementalMinutes < 15 || incrementalMinutes > 1440 ||
        !Number.isInteger(retentionDays) || retentionDays < 7 || retentionDays > 365) {
      res.status(400).json({ success: false, error: 'Full interval 1–168 hours, incremental interval 15–1440 minutes and retention 7–365 days are required.', code: 'INVALID_BACKUP_SCHEDULE' }); return;
    }
    const rows = await db.queryWithTenantContext(institutionId,`INSERT INTO developer_backup_schedules
      (institution_id,enabled,full_interval_hours,incremental_interval_minutes,retention_days,updated_by)
      VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(institution_id) DO UPDATE SET enabled=EXCLUDED.enabled,
      full_interval_hours=EXCLUDED.full_interval_hours,incremental_interval_minutes=EXCLUDED.incremental_interval_minutes,
      retention_days=EXCLUDED.retention_days,updated_by=EXCLUDED.updated_by,updated_at=CURRENT_TIMESTAMP RETURNING *`,
      [institutionId,req.body?.enabled !== false,fullHours,incrementalMinutes,retentionDays,req.user!.id]);
    await audit(req.user!.id, 'CLIENT_BACKUP_SCHEDULE_UPDATED', 'institution', institutionId, rows[0]);
    res.json({ success: true, schedule: rows[0] });
  } catch (error: any) { res.status(503).json({ success: false, code: 'BACKUP_SCHEDULE_SAVE_FAILED' }); }
});

router.post('/me/clients/:institutionId/backups/run', requireRole('Developer'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const institutionId = String(req.params.institutionId || '');
    if (!(await requireActiveDeveloper(req.user!.id))) { res.status(403).json({ success: false, code: 'DEVELOPER_ACCESS_DENIED' }); return; }
    const type = String(req.body?.backupType || 'FULL').toUpperCase();
    if (!['FULL','PRE_CHANGE','INCREMENTAL'].includes(type)) { res.status(400).json({ success: false, code: 'INVALID_BACKUP_TYPE' }); return; }
    // An operator-triggered backup verifies the selected storage provider before writing.
    const result = await createInstitutionBackup(institutionId, req.user!.id, type as any, true);
    await audit(req.user!.id, 'CLIENT_BACKUP_CREATED', 'backup', result.snapshotId, { institutionId, ...result });
    res.status(201).json({ success: true, backup: result });
  } catch (error: any) {
    console.error('[Developer Backup]', error?.message || error);
    res.status(error?.code === 'BACKUP_STORAGE_NOT_CONFIGURED' || error?.code === 'BACKUP_ENCRYPTION_KEY_MISSING' ? 503 : 500)
      .json({ success: false, code: error?.code || 'BACKUP_CREATE_FAILED', error: error?.message || 'Backup failed', requiredEnvironment: error?.missing });
  }
});

router.post('/me/clients/:institutionId/backups/:snapshotId/restore', requireRole('Developer'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const institutionId = String(req.params.institutionId || '');
    if (!(await requireActiveDeveloper(req.user!.id))) { res.status(403).json({ success: false, code: 'DEVELOPER_ACCESS_DENIED' }); return; }
    if (req.body?.confirm !== true) { res.status(400).json({ success: false, error: 'Explicit confirm=true is required.', code: 'RESTORE_CONFIRMATION_REQUIRED' }); return; }
    const row = await db.queryWithTenantContext(institutionId,'SELECT * FROM developer_backup_runs WHERE institution_id=$1 AND snapshot_id=$2 AND status=$3 LIMIT 1',[institutionId,req.params.snapshotId,'COMPLETED']);
    if (!row.length) { res.status(404).json({ success: false, code: 'BACKUP_NOT_FOUND' }); return; }
    if (String(row[0].backup_type).toUpperCase() === 'INCREMENTAL') {
      res.status(409).json({ success: false, code: 'INCREMENTAL_RESTORE_REQUIRES_BASE',
        error: 'Incremental snapshots cannot be restored independently. Restore the latest verified FULL snapshot instead.' });
      return;
    }
    const storage = backupStorageConfig();
    if (storage.provider !== 'hostinger') await verifyBackupStorageTls(storage, true);
    const payload = await readBackupObject(storage, String(row[0].storage_key));
    const checksum = crypto.createHash('sha256').update(payload).digest('hex');
    if (checksum !== row[0].sha256) { res.status(409).json({ success: false, code: 'BACKUP_CHECKSUM_MISMATCH' }); return; }
    if (payload.subarray(0,4).toString() !== 'TVB1') { res.status(400).json({ success: false, code: 'BACKUP_FORMAT_INVALID' }); return; }
    const iv = payload.subarray(4,16), tag = payload.subarray(16,32), ciphertext = payload.subarray(32);
    const decipher = crypto.createDecipheriv('aes-256-gcm', backupEncryptionKey(), iv); decipher.setAuthTag(tag);
    const snapshot = JSON.parse(Buffer.concat([decipher.update(ciphertext),decipher.final()]).toString('utf8'));
    if (snapshot.institutionId !== institutionId || !snapshot.tables || typeof snapshot.tables !== 'object') { res.status(403).json({ success: false, code: 'BACKUP_TENANT_MISMATCH' }); return; }
    const preRestore = await createInstitutionBackup(institutionId, req.user!.id, 'PRE_CHANGE', true);
    const allowed = await db.queryWithTenantContext(institutionId,`SELECT c.table_name
      FROM information_schema.columns c
      JOIN information_schema.tables t ON t.table_schema=c.table_schema AND t.table_name=c.table_name AND t.table_type='BASE TABLE'
      WHERE c.table_schema='public' AND c.column_name='institution_id'`);
    const allowedTables = new Set(allowed.map((item:any)=>String(item.table_name)));
    const snapshotTables = Object.keys(snapshot.tables).filter((name:string) =>
      allowedTables.has(name) && /^[a-zA-Z0-9_]+$/.test(name)
    );
    // Build a parent-first restore order from the actual PostgreSQL foreign-key graph.
    const foreignKeys = await db.queryWithTenantContext(institutionId,`
      SELECT child.relname AS child_table, parent.relname AS parent_table
      FROM pg_constraint fk
      JOIN pg_class child ON child.oid = fk.conrelid
      JOIN pg_namespace child_ns ON child_ns.oid = child.relnamespace
      JOIN pg_class parent ON parent.oid = fk.confrelid
      JOIN pg_namespace parent_ns ON parent_ns.oid = parent.relnamespace
      WHERE fk.contype = 'f' AND child_ns.nspname = 'public' AND parent_ns.nspname = 'public'
        AND child.relname = ANY($1::text[]) AND parent.relname = ANY($1::text[])
    `,[snapshotTables]);
    const dependencies = new Map<string, Set<string>>();
    const dependents = new Map<string, Set<string>>();
    for (const tableName of snapshotTables) { dependencies.set(tableName,new Set()); dependents.set(tableName,new Set()); }
    for (const fk of foreignKeys) {
      const child = String(fk.child_table), parent = String(fk.parent_table);
      if (child !== parent && dependencies.has(child) && dependencies.has(parent)) {
        dependencies.get(child)!.add(parent);
        dependents.get(parent)!.add(child);
      }
    }
    const ready = snapshotTables.filter(name => dependencies.get(name)!.size === 0).sort();
    const restoreOrder: string[] = [];
    while (ready.length) {
      const parent = ready.shift()!;
      restoreOrder.push(parent);
      for (const child of dependents.get(parent) || []) {
        dependencies.get(child)!.delete(parent);
        if (dependencies.get(child)!.size === 0) { ready.push(child); ready.sort(); }
      }
    }
    // Do not attempt an unsafe alphabetical fallback for cyclic FK graphs.
    // Such schemas need an explicitly deferred-constraint recovery strategy.
    const cyclicTables = snapshotTables.filter(name => !restoreOrder.includes(name)).sort();
    if (cyclicTables.length) {
      console.error('[Developer Backup Restore] Cyclic foreign-key dependencies prevent a safe restore:', cyclicTables);
      res.status(409).json({ success: false, code: 'BACKUP_RESTORE_DEPENDENCY_CYCLE',
        error: 'This snapshot contains cyclic foreign-key dependencies. Restore was stopped safely; no snapshot rows were changed.',
        tables: cyclicTables });
      return;
    }
    let restored = 0;
    await db.withTransaction(async (client: any) => {
      for (const tableName of restoreOrder) {
        const records = snapshot.tables[tableName];
        if (!allowedTables.has(tableName) || !/^[a-zA-Z0-9_]+$/.test(tableName) || !Array.isArray(records)) continue;
        if (!allowedTables.has(tableName) || !/^[a-zA-Z0-9_]+$/.test(tableName) || !Array.isArray(records)) continue;
        const cols = await client.query(`SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name=$1 ORDER BY ordinal_position`,[tableName]);
        const validCols = new Set(cols.rows.map((item:any)=>String(item.column_name)));
        for (const record of records) {
          if (!record || String(record.institution_id) !== institutionId) continue;
          const keys = Object.keys(record).filter(key=>validCols.has(key) && /^[a-zA-Z0-9_]+$/.test(key));
          if (!keys.length) continue;
          // JSON.stringify(Buffer) stores PostgreSQL bytea as { type: 'Buffer', data: [...] }.
          // Rehydrate binary columns before passing values to pg so restored documents/photos
          // remain byte-for-byte downloadable even when their external object copy is absent.
          const values = keys.map(key => {
            const value = record[key];
            if (value && typeof value === 'object' && value.type === 'Buffer' && Array.isArray(value.data)) {
              return Buffer.from(value.data);
            }
            return value;
          });
          const placeholders = keys.map((_key,index)=>String.fromCharCode(36) + String(index + 1));
          const sql = 'INSERT INTO "' + tableName + '" (' + keys.map(key => '"' + key + '"').join(',') + ') VALUES(' + placeholders.join(',') + ') ON CONFLICT DO NOTHING';
          const result = await client.query(sql,values);
          restored += Number(result?.rowCount || 0);
        }
      }
    }, institutionId);
    await db.queryWithTenantContext(institutionId,'UPDATE developer_backup_runs SET verified_at=CURRENT_TIMESTAMP WHERE id=$1',[row[0].id]);
    await audit(req.user!.id,'CLIENT_BACKUP_RESTORED','backup',req.params.snapshotId,{institutionId,restoredRows:restored,preRestoreSnapshot:preRestore.snapshotId});
    res.json({ success: true, snapshotId: req.params.snapshotId, institutionId, restoredRows: restored,
      restoreMode: 'MISSING_ROWS_ONLY', preRestoreSnapshot: preRestore.snapshotId,
      message: 'Missing tenant rows restored. Existing rows were not overwritten or deleted.' });
  } catch (error: any) {
    console.error('[Developer Backup Restore]', error?.message || error);
    res.status(500).json({ success: false, code: 'BACKUP_RESTORE_FAILED', error: error?.message || 'Restore failed' });
  }
});


// Platform-only recovery points. Restricted to the configured platform owner.
router.get('/owner/backups/platform', requirePlatformOwner, async (_req: AuthenticatedRequest, res: Response) => {
  try {
    await ensureControlCentreSchema();
    const [backups,schedules]=await Promise.all([
      db.query('SELECT snapshot_id,backup_type,sha256,size_bytes,table_count,record_count,status,created_at,verified_at,error FROM developer_platform_backup_runs ORDER BY created_at DESC LIMIT 100'),
      db.query("SELECT * FROM developer_platform_backup_schedules WHERE id='platform' LIMIT 1")
    ]);
    res.json({success:true,backups,schedule:schedules[0]||null});
  } catch(error:any) { console.error('[Platform Backup History]',error?.message||error); res.status(503).json({success:false,code:'PLATFORM_BACKUP_HISTORY_UNAVAILABLE'}); }
});
router.post('/owner/backups/platform/:snapshotId/restore', requirePlatformOwner, async (req: AuthenticatedRequest,res: Response) => {
  try {
    await ensureControlCentreSchema();
    if(req.body?.confirm!==true){res.status(400).json({success:false,code:'RESTORE_CONFIRMATION_REQUIRED'});return;}
    const found=await db.query("SELECT * FROM developer_platform_backup_runs WHERE snapshot_id=$1 AND status='COMPLETED' LIMIT 1",[req.params.snapshotId]);
    if(!found.length){res.status(404).json({success:false,code:'PLATFORM_BACKUP_NOT_FOUND'});return;}
    if(String(found[0].backup_type).toUpperCase()==='INCREMENTAL'){res.status(409).json({success:false,code:'INCREMENTAL_RESTORE_REQUIRES_BASE'});return;}
    const storage=backupStorageConfig();if(storage.provider!=='hostinger')await verifyBackupStorageTls(storage,true);
    const payload=await readBackupObject(storage,String(found[0].storage_key));
    if(crypto.createHash('sha256').update(payload).digest('hex')!==found[0].sha256){res.status(409).json({success:false,code:'BACKUP_CHECKSUM_MISMATCH'});return;}
    if(payload.subarray(0,4).toString()!=='TVB1'){res.status(400).json({success:false,code:'BACKUP_FORMAT_INVALID'});return;}
    const decipher=crypto.createDecipheriv('aes-256-gcm',backupEncryptionKey(),payload.subarray(4,16));decipher.setAuthTag(payload.subarray(16,32));
    const snapshot=JSON.parse(Buffer.concat([decipher.update(payload.subarray(32)),decipher.final()]).toString('utf8'));
    if(snapshot.scope!=='PLATFORM'||snapshot.institutionId!==null||!snapshot.tables||typeof snapshot.tables!=='object'){res.status(403).json({success:false,code:'PLATFORM_BACKUP_SCOPE_MISMATCH'});return;}
    const pre=await createPlatformBackup(req.user!.id,'FULL');
    const catalog=await db.query(`SELECT t.table_name,BOOL_OR(c.column_name='institution_id') AS has_institution_id
      FROM information_schema.tables t JOIN information_schema.columns c ON c.table_schema=t.table_schema AND c.table_name=t.table_name
      WHERE t.table_schema='public' AND t.table_type='BASE TABLE' AND t.table_name NOT LIKE 'developer_backup_%'
        AND t.table_name NOT LIKE 'developer_platform_backup_%'
      GROUP BY t.table_name HAVING NOT BOOL_OR(c.column_name='institution_id') OR t.table_name='teqverse_data_change_events'`);
    const scopes=new Map<string,boolean>(catalog.map((x:any)=>[String(x.table_name),Boolean(x.has_institution_id)] as [string,boolean]));
    const names=Object.keys(snapshot.tables).filter(n=>scopes.has(n)&&/^[a-zA-Z0-9_]+$/.test(n)&&Array.isArray(snapshot.tables[n]));
    const pk=await db.query(`SELECT tc.table_name FROM information_schema.table_constraints tc
      WHERE tc.table_schema='public' AND tc.constraint_type='PRIMARY KEY' AND tc.table_name=ANY($1::text[])`,[names]);
    const restorable=new Set(pk.map((x:any)=>String(x.table_name))),tables=names.filter(n=>restorable.has(n));
    const skippedTablesWithoutPrimaryKey=names.length-tables.length;
    const fks=await db.query(`SELECT child.relname AS child_table,parent.relname AS parent_table FROM pg_constraint fk
      JOIN pg_class child ON child.oid=fk.conrelid JOIN pg_namespace cn ON cn.oid=child.relnamespace
      JOIN pg_class parent ON parent.oid=fk.confrelid JOIN pg_namespace pn ON pn.oid=parent.relnamespace
      WHERE fk.contype='f' AND cn.nspname='public' AND pn.nspname='public'
        AND child.relname=ANY($1::text[]) AND parent.relname=ANY($1::text[])`,[tables]);
    const deps=new Map<string,Set<string>>(),children=new Map<string,Set<string>>();
    for(const n of tables){deps.set(n,new Set());children.set(n,new Set());}
    for(const fk of fks){const c=String(fk.child_table),p=String(fk.parent_table);if(c!==p&&deps.has(c)&&deps.has(p)){deps.get(c)!.add(p);children.get(p)!.add(c);}}
    const ready=tables.filter(n=>deps.get(n)!.size===0).sort(),order:string[]=[];
    while(ready.length){const p=ready.shift()!;order.push(p);for(const c of children.get(p)||[]){deps.get(c)!.delete(p);if(deps.get(c)!.size===0){ready.push(c);ready.sort();}}}
    const cycles=tables.filter(n=>!order.includes(n));if(cycles.length){res.status(409).json({success:false,code:'PLATFORM_BACKUP_RESTORE_DEPENDENCY_CYCLE',tables:cycles});return;}
    let restored=0;
    await db.withTransaction(async(client:any)=>{
      for(const name of order){
        const cols=await client.query('SELECT column_name FROM information_schema.columns WHERE table_schema=$1 AND table_name=$2',['public',name]);
        const allowed=new Set(cols.rows.map((x:any)=>String(x.column_name)));
        for(const row of snapshot.tables[name]){
          if(!row||typeof row!=='object')continue;
          if(scopes.get(name)&&row.institution_id!==null&&row.institution_id!==undefined)continue;
          const keys=Object.keys(row).filter(k=>allowed.has(k)&&/^[a-zA-Z0-9_]+$/.test(k));if(!keys.length)continue;
          const values=keys.map(k=>row[k]&&typeof row[k]==='object'&&row[k].type==='Buffer'&&Array.isArray(row[k].data)?Buffer.from(row[k].data):row[k]);
          const params=keys.map((_k,i)=>'$'+String(i+1));
          const sql='INSERT INTO public."'+name+'" ('+keys.map(k=>'"'+k+'"').join(',')+') VALUES ('+params.join(',')+') ON CONFLICT DO NOTHING';
          const result=await client.query(sql,values);restored+=Number(result?.rowCount||0);
        }
      }
    });
    await db.query("UPDATE developer_platform_backup_runs SET verified_at=CURRENT_TIMESTAMP WHERE snapshot_id=$1",[req.params.snapshotId]);
    await audit(req.user!.id,'PLATFORM_BACKUP_RESTORED','platform_backup',req.params.snapshotId,{restoredRows:restored,preRestoreSnapshot:pre.snapshotId});
    res.json({success:true,snapshotId:req.params.snapshotId,restoredRows:restored,skippedTablesWithoutPrimaryKey,restoreMode:'MISSING_ROWS_ONLY',preRestoreSnapshot:pre.snapshotId});
  }catch(error:any){console.error('[Platform Backup Restore]',error?.message||error);res.status(500).json({success:false,code:error?.code||'PLATFORM_BACKUP_RESTORE_FAILED',error:error?.message||'Platform restore failed'});}
});

export async function runDueDeveloperBackups(shouldContinue: () => boolean = () => true): Promise<{ full: number; incremental: number; failed: number }> {
  await ensureControlCentreSchema();
  await ensurePlatformDataProtectionSchema();
  if (!(process.env.TEQVERSE_BACKUP_ENCRYPTION_KEY || process.env.JWT_SECRET)) {
    console.warn('[Developer Backup Scheduler] Skipped: backup encryption configuration is required.');
    return { full: 0, incremental: 0, failed: 0 };
  }
  // Hostinger uses the account's private persistent filesystem and needs no
  // external object-storage credentials or outbound TLS handshake.
  try {
    const storage = backupStorageConfig();
    if (storage.provider !== 'hostinger') await verifyBackupStorageTls(storage);
    else {
      await fs.mkdir(storage.directory, { recursive: true, mode: 0o700 });
      await fs.chmod(storage.directory, 0o700);
      await fs.access(storage.directory);
    }
  } catch (error: any) {
    console.error('[Developer Backup Scheduler] Storage preflight failed; skipping this cycle:', error?.message || error);
    return { full: 0, incremental: 0, failed: 1 };
  }

  // Enumerate the global institution directory, then read/write each schedule
  // under that institution's database context so tenant RLS remains enforced.
  const institutions = await db.query('SELECT id FROM institutions ORDER BY id');
  let full = 0, incremental = 0, failed = 0;
  for (const institution of institutions) {
    if (!shouldContinue()) break;
    const institutionId = String(institution.id || '');
    if (!institutionId) continue;
    try {
      await db.queryWithTenantContext(institutionId,`INSERT INTO developer_backup_schedules(institution_id)
        VALUES($1) ON CONFLICT(institution_id) DO NOTHING`,[institutionId]);
      const schedules = await db.queryWithTenantContext(institutionId,
        'SELECT * FROM developer_backup_schedules WHERE institution_id=$1 AND enabled=TRUE LIMIT 1',[institutionId]);
      if (!schedules.length) continue;
      const schedule = schedules[0];
      const now = Date.now();
      const fullDue = !schedule.last_full_at || new Date(schedule.last_full_at).getTime() <= now - Number(schedule.full_interval_hours || 24) * 3600000;
      const incrementalDue = !schedule.last_incremental_at || new Date(schedule.last_incremental_at).getTime() <= now - Number(schedule.incremental_interval_minutes || 60) * 60000;
      if (!fullDue && !incrementalDue) continue;
      const result = await createInstitutionBackup(institutionId,'system',fullDue?'FULL':'INCREMENTAL');
      if (result.backupType === 'FULL') full++; else incremental++;
    } catch (error: any) {
      failed++;
      console.error('[Developer Scheduled Backup]', institutionId, error?.message || error);
    }
  }
  try {
    const schedules=await db.query("SELECT * FROM developer_platform_backup_schedules WHERE id='platform' AND enabled=TRUE LIMIT 1");
    if(schedules.length&&shouldContinue()){
      const sch=schedules[0],now=Date.now();
      const fullDue=!sch.last_full_at||new Date(sch.last_full_at).getTime()<=now-Number(sch.full_interval_hours||24)*3600000;
      const incDue=!sch.last_incremental_at||new Date(sch.last_incremental_at).getTime()<=now-Number(sch.incremental_interval_minutes||60)*60000;
      if(fullDue||incDue){const b=await createPlatformBackup('system',fullDue?'FULL':'INCREMENTAL');if(b.backupType==='FULL')full++;else incremental++;}
    }
  }catch(error:any){failed++;console.error('[Developer Scheduled Platform Backup]',error?.message||error);}
  return { full, incremental, failed };
}

const DEVELOPER_OPERATION_TABLES:Record<string,string[]>={academics:['classes','subjects','timetable_entries','exams','exam_results'],attendance:['student_attendance','staff_attendance'],fees:['fee_payments','fee_structures','fee_collections'],documents:['documents'],meetings:['meetings','meeting_sessions'],transport:['transport_routes','vehicles','transport_students','transport_assignments'],audit:['user_audit_events']};
const DEVELOPER_SAFE_COLUMN_DENY=/(password|secret|token|hash|biometric|template|content|payload|storage_key|file_path|private_key|credential)/i;
async function listSafeTenantTables(institutionId:string,tableNames:string[]):Promise<{tables:string[];rows:Record<string,any>[]}>{const rowsOut:Record<string,any>[]=[];const available:string[]=[];for(const tableName of tableNames){if(!/^[a-z_]+$/.test(tableName))continue;const cols=await db.queryWithTenantContext(institutionId,`SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name=$1 AND column_name<>'institution_id' ORDER BY ordinal_position`,[tableName]);if(!cols.length)continue;available.push(tableName);const safe=cols.map((c:any)=>String(c.column_name)).filter((c:string)=>!DEVELOPER_SAFE_COLUMN_DENY.test(c));if(!safe.length)continue;const select=safe.map((c:string)=>'"'+c.replace(/"/g,'')+'"').join(','),order=safe.includes('created_at')?'created_at':safe.includes('date')?'date':safe[0];const rows=await db.queryWithTenantContext(institutionId,`SELECT ${select} FROM "${tableName}" WHERE institution_id=$1 ORDER BY "${order}" DESC NULLS LAST LIMIT 200`,[institutionId]);rowsOut.push(...rows.map((row:any)=>({_table:tableName,...row})));}return {tables:available,rows:rowsOut};}
router.get('/me/clients/:institutionId/profile',requireRole('Developer'),async(req:AuthenticatedRequest,res:Response)=>{const id=String(req.params.institutionId||'');await requireClientGrant(req,res,async()=>{try{const rows=await db.queryWithTenantContext(id,`SELECT id,code,name,affiliation_no,board,academic_year,email,phone,address,city,state,country,logo_url,primary_color,created_at,updated_at FROM institutions WHERE id=$1 LIMIT 1`,[id]);if(!rows.length){res.status(404).json({success:false,code:'CLIENT_NOT_FOUND'});return;}await audit(req.user!.id,'DEVELOPER_CLIENT_PROFILE_VIEWED','institution',id);res.json({success:true,profile:rows[0]});}catch{res.status(503).json({success:false,code:'CLIENT_PROFILE_UNAVAILABLE'});}},'client.view');});
router.patch('/me/clients/:institutionId/profile',requireRole('Developer'),async(req:AuthenticatedRequest,res:Response)=>{const id=String(req.params.institutionId||'');await requireClientGrant(req,res,async()=>{const allowed:Record<string,number>={name:256,affiliation_no:128,board:64,academic_year:32,email:256,phone:64,address:4000,city:128,state:128,country:128,primary_color:32};const updates=Object.entries(req.body||{}).filter(([k,v])=>Object.prototype.hasOwnProperty.call(allowed,k)&&typeof v==='string'&&v.trim().length<=allowed[k]) as Array<[string,string]>;if(!updates.length){res.status(400).json({success:false,code:'NO_VALID_PROFILE_FIELDS'});return;}const set=updates.map(([k],i)=>'"'+k+'"=$'+(i+1)).join(','),values=updates.map(([,v])=>v.trim());values.push(id);try{const rows=await db.queryWithTenantContext(id,`UPDATE institutions SET ${set},updated_at=CURRENT_TIMESTAMP WHERE id=${values.length} RETURNING id,code,name,affiliation_no,board,academic_year,email,phone,address,city,state,country,logo_url,primary_color,updated_at`,values);if(!rows.length){res.status(404).json({success:false,code:'CLIENT_NOT_FOUND'});return;}await audit(req.user!.id,'DEVELOPER_CLIENT_PROFILE_UPDATED','institution',id,{fields:updates.map(([k])=>k),preChangeBackup:(req as any).preChangeBackup?.snapshotId||null});res.json({success:true,profile:rows[0]});}catch{res.status(503).json({success:false,code:'CLIENT_PROFILE_UPDATE_FAILED'});}},'client.view');});
router.get('/me/clients/:institutionId/operations/:area',requireRole('Developer'),async(req:AuthenticatedRequest,res:Response)=>{const id=String(req.params.institutionId||''),area=String(req.params.area||''),tables=DEVELOPER_OPERATION_TABLES[area];if(!tables){res.status(404).json({success:false,code:'UNKNOWN_OPERATION_AREA'});return;}await requireClientGrant(req,res,async()=>{try{const data=await listSafeTenantTables(id,tables);const summary=area==='fees'?await db.queryWithTenantContext(id,`SELECT COUNT(*)::int AS payment_records,COALESCE(SUM(amount_paid) FILTER(WHERE COALESCE(is_cancelled,FALSE)=FALSE),0)::numeric AS collected_amount FROM fee_payments WHERE institution_id=$1`,[id]).catch(()=>[]):[];await audit(req.user!.id,'DEVELOPER_CLIENT_OPERATION_DATA_VIEWED','institution',id,{area,rowCount:data.rows.length});res.json({success:true,area,tables:data.tables,rows:data.rows,summary:summary[0]||null,limitPerTable:200});}catch{res.status(503).json({success:false,code:'CLIENT_OPERATION_DATA_UNAVAILABLE'});}},area==='audit'?'client.audit.view':area==='documents'?'client.documents.manage':area==='fees'?'client.finance.view':'client.view');});
router.get('/me/clients/:institutionId/subscription',requireRole('Developer'),async(req:AuthenticatedRequest,res:Response)=>{const id=String(req.params.institutionId||'');await requireClientGrant(req,res,async()=>{try{await ensureLicenseSchema();const rows=await db.queryWithTenantContext(id,`SELECT institution_id,status,plan,is_evaluation,expires_at FROM teqverse_institution_licenses WHERE institution_id=$1 LIMIT 1`,[id]);await audit(req.user!.id,'DEVELOPER_CLIENT_SUBSCRIPTION_VIEWED','institution',id);res.json({success:true,subscription:rows[0]||null});}catch{res.status(503).json({success:false,code:'CLIENT_SUBSCRIPTION_UNAVAILABLE'});}},'client.view');});
router.patch('/me/clients/:institutionId/subscription',requireRole('Developer'),async(req:AuthenticatedRequest,res:Response)=>{const id=String(req.params.institutionId||'');await requireClientGrant(req,res,async()=>{const plan=String(req.body?.plan||'').toUpperCase(),status=String(req.body?.status||'').toUpperCase(),expiry=req.body?.expiresAt===null?null:new Date(String(req.body?.expiresAt||''));if(!['BASIC','PRO','PREMIUM','ENTERPRISE'].includes(plan)||!['TRIAL','ACTIVE','EXPIRED','SUSPENDED','REVOKED'].includes(status)||(req.body?.expiresAt!==null&&(!req.body?.expiresAt||!Number.isFinite(expiry!.getTime())))){res.status(400).json({success:false,code:'INVALID_SUBSCRIPTION_UPDATE'});return;}try{await ensureLicenseSchema();const rows=await db.queryWithTenantContext(id,`UPDATE teqverse_institution_licenses SET plan=$1,status=$2,expires_at=$3,is_evaluation=CASE WHEN $2='TRIAL' THEN TRUE ELSE FALSE END,updated_at=CURRENT_TIMESTAMP WHERE institution_id=$4 RETURNING institution_id,license_id,plan,status,expires_at,is_evaluation,updated_at`,[plan,status,expiry?expiry.toISOString():null,id]);if(!rows.length){res.status(404).json({success:false,code:'SUBSCRIPTION_NOT_FOUND'});return;}await audit(req.user!.id,'DEVELOPER_CLIENT_SUBSCRIPTION_UPDATED','institution',id,{plan,status,preChangeBackup:(req as any).preChangeBackup?.snapshotId||null});res.json({success:true,subscription:rows[0]});}catch{res.status(503).json({success:false,code:'CLIENT_SUBSCRIPTION_UPDATE_FAILED'});}},'client.licenses.manage');});
router.post('/me/clients/:institutionId/classes',requireRole('Developer'),async(req:AuthenticatedRequest,res:Response)=>{const id=String(req.params.institutionId||'');await requireClientGrant(req,res,async()=>{const name=String(req.body?.name||'').trim(),grade=Number(req.body?.gradeLevel),room=String(req.body?.roomNumber||'').trim().slice(0,64),sections=Array.isArray(req.body?.sections)?req.body.sections.map((v:any)=>String(v).trim()).filter(Boolean).slice(0,30):['A'];if(!name||name.length>128||!Number.isInteger(grade)||grade<0||grade>20||!sections.length||sections.some((v:string)=>v.length>32)){res.status(400).json({success:false,code:'INVALID_CLASS_INPUT'});return;}try{const rows=await db.queryWithTenantContext(id,`INSERT INTO classes(id,institution_id,name,grade_level,room_number,sections) VALUES($1,$2,$3,$4,$5,$6::jsonb) RETURNING id,name,grade_level,room_number,sections,class_teacher_id,created_at,updated_at`,[crypto.randomUUID(),id,name,grade,room,JSON.stringify(sections)]);await audit(req.user!.id,'DEVELOPER_CLASS_CREATED','class',rows[0].id,{institutionId:id,preChangeBackup:(req as any).preChangeBackup?.snapshotId||null});res.status(201).json({success:true,class:rows[0]});}catch(e:any){res.status(e?.code==='23505'?409:503).json({success:false,code:'CLASS_CREATE_FAILED'});}},'client.view');});
router.patch('/me/clients/:institutionId/classes/:classId',requireRole('Developer'),async(req:AuthenticatedRequest,res:Response)=>{const id=String(req.params.institutionId||'');await requireClientGrant(req,res,async()=>{const allowed:Record<string,string>={name:'name',gradeLevel:'grade_level',roomNumber:'room_number',sections:'sections'};const updates=Object.entries(req.body||{}).filter(([k,v])=>allowed[k]&&(k==='sections'?Array.isArray(v)&&v.length>0&&v.length<=30:k==='gradeLevel'?Number.isInteger(Number(v))&&Number(v)>=0&&Number(v)<=20:typeof v==='string'&&v.length<=128));if(!updates.length){res.status(400).json({success:false,code:'NO_VALID_CLASS_FIELDS'});return;}try{const sets=updates.map(([k],i)=>'"'+allowed[k]+'"=$'+(i+1)+(k==='sections'?'::jsonb':'')),values=updates.map(([k,v])=>k==='sections'?JSON.stringify(v):k==='gradeLevel'?Number(v):String(v).trim());values.push(req.params.classId,id);const rows=await db.queryWithTenantContext(id,`UPDATE classes SET ${sets.join(',')},updated_at=CURRENT_TIMESTAMP WHERE id=${values.length-1} AND institution_id=${values.length} RETURNING id,name,grade_level,room_number,sections,class_teacher_id,updated_at`,values);if(!rows.length){res.status(404).json({success:false,code:'CLASS_NOT_FOUND'});return;}await audit(req.user!.id,'DEVELOPER_CLASS_UPDATED','class',req.params.classId,{institutionId:id,preChangeBackup:(req as any).preChangeBackup?.snapshotId||null});res.json({success:true,class:rows[0]});}catch{res.status(503).json({success:false,code:'CLASS_UPDATE_FAILED'});}},'client.view');});
router.patch('/me/clients/:institutionId/attendance/:attendanceId',requireRole('Developer'),async(req:AuthenticatedRequest,res:Response)=>{const id=String(req.params.institutionId||'');await requireClientGrant(req,res,async()=>{const status=String(req.body?.status||'').trim().toUpperCase(),remarks=String(req.body?.remarks||'').trim().slice(0,1000);if(!new Set(['PRESENT','ABSENT','LATE','HALF DAY','EXCUSED','LEAVE']).has(status)){res.status(400).json({success:false,code:'INVALID_ATTENDANCE_STATUS'});return;}try{const rows=await db.queryWithTenantContext(id,`UPDATE student_attendance SET status=$1,remarks=$2,updated_at=CURRENT_TIMESTAMP,version=COALESCE(version,0)+1 WHERE id=$3 AND institution_id=$4 RETURNING id,date,student_id,student_name,class_grade,section,status,remarks,updated_at`,[status,remarks,req.params.attendanceId,id]);if(!rows.length){res.status(404).json({success:false,code:'ATTENDANCE_RECORD_NOT_FOUND'});return;}await audit(req.user!.id,'DEVELOPER_ATTENDANCE_UPDATED','student_attendance',req.params.attendanceId,{institutionId:id,status,preChangeBackup:(req as any).preChangeBackup?.snapshotId||null});res.json({success:true,attendance:rows[0]});}catch{res.status(503).json({success:false,code:'ATTENDANCE_UPDATE_FAILED'});}},'client.view');});


/** Owner-global and Developer-grant-scoped license administration. */
async function issueManagedInstitutionLicense(institutionId:string,plan:string,durationMonths:number,actorId:string){
  await ensureLicenseSchema();
  if(!['BASIC','PRO','PREMIUM','ENTERPRISE'].includes(plan))throw new Error('Choose BASIC, PRO, PREMIUM, or ENTERPRISE.');
  if(![3,6,12].includes(durationMonths))throw new Error('License duration must be 3, 6, or 12 months.');
  return db.withTransaction(async(client:any)=>{
    const schools=await client.query("SELECT id,name FROM institutions WHERE id=$1 AND id NOT IN ('teqverse-platform','inst-teqverse-main') AND UPPER(COALESCE(code,''))<>'TEQVERSE-PLATFORM' FOR UPDATE",[institutionId]);
    if(!schools.length)throw new Error('School institution not found or not eligible for licensing.');
    const licenseId='TV-LIC-'+crypto.randomUUID();
    const rows=await client.query(
      `INSERT INTO teqverse_institution_licenses(institution_id,license_id,plan,status,issued_at,expires_at,is_evaluation,source_key_id,updated_at)
       VALUES($1,$2,$3,'ACTIVE',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP+($4*INTERVAL '1 month'),FALSE,NULL,CURRENT_TIMESTAMP)
       ON CONFLICT(institution_id) DO UPDATE SET license_id=EXCLUDED.license_id,plan=EXCLUDED.plan,status='ACTIVE',issued_at=CURRENT_TIMESTAMP,
       expires_at=CASE WHEN teqverse_institution_licenses.status IN ('ACTIVE','TRIAL') AND teqverse_institution_licenses.expires_at>CURRENT_TIMESTAMP
         THEN teqverse_institution_licenses.expires_at ELSE CURRENT_TIMESTAMP END+($4*INTERVAL '1 month'),
       is_evaluation=FALSE,source_key_id=NULL,updated_at=CURRENT_TIMESTAMP
       RETURNING institution_id,license_id,plan,status,issued_at,expires_at,is_evaluation,updated_at`,
      [institutionId,licenseId,plan,durationMonths]);
    await client.query(`INSERT INTO developer_audit_events(id,actor_user_id,action,target_type,target_id,details)
      VALUES($1,$2,'INSTITUTION_LICENSE_ACTIVATED','institution_license',$3,$4::jsonb)`,
      [crypto.randomUUID(),actorId,institutionId,JSON.stringify({plan,durationMonths,expiresAt:rows[0].expires_at})]);
    return {...rows[0],institution_name:schools[0].name};
  });
}
async function updateManagedInstitutionLicense(institutionId:string,action:string,actorId:string){
  await ensureLicenseSchema();
  if(!['suspend','revoke','reactivate'].includes(action))throw new Error('Supported actions are suspend, revoke, and reactivate.');
  return db.withTransaction(async(client:any)=>{
    const schools=await client.query("SELECT id FROM institutions WHERE id=$1 AND id NOT IN ('teqverse-platform','inst-teqverse-main') AND UPPER(COALESCE(code,''))<>'TEQVERSE-PLATFORM' FOR UPDATE",[institutionId]);
    if(!schools.length)throw new Error('School institution not found or not eligible for licensing.');
    const status=action==='suspend'?'SUSPENDED':action==='revoke'?'REVOKED':'ACTIVE';
    const condition=action==='reactivate'?"AND status='SUSPENDED' AND (expires_at IS NULL OR expires_at>CURRENT_TIMESTAMP)":'';
    const rows=await client.query(`UPDATE teqverse_institution_licenses SET status=$1,updated_at=CURRENT_TIMESTAMP WHERE institution_id=$2 ${condition}
      RETURNING institution_id,license_id,plan,status,issued_at,expires_at,is_evaluation,updated_at`,[status,institutionId]);
    if(!rows.length)throw new Error(action==='reactivate'?'Only a suspended, unexpired license can be reactivated. Issue a new license to renew an expired or revoked school.':'School license not found.');
    let revokedSessions=0;
    if(action==='suspend'||action==='revoke'){
      const sessions=await client.query('UPDATE user_sessions SET is_revoked=TRUE WHERE institution_id=$1 AND is_revoked=FALSE RETURNING id',[institutionId]);
      revokedSessions=sessions.length;
    }
    await client.query(`INSERT INTO developer_audit_events(id,actor_user_id,action,target_type,target_id,details)
      VALUES($1,$2,$3,'institution_license',$4,$5::jsonb)`,
      [crypto.randomUUID(),actorId,'INSTITUTION_LICENSE_'+action.toUpperCase(),institutionId,JSON.stringify({action,revokedSessions})]);
    return rows[0];
  });
}
router.get('/owner/licenses',requirePlatformOwner,async(_req:AuthenticatedRequest,res:Response)=>{
  try{await ensureLicenseSchema();const licenses=await db.query(
    `SELECT i.id AS institution_id,i.code AS institution_code,i.name AS institution_name,i.email,i.phone,l.license_id,l.plan,l.status,l.issued_at,l.expires_at,l.is_evaluation,l.updated_at,
      CASE WHEN l.expires_at IS NULL THEN NULL ELSE GREATEST(0,CEIL(EXTRACT(EPOCH FROM(l.expires_at-CURRENT_TIMESTAMP))/86400))::int END AS days_remaining
     FROM institutions i LEFT JOIN teqverse_institution_licenses l ON l.institution_id=i.id
     WHERE i.id NOT IN ('teqverse-platform','inst-teqverse-main') AND UPPER(COALESCE(i.code,''))<>'TEQVERSE-PLATFORM' ORDER BY i.name`);
    res.json({success:true,licenses});
  }catch(error:any){res.status(503).json({success:false,error:error?.message||'License directory unavailable.',code:'LICENSE_DIRECTORY_UNAVAILABLE'});}
});
router.post('/owner/licenses/:institutionId/activate',requirePlatformOwner,async(req:AuthenticatedRequest,res:Response)=>{
  try{const license=await issueManagedInstitutionLicense(String(req.params.institutionId),String(req.body?.plan||'').toUpperCase(),Number(req.body?.durationMonths),req.user!.id);res.json({success:true,license});}
  catch(error:any){const message=String(error?.message||'License activation failed.');res.status(/not found|not eligible/i.test(message)?404:400).json({success:false,error:message,code:'LICENSE_ACTIVATION_FAILED'});}
});
router.patch('/owner/licenses/:institutionId/:action',requirePlatformOwner,async(req:AuthenticatedRequest,res:Response)=>{
  try{const license=await updateManagedInstitutionLicense(String(req.params.institutionId),String(req.params.action).toLowerCase(),req.user!.id);res.json({success:true,license});}
  catch(error:any){const message=String(error?.message||'License update failed.');res.status(/not found/i.test(message)?404:400).json({success:false,error:message,code:'LICENSE_STATUS_UPDATE_FAILED'});}
});
router.get('/me/clients/:institutionId/license',requireRole('Developer'),async(req:AuthenticatedRequest,res:Response)=>{
  await requireClientGrant(req,res,async()=>{
    try{await ensureLicenseSchema();const rows=await db.queryWithTenantContext(String(req.params.institutionId),
      `SELECT l.institution_id,l.license_id,l.plan,l.status,l.issued_at,l.expires_at,l.is_evaluation,l.updated_at,i.name AS institution_name
         FROM teqverse_institution_licenses l JOIN institutions i ON i.id=l.institution_id
        WHERE l.institution_id=$1 LIMIT 1`,[req.params.institutionId]);
      res.json({success:true,license:rows[0]||null});
    }catch(error:any){res.status(503).json({success:false,error:error?.message||'License details unavailable.',code:'LICENSE_DETAILS_UNAVAILABLE'});}
  },'client.licenses.manage');
});
router.post('/me/clients/:institutionId/license/activate',requireRole('Developer'),async(req:AuthenticatedRequest,res:Response)=>{
  await requireClientGrant(req,res,async()=>{
    try{const license=await issueManagedInstitutionLicense(String(req.params.institutionId),String(req.body?.plan||'').toUpperCase(),Number(req.body?.durationMonths),req.user!.id);await audit(req.user!.id,'DEVELOPER_CLIENT_LICENSE_ACTIVATED','institution',req.params.institutionId,{plan:license.plan,durationMonths:Number(req.body?.durationMonths)});res.json({success:true,license});}
    catch(error:any){const message=String(error?.message||'License activation failed.');res.status(/not found|not eligible/i.test(message)?404:400).json({success:false,error:message,code:'LICENSE_ACTIVATION_FAILED'});}
  },'client.licenses.manage');
});
router.patch('/me/clients/:institutionId/license/:action',requireRole('Developer'),async(req:AuthenticatedRequest,res:Response)=>{
  await requireClientGrant(req,res,async()=>{
    try{const license=await updateManagedInstitutionLicense(String(req.params.institutionId),String(req.params.action).toLowerCase(),req.user!.id);await audit(req.user!.id,'DEVELOPER_CLIENT_LICENSE_'+String(req.params.action).toUpperCase(),'institution',req.params.institutionId);res.json({success:true,license});}
    catch(error:any){const message=String(error?.message||'License update failed.');res.status(/not found/i.test(message)?404:400).json({success:false,error:message,code:'LICENSE_STATUS_UPDATE_FAILED'});}
  },'client.licenses.manage');
});


/**
 * School registration review queue. Email verification is not approval:
 * only the configured Platform Owner can approve or reject a registration.
 * Review does not create developer_client_grants; workspace access remains
 * independently least-privilege.
 */
router.get('/owner/registrations', requirePlatformOwner, async (_req: AuthenticatedRequest, res: Response) => {
  try {
    const rows = await db.query(
      `SELECT i.id AS institution_id, i.code AS school_code, i.name AS school_name,
              i.email AS school_email, i.phone, i.address, i.city, i.state, i.country,
              i.created_at AS registered_at,
              u.id AS admin_user_id, u.full_name AS contact_name, u.username,
              u.email AS admin_email, u.status AS approval_status, u.is_active,
              u.updated_at AS status_updated_at
         FROM institutions i
         JOIN users u ON u.institution_id = i.id
        WHERE LOWER(COALESCE(u.role,'')) = 'school admin'
          AND i.id NOT IN ('teqverse-platform','inst-teqverse-main')
          AND UPPER(COALESCE(i.code,'')) NOT IN ('TEQVERSE-PLATFORM','TEQVERSE-01')
        ORDER BY CASE WHEN LOWER(COALESCE(u.status,'')) = 'pending developer approval' THEN 0 ELSE 1 END,
                 i.created_at DESC`
    );
    res.json({
      success: true,
      registrations: rows,
      summary: {
        total: rows.length,
        pending: rows.filter((row: any) => String(row.approval_status || '').toLowerCase() === 'pending developer approval').length,
        approved: rows.filter((row: any) => String(row.approval_status || '').toLowerCase() === 'active' && row.is_active === true).length,
        rejected: rows.filter((row: any) => String(row.approval_status || '').toLowerCase() === 'rejected').length
      }
    });
  } catch (error: any) {
    console.error('[Developer Registration Queue]', error?.message || error);
    res.status(503).json({ success: false, error: 'School registration queue is temporarily unavailable.', code: 'REGISTRATION_QUEUE_UNAVAILABLE' });
  }
});

router.post('/owner/registrations/:institutionId/review', requirePlatformOwner, async (req: AuthenticatedRequest, res: Response) => {
  const institutionId = String(req.params.institutionId || '').trim();
  const decision = String(req.body?.decision || '').trim().toLowerCase();
  const reason = String(req.body?.reason || '').trim().slice(0, 2000);
  if (!institutionId || !['approve', 'reject'].includes(decision) || (decision === 'reject' && reason.length < 5)) {
    res.status(400).json({ success: false, error: 'Choose approve or reject; a rejection requires a reason of at least 5 characters.', code: 'INVALID_REGISTRATION_REVIEW' });
    return;
  }
  try {
    const result = await db.withTransaction(async (client: any) => {
      const found = await client.query(
        `SELECT u.id, u.status, u.is_active, i.name
           FROM users u JOIN institutions i ON i.id=u.institution_id
          WHERE u.institution_id=$1 AND LOWER(COALESCE(u.role,''))='school admin'
            AND i.id NOT IN ('teqverse-platform','inst-teqverse-main')
          ORDER BY u.created_at ASC LIMIT 1 FOR UPDATE OF u`,
        [institutionId]
      );
      if (!found.length) return null;
      const current = String(found[0].status || '').toLowerCase();
      if (current === 'pending email verification' || current === 'email delivery failed') {
        throw Object.assign(new Error('The school must verify its email before Developer review.'), { code: 'EMAIL_NOT_VERIFIED' });
      }
      if (current === 'suspended' || current === 'deactivated') {
        throw Object.assign(new Error('Suspended or deactivated registrations cannot be reviewed.'), { code: 'REGISTRATION_BLOCKED' });
      }
      const status = decision === 'approve' ? 'Active' : 'Rejected';
      const updated = await client.query(
        `UPDATE users SET status=$1, is_active=$2, updated_at=CURRENT_TIMESTAMP
          WHERE id=$3 RETURNING id, username, email, status, is_active`,
        [status, decision === 'approve', found[0].id]
      );
      await client.query(
        `INSERT INTO developer_audit_events (id, actor_user_id, action, target_type, target_id, details)
         VALUES ($1,$2,$3,'institution',$4,$5::jsonb)`,
        [crypto.randomUUID(), req.user!.id, decision === 'approve' ? 'SCHOOL_REGISTRATION_APPROVED' : 'SCHOOL_REGISTRATION_REJECTED',
         institutionId, JSON.stringify({ schoolName: found[0].name, reason: reason || null, adminUserId: found[0].id })]
      );
      return updated[0];
    });
    if (!result) {
      res.status(404).json({ success: false, error: 'School registration was not found.', code: 'REGISTRATION_NOT_FOUND' });
      return;
    }
    res.json({ success: true, decision, registration: result, developerGrantCreated: false });
  } catch (error: any) {
    if (error?.code === 'EMAIL_NOT_VERIFIED' || error?.code === 'REGISTRATION_BLOCKED') {
      res.status(409).json({ success: false, error: error.message, code: error.code });
      return;
    }
    console.error('[Developer Registration Review]', error?.message || error);
    res.status(503).json({ success: false, error: 'Registration review could not be saved.', code: 'REGISTRATION_REVIEW_FAILED' });
  }
});

export default router;
