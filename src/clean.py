from __future__ import annotations

import html
import re
from urllib.parse import parse_qsl, urlencode, urlparse, urlunparse

from src.models import Article, WeightsConfig

_TRACKING_PARAM_PREFIXES = ("utm_", "ga_", "mc_")
_TRACKING_PARAMS = {"fbclid", "gclid", "ref", "ocid", "guccounter", "guce_referrer", "guce_referrer_sig"}

_OUTLET_PATTERNS: list[tuple[str, str]] = [
    (r"bloomberg", "bloomberg"),
    (r"reuters", "reuters"),
    (r"financial times|\bft\b", "ft"),
    (r"wall street journal|\bwsj\b", "wsj"),
    (r"nikkei(?:\s+asia)?", "nikkei"),
    (r"associated press|\bap\b", "ap"),
    (r"cnbc", "cnbc"),
    (r"marketwatch", "marketwatch"),
    (r"yahoo finance", "yahoo finance"),
    (r"cafef", "cafef"),
    (r"vnexpress", "vnexpress"),
    (r"vneconomy", "vneconomy"),
    (r"vietstock", "vietstock"),
    (r"báo đầu tư|baodautu", "baodautu"),
    (r"saigon times|tbktsg|kinh tế sài gòn", "saigontimes"),
]

_OUTLET_UNION = "|".join(f"(?:{pat})" for pat, _ in _OUTLET_PATTERNS)
_CITE_REGEX = re.compile(
    rf"(?:\btheo\b|\bdẫn nguồn\b|\bnguồn\b|\bciting\b|\breports?\s+by\b|\bsources?\s*:\s*|\bvia\b)\s+({_OUTLET_UNION})",
    re.IGNORECASE,
)

_TOKEN_RE = re.compile(r"\w+", re.UNICODE)
_NUMERIC_TOKEN_RE = re.compile(
    r"\b\d+(?:[.,]\d+)?\s*(?:%|bps|bp|tỷ|nghìn tỷ|triệu|usd|vnd|đồng|billion|million|trillion|[bmk]\b)?",
    re.IGNORECASE,
)
_WHITESPACE_RE = re.compile(r"\s+")


def normalize_url(url: str) -> str:
    if not url:
        return ""
    parsed = urlparse(url.strip())
    scheme = parsed.scheme.lower() or "https"
    netloc = parsed.netloc.lower()
    if netloc.startswith("www."):
        netloc = netloc[4:]
    path = parsed.path.rstrip("/") or "/"
    filtered_qs = [
        (k, v)
        for k, v in parse_qsl(parsed.query, keep_blank_values=False)
        if k.lower() not in _TRACKING_PARAMS
        and not any(k.lower().startswith(p) for p in _TRACKING_PARAM_PREFIXES)
    ]
    query = urlencode(filtered_qs)
    return urlunparse((scheme, netloc, path, "", query, ""))


def clean_title(title: str, source_name: str = "") -> str:
    cleaned = html.unescape(title or "")
    cleaned = _WHITESPACE_RE.sub(" ", cleaned).strip()
    if " - " in cleaned:
        head, tail = cleaned.rsplit(" - ", 1)
        tail_norm = tail.strip().lower()
        src_norm = (source_name or "").strip().lower()
        if (
            head.strip()
            and (
                (src_norm and (tail_norm == src_norm or tail_norm in src_norm or src_norm in tail_norm))
                or any(re.search(pat, tail_norm, re.IGNORECASE) for pat, _ in _OUTLET_PATTERNS)
            )
        ):
            cleaned = head.strip()
    return cleaned


def extract_cited_outlet(text: str) -> str | None:
    if not text:
        return None
    match = _CITE_REGEX.search(text)
    if not match:
        return None
    captured = match.group(1).lower()
    for pat, canonical in _OUTLET_PATTERNS:
        if re.search(pat, captured, re.IGNORECASE):
            return canonical
    return captured.strip()


def _tokenize(text: str) -> list[str]:
    return [t.lower() for t in _TOKEN_RE.findall(text or "")]


def shingle_jaccard(text_a: str, text_b: str, k: int = 5) -> float:
    toks_a = _tokenize(text_a)
    toks_b = _tokenize(text_b)
    if not toks_a or not toks_b:
        return 0.0
    if len(toks_a) < k or len(toks_b) < k:
        set_a, set_b = set(toks_a), set(toks_b)
    else:
        set_a = {tuple(toks_a[i : i + k]) for i in range(len(toks_a) - k + 1)}
        set_b = {tuple(toks_b[i : i + k]) for i in range(len(toks_b) - k + 1)}
    union = set_a | set_b
    return len(set_a & set_b) / len(union) if union else 0.0


def count_numeric_tokens(text: str) -> int:
    return len(_NUMERIC_TOKEN_RE.findall(text or ""))


def is_in_scope(article: Article, weights: WeightsConfig) -> tuple[bool, str]:
    blob = f"{article.title} {article.summary}".lower()
    if len(_tokenize(article.title)) < 4:
        return False, "headline too short (likely navigation/index page)"
    for kw in weights.scope_exclude_keywords:
        if kw and kw in blob:
            return False, f"excluded keyword: {kw}"
    # Official Tier-0 announcements pass after exclude + min-length checks above.
    if article.tier == 0:
        return True, "tier 0 official source"
    for kw in weights.scope_include_keywords:
        if kw and kw in blob:
            return True, f"matched scope: {kw}"
    return False, "no macro/market/VN-corporate scope keyword matched"


def clean_and_dedupe_urls(
    articles: list[Article], weights: WeightsConfig
) -> tuple[list[Article], list[Article]]:
    by_url: dict[str, Article] = {}
    for raw in articles:
        title = clean_title(raw.title, raw.source_name)
        canonical = normalize_url(raw.url)
        if not canonical or not title:
            continue
        blob = f"{title} {raw.summary}"
        candidate = Article(
            source_id=raw.source_id,
            source_name=raw.source_name,
            region=raw.region,
            tier=raw.tier,
            paywall=raw.paywall,
            lang=raw.lang,
            title=title,
            url=raw.url,
            summary=raw.summary,
            published_at=raw.published_at,
            timestamp_missing=raw.timestamp_missing,
            via_google_news_rss=raw.via_google_news_rss,
            canonical_url=canonical,
            cited_outlet=extract_cited_outlet(blob),
            numeric_token_count=count_numeric_tokens(blob),
            image_url=raw.image_url,
        )
        existing = by_url.get(canonical)
        if existing is None:
            by_url[canonical] = candidate
        else:
            # Prefer direct RSS over Google News RSS, then lower tier, then richer summary.
            cand_rank = (candidate.via_google_news_rss, candidate.tier, -len(candidate.summary))
            prev_rank = (existing.via_google_news_rss, existing.tier, -len(existing.summary))
            if cand_rank < prev_rank:
                by_url[canonical] = candidate

    kept: list[Article] = []
    dropped: list[Article] = []
    for article in by_url.values():
        ok, reason = is_in_scope(article, weights)
        article.scope_reason = reason
        if ok:
            kept.append(article)
        else:
            dropped.append(article)
    return kept, dropped
