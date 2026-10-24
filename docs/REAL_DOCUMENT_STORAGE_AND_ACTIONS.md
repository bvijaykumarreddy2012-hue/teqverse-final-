# TEQVERSE SCHOOL MANAGEMENT ERP — REAL PERSISTENT DOCUMENT STORAGE & ACTIONS REPORT

## Executive Summary & Root Cause Analysis

### 1. Root Cause of EROFS Upload Error
- **Error Observed**: `EROFS: read-only file system` `Failed to write document bytes to storage vault: /var/task/data/document-vault/...`
- **Root Cause**: On Vercel serverless functions, the deployment directory (`/var/task`) is read-only at runtime. The previous implementation attempted `fs.writeFileSync` targeting `path.join(process.cwd(), 'data', 'document-vault')`, which failed upon receiving file writes in production.
- **Fix Applied**: Implemented a multi-tier persistent document storage engine (`server/routes/documentRoutes.ts`). Production uploads no longer attempt disk writes to `/var/task` or application root directories.

---

## 2. Multi-Tier Persistent Storage Architecture

| Tier / Provider | Condition | Execution Engine / Storage Location | Resilience & Persistence |
| :--- | :--- | :--- | :--- |
| **Tier 1: Cloudflare R2 / S3 Object Store** | Active when `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME` are set | `@aws-sdk/client-s3` (`PutObjectCommand`, `GetObjectCommand`, `DeleteObjectCommand`) via S3 endpoint `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com` | Private S3-compatible cloud object store with short-lived presigned URLs. |
| **Tier 2: PostgreSQL Database Binary Storage** | Active when PostgreSQL (`db.engine === 'PostgreSQL'`) is connected and R2 is unconfigured | Raw binary bytes stored directly inside PostgreSQL `documents` table (`file_data_bytea BYTEA` & `file_data_base64 TEXT` columns) | 100% persistent across Vercel serverless function invocations, restarts, and devices. |
| **Tier 3: Local Writable Vault** | Active during local development (`process.env.VERCEL` is unset) | Safe write-checked directory (`/tmp/teqverse-doc-vault` or `process.env.LOCAL_VAULT_PATH`) | Local filesystem storage for offline or local dev testing. |
| **Fail-Safe Gate** | Production read-only environment without R2 or PostgreSQL DB | Server returns `503 STORAGE_CONFIG_ERROR` with explicit configuration instructions | Prevents EROFS crashes, fake uploads, or lost files. |

---

## 3. Required Deployment Environment Variables

Configure these variables in Vercel project environment settings:

```env
# Database Binary Persistence (Tier 2 Default)
DATABASE_URL="postgresql://user:password@ep-sample-neon.region.aws.neon.tech/teqverse_db?sslmode=require"

# Cloudflare R2 Object Storage (Tier 1 Optional Override)
R2_ACCOUNT_ID="your_cloudflare_account_id"
R2_ACCESS_KEY_ID="your_r2_access_key_id"
R2_SECRET_ACCESS_KEY="your_r2_secret_access_key"
R2_BUCKET_NAME="teqverse-document-vault"

# Cryptographic Signed Download URL Secret
DOCUMENT_SIGNING_SECRET="32_byte_random_cryptographic_hex_secret"
```

---

## 4. Document UI Actions (View, Download, Print)

The frontend provides full interactive document management via `<DocumentViewerModal />`:

### A. View Action (Eye Icon)
- **Images (PNG, JPG, JPEG, WEBP)**: Displays high-res lightbox preview.
- **PDFs**: Renders embedded browser PDF viewer (`<iframe src={`${signedUrl}#toolbar=1`} />`).
- **CSV / Text / Code**: Formatted preview card.
- **Office Files (.docx, .xlsx)**: Displays file format details with option to download for Microsoft Office.

### B. Download Action (Download Icon)
- Downloads actual stored bytes with safe `Content-Disposition: attachment; filename="..."` headers.
- Cryptographically verifies SHA-256 checksum on response (`X-Document-SHA256`).
- Automatically requests fresh signed URL if link expires.

### C. Print Action (Printer Icon)
- **Images**: Renders high-res printable window with document title, category, and calls `window.print()`.
- **PDFs**: Loads PDF stream in print-friendly iframe and triggers `contentWindow.print()`.
- **Non-Printable Formats**: Explains clearly to download and print from native application without freezing UI.

---

## 5. Verification Results
- **TypeScript Linter (`lint_applet`)**: PASSED (0 errors)
- **Compilation (`compile_applet`)**: PASSED
- **Test Suite (`tests/test-document-persistent-storage.ts`)**: PASSED
