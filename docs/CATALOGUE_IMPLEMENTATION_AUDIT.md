# TEQVERSE School ERP — Catalogue Implementation Audit

**Scope authority:** `TEQVERSE_School_ERP_Catalogue_20_Pages_HD.pdf` (20 pages; exactly 18 modules).
**Audit branch:** `release/erp-full-system-hardening`
**Audit baseline:** `37e1341222ef31d19320ee49824ce61cfa5f91f9`
**Status:** IN PROGRESS — NOT RELEASE READY.

## Validation evidence

GitHub Actions run [#73](https://github.com/vijjiwintechsolutions-lab/Teqverse-School-Management-Software-/actions/runs/41560235951) completed successfully:
- TypeScript validation
- Production API bundle build and smoke test
- Android debug APK build
- Regression and tenant-isolation test job
- Production build artifact upload

Artifact: `school-erp-production-build` (temporary GitHub Actions artifact; expires 2026-11-10). This is not evidence of a signed release APK or real-device permission testing.

## Catalogue module acceptance register

A module is only complete when its UI workflow, authenticated API, institution-scoped persistent storage, role/permission enforcement, and meaningful regression tests have been verified. CI green alone does not certify these criteria.

| # | Official catalogue module | Acceptance status |
|---:|---|---|
| 1 | Student Management | NOT YET CERTIFIED |
| 2 | Admissions & Enrolments | NOT YET CERTIFIED |
| 3 | Attendance & Biometrics | NOT YET CERTIFIED |
| 4 | Fees Collection & Finance | NOT YET CERTIFIED |
| 5 | Academics & Examinations | NOT YET CERTIFIED |
| 6 | Staff Management & Payroll | NOT YET CERTIFIED |
| 7 | Original Certificates & Document Vault | NOT YET CERTIFIED |
| 8 | Parent & Student Portals | NOT YET CERTIFIED |
| 9 | Transport & Fleet | NOT YET CERTIFIED |
| 10 | Accounts & Campus Expenses | NOT YET CERTIFIED |
| 11 | Library & Inventory | NOT YET CERTIFIED |
| 12 | Communication & Notices | NOT YET CERTIFIED |
| 13 | Timetable & Homework | NOT YET CERTIFIED |
| 14 | Exams & Report Cards | NOT YET CERTIFIED |
| 15 | Biometric Device Sync | NOT YET CERTIFIED |
| 16 | Reports & Analytics | NOT YET CERTIFIED |
| 17 | Security & Administration | NOT YET CERTIFIED |
| 18 | Web, Windows & Android Experience | NOT YET CERTIFIED |

“Not yet certified” means the complete end-to-end acceptance evidence has not yet been collected; it does not assert that a module is absent.

## Confirmed defects / release risks requiring resolution

1. **Fabricated licence entitlement:** `GET /api/v1/license` in `server/routes/erpRoutes.ts` returns an Active Enterprise licence with fixed limits and a 2036 expiry when no verified institution licence record exists. `src/services/licenseService.ts` also defaults an unspecified plan to Enterprise. `server/middleware/licenseVerifier.ts` accepts the hardcoded `TEQVERSE-ENT-2026` key and calculates a SHA-256 digest using the embedded public-key text rather than verifying an asymmetric signature. This is not safe cryptographic licence verification. The verifier is not globally mounted in `server/serverApp.ts`; do not mount it blindly as a quick patch.
2. **Meeting invitation linkage:** the invitation flow must be tested with existing directory users, account-linking, notification bell persistence, tenant boundaries, and the no-account outcome. A generated join link by itself is not proof that an in-app notification was delivered.
3. **Android runtime stability:** the CI debug build passed, but that does not prove runtime permission prompts or app survival after permission grant on physical devices. `MainActivity` registers the custom permissions plugin. Verify permission alias behavior, Android API 32/33+ behavior, callback completion, and crash logs on device before declaring fixed.
4. **Hardware integrations:** biometric synchronization and GPS require a compatible device/provider and configuration. Do not represent these as live integrations without that evidence.
5. **Release signing:** PR #22 intentionally prevents debug-key fallback for release artifacts. A distributable release still requires the institution's private keystore and credentials stored securely.

## Change control

- Keep `main` untouched.
- Keep PR #22 draft/open until reviewed and explicitly approved.
- Do not publish or deploy from this audit.
- Do not mark any module complete without end-to-end evidence.
- Do not add features outside the 20-page catalogue.
