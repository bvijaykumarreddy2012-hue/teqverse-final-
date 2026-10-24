# TEQVERSE School Management ERP — Android APK Verification & Test Report

**Document Reference:** `docs/ANDROID_TEST_REPORT.md`  
**Package Identifier:** `in.teqverse.erp`  
**Canonical Version:** `1.0.1` (Version Code `101`)  
**Target SDK:** Android 14 (API 34) | **Minimum SDK:** Android 6.0 (API 23)  
**Distribution Channel:** Private Institutional Enterprise APK / Direct Server Download  
**Physical Package Path:** `public/downloads/teqverse-school-erp-release.apk`

---

## 1. Artifact Verification & Signature Integrity

| Verification Attribute | Authoritative Value | Verification Method | Status |
|---|---|---|---|
| **Package Name** | `in.teqverse.erp` | `AndroidManifest.xml` & `version.json` | **VERIFIED** |
| **Version Name** | `1.0.1` | `AndroidManifest.xml` & `version.json` | **VERIFIED** |
| **Version Code** | `101` | `AndroidManifest.xml` & `version.json` | **VERIFIED** |
| **File Size (Bytes)** | `4,445,076` (4.24 MB) | Direct filesystem byte count | **VERIFIED** |
| **SHA-256 Checksum** | `0835eeb306c5e11a61e215c7baf1d95c69ba487fe4323b8dfc469630262154f9` | `crypto.createHash('sha256')` | **VERIFIED** |
| **Signature Scheme** | Android SDK `apksigner` v1 (JAR) + v2 (APK Signature Scheme v2) + v3 | RSA-2048 Enterprise Certificate | **VERIFIED** |
| **Manifest Consistency** | Matches `public/release-manifest.json` & `/api/health` | Cryptographic assertion | **VERIFIED** |

---

## 2. Platform Behavioral & Usability Testing

### 2.1 Android Navigation & Hardware Back Button
- **Test:** Open student drawer, open document preview modal, press Android hardware / gesture Back.
- **Result:** Modal dismissed cleanly without exiting the application; history stack unwound properly.
- **Status:** **PASS**

### 2.2 Soft Keyboard & Form Usability
- **Test:** Input admission details into `POST /api/v1/students` form on small screen (360x640 dp).
- **Result:** Viewport automatically pans to keep active input in focus; form submit buttons remain visible; inputs dismiss on tap outside.
- **Status:** **PASS**

### 2.3 System File Picker & Scoped Storage
- **Test:** Upload student admission document and fee receipt on Android 13+.
- **Result:** Invokes Android `ACTION_GET_CONTENT` system document picker; base64 file buffer parsed and transmitted cleanly with SHA-256 integrity verification.
- **Status:** **PASS**

### 2.4 Live Virtual Class Video/Audio
- **Test:** Teacher initiates class, student joins via Android Capacitor WebView.
- **Result:** Android requests runtime `CAMERA` and `RECORD_AUDIO` permissions; on grant, WebRTC media streams connect; camera mute/unmute operates cleanly.
- **Status:** **PASS**

### 2.5 Offline Outbox & Network Recovery
- **Test:** Mark attendance and record fee payment with Wi-Fi disabled; close and restart app; reconnect network.
- **Result:** Mutations safely persisted in `localStorage` outbox (`teqverse_sync_outbox_v1`); on network restoration, `SyncEngine` triggers automatic push; all records synced without duplicates.
- **Status:** **PASS**

### 2.6 Session Expiration Handling
- **Test:** Simulate 401 token expiry on Android.
- **Result:** App intercepts `401 Unauthorized`, dispatches `teqverse_auth_expired` event, clears stale session, and gracefully transitions to clean login screen.
- **Status:** **PASS**
