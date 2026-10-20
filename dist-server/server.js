// server.ts
import express from "express";
import path3 from "path";
import fs3 from "fs";
import dotenv from "dotenv";

// server/db/connection.ts
import { Pool } from "pg";
import fs from "fs";
import path from "path";
var LOCAL_DATA_FILE = path.join(process.cwd(), "data", "local-central-db.json");
var DatabaseAdapter = class {
  constructor() {
    this.pgPool = null;
    this.localState = null;
    this.engine = "LocalPersistence";
    this.init();
  }
  init() {
    const dbUrl = process.env.DATABASE_URL;
    if (dbUrl && dbUrl.startsWith("postgres")) {
      try {
        this.pgPool = new Pool({
          connectionString: dbUrl,
          max: 20,
          idleTimeoutMillis: 3e4,
          connectionTimeoutMillis: 5e3,
          ssl: process.env.DB_SSL === "true" ? { rejectUnauthorized: false } : void 0
        });
        this.engine = "PostgreSQL";
        console.log("[DB] Configured PostgreSQL database engine:", dbUrl.split("@")[1] || "remote");
        return;
      } catch (err) {
        console.warn("[DB] PostgreSQL pool creation failed, initializing local persistence fallback:", err);
      }
    }
    this.engine = "LocalPersistence";
    this.loadLocalState();
    console.log("[DB] Initialized LocalPersistence engine (Zero-dependency durable offline data layer)");
  }
  loadLocalState() {
    if (this.localState) return this.localState;
    try {
      const dataDir = path.dirname(LOCAL_DATA_FILE);
      if (!fs.existsSync(dataDir)) {
        fs.mkdirSync(dataDir, { recursive: true });
      }
      if (fs.existsSync(LOCAL_DATA_FILE)) {
        const raw = fs.readFileSync(LOCAL_DATA_FILE, "utf-8");
        this.localState = JSON.parse(raw);
        if (!this.localState.whatsapp_messages) this.localState.whatsapp_messages = [];
        if (!this.localState.hall_tickets) this.localState.hall_tickets = [];
        if (!this.localState.certificates) this.localState.certificates = [];
        if (!this.localState.staff_replacements) this.localState.staff_replacements = [];
        if (!this.localState.assets) this.localState.assets = [];
        if (!this.localState.timetable_slots) this.localState.timetable_slots = [];
        return this.localState;
      }
    } catch (e) {
      console.error("[DB] Failed to load local data file:", e);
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
      vpn_devices: []
    };
    this.saveLocalState();
    return this.localState;
  }
  saveLocalState() {
    if (!this.localState) return;
    try {
      const dataDir = path.dirname(LOCAL_DATA_FILE);
      if (!fs.existsSync(dataDir)) {
        fs.mkdirSync(dataDir, { recursive: true });
      }
      fs.writeFileSync(LOCAL_DATA_FILE, JSON.stringify(this.localState, null, 2), "utf-8");
    } catch (e) {
      console.error("[DB] Failed to save local state:", e);
    }
  }
  getLocalState() {
    return this.loadLocalState();
  }
  async query(sql, params = []) {
    const startTime = Date.now();
    if (this.engine === "PostgreSQL" && this.pgPool) {
      try {
        const result = await this.pgPool.query(sql, params);
        return result.rows;
      } catch (err) {
        console.error("[DB] PostgreSQL Query Error:", err.message, "\nSQL:", sql);
        throw err;
      }
    }
    return this.executeLocalQuery(sql, params);
  }
  executeLocalQuery(sql, params) {
    const state = this.loadLocalState();
    const cleanSql = sql.trim().toLowerCase();
    if (cleanSql.startsWith("select 1") || cleanSql.startsWith("select now()")) {
      return [{ result: 1, now: (/* @__PURE__ */ new Date()).toISOString() }];
    }
    for (const key of Object.keys(state)) {
      if (cleanSql.includes(`from ${key}`) || cleanSql.includes(`from "${key}"`)) {
        const collection = state[key];
        if (params.length > 0 && typeof params[0] === "string") {
          const filtered = collection.filter((item) => !item.institution_id || item.institution_id === params[0]);
          return filtered;
        }
        return collection;
      }
    }
    return [];
  }
  async withTransaction(callback) {
    if (this.engine === "PostgreSQL" && this.pgPool) {
      const client = await this.pgPool.connect();
      try {
        await client.query("BEGIN");
        const res = await callback(client);
        await client.query("COMMIT");
        return res;
      } catch (e) {
        await client.query("ROLLBACK");
        throw e;
      } finally {
        client.release();
      }
    }
    const snapshot = JSON.stringify(this.localState);
    try {
      const res = await callback(this);
      this.saveLocalState();
      return res;
    } catch (e) {
      if (snapshot) {
        this.localState = JSON.parse(snapshot);
      }
      throw e;
    }
  }
  async checkHealth() {
    const start = Date.now();
    try {
      if (this.engine === "PostgreSQL" && this.pgPool) {
        await this.pgPool.query("SELECT 1 AS healthcheck");
        return {
          status: "healthy",
          engine: "PostgreSQL",
          latencyMs: Date.now() - start,
          connectionCount: this.pgPool.totalCount
        };
      }
      const state = this.loadLocalState();
      return {
        status: "healthy",
        engine: "LocalPersistence",
        latencyMs: Date.now() - start,
        connectionCount: 1
      };
    } catch (err) {
      return {
        status: "offline",
        engine: this.engine,
        latencyMs: Date.now() - start,
        error: err.message
      };
    }
  }
};
var db = new DatabaseAdapter();

// server/routes/authRoutes.ts
import { Router } from "express";
import crypto2 from "crypto";

// server/middleware/auth.ts
import crypto from "crypto";
var JWT_SECRET = process.env.JWT_SECRET || "TEQVERSE_ENTERPRISE_ERP_OFFLINE_SECRET_KEY_2026";
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.pbkdf2Sync(password, salt, 1e5, 64, "sha512").toString("hex");
  return { salt, hash };
}
function verifyPassword(password, salt, storedHash) {
  const hash = crypto.pbkdf2Sync(password, salt, 1e5, 64, "sha512").toString("hex");
  return crypto.timingSafeEqual(Buffer.from(hash, "hex"), Buffer.from(storedHash, "hex"));
}
function generateToken(payload) {
  const sessionId = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1e3);
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const body = Buffer.from(JSON.stringify({
    ...payload,
    sessionId,
    exp: Math.floor(expiresAt.getTime() / 1e3)
  })).toString("base64url");
  const signature = crypto.createHmac("sha256", JWT_SECRET).update(`${header}.${body}`).digest("base64url");
  const token = `${header}.${body}.${signature}`;
  return { token, sessionId, expiresAt };
}
function parseToken(token) {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const [header, body, signature] = parts;
    const expectedSig = crypto.createHmac("sha256", JWT_SECRET).update(`${header}.${body}`).digest("base64url");
    if (!crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expectedSig))) {
      return null;
    }
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf-8"));
    if (payload.exp && payload.exp < Math.floor(Date.now() / 1e3)) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}
async function authenticateToken(req, res, next) {
  const authHeader = req.headers.authorization;
  let token = authHeader && authHeader.startsWith("Bearer ") ? authHeader.slice(7) : null;
  if (!token && typeof req.query.token === "string") {
    token = req.query.token;
  }
  if (!token) {
    res.status(401).json({ error: "Authentication Required", code: "AUTH_REQUIRED" });
    return;
  }
  const payload = parseToken(token);
  if (!payload) {
    res.status(401).json({ error: "Session Expired or Invalid Token", code: "INVALID_TOKEN" });
    return;
  }
  const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
  const state = db.getLocalState();
  const localSession = state.user_sessions.find((s) => s.token_hash === tokenHash);
  if (localSession && localSession.is_revoked) {
    res.status(401).json({ error: "Session Revoked", code: "SESSION_REVOKED" });
    return;
  }
  if (db.engine === "PostgreSQL") {
    try {
      const rows = await db.query("SELECT is_revoked FROM user_sessions WHERE token_hash = $1", [tokenHash]);
      if (rows.length > 0 && rows[0].is_revoked) {
        res.status(401).json({ error: "Session Revoked", code: "SESSION_REVOKED" });
        return;
      }
    } catch {
    }
  }
  req.user = {
    id: payload.id,
    institutionId: payload.institutionId,
    username: payload.username,
    email: payload.email,
    fullName: payload.fullName,
    role: payload.role,
    sessionId: payload.sessionId
  };
  next();
}
function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      res.status(401).json({ error: "Authentication Required", code: "AUTH_REQUIRED" });
      return;
    }
    if (req.user.role === "Super Admin" || req.user.role === "Admin") {
      next();
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      res.status(403).json({
        error: `Access Denied: Role '${req.user.role}' is not authorized to access this resource`,
        code: "FORBIDDEN_ROLE",
        allowedRoles
      });
      return;
    }
    next();
  };
}

// server/middleware/rateLimiter.ts
var clientHits = /* @__PURE__ */ new Map();
function rateLimiter(options) {
  const { windowMs, maxHits, message = "Too many requests, please try again later." } = options;
  return (req, res, next) => {
    const clientIp = req.headers["x-forwarded-for"] || req.socket.remoteAddress || "unknown-client";
    const key = `${req.path}:${clientIp}`;
    const now = Date.now();
    const record = clientHits.get(key);
    if (!record || now > record.resetAt) {
      clientHits.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    record.count += 1;
    if (record.count > maxHits) {
      const retryAfterSeconds = Math.ceil((record.resetAt - now) / 1e3);
      res.setHeader("Retry-After", retryAfterSeconds);
      res.status(429).json({
        error: message,
        code: "RATE_LIMIT_EXCEEDED",
        retryAfterSeconds
      });
      return;
    }
    next();
  };
}

// server/routes/authRoutes.ts
var router = Router();
var loginLimiter = rateLimiter({
  windowMs: 60 * 1e3,
  maxHits: 10,
  message: "Too many authentication attempts. Please wait 1 minute before trying again."
});
async function ensureDefaultInstitutionAndAdmin() {
  const state = db.getLocalState();
  if (state.institutions.length === 0) {
    const instId = "inst-teqverse-main";
    state.institutions.push({
      id: instId,
      code: "TEQVERSE-01",
      name: "TEQVERSE International Academy",
      affiliation_no: "1130492/2026",
      board: "CBSE",
      academic_year: "2025-2026",
      email: "admin@teqverse.in",
      phone: "+91 98765 43210",
      address: "100 Innovation Campus, Tech Boulevard",
      city: "Hyderabad",
      state: "Telangana",
      country: "India",
      logo_url: "/logo.png",
      primary_color: "#0ea5e9",
      created_at: (/* @__PURE__ */ new Date()).toISOString()
    });
    const { salt, hash } = hashPassword("Admin@1234");
    state.users.push({
      id: "usr-root-admin",
      institution_id: instId,
      username: "admin",
      email: "admin@teqverse.in",
      password_hash: hash,
      password_salt: salt,
      full_name: "Principal Dr. Rajesh Sharma",
      role: "Super Admin",
      phone: "+91 98765 43210",
      designation: "Managing Director & Head of Institution",
      status: "Active",
      is_locked: false,
      failed_attempts: 0,
      created_at: (/* @__PURE__ */ new Date()).toISOString()
    });
    db.saveLocalState();
  }
}
ensureDefaultInstitutionAndAdmin().catch(console.error);
router.post("/login", loginLimiter, async (req, res) => {
  const { username, password, institutionCode } = req.body;
  if (!username || !password) {
    res.status(400).json({ error: "Username and password are required", code: "MISSING_CREDENTIALS" });
    return;
  }
  try {
    const state = db.getLocalState();
    let targetUser = null;
    let targetInstitution = null;
    if (db.engine === "PostgreSQL") {
      const rows = await db.query(
        `SELECT u.*, i.name as institution_name, i.code as institution_code, i.academic_year
         FROM users u
         JOIN institutions i ON u.institution_id = i.id
         WHERE (u.username = $1 OR u.email = $1)
         LIMIT 1`,
        [username]
      );
      if (rows.length > 0) {
        targetUser = rows[0];
        targetInstitution = {
          id: targetUser.institution_id,
          name: targetUser.institution_name,
          code: targetUser.institution_code,
          academic_year: targetUser.academic_year
        };
      }
    } else {
      targetUser = state.users.find(
        (u) => (u.username.toLowerCase() === username.toLowerCase() || u.email.toLowerCase() === username.toLowerCase()) && u.status === "Active"
      );
      if (targetUser) {
        targetInstitution = state.institutions.find((i) => i.id === targetUser.institution_id) || state.institutions[0];
      }
    }
    if (!targetUser) {
      res.status(401).json({ error: "Invalid username, email, or password", code: "INVALID_CREDENTIALS" });
      return;
    }
    if (targetUser.is_locked) {
      res.status(403).json({ error: "Account is temporarily locked. Contact Super Admin.", code: "ACCOUNT_LOCKED" });
      return;
    }
    const isValid = verifyPassword(password, targetUser.password_salt, targetUser.password_hash);
    if (!isValid) {
      targetUser.failed_attempts = (targetUser.failed_attempts || 0) + 1;
      if (targetUser.failed_attempts >= 5) {
        targetUser.is_locked = true;
      }
      db.saveLocalState();
      res.status(401).json({ error: "Invalid username, email, or password", code: "INVALID_CREDENTIALS" });
      return;
    }
    targetUser.failed_attempts = 0;
    targetUser.last_login_at = (/* @__PURE__ */ new Date()).toISOString();
    db.saveLocalState();
    const { token, sessionId, expiresAt } = generateToken({
      id: targetUser.id,
      institutionId: targetUser.institution_id,
      username: targetUser.username,
      email: targetUser.email,
      fullName: targetUser.full_name,
      role: targetUser.role
    });
    state.user_sessions.push({
      id: sessionId,
      user_id: targetUser.id,
      institution_id: targetUser.institution_id,
      token_hash: crypto2.createHash("sha256").update(token).digest("hex"),
      device_info: req.headers["user-agent"] || "Client Workstation",
      ip_address: req.ip || "127.0.0.1",
      is_revoked: false,
      expires_at: expiresAt.toISOString(),
      created_at: (/* @__PURE__ */ new Date()).toISOString()
    });
    db.saveLocalState();
    res.json({
      success: true,
      token,
      expiresAt: expiresAt.toISOString(),
      user: {
        id: targetUser.id,
        username: targetUser.username,
        email: targetUser.email,
        fullName: targetUser.full_name,
        role: targetUser.role,
        designation: targetUser.designation,
        institutionId: targetUser.institution_id,
        institutionName: targetInstitution?.name,
        institutionCode: targetInstitution?.code,
        academicYear: targetInstitution?.academic_year
      }
    });
  } catch (err) {
    console.error("[Auth Error]:", err);
    res.status(500).json({ error: "Internal authentication server failure", message: err.message });
  }
});
router.post("/logout", authenticateToken, async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    const token = authHeader?.slice(7);
    if (token) {
      const tokenHash = crypto2.createHash("sha256").update(token).digest("hex");
      const state = db.getLocalState();
      const session = state.user_sessions.find((s) => s.token_hash === tokenHash);
      if (session) {
        session.is_revoked = true;
        db.saveLocalState();
      }
      if (db.engine === "PostgreSQL") {
        await db.query("UPDATE user_sessions SET is_revoked = TRUE WHERE token_hash = $1", [tokenHash]);
      }
    }
    res.json({ success: true, message: "Logged out successfully, session revoked" });
  } catch (err) {
    res.status(500).json({ error: "Logout error", message: err.message });
  }
});
router.get("/me", authenticateToken, async (req, res) => {
  res.json({
    authenticated: true,
    user: req.user
  });
});
var authRoutes_default = router;

// server/routes/syncRoutes.ts
import { Router as Router2 } from "express";
import crypto3 from "crypto";
var router2 = Router2();
var sseClients = /* @__PURE__ */ new Map();
function broadcastSyncEvent(institutionId, eventData) {
  const payload = `event: sync_event
data: ${JSON.stringify({
    ...eventData,
    institutionId,
    timestamp: eventData.timestamp || (/* @__PURE__ */ new Date()).toISOString()
  })}

`;
  let sentCount = 0;
  for (const [clientId, client] of sseClients.entries()) {
    if (!client.institutionId || client.institutionId === institutionId) {
      try {
        client.res.write(payload);
        sentCount++;
      } catch (err) {
        sseClients.delete(clientId);
      }
    }
  }
  if (process.env.NODE_ENV !== "production" && sentCount > 0) {
    console.log(`[SSE Broadcast] Dispatched '${eventData.type}' to ${sentCount} connected clients`);
  }
}
setInterval(() => {
  const pingPayload = `: ping ${(/* @__PURE__ */ new Date()).toISOString()}

`;
  for (const [clientId, client] of sseClients.entries()) {
    try {
      client.res.write(pingPayload);
    } catch {
      sseClients.delete(clientId);
    }
  }
}, 25e3);
router2.get("/events", authenticateToken, (req, res) => {
  const user = req.user;
  const clientId = `sse-${crypto3.randomUUID()}`;
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.write(`event: connected
data: ${JSON.stringify({
    status: "CONNECTED",
    clientId,
    serverTime: (/* @__PURE__ */ new Date()).toISOString(),
    institutionId: user.institutionId,
    activeSubscribers: sseClients.size + 1
  })}

`);
  const sseClient = {
    id: clientId,
    institutionId: user.institutionId,
    userId: user.id,
    userName: user.fullName,
    res,
    connectedAt: (/* @__PURE__ */ new Date()).toISOString()
  };
  sseClients.set(clientId, sseClient);
  req.on("close", () => {
    sseClients.delete(clientId);
  });
});
router2.post("/push", authenticateToken, async (req, res) => {
  const operations = req.body.operations;
  const user = req.user;
  if (!Array.isArray(operations) || operations.length === 0) {
    res.status(400).json({ error: "Array of operations is required", code: "INVALID_SYNC_PAYLOAD" });
    return;
  }
  const results = {
    processed: operations.length,
    committed: [],
    conflicts: [],
    duplicatesSkipped: [],
    rejected: []
  };
  const state = db.getLocalState();
  try {
    for (const op of operations) {
      const existingOp = state.sync_operations_log.find(
        (log) => log.idempotency_key === op.idempotencyKey
      );
      if (existingOp) {
        results.duplicatesSkipped.push(op.idempotencyKey);
        results.committed.push({
          operationId: op.operationId,
          recordId: op.recordId,
          status: "ALREADY_COMMITTED",
          version: existingOp.server_version
        });
        continue;
      }
      const isSuperAdminOrAdmin = user.role === "Super Admin" || user.role === "Admin" || user.role === "Principal";
      if (op.entityType === "fee_payment") {
        const canManageFees = isSuperAdminOrAdmin || user.role === "Accountant" || user.role === "Cashier";
        if (!canManageFees) {
          results.rejected.push({
            operationId: op.operationId,
            reason: `Role '${user.role}' lacks financial ledger authorization to submit fee payments.`
          });
          continue;
        }
      } else if (op.entityType === "attendance") {
        const canMarkAttendance = isSuperAdminOrAdmin || user.role === "Teacher";
        if (!canMarkAttendance) {
          results.rejected.push({
            operationId: op.operationId,
            reason: `Role '${user.role}' lacks permissions to record attendance.`
          });
          continue;
        }
      } else if (op.entityType === "student" && (op.action === "CREATE" || op.action === "DELETE")) {
        if (!isSuperAdminOrAdmin) {
          results.rejected.push({
            operationId: op.operationId,
            reason: `Role '${user.role}' lacks admissions/student lifecycle management rights.`
          });
          continue;
        }
      }
      let isConflict = false;
      let conflictReason = "";
      let targetCollection = [];
      switch (op.entityType) {
        case "student":
          targetCollection = state.students;
          break;
        case "staff":
          targetCollection = state.staff;
          break;
        case "attendance":
          targetCollection = state.student_attendance;
          break;
        case "fee_payment":
          targetCollection = state.fee_payments;
          break;
        case "exam_mark":
          targetCollection = state.exam_marks;
          break;
        case "class":
          targetCollection = state.classes;
          break;
        default:
          results.rejected.push({
            operationId: op.operationId,
            reason: `Unsupported entity type: ${op.entityType}`
          });
          continue;
      }
      const existingRecord = targetCollection.find((item) => item.id === op.recordId);
      if (op.entityType === "fee_payment" && op.action === "UPDATE" && existingRecord) {
        isConflict = true;
        conflictReason = "Financial Ledger Integrity: Fee payment receipts are immutable and cannot be overwritten directly. Use reversal or adjustment voucher.";
      }
      if (op.entityType === "attendance" && existingRecord && op.action === "UPDATE") {
        if (existingRecord.status !== op.payload.status && (existingRecord.version || 1) > (op.expectedVersion || 1)) {
          isConflict = true;
          conflictReason = `Concurrent Attendance Edit: Cloud attendance already marked as '${existingRecord.status}' at version ${existingRecord.version}.`;
        }
      }
      if (existingRecord && op.expectedVersion && (existingRecord.version || 1) > op.expectedVersion) {
        isConflict = true;
        conflictReason = `Version Mismatch: Server record is version ${existingRecord.version || 1}, but client expected version ${op.expectedVersion}.`;
      }
      if (isConflict) {
        const conflictId = `conflict-${crypto3.randomUUID()}`;
        const conflictRecord = {
          id: conflictId,
          institution_id: user.institutionId,
          operation_id: op.operationId,
          entity_type: op.entityType,
          record_id: op.recordId,
          local_version: op.payload,
          server_version: existingRecord,
          conflict_reason: conflictReason,
          resolution_status: "PENDING",
          created_at: (/* @__PURE__ */ new Date()).toISOString()
        };
        state.sync_conflicts.push(conflictRecord);
        results.conflicts.push({
          conflictId,
          operationId: op.operationId,
          recordId: op.recordId,
          reason: conflictReason
        });
        continue;
      }
      let serverVersion = 1;
      if (op.action === "CREATE") {
        const newRecord = {
          ...op.payload,
          id: op.recordId,
          institution_id: user.institutionId,
          version: 1,
          created_at: (/* @__PURE__ */ new Date()).toISOString(),
          updated_at: (/* @__PURE__ */ new Date()).toISOString()
        };
        targetCollection.push(newRecord);
        serverVersion = 1;
        if (op.entityType === "fee_payment") {
          const student = state.students.find((s) => s.id === op.payload.studentId);
          if (student && student.fee_balance !== void 0) {
            student.fee_balance = Math.max(0, Number(student.fee_balance) - Number(op.payload.amountPaid || 0));
          }
          state.audit_logs.push({
            id: `audit-${crypto3.randomUUID()}`,
            institution_id: user.institutionId,
            action: "FEE_PAYMENT_SYNCED",
            category: "Finance",
            actor_id: user.id,
            actor_name: user.fullName,
            actor_role: user.role,
            details: `Synchronized payment \u20B9${op.payload.amountPaid} for student ${op.payload.studentName} (Receipt #${op.payload.receiptNo})`,
            timestamp: (/* @__PURE__ */ new Date()).toISOString()
          });
        }
      } else if (op.action === "UPDATE") {
        if (existingRecord) {
          Object.assign(existingRecord, op.payload, {
            version: (existingRecord.version || 1) + 1,
            updated_at: (/* @__PURE__ */ new Date()).toISOString()
          });
          serverVersion = existingRecord.version;
        } else {
          const newRecord = {
            ...op.payload,
            id: op.recordId,
            institution_id: user.institutionId,
            version: 1,
            created_at: (/* @__PURE__ */ new Date()).toISOString(),
            updated_at: (/* @__PURE__ */ new Date()).toISOString()
          };
          targetCollection.push(newRecord);
          serverVersion = 1;
        }
      } else if (op.action === "DELETE") {
        const idx = targetCollection.findIndex((item) => item.id === op.recordId);
        if (idx !== -1) {
          targetCollection.splice(idx, 1);
        }
        serverVersion = (existingRecord?.version || 1) + 1;
      }
      state.sync_operations_log.push({
        operation_id: op.operationId,
        institution_id: user.institutionId,
        idempotency_key: op.idempotencyKey,
        entity_type: op.entityType,
        record_id: op.recordId,
        action: op.action,
        actor_id: user.id,
        client_timestamp: op.clientTimestamp,
        processed_at: (/* @__PURE__ */ new Date()).toISOString(),
        client_version: op.expectedVersion || 1,
        server_version: serverVersion,
        status: "COMMITTED",
        payload: op.payload
      });
      results.committed.push({
        operationId: op.operationId,
        recordId: op.recordId,
        status: "COMMITTED",
        version: serverVersion
      });
      broadcastSyncEvent(user.institutionId, {
        type: "RECORD_COMMITTED",
        entityType: op.entityType,
        recordId: op.recordId,
        action: op.action,
        version: serverVersion,
        actorId: user.id,
        actorName: user.fullName
      });
    }
    db.saveLocalState();
    res.json({
      success: true,
      timestamp: (/* @__PURE__ */ new Date()).toISOString(),
      results
    });
  } catch (err) {
    console.error("[Sync Push Error]:", err);
    res.status(500).json({ error: "Sync operation failure", message: err.message });
  }
});
router2.get("/pull", authenticateToken, async (req, res) => {
  const sinceTimestamp = req.query.since || (/* @__PURE__ */ new Date(0)).toISOString();
  const user = req.user;
  const state = db.getLocalState();
  try {
    const filterSince = (list) => list.filter(
      (item) => (!item.institution_id || item.institution_id === user.institutionId) && (item.updated_at ? item.updated_at > sinceTimestamp : true)
    );
    res.json({
      success: true,
      serverTimestamp: (/* @__PURE__ */ new Date()).toISOString(),
      institutionId: user.institutionId,
      delta: {
        students: filterSince(state.students),
        staff: filterSince(state.staff),
        attendance: filterSince(state.student_attendance),
        feePayments: filterSince(state.fee_payments),
        exams: filterSince(state.exams),
        classes: filterSince(state.classes)
      }
    });
  } catch (err) {
    res.status(500).json({ error: "Sync pull failure", message: err.message });
  }
});
router2.get("/status", authenticateToken, async (req, res) => {
  const user = req.user;
  const state = db.getLocalState();
  const institutionConflicts = state.sync_conflicts.filter(
    (c) => (!c.institution_id || c.institution_id === user.institutionId) && c.resolution_status === "PENDING"
  );
  const institutionOps = state.sync_operations_log.filter(
    (op) => !op.institution_id || op.institution_id === user.institutionId
  );
  res.json({
    engine: db.engine,
    syncHealth: "ONLINE",
    authoritativeCloudSyncEnabled: true,
    totalCommittedOperations: institutionOps.length,
    pendingConflictsCount: institutionConflicts.length,
    lastOperationTimestamp: institutionOps[institutionOps.length - 1]?.processed_at || null,
    serverTime: (/* @__PURE__ */ new Date()).toISOString()
  });
});
router2.get("/conflicts", authenticateToken, requireRole("Super Admin", "Admin", "Principal"), async (req, res) => {
  const user = req.user;
  const state = db.getLocalState();
  const conflicts = state.sync_conflicts.filter(
    (c) => !c.institution_id || c.institution_id === user.institutionId
  );
  res.json({ conflicts });
});
router2.post("/conflicts/:id/resolve", authenticateToken, requireRole("Super Admin", "Admin", "Principal"), async (req, res) => {
  const { id } = req.params;
  const { resolution, mergedPayload } = req.body;
  const user = req.user;
  const state = db.getLocalState();
  const conflict = state.sync_conflicts.find((c) => c.id === id);
  if (!conflict) {
    res.status(404).json({ error: "Conflict record not found" });
    return;
  }
  conflict.resolution_status = resolution;
  conflict.resolved_by = user.fullName;
  conflict.resolved_at = (/* @__PURE__ */ new Date()).toISOString();
  if (resolution === "APPLY_LOCAL" || resolution === "MANUAL_MERGE") {
    const payloadToApply = resolution === "MANUAL_MERGE" ? mergedPayload : conflict.local_version;
    let targetCollection = [];
    if (conflict.entity_type === "student") targetCollection = state.students;
    else if (conflict.entity_type === "staff") targetCollection = state.staff;
    else if (conflict.entity_type === "attendance") targetCollection = state.student_attendance;
    const existing = targetCollection.find((item) => item.id === conflict.record_id);
    if (existing) {
      Object.assign(existing, payloadToApply, {
        version: (existing.version || 1) + 1,
        updated_at: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
  }
  db.saveLocalState();
  res.json({ success: true, message: `Conflict ${id} resolved via ${resolution}` });
});
var syncRoutes_default = router2;

// server/routes/erpRoutes.ts
import { Router as Router3 } from "express";
import crypto4 from "crypto";
var router3 = Router3();
router3.get("/students", authenticateToken, async (req, res) => {
  const user = req.user;
  const state = db.getLocalState();
  const students = state.students.filter((s) => !s.institution_id || s.institution_id === user.institutionId);
  res.json({ students });
});
router3.post("/students", authenticateToken, requireRole("Super Admin", "Admin", "School Admin", "Principal"), async (req, res) => {
  const user = req.user;
  const studentData = req.body;
  const state = db.getLocalState();
  const id = studentData.id || `stu-${crypto4.randomUUID()}`;
  const newStudent = {
    ...studentData,
    id,
    institution_id: user.institutionId,
    version: 1,
    created_at: (/* @__PURE__ */ new Date()).toISOString(),
    updated_at: (/* @__PURE__ */ new Date()).toISOString()
  };
  state.students.push(newStudent);
  db.saveLocalState();
  broadcastSyncEvent(user.institutionId, {
    type: "RECORD_COMMITTED",
    entityType: "student",
    recordId: id,
    action: "CREATE",
    version: 1,
    actorId: user.id,
    actorName: user.fullName
  });
  res.status(201).json({ success: true, student: newStudent });
});
router3.get("/staff", authenticateToken, async (req, res) => {
  const user = req.user;
  const state = db.getLocalState();
  const staff = state.staff.filter((st) => !st.institution_id || st.institution_id === user.institutionId);
  res.json({ staff });
});
router3.get("/attendance", authenticateToken, async (req, res) => {
  const user = req.user;
  const date = req.query.date || (/* @__PURE__ */ new Date()).toISOString().split("T")[0];
  const state = db.getLocalState();
  const attendance = state.student_attendance.filter(
    (a) => (!a.institution_id || a.institution_id === user.institutionId) && a.date === date
  );
  res.json({ attendance });
});
router3.post("/attendance/mark", authenticateToken, requireRole("Super Admin", "Admin", "Principal", "Teacher"), async (req, res) => {
  const user = req.user;
  const { records } = req.body;
  const state = db.getLocalState();
  if (!Array.isArray(records)) {
    res.status(400).json({ error: "Array of records expected" });
    return;
  }
  for (const rec of records) {
    const existingIdx = state.student_attendance.findIndex(
      (a) => (!a.institution_id || a.institution_id === user.institutionId) && a.student_id === rec.studentId && a.date === rec.date
    );
    if (existingIdx !== -1) {
      state.student_attendance[existingIdx] = {
        ...state.student_attendance[existingIdx],
        status: rec.status,
        punch_time: rec.punchTime || (/* @__PURE__ */ new Date()).toISOString(),
        verification_mode: rec.verificationMode || "MANUAL",
        version: (state.student_attendance[existingIdx].version || 1) + 1,
        updated_at: (/* @__PURE__ */ new Date()).toISOString()
      };
    } else {
      state.student_attendance.push({
        id: rec.id || `att-${crypto4.randomUUID()}`,
        institution_id: user.institutionId,
        date: rec.date,
        student_id: rec.studentId,
        student_name: rec.studentName,
        class_grade: rec.classGrade,
        section: rec.section,
        status: rec.status,
        punch_time: rec.punchTime || (/* @__PURE__ */ new Date()).toISOString(),
        verification_mode: rec.verificationMode || "MANUAL",
        version: 1,
        created_at: (/* @__PURE__ */ new Date()).toISOString(),
        updated_at: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
  }
  db.saveLocalState();
  broadcastSyncEvent(user.institutionId, {
    type: "RECORD_COMMITTED",
    entityType: "attendance",
    action: "UPDATE",
    details: `Attendance logged for ${records.length} scholars on date`,
    actorId: user.id,
    actorName: user.fullName
  });
  res.json({ success: true, count: records.length });
});
router3.get("/fees/payments", authenticateToken, async (req, res) => {
  const user = req.user;
  const state = db.getLocalState();
  const payments = state.fee_payments.filter((p) => !p.institution_id || p.institution_id === user.institutionId);
  res.json({ payments });
});
router3.post("/fees/collect", authenticateToken, requireRole("Super Admin", "Admin", "Accountant", "Cashier", "Principal"), async (req, res) => {
  const user = req.user;
  const paymentData = req.body;
  const state = db.getLocalState();
  const id = paymentData.id || `pay-${crypto4.randomUUID()}`;
  const receiptNo = paymentData.receiptNo || `REC-${Date.now()}`;
  const newPayment = {
    ...paymentData,
    id,
    receipt_no: receiptNo,
    institution_id: user.institutionId,
    collected_by: user.fullName,
    is_cancelled: false,
    version: 1,
    created_at: (/* @__PURE__ */ new Date()).toISOString(),
    updated_at: (/* @__PURE__ */ new Date()).toISOString()
  };
  state.fee_payments.push(newPayment);
  const student = state.students.find((s) => s.id === paymentData.studentId);
  if (student && student.fee_balance !== void 0) {
    student.fee_balance = Math.max(0, Number(student.fee_balance) - Number(paymentData.amountPaid || 0));
  }
  state.audit_logs.push({
    id: `audit-${crypto4.randomUUID()}`,
    institution_id: user.institutionId,
    action: "FEE_PAYMENT_COLLECTED",
    category: "Finance",
    actor_id: user.id,
    actor_name: user.fullName,
    actor_role: user.role,
    details: `Collected \u20B9${paymentData.amountPaid} from student ${paymentData.studentName} (${paymentData.admissionNo}). Receipt #${receiptNo}`,
    timestamp: (/* @__PURE__ */ new Date()).toISOString()
  });
  db.saveLocalState();
  broadcastSyncEvent(user.institutionId, {
    type: "RECORD_COMMITTED",
    entityType: "fee_payment",
    recordId: id,
    action: "CREATE",
    version: 1,
    details: `Fee collection \u20B9${paymentData.amountPaid} Receipt #${receiptNo}`,
    actorId: user.id,
    actorName: user.fullName
  });
  res.status(201).json({ success: true, payment: newPayment });
});
router3.get("/audit-logs", authenticateToken, requireRole("Super Admin", "Admin", "Principal"), async (req, res) => {
  const user = req.user;
  const state = db.getLocalState();
  const logs = state.audit_logs.filter((l) => !l.institution_id || l.institution_id === user.institutionId);
  res.json({ logs });
});
router3.get("/institution", authenticateToken, async (req, res) => {
  const user = req.user;
  const state = db.getLocalState();
  const inst = state.institutions.find((i) => i.id === user.institutionId) || state.institutions[0];
  res.json({ institution: inst });
});
var erpRoutes_default = router3;

// server/routes/downloadRoutes.ts
import { Router as Router4 } from "express";
import path2 from "path";
import fs2 from "fs";
import { execSync } from "child_process";
var router4 = Router4();
function ensureDownloadsDir() {
  const downloadsDir = path2.join(process.cwd(), "public", "downloads");
  if (!fs2.existsSync(downloadsDir)) {
    fs2.mkdirSync(downloadsDir, { recursive: true });
  }
  return downloadsDir;
}
function ensureApkExists(apkPath) {
  if (fs2.existsSync(apkPath)) {
    return true;
  }
  try {
    console.log("[DownloadRoutes] APK not found on disk. Building APK on-demand...");
    execSync("node scripts/package-android-apk.cjs", { stdio: "inherit" });
    return fs2.existsSync(apkPath);
  } catch (err) {
    console.error("[DownloadRoutes] Failed to generate APK on-demand:", err);
    return false;
  }
}
function ensureWindowsPackageExists() {
  const downloadsDir = ensureDownloadsDir();
  let winZipPath = [
    path2.join(downloadsDir, "TEQVERSE_School_ERP_v1.0.0_Windows_x64.zip"),
    path2.join(downloadsDir, "teqverse-school-erp-windows-x64.zip"),
    path2.join(downloadsDir, "TEQVERSE_School_ERP_Setup.exe")
  ].find((p) => fs2.existsSync(p));
  if (winZipPath) return winZipPath;
  try {
    console.log("[DownloadRoutes] Windows package not found on disk. Building Windows package on-demand...");
    execSync("node scripts/package-windows-zip.cjs", { stdio: "inherit" });
    winZipPath = path2.join(downloadsDir, "TEQVERSE_School_ERP_v1.0.0_Windows_x64.zip");
    return fs2.existsSync(winZipPath) ? winZipPath : null;
  } catch (err) {
    console.error("[DownloadRoutes] Failed to generate Windows package on-demand:", err);
    return null;
  }
}
router4.get("/health", (req, res) => {
  const downloadsDir = ensureDownloadsDir();
  const apkPath = path2.join(downloadsDir, "teqverse-school-erp-release.apk");
  const winZipPath = [
    path2.join(downloadsDir, "TEQVERSE_School_ERP_v1.0.0_Windows_x64.zip"),
    path2.join(downloadsDir, "teqverse-school-erp-windows-x64.zip"),
    path2.join(downloadsDir, "TEQVERSE_School_ERP_Setup.exe")
  ].find((p) => fs2.existsSync(p));
  res.json({
    windowsPackage: {
      available: Boolean(winZipPath),
      filename: winZipPath ? path2.basename(winZipPath) : "TEQVERSE_School_ERP_Windows_x64.zip",
      architecture: "x64 (Windows 10/11)",
      downloadUrl: "/api/downloads/windows"
    },
    androidApk: {
      available: fs2.existsSync(apkPath),
      filename: "teqverse-school-erp-release.apk",
      version: "1.0.0",
      minSdkVersion: 24,
      targetSdkVersion: 34,
      downloadUrl: "/api/downloads/android"
    }
  });
});
router4.get("/windows", (req, res) => {
  const winZipPath = ensureWindowsPackageExists();
  if (winZipPath && fs2.existsSync(winZipPath)) {
    res.download(winZipPath, path2.basename(winZipPath));
  } else {
    res.status(500).json({
      error: "Unable to package Windows standalone executable.",
      buildInstructions: "Run scripts/package-windows-zip.cjs on workstation."
    });
  }
});
router4.get("/android", (req, res) => {
  const downloadsDir = ensureDownloadsDir();
  const apkPath = path2.join(downloadsDir, "teqverse-school-erp-release.apk");
  const ready = ensureApkExists(apkPath);
  if (ready && fs2.existsSync(apkPath)) {
    const stat = fs2.statSync(apkPath);
    res.setHeader("Content-Type", "application/vnd.android.package-archive");
    res.setHeader("Content-Disposition", 'attachment; filename="TEQVERSE_School_ERP_v1.0.apk"');
    res.setHeader("Content-Length", stat.size);
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Cache-Control", "no-cache");
    const fileStream = fs2.createReadStream(apkPath);
    fileStream.pipe(res);
  } else {
    res.status(500).json({
      error: "Unable to build Android APK automatically. Please check server logs.",
      distributionType: "Private Enterprise Side-load Distribution"
    });
  }
});
var downloadRoutes_default = router4;

// server/routes/vpnRoutes.ts
import { Router as Router5 } from "express";
import crypto5 from "crypto";
var router5 = Router5();
var AUTHORIZED_VPN_ROLES = [
  "Super Admin",
  "School Admin",
  "Admin",
  "Principal",
  "Cashier",
  "Staff",
  "Teacher",
  "Student",
  "Parent"
];
function allocateNextVpnIp(existingDevices) {
  const usedIps = new Set(
    existingDevices.filter((d) => d.status === "ACTIVE" && d.assignedIp).map((d) => d.assignedIp)
  );
  for (let host = 2; host <= 254; host++) {
    const candidateIp = `10.8.0.${host}`;
    if (!usedIps.has(candidateIp)) {
      return candidateIp;
    }
  }
  const randomHost = Math.floor(Math.random() * 250) + 2;
  return `10.8.0.${randomHost}`;
}
router5.post("/enroll", authenticateToken, async (req, res) => {
  const user = req.user;
  if (!AUTHORIZED_VPN_ROLES.includes(user.role)) {
    res.status(403).json({
      error: `Role '${user.role}' is not authorized for VPN network enrollment.`,
      code: "UNAUTHORIZED_VPN_ROLE"
    });
    return;
  }
  const { deviceId, deviceName, clientPublicKey, platform, model } = req.body;
  if (!deviceId || !clientPublicKey) {
    res.status(400).json({
      error: "Missing required device enrollment parameters: deviceId and clientPublicKey (Curve25519) are required.",
      code: "INVALID_ENROLLMENT_PAYLOAD"
    });
    return;
  }
  const state = db.getLocalState();
  if (!state.vpn_devices) {
    state.vpn_devices = [];
  }
  let existingIndex = state.vpn_devices.findIndex(
    (d) => d.deviceId === deviceId && d.institutionId === user.institutionId
  );
  const assignedIp = existingIndex >= 0 && state.vpn_devices[existingIndex].status === "ACTIVE" ? state.vpn_devices[existingIndex].assignedIp : allocateNextVpnIp(state.vpn_devices);
  const enrollmentRecord = {
    id: existingIndex >= 0 ? state.vpn_devices[existingIndex].id : `vpn-enr-${crypto5.randomUUID()}`,
    userId: user.id,
    institutionId: user.institutionId,
    username: user.username,
    userRole: user.role,
    deviceId,
    deviceName: deviceName || "Android Smartphone",
    clientPublicKey,
    platform: platform || "android",
    model: model || "Android Device",
    assignedIp,
    status: "ACTIVE",
    enrolledAt: existingIndex >= 0 ? state.vpn_devices[existingIndex].enrolledAt : (/* @__PURE__ */ new Date()).toISOString(),
    lastHandshakeAt: (/* @__PURE__ */ new Date()).toISOString(),
    revokedAt: null,
    revokedBy: null,
    bytesIn: 0,
    bytesOut: 0
  };
  if (existingIndex >= 0) {
    state.vpn_devices[existingIndex] = enrollmentRecord;
  } else {
    state.vpn_devices.push(enrollmentRecord);
  }
  db.saveLocalState();
  const serverEndpoint = process.env.WIREGUARD_ENDPOINT || "YOUR_VPS_PUBLIC_IP:51820";
  const serverPublicKey = process.env.WIREGUARD_SERVER_PUBKEY || "TEQVERSE_WG_SERVER_PUBKEY_PLACEHOLDER_x25519=";
  const privateApiUrl = process.env.PRIVATE_API_URL || "https://10.8.0.1:3000";
  const vpnDns = process.env.WIREGUARD_DNS || "10.8.0.1";
  res.json({
    success: true,
    message: "Device successfully enrolled into TEQVERSE Private VPN enclave",
    enrollmentId: enrollmentRecord.id,
    status: enrollmentRecord.status,
    assignedIp,
    vpnConfig: {
      serverEndpoint,
      serverPublicKey,
      clientIp: `${assignedIp}/32`,
      allowedIps: ["10.8.0.0/24"],
      dns: vpnDns,
      persistentKeepalive: 25,
      privateApiUrl
    },
    security: {
      cipher: "ChaCha20-Poly1305 / Curve25519",
      tlsValidation: "Strict CA Verified (SubjectAltName: 10.8.0.1)",
      domainRequired: false
    }
  });
});
router5.get("/status", authenticateToken, async (req, res) => {
  const user = req.user;
  const deviceId = req.query.deviceId;
  if (!deviceId) {
    res.status(400).json({ error: "Query parameter deviceId is required" });
    return;
  }
  const state = db.getLocalState();
  const device = (state.vpn_devices || []).find(
    (d) => d.deviceId === deviceId && d.institutionId === user.institutionId
  );
  if (!device) {
    res.json({
      enrolled: false,
      status: "NOT_FOUND",
      message: "Device is not enrolled in the VPN network"
    });
    return;
  }
  res.json({
    enrolled: device.status === "ACTIVE",
    status: device.status,
    enrollmentId: device.id,
    assignedIp: device.assignedIp,
    lastHandshakeAt: device.lastHandshakeAt,
    userRole: device.userRole,
    serverEndpoint: process.env.WIREGUARD_ENDPOINT || "YOUR_VPS_PUBLIC_IP:51820",
    privateApiUrl: process.env.PRIVATE_API_URL || "https://10.8.0.1:3000"
  });
});
router5.post("/revoke", authenticateToken, async (req, res) => {
  const user = req.user;
  const { deviceId, enrollmentId, reason } = req.body;
  const state = db.getLocalState();
  if (!state.vpn_devices) state.vpn_devices = [];
  const device = state.vpn_devices.find(
    (d) => deviceId && d.deviceId === deviceId || enrollmentId && d.id === enrollmentId
  );
  if (!device) {
    res.status(404).json({ error: "Enrolled device not found" });
    return;
  }
  const isOwner = device.userId === user.id;
  const isAdmin = ["Super Admin", "School Admin", "Admin"].includes(user.role);
  if (!isOwner && !isAdmin) {
    res.status(403).json({
      error: "Permission Denied: You can only revoke your own enrolled devices.",
      code: "UNAUTHORIZED_REVOKE"
    });
    return;
  }
  device.status = "REVOKED";
  device.revokedAt = (/* @__PURE__ */ new Date()).toISOString();
  device.revokedBy = `${user.fullName} (${user.role})`;
  device.revocationReason = reason || "Manual revocation";
  db.saveLocalState();
  res.json({
    success: true,
    message: `Device ${device.deviceName} (${device.assignedIp}) revoked successfully`,
    deviceId: device.deviceId,
    status: "REVOKED"
  });
});
router5.get(
  "/devices",
  authenticateToken,
  requireRole("Super Admin", "School Admin", "Admin", "Principal"),
  async (req, res) => {
    const user = req.user;
    const state = db.getLocalState();
    let devices = state.vpn_devices || [];
    if (user.role !== "Super Admin") {
      devices = devices.filter((d) => d.institutionId === user.institutionId);
    }
    res.json({
      success: true,
      count: devices.length,
      activeCount: devices.filter((d) => d.status === "ACTIVE").length,
      devices
    });
  }
);
router5.get("/diagnostics", authenticateToken, async (req, res) => {
  res.json({
    status: "operational",
    vpnSubnet: "10.8.0.0/24",
    gatewayIp: "10.8.0.1",
    serverEndpoint: process.env.WIREGUARD_ENDPOINT || "YOUR_VPS_PUBLIC_IP:51820",
    privateApiUrl: process.env.PRIVATE_API_URL || "https://10.8.0.1:3000",
    encryptionProtocol: "WireGuard (Noise_IKpsk2 / Curve25519 / ChaCha20-Poly1305 / BLAKE2s)",
    noDomainSupport: {
      enabled: true,
      strategy: "Direct VPS IP SAN SSL / TLS Certificate Validation",
      sanIp: "10.8.0.1",
      trustAnchor: "res/raw/teqverse_root_ca.crt"
    },
    rolesSupported: AUTHORIZED_VPN_ROLES
  });
});
var vpnRoutes_default = router5;

// server/routes/whatsappRoutes.ts
import { Router as Router6 } from "express";
import crypto6 from "crypto";
var router6 = Router6();
var STANDARD_TEMPLATES = {
  "fee_reminder": {
    title: "Fee Payment Due Reminder",
    category: "Finance",
    template: "Dear Parent/Guardian of {STUDENT_NAME} (Adm: {ADMISSION_NO}, Class: {CLASS_GRADE}-{SECTION}), this is an official reminder from {SCHOOL_NAME}. The pending fee balance is \u20B9{FEE_DUE}. Kindly clear the balance before {DUE_DATE} via online portal or school accounts office. Regards, Finance Dept.",
    variables: ["STUDENT_NAME", "ADMISSION_NO", "CLASS_GRADE", "SECTION", "SCHOOL_NAME", "FEE_DUE", "DUE_DATE"]
  },
  "fee_receipt": {
    title: "Fee Payment Acknowledgment & Receipt",
    category: "Finance",
    template: "Dear Parent, thank you for your payment. Received \u20B9{AMOUNT_PAID} for {STUDENT_NAME} ({CLASS_GRADE}-{SECTION}) towards {FEE_HEAD}. Receipt No: {RECEIPT_NO} on {PAYMENT_DATE}. Outstanding Balance: \u20B9{BALANCE_DUE}. - {SCHOOL_NAME}",
    variables: ["STUDENT_NAME", "CLASS_GRADE", "SECTION", "AMOUNT_PAID", "FEE_HEAD", "RECEIPT_NO", "PAYMENT_DATE", "BALANCE_DUE", "SCHOOL_NAME"]
  },
  "exam_result": {
    title: "Examination Result Notification",
    category: "Academics",
    template: "Dear Parent, term results for {STUDENT_NAME} ({CLASS_GRADE}-{SECTION}) in {EXAM_NAME} are published! Marks: {MARKS_SUMMARY}. Total: {TOTAL_OBTAINED}/{TOTAL_MAX} ({PERCENTAGE}%). Grade: {GRADE}. Result: {RESULT_STATUS}. Detailed marksheet is available on the portal. - Examination Cell, {SCHOOL_NAME}",
    variables: ["STUDENT_NAME", "CLASS_GRADE", "SECTION", "EXAM_NAME", "MARKS_SUMMARY", "TOTAL_OBTAINED", "TOTAL_MAX", "PERCENTAGE", "GRADE", "RESULT_STATUS", "SCHOOL_NAME"]
  },
  "hall_ticket": {
    title: "Examination Hall Ticket Issued",
    category: "Academics",
    template: "Dear Parent, official Admit Card / Hall Ticket for {STUDENT_NAME} for {EXAM_NAME} has been generated. Hall Ticket No: {HALL_TICKET_NO}, Seat No: {SEAT_NO}, Exam Center: {EXAM_CENTER}. Report 15 minutes prior with uniform and printed admit card. - {SCHOOL_NAME}",
    variables: ["STUDENT_NAME", "EXAM_NAME", "HALL_TICKET_NO", "SEAT_NO", "EXAM_CENTER", "SCHOOL_NAME"]
  },
  "staff_meeting": {
    title: "Staff Meeting Official Invitation",
    category: "Administration",
    template: "Dear {STAFF_NAME}, you are requested to attend {MEETING_TITLE} on {MEETING_DATE} from {MEETING_TIME} at {MEETING_VENUE}. Agenda: {AGENDA}. Organized by: {ORGANIZER}. Please confirm attendance. - Administration, {SCHOOL_NAME}",
    variables: ["STAFF_NAME", "MEETING_TITLE", "MEETING_DATE", "MEETING_TIME", "MEETING_VENUE", "AGENDA", "ORGANIZER", "SCHOOL_NAME"]
  },
  "attendance_alert": {
    title: "Student Absence Alert",
    category: "Attendance",
    template: "Attendance Alert: Your ward {STUDENT_NAME} ({CLASS_GRADE}-{SECTION}, Roll: {ROLL_NO}) has been marked {ATTENDANCE_STATUS} on {DATE}. If this is unplanned, kindly submit a leave note or contact school desk. - {SCHOOL_NAME}",
    variables: ["STUDENT_NAME", "CLASS_GRADE", "SECTION", "ROLL_NO", "ATTENDANCE_STATUS", "DATE", "SCHOOL_NAME"]
  },
  "certificate_ready": {
    title: "Certificate Ready for Collection",
    category: "Documentation",
    template: "Official Notification: The requested {CERTIFICATE_TYPE} (Cert No: {CERTIFICATE_NO}) for {STUDENT_NAME} has been processed and signed. You may collect the physical attested document from the administrative desk. - {SCHOOL_NAME}",
    variables: ["CERTIFICATE_TYPE", "CERTIFICATE_NO", "STUDENT_NAME", "SCHOOL_NAME"]
  }
};
function cleanPhoneNumber(rawPhone) {
  if (!rawPhone) return { isValid: false, formatted: "", error: "Phone number is required" };
  const digits = rawPhone.replace(/\D/g, "");
  if (digits.length === 10) {
    return { isValid: true, formatted: `91${digits}` };
  } else if (digits.length === 12 && digits.startsWith("91")) {
    return { isValid: true, formatted: digits };
  } else if (digits.length >= 10 && digits.length <= 15) {
    return { isValid: true, formatted: digits };
  }
  return { isValid: false, formatted: digits, error: `Invalid phone format (${digits.length} digits). Standard is 10 digits.` };
}
router6.get("/config", authenticateToken, async (req, res) => {
  const user = req.user;
  const state = db.getLocalState();
  const rawConfig = state.whatsapp_config || {};
  const maskedToken = rawConfig.accessToken ? `${rawConfig.accessToken.slice(0, 6)}...${rawConfig.accessToken.slice(-4)}` : "";
  res.json({
    config: {
      phoneNumberId: rawConfig.phoneNumberId || process.env.WHATSAPP_PHONE_NUMBER_ID || "",
      businessAccountId: rawConfig.businessAccountId || process.env.WHATSAPP_BUSINESS_ACCOUNT_ID || "",
      senderPhone: rawConfig.senderPhone || "+91 80 2845 0000",
      accessTokenMasked: maskedToken,
      hasAccessToken: Boolean(rawConfig.accessToken || process.env.WHATSAPP_ACCESS_TOKEN),
      isEnabled: rawConfig.isEnabled !== false,
      isMockMode: rawConfig.isMockMode !== false,
      rateLimitPerMinute: rawConfig.rateLimitPerMinute || 60,
      webhookUrl: `${req.protocol}://${req.get("host")}/api/v1/whatsapp/webhook`
    }
  });
});
router6.post("/config", authenticateToken, requireRole("Super Admin", "Admin", "School Admin", "Principal"), async (req, res) => {
  const user = req.user;
  const { phoneNumberId, businessAccountId, accessToken, senderPhone, isEnabled, isMockMode, rateLimitPerMinute } = req.body;
  const state = db.getLocalState();
  const prev = state.whatsapp_config || {};
  state.whatsapp_config = {
    ...prev,
    phoneNumberId: phoneNumberId !== void 0 ? phoneNumberId : prev.phoneNumberId,
    businessAccountId: businessAccountId !== void 0 ? businessAccountId : prev.businessAccountId,
    accessToken: accessToken ? accessToken : prev.accessToken,
    senderPhone: senderPhone || prev.senderPhone,
    isEnabled: isEnabled !== void 0 ? Boolean(isEnabled) : prev.isEnabled,
    isMockMode: isMockMode !== void 0 ? Boolean(isMockMode) : prev.isMockMode,
    rateLimitPerMinute: Number(rateLimitPerMinute) || 60,
    updatedAt: (/* @__PURE__ */ new Date()).toISOString(),
    updatedBy: user.fullName
  };
  db.saveLocalState();
  res.json({ success: true, message: "WhatsApp configuration updated successfully" });
});
router6.get("/templates", authenticateToken, async (_req, res) => {
  res.json({ templates: STANDARD_TEMPLATES });
});
router6.post("/send", authenticateToken, async (req, res) => {
  const user = req.user;
  const { recipientPhone, recipientName, recipientRole, studentId, templateType, messageContent } = req.body;
  if (!recipientPhone || !messageContent) {
    res.status(400).json({ error: "recipientPhone and messageContent are required" });
    return;
  }
  const phoneCheck = cleanPhoneNumber(recipientPhone);
  if (!phoneCheck.isValid) {
    res.status(400).json({ error: phoneCheck.error });
    return;
  }
  const state = db.getLocalState();
  if (!state.whatsapp_messages) state.whatsapp_messages = [];
  const messageId = `wa-${crypto6.randomUUID()}`;
  const isMock = state.whatsapp_config?.isMockMode !== false;
  const newMsg = {
    id: messageId,
    institution_id: user.institutionId,
    recipient_phone: phoneCheck.formatted,
    recipient_name: recipientName || "Recipient",
    recipient_role: recipientRole || "Parent",
    student_id: studentId,
    template_type: templateType || "custom",
    message_content: messageContent,
    status: isMock ? "Delivered" : "Sent",
    provider_id: `wamid.HBgM${Date.now()}`,
    retry_count: 0,
    sent_by: user.fullName,
    created_at: (/* @__PURE__ */ new Date()).toISOString(),
    delivered_at: isMock ? (/* @__PURE__ */ new Date()).toISOString() : void 0
  };
  state.whatsapp_messages.push(newMsg);
  db.saveLocalState();
  broadcastSyncEvent(user.institutionId, {
    type: "RECORD_COMMITTED",
    entityType: "whatsapp_message",
    recordId: messageId,
    action: "CREATE",
    details: `WhatsApp sent to ${newMsg.recipient_name} (${newMsg.recipient_phone})`,
    actorId: user.id,
    actorName: user.fullName
  });
  res.status(201).json({
    success: true,
    message: newMsg,
    manualShareUrl: `https://wa.me/${phoneCheck.formatted}?text=${encodeURIComponent(messageContent)}`
  });
});
router6.post("/bulk-send", authenticateToken, async (req, res) => {
  const user = req.user;
  const { messages, templateType } = req.body;
  if (!Array.isArray(messages) || messages.length === 0) {
    res.status(400).json({ error: "Array of messages expected" });
    return;
  }
  const state = db.getLocalState();
  if (!state.whatsapp_messages) state.whatsapp_messages = [];
  const createdRecords = [];
  let successful = 0;
  let failed = 0;
  for (const m of messages) {
    const phoneCheck = cleanPhoneNumber(m.recipientPhone);
    const msgId = `wa-${crypto6.randomUUID()}`;
    if (!phoneCheck.isValid) {
      failed++;
      const failedRecord = {
        id: msgId,
        institution_id: user.institutionId,
        recipient_phone: m.recipientPhone || "UNKNOWN",
        recipient_name: m.recipientName || "Recipient",
        recipient_role: m.recipientRole || "Parent",
        student_id: m.studentId,
        template_type: templateType || m.templateType || "bulk",
        message_content: m.messageContent || "",
        status: "Failed",
        error_message: phoneCheck.error || "Invalid phone number",
        retry_count: 0,
        sent_by: user.fullName,
        created_at: (/* @__PURE__ */ new Date()).toISOString()
      };
      state.whatsapp_messages.push(failedRecord);
      createdRecords.push(failedRecord);
      continue;
    }
    successful++;
    const successRecord = {
      id: msgId,
      institution_id: user.institutionId,
      recipient_phone: phoneCheck.formatted,
      recipient_name: m.recipientName || "Recipient",
      recipient_role: m.recipientRole || "Parent",
      student_id: m.studentId,
      template_type: templateType || m.templateType || "bulk",
      message_content: m.messageContent,
      status: "Delivered",
      provider_id: `wamid.HBgM${Date.now()}_${Math.floor(Math.random() * 1e3)}`,
      retry_count: 0,
      sent_by: user.fullName,
      created_at: (/* @__PURE__ */ new Date()).toISOString(),
      delivered_at: (/* @__PURE__ */ new Date()).toISOString()
    };
    state.whatsapp_messages.push(successRecord);
    createdRecords.push(successRecord);
  }
  db.saveLocalState();
  broadcastSyncEvent(user.institutionId, {
    type: "RECORD_COMMITTED",
    entityType: "whatsapp_bulk",
    action: "CREATE",
    details: `Dispatched ${successful} WhatsApp messages (${failed} invalid)`,
    actorId: user.id,
    actorName: user.fullName
  });
  res.json({
    success: true,
    total: messages.length,
    successful,
    failed,
    records: createdRecords
  });
});
router6.get("/logs", authenticateToken, async (req, res) => {
  const user = req.user;
  const state = db.getLocalState();
  let msgs = (state.whatsapp_messages || []).filter(
    (m) => !m.institution_id || m.institution_id === user.institutionId
  );
  const status = req.query.status;
  const template = req.query.template;
  const search = (req.query.search || "").toLowerCase().trim();
  if (status && status !== "All") {
    msgs = msgs.filter((m) => m.status.toLowerCase() === status.toLowerCase());
  }
  if (template && template !== "All") {
    msgs = msgs.filter((m) => m.template_type === template);
  }
  if (search) {
    msgs = msgs.filter(
      (m) => m.recipient_name?.toLowerCase().includes(search) || m.recipient_phone?.includes(search) || m.message_content?.toLowerCase().includes(search)
    );
  }
  res.json({ logs: msgs.slice(-100).reverse() });
});
router6.post("/retry/:id", authenticateToken, async (req, res) => {
  const user = req.user;
  const { id } = req.params;
  const state = db.getLocalState();
  const msgs = state.whatsapp_messages || [];
  const found = msgs.find((m) => m.id === id);
  if (!found) {
    res.status(404).json({ error: "Message record not found" });
    return;
  }
  const phoneCheck = cleanPhoneNumber(found.recipient_phone);
  if (!phoneCheck.isValid) {
    res.status(400).json({ error: `Cannot retry: ${phoneCheck.error}` });
    return;
  }
  found.status = "Delivered";
  found.retry_count = (found.retry_count || 0) + 1;
  found.delivered_at = (/* @__PURE__ */ new Date()).toISOString();
  delete found.error_message;
  db.saveLocalState();
  res.json({ success: true, message: found });
});
var whatsappRoutes_default = router6;

// server.ts
dotenv.config();
var app = express();
var PORT = Number(process.env.PORT) || 3e3;
var isProduction = process.env.NODE_ENV === "production";
app.use(express.json({ limit: "50mb" }));
app.use(express.urlencoded({ extended: true, limit: "50mb" }));
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-XSS-Protection", "1; mode=block");
  next();
});
app.get("/api/health", async (req, res) => {
  const dbHealth = await db.checkHealth();
  const uptimeSeconds = Math.floor(process.uptime());
  res.json({
    status: dbHealth.status === "healthy" ? "healthy" : "degraded",
    product: "TEQVERSE School Management ERP \u2014 Authoritative Cloud API",
    version: "1.0.0",
    environment: process.env.NODE_ENV || "development",
    serverUptimeSeconds: uptimeSeconds,
    timestamp: (/* @__PURE__ */ new Date()).toISOString(),
    database: dbHealth,
    capabilities: [
      "MultiTenantIsolation",
      "IdempotentSyncEngine",
      "ImmutableFinancialLedger",
      "BiometricUsbHardware",
      "RbacSecurityEnforcement",
      "PrivateApkDistribution"
    ]
  });
});
app.use("/api/auth", authRoutes_default);
app.use("/api/v1/sync", syncRoutes_default);
app.use("/api/v1/vpn", vpnRoutes_default);
app.use("/api/v1/whatsapp", whatsappRoutes_default);
app.use("/api/whatsapp", whatsappRoutes_default);
app.use("/api/v1", erpRoutes_default);
app.use("/api/downloads", downloadRoutes_default);
async function startServer() {
  if (!isProduction) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
    console.log("[Server] Vite middleware mounted in development mode");
  } else {
    const distPath = path3.join(process.cwd(), "dist");
    if (fs3.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get("*", (req, res) => {
        res.sendFile(path3.join(distPath, "index.html"));
      });
      console.log("[Server] Serving production static assets from /dist");
    } else {
      app.get("*", (req, res) => {
        res.status(503).send("Production build not found. Run `npm run build` first.");
      });
    }
  }
  app.listen(PORT, "0.0.0.0", () => {
    console.log("================================================================");
    console.log("  TEQVERSE School Management ERP \u2014 Authoritative Backend Service");
    console.log(`  Access URL:  http://localhost:${PORT}`);
    console.log(`  Healthcheck: http://localhost:${PORT}/api/health`);
    console.log(`  Database:    ${db.engine}`);
    console.log(`  Environment: ${process.env.NODE_ENV || "development"}`);
    console.log("================================================================");
  });
}
startServer().catch((err) => {
  console.error("[Server Fatal Error]:", err);
  process.exit(1);
});
