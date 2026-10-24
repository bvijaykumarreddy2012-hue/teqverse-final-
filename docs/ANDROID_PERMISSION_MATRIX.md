# TEQVERSE School Management ERP — Android Permission Matrix & Security Audit

**Document Reference:** `docs/ANDROID_PERMISSION_MATRIX.md`  
**Platform Target:** Android 6.0 (API 23) through Android 14 (API 34)  
**Configuration File:** `android/app/src/main/AndroidManifest.xml`  
**Application ID:** `in.teqverse.erp`  
**Version:** `1.0.1` (Version Code `101`)

---

## 1. Exhaustive Permission Matrix

TEQVERSE ERP enforces the **Principle of Least Privilege (PoLP)** for mobile permissions. Under Google Play and enterprise side-load policies, sensitive permissions (such as unrestricted external storage) are never requested. All file operations utilize Android's Scoped Storage and the System Document Picker.

| Permission Name | Category | Protection Level | Max / Target SDK | Purpose in TEQVERSE ERP | Graceful Degradation on Denial |
|---|---|---|---|---|---|
| `android.permission.INTERNET` | Network | Normal (Install-time) | All (API 23+) | REST API calls, SSE sync, document downloads, live meetings | Operates in standalone Offline LAN Mode |
| `android.permission.ACCESS_NETWORK_STATE` | Network | Normal (Install-time) | All (API 23+) | Detects online/offline connectivity transitions to trigger sync outbox | Displays offline status banner |
| `android.permission.CHANGE_NETWORK_STATE` | Network | Normal (Install-time) | All (API 23+) | Manages offline campus Wi-Fi network transitions | Manual connection required |
| `android.permission.POST_NOTIFICATIONS` | Alerts | Dangerous (Runtime) | Android 13+ (API 33+) | Urgent school broadcast alerts, meeting reminders, fee payment receipts | In-app notification bell center displays messages |
| `android.permission.CAMERA` | Hardware | Dangerous (Runtime) | All (API 23+) | Real-time classroom video in virtual meetings, student document capture, QR attendance | Audio-only meeting mode; file upload via picker |
| `android.permission.RECORD_AUDIO` | Hardware | Dangerous (Runtime) | All (API 23+) | Two-way audio participation in live classes and teacher-parent conferences | Listen-only meeting participant mode |
| `android.permission.MODIFY_AUDIO_SETTINGS` | Hardware | Normal (Install-time) | All (API 23+) | Switches between speakerphone, earpiece, and Bluetooth headset during meetings | Default system audio routing used |
| `android.permission.READ_MEDIA_IMAGES` | Storage | Dangerous (Runtime) | Android 13+ (API 33+) | Selection of student photos, receipts, and certificates from media gallery | System document picker (`SAF`) fallback |
| `android.permission.READ_EXTERNAL_STORAGE` | Storage | Dangerous (Runtime) | Android 6 to 12 (`maxSdkVersion="32"`) | Legacy Android file access for offline PDF report downloads | System document picker (`SAF`) fallback |
| `android.permission.WRITE_EXTERNAL_STORAGE` | Storage | Dangerous (Runtime) | Android 6 to 9 (`maxSdkVersion="29"`) | Legacy PDF invoice and hall-ticket downloads to device download directory | In-app web viewer preview |
| `android.permission.FOREGROUND_SERVICE` | Execution | Normal (Install-time) | Android 9+ (API 28+) | Uninterrupted live virtual class audio streaming when screen is locked | Audio pauses if app backgrounded |
| `android.permission.FOREGROUND_SERVICE_CONNECTED_DEVICE` | Execution | Normal (Install-time) | Android 14+ (API 34) | Hardware biometric scanner background sync communication | Foreground-only scanning |
| `android.permission.BIND_VPN_SERVICE` | Security | Signature / System | All (API 23+) | WireGuard encrypted tunnel connecting remote Android clients to school LAN | Direct HTTPS cloud sync fallback |

---

## 2. Hardware Feature Declarations

To ensure maximum hardware compatibility across low-cost school tablets (which may lack rear flash, autofocus, or secondary microphones), all hardware features are explicitly marked `android:required="false"`:

```xml
<uses-feature android:name="android.hardware.camera" android:required="false" />
<uses-feature android:name="android.hardware.microphone" android:required="false" />
```

This prevents Google Play or APK Package Manager from filtering out devices without high-end camera hardware.

---

## 3. Network Security Configuration

The Android client defines a hardened `network_security_config.xml`:
- Authoritative cloud endpoints enforce TLS 1.3 encryption.
- For local school campus offline servers, local subnet IP addresses (`192.168.x.x`, `10.x.x.x`) are allowed cleartext HTTP communication when running on the isolated campus LAN.
