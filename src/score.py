from __future__ import annotations

import json
import re
import sys
import time
from datetime import datetime, timedelta, timezone
from typing import Any

from src.models import EventCluster, ScoredCluster, StorylineConfig, WeightsConfig

_POLICY_HIGH_KEYWORDS = (
    "interest rate",
    "rate cut",
    "rate hike",
    "holds rates",
    "keeps rates",
    "policy rate",
    "tariff",
    "sanction",
    "stimulus",
    "decree",
    "circular",
    "approves",
    "approved",
    "ban hành",
    "lãi suất",
    "thuế quan",
    "nghị định",
    "thông tư",
    "phê duyệt",
    "tín phiếu",
    "hút ròng",
    "bơm ròng",
    "nâng hạng",
)

_MACRO_DEAL_KEYWORDS = (
    "inflation",
    "cpi",
    "ppi",
    "gdp",
    "payrolls",
    "unemployment",
    "earnings",
    "revenue",
    "profit",
    "merger",
    "acquisition",
    "m&a",
    "ipo",
    "bond yield",
    "treasury",
    "bps",
    "lạm phát",
    "tỷ giá",
    "trái phiếu",
    "tăng vốn",
    "phát hành",
    "sáp nhập",
    "mua lại",
    "kết quả kinh doanh",
    "lợi nhuận",
    "cổ đông lớn",
    "đầu tư công",
    "ngân sách",
    "fdi",
)

_PERSPECTIVE_KEYWORDS = (
    "opinion:",
    "editorial:",
    "commentary",
    "outlook",
    "forecast",
    "why ",
    "what to expect",
    "analyst says",
    "strategist",
    "nhận định",
    "dự báo",
    "dự báo lãi suất",
    "góc nhìn",
    "bình luận",
    "triển vọng",
    "chuyên gia dự báo",
    "theo các chuyên gia",
    "vì sao ",
    "kịch bản",
)

_BREAKING_KEYWORDS = (
    "first",
    "unexpected",
    "surprise",
    "breaks",
    "launches",
    "cuts ",
    "hikes ",
    "raises ",
    "lowers ",
    "announces",
    "signs ",
    "bất ngờ",
    "lần đầu",
    "công bố",
    "chính thức",
    "hạ lãi suất",
    "tăng lãi suất",
    "giảm mạnh",
    "tăng mạnh",
    "đảo chiều",
)

_REPEAT_KEYWORDS = (
    "minutes",
    "recap",
    "reiterates",
    "unchanged again",
    "wrap-up",
    "roundup",
    "biên bản",
    "nhắc lại",
    "tổng hợp phiên",
    "diễn biến phiên",
)

_STORYLINE_RULES: list[tuple[str, tuple[str, ...]]] = [
    ("fed-rate-cycle", ("federal reserve", "fed ", "fomc", "powell", "fed fund")),
    ("ecb-rate-cycle", ("ecb", "european central bank", "lagarde")),
    ("us-tariffs-trade", ("tariff", "trade war", "thuế quan", "chiến tranh thương mại")),
    ("vn-monetary-policy", ("nhnn", "sbv", "state bank of vietnam", "tín phiếu", "lãi suất điều hành")),
    ("vn-market-upgrade", ("ftse", "msci", "nâng hạng", "upgrade")),
    ("vn-banking-capital", ("tăng vốn", "phát hành riêng lẻ", "nợ xấu", "tín dụng")),
    ("vn-real-estate-policy", ("bất động sản", "nhà ở xã hội", "đất đai", "dự án trọng điểm")),
    ("vn-macro-fiscal", ("gdp", "cpi", "đầu tư công", "ngân sách", "tổng cục thống kê", "bộ tài chính")),
    ("gold-fx", ("gold", "vàng", "dxy", "usd/vnd", "tỷ giá", "dollar")),
    ("energy-oil", ("oil", "brent", "opec", "crude", "giá dầu")),
    ("china-macro", ("china", "pboc", "yuan", "trung quốc")),
]


def passes_trust_gate(cluster: EventCluster) -> tuple[bool, str]:
    if cluster.best_tier == 0:
        return True, "Tier 0 official source"
    if cluster.best_tier == 1:
        return True, "Tier 1 flagship source"
    if cluster.independent_source_count >= 2:
        return True, f"{cluster.independent_source_count} independent sources"
    return (
        False,
        f"Tier {cluster.best_tier} with only {cluster.independent_source_count} independent source(s) (need >=2)",
    )


def compute_total_score(
    impact: float,
    consensus: float,
    vn_relevance: float,
    novelty: float,
    weights: WeightsConfig,
) -> float:
    weight_sum = weights.impact + weights.consensus + weights.vn_relevance + weights.novelty
    if weight_sum <= 0:
        return 0.0
    total = (
        impact * weights.impact
        + consensus * weights.consensus
        + vn_relevance * weights.vn_relevance
        + novelty * weights.novelty
    ) / weight_sum
    return round(max(0.0, min(100.0, total)), 1)


def classify_bucket(
    total_score: float,
    event_type: str,
    trust_passed: bool,
    has_storyline: bool,
    best_tier: int,
    weights: WeightsConfig,
) -> str:
    if event_type == "noise":
        return "filtered_out"
    if not trust_passed:
        if (
            event_type == "hard_event"
            and best_tier >= 2
            and total_score >= weights.watchlist_threshold
        ):
            return "watchlist"
        return "filtered_out"
    if event_type == "perspective":
        if best_tier <= 1 and total_score >= weights.timeline_threshold:
            return "perspective"
        return "filtered_out"
    if total_score >= weights.daily_threshold:
        return "daily_feed"
    if total_score >= weights.timeline_threshold and has_storyline:
        return "timeline_only"
    return "filtered_out"


def _detect_storyline(blob: str) -> str:
    for key, terms in _STORYLINE_RULES:
        if any(term in blob for term in terms):
            return key
    return ""


def _detect_event_type(blob: str, title_lower: str) -> str:
    if any(kw in title_lower for kw in _PERSPECTIVE_KEYWORDS):
        return "perspective"
    if "theo các chuyên gia" in blob or "chuyên gia dự báo" in blob:
        return "perspective"
    if sum(1 for kw in _PERSPECTIVE_KEYWORDS if kw in blob) >= 2:
        return "perspective"
    return "hard_event"


def _is_redundant_summary(title: str, summary: str) -> bool:
    s = (summary or "").strip().lower()
    t = (title or "").strip().lower()
    if not s:
        return True
    norm_s = re.sub(r"\W+", " ", s).strip()
    norm_t = re.sub(r"\W+", " ", t).strip()
    if not norm_s:
        return True
    if norm_s.startswith(norm_t) and len(norm_s) - len(norm_t) <= 30:
        return True
    return norm_s == norm_t


def _clamp(val: float) -> float:
    return round(max(0.0, min(100.0, val)), 1)


def detect_evidence_level(cluster: EventCluster) -> str:
    best_len = 0
    for art in cluster.articles:
        summary = (art.summary or "").strip()
        if not summary or _is_redundant_summary(art.title, summary):
            continue
        if art.via_google_news_rss and len(summary) < 120:
            # Google News RSS often appends just publisher name or tiny stub.
            continue
        if len(summary) > best_len:
            best_len = len(summary)
    if best_len >= 600:
        return "full_text"
    if best_len >= 60:
        return "snippet"
    return "title_only"


def match_storyline_slug(
    text: str,
    raw_slug: str,
    curated_storylines: list[StorylineConfig] | None,
) -> str:
    if not curated_storylines:
        return (raw_slug or "").strip().lower()
    norm_raw = (raw_slug or "").strip().lower()
    by_slug = {s.slug for s in curated_storylines}
    if norm_raw in by_slug:
        return norm_raw
    hay_slug = norm_raw.replace("-", " ")
    hay_text = (text or "").lower()
    for s in curated_storylines:
        if norm_raw and any(alias == norm_raw or alias in hay_slug or hay_slug in alias for alias in s.aliases):
            return s.slug
    for s in curated_storylines:
        if any(alias in hay_text for alias in s.aliases):
            return s.slug
    return ""


def _enforce_title_only(sc: ScoredCluster) -> ScoredCluster:
    sc.evidence_level = "title_only"
    sc.confidence = "low"
    sc.facts_en = []
    sc.facts_vi = []
    sc.so_what_en = "Insufficient evidence (headline only)."
    sc.so_what_vi = "Chưa đủ dữ kiện"
    sc.transmission_en = []
    sc.transmission_vi = []
    sc.winners_en = []
    sc.winners_vi = []
    sc.losers_en = []
    sc.losers_vi = []
    sc.watch_next_en = []
    sc.watch_next_vi = []
    sc.bullets_en = []
    sc.bullets_vi = []
    sc.vn_implication_en = ""
    sc.vn_implication_vi = ""
    return sc


def _heuristic_score(
    cluster: EventCluster,
    weights: WeightsConfig,
    curated_storylines: list[StorylineConfig] | None = None,
) -> ScoredCluster:
    primary = cluster.primary_article
    title_lower = primary.title.lower()
    blob = f"{primary.title} {primary.summary}".lower()
    trust_passed, trust_reason = passes_trust_gate(cluster)
    event_type = _detect_event_type(blob, title_lower)
    storyline_key = (
        match_storyline_slug(blob, "", curated_storylines)
        if curated_storylines
        else _detect_storyline(blob)
    )
    evidence_level = detect_evidence_level(cluster)

    # 1. Impact (0..100)
    impact = 32.0
    if any(kw in blob for kw in _POLICY_HIGH_KEYWORDS):
        impact += 36.0
    if any(kw in blob for kw in _MACRO_DEAL_KEYWORDS):
        impact += 18.0
    impact += min(16.0, primary.numeric_token_count * 4.0)
    if event_type == "perspective":
        impact -= 10.0
    impact_norm = _clamp(impact)

    # 2. Consensus (0..100)
    if cluster.best_tier == 0:
        consensus_norm = 100.0 if cluster.independent_source_count >= 2 else 92.0
    elif cluster.independent_source_count >= 3:
        consensus_norm = 95.0
    elif cluster.independent_source_count == 2:
        consensus_norm = 75.0
    elif cluster.best_tier == 1:
        consensus_norm = 65.0
    else:
        consensus_norm = 30.0

    # 3. VN relevance (0..100)
    vn_hits = sum(1 for kw in weights.vn_relevance_keywords if kw in blob)
    if primary.region == "vn" or "vietnam" in blob or "việt nam" in blob or "vn-index" in blob:
        vn_rel = 82.0 + min(18.0, vn_hits * 4.0)
    elif vn_hits >= 2:
        vn_rel = 64.0 + min(26.0, vn_hits * 6.0)
    elif vn_hits == 1:
        vn_rel = 52.0
    else:
        vn_rel = 30.0
    vn_relevance_norm = _clamp(vn_rel)

    # 4. Novelty / Delta (0..100)
    novelty = 55.0
    if primary.published_at is not None:
        age_hours = max(0.0, (datetime.now(timezone.utc) - primary.published_at).total_seconds() / 3600.0)
        if age_hours <= 12:
            novelty += 20.0
        elif age_hours <= 36:
            novelty += 10.0
        elif age_hours > 60:
            novelty -= 10.0
    if any(kw in blob for kw in _BREAKING_KEYWORDS):
        novelty += 18.0
    if any(kw in blob for kw in _REPEAT_KEYWORDS):
        novelty -= 28.0
    novelty_norm = _clamp(novelty)

    total = compute_total_score(impact_norm, consensus_norm, vn_relevance_norm, novelty_norm, weights)
    bucket = classify_bucket(total, event_type, trust_passed, bool(storyline_key), cluster.best_tier, weights)

    reason_parts_en = [trust_reason]
    reason_parts_vi = [trust_reason]
    if cluster.rehash_count:
        reason_parts_en.append(f"{cluster.rehash_count} rehash(es) collapsed")
        reason_parts_vi.append(f"đã gộp {cluster.rehash_count} bài xào lại")
    if storyline_key:
        reason_parts_en.append(f"storyline: {storyline_key}")
        reason_parts_vi.append(f"chuỗi: {storyline_key}")
    reason_en = " | ".join(reason_parts_en) + " [heuristic]"
    reason_vi = " | ".join(reason_parts_vi) + " [heuristic]"

    short_summary = primary.summary[:240].strip()
    if _is_redundant_summary(primary.title, short_summary):
        short_summary = ""
    bullets_en = [short_summary] if short_summary else []
    bullets_vi = [short_summary] if (short_summary and primary.lang == "vi") else []

    sc = ScoredCluster(
        cluster=cluster,
        trust_passed=trust_passed,
        trust_reason=trust_reason,
        event_type=event_type,
        storyline_key=storyline_key,
        impact_norm=impact_norm,
        consensus_norm=consensus_norm,
        vn_relevance_norm=vn_relevance_norm,
        novelty_norm=novelty_norm,
        total_score=total,
        bucket=bucket,
        scoring_mode="heuristic",
        reason_en=reason_en,
        reason_vi=reason_vi,
        title_en=primary.title,
        title_vi=primary.title,
        bullets_en=bullets_en,
        bullets_vi=bullets_vi,
        vn_implication_en="",
        vn_implication_vi="",
        evidence_level=evidence_level,
        confidence="low" if evidence_level == "title_only" else "medium",
        facts_en=bullets_en,
        facts_vi=bullets_vi,
    )
    if evidence_level == "title_only":
        return _enforce_title_only(sc)
    return sc


def _strip_json_fences(raw: str) -> str:
    text = (raw or "").strip()
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*", "", text, flags=re.IGNORECASE)
        text = re.sub(r"\s*```$", "", text)
    return text.strip()


def _as_str_list(val: Any, max_items: int = 4) -> list[str]:
    if not isinstance(val, list):
        return []
    return [str(x).strip() for x in val if str(x).strip()][:max_items]


def _build_scored_from_dict(
    cluster: EventCluster,
    data: dict[str, Any],
    weights: WeightsConfig,
    curated_storylines: list[StorylineConfig] | None = None,
) -> ScoredCluster:
    primary = cluster.primary_article
    trust_passed, trust_reason = passes_trust_gate(cluster)
    evidence_level = detect_evidence_level(cluster)

    event_type = str(data.get("event_type", "hard_event")).strip().lower()
    if event_type not in ("hard_event", "perspective", "noise"):
        event_type = "hard_event"
    raw_slug = str(data.get("storyline_key", "")).strip().lower()
    storyline_key = match_storyline_slug(
        f"{primary.title} {primary.summary}", raw_slug, curated_storylines
    )
    raw_inflection = data.get("is_inflection_point", True)
    is_inflection = bool(raw_inflection) if isinstance(raw_inflection, bool) else str(raw_inflection).lower() != "false"

    confidence = str(data.get("confidence", "medium")).strip().lower()
    if confidence not in ("low", "medium", "high"):
        confidence = "medium"

    impact_norm = _clamp(float(data["impact"]))
    consensus_norm = _clamp(float(data["consensus"]))
    vn_relevance_norm = _clamp(float(data["vn_relevance"]))
    novelty_norm = _clamp(float(data["novelty"]))

    total = compute_total_score(impact_norm, consensus_norm, vn_relevance_norm, novelty_norm, weights)
    bucket = classify_bucket(total, event_type, trust_passed, bool(storyline_key), cluster.best_tier, weights)
    if bucket == "daily_feed" and storyline_key and not is_inflection:
        bucket = "timeline_only"

    facts_en = _as_str_list(data.get("facts_en") or data.get("bullets_en"), max_items=4)
    facts_vi = _as_str_list(data.get("facts_vi") or data.get("bullets_vi"), max_items=4)
    so_what_en = str(data.get("so_what_en") or data.get("vn_implication_en") or "").strip()
    so_what_vi = str(data.get("so_what_vi") or data.get("vn_implication_vi") or "").strip()
    transmission_en = _as_str_list(data.get("transmission_en"), max_items=3)
    transmission_vi = _as_str_list(data.get("transmission_vi"), max_items=3)
    winners_en = _as_str_list(data.get("winners_en"), max_items=3)
    winners_vi = _as_str_list(data.get("winners_vi"), max_items=3)
    losers_en = _as_str_list(data.get("losers_en"), max_items=3)
    losers_vi = _as_str_list(data.get("losers_vi"), max_items=3)
    watch_next_en = _as_str_list(data.get("watch_next_en"), max_items=3)
    watch_next_vi = _as_str_list(data.get("watch_next_vi"), max_items=3)

    # Strict v2 Purpose rule: foreign news enters Daily Feed only with a direct VN channel.
    if (
        bucket == "daily_feed"
        and primary.region == "global"
        and evidence_level != "title_only"
        and not so_what_vi
        and vn_relevance_norm < 55
    ):
        bucket = "timeline_only" if storyline_key else "filtered_out"

    sc = ScoredCluster(
        cluster=cluster,
        trust_passed=trust_passed,
        trust_reason=trust_reason,
        event_type=event_type,
        storyline_key=storyline_key,
        impact_norm=impact_norm,
        consensus_norm=consensus_norm,
        vn_relevance_norm=vn_relevance_norm,
        novelty_norm=novelty_norm,
        total_score=total,
        bucket=bucket,
        scoring_mode="gemini",
        reason_en=str(data.get("reason_en", trust_reason)),
        reason_vi=str(data.get("reason_vi", trust_reason)),
        title_en=str(data.get("title_en") or primary.title),
        title_vi=str(data.get("title_vi") or primary.title),
        bullets_en=facts_en[:3],
        bullets_vi=facts_vi[:3],
        vn_implication_en=so_what_en,
        vn_implication_vi=so_what_vi,
        is_inflection_point=is_inflection,
        evidence_level=evidence_level,
        confidence=confidence,
        facts_en=facts_en,
        facts_vi=facts_vi,
        so_what_en=so_what_en,
        so_what_vi=so_what_vi,
        transmission_en=transmission_en,
        transmission_vi=transmission_vi,
        winners_en=winners_en,
        winners_vi=winners_vi,
        losers_en=losers_en,
        losers_vi=losers_vi,
        watch_next_en=watch_next_en,
        watch_next_vi=watch_next_vi,
    )
    if evidence_level == "title_only":
        return _enforce_title_only(sc)
    return sc


def _score_batch_with_gemini(
    batch: list[EventCluster],
    weights: WeightsConfig,
    gemini_client: object,
    chat_model: str,
    active_storylines: list[dict[str, Any]] | None = None,
    curated_storylines: list[StorylineConfig] | None = None,
) -> dict[str, ScoredCluster]:
    items_text: list[str] = []
    for cluster in batch:
        primary = cluster.primary_article
        evidence_level = detect_evidence_level(cluster)
        # Prefer the richest non-redundant summary in the cluster.
        best_summary = ""
        for a in cluster.articles:
            s = (a.summary or "").strip()
            if s and not _is_redundant_summary(a.title, s) and len(s) > len(best_summary):
                best_summary = s
        sources_brief = ", ".join(
            f"{a.source_name} (T{a.tier}{', paywall' if a.paywall else ''})"
            for a in cluster.articles[:6]
        )
        items_text.append(
            f"---\n"
            f"cluster_id: {cluster.cluster_id}\n"
            f"evidence_level: {evidence_level}\n"
            f"region: {primary.region}\n"
            f"best_tier: T{cluster.best_tier}\n"
            f"independent_sources ({cluster.independent_source_count}): {', '.join(cluster.independent_source_names)}\n"
            f"all_sources: {sources_brief}\n"
            f"headline ({primary.lang}): {primary.title}\n"
            f"evidence_text: {best_summary[:700] if evidence_level != 'title_only' else '(NONE - headline only)'}\n"
        )

    storyline_block = ""
    if curated_storylines:
        lines = [f"- {s.slug}: {s.title_vi} / {s.title_en}" for s in curated_storylines]
        storyline_block = (
            "Choose storyline_key ONLY from this fixed list (or empty string if none fit):\n"
            + "\n".join(lines)
            + "\n\n"
        )
    elif active_storylines:
        lines = [f"- {s['slug']}: {s.get('title_en', s['slug'])}" for s in active_storylines[:20]]
        storyline_block = (
            "Active storylines already tracked in DB (REUSE an existing slug if this cluster belongs to it, "
            "and set is_inflection_point=false if it is only a routine follow-up):\n"
            + "\n".join(lines)
            + "\n\n"
        )

    current_date_vn = (datetime.now(timezone.utc) + timedelta(hours=7)).strftime("%Y-%m-%d")

    prompt = (
        f"CURRENT_DATE (Vietnam UTC+7): {current_date_vn}\n"
        "You are a senior Vietnamese macroeconomic analyst writing FinBrief.\n"
        "Purpose: Help readers understand WHAT Vietnam macro news MEANS — not merely what happened.\n"
        "Filter question: Does this change the view on Vietnam's GDP growth, inflation, interest rates, FX, or major capital flows? "
        "If NO (single-company news, bank account/operational rules, daily gold/deposit rates, unscheduled 2030/2045 targets, shareholder trades), mark event_type='noise'.\n"
        "Foreign news: only score high vn_relevance if there is a direct transmission channel to Vietnam.\n\n"
        + storyline_block
        + "For EACH cluster below, return ONE object in a JSON array with these exact keys:\n"
        '{"cluster_id": "...", "event_type": "hard_event|perspective|noise", '
        '"storyline_key": "slug-from-list-or-empty", "is_inflection_point": true, '
        '"impact": 0-100, "consensus": 0-100, "vn_relevance": 0-100, "novelty": 0-100, '
        '"confidence": "low|medium|high", '
        '"title_en": "...", "title_vi": "...", '
        '"facts_en": ["..."], "facts_vi": ["..."], '
        '"so_what_en": "1 crisp sentence on why it matters for VN macro", '
        '"so_what_vi": "1 câu gọn giải thích vì sao quan trọng với vĩ mô VN", '
        '"transmission_en": ["Cause -> Channel -> VN Effect"], '
        '"transmission_vi": ["Nguyên nhân -> Kênh truyền dẫn -> Tác động VN"], '
        '"winners_en": ["..."], "winners_vi": ["..."], '
        '"losers_en": ["..."], "losers_vi": ["..."], '
        '"watch_next_en": ["..."], "watch_next_vi": ["..."], '
        '"reason_en": "...", "reason_vi": "..."}\n'
        "STRICT TRUTH RULES:\n"
        "- NEVER invent numbers, dates, or opinions absent from evidence_text.\n"
        "- All future watch_next timeframes MUST be strictly after CURRENT_DATE (never write past years or quarters).\n"
        "- NEVER drop estimate qualifiers ('ước', 'dự kiến', 'estimated', 'projected') from full-year or forecast figures.\n"
        "- If evidence_level is 'title_only', leave facts/so_what/transmission/winners/losers/watch_next EMPTY and set confidence='low'.\n"
        "- If there is no clear impact on Vietnam, leave so_what/transmission empty.\n"
        "- Preserve exact numbers and financial terms (bps, CPI, GDP, PMI, USD/VND, Fed).\n\n"
        + "\n".join(items_text)
    )
    models_api = getattr(gemini_client, "models")
    resp = models_api.generate_content(
        model=chat_model,
        contents=prompt,
        config={"response_mime_type": "application/json"},
    )
    raw_text = _strip_json_fences(getattr(resp, "text", "") or "")
    parsed = json.loads(raw_text)
    if isinstance(parsed, dict):
        parsed = [parsed]
    if not isinstance(parsed, list):
        raise ValueError("Gemini batch JSON payload is not a list")

    by_cluster = {c.cluster_id: c for c in batch}
    scored_map: dict[str, ScoredCluster] = {}
    for entry in parsed:
        if not isinstance(entry, dict):
            continue
        cid = str(entry.get("cluster_id", "")).strip()
        if cid in by_cluster:
            scored_map[cid] = _build_scored_from_dict(
                by_cluster[cid], entry, weights, curated_storylines=curated_storylines
            )
    return scored_map


def score_clusters(
    clusters: list[EventCluster],
    weights: WeightsConfig,
    gemini_client: object | None = None,
    chat_model: str = "gemini-3.5-flash-lite",
    sleep_sec: float = 4.5,
    batch_size: int = 5,
    max_gemini_clusters: int = 60,
    active_storylines: list[dict[str, Any]] | None = None,
    curated_storylines: list[StorylineConfig] | None = None,
    force_all: bool = False,
) -> list[ScoredCluster]:
    # Compute heuristic baselines keyed by position so duplicate IDs can never drop clusters.
    heuristics = [_heuristic_score(c, weights, curated_storylines=curated_storylines) for c in clusters]
    results_list: list[ScoredCluster] = list(heuristics)

    if gemini_client is not None:
        eligible_indices = (
            list(range(len(clusters)))
            if force_all
            else [
                idx
                for idx, sc in enumerate(heuristics)
                if sc.trust_passed or sc.bucket == "watchlist"
            ]
        )
        eligible_indices.sort(key=lambda idx: heuristics[idx].total_score, reverse=True)
        selected_indices = (
            eligible_indices[:max_gemini_clusters] if max_gemini_clusters > 0 else eligible_indices
        )

        eff_batch = max(1, batch_size)
        for i in range(0, len(selected_indices), eff_batch):
            idx_chunk = selected_indices[i : i + eff_batch]
            batch = [clusters[idx] for idx in idx_chunk]
            batch_scores: dict[str, ScoredCluster] | None = None
            last_exc: Exception | None = None
            for attempt in range(3):
                try:
                    batch_scores = _score_batch_with_gemini(
                        batch,
                        weights,
                        gemini_client,
                        chat_model,
                        active_storylines=active_storylines,
                        curated_storylines=curated_storylines,
                    )
                    break
                except Exception as exc:
                    last_exc = exc
                    is_transient = isinstance(exc, json.JSONDecodeError) or any(
                        tok in str(exc) for tok in ("503", "UNAVAILABLE", "Expecting")
                    )
                    if attempt < 2 and is_transient:
                        time.sleep(3.0 * (attempt + 1))
                        continue
                    break

            if batch_scores is not None:
                for idx in idx_chunk:
                    cid = clusters[idx].cluster_id
                    if cid in batch_scores:
                        results_list[idx] = batch_scores[cid]
            elif last_exc is not None:
                print(
                    f"[warn] Gemini batch scoring failed ({len(batch)} clusters, {last_exc}); keeping heuristic.",
                    file=sys.stderr,
                )
            if sleep_sec > 0 and (i + eff_batch) < len(selected_indices):
                time.sleep(sleep_sec)

    results_list.sort(key=lambda sc: sc.total_score, reverse=True)
    return results_list
