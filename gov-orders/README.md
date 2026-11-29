# Bharat Orders – Multilingual Government Order Publishing
1. `npm install` 2. (optional) copy `.env.example` to `.env.local` and add ANTHROPIC_API_KEY 3. `npm run dev` → http://localhost:3000

Demo logins: official@gov.in / official123 (upload + translate + edit) · reviewer@gov.in / reviewer123 (approve + publish)
Flow: Official uploads order → AI translates into chosen languages → reviewer edits/approves each version → Publish → appears live on state pages (Server-Sent Events).
Data is stored in `data/db.json` (auto-created). Swap `lib/db.js` for a real database in production.
