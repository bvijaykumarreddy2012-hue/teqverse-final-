# TEQVERSE School Management ERP — Production Deployment & Operational Guide

## 1. Cloud Architecture Overview

The **TEQVERSE School Management ERP** utilizes a hybrid cloud architecture designed for 100% uptime:
- **Central Cloud Hub**: Node.js Express Backend with Neon PostgreSQL as the authoritative database engine.
- **Windows Desktop Edition**: Standalone Electron-compatible executable operating with zero-dependency LocalPersistence when offline, automatically queueing mutations into a durable outbox and syncing upon reconnection.
- **Android Mobile Edition**: Capacitor Android APK connecting securely over HTTPS/TLS to central cloud endpoints with offline local storage capabilities.

---

## 2. Environment Configuration (`.env`)

Deployments require setting the following environment variables:

```env
NODE_ENV=production
PORT=3000
DATABASE_URL=postgresql://<user>:<password>@<neon-host>/<database>?sslmode=require
DB_SSL=true
JWT_SECRET=TEQVERSE_ENTERPRISE_ERP_OFFLINE_SECRET_KEY_2026
APP_URL=https://your-production-domain.com
VITE_API_BASE_URL=https://your-production-domain.com
```

> **Security Guardrail**: Credentials, `DATABASE_URL` strings, and `JWT_SECRET` values are strictly prohibited from being hardcoded or printed in application log streams.

---

## 3. Database Migration Procedures

Run schema migrations against the target database instance:

```bash
# 1. Execute Migration Dry-Run (DDL Validation)
npm run db:dry-run

# 2. Execute Live Migration
npm run db:migrate
```

The migration runner validates tables:
- `institutions`, `users`, `user_sessions`, `roles`
- `classes`, `students`, `staff`, `student_attendance`
- `biometric_punches`, `fee_payments`, `exams`, `exam_marks`
- `audit_logs`, `sync_operations_log`, `sync_conflicts`

---

## 4. Building Production Release Packages

### Frontend Asset Compilation
```bash
npm run build
```

### Windows Standalone Desktop Package
```bash
npm run package:win
```
Outputs:
- `public/downloads/TEQVERSE_School_ERP_Setup.exe`
- `public/downloads/TEQVERSE_School_ERP_v1.0.0_Windows_x64.zip`

### Android Mobile Enterprise APK
```bash
npm run package:apk
```
Outputs:
- `public/downloads/teqverse-school-erp-release.apk`

---

## 5. Automated Verification & Testing Commands

Execute full integration, security, and pilot simulation test suites:

```bash
# 1. Phase 8 E2E Certification Test Suite
npm run test:e2e

# 2. Bidirectional Cloud Sync Test Suite
npm run test:sync

# 3. WireGuard VPN & RBAC Test Suite
npm run test:vpn

# 4. Phase 9 School Pilot Simulation
npm run test:pilot
```

---

## 6. Disaster Recovery, Backup & Restore Procedures

### Snapshot Backup Creation
The system produces automatic snapshot backups stored in `data/backups/teqverse_pilot_backup_<timestamp>.json`.

### Manual Snapshot Trigger
To trigger an instant backup snapshot programmatically or via CLI:
```bash
node -e "const { db } = require('./server/db/connection'); const fs = require('fs'); fs.writeFileSync('./data/backups/manual_backup_' + Date.now() + '.json', JSON.stringify(db.getLocalState(), null, 2)); console.log('Backup written successfully');"
```

### Incident Recovery & Disaster Restoration
1. Verify database integrity using `npm run db:dry-run`.
2. To restore from a JSON backup snapshot, place the backup file in `data/local-central-db.json` and restart the backend service.
3. Verify system health at `GET /api/health`.
