# TEQVERSE SCHOOL MANAGEMENT ERP — KNOWN ISSUES, LIMITATIONS & ROLLBACK GUIDE

## 1. Current Environmental Limitations & Blockers

| ID | Area | Classification | Description & Evidence | Mitigation / Next Action |
| :--- | :--- | :---: | :--- | :--- |
| **LIM-001** | Physical Android Device / Emulator Runtime Execution | **BLOCKED** | The cloud build container does not have a physical Android device or ADB emulator attached (`adb devices` unavailable). While the APK binary, RSA-2048 v1/v2/v3 cryptographic signatures, `AndroidManifest.xml` permissions, and embedded `assets/public/index.html` bundle are 100% verified, interactive UI touch testing on a physical phone cannot be executed inside the container. | Install `public/downloads/teqverse-school-erp-release.apk` (`SHA-256: 69b46af24d99a3a8e88412bfeb0715c10c305b579d22f9069d3bc214eb83f9f2`) on a physical Android device and verify login + camera/location runtime prompts. |
| **LIM-002** | Git Repository Metadata in AI Studio Container | **BLOCKED** | The AI Studio workspace container (`/app/applet`) mounts project files directly without a `.git` directory. Git branch creation and commit tagging must be run in the user's local Windows checkout (`C:\Users\Pawan Paarthiv\Downloads\teqverse-school-management-erp`). | Copy-and-paste-ready Windows PowerShell/CMD Git checkpoint commands are provided below, and binary artifact backups (`teqverse-school-erp-release.previous.apk`) are preserved inside `/public/downloads/`. |
| **LIM-003** | Live Vercel Production Deployment Trigger | **BLOCKED** | Per security and operational rules, the AI Studio environment does not automatically push or deploy to the user's live Vercel project (`https://teqverse-school-management-software.vercel.app`) without the user pushing the commit or running `vercel --prod`. | Until the updated `api/index.js` and `dist/` are deployed from the user's Windows machine, the live Vercel URL runs the previous deployment. |
| **LIM-004** | External Google AI Studio Host Frame Console Messages | **INFO** | When previewing inside Google AI Studio's browser IDE, the outer host frame may log browser `AbortController` messages during iframe reloads or platform RPC cancellations. | These originate in the outer AI Studio host environment, not in TEQVERSE ERP (`src/services/apiClient.ts` translates all internal aborts/timeouts into structured `TIMEOUT_ERROR` or `REQUEST_ABORTED` responses). |

---

## 2. Artifact Checksums & Rollback Inventory

### Current Verified Release (`v1.0.1` / `versionCode 101`)
- **Android APK (`public/downloads/teqverse-school-erp-release.apk`)**
  - **Size:** `3,506,130` bytes (`3.34 MB`)
  - **SHA-256:** `69b46af24d99a3a8e88412bfeb0715c10c305b579d22f9069d3bc214eb83f9f2`
  - **Bundled Web Entry:** `assets/public/index.html` -> `assets/index-lOzTAT2p.js`, `assets/index-CTuOpIfl.css`
- **Previous Android APK Backup (`public/downloads/teqverse-school-erp-release.previous.apk`)**
  - **Size:** `3,690,450` bytes (`3.52 MB`)
  - **SHA-256:** `a2117e27d65da319fdffbd2bc174c35da16a5e4408f239d198a3b444b2ab737d`
- **Windows Setup Installer (`public/downloads/TEQVERSE_School_ERP_Setup.exe`)**
  - **Size:** `2,787,620` bytes (`2.66 MB`)
  - **SHA-256:** `0ce0a9d29a281d4193db97701e4438d4296e99605e5b97393d470a4431d1d045`
- **Windows Portable ZIP (`public/downloads/TEQVERSE_School_ERP_v1.0.1_Windows_x64.zip`)**
  - **Size:** `6,767,138` bytes (`6.45 MB`)
  - **SHA-256:** `2e1e8701efd1abf119b3d7fe5468510a3d8c94acdfa56417de03f22c82c89ca2`

### Instant APK Rollback Procedure (Windows PowerShell)
If you ever need to restore the previous Android APK binary without rebuilding:
```powershell
cd "C:\Users\Pawan Paarthiv\Downloads\teqverse-school-management-erp"
Copy-Item "public\downloads\teqverse-school-erp-release.previous.apk" "public\downloads\teqverse-school-erp-release.apk" -Force
```
