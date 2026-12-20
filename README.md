# Chatty

A Discord-like real-time communication platform built as a Turborepo monorepo.

- **1:1 direct messaging** with typing indicators, reactions, replies, edits, deletes, read receipts, and online presence
- **Servers & channels** — create/join servers, text channels, member management
- **Supabase Auth** — Google, GitHub, and email/password login; password reset emails
- Voice/video calls are planned (Phase 4)

## Tech stack

| Layer    | Tech |
|----------|------|
| Web      | Next.js 15, React, TypeScript, Tailwind CSS, Zustand, Socket.IO client, Axios, Supabase JS |
| Server   | Node.js, Express 4, Socket.IO, MongoDB + Mongoose, TypeScript (tsx) |
| Shared   | `@chatty/shared` — types + Zod schemas, consumed as TS source |
| Monorepo | Turborepo + npm workspaces |

## Project structure

```
├── apps/
│   ├── web/        # Next.js app (port 3000)
│   └── server/     # Express + Socket.IO API (port 4000)
├── packages/
│   └── shared/     # Shared types & Zod schemas
├── scripts/
│   └── socket-smoke-test.mjs   # two-user realtime E2E check
└── turbo.json
```

## Prerequisites

- Node.js >= 20, npm 11+
- A [Supabase](https://supabase.com) project (for auth)
- MongoDB — Atlas (recommended) or local MongoDB; `npm run dev:memory` needs neither

## Setup

```bash
npm install
```

### Environment variables

**`apps/web/.env.local`**

```env
NEXT_PUBLIC_API_URL=http://localhost:4000
NEXT_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
```

**`apps/server/.env`**

```env
PORT=4000
NODE_ENV=development

# MongoDB connection string — also used by MongoDB Compass
# Compass: New Connection → paste this URI
MONGODB_URI=mongodb://127.0.0.1:27017/chatty
# Atlas example:
# MONGODB_URI=mongodb+srv://<user>:<password>@cluster.mongodb.net/chatty

# Supabase (must match the web project)
SUPABASE_URL=https://your-project-ref.supabase.co
# SUPABASE_JWT_SECRET=   # only for legacy HS256 projects; new projects use JWKS

CLIENT_ORIGIN=http://localhost:3000
COOKIE_SECURE=false
```

See `.env.example` files in each app. **Never commit real credentials** — `.env*` files are gitignored.

### Supabase dashboard setup (one-time)

1. **Authentication → Providers**: enable Google and GitHub, add your OAuth app credentials
2. **Authentication → URL Configuration**: add `http://localhost:3000` to redirect URLs
3. Copy the project URL and anon key into the env files above

## Running

```bash
npm run dev          # both apps, real MongoDB (requires MONGODB_URI)
npm run dev:memory   # both apps, in-memory MongoDB (no setup, data not persisted)
```

- Web: http://localhost:3000
- API: http://localhost:4000 (`GET /api/health`)

## Database seeding

Populate Atlas/local Mongo with demo users, DMs, servers, and channels:

```bash
npm run seed --workspace=apps/server
```

Creates 6 demo users (`aria`, `ben`, `cleo`, `dev`, `ema`, `finn` — `@chatty.demo` emails), DM history, and two servers ("Chatty Hangout", "Dev Squad"). Safe to re-run — skips if data exists. Demo users can't log in (no Supabase account); they exist as message authors/members.

## Testing

```bash
npx turbo run typecheck   # all packages
npm run lint --workspace=apps/web
node scripts/socket-smoke-test.mjs   # realtime E2E (requires Supabase credentials)
```

## API overview

REST (all require `Authorization: Bearer <supabase-access-token>`):

- `GET /api/auth/me` — current user (auto-provisioned in Mongo on first login)
- `GET /api/users/search?q=` — find users to DM
- `GET/POST /api/conversations` — list / find-or-create DM
- `GET /api/conversations/:id/messages?before=` — paginated history
- `GET/POST /api/servers`, `GET /api/servers/:id`, `POST /:id/channels`, `POST /:id/join`, `POST /:id/leave`

Socket.IO events (JWT-authenticated): `message:send/edit/delete/react/read`, `typing:start/stop`, `conversation:open`, with server→client `message:new/updated/deleted/reaction/read:update`, `typing:update`, `user:online/offline`. See `apps/server/src/sockets/` for the full list.

## Roadmap

- [x] Auth (Supabase: Google/GitHub/email), user profiles
- [x] Real-time DMs, presence, typing, reactions, read receipts
- [x] Servers, channels, membership
- [ ] Invite links, roles/permissions UI, unread badges
- [ ] Voice/video calls + screen sharing (WebRTC)
