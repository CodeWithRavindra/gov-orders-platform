# Bharat Orders — Multilingual Government Order Publishing Platform (Backend)
## Software Requirements Specification (SRS)

- **Project Name:** Bharat Orders — Multilingual Government Order Publishing Platform (Backend)
- **Document Type:** Software Requirements Specification (SRS)
- **Course Code:** `[Enter Course Code]`
- **Course Name:** `[Enter Course Name]`
- **Student Names:** `[Enter Student Name(s)]`
- **Student Registration Numbers:** `[Enter Registration Number(s)]`
- **Prepared for:** Continuous Assessment 3 — Autumn 2026
- **Date:** November 29, 2026

---

## Table of Contents

- [Revision History](#revision-history)
- [1. Introduction](#1-introduction)
  - [1.1 Purpose](#11-purpose)
  - [1.2 Scope](#12-scope)
  - [1.3 Definitions, Acronyms, and Abbreviations](#13-definitions-acronyms-and-abbreviations)
  - [1.4 References](#14-references)
  - [1.5 Overview](#15-overview)
- [2. General Description](#2-general-description)
  - [2.1 Product Perspective](#21-product-perspective)
  - [2.2 Product Functions](#22-product-functions)
  - [2.3 User Characteristics](#23-user-characteristics)
  - [2.4 General Constraints](#24-general-constraints)
  - [2.5 Assumptions and Dependencies](#25-assumptions-and-dependencies)
- [3. Specific Requirements](#3-specific-requirements)
  - [3.1 External Interface Requirements](#31-external-interface-requirements)
  - [3.2 Functional Requirements](#32-functional-requirements)
  - [3.5 Non-Functional Requirements](#35-non-functional-requirements)
  - [3.7 Design Constraints](#37-design-constraints)
  - [3.9 Other Requirements](#39-other-requirements)
- [4. Analysis Models](#4-analysis-models)
  - [4.1 Data Flow Diagrams (DFD)](#41-data-flow-diagrams-dfd)
- [5. GitHub Link](#5-github-link)
- [6. Deployed Link](#6-deployed-link)

---

## Revision History

| Version | Date | Author(s) | Description of Changes |
| :--- | :--- | :--- | :--- |
| 1.0 | 2026-11-29 | `[Student Name(s)]` | Initial Backend SRS covering RBAC, Session Security, Document Processing/OCR, Immutable Storage, Intelligent Translation Engine, and APIs. |

---

## 1. Introduction

### 1.1 Purpose
This Software Requirements Specification (SRS) defines the complete functional, security, data, and interface requirements for the **Backend Subsystem** of **Bharat Orders**, a multilingual government order publishing platform. It serves backend developers, security reviewers, system integrators, and academic evaluators for Continuous Assessment 3 (Autumn 2026).

### 1.2 Scope
1. **Software Product Identified:** *Bharat Orders Backend Services & APIs* (Next.js 14 Route Handlers, Edge Middleware, RBAC Engine, Document Processor, and Intelligent Translation Pipeline).
2. **Capabilities & Boundaries:**
   - **What it does:** Enforces Edge + server-side authentication (`scrypt` password hashing, HMAC-SHA256 signed cookies, server-side session store, rate limiting) and centralized RBAC across 4 roles (`SUPER_ADMIN`, `GOVERNMENT_OFFICIAL`, `TRANSLATION_REVIEWER`, `CITIZEN`); prevents IDOR and self-publishing conflicts of interest; validates binary file signatures and SHA-256 duplicates; permanently stores original PDF/DOCX/TXT documents outside `public/`; extracts digital PDF text, DOCX content, and scanned PDF text via offline OCR; orchestrates paragraph-by-paragraph multilingual translations across 13 languages with Translation Memory, Government Glossary, quality/consistency checks, and background job queues; and broadcasts live publication events via SSE.
   - **What it does not do:** Does not render UI templates directly (delegated to Frontend components) and does not auto-approve or auto-publish AI-generated or TM-reused translations without explicit human authorization.
3. **Application & Objectives:**
   - Guarantee strict document confidentiality for unpublished drafts (`401`/`403` isolation), immutable auditability of original government records, and verifiable multilingual translation accuracy across 13 Indian and English language pairs.

### 1.3 Definitions, Acronyms, and Abbreviations
- **RBAC:** Role-Based Access Control (`lib/rbac.js`).
- **IDOR:** Insecure Direct Object Reference (prevented via `canAccessOrder`).
- **KDF / scrypt:** Password-based Key Derivation Function (`crypto.scryptSync`) with 16-byte random salt and `timingSafeEqual` verification.
- **HMAC:** Hash-based Message Authentication Code (SHA-256) signing session payloads.
- **OCR:** Optical Character Recognition (`tesseract.js` + `@tesseract.js-data/eng` + `@napi-rs/canvas`).
- **TM:** Translation Memory (`db.translationMemory`).
- **SSE:** Server-Sent Events (`EventEmitter` bus in `lib/events.js` streamed via `/api/stream`).

### 1.4 References
1. IEEE Std 830-1998, *IEEE Recommended Practice for Software Requirements Specifications*, IEEE Computer Society.
2. Node.js `v22.14.0` Cryptography & File System APIs (`node:crypto`, `node:fs`).
3. Project Backend Modules: `gov-orders/middleware.js`, `gov-orders/next.config.mjs`, `gov-orders/lib/*.js`, `gov-orders/app/api/**`.
4. Libraries: `pdfjs-dist@6.5.438`, `mammoth@1.13.0`, `jszip@3.10.2`, `tesseract.js@7.0.0`, `@tesseract.js-data/eng@1.0.0`, `@napi-rs/canvas@1.2.1`.

### 1.5 Overview
Section 2 outlines the backend architecture, services, actor permissions, constraints, and external dependencies. Section 3 provides detailed external interfaces, structured functional requirements (`3.2.1`–`3.2.6`), measurable non-functional requirements (`3.5.1`–`3.5.6`), and design constraints. Section 4 includes Level-0 and Level-1 Data Flow Diagrams. Sections 5 and 6 reserve repository and deployment links.

---

## 2. General Description

### 2.1 Product Perspective
The Backend Subsystem runs inside the Next.js 14.2.15 Node.js runtime (`app/api/**` and `lib/*`), fronted by Next.js Edge `middleware.js` for perimeter token verification. Data persists in `data/db.json` (with automatic schema migration in `lib/db.js`), and uploaded binary documents reside outside web-accessible directories in `storage/originals/`.

### 2.2 Product Functions
- **Authentication & Rate-Limited Sessions (`/api/auth`, `lib/auth.js`, `lib/rateLimit.js`):** Login with `scrypt` verification (plus transparent upgrade of legacy SHA-256 hashes), IP + account sliding-window rate limiting (`429`), server-side session creation/revocation, and `HttpOnly` cookie management.
- **Centralized RBAC & IDOR Protection (`lib/rbac.js`):** Enforces 16 granular permissions across `SUPER_ADMIN`, `GOVERNMENT_OFFICIAL`, `TRANSLATION_REVIEWER`, and `CITIZEN`; enforces department/ownership scoping, reviewer assignment scoping, and separation of duties on publishing.
- **Admin Governance APIs (`/api/admin/users`, `/api/admin/settings`, `/api/admin/glossary`):** User creation, role modification, account activation/deactivation (with instant session revocation), explicit `orders:publish` grants, system configuration, glossary CRUD, and security audit logging.
- **Secure Document Ingestion, Validation & OCR (`/api/documents/*`, `lib/storage.js`, `lib/docProcessor.js`):** Server-side size, MIME, magic-byte, and OpenXML ZIP validation; SHA-256 duplicate blocking; immutable `wx` storage; digital PDF layout extraction; DOCX extraction; scanned PDF detection & offline OCR; and failure guarding.
- **Intelligent Multilingual Translation Engine & Background Jobs (`lib/translate.js`, `lib/translationProviders.js`, `lib/translationQuality.js`, `lib/translationJobs.js`, `/api/translations/*`, `/api/translation-memory`):** Automatic language detection across 13 languages, `Claude` + `MyMemory` provider abstraction with timeouts/retries, glossary & protected-entity enforcement, approved-only Translation Memory reuse/suggestions, quality/consistency checks, and async background job queue with retry support.
- **Order Workflow, Public API & SSE Streaming (`/api/orders/*`, `/api/public/*`, `/api/stream`):** Full order lifecycle (`extraction_failed` / `extracted` → `review` → `published`), public read/download for published documents only, and real-time SSE emission on publication.

### 2.3 User Characteristics
- **API Consumers (First-Party Frontend & Authorized Clients):** Communicate over HTTP/HTTPS with session cookies (`session`).
- **Four Authoritative Server Roles:**
  - `SUPER_ADMIN`: Full governance, user management, settings, glossary, reviewer assignment, and publishing.
  - `GOVERNMENT_OFFICIAL`: Upload documents, manage own/department order metadata, correct extracted text, initiate translations, and request publication.
  - `TRANSLATION_REVIEWER`: Access only assigned orders, edit translations, approve/reject drafts, and cannot self-publish without explicit `orders:publish` permission.
  - `CITIZEN`: Restricted exclusively to published documents (`/api/public`, `/api/public/[id]/file`, `/api/stream`).

### 2.4 General Constraints
- **Persistence Engine:** JSON file store (`data/db.json`) with synchronous atomic read/write via `lib/db.js`; designed for easy swap to a relational/document database in production.
- **Serverless/External Package Bundling:** Native/worker modules (`@napi-rs/canvas`, `pdfjs-dist`, `tesseract.js`, `mammoth`, `jszip`) must remain declared in `next.config.mjs` `experimental.serverComponentsExternalPackages`.
- **Environment Configuration:** Relies on `AUTH_SECRET` (defaults to `dev-secret-change-me`), optional `ANTHROPIC_API_KEY`, and `ANTHROPIC_MODEL` (defaults to `claude-sonnet-5-5`).

### 2.5 Assumptions and Dependencies
- Node.js `v22.14.0` runtime with `fs`, `path`, `crypto`, and Web Streams support.
- Outbound HTTPS access to `api.anthropic.com` (when `ANTHROPIC_API_KEY` is configured) or `api.mymemory.translated.net` (default fallback); offline OCR works without external network via `@tesseract.js-data/eng`.

---

## 3. Specific Requirements

### 3.1 External Interface Requirements

#### 3.1.1 User Interfaces
Not directly applicable to the Backend Subsystem; exposes structured JSON errors (`{ error }`), HTTP status codes (`200`, `201`, `202`, `307`, `400`, `401`, `403`, `404`, `409`, `413`, `429`), and binary file/SSE streams consumed by the Frontend Subsystem.

#### 3.1.2 Hardware Interfaces
- Local disk I/O (`data/db.json`, `storage/originals/*`, `storage/.ocr-cache/*`) and CPU/RAM for PDF rendering (`@napi-rs/canvas`) and OCR (`tesseract.js`).

#### 3.1.3 Software Interfaces
- **Anthropic Messages API (`https://api.anthropic.com/v1/messages`):** Optional primary LLM translation provider when `ANTHROPIC_API_KEY` is present.
- **MyMemory REST API (`https://api.mymemory.translated.net/get`):** Default fallback translation provider when no Anthropic key is set.
- **Document Processing Libraries:** `pdfjs-dist/legacy/build/pdf.mjs`, `mammoth`, `jszip`, `@napi-rs/canvas`, `tesseract.js`, `@tesseract.js-data/eng`.

#### 3.1.4 Communications Interfaces
- HTTP REST endpoints under `/api/*` (`application/json`, `multipart/form-data`, binary file downloads with `X-Content-Type-Options: nosniff`), and SSE (`text/event-stream`, `Cache-Control: no-cache, no-transform`) on `/api/stream`.

---

### 3.2 Functional Requirements

#### 3.2.1 Authentication, Session Verification & Rate Limiting
- **3.2.1.1 Introduction:** Secures login, logout, and per-request session verification (`/api/auth`, `lib/auth.js`, `lib/rateLimit.js`, `middleware.js`).
- **3.2.1.2 Inputs:** `POST /api/auth` JSON `{ email, password }`; `session` cookie on protected routes.
- **3.2.1.3 Processing:** Checks IP and IP+email sliding window (max `5` failures per `15` minutes), verifies `scrypt` password via `crypto.timingSafeEqual` (upgrading legacy SHA-256 hashes), verifies `user.active !== false`, generates `sid` in `db.sessions`, signs `{ sid, uid, tv, iat, exp }` with HMAC-SHA256, and verifies signatures at both Edge (`middleware.js` Web Crypto) and Node (`currentUser()` against `db.sessions` and `user.tokenVersion`). `DELETE /api/auth` revokes `sid` and clears cookie.
- **3.2.1.4 Outputs:** Sets `HttpOnly`, `SameSite=Lax`, `Secure` (production) `session` cookie with configurable `maxAge`; returns sanitized user object without password hashes.
- **3.2.1.5 Error Handling:** Returns `400` on missing fields, `401` on invalid/expired/tampered sessions or bad passwords, `403` on deactivated accounts, and `429` with `Retry-After` header when rate-limited.

#### 3.2.2 Centralized RBAC, IDOR Prevention & User Governance
- **3.2.2.1 Introduction:** Enforces centralized permission checks (`lib/rbac.js`) and `SUPER_ADMIN` governance (`/api/admin/users`, `/api/admin/settings`, `/api/admin/glossary`).
- **3.2.2.2 Inputs:** Authenticated `user` resolved from `db.json` (never from request body/headers), target `order`, and admin payloads (`userId`, `role`, `active`, `extraPermissions`, `config`, `glossary`).
- **3.2.2.3 Processing:** Evaluates `hasPermission`, `canAccessOrder` (super admin = all; official = own/department; reviewer = `assignedReviewerId === user.id`; citizen = denied), and `evaluatePublishPermission` (blocks reviewers who edited/reviewed a translation from publishing unless explicitly granted `orders:publish`). Account deactivation or role/permission edits increment `tokenVersion` and purge `db.sessions`.
- **3.2.2.4 Outputs:** Scoped order arrays, updated user/config/glossary records, and appended `auditLogs` entries.
- **3.2.2.5 Error Handling:** Returns `403 Forbidden` with explicit policy reason on unauthorized role actions, IDOR attempts, or conflict-of-interest publish attempts; `400` prevents self-deactivation/downgrade.

#### 3.2.3 Secure Document Upload, Validation & Immutable Storage
- **3.2.3.1 Introduction:** Handles multipart file ingestion, binary validation, deduplication, and secure storage (`/api/documents/upload`, `/api/documents/check-duplicate`, `/api/documents/[id]/file`, `lib/storage.js`).
- **3.2.3.2 Inputs:** `multipart/form-data` (`file`, `number`, `title`, `description`, `department`, `category`, `issueDate`, `effectiveDate`, `sourceLanguage`, `states`, `languages`).
- **3.2.3.3 Processing:** Enforces `PERMISSIONS.ORDERS_CREATE`, validates size (`<= 15 MB`), extension (`pdf`, `docx`, `txt`, `md`), MIME, and magic bytes (`%PDF-`, `PK\x03\x04` + `word/document.xml` via `jszip`, non-binary text), computes SHA-256 and checks existing `orders` for duplicates, and writes original bytes to `storage/originals/<uuid>.<ext>` using `flag: 'wx'`.
- **3.2.3.4 Outputs:** `201 Created` order record with `file` metadata and SHA-256 fingerprint; binary streaming for authorized `inline` preview or `attachment` download.
- **3.2.3.5 Error Handling:** Returns `400` on signature/structure spoofing, `413` on oversized uploads, `409 Conflict` with duplicate order reference on matching SHA-256, and `403`/`404` on unauthorized or missing downloads.

#### 3.2.4 Digital PDF, DOCX & Scanned PDF OCR Processing
- **3.2.4.1 Introduction:** Extracts structured text with paragraph/numbering preservation and handles extraction failures safely (`lib/docProcessor.js`, `PATCH /api/orders/[id]` `correct_text` / `reprocess`).
- **3.2.4.2 Inputs:** Validated binary file buffer + extension, or manual `correct_text` payload.
- **3.2.4.3 Processing:** Extracts DOCX HTML/lists via `mammoth`; extracts PDF text items with Y-coordinate paragraph reconstruction via `pdfjs-dist`; detects scanned PDFs (`nonWsChars < 25` or low chars/page with image paint ops); renders scanned pages at `2.0x` scale with `@napi-rs/canvas` and executes offline OCR via `tesseract.js` + `@tesseract.js-data/eng`.
- **3.2.4.4 Outputs:** Extracted text, `pageCount`, `wordCount`, `extractionMethod` (`pdf-text`, `ocr`, `docx`, `text`), `ocrConfidence`, and `processingStatus` (`processed`, `corrected`, or `failed`).
- **3.2.4.5 Error Handling:** If parsing, extraction, or OCR fails or produces unreadable output, sets `processingStatus: 'failed'` and `status: 'extraction_failed'`, never marking the document processed and blocking publication until manually corrected or re-extracted.

#### 3.2.5 Intelligent Multilingual Translation, TM, Glossary & Quality Analysis
- **3.2.5.1 Introduction:** Translates government orders across 13 supported languages (`en`, `hi`, `or`, `bn`, `pa`, `ta`, `te`, `kn`, `ml`, `mr`, `gu`, `as`, `ur`) using `lib/langDetect.js`, `lib/translationProviders.js`, `lib/translationQuality.js`, and `lib/translate.js`.
- **3.2.5.2 Inputs:** Source `title`, `content`, `sourceLanguage` (`auto` or code), target language `code`, `db.glossary`, and `db.translationMemory`.
- **3.2.5.3 Processing:** Detects source language via Unicode script analysis when `auto`; splits into paragraphs; checks `translationMemory` for exact normalized matches (`tm_exact`) and fuzzy suggestions (`>= 45%` Jaccard similarity); protects reference numbers, dates, and glossary terms; invokes `AnthropicProvider` or `MyMemoryProvider` with timeouts and retries; restores entities; and runs `analyzeTranslationQuality` (untranslated paragraphs, missing content, consistency checks). Approving a version (`action: 'approve'`) writes approved pairs to `db.translationMemory` with version tracking.
- **3.2.5.4 Outputs:** Structured `order.translations[lang]` storing `sourceTitle`, `sourceText`, `title`, `text`, `provider`, `model`, `status` (`'pending'` or `'failed'`, never auto-approved), `paragraphs[]`, `quality`, and timestamps.
- **3.2.5.5 Error Handling:** Catches timeouts (`504`), rate limits (`429`), and provider errors cleanly via `TranslationProviderError`, retrying transient failures (`maxRetries = 2`) and recording paragraph-level errors without crashing the request.

#### 3.2.6 Background Translation Job Queue & Public SSE Publishing
- **3.2.6.1 Introduction:** Offloads multi-language or large (`> 1500` chars / `> 2` languages) translation workloads to an asynchronous job runner (`lib/translationJobs.js`, `/api/translations/jobs`, `/api/translations/jobs/[jobId]/retry`) and streams published orders (`/api/public`, `/api/stream`).
- **3.2.6.2 Inputs:** `orderId`, `targetLanguages`, `onlyFailed`, or `publish` action.
- **3.2.6.3 Processing:** Enqueues a persisted job in `db.translationJobs` returning `202 Accepted` immediately; processes paragraphs asynchronously while updating `progress.percent` and `perLanguage` status; supports retrying failed jobs/paragraphs; emits `pub` events on `bus` upon `SUPER_ADMIN` (or explicitly authorized) publication.
- **3.2.6.4 Outputs:** Persisted job progress objects, public JSON order payloads containing only `status === 'published'` orders and `'approved'` translations, and live SSE `data:` frames.
- **3.2.6.5 Error Handling:** Marks jobs `partial_failed` or `failed` with per-language error reasons while preserving completed languages for selective retry.

---

### 3.5 Non-Functional Requirements

#### 3.5.1 Performance
- Synchronous API metadata/auth/query routes respond in `< 100ms` locally; large translation jobs return `202 Accepted` immediately via asynchronous background queuing (`enqueueTranslationJob`).
- Provider calls enforce bounded timeouts (`12,000ms` MyMemory, `25,000ms` Claude) and bounded OCR page limits (`12` pages max per automatic pass).

#### 3.5.2 Reliability
- Retry logic with exponential backoff (`maxRetries = 2`) handles transient `429` and `5xx` translation errors; exclusive file writes (`wx`) guarantee zero overwrite of original documents.

#### 3.5.3 Availability
- SSE `/api/stream` maintains persistent connections with `25,000ms` heartbeat `: ping` frames and cleans up listeners on request abort.

#### 3.5.4 Security
- Salted `scrypt` password hashing with `crypto.timingSafeEqual`.
- HMAC-SHA256 signed `HttpOnly` cookies verified at Edge (`middleware.js`) and Node (`currentUser()`) against `db.sessions` and `tokenVersion`.
- Login brute-force protection (`5` failures / `15` min → `429`).
- Strict path-traversal neutralization (`path.basename` + `path.resolve` containment check) on `readOriginalFile`.
- `X-Content-Type-Options: nosniff` on all file download/preview responses.

#### 3.5.5 Maintainability
- Clean separation of concerns across `lib/rbac.js`, `lib/auth.js`, `lib/storage.js`, `lib/docProcessor.js`, `lib/translationProviders.js`, `lib/translationQuality.js`, `lib/translationJobs.js`, and `lib/translate.js`; translation providers can be swapped without modifying route handlers.

#### 3.5.6 Portability
- Pure JavaScript/N-API server dependencies run cleanly on Windows, macOS, and Linux Node.js `v20+`/`v22+` environments without requiring global OS binaries like `tesseract` or `poppler`.

### 3.7 Design Constraints
- Backend state persists in `data/db.json` with automatic forward migration (`migrateData`) so existing records remain intact across schema upgrades.
- Never auto-approve or auto-publish AI or TM translations.

### 3.9 Other Requirements
- Every security-relevant event (`LOGIN_SUCCESS`, `LOGIN_BLOCKED_INACTIVE`, `USER_*`, `DOCUMENT_UPLOADED`, `TRANSLATION_APPROVED`, `ORDER_PUBLISHED`, etc.) is recorded in `db.auditLogs` (capped at latest `200` entries).

---

## 4. Analysis Models

### 4.1 Data Flow Diagrams (DFD)

#### Level-0 Context DFD (Backend Subsystem)
```mermaid
flowchart LR
  FE["Frontend Client / API Caller"] -->|Auth, Uploads, Orders, Admin Requests| MW["Edge Middleware (middleware.js)"]
  MW -->|Authenticated Requests| API["Next.js Backend APIs (/api/*)"]
  API -->|Read/Write Records & Sessions| DB[("data/db.json")]
  API -->|Immutable Originals| FS[("storage/originals/*")]
  API -->|Text Translation Requests| EXT["Translation Providers (Claude / MyMemory)"]
  API -->|SSE Events & Binary/JSON Responses| FE
```

#### Level-1 DFD (Document Ingestion, RBAC & Translation Pipeline)
```mermaid
flowchart TD
  Req["Incoming HTTP Request"] --> Edge["Edge HMAC Verification (middleware.js)"]
  Edge -->|Valid Token| Auth["Server Session & RBAC Check (auth.js + rbac.js)"]
  Auth -->|Unauthorized| Err403["401 / 403 Response"]
  Auth -->|POST /api/documents/upload| Val["Signature, Size & SHA-256 Check (storage.js)"]
  Val -->|Unique & Valid| Store["Write Immutable Original (storage/originals)"]
  Val -->|Duplicate / Invalid| Err409["400 / 409 / 413 Response"]
  Store --> Proc["Extract PDF / DOCX / Scanned OCR (docProcessor.js)"]
  Proc -->|Failed| FailRec["Save processingStatus='failed' (db.json)"]
  Proc -->|Processed| Job["Translation Engine / Background Job (translate.js + translationJobs.js)"]
  Job -->|Check Exact/Fuzzy| TM[("db.translationMemory")]
  Job -->|Enforce Terms| Glos[("db.glossary")]
  Job -->|Drafts status='pending'| DB[("db.orders")]
  Auth -->|PATCH approve| SaveTM["Record Approved Pairs to TM"]
  Auth -->|PATCH publish + Separation Check| Pub["Set status='published' & Emit SSE (events.js)"]
```

---

## 5. GitHub Link
- **Repository URL:** `[Add GitHub Repository URL here — local workspace currently has no git remote configured]`

## 6. Deployed Link
- **Local Development URL:** `http://localhost:3000`
- **Production Deployed URL:** `[Add Live Deployed URL here]`
