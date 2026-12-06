# Bharat Orders 2.0 — Multilingual Government Orders & Digital Gazette Portal

A mature, accessible, production-oriented multilingual government gazette, document translation, publishing, and citizen information portal built with a cleanly separated **Next.js 14 Frontend** (`frontend/`) and **Express.js + MongoDB Atlas + GridFS Backend** (`backend/`).

## Key Capabilities

### 1. Official Government Design System & Light / Dark / System Mode
- **Palette:** Deep Navy (`#142B4A`), Government Blue (`#174A7E`), Ashoka-inspired Blue (`#1D5D91`), subtle Saffron (`#E99B32`) and Indian Green (`#25845A`) accents, and crisp light/dark surface tokens.
- **Zero-Flash Theme Engine:** Full `Light`, `Dark`, and `System` theme modes persisted in `localStorage` (`bo_theme`) with pre-hydration `<script>` initialization across all pages, dashboards, modals, tables, and document readers.
- **Multilingual & Accessibility Ready:** 13 Indian Unicode languages (`en, hi, bn, ta, te, mr, gu, kn, ml, pa, or, ur, as`), global language selector (`bo_lang`), RTL rendering (`ur`), skip-to-content navigation, and reading font-size controls.

### 2. Complete Public Government Information Portal
- **Home (`/`)**: Dynamic DB statistics, announcements, global search jump, categories, state portals, and recently published circulars.
- **Directory & Discovery Pages**: `/orders` (filterable, sortable, paginated All Government Orders), `/orders/[id]` (Document Reader & Verification Page), `/states` & `/state/[code]`, `/departments`, `/categories`, `/notifications`, `/search` (MongoDB-backed global search with typeahead & citizen search history).
- **Information & Support Pages**: `/about`, `/help`, `/contact` (configurable contact info + validated Enquiry form & Reference Code Tracker), `/accessibility`, `/privacy-policy`, `/terms`, `/copyright`, `/disclaimer`, `/sitemap`, plus custom `404` & error pages.

### 3. Document Reader & Verification (`/orders/[id]`)
- Displays Reference No., Department, Issuing State(s), Issue Date, Effective Date, Publication Date, and Version History.
- **Verification Panel:** Reflects real backend verification status (`published`, translation review status, last updated timestamp, and source SHA-256 checksum).
- Bilingual Side-by-Side Comparison, Speech Synthesis (`Listen Aloud`), Inline PDF Preview, Download Original from GridFS, Export `.txt`, Copy Permanent Link / Share, Print view, Related Orders, and Citizen Issue Reporting.

### 4. Citizen Dashboard (`/citizen`)
- MongoDB-persisted `users.citizenPrefs`: Preferred language, followed states & categories, bookmark **Saved Folders**, **Unread** / **Read** tracking, **Recently Viewed**, **Recently Downloaded**, **Search History**, **Notification Centre**, email alert opt-in preference, and **My Reports** feedback tracker.

### 5. Government Staff Workflow & Governance (`/dashboard`, `/dashboard/admin`)
- **Lifecycle Support:** `Draft` -> `Uploaded` -> `Processing` -> `Review` -> `Approved` -> `Published` -> `Archived` (with Restore & Unpublish).
- **Super Admin Governance (`/dashboard/admin`):** **Analytics & Workload**, **Users & RBAC**, **Reviewer Assignments**, **Citizen Feedback Review**, **Public Enquiries**, **Portal Announcements**, **Government Glossary**, **Translation Memory**, **Departments/Categories/States/Settings**, and filterable **Audit Log + CSV Export**.
- **Security Hardening:** HTTP-only HMAC cookies, security headers (`nosniff`, `SAMEORIGIN`, `Referrer-Policy`, `Permissions-Policy`), CORS + CSRF Origin checks, escaped regex MongoDB queries, Busboy 15 MB magic-byte/SHA-256 upload validation, rate limiting, and `ENABLE_DEMO_ACCOUNTS` production gating.

## Folder Structure

```text
gov-orders-platform/
├── frontend/                   # Next.js 14 App Router UI
│   ├── src/
│   │   ├── app/                # Public pages, /orders/[id], /search, /citizen, /dashboard/*, policies
│   │   ├── components/         # layout, portal, dashboard, providers (Theme/Language), ui
│   │   ├── lib/                # constants, RBAC helpers & serverApi proxy
│   │   └── middleware.js       # Route protection for /dashboard/* and /citizen/*
│   ├── next.config.mjs         # Security headers & /api/* proxy to BACKEND_URL
│   └── package.json
├── backend/                    # Express.js REST API + MongoDB + GridFS
│   ├── api/index.js            # Vercel serverless entry point
│   ├── src/
│   │   ├── config/             # env, constants, MongoDB indexes, GridFS & conditional demo seed
│   │   ├── models/             # MongoDB collection helpers (users, orders, feedback, enquiries, announcements...)
│   │   ├── middleware/         # Auth/RBAC middleware, Multer/Busboy upload, error handler
│   │   ├── controllers/        # auth, citizen, orders, documents, translations, public, admin
│   │   ├── routes/             # Express routes mounted at /api/*
│   │   ├── services/           # Auth/OAuth, GridFS, PDF/DOCX/OCR, translation & RBAC
│   │   ├── app.js              # Express app + CORS/CSRF/security headers
│   │   └── server.js           # HTTP server bootstrap
│   └── package.json
└── package.json                # Root scripts
```

## Environment Variables

### Backend (`backend/.env` or Backend Vercel Project)
- `PORT` (default `5000` locally)
- `FRONTEND_URL` (`http://localhost:3000` locally or your Vercel frontend URL)
- `MONGODB_URI` & `MONGODB_DB` (default `gov_orders`)
- `AUTH_SECRET` (strong random secret in production)
- `COOKIE_SECURE` (`false` locally; automatically enabled on Vercel or when `'true'`)
- `ENABLE_DEMO_ACCOUNTS` (default enabled locally, **disabled automatically in production/Vercel** unless `'true'`)
- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `ADMIN_GOOGLE_EMAILS` (Google OAuth 2.0 + Admin OAuth allowlist)
- `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` (optional; falls back to MyMemory REST API)
- `PORTAL_CONTACT_EMAIL`, `PORTAL_CONTACT_PHONE`, `PORTAL_CONTACT_OFFICE` (optional verified contact details for `/contact`)

### Frontend (`frontend/.env.local` or Frontend Vercel Project)
- `BACKEND_URL` (`http://127.0.0.1:5000` locally or your deployed Vercel backend URL)

## Local Setup

1. Configure `backend/.env` and `frontend/.env.local` from `.env.example`.
2. Install dependencies:
   ```bash
   npm run install:all
   ```
3. Run both servers:
   ```bash
   npm run dev:backend
   npm run dev:frontend
   ```
4. Open `http://localhost:3000`.
