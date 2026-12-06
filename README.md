# Bharat Orders — Multilingual Government Orders Platform

Full-stack multilingual government gazette, document translation, and citizen information portal built with a cleanly separated **Next.js 14 Frontend** (`frontend/`) and **Express.js + MongoDB Atlas + GridFS Backend** (`backend/`).

## Key Features

### 1. User / Admin Sign-In & Google OAuth (`/login`, `/signin`)
- **Account Mode Switcher:** Dedicated **Sign in as User** (Citizen Portal `/citizen`) and **Sign in as Admin** (Staff & Governance Dashboard `/dashboard`) tabs on `/login` and `/signin`.
- **Google OAuth 2.0:**
  - `Continue with Google as User` signs in and provisions citizen accounts (`CITIZEN` -> `/citizen`).
  - `Continue with Google as Admin` authorizes existing staff roles (`SUPER_ADMIN`, `GOVERNMENT_OFFICIAL`, `TRANSLATION_REVIEWER`) or emails allowlisted in `ADMIN_GOOGLE_EMAILS` (`SUPER_ADMIN` -> `/dashboard`).
  - Uses HMAC-signed OAuth `state` with proxy-aware origin resolution for Vercel deployments.
- **Role-Based Access Control (4 RBAC Roles) & Demo Accounts:**
  - **Super Admin:** `admin@gov.in` / `admin123`
  - **Gov. Official:** `official@gov.in` / `official123`
  - **Translation Reviewer:** `reviewer@gov.in` / `reviewer123`
  - **Citizen:** `citizen@gov.in` / `citizen123`

### 2. Upgraded Citizen (User) Dashboard (`/citizen`)
- **Personalized Views & Tabs:** Switch across **All Orders**, **My Alerts** (filtered by followed states & categories), **Saved** (bookmarks), and **Unread** (with one-click **Mark all read**).
- **MongoDB-Persisted Preferences (`/api/citizen/*`):** Saves preferred reading language, followed states, followed document categories, reading font size (`Compact A-`, `Comfortable A`, `Large A+`), bookmarked order IDs, and read order IDs per user in `users.citizenPrefs`.
- **Interactive Gazette Reader Tools:**
  - Per-order language pills to switch verified regional translations directly on each circular.
  - **Compare Bilingual** side-by-side mode (regional translation alongside English/source text).
  - **Listen / Stop Audio** read-aloud accessibility using browser `speechSynthesis` in Indian language locales (`en-IN`, `hi-IN`, `ta-IN`, `bn-IN`, etc.).
  - **Copy Citation**, **Export TXT** in the active language, **Preview Original** inline, **Download Original** from GridFS, **Print**, and real-time Server-Sent Events (`/api/stream`) updates.
  - Search, state filter, category filter, and sorting (`Newest Published`, `Effective Date`, `Most Languages`, `Order Number`).

### 3. Staff Publishing & Translation Workflow (`/dashboard`)
- Upload PDF, DOCX, TXT, and MD circulars (validated by magic bytes + SHA-256 duplicate detection) or draft orders manually.
- Automatic text extraction, OCR fallback, source language detection, and background translation jobs across 13 supported languages (Anthropic Claude or MyMemory fallback).
- Translation Memory (`translationMemory`), official glossary (`glossary`), reviewer assignment/approval workflow, conflict-of-interest publisher checks, and full governance/audit logs (`/dashboard/admin`).

## Folder Structure

```text
gov-orders-platform/
├── frontend/                   # Next.js 14 App Router UI
│   ├── src/
│   │   ├── app/                # Pages & layouts (/, /login, /signin, /citizen, /state/[code], /dashboard/*)
│   │   ├── components/         # React UI components (portal, dashboard, layout, ui)
│   │   ├── lib/                # UI constants, RBAC helpers & server-side API proxy
│   │   └── middleware.js       # Route protection for /dashboard/* and /citizen/*
│   ├── next.config.mjs         # Proxies /api/* requests to BACKEND_URL
│   ├── .env.example
│   └── package.json
├── backend/                    # Express.js REST API + MongoDB + GridFS
│   ├── api/index.js            # Vercel serverless entry point
│   ├── src/
│   │   ├── config/             # env, constants, MongoDB + GridFSBucket connection & seed
│   │   ├── models/             # MongoDB collection helpers & audit logging
│   │   ├── middleware/         # Auth/RBAC middleware, Multer upload, error handler
│   │   ├── controllers/        # auth, citizen, orders, documents, translations, public, admin
│   │   ├── routes/             # Express route definitions mounted at /api/*
│   │   ├── services/           # Auth/OAuth, GridFS storage, PDF/DOCX/OCR, translation & RBAC
│   │   ├── app.js              # Express app setup
│   │   └── server.js           # HTTP server bootstrap
│   ├── vercel.json
│   ├── .env.example
│   └── package.json
└── package.json                # Root helper scripts
```

## MongoDB & GridFS Data Storage

- **Structured Data Collections (`gov_orders`):**
  - `users`: Staff & citizen accounts (`role`, `authProvider`, `googleSub`, and per-user `citizenPrefs` containing `preferredLang`, `followedStates`, `followedCategories`, `savedOrderIds`, `readOrderIds`, `fontScale`).
  - `orders`: Government circulars, extracted source text, regional translations, and publication status.
  - `sessions` & `revokedSessions`: Active and revoked session tokens.
  - `auditLogs`: Authentication, citizen preference updates, translation edits, approvals, and publishing audit trail.
  - `config`, `glossary`, `translationMemory`, `translationJobs`.
- **Uploaded Files (`uploads` GridFS Bucket):** Uploaded files (up to 15 MB) are stored in MongoDB GridFS (`uploads.files` and `uploads.chunks`) and referenced by `order.file.gridfsId`.

## Environment Variables

### Backend (`backend/.env` or Backend Vercel Project)
- `PORT` (default `5000` locally)
- `FRONTEND_URL` (e.g. `http://localhost:3000` locally, or `https://your-frontend.vercel.app` in production)
- `MONGODB_URI` & `MONGODB_DB` (default `gov_orders`)
- `AUTH_SECRET` (strong random secret in production)
- `COOKIE_SECURE` (`false` locally, automatically enabled when `VERCEL` is set or `COOKIE_SECURE=true`)
- `ANTHROPIC_API_KEY` & `ANTHROPIC_MODEL` (optional; falls back to MyMemory REST API)
- `GOOGLE_CLIENT_ID` & `GOOGLE_CLIENT_SECRET` (optional; enables Google OAuth 2.0)
- `ADMIN_GOOGLE_EMAILS` (optional comma-separated Google emails permitted to sign in as `SUPER_ADMIN` on the **Sign in as Admin** tab)

### Frontend (`frontend/.env.local` or Frontend Vercel Project)
- `BACKEND_URL` (e.g. `http://127.0.0.1:5000` locally, or `https://your-backend.vercel.app` in production)

## Local Setup

1. Configure `backend/.env` from `backend/.env.example`.
2. Configure `frontend/.env.local` from `frontend/.env.example`.
3. Install dependencies:
   ```bash
   npm run install:all
   ```
4. Start both servers in separate terminals:
   ```bash
   npm run dev:backend
   npm run dev:frontend
   ```
   Open `http://localhost:3000`.

## Vercel Deployment Notes

- Deploy `frontend/` and `backend/` as **two separate Vercel projects** with Root Directory set to `frontend` and `backend` respectively.
- Set `BACKEND_URL` on the **frontend** project to your deployed backend URL (e.g. `https://your-backend.vercel.app`) — all `/api/*` requests are proxied from the frontend origin so session cookies remain first-party.
- For Google OAuth, register both authorized redirect URIs in Google Cloud Console:
  - `https://your-frontend.vercel.app/api/auth/google/callback`
  - `http://localhost:3000/api/auth/google/callback`
