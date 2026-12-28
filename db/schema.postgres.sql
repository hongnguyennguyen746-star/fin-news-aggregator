CREATE TABLE IF NOT EXISTS editions (
    id TEXT PRIMARY KEY,
    edition_date TEXT NOT NULL,
    slot TEXT NOT NULL CHECK (slot IN ('morning', 'midday', 'evening')),
    status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
    raw_count INTEGER NOT NULL DEFAULT 0,
    in_scope_count INTEGER NOT NULL DEFAULT 0,
    cluster_count INTEGER NOT NULL DEFAULT 0,
    published_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS storylines (
    slug TEXT PRIMARY KEY,
    title_en TEXT NOT NULL,
    title_vi TEXT NOT NULL,
    summary_en TEXT NOT NULL DEFAULT '',
    summary_vi TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
    last_event_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS clusters (
    id TEXT PRIMARY KEY,
    edition_id TEXT NOT NULL REFERENCES editions(id),
    storyline_slug TEXT REFERENCES storylines(slug),
    is_inflection_point BOOLEAN NOT NULL DEFAULT TRUE,
    bucket TEXT NOT NULL CHECK (bucket IN ('daily_feed', 'watchlist', 'timeline_only', 'perspective', 'filtered_out')),
    review_status TEXT NOT NULL DEFAULT 'draft' CHECK (review_status IN ('draft', 'approved', 'hidden', 'merged')),
    merged_into_id TEXT REFERENCES clusters(id),
    event_type TEXT NOT NULL,
    best_tier INTEGER NOT NULL,
    trust_passed BOOLEAN NOT NULL,
    trust_reason TEXT NOT NULL DEFAULT '',
    independent_source_count INTEGER NOT NULL DEFAULT 1,
    independent_source_names_json TEXT NOT NULL DEFAULT '[]',
    rehash_count INTEGER NOT NULL DEFAULT 0,
    impact_norm DOUBLE PRECISION NOT NULL DEFAULT 0,
    consensus_norm DOUBLE PRECISION NOT NULL DEFAULT 0,
    vn_relevance_norm DOUBLE PRECISION NOT NULL DEFAULT 0,
    novelty_norm DOUBLE PRECISION NOT NULL DEFAULT 0,
    total_score DOUBLE PRECISION NOT NULL DEFAULT 0,
    scoring_mode TEXT NOT NULL DEFAULT 'heuristic',
    clustering_mode TEXT NOT NULL DEFAULT 'tfidf',
    title_en TEXT NOT NULL,
    title_vi TEXT NOT NULL,
    bullets_en_json TEXT NOT NULL DEFAULT '[]',
    bullets_vi_json TEXT NOT NULL DEFAULT '[]',
    vn_implication_en TEXT NOT NULL DEFAULT '',
    vn_implication_vi TEXT NOT NULL DEFAULT '',
    evidence_level TEXT NOT NULL DEFAULT 'snippet',
    confidence TEXT NOT NULL DEFAULT 'low',
    facts_en_json TEXT NOT NULL DEFAULT '[]',
    facts_vi_json TEXT NOT NULL DEFAULT '[]',
    so_what_en TEXT NOT NULL DEFAULT '',
    so_what_vi TEXT NOT NULL DEFAULT '',
    transmission_en_json TEXT NOT NULL DEFAULT '[]',
    transmission_vi_json TEXT NOT NULL DEFAULT '[]',
    transmission_chain_json TEXT NOT NULL DEFAULT '[]',
    winners_en_json TEXT NOT NULL DEFAULT '[]',
    winners_vi_json TEXT NOT NULL DEFAULT '[]',
    losers_en_json TEXT NOT NULL DEFAULT '[]',
    losers_vi_json TEXT NOT NULL DEFAULT '[]',
    watch_next_en_json TEXT NOT NULL DEFAULT '[]',
    watch_next_vi_json TEXT NOT NULL DEFAULT '[]',
    deep_analysis_json TEXT NOT NULL DEFAULT '',
    reason_en TEXT NOT NULL DEFAULT '',
    reason_vi TEXT NOT NULL DEFAULT '',
    primary_source_name TEXT NOT NULL,
    primary_tier INTEGER NOT NULL,
    primary_paywall BOOLEAN NOT NULL DEFAULT FALSE,
    primary_via_gnews BOOLEAN NOT NULL DEFAULT FALSE,
    primary_url TEXT NOT NULL,
    primary_image_url TEXT NOT NULL DEFAULT '',
    published_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS articles (
    canonical_url TEXT PRIMARY KEY,
    cluster_id TEXT NOT NULL REFERENCES clusters(id),
    source_id TEXT NOT NULL,
    source_name TEXT NOT NULL,
    region TEXT NOT NULL,
    tier INTEGER NOT NULL,
    paywall BOOLEAN NOT NULL DEFAULT FALSE,
    lang TEXT NOT NULL,
    title TEXT NOT NULL,
    url TEXT NOT NULL,
    image_url TEXT NOT NULL DEFAULT '',
    summary TEXT NOT NULL DEFAULT '',
    cited_outlet TEXT,
    via_google_news_rss BOOLEAN NOT NULL DEFAULT FALSE,
    published_at TIMESTAMPTZ,
    first_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS feed_health_logs (
    id BIGSERIAL PRIMARY KEY,
    edition_id TEXT NOT NULL REFERENCES editions(id),
    source_id TEXT NOT NULL,
    source_name TEXT NOT NULL,
    region TEXT NOT NULL,
    tier INTEGER NOT NULL,
    paywall BOOLEAN NOT NULL DEFAULT FALSE,
    via_google_news_rss BOOLEAN NOT NULL DEFAULT FALSE,
    status TEXT NOT NULL,
    http_status INTEGER,
    item_count_raw INTEGER NOT NULL DEFAULT 0,
    item_count_kept INTEGER NOT NULL DEFAULT 0,
    error TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_clusters_edition_bucket ON clusters(edition_id, bucket, review_status);
CREATE INDEX IF NOT EXISTS idx_clusters_storyline ON clusters(storyline_slug, published_at);
CREATE INDEX IF NOT EXISTS idx_articles_cluster ON articles(cluster_id);
CREATE INDEX IF NOT EXISTS idx_health_edition ON feed_health_logs(edition_id);

CREATE TABLE IF NOT EXISTS reports (
    id TEXT PRIMARY KEY,
    canonical_url TEXT NOT NULL UNIQUE,
    source_id TEXT NOT NULL,
    source_type TEXT NOT NULL CHECK (source_type IN ('vn_brokerage', 'substack')),
    author_or_firm TEXT NOT NULL,
    region TEXT NOT NULL DEFAULT 'vn',
    topic_tag TEXT NOT NULL DEFAULT 'macro',
    title_vi TEXT NOT NULL,
    title_en TEXT NOT NULL,
    summary_vi TEXT NOT NULL DEFAULT '',
    summary_en TEXT NOT NULL DEFAULT '',
    takeaways_vi_json TEXT NOT NULL DEFAULT '[]',
    takeaways_en_json TEXT NOT NULL DEFAULT '[]',
    evidence_level TEXT NOT NULL DEFAULT 'snippet',
    ai_assisted BOOLEAN NOT NULL DEFAULT FALSE,
    image_url TEXT NOT NULL DEFAULT '',
    report_url TEXT NOT NULL,
    pdf_url TEXT NOT NULL DEFAULT '',
    published_at TIMESTAMPTZ,
    review_status TEXT NOT NULL DEFAULT 'approved' CHECK (review_status IN ('approved', 'hidden')),
    is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_reports_status_pub ON reports(review_status, is_pinned, published_at);

CREATE TABLE IF NOT EXISTS politics_items (
    id TEXT PRIMARY KEY,
    canonical_url TEXT NOT NULL UNIQUE,
    source_id TEXT NOT NULL,
    source_name TEXT NOT NULL,
    region TEXT NOT NULL CHECK (region IN ('vn', 'global')),
    topic_tag TEXT NOT NULL DEFAULT 'policy',
    title_vi TEXT NOT NULL,
    title_en TEXT NOT NULL,
    summary_vi TEXT NOT NULL DEFAULT '',
    summary_en TEXT NOT NULL DEFAULT '',
    ai_assisted BOOLEAN NOT NULL DEFAULT FALSE,
    image_url TEXT NOT NULL DEFAULT '',
    article_url TEXT NOT NULL,
    published_at TIMESTAMPTZ,
    review_status TEXT NOT NULL DEFAULT 'approved' CHECK (review_status IN ('approved', 'hidden')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_politics_status_pub ON politics_items(review_status, region, published_at);
