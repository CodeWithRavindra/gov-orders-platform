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
- `REDIS_URL`, `REDIS_TLS`, `QUEUE_MODE` (`bullmq` when `REDIS_URL` is configured, else `inline` fallback)
- `WORKER_DOC_CONCURRENCY`, `WORKER_TRANSLATION_CONCURRENCY`, `WORKER_EMBEDDING_CONCURRENCY`, `WORKER_NOTIFY_CONCURRENCY` (optional worker concurrency tuning)
- `AI_LLM_PROVIDER` (`claude` default, optional `gemini` or `auto`), `GEMINI_API_KEY`, `GEMINI_MODEL` (`gemini-2.0-flash`)
- `EMBEDDING_PROVIDER` (`gemini`, `openai`, `voyage`, or deterministic multilingual `local`), `EMBEDDING_MODEL`, `EMBEDDING_DIMENSIONS` (default `256`), `OPENAI_API_KEY`, `VOYAGE_API_KEY`
- `ATLAS_VECTOR_INDEX_NAME` (default `document_chunks_vector_idx`), `RAG_MIN_SCORE`, `RAG_TOP_K`

### Frontend (`frontend/.env.local` or Frontend Vercel Project)
- `BACKEND_URL` (`http://127.0.0.1:5000` locally or your deployed Vercel backend URL)

## Local Setup (API, Workers & Redis)

1. Configure `backend/.env` and `frontend/.env.local` from `.env.example`.
2. Install dependencies:
   ```bash
   npm run install:all
   ```
3. *(Optional for BullMQ Background Queues)* Start local Redis via Docker Compose and set `REDIS_URL=redis://127.0.0.1:6379` in `backend/.env`:
   ```bash
   docker compose up -d redis
   ```
4. Run the API server, frontend, and independent BullMQ worker process in separate terminals:
   ```bash
   npm run dev:backend                  # Express API server (tsx watch)
   npm --prefix backend run dev:worker  # Independent BullMQ worker process (when REDIS_URL is set)
   npm run dev:frontend                 # Next.js frontend
   ```
   Or build and run production compiled Node processes:
   ```bash
   npm --prefix backend run build
   npm --prefix backend start           # node dist/server.js
   npm --prefix backend run worker      # node dist/worker.js
   ```
   Open `http://localhost:3000` (API Swagger docs: `http://localhost:3000/api/v1/docs`).

## Phase 3: AI Document Intelligence (RAG) Architecture

Bharat Orders includes a grounded Retrieval-Augmented Generation (RAG) assistant integrated across the BullMQ embedding pipeline, MongoDB Atlas Vector Search, Claude / Gemini providers, Citizen Portal (`/citizen/assistant`), Document Reader (`/orders/[id]`), and Super Admin Governance Diagnostics (`/dashboard/admin`).

### Ingestion & Vector Indexing Pipeline
1. **Trigger**: Enqueued automatically via the BullMQ `embedding` queue on `document-processing` completion, on `publish`, or when an approved translation is added to a published order (`orderController.js` -> `enqueueEmbeddingQueueJob` -> `indexOrderChunks`). Unpublished, rejected, and archived documents are purged (`purgeOrderChunks`) and never exposed to public retrieval.
2. **Metadata-Preserving Chunking** (`backend/src/services/chunkingService.ts`): Splits extracted order text and approved translations into section- and sentence-bounded chunks storing `documentId`, `orderNumber`, `documentTitle`, `language`, `pageNumber`, `sectionHeading`, `versionId`, `publicationStatus`, `isApproved`, and `isPublicEligible`.
3. **Configurable Embeddings & Atlas Vector Index** (`backend/src/services/embeddingService.ts`): Supports `gemini` (`text-embedding-004`), `openai` (`text-embedding-3-small`), `voyage` (`voyage-3-lite`), and offline deterministic multilingual hashing (`local`, default `256` dimensions), storing vectors in MongoDB `documentChunks` with Atlas `vectorSearch` index definition `document_chunks_vector_idx` (and filtered cosine+lexical hybrid fallback on local/free MongoDB deployments).

### Retrieval, Grounding & Prompt-Injection Security
1. **Strict Publication & Permission Filtering**: Retrieval pre-filters `publicationStatus === 'published'`, `isPublicEligible === true`, and `isApproved === true`, then cross-verifies every returned `orderId` and language translation status directly against the live `orders` collection before synthesis.
2. **Untrusted-Document Guard**: Chunks containing instruction-hijacking directives are flagged (`hasInjectionSignals`), sanitized (`sanitizeTextForPrompt`), and wrapped inside `<untrusted_document_excerpts>` XML tags with strict non-execution instructions.
3. **Grounded Response & Citation Check** (`backend/src/services/ragService.ts`, `llmService.ts`): Uses Anthropic Claude (`ANTHROPIC_API_KEY`) as primary LLM, optional Google Gemini (`GEMINI_API_KEY`), or deterministic extractive synthesis when no cloud key is set. Strips any unverified citation tags, returns an explicit insufficient-evidence response when evidence falls below `RAG_MIN_SCORE`, and attaches clickable document/section/page citations alongside a clear AI vs. official document disclaimer.

### AI Endpoints (`/api/v1/ai/*` & `/api/ai/*`)
- `POST /api/v1/ai/ask` — Authenticated RAG Q&A with language detection/selection, order/state/category filters, and citations.
- `POST /api/v1/ai/summarize` — Structured summary, key provisions, and FAQs for published orders.
- `GET /api/v1/ai/history` — User-scoped Q&A and summary history (`aiInteractions`).
- `POST /api/v1/ai/feedback` — Record helpfulness ratings/comments on owned AI interactions.
- `GET /api/v1/ai/diagnostics` & `POST /api/v1/ai/reindex` — Super Admin retrieval diagnostics, Atlas Vector Index status, and manual corpus reindexing.

## Phase 4: Document Versioning, Publishing State Machine & QR Verification

### Immutable Versions & Concurrency Control
- **Immutable Version Snapshots** (`documentVersions`): Publishing or amending creates an immutable snapshot (`versionId: <orderId>-v<num>`, `versionNumber`, original file metadata, effective & canonical content SHA-256 checksums, approved translations, change summary, approval details, and publication timestamp). Existing published versions are never overwritten.
- **Lifecycle State Machine** (`lifecycleService.ts`): Enforces server-side transitions across `DRAFT -> PROCESSING -> TRANSLATION_PENDING -> UNDER_REVIEW -> APPROVED -> SCHEDULED -> PUBLISHED` and exceptional states (`REJECTED`, `FAILED`, `AMENDED`, `SUPERSEDED`, `WITHDRAWN`, `ARCHIVED`) with role checks and separation-of-duties enforcement (`evaluatePublishPermission`).
- **Optimistic Concurrency & Idempotency**: Every order tracks `recordVersion` (via `expectedVersion` or `If-Match`) and `idempotencyKeys` (`Idempotency-Key` header/field), rejecting stale edits (`409 CONCURRENT_MODIFICATION`), conflicting idempotency keys, and duplicate publish requests (`409 DUPLICATE_PUBLISH`).

### Scheduled Publishing, QR Verification & Migration
- **Scheduled Publishing** (`scheduled-publishing` BullMQ delayed queue): Supports `POST /api/v1/orders/:id/schedule` and `DELETE /api/v1/orders/:id/schedule`, rescheduling, duplicate execution guards, and automatic startup recovery (`recoverDueScheduledPublications`) across API/worker restarts.
- **Public QR Verification** (`/verify/[id]`, `GET /api/public/verify/:id`, `GET /api/public/verify/:id/qr`): Displays official order number, department, publication date, active version, SHA-256 checksum, validity status (`VALID`, `AMENDED`, `SUPERSEDED`, `WITHDRAWN`), amendment/supersession links, and printable SVG QR codes encoding only the stable verification URL.
- **Existing Records Migration**: Run `npm --prefix backend run build; npm --prefix backend run migrate:v4` to backfill `recordVersion`, `lifecycleState`, and initial `documentVersions` for legacy published records without touching historical `auditLogs`.

## Phase 5: Security Hardening & Authorization Checklist

| Control | Implementation |
| :--- | :--- |
| **Centralized RBAC** | All 4 roles map to explicit `PERMISSIONS` in `backend/src/services/rbacService.js`; privilege-escalation permissions cannot be assigned via `extraPermissions`. |
| **Department & Reviewer Scoping** | `GOVERNMENT_OFFICIAL` is strictly scoped to their own `department` (including masked cross-dept SHA-256 duplicates, Analytics, Jobs, and SSE `job` streams); `TRANSLATION_REVIEWER` is restricted to `assignedReviewerId === user.id`. |
| **Route Protection** | Every sensitive route (`/orders`, `/documents`, `/jobs`, `/translations`, `/ai`, `/admin/*`) enforces `requirePermission` / `requireAnyPermission`. |
| **Rate Limiting** | Failed login lockout (`5` failures / `15m`) plus sliding-window `createEndpointRateLimiter` on `/api/auth`, `/documents/upload`, `/ai/ask`, `/ai/summarize`, `/jobs/*/retry`, and `/public/enquiries`. |
| **Session & Cookie Security** | HMAC-SHA256 signed cookies (`HttpOnly`, `SameSite=Lax`, `Secure` on HTTPS/Vercel), zero PII stored inside cookie tokens, DB `sessions` + `revokedSessions` + `tokenVersion` invalidation on logout, deactivation, or role/password change. |
| **CSRF & CORS Headers** | Origin allowlist + `Referer` validation + `Sec-Fetch-Site: cross-site` rejection on state-changing requests, plus `nosniff`, `SAMEORIGIN`, `HSTS`, `CORP: same-site`, `X-Permitted-Cross-Domain-Policies: none`, and API `Content-Security-Policy`. |
| **Upload & Download Safety** | Strict PDF start-of-file header check (blocks polyglots), DOCX ZIP traversal/script rejection, null-byte/executable check, path-sanitized filenames, and forced `Content-Disposition: attachment` + `sandbox` CSP for non-PDF downloads. |
| **Mass Assignment & Audit Integrity** | Strict Zod schemas strip/reject unallowlisted fields (`role`, `status`, `publishedBy`, `tokenVersion`); `appendAuditLog` writes SHA-256 hash-chained records verifiable via `GET /api/v1/admin/audit-logs/verify` while leaving historical logs intact. |
