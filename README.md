# Bharat Orders — Multilingual Government Orders Platform

Cleanly separated full-stack architecture with a standalone **Next.js 14 Frontend** and an **Express.js + MongoDB Atlas + GridFS Backend**.

## Folder Structure

```text
gov-orders-platform/
├── frontend/                   # Next.js 14 App Router UI
│   ├── src/
│   │   ├── app/                # Pages & route layouts (no API handlers or DB code)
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
│   │   ├── middleware/         # JWT/HMAC auth, Multer upload, error handler
│   │   ├── controllers/        # Auth, orders, documents, translations, public, admin
│   │   ├── routes/             # Express route definitions mounted at /api/*
│   │   ├── services/           # GridFS file storage, PDF/DOCX/OCR, translation & RBAC
│   │   ├── app.js              # Express app setup
│   │   └── server.js           # HTTP server bootstrap
│   ├── vercel.json
│   ├── .env.example
│   └── package.json
└── package.json                # Root helper scripts
```

## MongoDB & GridFS File Storage

- **Structured Data Collections (`gov_orders`):** `users`, `orders`, `sessions`, `revokedSessions`, `config`, `auditLogs`, `glossary`, `translationMemory`, `translationJobs`.
- **Uploaded Files (`uploads` GridFS Bucket):** Uploaded PDF, DOCX, TXT, and MD files (up to 15 MB) are validated (magic bytes + SHA-256 duplicate detection) and stored in MongoDB GridFS (`uploads.files` and `uploads.chunks`), referenced by `order.file.gridfsId`.

## Local Setup

1. Configure `backend/.env` from `backend/.env.example` (set `MONGODB_URI`, `AUTH_SECRET`, and optionally `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `ANTHROPIC_API_KEY`).
2. Configure `frontend/.env.local` from `frontend/.env.example` (`BACKEND_URL=http://127.0.0.1:5000`).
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
