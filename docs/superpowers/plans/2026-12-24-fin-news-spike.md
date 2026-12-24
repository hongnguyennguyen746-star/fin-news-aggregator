# Financial News Aggregator — Spike Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build and run a Python Spike (`fin-news-aggregator`) that pulls the last 72 hours of financial news from free global and Vietnamese sources (with labeled `via Google News RSS` fallbacks), deduplicates and clusters events with anti-rehash attribution, scores articles on a 4-axis 100-point rubric (with optional Gemini free-tier LLM + multilingual embeddings or `--no-llm` heuristic fallback), and outputs `clusters.json`, `clusters.csv`, `feed_health.json`, and an interactive self-contained `output/report.html` with live weight sliders and EN-first bilingual toggle.

**Architecture:** Linear modular pipeline orchestrated by `src/main.py`: `fetch.py` pulls RSS/Atom/official feeds within a 72h window and records per-feed health; `clean.py` normalizes URLs/titles, applies scope hard-gate rules, and extracts rehash/attribution signals; `cluster.py` groups articles into Event Clusters (Gemini embeddings when keyed, TF-IDF cosine otherwise), computes independent source count, and selects one representative article prioritizing lowest tier → non-paywall → richest numeric detail; `score.py` evaluates Tier/type gates and 4-axis scores plus EN/VI summaries (Gemini structured JSON with heuristic fallback); `report.py` renders CSV, JSON, and a single self-contained HTML file with embedded JSON and client-side JS recalculation.

**Tech Stack:** Python 3.11+, `httpx`, `feedparser`, `beautifulsoup4`, `pyyaml`, `python-dotenv`, `scikit-learn`, `google-genai`, `pytest` (optional `uv` or `venv`).

**Spec:** [docs/design.md](../../design.md)

## Global Constraints

- Cost: **0đ** news API cost; Gemini API free tier (`GEMINI_API_KEY` in `.env`) optional — pipeline **must** also run end-to-end with `--no-llm` or unset key.
- Collection window: **72 hours** (`--hours 72` default; target ~150–300 raw articles before filtering).
- Sources: Direct free RSS/Atom/public feeds first; fallback `via Google News RSS` (`site:<domain>`) allowed and explicitly labeled `via_google_news_rss: true` in `sources.yaml`, `feed_health.json`, and UI badges. Never attempt to bypass paywalls or anti-bot walls.
- Trust gates: **Tier 0** (official: Fed, ECB, World Bank, IMF, SBV, GSO, MoF, HOSE/HNX) and **Tier 1** (Reuters, Bloomberg, FT, WSJ, AP, Nikkei Asia) pass with **>= 1** source; **Tier 2–3** require **>= 2 independent** sources.
- Rehash rule: Articles citing another outlet (e.g. `"Theo CafeF"`, `"Theo Bloomberg"`, `"Theo Reuters"`) or sharing `> 0.85` 5-gram shingle Jaccard similarity count as **1** independent source with the cited/original article.
- Content streams: `hard_event` (main feed), `perspective` (kept only if from Tier 0/1 or flagged major institutional report; separate label/tab), `noise` (dropped to Filtered Out).
- Representative priority: **Lowest tier → Non-paywall → Richest numeric/fact density**; paywalled sources move to `reference_sources`.
- Rubric weights & thresholds (defaults from `weights.yaml`): Impact **35**, Consensus **20**, VN Relevance **25**, Novelty/Delta **20**; Daily Feed **`>= 70`** (soft cap 20–25/day), Timeline Only **`45–69`** (only when attached to a storyline), Filtered Out **`< 45`**.
- Language: Bilingual **EN / VI**, defaulting to **EN** (`default_lang: "en"`).
- Location: `e:\Antigravity\Linh tinh\fin-news-aggregator`.

## Review Focus

1. **Cross-outlet rehashed Vietnamese news ("xào tin"):** An article containing `"Theo Bloomberg"` / `"Theo CafeF"` or >85% shingle overlap with another article in the same cluster must NOT increment `independent_source_count`. (Tested in Task 3 & Task 4.)
2. **Paywalled Tier-1 article paired with free coverage:** When Bloomberg (`tier=1, paywall=true`) and CNBC (`tier=2, paywall=false`) cover the same event, `primary_article` must be CNBC (free), Bloomberg must appear in `reference_sources`, and the cluster must still pass the Tier-1 gate. (Tested in Task 4.)
3. **Google News RSS quirks & missing timestamps:** Titles ending in `" - Reuters"` / `" - CafeF"` must be stripped cleanly, HTML entities unescaped, and entries with missing/unparseable dates flagged rather than crashing or silently vanishing. (Tested in Task 2 & Task 3.)
4. **Missing/rate-limited/malformed Gemini responses:** When `GEMINI_API_KEY` is unset, HTTP 429 occurs, or Gemini returns invalid JSON, clustering and scoring must degrade cleanly to heuristic mode and record `scoring_mode="heuristic"` without aborting the run. (Tested in Task 4 & Task 5.)
5. **HTML injection & live weight recalculation safety:** Headlines/summaries containing `<script>`, quotes, or Vietnamese diacritics must be safely escaped inside `report.html` (embedded JSON with `</script>` escaped to `<\/script>` and rendered via `textContent`), and sliders must recompute weighted totals and bucket tabs immediately. (Tested in Task 6.)

---

### Task 1: Scaffold, Models, and Configuration

**Files:**
- Create: `pyproject.toml`
- Create: `.env.example`
- Create: `config/sources.yaml`
- Create: `config/weights.yaml`
- Create: `src/__init__.py`
- Create: `src/models.py`
- Create: `README.md`
- Test: `tests/test_config.py`

**Interfaces:**
- Produces:
  - Dataclasses in `src/models.py`: `SourceConfig`, `WeightsConfig`, `Article`, `FeedHealth`, `EventCluster`, `ScoredCluster`
  - `load_sources(path: Path) -> list[SourceConfig]`
  - `load_weights(path: Path) -> WeightsConfig`

- [ ] **Step 1: Write failing test `tests/test_config.py`**
  - Assert `load_sources(Path("config/sources.yaml"))` returns sources spanning both `"global"` and `"vn"`, includes Tiers `0`, `1`, `2`, flags `paywall=True` on Bloomberg/FT/WSJ, and tags Google News fallback feeds with `via_google_news_rss=True`.
  - Assert `load_weights(Path("config/weights.yaml"))` loads weights summing to `100` (`impact=35, consensus=20, vn_relevance=25, novelty=20`), `daily_threshold=70`, `timeline_threshold=45`, `soft_daily_cap=25`, `default_lang="en"`.
- [ ] **Step 2: Run pytest to verify failure**
  - Run: `pytest tests/test_config.py -v`
  - Expected: FAIL (`ModuleNotFoundError` / missing files).
- [ ] **Step 3: Create `pyproject.toml`, `.env.example`, `config/sources.yaml`, `config/weights.yaml`, `src/__init__.py`, `src/models.py`, and `README.md`**
  - `pyproject.toml` declares `httpx`, `feedparser`, `beautifulsoup4`, `pyyaml`, `python-dotenv`, `scikit-learn`, `google-genai`, and dev dependency `pytest`.
  - `config/sources.yaml` includes official Tier 0 (Fed, ECB, World Bank, IMF, SBV, GSO, MoF Vietnam), Tier 1 (Reuters, Bloomberg, FT, WSJ, AP Business, Nikkei Asia via direct or `site:` Google News RSS), Tier 2–3 (CNBC, Yahoo Finance, MarketWatch, VnExpress Kinh doanh, VnEconomy, CafeF, Vietstock, Báo Đầu Tư, TBKTSG / Saigon Times).
  - `config/weights.yaml` stores 4-axis weights, thresholds, `rehash_similarity_threshold: 0.85`, `cluster_cosine_threshold_tfidf: 0.32`, `cluster_cosine_threshold_embed: 0.82`, scope include/exclude keywords (EN + VI), and VN-relevance keywords.
  - `.env.example` lists `GEMINI_API_KEY=`, `GEMINI_CHAT_MODEL=gemini-2.5-flash`, `GEMINI_EMBED_MODEL=text-embedding-004`.
  - Note in `README.md`: 3-command quickstart (`--no-llm` and keyed mode).
- [ ] **Step 4: Run pytest to verify pass**
  - Run: `pytest tests/test_config.py -v`
  - Expected: PASS.

---

### Task 2: Feed Fetcher & Source Health (`src/fetch.py`)

**Files:**
- Create: `src/fetch.py`
- Test: `tests/test_fetch.py`

**Interfaces:**
- Consumes: `SourceConfig`, `Article`, `FeedHealth` from `src/models.py`
- Produces:
  - `parse_feed_entries(xml_bytes: bytes, source: SourceConfig, cutoff_utc: datetime) -> list[Article]`
  - `fetch_all_sources(sources: list[SourceConfig], hours: int = 72, timeout_sec: float = 15.0) -> tuple[list[Article], list[FeedHealth]]`

- [ ] **Step 1: Write failing tests in `tests/test_fetch.py`**
  - `test_filters_entries_older_than_72h`: parses synthetic RSS XML with one fresh entry (12h ago) and one stale entry (120h ago); returns only the fresh one.
  - `test_missing_timestamp_kept_with_flag`: entry with no `pubDate` is kept with `published_at=None` and `timestamp_missing=True` instead of raising.
  - `test_fallback_to_google_news_rss_when_primary_fails`: monkeypatches HTTP client so primary URL returns 403 and `fallback_url` returns valid RSS; verifies `FeedHealth.status == "ok_fallback"`, `via_google_news_rss is True`, and articles are returned.
  - `test_blocked_source_records_health_without_raising`: both URLs return 403 → returns empty articles for that source and `FeedHealth.status == "blocked"`.
- [ ] **Step 2: Run pytest to verify failure**
  - Run: `pytest tests/test_fetch.py -v`
  - Expected: FAIL.
- [ ] **Step 3: Implement `src/fetch.py`**
  - Uses `httpx.Client` with polite User-Agent and timeout; parses RSS/Atom via `feedparser`; strips HTML from summaries via `BeautifulSoup`; converts timestamps to UTC; supports per-source `fallback_url` and records exact HTTP status, error text, `item_count_raw`, `item_count_kept`, `status` (`ok`, `ok_fallback`, `blocked`, `dead`, `empty`).
- [ ] **Step 4: Run pytest to verify pass**
  - Run: `pytest tests/test_fetch.py -v`
  - Expected: PASS.

---

### Task 3: Cleaning, Scope Hard-Gate & Anti-Rehash (`src/clean.py`)

**Files:**
- Create: `src/clean.py`
- Test: `tests/test_clean.py`

**Interfaces:**
- Consumes: `Article`, `WeightsConfig` from `src/models.py`
- Produces:
  - `normalize_url(url: str) -> str`
  - `clean_title(title: str, source_name: str) -> str`
  - `extract_cited_outlet(text: str) -> str | None`
  - `shingle_jaccard(text_a: str, text_b: str, k: int = 5) -> float`
  - `is_in_scope(article: Article, weights: WeightsConfig) -> tuple[bool, str]`
  - `clean_and_dedupe_urls(articles: list[Article], weights: WeightsConfig) -> tuple[list[Article], list[Article]]` (returns `(kept, dropped_out_of_scope)`)

- [ ] **Step 1: Write failing tests in `tests/test_clean.py`**
  - `test_clean_title_strips_google_news_publisher_suffix`: `"Fed holds rates steady - Reuters"` → `"Fed holds rates steady"`, HTML entities like `&amp;` decoded.
  - `test_normalize_url_strips_utm_params_and_fragment`: removes `utm_*`, `fbclid`, `ref`, `#section`.
  - `test_extract_cited_outlet_vn_and_en`: detects `"Theo Bloomberg"`, `"(Theo CafeF)"`, `"citing Reuters"`, `"Sources: FT"`; returns normalized lowercase token.
  - `test_shingle_jaccard_detects_rehash`: near-identical VN text (>85% 5-gram overlap) scores `>= 0.85`; unrelated articles score `< 0.2`.
  - `test_is_in_scope_rejects_noise_and_keeps_macro`: rejects `"5 cổ phiếu nên mua tuần tới"` and meme-coin pump headlines; keeps `"NHNN hút ròng 10.000 tỷ qua tín phiếu"` and `"Fed signals two rate cuts in 2027"`.
  - `test_dedupe_urls_prefers_direct_over_google_news`: identical canonical URL from direct feed and Google News keeps direct entry.
- [ ] **Step 2: Run pytest to verify failure**
  - Run: `pytest tests/test_clean.py -v`
  - Expected: FAIL.
- [ ] **Step 3: Implement `src/clean.py`**
  - Pure deterministic text/URL normalization, regex attribution detector for EN/VI, lowercase word 5-gram Jaccard helper, and scope include/exclude check backed by `config/weights.yaml`.
- [ ] **Step 4: Run pytest to verify pass**
  - Run: `pytest tests/test_clean.py -v`
  - Expected: PASS.

---

### Task 4: Clustering, Anti-Rehash Counting & Representative Selection (`src/cluster.py`)

**Files:**
- Create: `src/cluster.py`
- Test: `tests/test_cluster.py`

**Interfaces:**
- Consumes: `Article`, `WeightsConfig`, `EventCluster` from `src/models.py`; `shingle_jaccard`, `extract_cited_outlet` from `src/clean.py`
- Produces:
  - `cluster_articles(articles: list[Article], weights: WeightsConfig, gemini_client: object | None = None, embed_model: str = "text-embedding-004") -> list[EventCluster]`
  - `select_representative(articles: list[Article]) -> tuple[Article, list[Article]]`
  - `count_independent_sources(articles: list[Article], rehash_threshold: float = 0.85) -> tuple[int, list[str], int]` (returns `(independent_count, independent_source_names, rehash_count)`)

- [ ] **Step 1: Write failing tests in `tests/test_cluster.py`**
  - `test_select_representative_prefers_free_over_paywall_tier1`: Bloomberg (`tier=1, paywall=True`) + CNBC (`tier=2, paywall=False`) → CNBC is primary, Bloomberg is in `reference_sources`, cluster `best_tier == 1`.
  - `test_rehash_citation_does_not_inflate_independent_count`: 1 Bloomberg article + 2 VN articles containing `"Theo Bloomberg"` → `independent_source_count == 1`, `rehash_count == 2`.
  - `test_shingle_near_duplicate_counts_once`: 2 Tier-2 VN articles with >85% word shingle overlap → `independent_source_count == 1`, `rehash_count == 1`.
  - `test_tfidf_fallback_groups_same_event_and_separates_unrelated`: 2 articles about Fed holding rates at 4.25% cluster together; 1 article about Vingroup EV exports forms its own cluster.
  - `test_embedding_failure_falls_back_to_tfidf`: stub `gemini_client` raising RuntimeError → completes cleanly via TF-IDF without raising.
- [ ] **Step 2: Run pytest to verify failure**
  - Run: `pytest tests/test_cluster.py -v`
  - Expected: FAIL.
- [ ] **Step 3: Implement `src/cluster.py`**
  - Greedy/connected-components cosine clustering using Gemini embeddings when `gemini_client` is provided (with batching & automatic fallback to `TfidfVectorizer` on any API error), independent source deduplication using cited outlet + shingle overlap, and representative selection `(article.paywall, article.tier, -numeric_token_count, article.via_google_news_rss)`. Note carefully: per spec (`Gốc nhất → Không paywall → Đầy đủ số liệu nhất`, with explicit exception that paywalled Tier 0/1 defers primary link to best free article), rank non-paywall first, then lowest tier, then richest numeric detail, while preserving `best_tier = min(a.tier for a in articles)` so Tier-0/1 gate still credits paywalled Tier-1 coverage!
- [ ] **Step 4: Run pytest to verify pass**
  - Run: `pytest tests/test_cluster.py -v`
  - Expected: PASS.

---

### Task 5: 4-Axis Scoring, Tier Gate, Storyline & Bilingual Summary (`src/score.py`)

**Files:**
- Create: `src/score.py`
- Test: `tests/test_score.py`

**Interfaces:**
- Consumes: `EventCluster`, `ScoredCluster`, `WeightsConfig` from `src/models.py`
- Produces:
  - `passes_trust_gate(cluster: EventCluster) -> tuple[bool, str]`
  - `compute_total_score(impact: float, consensus: float, vn_relevance: float, novelty: float, weights: WeightsConfig) -> float`
  - `classify_bucket(total_score: float, event_type: str, trust_passed: bool, has_storyline: bool, best_tier: int, weights: WeightsConfig) -> str` (returns `"daily_feed"`, `"timeline_only"`, `"perspective"`, or `"filtered_out"`)
  - `score_clusters(clusters: list[EventCluster], weights: WeightsConfig, gemini_client: object | None = None, chat_model: str = "gemini-2.5-flash") -> list[ScoredCluster]`

- [ ] **Step 1: Write failing tests in `tests/test_score.py`**
  - `test_trust_gate_tier0_and_tier1_pass_with_one_source`: `best_tier=0, independent_source_count=1` → True; `best_tier=1, independent_source_count=1` → True.
  - `test_trust_gate_tier2_requires_two_independent_sources`: `best_tier=2, independent_source_count=1` → False; `independent_source_count=2` → True.
  - `test_perspective_only_kept_for_tier0_or_1`: `event_type="perspective"` with `best_tier=2` → `"filtered_out"`; with `best_tier=1` and score `>= 45` → `"perspective"`.
  - `test_bucket_boundaries_70_and_45`: `70` → `"daily_feed"`, `62` with `storyline_key="fed-rate-cycle"` → `"timeline_only"`, `62` without storyline → `"filtered_out"`, `44` → `"filtered_out"`.
  - `test_heuristic_scoring_and_gemini_malformed_json_fallback`: stub `gemini_client` returning invalid JSON / raising 429 → returns `ScoredCluster` with `scoring_mode == "heuristic"` and valid 4-axis scores in range.
- [ ] **Step 2: Run pytest to verify failure**
  - Run: `pytest tests/test_score.py -v`
  - Expected: FAIL.
- [ ] **Step 3: Implement `src/score.py`**
  - Implements deterministic trust gate, heuristic 4-axis scorer (numeric/policy regex signals, independent source count, VN-relevance keyword hits, novelty via storyline delta & publish recency), and optional Gemini structured JSON call (batched with small sleep for free-tier RPM) returning `event_type`, `storyline_key`, `impact`, `consensus`, `vn_relevance`, `novelty`, `reason_en`, `reason_vi`, `title_en`, `title_vi`, `bullets_en`, `bullets_vi`, `vn_implication_en`, `vn_implication_vi`. Stores raw 0–100 normalized sub-scores alongside default weighted total so JS sliders in `report.html` recompute accurately.
- [ ] **Step 4: Run pytest to verify pass**
  - Run: `pytest tests/test_score.py -v`
  - Expected: PASS.

---

### Task 6: Exports, Interactive HTML Report & CLI (`src/report.py`, `src/main.py`)

**Files:**
- Create: `src/report.py`
- Create: `src/main.py`
- Test: `tests/test_report.py`

**Interfaces:**
- Consumes: `FeedHealth`, `ScoredCluster`, `WeightsConfig` from `src/models.py`; Tasks 2–5 entrypoints
- Produces:
  - `write_outputs(out_dir: Path, scored: list[ScoredCluster], health: list[FeedHealth], weights: WeightsConfig, run_meta: dict) -> dict[str, Path]`
  - CLI `python -m src.main [--no-llm] [--hours 72] [--limit 0] [--out output]`

- [ ] **Step 1: Write failing tests in `tests/test_report.py`**
  - `test_write_outputs_creates_all_four_artifacts`: creates `report.html`, `clusters.json`, `clusters.csv`, `feed_health.json` in `tmp_path`.
  - `test_report_html_escapes_script_injection_and_preserves_vietnamese`: headline containing `</script><script>alert(1)</script> Ngân hàng Nhà nước` is escaped in the embedded JSON (`<\/script>`) and never emitted raw in HTML; Vietnamese UTF-8 characters remain intact.
  - `test_report_html_contains_sliders_tabs_and_en_default`: asserts HTML includes weight sliders for `impact`, `consensus`, `vn_relevance`, `novelty`, threshold controls (`70` and `45`), bucket tabs (`Daily Feed`, `Timeline Only`, `Perspective`, `Filtered Out`), and EN default language toggle (`EN` / `VI` / `Both`).
- [ ] **Step 2: Run pytest to verify failure**
  - Run: `pytest tests/test_report.py -v`
  - Expected: FAIL.
- [ ] **Step 3: Implement `src/report.py` and `src/main.py`**
  - `report.py`: clean financial-editorial CSS (crisp light/dark contrast, readable typography, responsive cards, zero external CDN dependencies so it works completely offline). Embeds sanitized JSON (`</` → `<\/`). Vanilla JS computes live weighted score `sum(axis_norm * weight) / sum(weights)` and live bucket re-assignment when any slider moves, applies `soft_daily_cap` badge, and renders every string via `textContent` (no raw HTML injection).
  - `main.py`: loads `.env` (`load_dotenv()`), loads `sources.yaml` and `weights.yaml`, initializes `google.genai.Client` only if `--no-llm` is absent AND `GEMINI_API_KEY` is non-empty, runs Tasks 2→3→4→5→6, and prints a concise Vietnamese/English run summary table.
- [ ] **Step 4: Run full unit test suite**
  - Run: `pytest -v`
  - Expected: ALL PASS.

---

### Task 7: Live Spike Verification Run

**Files:**
- Generated outputs: `output/feed_health.json`, `output/clusters.json`, `output/clusters.csv`, `output/report.html`

- [ ] **Step 1: Install dependencies into local virtual environment (prefer `uv` or `python -m venv .venv`)**
- [ ] **Step 2: Run full test suite in `.venv`**
  - Run: `pytest -v`
  - Expected: ALL PASS.
- [ ] **Step 3: Run live Spike (`python -m src.main --hours 72`)**
  - Runs outside sandbox only if network is blocked in sandbox; inspect `output/feed_health.json` to document every source's live status (`ok`, `ok_fallback` via Google News RSS, `blocked`, `dead`).
- [ ] **Step 4: Inspect generated `output/clusters.json`, `output/clusters.csv`, and `output/report.html`**
  - Confirm ~150–300 raw articles collected (or explain exact count), deduplication clusters formed, Tier/rehash badges accurate, and no runtime errors. Update `config/sources.yaml` if any primary RSS URL has moved to a clearly published working URL.
- [ ] **Step 5: Summarize findings for user**
  - Share clickable links to `output/report.html`, `output/feed_health.json`, and `output/clusters.csv`, plus exact feed health summary and top sample clusters so the user can tune the weights interactively.
