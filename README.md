# FinBrief — Global & Vietnam Financial News Aggregator

Monorepo containing:
- **Python Pipeline (`src/`, `config/`):** Pulls 23 global + Vietnamese financial sources (direct RSS + labeled `via Google News RSS`), filters scope & rehashes, clusters with `gemini-embedding-001` (or TF-IDF fallback), scores 4 axes + tracks Storyline inflection points via `gemini-3.5-flash-lite`, and stores into SQLite (`data/finnews.db`) or Supabase Postgres (`DATABASE_URL`).
- **Next.js Website (`web/`):** Editorial Brief public UI (EN-first bilingual `EN`/`VI`/`EN+VI`, Dark Mode, Daily Brief + Perspective + Storyline timelines) and password-protected `/admin` 5-minute review queue (Approve, Hide, Promote from Watchlist, Merge clusters, Quick Edit, Publish Edition).
- **Automation (`.github/workflows/ingest.yml`):** 3×/day cron (07:30, 12:15, 18:30 ICT).

See [docs/design.md](docs/design.md) (Spike) and [docs/design-v2-mvp.md](docs/design-v2-mvp.md) (MVP Website).

## Local Quickstart

```powershell
# 1. Run incremental ingest into local SQLite (or seed from Spike output)
.\.venv\Scripts\python -m src.ingest --hours 24 --auto-publish
# (Or seed instantly from Spike JSON: .\.venv\Scripts\python -m src.ingest --from-spike output/clusters.json --slot morning --auto-publish)

# 2. Start Next.js website locally
cd web
npm.cmd install
npm.cmd run dev
```

Open http://localhost:3000 (public feed), http://localhost:3000/storylines (timelines), and http://localhost:3000/admin (default local password: `admin123`, override via `ADMIN_PASSWORD` in `web/.env.local`).

## Deploying for \$0 (Vercel + Supabase + GitHub Actions)

1. Create a free Supabase project and run `db/schema.postgres.sql` in its SQL Editor.
2. Add `DATABASE_URL` and `GEMINI_API_KEY` to GitHub Repository Secrets (powers `.github/workflows/ingest.yml`).
3. Import the repo into Vercel with Root Directory = `web`, and set env vars `DATABASE_URL`, `ADMIN_PASSWORD`, and `ADMIN_SECRET`.
