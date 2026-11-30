# Skenetic Digital SEO Intelligence

Private, internal AI-powered SEO Management & Strategy SaaS platform built exclusively for **Skenetic Digital**.

## Architecture

- **Frontend**: React 19 + Vite + TypeScript + Tailwind CSS v4 + Recharts + Lucide Icons (`frontend/`)
- **Backend**: Node.js + Express + TypeScript + Zod + Helmet + Rate Limiting (`backend/`)
- **Database**: MySQL 8+ / TiDB Cloud via `mysql2` with 23 normalized tables (`backend/src/db/schema.sql`)
- **Security**:
  - Private login only (no public registration)
  - `bcryptjs` password hashing (12 rounds)
  - JWT access & refresh tokens in `HttpOnly` cookies
  - Role-Based Access Control (`super_admin` and `seo_manager`)
  - AES-256-GCM encryption for stored Google OAuth tokens
  - SSRF protection on all website/competitor crawl URLs

## Local Setup

### 1. Configure Environment Variables

Copy `.env.example` to `.env` in the project root and fill in your MySQL/TiDB credentials and secrets:

```bash
cp .env.example .env
```

### 2. Install Dependencies

```bash
npm install
npm install --prefix backend
npm install --prefix frontend
```

### 3. Run Database Migrations & Seed Super Admin

Ensure your MySQL 8+ or TiDB Cloud instance is reachable, then run:

```bash
npm run db:migrate
npm run db:seed
```

Default Super Admin credentials are read from `ADMIN_EMAIL` and `ADMIN_PASSWORD` in `.env`.

### 4. Start Development Servers

```bash
npm run dev
```

- Frontend: `http://localhost:5173`
- Backend API: `http://localhost:4000`
- Health Check: `http://localhost:4000/api/health`

## Production Build

```bash
npm run build
npm run start --prefix backend
```

Serve `frontend/dist` behind Nginx / Cloudflare / Vercel and proxy `/api` to the backend Node.js server.
