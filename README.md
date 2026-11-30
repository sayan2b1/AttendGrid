# AttendGrid

**Zero-log, privacy-first smart college attendance system** built with Next.js 16, React 19, Supabase (PostgreSQL + Auth + RLS), Upstash Redis, and WebAuthn passkeys.

**Live Application:** [https://attend-grid-two.vercel.app](https://attend-grid-two.vercel.app)  
**Repository:** [https://github.com/sayan2b1/AttendGrid](https://github.com/sayan2b1/AttendGrid)

---

## Overview

AttendGrid provides a role-based academic attendance platform for **Heads of Department (HoDs)**, **Teachers**, and **Students** while keeping sensitive verification signals out of persistent database logs:

- **Zero-Log Anti-Proxy Pipeline:** Ephemeral 5-second rotating HMAC session codes, geofence checks, and hardware passkey/WebAuthn verification run through in-memory/Redis session state (`src/lib/attendance/redisSession.ts`) without storing raw biometrics, GPS history, or device fingerprints in PostgreSQL.
- **Role-Based Access & Onboarding:** Supports Email, Google, and Microsoft (Azure / Entra ID) OAuth authentication via Supabase Auth, followed by role onboarding (`/onboarding`).
- **Spreadsheet-Style Attendance Grid:** Interactive attendance matrix powered by `@tanstack/react-table` with CSV export (`src/lib/csvExport.ts`).

---

## Core Workflows

### Head of Department (HoD) (`/dashboard/hod`)
- Manage department teachers (approve or revoke department teacher access).
- Explore department classrooms, enrollments, and attendance records.
- Promote students across academic semesters/years (`/api/academic/promote`).

### Teacher (`/dashboard/teacher` & `/dashboard/teacher/classroom/[id]`)
- Create and manage classrooms and class schedules (`/api/classrooms`, `/api/schedules`).
- Manage classroom enrollments (`/api/teacher/enrollments`).
- Start live attendance sessions with rotating QR / short codes, review live check-ins, apply manual overrides, and close sessions (`/api/attendance/*`).
- View and export attendance spreadsheets (`src/components/AttendanceSpreadsheet.tsx`).

### Student (`/dashboard/student` & `/dashboard/student/classroom/[id]`)
- Join classrooms using invite codes (`/api/classrooms/join`).
- Register and authenticate with WebAuthn passkeys (`/api/webauthn/*`) and scan live session QR/codes (`src/components/StudentScannerModal.tsx`).
- View personal attendance history and notifications (`/api/notifications`).

---

## Tech Stack

- **Framework:** Next.js 16 (`next` 16.4.6, App Router, `cacheComponents`, `partialPrefetching`) & React 19 (`19.3.0`)
- **Language:** TypeScript & Zod (`zod`)
- **Styling & Icons:** Tailwind CSS v4 & `lucide-react`
- **Database & Auth:** Supabase (`@supabase/supabase-js`, `@supabase/ssr`) with PostgreSQL Row-Level Security (RLS)
- **Ephemeral Session Store:** Upstash Redis (`@upstash/redis`)
- **Passkeys / Anti-Proxy:** `@simplewebauthn/browser`, `@simplewebauthn/server`, HMAC rotating codes, geofencing, hardware hashing
- **QR & Tables:** `qrcode.react`, `html5-qrcode`, `@tanstack/react-table`

---

## Project Structure

```text
AttendGrid/
├── src/
│   ├── proxy.ts                              # Auth/session request proxy
│   ├── app/
│   │   ├── page.tsx                          # Landing entry
│   │   ├── login/                            # Email, Google & Microsoft sign-in
│   │   ├── auth/callback/                    # OAuth callback handler
│   │   ├── onboarding/                       # Role & profile setup
│   │   ├── dashboard/
│   │   │   ├── hod/                          # HoD dashboard
│   │   │   ├── teacher/                      # Teacher dashboard & classroom view
│   │   │   └── student/                      # Student dashboard & classroom view
│   │   └── api/                              # REST route handlers (attendance, classrooms, hod, webauthn, etc.)
│   ├── components/
│   │   ├── AttendanceSpreadsheet.tsx         # TanStack Table attendance grid
│   │   ├── TeacherAttendanceModal.tsx        # Live QR/code session modal
│   │   └── StudentScannerModal.tsx           # Student QR/code scanner & verification modal
│   └── lib/
│       ├── attendance/redisSession.ts        # Ephemeral Redis attendance session state
│       ├── security/hmacCode.ts              # 5-second rotating HMAC code generator/verifier
│       ├── security/geofence.ts              # Classroom geofence verification
│       ├── security/hardwareHash.ts          # Hardware signal hashing
│       └── csvExport.ts                      # CSV attendance export helper
├── supabase/
│   └── migrations/
│       ├── 001_initial_schema.sql            # 10-table schema, indexes, RLS helpers & policies
│       └── 002_grant_permissions.sql         # Role GRANT permissions for Supabase roles
├── .env.example                              # Environment variable template
└── next.config.ts                            # Next.js configuration
```

---

## Database Schema

The Supabase schema (`supabase/migrations/001_initial_schema.sql`) defines 10 normalized tables with RLS policies and `SECURITY DEFINER` helpers:

- `users`
- `departments`
- `student_profiles`
- `department_teachers`
- `classrooms`
- `classroom_enrollments`
- `class_sessions`
- `attendance_records`
- `class_schedules`
- `notifications`

Apply both `supabase/migrations/001_initial_schema.sql` and `supabase/migrations/002_grant_permissions.sql` in the Supabase SQL Editor when provisioning a new database.

---

## Environment Variables

Copy `.env.example` to `.env.local` and configure the following variables:

| Variable | Description |
| :--- | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase public anonymous key |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase service role key (server-side only) |
| `UPSTASH_REDIS_REST_URL` | Upstash Redis REST endpoint URL |
| `UPSTASH_REDIS_REST_TOKEN` | Upstash Redis REST API token |
| `WEBAUTHN_RP_NAME` | WebAuthn Relying Party display name (e.g., `AttendGrid`) |
| `WEBAUTHN_RP_ID` | WebAuthn Relying Party domain (e.g., `localhost` or production host) |
| `WEBAUTHN_ORIGIN` | Allowed WebAuthn origin URL (e.g., `http://localhost:3000` or `https://attend-grid-two.vercel.app`) |

---

## Local Development

1. **Install dependencies:**

   ```bash
   npm install
   ```

2. **Configure environment variables:**

   ```bash
   cp .env.example .env.local
   ```

   Fill in your Supabase, Upstash Redis, and WebAuthn values in `.env.local`.

3. **Run the development server:**

   ```bash
   npm run dev
   ```

   Open [http://localhost:3000](http://localhost:3000) in your browser.

4. **Typecheck, lint, and build for production:**

   ```bash
   npx next typegen
   npx tsc --noEmit
   npm run lint
   npm run build
   ```

---

## Deployment

AttendGrid is deployed on **Vercel** at [https://attend-grid-two.vercel.app](https://attend-grid-two.vercel.app).

When deploying to production:
1. Add all variables from `.env.example` to your hosting provider's environment settings, updating `WEBAUTHN_RP_ID` and `WEBAUTHN_ORIGIN` to match your production domain.
2. Add your production OAuth callback URL (`https://<your-supabase-project>.supabase.co/auth/v1/callback`) and site/redirect URLs in Supabase Auth and your OAuth providers (Google / Microsoft Entra ID).
