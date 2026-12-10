import { Pool, PoolClient } from 'pg';
import { AsyncLocalStorage } from 'node:async_hooks';
import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';

dotenv.config();

interface TenantDatabaseContext { institutionId: string; }
const tenantDatabaseContext = new AsyncLocalStorage<TenantDatabaseContext>();

export interface DbHealthResult {
  status: 'healthy' | 'degraded' | 'offline';
  engine: 'PostgreSQL' | 'LocalPersistence';
  // End-to-end probe duration, including pool acquisition and database round trip.
  latencyMs: number;
  // Retained for backwards compatibility; this is the pool's total client count.
  connectionCount?: number;
  pool?: {
    totalCount: number;
    idleCount: number;
    waitingCount: number;
  };
  connectionAcquireMs?: number;
  queryMs?: number;
  error?: string;
}

// In-memory / file fallback store for standalone offline desktop or dev mode
interface LocalStoreState {
  institutions: any[];
  users: any[];
  user_sessions: any[];
  roles: any[];
  students: any[];
  staff: any[];
  student_attendance: any[];
  biometric_punches: any[];
  fee_payments: any[];
  exams: any[];
  exam_marks: any[];
  classes: any[];
  audit_logs: any[];
  sync_operations_log: any[];
  sync_conflicts: any[];
  migration_versions: any[];
  vpn_devices: any[];
  whatsapp_messages: any[];
  whatsapp_config?: any;
  hall_tickets: any[];
  certificates: any[];
  staff_replacements: any[];
  assets: any[];
  timetable_slots: any[];
  identity_policies: any[];
  user_audit_events: any[];
  documents: any[];
  virtual_meetings: any[];
  meeting_participants: any[];
  meeting_invites: any[];
  service_requests?: any[];
  request_replies?: any[];
  document_requests?: any[];
  notifications?: any[];
  device_tokens?: any[];
  payroll_records?: any[];
  staff_attendance?: any[];
  staff_leaves?: any[];
  certificate_custody?: any[];
  campus_vouchers?: any[];
  student_schemes?: any[];
  student_issued_items?: any[];
  staff_qualifications?: any[];
  staff_employment_history?: any[];
  [key: string]: any;
}

const BUNDLED_LOCAL_DATA_FILE = path.join(process.cwd(), 'data', 'local-central-db.json');
const LOCAL_DATA_FILE = process.env.VERCEL
  ? path.join('/tmp', 'local-central-db.json')
  : BUNDLED_LOCAL_DATA_FILE;

class DatabaseAdapter {
  private pgPool: Pool | null = null;
  private localState: LocalStoreState | null = null;
  public engine: 'PostgreSQL' | 'LocalPersistence' = 'LocalPersistence';

  constructor(connectionStringOverride?: string, requirePostgres = false) {
    this.init(connectionStringOverride, requirePostgres);
  }

  private init(connectionStringOverride?: string, requirePostgres = false) {
    const dbUrl = String(connectionStringOverride ?? process.env.DATABASE_URL ?? '').trim();
    const mustUsePostgres = requirePostgres ||
      Boolean(process.env.VERCEL) ||
      (process.env.NODE_ENV === 'production' && process.env.ALLOW_LOCAL_FALLBACK !== 'true');
    const isPostgresUrl = /^postgres(?:ql)?:\/\//i.test(dbUrl);
    const isPlaceholderHost = (() => {
      if (!dbUrl || !isPostgresUrl) return false;
      try {
        const host = new URL(dbUrl).hostname.toLowerCase();
        return (
          host === 'ep-sample-neon.region.aws.neon.tech' ||
          host.endsWith('.example.com') ||
          host === 'example.com' ||
          host.includes('sample-neon') ||
          host.includes('your-neon-host') ||
          host.includes('placeholder')
        );
      } catch {
        return false;
      }
    })();

    // Vercel and production deployments must never silently use ephemeral local files as the
    // authoritative database. Offline LocalPersistence remains available to desktop/dev builds.
    if (mustUsePostgres && (!dbUrl || !isPostgresUrl)) {
      throw new Error('DATABASE_URL must be a valid PostgreSQL connection string in production. LocalPersistence fallback is disabled.');
    }

    if (!mustUsePostgres && isPlaceholderHost) {
      console.warn('[DB] Placeholder sample DATABASE_URL detected in non-production development mode; using LocalPersistence.');
    }

    if (dbUrl && isPostgresUrl && (mustUsePostgres || !isPlaceholderHost)) {
      try {
        const useSsl =
          process.env.DB_SSL === 'true' ||
          dbUrl.includes('sslmode=require') ||
          dbUrl.includes('neon.tech');

        // pg-connection-string currently aliases `require` to `verify-full`, but warns
        // that future major versions will use weaker libpq-compatible semantics.
        // Normalize legacy URLs explicitly so TLS verification remains strict and quiet.
        const secureDbUrl = dbUrl.replace(/([?&]sslmode=)(prefer|require|verify-ca)(?=&|$)/i, '$1verify-full');
        this.pgPool = new Pool({
          connectionString: secureDbUrl,
          max: process.env.VERCEL ? 5 : 20,
          idleTimeoutMillis: 60000,
          connectionTimeoutMillis: 12000,
          query_timeout: 15000,
          statement_timeout: 15000,
          keepAlive: true,
          keepAliveInitialDelayMillis: 10000,
          ssl: useSsl ? { rejectUnauthorized: true } : undefined
        });

        // Handle background idle connection drops (e.g. ECONNRESET, ETIMEDOUT, server restart)
        // EventEmitter throws an unhandled 'error' exception if no 'error' listener is registered on Pool.
        this.pgPool.on('error', (err: Error) => {
          console.warn('[DB Pool Background Connection Reset Handled]:', err.message);
        });

        this.engine = 'PostgreSQL';
        // Log only the configured database hostname for deployment diagnostics.
        // Never log the connection string, username, password, or query parameters.
        try {
          const configuredDatabaseHost = new URL(dbUrl).hostname;
          console.log(`[DB] PostgreSQL configured host: ${configuredDatabaseHost}`);
        } catch {
          console.warn('[DB] PostgreSQL configured host could not be parsed.');
        }
        console.log('[DB] Configured PostgreSQL database engine (authoritative cloud pool)');
        return;
      } catch (err) {
        if (mustUsePostgres) {
          throw new Error(`Production PostgreSQL pool initialization failed: ${err instanceof Error ? err.message : 'Unknown error'}`);
        }
        console.warn('[DB Warning] PostgreSQL pool creation failed:', err instanceof Error ? err.message : 'Unknown error');
      }
    }

    // LocalPersistence is intentionally limited to offline desktop and non-production development.
    this.engine = 'LocalPersistence';
    this.loadLocalState();
    console.log('[DB] Initialized LocalPersistence engine (offline desktop/development mode)');
  }

  private loadLocalState(): LocalStoreState {
    if (this.localState) return this.localState;

    try {
      const dataDir = path.dirname(LOCAL_DATA_FILE);
      if (!fs.existsSync(dataDir)) {
        fs.mkdirSync(dataDir, { recursive: true });
      }

      const sourceFile = fs.existsSync(LOCAL_DATA_FILE)
        ? LOCAL_DATA_FILE
        : (fs.existsSync(BUNDLED_LOCAL_DATA_FILE) ? BUNDLED_LOCAL_DATA_FILE : null);

      if (sourceFile) {
        const raw = fs.readFileSync(sourceFile, 'utf-8');
        const parsed = JSON.parse(raw) || {};
        this.localState = {
          institutions: Array.isArray(parsed.institutions) ? parsed.institutions : [],
          users: Array.isArray(parsed.users) ? parsed.users : [],
          user_sessions: Array.isArray(parsed.user_sessions) ? parsed.user_sessions : [],
          roles: Array.isArray(parsed.roles) ? parsed.roles : [],
          students: Array.isArray(parsed.students) ? parsed.students : [],
          staff: Array.isArray(parsed.staff) ? parsed.staff : [],
          student_attendance: Array.isArray(parsed.student_attendance) ? parsed.student_attendance : [],
          biometric_punches: Array.isArray(parsed.biometric_punches) ? parsed.biometric_punches : [],
          fee_payments: Array.isArray(parsed.fee_payments) ? parsed.fee_payments : [],
          exams: Array.isArray(parsed.exams) ? parsed.exams : [],
          exam_marks: Array.isArray(parsed.exam_marks) ? parsed.exam_marks : [],
          classes: Array.isArray(parsed.classes) ? parsed.classes : [],
          audit_logs: Array.isArray(parsed.audit_logs) ? parsed.audit_logs : [],
          sync_operations_log: Array.isArray(parsed.sync_operations_log) ? parsed.sync_operations_log : [],
          sync_conflicts: Array.isArray(parsed.sync_conflicts) ? parsed.sync_conflicts : [],
          migration_versions: Array.isArray(parsed.migration_versions) ? parsed.migration_versions : [],
          vpn_devices: Array.isArray(parsed.vpn_devices) ? parsed.vpn_devices : [],
          whatsapp_messages: Array.isArray(parsed.whatsapp_messages) ? parsed.whatsapp_messages : [],
          whatsapp_config: parsed.whatsapp_config,
          hall_tickets: Array.isArray(parsed.hall_tickets) ? parsed.hall_tickets : [],
          certificates: Array.isArray(parsed.certificates) ? parsed.certificates : [],
          staff_replacements: Array.isArray(parsed.staff_replacements) ? parsed.staff_replacements : [],
          assets: Array.isArray(parsed.assets) ? parsed.assets : [],
          timetable_slots: Array.isArray(parsed.timetable_slots) ? parsed.timetable_slots : [],
          identity_policies: Array.isArray(parsed.identity_policies) ? parsed.identity_policies : [],
          user_audit_events: Array.isArray(parsed.user_audit_events) ? parsed.user_audit_events : [],
          documents: Array.isArray(parsed.documents) ? parsed.documents : [],
          virtual_meetings: Array.isArray(parsed.virtual_meetings) ? parsed.virtual_meetings : [],
          meeting_participants: Array.isArray(parsed.meeting_participants) ? parsed.meeting_participants : [],
          meeting_invites: Array.isArray(parsed.meeting_invites) ? parsed.meeting_invites : [],
          library_books: Array.isArray(parsed.library_books) ? parsed.library_books : [],
          library_circulations: Array.isArray(parsed.library_circulations) ? parsed.library_circulations : [],
          transport_vehicles: Array.isArray(parsed.transport_vehicles) ? parsed.transport_vehicles : [],
          hostel_allocations: Array.isArray(parsed.hostel_allocations) ? parsed.hostel_allocations : [],
          hostel_leaves: Array.isArray(parsed.hostel_leaves) ? parsed.hostel_leaves : [],
          admission_enquiries: Array.isArray(parsed.admission_enquiries) ? parsed.admission_enquiries : [],
          homework_assignments: Array.isArray(parsed.homework_assignments) ? parsed.homework_assignments : [],
          school_events: Array.isArray(parsed.school_events) ? parsed.school_events : []
        };
        return this.localState;
      }
    } catch (e) {
      console.error('[DB] Failed to load local data file:', e);
    }

    this.localState = {
      institutions: [],
      users: [],
      user_sessions: [],
      roles: [],
      students: [],
      staff: [],
      student_attendance: [],
      biometric_punches: [],
      fee_payments: [],
      exams: [],
      exam_marks: [],
      classes: [],
      audit_logs: [],
      sync_operations_log: [],
      sync_conflicts: [],
      migration_versions: [],
      vpn_devices: [],
      whatsapp_messages: [],
      hall_tickets: [],
      certificates: [],
      staff_replacements: [],
      assets: [],
      timetable_slots: [],
      identity_policies: [],
      user_audit_events: [],
      documents: [],
      virtual_meetings: [],
      meeting_participants: [],
      meeting_invites: [],
      library_books: [],
      library_circulations: [],
      transport_vehicles: [],
      hostel_allocations: [],
      hostel_leaves: [],
      admission_enquiries: [],
      homework_assignments: [],
      school_events: []
    };
    this.saveLocalState();
    return this.localState;
  }

  public saveLocalState(): void {
    if (!this.localState) return;
    try {
      const dataDir = path.dirname(LOCAL_DATA_FILE);
      if (!fs.existsSync(dataDir)) {
        fs.mkdirSync(dataDir, { recursive: true });
      }
      const tempFile = `${LOCAL_DATA_FILE}.${Date.now()}.tmp`;
      fs.writeFileSync(tempFile, JSON.stringify(this.localState, null, 2), 'utf-8');
      fs.renameSync(tempFile, LOCAL_DATA_FILE);
    } catch (e) {
      console.error('[DB] Failed to save local state atomically:', e);
    }
  }

  public getLocalState(): LocalStoreState {
    return this.loadLocalState();
  }

  public runWithTenantContext<T>(institutionId: string, callback: () => T): T {
    const tenantId = String(institutionId || '').trim();
    if (!tenantId) throw new Error('A non-empty institutionId is required for tenant database context.');
    return tenantDatabaseContext.run({ institutionId: tenantId }, callback);
  }

  public getCurrentTenantContext(): string | null {
    return tenantDatabaseContext.getStore()?.institutionId || null;
  }

  public async queryWithTenantContext<T = any>(institutionId: string, sql: string, params: any[] = []): Promise<T[]> {
    return this.runWithTenantContext(institutionId, () => this.query<T>(sql, params));
  }

  public async query<T = any>(sql: string, params: any[] = []): Promise<T[]> {
    if (this.engine === 'PostgreSQL' && this.pgPool) {
      const tenantId = tenantDatabaseContext.getStore()?.institutionId;
      try {
        if (tenantId) {
          // A pooled connection is scoped only for this statement. SET LOCAL
          // semantics are provided by set_config(..., true) inside the same
          // transaction; the setting cannot leak to the next pool borrower.
          return await this.withTransaction(async (client: PoolClient) => {
            const result = await client.query(sql, params);
            return result.rows as T[];
          }, tenantId);
        }

        const result = await this.pgPool.query(sql, params);
        return result.rows as T[];
      } catch (err: any) {
        const isConnReset = err && (
          err.code === 'ECONNRESET' ||
          err.code === '57P01' ||
          err.code === '08006' ||
          err.code === '08001' ||
          (typeof err.message === 'string' && (
            err.message.includes('ECONNRESET') ||
            err.message.includes('connection terminated') ||
            err.message.includes('Connection ended unexpectedly')
          ))
        );
        if (isConnReset && !tenantId) {
          console.warn('[DB] Retrying query after connection reset:', err.message);
          try {
            const retryResult = await this.pgPool.query(sql, params);
            return retryResult.rows as T[];
          } catch (retryErr: any) {
            console.error('[DB] PostgreSQL Query Retry Error:', retryErr.message, '\nSQL:', sql);
            throw retryErr;
          }
        }
        console.error('[DB] PostgreSQL Query Error:', err.message, '\nSQL:', sql);
        throw err;
      }
    }

    return this.executeLocalQuery<T>(sql, params);
  }

  private executeLocalQuery<T = any>(sql: string, params: any[]): T[] {
    const state = this.loadLocalState();
    const cleanSql = sql.trim().toLowerCase();

    if (cleanSql.startsWith('select 1') || cleanSql.startsWith('select now()')) {
      return [{ result: 1, now: new Date().toISOString() }] as any;
    }

    // Simple table extract
    for (const key of Object.keys(state) as (keyof LocalStoreState)[]) {
      if (cleanSql.includes(`from ${key}`) || cleanSql.includes(`from "${key}"`)) {
        const collection = state[key] as any[];
        // Strict filtering by institution_id if present
        if (params.length > 0 && typeof params[0] === 'string') {
          const filtered = collection.filter(item => item.institution_id === params[0]);
          return filtered as any;
        }
        return collection as any;
      }
    }

    return [] as T[];
  }

  public withTransaction<T>(
    callback: (client: PoolClient) => Promise<T>,
    institutionId?: string
  ): Promise<T>;
  public withTransaction<T>(
    callback: (client: PoolClient | DatabaseAdapter) => Promise<T>
  ): Promise<T>;
  public async withTransaction<T>(
    callback: (client: any) => Promise<T>,
    institutionId?: string
  ): Promise<T> {
    const effectiveInstitutionId = institutionId ?? tenantDatabaseContext.getStore()?.institutionId;
    if (this.engine === 'PostgreSQL' && this.pgPool) {
      if (effectiveInstitutionId !== undefined && !String(effectiveInstitutionId).trim()) {
        throw new Error('A non-empty institutionId is required for tenant-scoped transactions.');
      }
      const client = await this.pgPool.connect();
      try {
        await client.query('BEGIN');
        if (effectiveInstitutionId !== undefined) {
          await client.query("SELECT set_config('app.institution_id', $1, true)", [String(effectiveInstitutionId)]);
        }
        const res = await callback(client);
        await client.query('COMMIT');
        return res;
      } catch (e) {
        try {
          await client.query('ROLLBACK');
        } catch (rollbackError) {
          console.error('[DB] Transaction rollback failed:', rollbackError);
        }
        throw e;
      } finally {
        client.release();
      }
    }

    if (effectiveInstitutionId !== undefined && institutionId !== undefined) {
      throw new Error('Tenant-scoped PostgreSQL transactions are unavailable in LocalPersistence mode.');
    }
    // Local transactions are synchronous in-memory.
    const snapshot = JSON.stringify(this.localState);
    try {
      const res = await callback(this);
      this.saveLocalState();
      return res;
    } catch (e) {
      if (snapshot) this.localState = JSON.parse(snapshot);
      throw e;
    }
  }

  public async checkHealth(): Promise<DbHealthResult> {
    const start = Date.now();
    let connectionAcquireMs: number | undefined;
    let queryMs: number | undefined;

    const getPoolMetrics = () => this.pgPool ? ({
      totalCount: this.pgPool.totalCount,
      idleCount: this.pgPool.idleCount,
      waitingCount: this.pgPool.waitingCount
    }) : undefined;

    try {
      if (this.engine === 'PostgreSQL' && this.pgPool) {
        // Separate waiting for a pooled connection from the database round trip.
        // This makes the public health probe diagnostic without exposing SQL or credentials.
        const acquireStart = Date.now();
        const client = await this.pgPool.connect();
        connectionAcquireMs = Date.now() - acquireStart;

        try {
          const queryStart = Date.now();
          await client.query('SELECT 1 AS healthcheck');
          queryMs = Date.now() - queryStart;
        } finally {
          client.release();
        }

        return {
          status: 'healthy',
          engine: 'PostgreSQL',
          latencyMs: Date.now() - start,
          // Backwards-compatible field; this is total pool clients, not active queries.
          connectionCount: this.pgPool.totalCount,
          pool: getPoolMetrics(),
          connectionAcquireMs,
          queryMs
        };
      }

      // Local engine
      this.loadLocalState();
      const requirePostgres = Boolean(process.env.VERCEL) || (process.env.NODE_ENV === 'production' && process.env.ALLOW_LOCAL_FALLBACK !== 'true');
      return {
        status: requirePostgres ? 'degraded' : 'healthy',
        engine: 'LocalPersistence',
        latencyMs: Date.now() - start,
        connectionCount: 1,
        ...(requirePostgres ? { error: 'DATABASE_URL not configured — authoritative PostgreSQL required in production' } : {})
      };
    } catch (err: any) {
      return {
        status: 'offline',
        engine: this.engine,
        latencyMs: Date.now() - start,
        ...(this.pgPool ? { connectionCount: this.pgPool.totalCount, pool: getPoolMetrics() } : {}),
        ...(connectionAcquireMs !== undefined ? { connectionAcquireMs } : {}),
        ...(queryMs !== undefined ? { queryMs } : {}),
        error: err.message
      };
    }
  }

  /**
   * Pre-warms a pooled PostgreSQL connection on startup so the first login does not
   * pay TCP/TLS handshake or Neon wake-up latency synchronously.
   */
  public async warmPool(): Promise<{ ok: boolean; latencyMs: number; error?: string; code?: string }> {
    const start = Date.now();
    if (this.engine !== 'PostgreSQL' || !this.pgPool) {
      return { ok: true, latencyMs: Date.now() - start };
    }
    try {
      const client = await this.pgPool.connect();
      try {
        await client.query('SELECT 1 AS pool_warmup');
      } finally {
        client.release();
      }
      return { ok: true, latencyMs: Date.now() - start };
    } catch (err: any) {
      return {
        ok: false,
        latencyMs: Date.now() - start,
        error: err?.message || 'Pool warmup failed',
        code: err?.code ? String(err.code) : undefined
      };
    }
  }

  /**
   * Read-only check verifying core runtime PostgreSQL tables exist using the
   * runtime application connection (never executes DDL or mutates schema).
   */
  public async checkRuntimeSchemaReady(): Promise<{
    ready: boolean;
    missingTables: string[];
    latencyMs: number;
  }> {
    const start = Date.now();
    if (this.engine !== 'PostgreSQL' || !this.pgPool) {
      return { ready: true, missingTables: [], latencyMs: Date.now() - start };
    }
    const rows = await this.query<{
      institutions_tbl: string | null;
      users_tbl: string | null;
      user_sessions_tbl: string | null;
      roles_tbl: string | null;
      students_tbl: string | null;
      staff_tbl: string | null;
      licenses_tbl: string | null;
    }>(`
      SELECT
        to_regclass('public.institutions') AS institutions_tbl,
        to_regclass('public.users') AS users_tbl,
        to_regclass('public.user_sessions') AS user_sessions_tbl,
        to_regclass('public.roles') AS roles_tbl,
        to_regclass('public.students') AS students_tbl,
        to_regclass('public.staff') AS staff_tbl,
        to_regclass('public.teqverse_institution_licenses') AS licenses_tbl
    `);
    const row = rows[0];
    const missingTables: string[] = [];
    if (!row?.institutions_tbl) missingTables.push('institutions');
    if (!row?.users_tbl) missingTables.push('users');
    if (!row?.user_sessions_tbl) missingTables.push('user_sessions');
    if (!row?.roles_tbl) missingTables.push('roles');
    if (!row?.students_tbl) missingTables.push('students');
    if (!row?.staff_tbl) missingTables.push('staff');
    if (!row?.licenses_tbl) missingTables.push('teqverse_institution_licenses');
    return { ready: missingTables.length === 0, missingTables, latencyMs: Date.now() - start };
  }

  public async close(): Promise<void> {
    if (this.pgPool) {
      await this.pgPool.end();
      this.pgPool = null;
      console.log('[DB] PostgreSQL pool closed successfully.');
    }
  }
}

export const db = new DatabaseAdapter();


// The privileged migration pool is created lazily so importing the runtime database
// does not require migration credentials. Production never falls back to DATABASE_URL.
let migrationDatabase: DatabaseAdapter | null = null;

export function getMigrationDb(): DatabaseAdapter {
  if (migrationDatabase) return migrationDatabase;
  const migrationUrl = String(process.env.MIGRATION_DATABASE_URL || '').trim();
  const productionRequiresMigrationUrl =
    Boolean(process.env.VERCEL) ||
    (process.env.NODE_ENV === 'production');

  if (!migrationUrl && productionRequiresMigrationUrl) {
    throw new Error(
      'MIGRATION_DATABASE_URL is required in production for schema migrations. Configure a privileged migration-only PostgreSQL credential; DATABASE_URL is reserved for the restricted application role.'
    );
  }

  // Development/test environments may reuse DATABASE_URL for backwards-compatible
  // local setup. Production intentionally has no such fallback.
  migrationDatabase = migrationUrl ? new DatabaseAdapter(migrationUrl, true) : db;
  return migrationDatabase;
}

export async function closeMigrationDb(): Promise<void> {
  if (migrationDatabase && migrationDatabase !== db) {
    await migrationDatabase.close();
    migrationDatabase = null;
  }
}
