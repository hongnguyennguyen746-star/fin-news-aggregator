# Repository Instructions

- **Always read `PROJECT.md` first** at the start of a session to understand the current Purpose, "Tiêu biểu" rules, architecture, active skills, and open items.
- **Always update `PROJECT.md` at the end of every session** whenever the project's purpose, scoring/filtering rules, source list, architecture, or deployment status changes — and append a brief dated entry to Section 6 (`Nhật ký phiên làm việc`).
- **Load relevant installed skills before acting** (see Section 7 of `PROJECT.md`):
  - UI/CSS/DOM/client JS edits in `web/` → `modern-web-guidance`, `react-best-practices`
  - Running dev server / debugging end-to-end flows → `verification`, `systematic-debugging`
  - Pipeline/DB/API feature or bugfix → `test-driven-development`, `verification-before-completion`
  - Purpose shifts or new major features → `brainstorming`, `writing-plans`, `executing-plans`
  - Going public on Vercel + Supabase → `vercel-storage`, `env-vars`, `deployments-cicd`, `vercel-cli`, `client-side-security`
  - Before merging/shipping major changes → `requesting-code-review`
- **Strict Free-Only (0đ) Rule:** Never adopt, integrate, or trigger paid APIs, paid hosting plans, paid subscriptions, or metered overages. If a feature requires a paid service or billing card, **do not implement it** — explain the free alternative first or stop and ask the user. Never bypass paywalls, CAPTCHAs, or anti-bot gates; for paywalled news, only search legitimate free alternate coverage from trusted public outlets and attribute the source transparently.
- Never commit `.env`, `web/.env.local`, or `data/finnews.db`.
