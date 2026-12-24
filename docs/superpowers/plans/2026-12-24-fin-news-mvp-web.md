# Financial News Aggregator — Stage 2 MVP Website Implementation Plan

**Goal:** Turn the verified Stage-1 Spike into a public-ready 0đ monorepo website (`fin-news-aggregator`) with incremental SQLite/Postgres persistence, Storyline timelines with inflection-point tracking, a minimal Editorial Brief Next.js frontend (EN-first bilingual + dark mode), a password-protected 5-minute `/admin` review queue (Approve/Hide/Promote/Merge/Edit/Publish), and a 3×/day GitHub Actions cron workflow.

**Architecture:** Python (`src/db.py`, `src/ingest.py`) pulls feeds, filters out already-seen `canonical_url`s from DB, clusters with `gemini-embedding-001` (`0.74` threshold) or TF-IDF fallback, passes top 20 active `storylines` into `gemini-3.5-flash-lite` (with 1× retry on 503/JSON glitches) for 4-axis scoring + `is_inflection_point` + EN/VI translation, and stores drafts into SQLite (`data/finnews.db`) or Supabase Postgres (`DATABASE_URL`). Next.js App Router (`web/`) reads the same DB via Node 26 built-in `node:sqlite` locally or `pg` in production.

**Tech Stack:** Python 3.14 (`sqlite3`, optional `psycopg`), Next.js 15/16 App Router, React, TypeScript, Tailwind CSS, Node 26 `node:sqlite`, `pg`, GitHub Actions.

**Spec:** [docs/design-v2-mvp.md](../../design-v2-mvp.md)

## Review Focus

1. **Incremental dedupe across runs:** Running `ingest.py` twice on the same articles must not duplicate rows in `articles` or re-score already-stored `canonical_url`s.
2. **Cluster merge integrity (`/api/admin/merge`):** Merging cluster B into cluster A must move B's articles into A, recalculate `independent_source_count` and `best_tier`, mark B as `review_status='merged'` with `merged_into_id=A`, and keep A's non-paywall primary link.
3. **Admin auth boundary:** All mutating `/api/admin/*` endpoints must reject unauthenticated requests with `401` and verify HMAC-SHA256 cookies using timing-safe comparison.
4. **Storyline inflection-point routing:** Non-inflection follow-ups on an active storyline stay in `timeline_only` instead of crowding `daily_feed`, while inflection points enter `daily_feed` and still appear on `/storylines/[slug]`.
5. **Dual-DB SQL compatibility:** Schema and parameterized queries work identically on SQLite (`?`) and Postgres (`$1`), with automatic placeholder translation in `web/src/lib/db.ts` and `src/db.py`.

---

### Task 1: Database Schemas & Python Persistence Layer (`db/`, `src/db.py`)
- Create `db/schema.sqlite.sql`, `db/schema.postgres.sql`, `src/db.py`, `tests/test_db.py`.
- TDD: test schema init, edition creation, incremental `get_seen_urls()`, saving clusters/articles/health, active storylines query, `publish_edition()`, and `merge_clusters()`.

### Task 2: Pipeline Upgrades & Incremental Ingest CLI (`src/score.py`, `src/ingest.py`, `config/weights.yaml`)
- Lower `cluster_cosine_threshold_embed` to `0.74`.
- Upgrade `src/score.py`: accept `active_storylines`, return `is_inflection_point` (demote non-inflection follow-ups on existing storylines to `timeline_only`), retry 1× on transient `503`/JSON parse failure.
- Create `src/ingest.py`: CLI `python -m src.ingest --slot morning|midday|evening --hours 24 [--auto-publish] [--no-llm] [--from-spike output/clusters.json]` (supports fast seeding from existing Spike JSON too!).
- TDD: `tests/test_ingest.py`.

### Task 3: Scaffold Next.js App (`web/`) + Dual DB & Admin Auth Libraries
- Create `web/package.json`, `web/tsconfig.json`, `web/next.config.ts`, `web/postcss.config.mjs`, `web/src/app/layout.tsx`, `web/src/app/globals.css`, `web/.env.example`.
- Implement `web/src/lib/db.ts` (Node 26 `node:sqlite` + `pg` fallback when `DATABASE_URL` set, automatic `$1` ↔ `?` adapter, typed queries for public feed, storylines, and admin operations) and `web/src/lib/auth.ts` (HMAC-SHA256 HTTP-only cookie).
- Install npm packages via `npm.cmd install`.

### Task 4: Public Editorial Brief & Storylines UI (`web/src/app/`)
- `/` (`page.tsx` + client view `NewsBriefClient.tsx`): Editorial paper light + dark mode, `EN` / `VI` / `EN + VI` toggle (default `EN`), Daily Brief & Perspective tabs, grouped by Morning / Midday / Evening editions, concise cards with Tier/independent badges, VN impact, collapsible 4-axis breakdown, and non-paywall primary + reference links.
- `/storylines` (`page.tsx`) & `/storylines/[slug]` (`page.tsx`): Active macro storylines index & chronological timeline highlighting Major (inflection) vs. Update milestones.

### Task 5: Admin 5-Minute Review Queue (`/admin`, `/api/admin/*`) & GitHub Actions Cron
- `/admin` (`page.tsx` + `AdminClient.tsx`): Password login screen + review queue with tabs (`Daily Feed`, `Watchlist`, `Perspective`, `Timeline Only`, `Source Health`), 1-click Approve/Hide, Promote from Watchlist, Select 2+ → Merge, Quick Edit (`title_en`, `title_vi`, `storyline_slug`), and `Publish Edition`.
- `/api/admin/login`, `/api/admin/logout`, `/api/admin/clusters/[id]`, `/api/admin/merge`, `/api/admin/editions/[id]/publish`.
- `.github/workflows/ingest.yml`: 3×/day cron (`30 0 * * *`, `15 5 * * *`, `30 11 * * *` UTC = 07:30, 12:15, 18:30 ICT) + manual `workflow_dispatch`.

### Task 6: Full Verification & Local Seed
- Run full `pytest -v`.
- Seed `data/finnews.db` from our real Gemini-scored Spike `output/clusters.json` + `output/feed_health.json` (`--from-spike --auto-publish`) so the site immediately displays real bilingual EN/VI financial news!
- Run `npm.cmd run build`, then start Next.js and probe `/`, `/storylines`, `/admin`, and unauthorized `/api/admin/merge` (expect 401) in a single command.
