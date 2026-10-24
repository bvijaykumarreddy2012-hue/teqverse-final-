# TEQVERSE School Management ERP — Virtual Meeting Provider Architecture & Decision

**Document Reference:** `docs/MEETING_PROVIDER_DECISION.md`  
**System Module:** Virtual Classrooms & Live Video Instruction  
**Implementation Routes:** `server/routes/meetingRoutes.ts` & `src/views/MeetingsView.tsx`  
**Compliance Standard:** COPPA / FERPA Student Privacy & Zero Client-Secret Exposure

---

## 1. Provider Evaluation Matrix

TEQVERSE ERP evaluated four primary candidate architectures for live virtual classes, teacher-parent conferences, and school assemblies:

| Candidate Provider | Cross-Platform Compatibility | Licensing & Quota Model | Student Privacy & FERPA Compliance | Client Secret Security | Evaluation Verdict |
|---|---|---|---|---|---|
| **Google Meet (Google Workspace for Education)** | Web, Android, iOS | Free for verified K-12 domains; Google Workspace Admin OAuth | High (Complies with FERPA/COPPA under school domain) | OAuth client flow mediated via server; requires Workspace school domain | **Supported Tier 1 Integration** |
| **Zoom Meeting SDK** | Web, Windows, Android | Paid Developer License ($0.003/min over free tier); Account SDK key | Moderate (Participant telemetry routed through Zoom cloud) | Server-side JWT signature generation mandatory; credentials must not be leaked to client | **Supported Tier 2 Integration** |
| **Embedded WebRTC / Jitsi Meet Engine** | Web, Electron, Android WebView | 100% Open Source, Zero API fees, Unlimited meeting minutes | High (Zero external telemetry; self-hostable or public meet instances) | Cryptographic HMAC-SHA256 signed join tokens generated server-side | **Default Authoritative Provider** |
| **Cloudflare RealtimeKit (Calls)** | Web, Mobile SDKs | Pay-as-you-go ($0.05/1000 min); requires Cloudflare account | High (Private global Anycast network) | Server-side session authentication API | **Enterprise Optional Addon** |

---

## 2. Decision Rationale & Architectural Model

TEQVERSE ERP adopts a **Hybrid Server-Mediated Architecture**:

1. **Primary Embedded Engine:** The default real-time engine is powered by an embedded WebRTC / Jitsi-compatible architecture (`JITSI_WEBRTC`), providing immediate zero-cost two-way audio, HD video, screen sharing, and participant controls without requiring external subscription keys.
2. **First-Party Google Meet & Zoom Integration:** For institutions with existing Google Workspace for Education or Zoom Pro licenses, the system supports scheduling direct Google Meet and Zoom sessions. The server generates provider-specific room links and dispatches them securely to enrolled students and parents.
3. **Zero Client Secret Exposure:** Provider API keys, OAuth secrets, and meeting token secrets reside exclusively on the server (`server/routes/meetingRoutes.ts`). No Zoom SDK secrets or Google service credentials are ever compiled into the Android APK, Windows executable, or client web bundle.
4. **Server-Issued Join Tokens:** Every participant receives a cryptographic HMAC-SHA256 join token (`generateMeetingJoinToken()`) containing their verified user ID, institution ID, role, host status (`HOST` vs `PARTICIPANT`), and a 2-hour expiration timestamp.

---

## 3. Security & Participant Privilege Separation

- **Host Eligibility Guard:** Only authorized institutional roles (`Super Admin`, `School Admin`, `Principal`, `Vice Principal`, `Teacher`, `Class Teacher`) can schedule, update, or end meetings.
- **Privilege Separation:** Students and Parents join strictly as `PARTICIPANT`. Host-only actions (muting all participants, kicking disruptive attendees, ending the class for all) are enforced on the server.
- **Class / Section Eligibility Guard:** When a live class is scheduled for Grade 10-A, any student belonging to a different class (e.g. Grade 8-B) is rejected with `HTTP 403 FORBIDDEN_CLASS_MISMATCH`.
- **Tenant Isolation:** Cross-tenant join attempts are blocked with `HTTP 403 TENANT_ISOLATION_VIOLATION`.
- **Session Lifecycle Enforcement:** When the teacher ends the meeting, its status transitions to `ENDED`. Any subsequent join attempts are blocked with `HTTP 403 MEETING_ENDED_OR_CANCELLED`.
