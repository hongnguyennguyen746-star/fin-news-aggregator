from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path
from typing import Any

import yaml


@dataclass(slots=True)
class SourceConfig:
    id: str
    name: str
    region: str  # "global" | "vn"
    tier: int  # 0 (official), 1 (wire/flagship), 2-3 (general biz press)
    paywall: bool
    lang: str  # "en" | "vi"
    url: str
    via_google_news_rss: bool = False
    fallback_url: str | None = None


@dataclass(slots=True)
class StorylineConfig:
    slug: str
    title_vi: str
    title_en: str
    aliases: list[str] = field(default_factory=list)


@dataclass(slots=True)
class WeightsConfig:
    impact: int
    consensus: int
    vn_relevance: int
    novelty: int
    daily_threshold: int
    timeline_threshold: int
    watchlist_threshold: int
    soft_daily_cap: int
    default_lang: str
    rehash_similarity_threshold: float
    cluster_cosine_threshold_tfidf: float
    cluster_cosine_threshold_embed: float
    max_items_per_source: int
    scope_include_keywords: list[str] = field(default_factory=list)
    scope_exclude_keywords: list[str] = field(default_factory=list)
    vn_relevance_keywords: list[str] = field(default_factory=list)


@dataclass(slots=True)
class Article:
    source_id: str
    source_name: str
    region: str
    tier: int
    paywall: bool
    lang: str
    title: str
    url: str
    summary: str = ""
    published_at: datetime | None = None
    timestamp_missing: bool = False
    via_google_news_rss: bool = False
    canonical_url: str = ""
    cited_outlet: str | None = None
    scope_reason: str = ""
    numeric_token_count: int = 0
    image_url: str = ""


@dataclass(slots=True)
class FeedHealth:
    source_id: str
    source_name: str
    region: str
    tier: int
    paywall: bool
    url_used: str
    via_google_news_rss: bool
    status: str  # "ok" | "ok_fallback" | "blocked" | "dead" | "empty"
    http_status: int | None
    item_count_raw: int
    item_count_kept: int
    error: str = ""


@dataclass(slots=True)
class EventCluster:
    cluster_id: str
    articles: list[Article]
    primary_article: Article
    reference_sources: list[Article]
    best_tier: int
    independent_source_count: int
    independent_source_names: list[str]
    rehash_count: int
    clustering_mode: str = "tfidf"  # "gemini_embed" | "tfidf"


@dataclass(slots=True)
class ScoredCluster:
    cluster: EventCluster
    trust_passed: bool
    trust_reason: str
    event_type: str  # "hard_event" | "perspective" | "noise"
    storyline_key: str
    impact_norm: float  # 0..100
    consensus_norm: float  # 0..100
    vn_relevance_norm: float  # 0..100
    novelty_norm: float  # 0..100
    total_score: float  # weighted 0..100
    bucket: str  # "daily_feed" | "timeline_only" | "perspective" | "filtered_out"
    scoring_mode: str  # "gemini" | "heuristic"
    reason_en: str
    reason_vi: str
    title_en: str
    title_vi: str
    bullets_en: list[str] = field(default_factory=list)
    bullets_vi: list[str] = field(default_factory=list)
    vn_implication_en: str = ""
    vn_implication_vi: str = ""
    is_inflection_point: bool = True
    evidence_level: str = "snippet"  # "full_text" | "snippet" | "title_only"
    confidence: str = "low"  # "low" | "medium" | "high"
    facts_en: list[str] = field(default_factory=list)
    facts_vi: list[str] = field(default_factory=list)
    so_what_en: str = ""
    so_what_vi: str = ""
    transmission_en: list[str] = field(default_factory=list)
    transmission_vi: list[str] = field(default_factory=list)
    winners_en: list[str] = field(default_factory=list)
    winners_vi: list[str] = field(default_factory=list)
    losers_en: list[str] = field(default_factory=list)
    losers_vi: list[str] = field(default_factory=list)
    watch_next_en: list[str] = field(default_factory=list)
    watch_next_vi: list[str] = field(default_factory=list)


def _read_yaml(path: Path) -> dict[str, Any]:
    with path.open("r", encoding="utf-8") as fh:
        data = yaml.safe_load(fh)
    return data if isinstance(data, dict) else {}


def load_sources(path: Path) -> list[SourceConfig]:
    data = _read_yaml(path)
    raw_sources = data.get("sources", [])
    return [
        SourceConfig(
            id=str(item["id"]),
            name=str(item["name"]),
            region=str(item["region"]),
            tier=int(item["tier"]),
            paywall=bool(item.get("paywall", False)),
            lang=str(item.get("lang", "en")),
            url=str(item["url"]),
            via_google_news_rss=bool(item.get("via_google_news_rss", False)),
            fallback_url=str(item["fallback_url"]) if item.get("fallback_url") else None,
        )
        for item in raw_sources
    ]


def load_weights(path: Path) -> WeightsConfig:
    data = _read_yaml(path)
    w = data.get("weights", {})
    t = data.get("thresholds", {})
    d = data.get("defaults", {})
    return WeightsConfig(
        impact=int(w.get("impact", 35)),
        consensus=int(w.get("consensus", 20)),
        vn_relevance=int(w.get("vn_relevance", 25)),
        novelty=int(w.get("novelty", 20)),
        daily_threshold=int(t.get("daily", 70)),
        timeline_threshold=int(t.get("timeline", 45)),
        watchlist_threshold=int(t.get("watchlist", 65)),
        soft_daily_cap=int(t.get("soft_daily_cap", 25)),
        default_lang=str(d.get("default_lang", "en")),
        rehash_similarity_threshold=float(d.get("rehash_similarity_threshold", 0.85)),
        cluster_cosine_threshold_tfidf=float(d.get("cluster_cosine_threshold_tfidf", 0.32)),
        cluster_cosine_threshold_embed=float(d.get("cluster_cosine_threshold_embed", 0.82)),
        max_items_per_source=int(d.get("max_items_per_source", 25)),
        scope_include_keywords=[str(x).lower() for x in data.get("scope_include_keywords", [])],
        scope_exclude_keywords=[str(x).lower() for x in data.get("scope_exclude_keywords", [])],
        vn_relevance_keywords=[str(x).lower() for x in data.get("vn_relevance_keywords", [])],
    )


def load_storylines(path: Path) -> list[StorylineConfig]:
    data = _read_yaml(path)
    raw = data.get("storylines", [])
    return [
        StorylineConfig(
            slug=str(item["slug"]).strip().lower(),
            title_vi=str(item["title_vi"]).strip(),
            title_en=str(item["title_en"]).strip(),
            aliases=[str(a).strip().lower() for a in item.get("aliases", []) if str(a).strip()],
        )
        for item in raw
    ]
