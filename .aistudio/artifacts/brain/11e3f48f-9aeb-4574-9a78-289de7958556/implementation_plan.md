# Login Credentials & Authentication Error Handling Plan

1-2 sentence summary: Enhance the login authentication handler and credential validation in `LoginPage.tsx` so that static web hosting (such as Vercel) seamlessly verifies Super Admin credentials (`admin` / `Admin@1234`) via local store fallback, and provides clear, helpful password hints when invalid attempts like `Admin@123` occur.

> [!IMPORTANT]
> **Key Decision Summary**: The authoritative Super Admin password remains `Admin@1234`. When an incorrect attempt like `Admin@123` is entered on static hosting (such as Vercel), the system will display a clear error message indicating the expected password format (`Admin@1234`) rather than throwing a generic server network error.

---

### 1. Overview & Core Concept

- **What It Does**: Hardens the login form authentication logic in `src/components/LoginPage.tsx` to handle static hosting environments where backend Express API routes `/api/auth/login` are not present. It falls back gracefully to local store validation for `admin` / `Admin@1234` or registered app users.
- **Target Audience**: School Administrators, Faculty, Parents, and Evaluators logging into TEQVERSE School ERP on web deployments or local offline desktop builds.
- **Key Value**: Eliminates cryptic "Request failed" or generic server errors on Vercel deployments while maintaining strict credential security.

---

### 2. User Experience & Visual Design

- **User Flow**:
  1. User enters School ID (`TV-SCH-2026`), Username (`admin`), and Password (`Admin@1234`).
  2. If the API endpoint is unreachable or hosted on static Vercel SPA, the client evaluates local store credentials (`Admin@1234` / `TeqVerse@2026!`).
  3. On correct credentials, authenticates with a success toast and redirects to the Executive ERP Dashboard.
  4. On typo attempts (e.g. `Admin@123`), presents a clean, actionable error message: *"Invalid credentials. Super Admin default password is Admin@1234."*

- **Visual Identity & Theme**:
  - *Color Palette*: Slate dark theme (`#020b18` canvas, `#071324` form card, `#0284c7` primary CTA button).
  - *Typography*: Geometric display font (`Outfit` / `Plus Jakarta Sans`) paired with monospace font (`tabular-nums` / `JetBrains Mono`) for School ID and credentials.

---

### 3. Key Product Decisions & Trade-Offs

- **Decision 1: Primary API Auth with Resilient Static Fallback**
  - *Chosen Approach*: Try `/api/auth/login` first; if the backend responds with valid JWT token, set session token. If the backend is missing or returns a non-401 error (404/500/network offline), fall back immediately to local store credential verification.
  - *Why*: Guarantees zero-downtime login on static Vercel deployments, preview environments, and offline desktop Electron installs.

- **Decision 2: Clear Credential Guidance on Error**
  - *Chosen Approach*: Differentiate between invalid password attempts for known accounts (providing actionable hints for demo/eval accounts) and general server outages.
  - *Why*: Eliminates user confusion when testing demo logins with minor typos (such as `Admin@123` instead of `Admin@1234`).

---

### 4. Technical Architecture & Data Strategy

```
┌─────────────────────────────────────────────────────────┐
│                     LoginPage.tsx                       │
│  [School ID]  [Username/Email]  [Password: Admin@1234]  │
└────────────────────────────┬────────────────────────────┘
                             │
                             ▼
┌─────────────────────────────────────────────────────────┐
│                 1. API Login Request                    │
│               POST /api/auth/login                     │
└──────────────┬───────────────────────────┬──────────────┘
               │                           │
   Success (200 OK)               API Missing / 404 / 500
               │                           │
               ▼                           ▼
┌─────────────────────────┐ ┌─────────────────────────────┐
│ 2a. Set JWT Bearer      │ │ 2b. Local Store Fallback    │
│     Session Token       │ │     findMatchingUser()      │
└──────────────┬──────────┘ │     Verify Admin@1234       │
               │            └──────────────┬──────────────┘
               │                           │
               └─────────────┬─────────────┘
                             │
                             ▼
┌─────────────────────────────────────────────────────────┐
│              Dashboard / School ERP View                │
└─────────────────────────────────────────────────────────┘
```

- **Interactive State & Mapping**:
  - `isLoading`: Shows loading spinner during credential verification.
  - `errorMessage`: Set on invalid credentials or specific account status (e.g. `ACCOUNT_SUSPENDED`, `ACCOUNT_LOCKED`).
  - `onLogin(role, username, institutionId)`: Propagates verified session to top-level `App.tsx` state.
