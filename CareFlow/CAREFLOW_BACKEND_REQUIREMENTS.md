# CareFlow Backend Technical Requirements: Clinic Team Management, Staff Accounts, and Role-Based Permissions

**Document Status:** Technical Investigation & Requirements Specification (No Code Implemented)  
**Target Branch Baseline:** `frontend_dev`  
**Stack Verified:** Next.js `16.4.6` (App Router), TypeScript, Prisma `6.19.3` with MongoDB (`@prisma/client`), `jose` HS256 JWT HTTP-only cookies, `bcryptjs`, `zod` (`CareFlow/package.json`)

> **Reading Guide — Explicit Status Classification**
> Throughout this specification, statements are explicitly labeled to avoid ambiguity:
> - **[VERIFIED EXISTING]**: Directly observed in the current CareFlow backend/frontend codebase.
> - **[PROPOSED ARCHITECTURE]**: Recommended target model and behavior.
> - **[REQUIRED CHANGE]**: Concrete backend schema, auth, validation, or API work needed.
> - **[OPTIONAL / FUTURE]**: Deferred enhancements beyond initial multi-user launch.
> - **[TEAM DECISION]**: Open product/security trade-off requiring engineering/product sign-off.

---

## 1. Executive Summary

CareFlow currently supports a two-role authentication and authorization model (`PATIENT` and `STAFF`) anchored in `CareFlow/prisma/schema.prisma`, where every staff account belongs to at most one clinic (`User.clinicId`) and clinic ownership is stored on `Clinic.adminId`. While single-operator clinic workflows (appointments overview, walk-in queue management, check-in, doctor directory, schedules, and clinic info updates) are functional via `/api/staff/*`, `/api/appointments/*`, and `/api/queue/*`, the backend lacks multi-user clinic team management, role separation (`Clinic Administrator`, `Receptionist`, `Clinic Staff`, `Doctor`), doctor-to-user linking, staff onboarding via secure invitations, account deactivation/session revocation, clinic verification gates, and audit logging.

Meanwhile, the frontend already includes:
- A dedicated clinic management portal (`CareFlow/src/app/staff/layout.tsx`, `ClinicPortalShell`, `ClinicSidebar`) prepared for clinic operations.
- Presentational doctor workspace views (`CareFlow/src/components/doctor-portal/*` and `doctor-types.ts`) awaiting authenticated doctor endpoints.
- A three-step clinic registration form (`CareFlow/src/components/clinic-registration-view.tsx`) intentionally disabled on Step 3 because pending-verification clinic onboarding is not supported on the backend.

This document defines the complete backend architecture, MongoDB-compatible Prisma schema additions, zero-loss data migration strategy, least-privilege RBAC model, invitation workflow, API contracts, session/security controls, audit trail, testing plan, and phased roadmap needed to deliver a secure multi-user clinic platform.

---

## 2. Current Backend Architecture

### 2.1 Database & Schema (`CareFlow/prisma/schema.prisma`)
- **[VERIFIED EXISTING]** Provider is MongoDB (`datasource db { provider = "mongodb", url = env("DATABASE_URL") }`), using `@db.ObjectId` primary/foreign keys.
- **[VERIFIED EXISTING]** Enums:
  - `Role`: `PATIENT`, `STAFF` (`lines 10-13`).
  - `AppointmentStatus`: `BOOKED`, `CHECKED_IN`, `COMPLETED`, `CANCELLED`, `NO_SHOW` (`lines 15-21`).
  - `QueueEntryType`: `APPOINTMENT`, `WALK_IN` (`lines 23-26`).
  - `QueueStatus`: `WAITING`, `IN_CONSULTATION`, `COMPLETED`, `CANCELLED`, `NO_SHOW` (`lines 28-34`).
- **[VERIFIED EXISTING]** Models:
  - `User` (`lines 36-51`): `id`, `name`, `email` (`@unique`), `phone?`, `passwordHash`, `role` (`Role @default(PATIENT)`), `clinicId?` (`@db.ObjectId`), relations `clinic` (`"ClinicStaff"`), `ownedClinics` (`"ClinicAdmin"`), `appointments`, `queueEntries`.
  - `Clinic` (`lines 53-75`): `id`, `name`, `description?`, `address`, `city`, `phone`, `email?`, `specialties String[]`, `openingTime` (`"09:00"`), `closingTime` (`"18:00"`), `adminId` (`@db.ObjectId`), `isActive Boolean @default(true)`.
  - `Doctor` (`lines 77-93`): `id`, `clinicId`, `name`, `specialty`, `qualification?`, `bio?`, `avgConsultMinutes` (`10`), `isActive` (`true`), `schedules`, `appointments`, `queueEntries`. No `userId` field exists.
  - `DoctorSchedule` (`lines 95-107`): `id`, `doctorId`, `dayOfWeek`, `startTime`, `endTime`, `slotMinutes` (`15`), `isActive` (`true`), `@@unique([doctorId, dayOfWeek, startTime])`.
  - `Appointment` (`lines 109-125`): `clinicId`, `doctorId`, `patientId`, `dateTime`, `day` (`YYYY-MM-DD`), `status`, `reason?`.
  - `QueueEntry` (`lines 127-154`): `clinicId`, `doctorId`, `patientId?`, `appointmentId?`, `patientName`, `patientPhone?`, `type`, `status`, `tokenNumber`, `tokenCode`, `day`, `estimatedWaitMinutes`, timestamps, indexes on `[clinicId, day, status]`, `[patientId, status]`, `[doctorId, day]`.
  - `TokenCounter` (`lines 156-165`): `@@unique([clinicId, day])` for atomic daily sequential token allocation via upsert (`CareFlow/src/lib/queue.ts:77-88`).

### 2.2 Authentication & Authorization Core
- **[VERIFIED EXISTING]** Session Tokens (`CareFlow/src/lib/auth.ts`):
  - Cookie `careflow_session`, `httpOnly: true`, `sameSite: "lax"`, `secure: process.env.NODE_ENV === "production"`, `path: "/"`, `maxAge: 7 days`.
  - `createSession(userId)` signs an HS256 JWT (`jose.SignJWT`) containing only `{ sub: userId }` (`lines 21-26`).
  - Signing key falls back to `"careflow-development-secret-change-me"` if `process.env.AUTH_SECRET` is unset (`lines 8-10`).
  - `getSession()` verifies the JWT, extracts `payload.sub`, and **always queries MongoDB** (`prisma.user.findUnique`) returning `{ id, name, email, phone, role, clinicId }` (`lines 43-68`). Note: `AUTH_SECRET` and `DATABASE_URL` are defined in `.env.example`; no email delivery provider environment variables or dependencies exist.
- **[VERIFIED EXISTING]** Route Guards (`CareFlow/src/lib/api.ts`):
  - `requireUser()`: calls `getSession()`, throws `401` if null (`lines 44-48`).
  - `requireStaff()`: calls `requireUser()`, checks `user.role !== "STAFF"` (`403`), checks `!user.clinicId` (`400`) (`lines 50-59`).
  - `assertObjectId()` / `isObjectId()`: 24-hex ObjectId regex validation (`lines 61-70`).
  - `errorResponse(error)`: converts `ApiError`, `PrismaClientInitializationError` (`503`), and `ZodError` (`400`) into JSON responses (`lines 14-42`).

### 2.3 Validation & Frontend Auth Integration
- **[VERIFIED EXISTING]** Zod Schemas (`CareFlow/src/lib/validation.ts`):
  - `registerSchema` (`lines 9-19`) accepts `role: z.enum(["PATIENT", "STAFF"]).default("PATIENT")` plus optional `clinicName`, `clinicAddress`, `clinicCity`, `clinicPhone`.
  - Other schemas: `loginSchema`, `bookingSchema`, `queueJoinSchema`, `walkInSchema`, `queueActionSchema` (`START`, `COMPLETE`, `CANCEL`, `NO_SHOW`), `appointmentActionSchema` (`cancel`), `scheduleInputSchema`, `doctorInputSchema`, `clinicInputSchema`.
- **[VERIFIED EXISTING]** Frontend Session Bootstrap & Redirects:
  - `CareFlow/src/app/layout.tsx` (`resolveInitialAuth`, `lines 25-54`) checks cookie presence and races `getSession()` against a `350ms` SSR timeout (`SSR_SESSION_TIMEOUT_MS`), hydrating `CareFlowProvider`.
  - `CareFlowProvider` (`CareFlow/src/components/careflow-provider.tsx:59-110, 429-466`) deduplicates `GET /api/auth/me` with an 8-second `AbortController` timeout, exposes `authStatus` (`"loading" | "authenticated" | "unauthenticated" | "error"`), and routes `user.role === "STAFF"` to `/staff/dashboard` in `completeAuth` and `LoginView` (`CareFlow/src/components/login-view.tsx:45-52`).
  - `ClinicPortalShell` (`CareFlow/src/components/clinic-portal/clinic-portal-shell.tsx:59`) gates the clinic sidebar shell strictly on `user?.role === "STAFF"`.
  - `ClinicOnboardingView` (`CareFlow/src/components/clinic-onboarding-view.tsx`) and Step 3 of `ClinicRegistrationView` (`CareFlow/src/components/clinic-registration-view.tsx:967-989`) both display non-submittable notices awaiting backend pending-verification support.

---

## 3. Verified Existing Capabilities

> **Verification of Prompt 5.16 Findings:** Re-inspection of all 18 route handlers confirms that Prompt 5.16's core findings remain **accurate** on `frontend_dev`: only `PATIENT` and `STAFF` roles exist, there are no team management/invitation/doctor-portal APIs, and `Clinic.adminId` is stored but unchecked by any route guard.

| Route | Auth Guard | Scoped Data / Capabilities Verified | Source File |
|---|---|---|---|
| `POST /api/auth/register` | Public | Creates `PATIENT`, or creates `STAFF` user + active `Clinic` (`adminId = user.id`, `isActive = true`) + sets `user.clinicId`; sets session cookie. | `src/app/api/auth/register/route.ts` |
| `POST /api/auth/login` | Public | Verifies bcrypt password hash against `User.passwordHash`, creates JWT cookie, returns `{ id, name, email, role, clinicId }`. | `src/app/api/auth/login/route.ts` |
| `POST /api/auth/logout` | Cookie delete | Clears `careflow_session` cookie. | `src/app/api/auth/logout/route.ts` |
| `GET /api/auth/me` | Optional cookie | Calls `getSession()`, returns `{ user }` (`null` if missing/invalid). | `src/app/api/auth/me/route.ts` |
| `GET /api/clinics` | Public | Lists `isActive: true` clinics with active doctors and today's waiting count. | `src/app/api/clinics/route.ts` |
| `GET /api/clinics/[id]` | Public | Returns active clinic details, active doctors + active schedules, today's queue summary. | `src/app/api/clinics/[id]/route.ts` |
| `GET /api/clinics/[id]/queue` | **None** | **Security/Privacy note:** Unauthenticated endpoint returns today's `entries` (including `patientName` and `patientPhone`) without checking `clinic.isActive` or user role. | `src/app/api/clinics/[id]/queue/route.ts` |
| `GET /api/doctors/[id]/availability` | Public | Computes bookable slots from `DoctorSchedule` minus active/completed appointments (checks `doctor.isActive`, does not check `clinic.isActive`). | `src/app/api/doctors/[id]/availability/route.ts` |
| `GET /api/appointments` | `requireUser()` | `PATIENT`: own appointments; `STAFF`: all appointments in `user.clinicId` for `?day=YYYY-MM-DD`. | `src/app/api/appointments/route.ts` |
| `POST /api/appointments` | `requireUser()` (`PATIENT` only) | Books slot for `PATIENT` if doctor & clinic active and no doctor/patient time clash. `STAFF` rejected (`403`). | `src/app/api/appointments/route.ts` |
| `POST /api/appointments/[id]/checkin` | `requireUser()` (Patient owner or same-clinic `STAFF`) | Converts same-day `BOOKED` appointment -> `CHECKED_IN` + creates `QueueEntry`. Rejects duplicates (`409`). | `src/app/api/appointments/[id]/checkin/route.ts` |
| `PATCH /api/appointments/[id]` | `requireUser()` (Patient owner or same-clinic `STAFF`) | Supports `{ action: "cancel" }` only; cancels `BOOKED`/`CHECKED_IN` appointment + linked active `QueueEntry` rows. | `src/app/api/appointments/[id]/route.ts` |
| `POST /api/queue` | `requireUser()` | `PATIENT`: joins active walk-in queue (1 active token/day limit); `STAFF`: registers walk-in patient (`patientId = null`) for `user.clinicId` doctor. | `src/app/api/queue/route.ts` |
| `PATCH /api/queue/[id]` | `requireStaff()` + clinic match | Transitions queue token (`START`, `COMPLETE`, `CANCEL`, `NO_SHOW`) and syncs linked appointment to `COMPLETED`/`CANCELLED`/`NO_SHOW`. | `src/app/api/queue/[id]/route.ts` |
| `GET /api/me/queue` | `requireUser()` | Returns patient's today `QueueEntry` rows with calculated positions and wait minutes. | `src/app/api/me/queue/route.ts` |
| `GET /api/staff/overview` | `requireStaff()` | Returns clinic metadata, active doctor count, day's appointments, ordered queue + positions, and operational stats. | `src/app/api/staff/overview/route.ts` |
| `GET` / `PATCH /api/staff/clinic` | `requireStaff()` | Reads/updates `user.clinicId` metadata (`name`, `description`, `address`, `city`, `phone`, `email`, `openingTime`, `closingTime`, `specialties`). | `src/app/api/staff/clinic/route.ts` |
| `GET` / `POST /api/staff/doctors` | `requireStaff()` | Lists clinic doctors + schedules; creates new doctor + schedules under `user.clinicId`. | `src/app/api/staff/doctors/route.ts` |
| `PATCH` / `DELETE /api/staff/doctors/[id]` | `requireStaff()` + clinic match | Replaces `DoctorSchedule` records and updates doctor profile, or soft-deactivates (`isActive = false`). | `src/app/api/staff/doctors/[id]/route.ts` |

---

## 4. Current Limitations & Operational Impact

| # | Limitation Verified | Technical Evidence | Impact on Frontend & Clinic Operations |
|---|---|---|---|
| 1 | **Only `PATIENT` and `STAFF` roles exist** | `enum Role { PATIENT, STAFF }` (`schema.prisma:10-13`) | All non-patient staff share identical privileges; impossible to differentiate front desk, general staff, doctors, and clinic admins. |
| 2 | **No independent clinic administrator authorization** | `Clinic.adminId` exists (`schema.prisma:64`) but zero guards reference `adminId`. | Any `STAFF` user in a clinic could mutate clinic settings (`/api/staff/clinic`) and doctors (`/api/staff/doctors`); cannot gate sensitive Team/Billing/Ownership actions. |
| 3 | **No Receptionist role** | `requireStaff()` grants flat staff access (`lib/api.ts:50-59`). | Front-desk receptionists must either receive full administrative access or cannot use CareFlow at all. |
| 4 | **No granular staff permissions** | `Role` is coarse; no permissions/capabilities map in `User`, session, or guards. | Frontend cannot enforce least-privilege navigation cleanly, and backend cannot block direct API calls to restricted endpoints. |
| 5 | **No independent doctor authentication** | `Doctor` has no `userId`; no `DOCTOR` role or `/api/doctor/*` routes exist. | Existing UI in `src/components/doctor-portal/*` cannot be wired; doctors cannot log in to view only their own queue, schedule, or appointments. |
| 6 | **No staff invitation system** | `User.clinicId` is only assigned during clinic registration (`register/route.ts:56`) or seeding. | Clinics cannot add employees after creation; `POST /api/auth/register` with `role: "STAFF"` forces creation of a brand-new clinic instead of joining an existing one. |
| 7 | **No team management endpoints** | No `/api/staff/team/*` routes exist. | Administrators cannot view roster, assign roles, revoke pending invites, or manage clinic staff membership. |
| 8 | **No account activation/deactivation controls** | `User` lacks `isActive`/`status` and `tokenVersion`; `getSession()` loads any found user. | When an employee leaves or is suspended, admins cannot block login or invalidate active 7-day JWT sessions without changing DB secrets globally. |
| 9 | **No link between `Doctor` profiles and authenticated `User` accounts** | `Doctor` model (`schema.prisma:77-93`) stores display fields only (`name`, `specialty`). | No deterministic way to scope queries by "currently signed-in doctor" or share a single source of truth between a clinic doctor profile and doctor portal login. |
| 10 | **Self-service clinic registration creates immediately live clinics without verification** | `POST /api/auth/register` creates `Clinic` with `isActive: true` (`register/route.ts:43-52`). | `/register/clinic` Step 3 stays disabled because the backend cannot put clinics into a `PENDING_VERIFICATION` state or capture extra registration metadata (`clinicType`, `state`, `pinCode`, `designation`). |
| 11 | **No audit trail + overly permissive public queue endpoint** | No audit collection; `GET /api/clinics/[id]/queue` exposes `patientName`/`patientPhone` publicly. | Sensitive role changes, cancellations, and access cannot be audited; public queue tracking unnecessarily exposes patient PII (`patientPhone`). |

---

## 5. Proposed Account Architecture

### 5.1 Design Evaluation

1. **Global Role Enums Only (`User.role = PATIENT | CLINIC_ADMIN | RECEPTIONIST | STAFF | DOCTOR`)**
   - *Pros:* Simple for single-clinic MVP.
   - *Cons:* Conflates patient identity vs. clinic employment; fails immediately if a doctor works at two clinics, or if a user is both a patient at Clinic A and staff at Clinic B. Does not store per-clinic `status` (`ACTIVE`/`DEACTIVATED`) or `invitedAt`/`joinedAt`.
2. **Pure Permission-Based Authorization (Custom dynamic ACL tables per user/endpoint)**
   - *Pros:* Maximum flexibility.
   - *Cons:* High UI/API complexity ("unnecessary enterprise complexity"), error-prone configuration for small clinics.
3. **Recommended Hybrid: Minimal Global Account Type + Clinic Membership RBAC (`ClinicMembership`) + Fixed Role Permission Map (+ Optional Future Per-Member Overrides)**

### 5.2 Recommended Architecture **[PROPOSED ARCHITECTURE]**
Keep **one unified `User` authentication table** and **one Sign In page (`/login`)**, separating **account identity** from **clinic employment**:

- **Global `User` Level:**
  - Keeps `accountStatus` (`ACTIVE` | `SUSPENDED`) and `tokenVersion` (`Int`) on `User`.
  - Keeps a coarse global `accountType` / compatibility `role` (or optional `isPlatformAdmin` boolean strictly managed out-of-band for platform clinic verification — see Section 6), while **clinic authority comes exclusively from `ClinicMembership`**, never from a frontend-selected registration flag.
  - Self-registration (`/register`) **only** creates `PATIENT` accounts (or unprivileged personal accounts with zero clinic membership). Public `/api/auth/register` **must stop accepting arbitrary `role: "STAFF"` clinic creation** once the verified onboarding flow or team invitation flow replaces it (see Section 6).
- **Clinic Level (`ClinicMembership` Collection):**
  - Links `userId` + `clinicId` with:
    - `role`: `CLINIC_ADMIN` | `RECEPTIONIST` | `STAFF` | `DOCTOR`
    - `status`: `ACTIVE` | `DEACTIVATED`
    - `isOwner`: `Boolean` (or authoritative sync with `Clinic.adminId`)
    - Optional `doctorId`: `@db.ObjectId` (for `DOCTOR` memberships, linking directly to the clinic's `Doctor` profile).
  - **Multiple-Clinic Future Compatibility:** Modeling membership as a dedicated collection (`@@unique([clinicId, userId])`) immediately unlocks multi-clinic support later (e.g., visiting doctors or regional admins with an `activeClinicId` selector in session/header), while **Phase 1 enforces at most one active clinic membership per clinic employee** (or resolves the single active membership cleanly) to keep current UX and `/api/staff/*` routes simple.
  - **Code-Defined Permission Map + Guard Helpers:** Map each `ClinicMemberRole` to canonical permission strings in TypeScript (`src/lib/permissions.ts`), evaluated server-side on every request via `requireClinicPermission("queue:manage")`. Avoid arbitrary per-checkbox permission matrices on day one for `RECEPTIONIST`, `STAFF`, and `DOCTOR` (`[TEAM DECISION]` whether general `STAFF` gets limited configurable flags later).

### 5.3 Clinic Ownership and Administrator Authorization
1. **Establishing Ownership:** Only created atomically when a clinic is registered (`Clinic.adminId = owner.id` + `ClinicMembership(isOwner = true, role = "CLINIC_ADMIN")`). Never writable from client signup role parameters for arbitrary existing clinics.
2. **Verifying Administrator Privileges:** Server checks `ClinicMembership` where `userId == session.userId && clinicId == targetClinicId && status == "ACTIVE" && role == "CLINIC_ADMIN"`. `Clinic.adminId` represents **legal/billing clinic ownership**; `ClinicMembership(role: CLINIC_ADMIN)` represents **delegated administrative access**. Both ownership (`isOwner: true` / `Clinic.adminId === user.id`) and promoted admins share operational team-management capabilities, while **ownership transfer and clinic closure** require strict owner verification (`Clinic.adminId === actor.id`).
3. **Preventing Removal of Final Administrator:** Before changing an admin's role (`CLINIC_ADMIN` -> anything else) or setting `status = "DEACTIVATED"`, a transactional check must count remaining `ACTIVE` `CLINIC_ADMIN` memberships in that `clinicId` excluding `targetMemberId`. If count `< 1` (or if target is `Clinic.adminId` owner without first transferring ownership), reject with `409 Conflict`: `"Clinic must have at least one active administrator."`
4. **Safe Ownership Transfer:** Dedicated `POST /api/staff/team/transfer-ownership` accessible only to current `Clinic.adminId` owner (re-verifying current password), targeting an `ACTIVE` `CLINIC_ADMIN` member of the same clinic: atomically updates `Clinic.adminId`, old owner `isOwner = false`, new owner `isOwner = true`, and writes `AuditEvent` (`CLINIC_OWNERSHIP_TRANSFERRED`).

---

## 6. Clinic Registration and Verification Requirements

### 6.1 Current vs. Proposed Workflow
- **[VERIFIED EXISTING]:**
  - Backend `POST /api/auth/register` (`role: "STAFF"`) instantly creates both `User` and `Clinic` with `isActive: true` using only `clinicName`, `clinicAddress`, `clinicCity`, `clinicPhone`.
  - Frontend `/register/clinic` (`CareFlow/src/components/clinic-registration-view.tsx`) collects richer fields (`clinicType`, `specialties`, `clinicEmail`, `clinicPhone`, `streetAddress`, `city`, `state`, `pinCode`, administrator `fullName`, `email`, `phone`, `designation`, `password`) but blocks submission on Step 3 because no verification backend exists.
  - `/clinic-onboarding` (`CareFlow/src/components/clinic-onboarding-view.tsx`) shows `"Coming soon"`.

- **[PROPOSED ARCHITECTURE] Six-Step Clinic Onboarding & Verification Flow:**
  1. **Clinic Owner Submits Registration (`POST /api/clinics/register`):** Validates all clinic + owner fields (never trusting client `role` to grant verification), hashes password, creates:
     - `User` (owner, active)
     - `Clinic` with `verificationStatus = "PENDING_VERIFICATION"`, `isActive = false`, `adminId = owner.id` (plus `clinicType`, `state`, `pinCode`, normalized `address`)
     - `ClinicMembership` (`userId = owner.id`, `clinicId = clinic.id`, `role = "CLINIC_ADMIN"`, `status = "ACTIVE"`, `isOwner = true`, `designation`)
  2. **Validation:** Duplicate user email (`409`), invalid phone/PIN/email formats (`400`), strong password (`>= 8` chars), rate limiting per IP/email.
  3. **Pending Verification State:** `Clinic.verificationStatus = PENDING_VERIFICATION`. The owner *can* sign in to see a **"Verification Pending"** status screen and edit/resubmit clinic application details, **but**:
     - Public discovery (`GET /api/clinics`, `GET /api/clinics/[id]`, `GET /api/doctors/[id]/availability`, `POST /api/appointments`, `POST /api/queue`) **excludes non-`APPROVED` clinics**.
     - Operational staff actions (inviting staff, opening queues, accepting bookings) remain gated until `verificationStatus === "APPROVED"`. *(Optionally allow pre-configuring draft doctor profiles while pending — `[TEAM DECISION]`.)*
  4. **Authorized Verification Review:** Transitions `PENDING_VERIFICATION` -> `APPROVED` (sets `isActive = true`, `verifiedAt`, `verifiedByUserId`) or `REJECTED` (sets `rejectionReason`), or `SUSPENDED` post-approval.
  5. **Public Discovery Enabled:** `GET /api/clinics` queries `{ isActive: true, verificationStatus: "APPROVED" }`.
  6. **Administrator Operational Unlock:** Signing in / querying `/api/auth/me` returns `clinic.verificationStatus: "APPROVED"`, unlocking the full `/staff/*` portal.

### 6.2 Verification Authority **[REQUIRED CHANGE / TEAM DECISION]**
- **[VERIFIED EXISTING]:** No CareFlow platform administrator role, admin dashboard, or verification endpoint currently exists.
- **[REQUIRED CHANGE]:** Verification must **never** be self-approvable by a clinic owner or `STAFF` user. Two viable options for platform verification:
  - **Option A (Recommended Minimum for MVP):** Out-of-band / protected internal verification script or admin API key + `isPlatformAdmin Boolean @default(false)` on `User` (assignable only via seed/DB script, never via public API) backing `GET /api/platform/clinics?status=PENDING_VERIFICATION` and `PATCH /api/platform/clinics/[id]/verification` (`APPROVED | REJECTED | SUSPENDED`), logged to `AuditEvent`.
  - **Option B (Manual DB/Ops Tooling initially):** Store `verificationStatus` on `Clinic`, default newly registered clinics to `PENDING_VERIFICATION` (`isActive: false`), and build a minimal internal platform-admin endpoint before opening public `/register/clinic` submissions.

---

## 7. Role and Permission Matrix

**Classification Key:**
- **Allowed**: Permitted clinic-wide for the user's authorized clinic (`ClinicMembership.status === "ACTIVE"` and clinic `APPROVED` + `isActive`).
- **Restricted (Assigned)**: Permitted **only** for records belonging to the user's linked `Doctor` profile (`appointment.doctorId === membership.doctorId` or `queueEntry.doctorId === membership.doctorId`, or own `doctorId` for schedule) or own `patientId` for patients.
- **Denied**: Strictly forbidden (`403 Forbidden`) by server-side guards.
- **Configurable**: Controlled via explicit role/clinic policy `[TEAM DECISION]`.
- **N/A**: Not applicable to that actor context.

| Capability / Operation | Current Implemented State `[VERIFIED EXISTING]` | Clinic Admin `[PROPOSED]` | Receptionist `[PROPOSED]` | Clinic Staff `[PROPOSED]` | Doctor `[PROPOSED]` | Patient `[VERIFIED + PROPOSED]` |
|---|---|---|---|---|---|---|
| **View clinic dashboard (`/api/staff/overview`)** | Any `STAFF` (`requireStaff`) | **Allowed** | **Allowed** | **Allowed** | **Denied** (uses `/api/doctor/overview`) | **Denied** (`403`) |
| **View appointments (`GET /api/appointments`)** | Patient: own; Any `STAFF`: clinic-wide | **Allowed** | **Allowed** | **Allowed** | **Restricted (Assigned)** via `/api/doctor/appointments` | **Restricted (Assigned)** (own only) |
| **Manage appointments (Cancel, `PATCH /api/appointments/[id]`)** | Patient: own; Any `STAFF`: clinic-wide | **Allowed** | **Allowed** | **Configurable** *(Rec: Allowed)* | **Denied** *(or Restricted to own `[TEAM DECISION]`)* | **Restricted (Assigned)** (own only) |
| **Check in patients (`POST /api/appointments/[id]/checkin`)** | Patient: own; Any `STAFF`: clinic-wide | **Allowed** | **Allowed** | **Allowed** | **Denied** *(front-desk operational task)* | **Restricted (Assigned)** (own same-day) |
| **Register walk-ins (`POST /api/queue`)** | Patient: self; Any `STAFF`: clinic-wide | **Allowed** | **Allowed** | **Allowed** | **Denied** | **Restricted (Assigned)** (self only) |
| **View queues (clinic operational queue)** | Any `STAFF` (`overview`); Public `clinics/[id]/queue` | **Allowed** | **Allowed** | **Allowed** | **Restricted (Assigned)** via `/api/doctor/queue` | **Restricted (Assigned)** (`/api/me/queue`; public display tokenized without phone PII) |
| **Manage queues (queue cancellations, desk triage)** | Any `STAFF` (`PATCH /api/queue/[id]`) | **Allowed** | **Allowed** | **Allowed** | **Restricted (Assigned)** | **Denied** (`403`) |
| **Call next patient (`START` on waiting token)** | Any `STAFF` | **Allowed** | **Allowed** | **Configurable** *(Rec: Allowed)* | **Restricted (Assigned)** | **Denied** |
| **Start consultation (`PATCH` `START`)** | Any `STAFF` | **Allowed** *(Desk fallback)* | **Configurable** *(Rec: Allowed for calling next)* | **Configurable** *(Rec: Allowed)* | **Restricted (Assigned)** | **Denied** |
| **Complete consultation (`PATCH` `COMPLETE`)** | Any `STAFF` | **Allowed** *(Desk override)* | **Configurable** *(Rec: Allowed)* | **Configurable** *(Rec: Allowed)* | **Restricted (Assigned)** | **Denied** |
| **Mark no-show (`PATCH` `NO_SHOW`)** | Any `STAFF` | **Allowed** | **Allowed** | **Allowed** | **Restricted (Assigned)** | **Denied** |
| **View doctors (`GET /api/staff/doctors`)** | Any `STAFF` | **Allowed** | **Allowed** *(Read-only)* | **Allowed** *(Read-only)* | **Denied** *(or Read-only clinic roster)* | **Allowed** (Public active doctors only via `/api/clinics/[id]`) |
| **Add doctors (`POST /api/staff/doctors`)** | Any `STAFF` | **Allowed** | **Denied** | **Denied** | **Denied** | **Denied** |
| **Edit / deactivate doctors (`PATCH`/`DELETE /api/staff/doctors/[id]`)** | Any `STAFF` | **Allowed** | **Denied** | **Denied** | **Denied** *(Profile bio/phone configurable later)* | **Denied** |
| **Manage all doctor schedules** | Any `STAFF` | **Allowed** | **Denied** | **Denied** *(or Configurable)* | **Denied** | **Denied** |
| **View own schedule** | Not implemented for doctors | **N/A** (unless also Doctor) | **N/A** | **N/A** | **Restricted (Assigned)** (`/api/doctor/schedule`) | **Denied** |
| **Edit own schedule** | Not implemented (`PATCH /api/staff/doctors/[id]` is `STAFF`) | **N/A** | **N/A** | **N/A** | **Configurable** *(Rec Phase 1: View-only; Clinic Admin manages)* | **N/A** |
| **View clinic information (`GET /api/staff/clinic`)** | Any `STAFF` | **Allowed** | **Allowed** | **Allowed** | **Restricted (Assigned)** (clinic summary in session/overview) | **Allowed** (Public profile fields only) |
| **Edit clinic information (`PATCH /api/staff/clinic`)** | Any `STAFF` | **Allowed** | **Denied** | **Denied** | **Denied** | **Denied** |
| **View team members (`GET /api/staff/team`)** | Not implemented | **Allowed** | **Denied** | **Denied** | **Denied** | **Denied** |
| **Invite team members (`POST /api/staff/team/invitations`)** | Not implemented | **Allowed** | **Denied** | **Denied** | **Denied** | **Denied** |
| **Assign / change team roles (`PATCH /api/staff/team/[memberId]`)** | Not implemented | **Allowed** *(except cannot demote final admin)* | **Denied** | **Denied** | **Denied** | **Denied** |
| **Deactivate / reactivate team members** | Not implemented | **Allowed** *(cannot deactivate self if final admin)* | **Denied** | **Denied** | **Denied** | **Denied** |
| **Manage own profile (name, phone, password)** | Not implemented (`PATCH /api/auth/me` missing) | **Allowed** | **Allowed** | **Allowed** | **Allowed** | **Allowed** |

> **Critical Note on Doctor vs. Desk Consultation Actions:** CareFlow currently assumes reception/staff may also operate consultations from the clinic desk (`StaffQueueView`), whereas in clinics with active doctor accounts, doctors drive `START` / `COMPLETE` / `NO_SHOW` from `/doctor-portal`. Allowing `CLINIC_ADMIN` / `RECEPTIONIST` desk override on queue transitions while restricting `DOCTOR` strictly to their own `doctorId` preserves current operational continuity and avoids breaking single-desk clinics without doctor logins.

---

## 8. Proposed Database Schema (MongoDB + Prisma) **[PROPOSED ARCHITECTURE]**

**Do NOT modify `CareFlow/prisma/schema.prisma` during this task.** Below is the illustrative MongoDB-compatible Prisma schema extension designed to integrate cleanly with existing collections.

### 8.1 Evaluation of Required Concepts
1. **Clinic Membership (`ClinicMembership`)**: **Required.** Decouples user identity from clinic employment, supports per-clinic role + activation status + optional doctor link, and cleanly enables future multi-clinic membership without schema rewrites.
2. **Membership Role (`ClinicMemberRole`)**: **Required.** `CLINIC_ADMIN`, `RECEPTIONIST`, `STAFF`, `DOCTOR`.
3. **Membership Status (`MembershipStatus`)**: **Required.** `ACTIVE`, `DEACTIVATED`. Preserves historical linkage without deleting records.
4. **Global Account Activation (`AccountStatus` + `tokenVersion`)**: **Required.** Allows platform-wide suspension and immediate JWT invalidation on password reset/compromise/deactivation.
5. **Staff Invitation (`StaffInvitation`)**: **Required.** Stores cryptographically hashed single-use invite tokens, role, optional pre-linked `doctorId`, expiry, and revocation status.
6. **Doctor Account Association (`ClinicMembership.doctorId` + optional `Doctor.userId` uniqueness)**: **Required.** Links a `Doctor` record to an authenticated `User` / `ClinicMembership` cleanly without breaking existing unlinked `Doctor` records (walk-in/schedule-only doctors whose doctors don't log in yet stay supported with `doctor.userId = null`).
7. **Clinic Verification Status (`ClinicVerificationStatus`)**: **Required.** `PENDING_VERIFICATION`, `APPROVED`, `REJECTED`, `SUSPENDED` on `Clinic` before self-service clinic registration goes live.
8. **Audit Event (`AuditEvent`)**: **Required (Minimal).** Append-only collection recording actor, clinic, action, target type/ID, and sanitized non-PHI metadata.

### 8.2 Illustrative Prisma Schema Definitions

```prisma
// Additions to existing enums
enum AccountStatus {
  ACTIVE
  SUSPENDED
}

enum ClinicVerificationStatus {
  PENDING_VERIFICATION
  APPROVED
  REJECTED
  SUSPENDED
}

enum ClinicMemberRole {
  CLINIC_ADMIN
  RECEPTIONIST
  STAFF
  DOCTOR
}

enum MembershipStatus {
  ACTIVE
  DEACTIVATED
}

enum InvitationStatus {
  PENDING
  ACCEPTED
  REVOKED
  EXPIRED
}

// Updates to existing User model
// Purpose: Global identity, credentials, account status, and session revocation version.
model User {
  id            String        @id @default(auto()) @map("_id") @db.ObjectId
  name          String
  email         String        @unique
  phone         String?
  passwordHash  String
  role          Role          @default(PATIENT) // Retained for backward compatibility during transition
  accountStatus AccountStatus @default(ACTIVE)
  isPlatformAdmin Boolean     @default(false) // Managed via seed/admin script only; never self-assigned
  tokenVersion  Int           @default(0)     // Incremented on deactivation/password reset/role security events
  clinicId      String?       @db.ObjectId    // Legacy pointer retained during migration; read via ClinicMembership
  createdAt     DateTime      @default(now())
  updatedAt     DateTime      @updatedAt

  clinic        Clinic?            @relation("ClinicStaff", fields: [clinicId], references: [id])
  ownedClinics  Clinic[]           @relation("ClinicAdmin")
  memberships   ClinicMembership[]
  doctorProfile Doctor?            @relation("DoctorUser")
  sentInvites   StaffInvitation[]  @relation("InvitedByUser")
  appointments  Appointment[]
  queueEntries  QueueEntry[]
}

// Updates to existing Clinic model
// Purpose: Stores clinic profile, owner pointer, operational flag, and verification lifecycle.
model Clinic {
  id                 String                   @id @default(auto()) @map("_id") @db.ObjectId
  name               String
  clinicType         String?
  description        String?
  address            String
  city               String
  state              String?
  pinCode            String?
  phone              String
  email              String?
  specialties        String[]
  openingTime        String                   @default("09:00")
  closingTime        String                   @default("18:00")
  adminId            String                   @db.ObjectId
  isActive           Boolean                  @default(true)
  verificationStatus ClinicVerificationStatus @default(PENDING_VERIFICATION)
  verifiedAt         DateTime?
  verifiedByUserId   String?                  @db.ObjectId
  rejectionReason    String?
  createdAt          DateTime                 @default(now())
  updatedAt          DateTime                 @updatedAt

  admin        User               @relation("ClinicAdmin", fields: [adminId], references: [id], onDelete: NoAction, onUpdate: NoAction)
  staff        User[]             @relation("ClinicStaff")
  memberships  ClinicMembership[]
  invitations  StaffInvitation[]
  doctors      Doctor[]
  appointments Appointment[]
  queueEntries QueueEntry[]
  counters     TokenCounter[]
  auditEvents  AuditEvent[]

  @@index([isActive, verificationStatus])
  @@index([city, verificationStatus])
}

// Updates to existing Doctor model
// Purpose: Links clinic clinical profile optionally to a User login without breaking unlinked doctors.
model Doctor {
  id                String   @id @default(auto()) @map("_id") @db.ObjectId
  clinicId          String   @db.ObjectId
  userId            String?  @unique @db.ObjectId // Nullable until doctor accepts invitation / links account
  name              String
  specialty         String
  qualification     String?
  bio               String?
  avgConsultMinutes Int      @default(10)
  isActive          Boolean  @default(true)
  createdAt         DateTime @default(now())
  updatedAt         DateTime @updatedAt

  clinic       Clinic            @relation(fields: [clinicId], references: [id])
  user         User?             @relation("DoctorUser", fields: [userId], references: [id], onDelete: NoAction, onUpdate: NoAction)
  membership   ClinicMembership?
  invitations  StaffInvitation[]
  schedules    DoctorSchedule[]
  appointments Appointment[]
  queueEntries QueueEntry[]

  @@index([clinicId, isActive])
}

// New Model: ClinicMembership
// Purpose: Authoritative source of clinic authorization, role, operational permissions, and status.
model ClinicMembership {
  id            String           @id @default(auto()) @map("_id") @db.ObjectId
  clinicId      String           @db.ObjectId
  userId        String           @db.ObjectId
  role          ClinicMemberRole
  status        MembershipStatus @default(ACTIVE)
  isOwner       Boolean          @default(false)
  designation   String?
  doctorId      String?          @unique @db.ObjectId // Required when role == DOCTOR; enforces 1:1 profile link
  invitedById   String?          @db.ObjectId
  joinedAt      DateTime         @default(now())
  deactivatedAt DateTime?
  updatedAt     DateTime         @updatedAt

  clinic Clinic  @relation(fields: [clinicId], references: [id], onDelete: NoAction, onUpdate: NoAction)
  user   User    @relation(fields: [userId], references: [id], onDelete: NoAction, onUpdate: NoAction)
  doctor Doctor? @relation(fields: [doctorId], references: [id], onDelete: NoAction, onUpdate: NoAction)

  @@unique([clinicId, userId])
  @@index([userId, status])
  @@index([clinicId, role, status])
}

// New Model: StaffInvitation
// Purpose: Secure single-use hashed invitation tokens for onboarding clinic staff & doctors.
model StaffInvitation {
  id              String           @id @default(auto()) @map("_id") @db.ObjectId
  clinicId        String           @db.ObjectId
  email           String           // Normalized lowercase trimmed
  invitedName     String?
  role            ClinicMemberRole
  doctorId        String?          @db.ObjectId // Optional pre-linked Doctor profile when role == DOCTOR
  tokenHash       String           @unique       // SHA-256 hex digest of 32-byte random token; NEVER store raw token
  status          InvitationStatus @default(PENDING)
  invitedByUserId String           @db.ObjectId
  expiresAt       DateTime
  acceptedAt      DateTime?
  acceptedById    String?          @db.ObjectId
  revokedAt       DateTime?
  revokedByUserId String?          @db.ObjectId
  lastSentAt      DateTime         @default(now())
  resendCount     Int              @default(0)
  createdAt       DateTime         @default(now())
  updatedAt       DateTime         @updatedAt

  clinic    Clinic  @relation(fields: [clinicId], references: [id], onDelete: NoAction, onUpdate: NoAction)
  invitedBy User    @relation("InvitedByUser", fields: [invitedByUserId], references: [id], onDelete: NoAction, onUpdate: NoAction)
  doctor    Doctor? @relation(fields: [doctorId], references: [id], onDelete: NoAction, onUpdate: NoAction)

  @@index([clinicId, status, email])
  @@index([expiresAt])
}

// New Model: AuditEvent
// Purpose: Minimal immutable audit log for security-critical clinic and access events (zero PHI).
model AuditEvent {
  id          String   @id @default(auto()) @map("_id") @db.ObjectId
  clinicId    String?  @db.ObjectId
  actorUserId String   @db.ObjectId
  actorRole   String?
  action      String   // e.g., INVITE_CREATED, MEMBER_ROLE_CHANGED, CLINIC_VERIFIED
  targetType  String   // e.g., ClinicMembership, StaffInvitation, Clinic, Appointment, QueueEntry
  targetId    String   @db.ObjectId
  metadata    Json?    // Restricted strictly to IDs, status diffs, role diffs — NO passwords/tokens/clinical notes/phones
  createdAt   DateTime @default(now())

  clinic Clinic? @relation(fields: [clinicId], references: [id], onDelete: NoAction, onUpdate: NoAction)

  @@index([clinicId, createdAt])
  @@index([actorUserId, createdAt])
}
```

### 8.3 MongoDB & Prisma Compatibility Notes
- **Nullable `@unique` in MongoDB:** Prisma generates unique MongoDB indexes. On MongoDB, **a standard unique index allows at most ONE document with `null`** (`userId: null` on `Doctor`, or `doctorId: null` on `ClinicMembership`) unless a **partial unique index** (`partialFilterExpression: { userId: { $type: "objectId" } }`) is applied directly in MongoDB!
  - **[CRITICAL SECURITY & SCHEMA REQUIREMENT]:** Before applying `@unique` on nullable `Doctor.userId` or `ClinicMembership.doctorId`, either:
    1. Create MongoDB **partial unique indexes** (`{ userId: { $exists: true, $type: "objectId" } }`) via an explicit index-setup script and omit Prisma `@unique` on nullable fields while validating uniqueness in application logic + DB index; **or**
    2. Use `db.command({ createIndexes: ... })` cleanly as part of schema provisioning. Without partial filter expressions, creating a second unlinked `Doctor` (`userId: null`) will crash with MongoDB `E11000 duplicate key error`!
- **Referential Integrity & Transactions:** Multi-document updates (accepting invite -> updating `StaffInvitation`, creating `ClinicMembership`, linking `Doctor.userId`) should use `prisma.$transaction([...])`, which requires MongoDB Atlas Replica Set (`mongodb+srv://`, already used by CareFlow).

---

## 9. Existing Data Migration Strategy

Because CareFlow uses MongoDB (`prisma db push`), Prisma SQL migrations (`prisma migrate`) do not apply. Migrations must be **idempotent Node.js scripts** backed up prior to execution. **Do not execute any migration during this task.**

### 9.1 Record-by-Record Handling
1. **`PATIENT` Accounts (`User.role == "PATIENT"`):** Remain `ACTIVE`, no `ClinicMembership` created; `Appointment` and `QueueEntry` relations remain untouched.
2. **Clinic Owners (`Clinic.adminId` matches `User.id`):** Automatically receive `ClinicMembership` with `role: "CLINIC_ADMIN"`, `status: "ACTIVE"`, `isOwner: true`. Note: in `CareFlow/prisma/seed.mjs`, `staff@careflow.health`, `sunrise@careflow.health`, and `greenleaf@careflow.health` are explicitly `Clinic.adminId` owners.
3. **Non-Owner `STAFF` Accounts (`User.role == "STAFF"` where `user.id != clinic.adminId`):** **Do NOT promote to `CLINIC_ADMIN`.** Assign `ClinicMembership` with `role: "STAFF"`, `status: "ACTIVE"`, `isOwner: false`. Flag for clinic owner review if a receptionist or doctor reclassification is desired.
4. **Existing Clinics:** Backfill `verificationStatus = "APPROVED"` for already-active clinics (`isActive: true`) so existing live/seeded clinics remain discoverable without disruption; set `isActive: false` clinics to `SUSPENDED` or `PENDING_VERIFICATION` after review.
5. **Ambiguous Records Requiring Manual Review (Halt/Log Report):**
   - `User` with `role == "STAFF"` and `clinicId == null` (and owns no clinic).
   - `User` with `role == "STAFF"` where `user.clinicId` points to a clinic that has a *different* `adminId`, vs. `user` who owns *multiple* clinics in `ownedClinics`.
   - `Clinic` whose `adminId` points to a missing user or a `PATIENT` user.
6. **`Doctor`, `DoctorSchedule`, `Appointment`, `QueueEntry`:** Left intact (`Doctor.userId` starts as `null`, meaning doctors remain schedulable/bookable in clinic operations without forced user accounts).

### 9.2 Migration Sequence, Backup & Rollback
1. **Backup:** Full `mongodump` / MongoDB Atlas snapshot of all collections before any index/data script runs.
2. **Pre-flight Validation Script (Read-Only):** Scan for ambiguous `STAFF` users, orphaned `clinicId`/`adminId`, and non-replica-set issues; resolve manually if found.
3. **Dual-Read Code Deploy (Backward Compatible):** Deploy additive schema (`prisma db push` + MongoDB partial unique index script on nullable `userId`/`doctorId`), where backend prefers `ClinicMembership` if present and falls back only temporarily if needed.
4. **Idempotent Backfill Script:** Run `upsert` on `ClinicMembership` (`clinicId_userId`) and backfill `Clinic.verificationStatus` / `User.accountStatus` / `User.tokenVersion`. Verify post-migration counts (every `Clinic` must have `>= 1` `ACTIVE` `CLINIC_ADMIN` matching `Clinic.adminId`).
5. **Enforce Strict `ClinicMembership` Mode:** Deploy strict permission guards once verification assertions pass.
6. **Rollback Strategy:** Because `User.role`, `User.clinicId`, and `Clinic.adminId` remain unremoved during the transition phase, rolling back application code restores prior behavior immediately; data snapshot restores MongoDB cleanly if needed.

---

## 10. Clinic Team Management Requirements **[PROPOSED ARCHITECTURE]**

Restricted exclusively to `ACTIVE` `CLINIC_ADMIN` members scoped to their own `clinicId` (on an `APPROVED` clinic):
- **View Team Roster (`GET /api/staff/team`):** Lists all `ClinicMembership` entries (`ACTIVE` and `DEACTIVATED`) for `admin.clinicId` with member `name`, `email`, `phone`, `role`, `status`, `isOwner`, `designation`, `doctorId` (if linked), `joinedAt`, `deactivatedAt`. Excludes `passwordHash` and `tokenVersion`.
- **Invite New Team Members (`POST /api/staff/team/invitations`):** Creates a single-use `StaffInvitation` for `CLINIC_ADMIN`, `RECEPTIONIST`, `STAFF`, or `DOCTOR`. For `DOCTOR`, optionally validates `doctorId` belongs to the same clinic and has no active `userId` or pending conflicting invite.
- **View Pending / Past Invitations (`GET /api/staff/team/invitations`):** Lists clinic invitations (`PENDING`, `ACCEPTED`, `REVOKED`, `EXPIRED`) omitting `tokenHash`. Auto-marks display status `EXPIRED` if `now > expiresAt`.
- **Resend Invitation (`POST /api/staff/team/invitations/[id]/resend`):** Generates a **brand-new** random token & `tokenHash` (invalidating the prior link), resets `expiresAt` (e.g., `+72h`), updates `lastSentAt` and increments `resendCount` (capped, e.g., max 5 resends / cooldown). Only allowed for `PENDING` (or expired unaccepted) invitations belonging to `admin.clinicId`.
- **Revoke Invitation (`DELETE /api/staff/team/invitations/[id]`):** Marks `PENDING` invitation `REVOKED` (`revokedAt`, `revokedByUserId`).
- **Update Role / Doctor Link (`PATCH /api/staff/team/[memberId]`):** Updates `role` (or `status` / `designation` / `doctorId`), enforcing same-clinic scope, preventing final admin removal, and verifying `Clinic.adminId` cannot be demoted without ownership transfer. Increments `User.tokenVersion` (or relies on DB session re-check) so permission downgrades take effect immediately.
- **Deactivate / Reactivate Team Member:** Soft-deactivates (`status = "DEACTIVATED"`, `deactivatedAt = now`) or reactivates (`status = "ACTIVE"`, `deactivatedAt = null`). Cannot self-deactivate if final admin.

---

## 11. Staff Invitation Workflow **[PROPOSED ARCHITECTURE]**

### 11.1 Step-by-Step Lifecycle
1. Admin submits `email` + `role` (+ optional `invitedName`, `doctorId`) to `POST /api/staff/team/invitations`.
2. Backend checks authorization (`CLINIC_ADMIN`), validates role (`CLINIC_ADMIN | RECEPTIONIST | STAFF | DOCTOR`), checks target user isn't already an `ACTIVE` member of the clinic, and cancels/blocks duplicate active `PENDING` invites for the same `(clinicId, email)`.
3. Backend generates `rawToken = crypto.randomBytes(32).toString("base64url")` (256 bits of entropy), computes `tokenHash = sha256(rawToken)`, stores **only `tokenHash`** in `StaffInvitation` (`expiresAt = now + 72 hours`), and dispatches invitation link (`https://<app-origin>/accept-invitation?token=<rawToken>`).
4. **Email Delivery Infrastructure Gap `[VERIFIED EXISTING]`:** CareFlow currently has **no email library (`nodemailer`, Resend, SendGrid, SES) or SMTP env vars** (`package.json`, `.env.example`). Initial backend implementation must introduce an email delivery adapter interface (`sendStaffInvitationEmail(...)`); in local dev only, return/log a non-production dev preview URL strictly gated behind `NODE_ENV === "development"` (never in production JSON responses!).
5. Employee opens `/accept-invitation?token=...` -> frontend validates metadata via `GET /api/auth/invitations/preview?token=...` (rate-limited, returns masked/non-sensitive clinic name, invited email, invited role, without leaking arbitrary CareFlow user existence).
6. Employee submits `POST /api/auth/accept-invitation`:
   - **New user:** supplies `token`, `name`, `password`, optional `phone`. Backend creates `User` (`accountStatus = "ACTIVE"`), sets email as verified (proved by possession of emailed token).
   - **Existing user (logged in or supplying credentials):** `[SECURITY CRITICAL]` Must **never** auto-link an existing account by email alone without proving ownership of that account! Either require the user to be **authenticated as the matching email** OR verify their existing `password` during acceptance (`409` / prompt login if email exists and user isn't signed in as that user).
7. Transaction marks `StaffInvitation.status = "ACCEPTED"`, sets `acceptedAt` & `acceptedById`, creates/activates `ClinicMembership` (single-clinic check in Phase 1: reject if user already has an `ACTIVE` membership at another clinic unless multi-clinic switching is enabled `[TEAM DECISION]`), links `Doctor.userId` if `doctorId` was specified (or creates/links doctor profile), creates session cookie, and writes `AuditEvent`.

### 11.2 Security Controls for Invitations
- **Hashed Token Storage:** Store SHA-256 hash; raw token exists only transiently at creation/resend.
- **Expiration & Single-Use Enforcement:** Reject if `now > expiresAt` or `status !== "PENDING"`. Perform atomic `updateMany` with `{ id, status: "PENDING", expiresAt: { gt: now } }` -> `{ status: "ACCEPTED" }`; if `count !== 1`, abort transaction (prevents race-condition replay).
- **Email Matching Enforcement:** If accepting while signed in or for an existing account, `user.email.toLowerCase() === invitation.email.toLowerCase()`.
- **Role Escalation Prevention:** Never read `role` from acceptance request payload; always read `invitation.role` from DB.
- **Rate Limiting:** Throttle `/api/auth/invitations/preview` and `/api/auth/accept-invitation` (e.g., 10 attempts / 15 min per IP & token prefix) to prevent brute-force/account enumeration; throttle `/invitations` creation/resend per clinic (e.g., max 20/hour).

---

## 12. Receptionist Account Requirements **[PROPOSED ARCHITECTURE]**

- **Operational Scope:** Front-desk intake, appointment management, patient arrival check-in, walk-in registration, clinic queue orchestration (`Call Next`, desk `START`/`COMPLETE`/`NO_SHOW`/`CANCEL`), and read-only access to clinic summary and doctor rosters/schedules.
- **Explicit Restrictions (Server-Enforced `403`):**
  - Cannot access `/api/staff/team*` (view/invite/edit/deactivate team members or admins).
  - Cannot `POST`/`PATCH`/`DELETE` `/api/staff/doctors*` (creating doctors, changing schedules, deactivating doctors).
  - Cannot `PATCH /api/staff/clinic` (modifying clinic hours, address, info) or transfer ownership.
  - Cannot access clinics outside `membership.clinicId`.
  - Cannot access clinical records outside CareFlow's operational scope.
- **Required Backend API Adjustments:** Replace generic `requireStaff()` on sensitive endpoints with explicit permission guards (e.g., `requirePermission("doctors:write")`, `requirePermission("clinic:write")`, `requirePermission("team:manage")`), while keeping operational endpoints (`appointments`, `checkin`, `queue`, `overview`, read-only `doctors` & `clinic`) accessible via `requirePermission("operations:read" | "queue:manage" | "appointments:manage")`.

---

## 13. Clinic Staff Account Requirements **[PROPOSED ARCHITECTURE]**

- **Role Definition:** General non-admin clinic personnel assisting with desk/patient flow (`CLINIC_STAFF` / `STAFF` membership role).
- **Default Permissions (Principle of Least Privilege):**
  - View dashboard (`overview`), view appointments, check in patients, register walk-ins, view/manage queue (`START`, `NO_SHOW`, `COMPLETE`, `CANCEL` — configurable policy), view doctors/schedules, view clinic info, manage own profile.
  - **Denied by default:** Team management, role assignment, clinic info editing (`PATCH /api/staff/clinic`), doctor creation/deletion/schedule editing.
- **Fixed vs. Configurable Recommendation:** **Start with fixed code-defined permissions per role** for Phase 1. Keep `ClinicMemberRole` distinct (`RECEPTIONIST` vs. `STAFF`) so admins have semantic titles and future releases can optionally restrict `STAFF` from appointment cancellation or consultation completion without breaking schema.

---

## 14. Independent Doctor Account Requirements **[PROPOSED ARCHITECTURE]**

- **Relationship Architecture:**
  - `User` (1) <---> (0..1) `ClinicMembership` (`role = "DOCTOR"`, `doctorId = Doctor.id`) <---> (0..1) `Doctor` (`userId = User.id`).
  - **Optional / Decoupled Profile:** A clinic can still maintain `Doctor` profiles *without* login accounts (`Doctor.userId = null`) so existing clinics don't break if a consulting doctor doesn't use the app.
  - **1:1 Consistency:** In Phase 1, `Doctor.userId` and `ClinicMembership.doctorId` must match within the **same `clinicId`** (`doctor.clinicId === membership.clinicId`).
- **Doctor-Scoped Capabilities (`GET /api/doctor/*`):**
  - `GET /api/doctor/overview`: Returns doctor's clinic summary, linked `Doctor` profile, today's stats (`todayAppointments`, `waitingPatients`, `completedConsultations`, `remainingAppointments`), `appointments`, `queueEntries`, `currentConsultation`, `nowServingToken`, `nextEligiblePatient` (matching `CareFlow/src/components/doctor-portal/doctor-types.ts` `DoctorWorkspaceSnapshot`!).
  - `GET /api/doctor/appointments`: Returns appointments filtered strictly by `{ clinicId: membership.clinicId, doctorId: membership.doctorId, day }`.
  - `GET /api/doctor/queue`: Returns queue entries filtered strictly by `{ clinicId: membership.clinicId, doctorId: membership.doctorId, day }` with queue positions computed **for that doctor's queue**, not the clinic-wide queue! *(Note: `buildQueuePositions` in `src/lib/queue.ts` currently assumes one queue stream; for doctor-scoped views, filter `rows` to `entry.doctorId === membership.doctorId` before `buildQueuePositions`!)*
  - `GET /api/doctor/schedule`: Returns `DoctorSchedule` rows where `doctorId === membership.doctorId`. (Schedule editing stays with `CLINIC_ADMIN` initially; self-service toggle is an optional future improvement.)
  - Queue Consultation Transitions (`PATCH /api/queue/[id]`): Doctor may execute `START`, `COMPLETE`, `NO_SHOW` **only if `entry.doctorId === membership.doctorId && entry.clinicId === membership.clinicId`**.
- **Strict Tenant & Record Isolation:** Doctors **must never** see other doctors' patients, appointments, or queues at the same clinic (`doctorId` filter enforced unconditionally server-side), nor access `/api/staff/*` management/team routes, nor manage medical records/prescriptions/diagnoses (explicitly out of scope).

---

## 15. Complete Proposed API Contracts **[REQUIRED CHANGE]**

All proposed endpoints reuse CareFlow conventions: JSON request/response bodies, Zod validation, `24`-hex ObjectId checks, `ApiError` `{ error: string }` formatting, and cookie auth.

| Endpoint | Auth & Permission | Parameters / Request Body | Response (`200`/`201`) & Errors | Clinic Isolation & DB Ops |
|---|---|---|---|---|
| **`GET /api/staff/team`** | `requireClinicPermission("team:read")` (`CLINIC_ADMIN`) | Query: `?status=ACTIVE\|DEACTIVATED` | `{ members: [{ id, userId, name, email, phone, role, status, isOwner, designation, doctorId, doctorName, joinedAt, deactivatedAt }] }` | Queries `ClinicMembership` strictly `where: { clinicId: membership.clinicId }`. |
| **`POST /api/staff/team/invitations`** | `requireClinicPermission("team:invite")` (`CLINIC_ADMIN`) | Body: `{ email, role: "CLINIC_ADMIN"\|"RECEPTIONIST"\|"STAFF"\|"DOCTOR", invitedName?, doctorId? }` | `201`: `{ invitation: { id, email, role, status, doctorId, expiresAt, createdAt } }` (+ dev preview link only if `NODE_ENV === "development"`). Errors: `400` bad role/doctor link, `403` clinic not `APPROVED`, `409` active member or pending invite exists, `429` rate limit. | Validates `doctorId` belongs to same `clinicId` and unlinked; hashes 32-byte token into `StaffInvitation`; creates `AuditEvent`. |
| **`GET /api/staff/team/invitations`** | `requireClinicPermission("team:read")` (`CLINIC_ADMIN`) | Optional `?status=PENDING\|ACCEPTED\|REVOKED\|EXPIRED` | `200`: `{ invitations: [...] }` (never exposes `tokenHash`). | `where: { clinicId: membership.clinicId }`. |
| **`POST /api/staff/team/invitations/[id]/resend`** | `requireClinicPermission("team:invite")` (`CLINIC_ADMIN`) | Path `id` (ObjectId) | `200`: `{ invitation: { id, expiresAt, lastSentAt, resendCount } }`. Errors: `404` missing/wrong clinic, `400` already `ACCEPTED`/`REVOKED`, `429` cooldown/max resends exceeded. | Verifies `invite.clinicId === membership.clinicId`; rotates `tokenHash`, extends `expiresAt`. |
| **`DELETE /api/staff/team/invitations/[id]`** | `requireClinicPermission("team:invite")` (`CLINIC_ADMIN`) | Path `id` (ObjectId) | `200`: `{ ok: true }`. Errors: `404` wrong clinic/missing, `400` already accepted/revoked. | Sets `status: "REVOKED"`, `revokedAt`, writes `AuditEvent`. |
| **`PATCH /api/staff/team/[memberId]`** | `requireClinicPermission("team:manage")` (`CLINIC_ADMIN`) | Path `memberId`; Body: `{ role?, status?: "ACTIVE"\|"DEACTIVATED", designation?, doctorId?: string \| null }` | `200`: `{ member: { ... } }`. Errors: `403`, `404` wrong clinic, `409` final admin demotion/deactivation or clinic owner change attempt or doctor already linked. | Checks `target.clinicId === actor.clinicId`; verifies `>= 1` remaining active admin; if `DOCTOR` requires valid unlinked same-clinic `doctorId`; increments `target.user.tokenVersion`; writes `AuditEvent`. |
| **`GET /api/auth/invitations/preview`** | Public (rate-limited) | Query: `?token=<rawToken>` | `200`: `{ valid: true, clinicName, role, expiresAt, emailHint }` (do NOT expose whether email exists as a CareFlow user to prevent account enumeration!). `400`/`404`/`410` invalid/expired/revoked. | Hashes `token` -> looks up `StaffInvitation` by `tokenHash`. |
| **`POST /api/auth/accept-invitation`** | Public or authenticated matching user (rate-limited) | Body: `{ token, name?, phone?, password? }` (if existing user & unauthenticated: `{ token, password }` verifies existing password OR requires login first) | `201`/`200`: `{ user: SessionUser }` + sets `careflow_session` cookie. Errors: `400` expired/revoked/already used, `401` existing account wrong password, `409` email belongs to existing user while signed in as different user OR user already active at another clinic. | Atomic `$transaction`: lock `PENDING` + unexpired invite -> `ACCEPTED`, create/verify `User`, create `ClinicMembership`, link `Doctor.userId`, write `AuditEvent`. |
| **`POST /api/clinics/register`** | Public (rate-limited) | Body matching `ClinicRegistrationView`: clinic (`name`, `clinicType`, `specialties`, `email`, `phone`, `address`, `city`, `state`, `pinCode`) + owner (`name`, `email`, `phone`, `designation`, `password`) | `201`: `{ user: SessionUser, clinic: { id, name, verificationStatus: "PENDING_VERIFICATION" } }`. Errors: `400`, `409` duplicate email. | Creates `User`, `Clinic(PENDING_VERIFICATION, isActive: false)`, `ClinicMembership(CLINIC_ADMIN, isOwner: true)`, creates `AuditEvent`, creates session cookie. |
| **`GET /api/doctor/overview`** | `requireClinicRole("DOCTOR")` | Query: `?day=YYYY-MM-DD` | `200`: `DoctorWorkspaceSnapshot` (`day`, `session: { userId, email, phone, doctor, clinic }`, `stats`, `appointments`, `queueEntries`, `currentConsultation`, `nowServingToken`, `nextEligiblePatient`). | Strictly filters `clinicId == membership.clinicId` AND `doctorId == membership.doctorId`. |
| **`GET /api/doctor/appointments`** | `requireClinicRole("DOCTOR")` | Query: `?day=YYYY-MM-DD` | `200`: `{ day, appointments }` | Same strict `{ clinicId, doctorId, day }` filter. |
| **`GET /api/doctor/queue`** | `requireClinicRole("DOCTOR")` | Query: `?day=YYYY-MM-DD` | `200`: `{ day, entries, currentConsultation, nextEligiblePatient }` | Same strict `{ clinicId, doctorId, day }` filter + per-doctor `buildQueuePositions`. |
| **`GET /api/doctor/schedule`** | `requireClinicRole("DOCTOR")` | None | `200`: `{ doctor: { id, name, specialty, avgConsultMinutes }, schedules: [...] }` | Queries `DoctorSchedule where: { doctorId: membership.doctorId }`. |
| **`PATCH /api/auth/me`** | `requireUser()` | Body: `{ name?, phone?, currentPassword?, newPassword? }` | `200`: `{ user: SessionUser }` | Allows every authenticated role (`PATIENT`, `CLINIC_ADMIN`, `RECEPTIONIST`, `STAFF`, `DOCTOR`) to manage own profile; increments `tokenVersion` on password change. |

> **Required Changes to Existing Routes:**
> - `PATCH /api/appointments/[id]`, `POST /api/appointments/[id]/checkin`, `POST /api/queue`, `PATCH /api/queue/[id]`, `GET /api/appointments`, `/api/staff/*` must migrate from `requireStaff()` to granular `requirePermission(...)` + `clinic.verificationStatus === "APPROVED"` + `doctorId` scoping for `DOCTOR` role.
> - `GET /api/clinics/[id]/queue` must stop returning `patientPhone` / unmasked `patientName` without staff authentication (or return masked display tokens like `"T-001"` + status for public waiting-room screens, reserving names/phones for authenticated clinic staff).
> - `POST /api/auth/register` must restrict self-service registration strictly to `PATIENT` once `POST /api/clinics/register` replaces inline clinic creation (`[TEAM DECISION]`).

---

## 16. Authentication and Session Requirements

1. **Unified Sign-In (`POST /api/auth/login`) & Session Endpoint (`GET /api/auth/me`):**
   - Preserve the single `/login` route and `careflow_session` HTTP-only JWT cookie.
   - Embed `{ sub: user.id, tv: user.tokenVersion }` in the JWT payload (never store authoritative roles/permissions in JWT claims as trustable truth).
   - Remove the insecure default `AUTH_SECRET` fallback in production (`throw` at startup if `NODE_ENV === "production"` and `!process.env.AUTH_SECRET`).
2. **Expanded `SessionUser` Shape Returned by `/api/auth/me`, `/login`, `/register`, `/accept-invitation`:**

```ts
export type SessionUser = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  accountStatus: "ACTIVE" | "SUSPENDED";
  // Legacy compatibility field during transition:
  role: "PATIENT" | "STAFF";
  clinicId: string | null;
  // Authoritative multi-role context:
  membership: {
    id: string;
    clinicId: string;
    clinicName: string;
    clinicVerificationStatus: "PENDING_VERIFICATION" | "APPROVED" | "REJECTED" | "SUSPENDED";
    clinicIsActive: boolean;
    role: "CLINIC_ADMIN" | "RECEPTIONIST" | "STAFF" | "DOCTOR";
    status: "ACTIVE" | "DEACTIVATED";
    isOwner: boolean;
    doctorId: string | null;
    permissions: string[];
  } | null;
  redirectTo: string; // Server-computed default destination ("/", "/staff/dashboard", "/doctor", "/clinic-onboarding")
};
```

3. **Immediate Session & Permission Enforcement:**
   - Every `getSession()` call queries `User` + active `ClinicMembership` + `Clinic`.
   - Reject (`null` -> `401`) if `user.accountStatus !== "ACTIVE"` OR `(payload.tv !== undefined && payload.tv !== user.tokenVersion)`.
   - If a user's `ClinicMembership.status === "DEACTIVATED"`, reject clinic-portal API calls with `403` (`"Your clinic access has been deactivated."`) and omit active membership permissions (or invalidate clinic session cleanly).
   - Frontend `completeAuth` and `LoginView` route using `membership.role` / `redirectTo`: `DOCTOR` -> `/doctor`, `CLINIC_ADMIN | RECEPTIONIST | STAFF` on `APPROVED` clinic -> `/staff/dashboard`, pending/rejected clinic -> `/clinic-onboarding` (status view), `PATIENT` -> `/` or `/my-visits`.

---

## 17. Account Lifecycle Requirements

| Lifecycle Event | Where Status Lives | Required System Behavior |
|---|---|---|
| **Employee leaves clinic / deactivated by admin** | `ClinicMembership.status = DEACTIVATED` (+ increment `User.tokenVersion` if single-clinic) | Blocks all `/api/staff/*`, `/api/doctor/*`, and clinic `/api/appointments/*` / `/api/queue/*` access immediately; clears active session cookies if `tokenVersion` mismatched; preserves user record, audit trail, historical appointments, and queue entries. |
| **Platform account suspended** | `User.accountStatus = SUSPENDED` + increment `User.tokenVersion` | `POST /api/auth/login` rejects (`403`); `getSession()` returns `null` (`401`). |
| **Employee reactivated** | `ClinicMembership.status = ACTIVE`, `deactivatedAt = null` | User signs in again via `/login` and regains permissions matching their membership role. |
| **Doctor profile deactivated (`Doctor.isActive = false`)** | `Doctor.isActive` | Hides doctor from public booking and clinic walk-in creation, preserves historical appointments/schedules; **[TEAM DECISION]**: decide whether linked `ClinicMembership` stays `ACTIVE` (doctor can view historical schedule/appointments read-only) or auto-deactivates. Recommended: keep login separable or explicitly cascade with confirmation. |
| **Clinic loses verification / suspended (`SUSPENDED` / `isActive = false`)** | `Clinic.verificationStatus` / `Clinic.isActive` | Removes clinic from `GET /api/clinics` & public booking; blocks new walk-ins/check-ins; allows read-only view or displays clinic suspension banner to admin. |
| **Deletion prohibition** | All operational records | Never hard-delete `User`, `Clinic`, `ClinicMembership`, `Doctor`, or `Appointment` when historical `Appointment`/`QueueEntry`/`AuditEvent` rows exist; use soft deactivation only. |

---

## 18. Security and Clinic Isolation Requirements

1. **Tenant Isolation Everywhere:** Never trust `clinicId` from query string or request body in staff/doctor routes. Always derive `clinicId` strictly from the verified server-side `ClinicMembership`.
2. **Object-Level Authorization (IDOR Prevention):** Every `[id]` route (`appointments/[id]`, `queue/[id]`, `staff/doctors/[id]`, `staff/team/[memberId]`, `staff/team/invitations/[id]`) must fetch the target record and assert `record.clinicId === actorMembership.clinicId` (returning `404` or `403` before leaking existence across clinics).
3. **Doctor Record Scoping:** For `DOCTOR` memberships, add mandatory `doctorId === actorMembership.doctorId` checks alongside `clinicId`.
4. **Role & Ownership Guards:**
   - Reject attempts by non-`CLINIC_ADMIN` to read/write team, clinic settings, or doctor records (`403`).
   - Never derive `role`, `isOwner`, or `verificationStatus` from registration payloads (`register` must ignore/reject privileged role escalation).
   - Prevent self-lockout by blocking demotion/deactivation of the last `ACTIVE` `CLINIC_ADMIN`.
5. **Authentication Hygiene:** Enforce strong `AUTH_SECRET` in production, generic `"Invalid email or password."` messages on login, rate-limiting on `/login`, `/clinics/register`, `/invitations/preview`, and `/accept-invitation`, and `crypto.timingSafeEqual` for any raw API secret comparisons.
6. **Public Queue PII Redaction:** Patch `GET /api/clinics/[id]/queue` so unauthenticated callers do not receive `patientPhone` (and consider masking `patientName` to initials or token code unless authenticated staff).
7. **Frontend Navigation Is Not Security:** Hiding sidebar items for `RECEPTIONIST` or `STAFF` is strictly UX; every route handler must enforce authorization independently.

---

## 19. Audit Logging Requirements

### 19.1 Essential Initial Events (`AuditEvent`)
- `CLINIC_REGISTERED` / `CLINIC_VERIFICATION_CHANGED` (`APPROVED` / `REJECTED` / `SUSPENDED`)
- `CLINIC_SETTINGS_UPDATED` / `CLINIC_OWNERSHIP_TRANSFERRED`
- `STAFF_INVITATION_CREATED` / `STAFF_INVITATION_RESENT` / `STAFF_INVITATION_REVOKED` / `STAFF_INVITATION_ACCEPTED`
- `TEAM_MEMBER_ROLE_CHANGED` / `TEAM_MEMBER_DEACTIVATED` / `TEAM_MEMBER_REACTIVATED`
- `DOCTOR_PROFILE_CREATED` / `DOCTOR_PROFILE_DEACTIVATED` / `DOCTOR_ACCOUNT_LINKED`
- Sensitive operational overrides: `APPOINTMENT_CANCELLED_BY_STAFF`, `QUEUE_ENTRY_CANCELLED_OR_NO_SHOW`

### 19.2 Data Minimization Rules
- **NEVER log:** passwords, `passwordHash`, JWTs, raw invitation tokens, `tokenHash`, patient phone numbers, emails of uninvolved patients, appointment `reason` text, or clinical notes.
- Store only IDs, enum values (`fromRole` -> `toRole`, `fromStatus` -> `toStatus`), and timestamps.

---

## 20. Frontend Integration Dependencies

| Planned Frontend Feature | Required Backend API(s) | Required Auth & Permission | Required Response Fields & Readiness |
|---|---|---|---|
| **Clinic Registration Submission (`/register/clinic`)** | `POST /api/clinics/register` | Public (rate-limited) | `{ user, clinic: { verificationStatus } }` — **Blocked on backend** (`PENDING_VERIFICATION` workflow missing). |
| **Team Management Page & Roster** | `GET /api/staff/team`, `GET /api/staff/team/invitations` | `CLINIC_ADMIN` (`team:read`) | Member ID, role, status, `isOwner`, `doctorId`; invite status, expiry, `resendCount` — **Blocked on backend**. |
| **Invite Staff Dialog & Controls** | `POST /api/staff/team/invitations`, `.../resend`, `DELETE .../invitations/[id]` | `CLINIC_ADMIN` (`team:invite`) | Same-clinic active unlinked doctors list (`/api/staff/doctors`); `409` duplicate errors, `429` rate-limit errors — **Blocked on backend**. |
| **Role Assignment & Member Activation Controls** | `PATCH /api/staff/team/[memberId]` | `CLINIC_ADMIN` (`team:manage`) | Updated member; clear `409` error messages for last-admin / owner protection — **Blocked on backend**. |
| **Staff Invitation Acceptance Page (`/accept-invitation`)** | `GET /api/auth/invitations/preview`, `POST /api/auth/accept-invitation` | Public / existing user proof | Clinic name, role, email mask, expiry; handles `410` expired/revoked, `409` existing account login prompt — **Blocked on backend**. |
| **Permission-Based Clinic Sidebar & Receptionist/Staff Dashboard** | `GET /api/auth/me` + filtered `/api/staff/*` | `ACTIVE` `ClinicMembership` | `membership.role`, `membership.permissions[]`, `clinicVerificationStatus` — **Blocked on backend** (`SessionUser` lacks `membership`/`permissions`). |
| **Independent Doctor Portal (`src/components/doctor-portal/*`)** | `GET /api/doctor/overview`, `/appointments`, `/queue`, `/schedule`, `PATCH /api/queue/[id]` | `DOCTOR` + linked `doctorId` | Matches existing `DoctorWorkspaceSnapshot` type in `doctor-types.ts` — **Frontend components exist; blocked on backend endpoints**. |
| **Account Profile Page (`/profile`)** | `PATCH /api/auth/me` | Any `requireUser()` | Updated `SessionUser`; handles password confirmation errors — **Blocked on backend**. |

---

## 21. Testing Requirements (Non-Destructive Specification)

Use isolated test database/fixtures (`careflow_test`), never production data:
1. **Authorization Matrix Tests:** Verify every endpoint against `CLINIC_ADMIN`, `RECEPTIONIST`, `STAFF`, `DOCTOR`, `PATIENT`, and unauthenticated calls (`401`/`403` negative cases + `200`/`201` positive cases).
2. **Cross-Clinic Tenant Isolation (IDOR):** Clinic A admin/receptionist/doctor attempting to read/mutate Clinic B appointments, queue entries, doctors, invitations, or team members must receive `403`/`404` across every route.
3. **Doctor Data Isolation:** Doctor 1 at Clinic A attempting to call `PATCH /api/queue/[id]` on Doctor 2's patient at Clinic A must fail (`403`); `GET /api/doctor/*` must return zero records belonging to Doctor 2.
4. **Invitation Security Lifecycle:** Expired token fails (`400`/`410`); second acceptance fails (replay prevented); revoked invite fails; resend invalidates prior token; wrong email or unauthenticated existing account fails (`401`/`409`); payload `role` tampering is ignored.
5. **Deactivation & Session Revocation:** Deactivated `ClinicMembership` or `SUSPENDED` user with a previously valid JWT receives `401`/`403` on the very next request; historical appointments/queue entries remain intact.
6. **Admin & Ownership Safety:** Last active `CLINIC_ADMIN` cannot demote or deactivate self (`409`); non-owner admin cannot transfer ownership (`403`).
7. **Clinic Verification Gate:** `PENDING_VERIFICATION` / `REJECTED` clinic is hidden from `/api/clinics`, `/api/clinics/[id]`, `/api/doctors/[id]/availability`, `POST /api/appointments`, and `POST /api/queue`.
8. **Existing Workflow Regression:** Seeded patient booking -> check-in -> queue `START` -> `COMPLETE`/`NO_SHOW`/`CANCEL` -> doctor creation & schedule editing all continue passing.

---

## 22. Prioritized Implementation Roadmap

Evaluating the suggested sequence against real codebase dependencies, **Clinic Verification** belongs directly after (or coupled with) Phase A's membership schema before enabling public `/register/clinic` submissions, and **Security Hardening** (removing public `patientPhone` exposure on `GET /api/clinics/[id]/queue` + enforcing production `AUTH_SECRET`) belongs in Phase B.

| Phase | Objective | Schema & API Changes | Security Requirements | Dependencies | Acceptance Criteria | Complexity |
|---|---|---|---|---|---|---|
| **Phase A: Clinic Ownership & Membership Architecture** | Introduce `ClinicMembership`, `AccountStatus`, `tokenVersion`, `Doctor.userId`, partial unique MongoDB indexes, and data backfill. | Schema (`ClinicMembership`, `User` & `Doctor` fields), dual-read helpers, migration script. | Preserve `Clinic.adminId` ownership; never promote non-owner `STAFF` to `CLINIC_ADMIN`. | Full MongoDB backup + Atlas replica set. | Every clinic has >=1 `ACTIVE` `CLINIC_ADMIN`; unlinked `Doctor` creation still works without null-unique error. | Medium |
| **Phase V (Prerequisite for Public Onboarding): Clinic Registration & Verification** | Support `PENDING_VERIFICATION` -> `APPROVED`/`REJECTED` workflow and `/api/clinics/register`. | `ClinicVerificationStatus` + extended clinic fields, `/api/clinics/register`, public query filters, internal verify route. | Owners cannot self-approve; unapproved clinics excluded from public discovery & booking. | Phase A (`ClinicMembership`). | Pending clinic hidden publicly; approved clinic unlocks `/staff/*`. | Medium |
| **Phase B: Server-Side Role & Permission Enforcement** | Enforce per-endpoint permissions, expanded `SessionUser`, session `tokenVersion` checks, and queue PII redaction. | `src/lib/permissions.ts`, refactor `requireStaff()`, update `/api/auth/me` & `/login`, mask `/clinics/[id]/queue`. | Strict server-side RBAC, strong prod `AUTH_SECRET`, immediate deactivation blocking. | Phase A. | Unauthorized role receives `403`; public queue leaks zero phone PII. | Medium |
| **Phase C: Team Management & Invitation System** | Implement team roster/role updates and hashed single-use invitation workflow. | `StaffInvitation` model, `/api/staff/team/*`, `/api/auth/invitations/preview`, `/api/auth/accept-invitation`, email adapter. | SHA-256 hashed tokens, expiry, atomic single-use, final-admin guard, rate limiting. | Phases A & B + email provider choice. | Invite accept creates/links member once; revoked/expired invites rejected; final admin protected. | High |
| **Phase D: Receptionist & Clinic Staff Integration** | Expose distinct `RECEPTIONIST` / `STAFF` permission sets + self-service profile updates. | Route guard updates + `PATCH /api/auth/me`. | Least-privilege denial on `/staff/team*`, `/staff/clinic` PATCH, `/staff/doctors*` write. | Phases B & C. | Receptionist/staff operate daily queue & appointments while admin-only APIs return `403`. | Low–Med |
| **Phase E: Independent Doctor Authentication & APIs** | Enable `DOCTOR` portal logins scoped strictly to their own `Doctor` profile. | `/api/doctor/overview`, `/appointments`, `/queue`, `/schedule`; doctor scoping in `PATCH /api/queue/[id]`. | Enforce `doctorId === membership.doctorId` + per-doctor wait-time computation. | Phases A, B, C. | Doctor sees and transitions only their assigned visits/queue; cross-doctor returns `403`. | Medium |
| **Phase F: Audit Logging, Security Testing & Regression Verification** | Add minimal `AuditEvent` writes and execute automated RBAC/isolation/lifecycle test suite. | `AuditEvent` model & logger; automated test suite covering Section 21. | Log zero passwords/tokens/PHI/clinical notes. | Phases B–E. | Full positive/negative security test suite & workflow regression pass. | Medium |

---

## 23. Acceptance Criteria

1. All 5 actors (`PATIENT`, `CLINIC_ADMIN`, `RECEPTIONIST`, `STAFF`, `DOCTOR`) authenticate via the single `/login` + `/api/auth/login` flow with server-verified `membership` & `permissions` returned on `/api/auth/me`.
2. Zero endpoints rely on client-provided `role` or `clinicId` for authorization, and zero `ADMIN`-only routes remain accessible to `RECEPTIONIST`, `STAFF`, or `DOCTOR`.
3. Cross-clinic access and cross-doctor access (for `DOCTOR` tokens) return `403`/`404` in automated tests across every clinic and doctor endpoint.
4. Invitations store only SHA-256 `tokenHash`, expire reliably, reject replay after single acceptance or revocation, and verify account ownership before linking existing accounts.
5. Deactivating a clinic member immediately blocks clinic portal requests while preserving all historical visits/tokens, and the final active `CLINIC_ADMIN` cannot be removed without an explicit ownership transfer.
6. Self-service registered clinics enter `PENDING_VERIFICATION` and remain hidden from public discovery until approved.

---

## 24. Open Architectural Decisions `[TEAM DECISION]`

1. **Email Provider Selection:** Choose Resend, Postmark, AWS SES, or SMTP (`nodemailer`) for invitation delivery + password resets.
2. **Clinic Verification Operations Model:** Approve whether clinic verification is handled initially via a protected internal platform-admin route + CLI script or a minimal `/admin/clinics` review UI.
3. **Receptionist / Clinic Staff Consultation Controls:** Decide whether `RECEPTIONIST` and `STAFF` retain desk override permissions for `COMPLETE` alongside `DOCTOR`, or whether `COMPLETE` is restricted to `DOCTOR` when a doctor has an active linked user account.
4. **Doctor Self-Schedule Management:** Confirm whether Phase E launches with read-only `GET /api/doctor/schedule` (admin edits schedules) or allows doctors to toggle/edit their own slots.
5. **Multi-Clinic Membership UX:** Confirm Phase 1 enforces 1 active clinic membership per staff/doctor user (rejecting acceptance of a second clinic invite with `409`), deferring clinic-switcher UI to Phase 2.
6. **Legacy `POST /api/auth/register` Removal:** Decide when to remove `STAFF` branch from `/api/auth/register` after `POST /api/clinics/register` is live so unverified clinics cannot bypass verification via direct API calls.

---

## 25. Risks and Limitations

- **MongoDB Null-Unique Pitfall:** Applying Prisma `@unique` blindly to nullable `Doctor.userId` or `ClinicMembership.doctorId` breaks creation of unlinked doctors on MongoDB unless partial unique indexes are created.
- **No Transactional Rollback Without Replica Set:** Multi-step acceptance/ownership transfer relies on MongoDB Atlas replica set transactions (`$transaction`); local standalone `mongod` without `--replSet` will fail transactions.
- **Public Queue Privacy Leak Today:** Until `GET /api/clinics/[id]/queue` is patched, unauthenticated callers receive `patientPhone` and `patientName` for any valid clinic ObjectId.
- **SSR Auth Timeout Interaction:** `CareFlow/src/app/layout.tsx` enforces a `350ms` SSR `getSession()` race; adding heavy multi-collection joins to `getSession()` can cause fallback to client `/api/auth/me` polling if database latency is high—keep `getSession()` projection lean and indexed (`[userId, status]`).
- **Build & Live Verification Context:** This specification reflects static codebase inspection on `frontend_dev`; MongoDB Atlas connectivity and local runtime testing were outside the read-only documentation scope.
