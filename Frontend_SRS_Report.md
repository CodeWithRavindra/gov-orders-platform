# Bharat Orders — Multilingual Government Order Publishing Platform (Frontend)
## Software Requirements Specification (SRS)

- **Project Name:** Bharat Orders — Multilingual Government Order Publishing Platform (Frontend Subsystem)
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
| 1.0 | 2026-11-29 | `[Student Name(s)]` | Initial Frontend SRS for Bharat Orders (Enterprise GovTech UI, Role Layouts, Upload & Review Studios, Citizen Portal). |

---

## 1. Introduction

### 1.1 Purpose
This Software Requirements Specification (SRS) defines the complete functional, interface, and non-functional requirements for the **Frontend Subsystem** of **Bharat Orders**, a multilingual government order and circular publishing platform. It is written for frontend engineers, UI/UX designers, QA reviewers, and academic evaluators assessing the system for Continuous Assessment 3 (Autumn 2026).

### 1.2 Scope
1. **Software Product Identified:** *Bharat Orders Frontend Web Application* (`gov-orders` Next.js 14 App Router UI layer).
2. **Capabilities & Boundaries:**
   - **What it does:** Renders visually distinct, role-aware interfaces for **Public Citizens**, **Government Officials**, **Translation Reviewers**, and **Super Administrators**; provides a public landing page, state gazette reader with native-script switching (including RTL Urdu) and print support, multi-file PDF/DOCX/TXT drag-and-drop upload with real-time progress bars, an embedded document preview and text-correction workspace, a side-by-side translation review studio with paragraph-level Translation Memory and Glossary assistance, real-time Server-Sent Events (SSE) notifications, and an administration governance console.
   - **What it does not do:** The frontend does not perform authoritative security enforcement, password verification, OCR execution, or persistent storage directly; it delegates all authorization, document processing, and database persistence to the Backend API subsystem and strictly reflects server-verified permissions.
3. **Application & Objectives:**
   - Enable citizens across 12 Indian states/territories to discover, read, search, print, and download official government orders in English and 12 Indian languages with real-time live updates.
   - Streamline internal departmental submission, linguistic QA review, and administrative oversight through sortable/paginated data tables, multi-field filter panels, skeleton loaders, confirmation dialogs, and toast notifications.

### 1.3 Definitions, Acronyms, and Abbreviations
- **SRS:** Software Requirements Specification.
- **UI / UX:** User Interface / User Experience.
- **RBAC:** Role-Based Access Control (`SUPER_ADMIN`, `GOVERNMENT_OFFICIAL`, `TRANSLATION_REVIEWER`, `CITIZEN`).
- **SSE:** Server-Sent Events (`/api/stream`) used for real-time publication push notifications.
- **TM:** Translation Memory (approved source-to-target segment repository).
- **OCR:** Optical Character Recognition for scanned PDF documents.
- **RTL:** Right-to-Left text directionality (applied to Urdu `ur`).
- **SHA-256:** Cryptographic hash computed client-side via Web Crypto API for pre-upload duplicate checks.

### 1.4 References
1. IEEE Std 830-1998, *IEEE Recommended Practice for Software Requirements Specifications*, IEEE Computer Society.
2. Next.js 14 App Router Documentation (`next@14.2.15`), Vercel.
3. React 18 Documentation (`react@18.3.1`, `react-dom@18.3.1`), Meta Open Source.
4. Project Source Files: `gov-orders/app/globals.css`, `gov-orders/app/layout.js`, `gov-orders/app/page.js`, `gov-orders/components/ui/*`, `gov-orders/components/layout/*`, `gov-orders/components/dashboard/*`, `gov-orders/components/portal/*`.

### 1.5 Overview
Section 2 describes the frontend product perspective, core UI functions, user classes, constraints, and assumptions. Section 3 details external interfaces, structured functional requirements (inputs, processing, outputs, error handling), non-functional attributes, and design constraints. Section 4 presents Data Flow Diagrams (Level-0 and Level-1). Sections 5 and 6 provide repository and deployment references.

---

## 2. General Description

### 2.1 Product Perspective
The Frontend Subsystem operates as the presentation tier of the full-stack Next.js 14 application (`gov-orders`). It pairs Server Components (for server-side route protection and RBAC gating on `/dashboard`, `/dashboard/new`, `/dashboard/admin`, `/dashboard/[id]`, `/dashboard/documents/[id]`, and `/citizen`) with interactive React 18 Client Components (`'use client'`) styled through a custom CSS enterprise GovTech design system (`app/globals.css`).

### 2.2 Product Functions
- **Public Citizen Portal & Landing Experience (`/`, `/state/[code]`, `/citizen`):** Hero landing page with Login/Sign-in CTAs, platform workflow cards, state portal directory, real-time published gazette feed, category/language/search filtering, RTL rendering, print layout, and original document download.
- **Authentication Views (`/login`, `/signin`):** Unified login/sign-in form with quick-fill demo accounts for all 4 roles, `?next=` post-login redirect handling, and inline error banners.
- **Role-Based Administration Shell (`DashboardShell`):** Collapsible responsive sidebar, sticky top navigation bar, workflow alert notification dropdown, and role-specific KPI overview panels (`OfficialRolePanel`, `ReviewerRolePanel`, `AdminRolePanel`).
- **Data Management & Filtering:** Reusable sortable/paginated `DataTable` (`5`/`10`/`25`/`50` rows), 6-criteria advanced filter panel, skeleton loaders, empty states, and retryable error states.
- **Document Upload & Preview Studios (`/dashboard/new`, `/dashboard/documents/[id]`):** Multi-file drag-and-drop uploader (`XMLHttpRequest` progress bars, client SHA-256 pre-check), metadata form with auto-detect source language, PDF inline preview `<iframe>`, and manual extracted-text correction editor.
- **Translation Review & Governance Studios (`/dashboard/[id]`, `/dashboard/admin`):** Live background translation job progress tracker, quality/consistency diagnostics, side-by-side full document and paragraph-by-paragraph TM/Glossary views, confirmation dialogs, and Super Admin User/Glossary/TM/Settings management tabs.

### 2.3 User Characteristics
- **Public Citizen (`CITIZEN`):** General public browsing published circulars on desktop or mobile in regional languages; redirected to `/citizen` upon login; no training required.
- **Government Official (`GOVERNMENT_OFFICIAL`):** Department staff uploading PDF/DOCX/text circulars, verifying extracted text, initiating translations, and requesting publication.
- **Translation Reviewer (`TRANSLATION_REVIEWER`):** Language specialists assigned to review queues who inspect quality warnings, apply TM/Glossary terms, edit drafts, and approve or reject translations.
- **Super Administrator (`SUPER_ADMIN`):** System governance officers managing user accounts, RBAC roles, explicit publish permissions, reviewer assignments, official glossary terms, departments, states, and system policies.

### 2.4 General Constraints
- Built strictly with React 18 and Next.js 14 App Router without external third-party CSS or icon libraries; all SVG icons (`components/ui/Icons.js`) and UI primitives (`components/ui/*`) are custom-implemented.
- Supports desktop (`> 1024px`), tablet (`768px–1024px`), and mobile (`< 768px`) viewports.
- Never trusts client-side role state; UI hides restricted navigation while relying on server guards and API `401`/`403` enforcement.

### 2.5 Assumptions and Dependencies
- Modern evergreen browser supporting ES2020+, `EventSource` (SSE), `XMLHttpRequest` upload progress events, `FileReader`, and Web Crypto (`crypto.subtle.digest`) for client SHA-256 pre-checks.
- Backend API routes (`/api/auth`, `/api/public`, `/api/orders`, `/api/documents/*`, `/api/translations/*`, `/api/admin/*`, `/api/stream`) are available on the same origin.

---

## 3. Specific Requirements

### 3.1 External Interface Requirements

#### 3.1.1 User Interfaces
- **Visual Design System (`app/globals.css`):** White (`#ffffff`) and light-grey (`#f4f6f9`) backgrounds, authoritative navy blue primary (`#0f294d`), subtle civic red accents (`#b91c1c` / `#dc2626`), green approval indicators (`#15803d`), amber review badges (`#b45309`), sans-serif UI typography with `tabular-nums`, and serif legal document body typography (`Georgia, 'Noto Serif'`).
- **Public Layout (`PublicLayout.js`, `Nav.js`):** Civic top accent bar, sticky header with `Log in`, `Sign in`, `Dashboard`, and `Sign out` actions, and distinct public footer.
- **Internal Console Layout (`DashboardShell.js`, `Sidebar.js`, `Topbar.js`):** Fixed dark-navy collapsible sidebar (`264px` / `76px` rail on desktop, slide-out drawer on mobile), sticky topbar with quick search, `NotificationDropdown`, and `New Order` action.

#### 3.1.2 Hardware Interfaces
- Standard client display devices (desktop monitors, tablets, smartphones) and local filesystem access via browser file picker / drag-and-drop for document selection.

#### 3.1.3 Software Interfaces
- Consumes REST/JSON and `multipart/form-data` HTTP endpoints served by Next.js Route Handlers (`/api/*`).
- Subscribes to `EventSource('/api/stream')` for real-time publication broadcasts.
- Uses browser `window.print()` with `@media print` stylesheets to hide navigation chrome when printing official orders.

#### 3.1.4 Communications Interfaces
- HTTPS/HTTP1.1+ JSON requests (`fetch`), `XMLHttpRequest` multipart uploads for granular upload percentage events, and persistent SSE streams (`text/event-stream`).

---

### 3.2 Functional Requirements

#### 3.2.1 Public Landing Page, State Gazettes, and Citizen Dashboard
- **3.2.1.1 Introduction:** Enables unauthenticated citizens and signed-in `CITIZEN` users to discover and read published multilingual government orders (`/`, `/state/[code]`, `/citizen`).
- **3.2.1.2 Inputs:** Search keywords (`search`), document category selection (`All`, `Circular`, `Order`, `Notification`, `Advisory`, `Press Note`), state filter (`STATES`), and reading language selection (`en` + regional `LANGS`).
- **3.2.1.3 Processing:** Fetches `/api/public`, debounces state search queries (`200ms`), filters state cards and order cards client-side, applies `dir="rtl"` when viewing Urdu (`ur`), and listens to `/api/stream` to refresh feeds and display toast notifications on live publications.
- **3.2.1.4 Outputs:** State directory cards with live counts, expandable order reading cards, print-ready view, and direct original file download link (`/api/public/[id]/file?disposition=attachment`).
- **3.2.1.5 Error Handling:** Displays `CardGridSkeleton` during initial load, `EmptyState` with filter-reset CTA when zero matches occur, and `ErrorState` with a `Try again` retry button on fetch failure.

#### 3.2.2 Authentication & Role-Based Post-Login Redirection
- **3.2.2.1 Introduction:** Provides `/login` and `/signin` routes with server-backed authentication and automatic role-appropriate dashboard redirection.
- **3.2.2.2 Inputs:** Email address, password, optional quick-fill demo selection, and optional `?next=` query parameter.
- **3.2.2.3 Processing:** Submits `POST /api/auth`, validates safe internal `?next=` paths (blocking open redirects), routes `CITIZEN` users to `/citizen`, and routes staff (`SUPER_ADMIN`, `GOVERNMENT_OFFICIAL`, `TRANSLATION_REVIEWER`) to `/dashboard` (or safe `?next=`). Shows an `Open Dashboard` card if already signed in.
- **3.2.2.4 Outputs:** Toast notification confirming sign-in and immediate browser navigation to the target dashboard.
- **3.2.2.5 Error Handling:** Displays `AlertBanner` for `401` invalid credentials, `403` deactivated accounts, `429` rate-limited lockouts, and network failures.

#### 3.2.3 Role-Based Dashboard, Advanced Filters & Data Table
- **3.2.3.1 Introduction:** Renders real-time statistics, advanced filters, and a sortable/paginated orders table on `/dashboard`.
- **3.2.3.2 Inputs:** Quick search query, publish status, document type, target state, target language, translation readiness filter, sort column/direction, and page size (`5`/`10`/`25`/`50`).
- **3.2.3.3 Processing:** Computes live KPIs via `computeOrderStats(orders)`, renders `OfficialRolePanel`, `ReviewerRolePanel`, or `AdminRolePanel` strictly from server-verified `user.role`, filters records in memory, and passes results to `DataTable`.
- **3.2.3.4 Outputs:** KPI cards, segmented `TranslationProgress` bars, status/file/OCR badges, notification dropdown alerts, and direct links to `Preview` and `Review`.
- **3.2.3.5 Error Handling:** Redirects to `/login` on `401`, displays `AccessDenied` (`403`) for `CITIZEN`, and shows `TableSkeleton` / `KpiGridSkeleton` or `ErrorState` on failures.

#### 3.2.4 Multi-File Document Upload & Metadata Studio
- **3.2.4.1 Introduction:** Enables `GOVERNMENT_OFFICIAL` and `SUPER_ADMIN` users on `/dashboard/new` to upload multiple PDF/DOCX/TXT/MD files or submit direct text.
- **3.2.4.2 Inputs:** Dragged/selected files, per-file order number & title, description, department, category, issue date, effective date, source language (`auto` or explicit), target states, target languages, and `autoTranslate` toggle.
- **3.2.4.3 Processing:** Validates file extension and `15 MB` limit client-side, computes Web Crypto SHA-256 and queries `/api/documents/check-duplicate`, uploads each queued file via `XMLHttpRequest` to `/api/documents/upload` with live `0–100%` progress, and automatically selects regional languages when states are toggled.
- **3.2.4.4 Outputs:** Per-file extraction/OCR status badges, SHA-256 fingerprint preview, and quick links to **Preview & Correct Text** (`/dashboard/documents/[id]`) and **Review Studio** (`/dashboard/[id]`).
- **3.2.4.5 Error Handling:** Blocks invalid file types, oversized files, and SHA-256 duplicates inline in the queue before upload; surfaces server `400`/`409`/`413` errors with links to duplicate orders.

#### 3.2.5 Document Preview & Manual Text Correction Page
- **3.2.5.1 Introduction:** Provides `/dashboard/documents/[id]` for inspecting the original file alongside extracted text and recovering from extraction/OCR failures.
- **3.2.5.2 Inputs:** Manual edits to document title/extracted content, **Save Corrected Text**, **Save & Run Translations**, or **Re-extract** trigger.
- **3.2.5.3 Processing:** Embeds `/api/documents/[id]/file?disposition=inline` in an `<iframe>` for PDFs, renders file diagnostics (extraction method, OCR confidence, page/word count, SHA-256), and submits `PATCH /api/orders/[id]` (`correct_text` or `reprocess`).
- **3.2.5.4 Outputs:** Side-by-side original document preview, original file download button, and updated `processingStatus` badge (`processed` / `corrected` / `failed`).
- **3.2.5.5 Error Handling:** Displays a prominent extraction-failure `AlertBanner` when `processingStatus === 'failed'` and server-enforced `AccessDenied` (`403`/`404`) for unauthorized access.

#### 3.2.6 Side-by-Side Translation Review Studio
- **3.2.6.1 Introduction:** Enables assigned reviewers, department officials, and admins on `/dashboard/[id]` to monitor background jobs, inspect quality checks, edit/approve/reject translations, and publish orders.
- **3.2.6.2 Inputs:** Language tab selection, editor view toggle (`Full Document Editor` vs `Paragraphs, TM & Glossary`), edited title/text, rejection reason modal input, and confirmation modal actions.
- **3.2.6.3 Processing:** Polls `/api/translations/jobs?orderId=...` every `1.5s` while a background job is `queued`/`running`, computes dirty state (`isDirty`), switches RTL direction for Urdu, applies TM suggestions into the draft, and sends `PATCH /api/orders/[id]` or `POST /api/translations/jobs/[jobId]/retry`.
- **3.2.6.4 Outputs:** Live job progress banner, quality score (`0–100`) & untranslated/missing/consistency warnings, paragraph-by-paragraph TM/Glossary badges, `ConfirmDialog` prompts, and toast feedback.
- **3.2.6.5 Error Handling:** Disables `Approve` while unsaved edits exist, disables `Publish` with policy explanation when separation-of-duties or incomplete approvals apply, and displays inline alerts on API errors.

#### 3.2.7 Super Admin Governance Console
- **3.2.7.1 Introduction:** Provides `/dashboard/admin` strictly to `SUPER_ADMIN` accounts for managing users, reviewer assignments, glossary, Translation Memory, system settings, and audit logs.
- **3.2.7.2 Inputs:** New user form, role/active/explicit-publish controls, reviewer assignment dropdowns, new glossary term form, department/state/language/session-TTL settings.
- **3.2.7.3 Processing:** Calls `/api/admin/users`, `/api/admin/glossary`, `/api/admin/settings`, `/api/translation-memory`, and `/api/orders/[id]`; requires `ConfirmDialog` before deactivating accounts.
- **3.2.7.4 Outputs:** Interactive management tables, instant RBAC/session updates, and audit log viewer.
- **3.2.7.5 Error Handling:** Server Component wrapper blocks non-`SUPER_ADMIN` users with `403 — Super Admin Required`; prevents self-deactivation or self-downgrade.

---

### 3.5 Non-Functional Requirements

#### 3.5.1 Performance
- Static and client-interactive routes bundle under `~113 kB` First Load JS (`npm run build` output).
- Search inputs on `/state/[code]` are debounced (`200ms`) to prevent redundant network calls.
- Skeleton loaders render within `< 50ms` of route navigation during asynchronous data fetches.

#### 3.5.2 Reliability
- All asynchronous actions (`fetch`, `XMLHttpRequest`, `EventSource`) handle network failures gracefully without crashing React component trees, providing retry controls and toast error notifications.

#### 3.5.3 Availability
- Public citizen pages remain accessible without authentication; real-time SSE streams auto-update without manual browser refreshes.

#### 3.5.4 Security
- Frontend never sends or trusts client-asserted roles; all protected `/dashboard/*` and `/citizen` routes undergo server-side session and role checks before rendering HTML.
- Open redirects on `?next=` are prevented by validating single leading `/` relative paths.
- Destructive or high-impact actions (Re-translate, Publish, Unpublish, Deactivate User) require explicit confirmation via `ConfirmDialog`.

#### 3.5.5 Maintainability
- Modular folder structure separating primitives (`components/ui/`), layout shells (`components/layout/`), public portal (`components/portal/`), and dashboard features (`components/dashboard/`), with centralized constants (`lib/constants.js`) and CSS custom properties (`app/globals.css`).

#### 3.5.6 Portability
- Standard HTML5/CSS3/ES6+ React components tested in Next.js 14 across Windows and cross-platform browsers (Chrome, Edge, Firefox, Safari) with `@media print` and `prefers-reduced-motion` support.

### 3.7 Design Constraints
- Zero external CSS frameworks or third-party component kits; all styling is self-contained in `app/globals.css` and `components/ui/*`.

### 3.9 Other Requirements
- Accessibility: Keyboard-navigable controls, `focus-visible` outlines, ARIA roles (`role="dialog"`, `role="alert"`, `role="tablist"`, `role="progressbar"`, `aria-live="polite"`), and `Escape`-key modal dismissal.

---

## 4. Analysis Models

### 4.1 Data Flow Diagrams (DFD)

#### Level-0 Context DFD (Frontend Perspective)
```mermaid
flowchart LR
  Citizen["Public Citizen"] -->|Browse, Search, Print, Download| FE["Bharat Orders Frontend (Next.js App Router)"]
  Official["Government Official"] -->|Upload PDF/DOCX, Correct Text, Request Publish| FE
  Reviewer["Translation Reviewer"] -->|Edit, Apply TM, Approve/Reject| FE
  Admin["Super Administrator"] -->|Manage Users, Glossary, Settings, Publish| FE
  FE -->|REST JSON / Multipart XHR| API["Backend API Routes (/api/*)"]
  API -->|JSON Responses, PDF/File Streams, SSE Events| FE
```

#### Level-1 DFD (Frontend State, Routing & Component Flows)
```mermaid
flowchart TD
  Router["App Router & Server Guards (/dashboard/layout.js, /citizen/page.js)"] -->|Verified Role| Shell{"Role Shell Selection"}
  Shell -->|Public / CITIZEN| PublicUI["PublicLayout & CitizenDashboardClient (/ , /state/[code], /citizen)"]
  Shell -->|Staff Roles| DashUI["DashboardShell (Sidebar, Topbar, NotificationDropdown)"]
  DashUI -->|/dashboard| TableUI["Role KPIs + 6-Field Filters + DataTable"]
  DashUI -->|/dashboard/new| UploadUI["NewOrderClient (Drag & Drop, SHA-256 Precheck, XHR Progress)"]
  DashUI -->|/dashboard/documents/[id]| PreviewUI["DocumentPreviewClient (PDF Iframe + Text Correction)"]
  DashUI -->|/dashboard/[id]| ReviewUI["ReviewOrderClient (Job Poll, Quality Panel, Paragraph TM/Glossary)"]
  DashUI -->|/dashboard/admin| AdminUI["AdminGovernanceClient (Users, Glossary, TM, Settings, Audit)"]
  PublicUI -->|EventSource / Fetch| PublicAPI["/api/public, /api/stream"]
  UploadUI -->|XHR Multipart| UploadAPI["/api/documents/upload, /api/documents/check-duplicate"]
  ReviewUI -->|PATCH / Poll| OrderAPI["/api/orders/[id], /api/translations/jobs"]
```

---

## 5. GitHub Link
- **Repository URL:** `[Add GitHub Repository URL here — local workspace currently has no git remote configured]`

## 6. Deployed Link
- **Local Development URL:** `http://localhost:3000`
- **Production Deployed URL:** `[Add Live Deployed URL here]`
