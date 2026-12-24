from __future__ import annotations

import calendar
import html
import re
import time
from datetime import datetime, timedelta, timezone
from typing import Any

import feedparser
import httpx
from bs4 import BeautifulSoup

from src.models import Article, FeedHealth, SourceConfig

DEFAULT_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (compatible; FinNewsSpike/0.1; +https://github.com/local/fin-news-aggregator)"
    ),
    "Accept": "application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.8",
}

_WHITESPACE_RE = re.compile(r"\s+")


def _strip_html(raw: str) -> str:
    if not raw:
        return ""
    text = BeautifulSoup(raw, "html.parser").get_text(" ")
    text = html.unescape(text)
    return _WHITESPACE_RE.sub(" ", text).strip()


def _extract_entry_image(entry: Any, raw_summary: str) -> str:
    # 1. media:content / media:thumbnail
    for key in ("media_content", "media_thumbnail"):
        items = entry.get(key) if isinstance(entry, dict) else getattr(entry, key, None)
        if isinstance(items, list):
            for item in items:
                url = str(item.get("url", "")).strip() if isinstance(item, dict) else ""
                if url.startswith(("http://", "https://")):
                    return url
    # 2. RSS enclosure with image type
    enclosures = entry.get("enclosures") if isinstance(entry, dict) else getattr(entry, "enclosures", None)
    if isinstance(enclosures, list):
        for enc in enclosures:
            if not isinstance(enc, dict):
                continue
            href = str(enc.get("href") or enc.get("url") or "").strip()
            mime = str(enc.get("type", "")).lower()
            if href.startswith(("http://", "https://")) and (not mime or mime.startswith("image/")):
                return href
    # 3. <img src="..."> inside description/summary HTML
    if raw_summary and "<img" in raw_summary.lower():
        soup = BeautifulSoup(raw_summary, "html.parser")
        img = soup.find("img")
        if img and img.get("src"):
            src = str(img["src"]).strip()
            if src.startswith(("http://", "https://")) and not src.lower().endswith(".gif"):
                return src
    return ""


def _parse_entry_datetime(entry: Any) -> datetime | None:
    for key in ("published_parsed", "updated_parsed", "created_parsed"):
        parsed = entry.get(key) if isinstance(entry, dict) else getattr(entry, key, None)
        if parsed:
            try:
                ts = calendar.timegm(parsed)
                return datetime.fromtimestamp(ts, tz=timezone.utc)
            except (TypeError, ValueError, OverflowError):
                continue
    return None


def parse_feed_entries(
    xml_bytes: bytes,
    source: SourceConfig,
    cutoff_utc: datetime,
    via_google_news_rss: bool | None = None,
    max_items: int = 25,
) -> list[Article]:
    parsed = feedparser.parse(xml_bytes)
    is_gnews = source.via_google_news_rss if via_google_news_rss is None else via_google_news_rss
    articles: list[Article] = []

    for entry in parsed.entries:
        title = _strip_html(str(entry.get("title", "")))
        link = str(entry.get("link", "")).strip()
        if not title or not link:
            continue

        published_at = _parse_entry_datetime(entry)
        timestamp_missing = published_at is None
        if published_at is not None and published_at < cutoff_utc:
            continue

        raw_summary = str(entry.get("summary") or entry.get("description") or "")
        summary = _strip_html(raw_summary)
        image_url = "" if is_gnews else _extract_entry_image(entry, raw_summary)

        articles.append(
            Article(
                source_id=source.id,
                source_name=source.name,
                region=source.region,
                tier=source.tier,
                paywall=source.paywall,
                lang=source.lang,
                title=title,
                url=link,
                summary=summary[:1000],
                published_at=published_at,
                timestamp_missing=timestamp_missing,
                via_google_news_rss=is_gnews,
                image_url=image_url,
            )
        )
        if len(articles) >= max_items:
            break

    return articles


def _try_fetch_url(
    client: httpx.Client,
    url: str,
    source: SourceConfig,
    cutoff_utc: datetime,
    is_gnews: bool,
    max_items: int,
    max_429_retries: int = 2,
) -> tuple[list[Article], int | None, int, str]:
    resp: httpx.Response | None = None
    for attempt in range(max_429_retries + 1):
        try:
            resp = client.get(url, headers=DEFAULT_HEADERS, follow_redirects=True)
        except httpx.HTTPError as exc:
            return [], None, 0, str(exc)

        if resp.status_code == 429 and attempt < max_429_retries:
            retry_after = resp.headers.get("Retry-After", "")
            try:
                delay = min(10.0, max(2.0, float(retry_after)))
            except ValueError:
                delay = 2.5 * (attempt + 1)
            time.sleep(delay)
            continue
        break

    assert resp is not None
    status_code = resp.status_code
    if status_code >= 400:
        return [], status_code, 0, f"HTTP {status_code}"

    parsed = feedparser.parse(resp.content)
    raw_count = len(parsed.entries)
    if raw_count == 0 and getattr(parsed, "bozo", False):
        return [], status_code, 0, f"Invalid feed: {parsed.bozo_exception}"

    kept = parse_feed_entries(
        resp.content,
        source,
        cutoff_utc=cutoff_utc,
        via_google_news_rss=is_gnews,
        max_items=max_items,
    )
    return kept, status_code, raw_count, ""


def _classify_failure(http_status: int | None, error: str) -> str:
    if http_status in (401, 403, 429, 451):
        return "blocked"
    if http_status is None and ("403" in error or "429" in error):
        return "blocked"
    return "dead"


def fetch_all_sources(
    sources: list[SourceConfig],
    hours: int = 72,
    timeout_sec: float = 15.0,
    max_items_per_source: int = 25,
    client: httpx.Client | None = None,
    gnews_delay_sec: float = 1.2,
) -> tuple[list[Article], list[FeedHealth]]:
    cutoff_utc = datetime.now(timezone.utc) - timedelta(hours=hours)
    all_articles: list[Article] = []
    health_rows: list[FeedHealth] = []
    made_gnews_request = False

    owns_client = client is None
    http_client = client or httpx.Client(timeout=timeout_sec)
    try:
        for source in sources:
            if source.via_google_news_rss and made_gnews_request and gnews_delay_sec > 0:
                time.sleep(gnews_delay_sec)
            kept, status_code, raw_count, err = _try_fetch_url(
                http_client,
                source.url,
                source,
                cutoff_utc,
                is_gnews=source.via_google_news_rss,
                max_items=max_items_per_source,
            )
            if source.via_google_news_rss:
                made_gnews_request = True
            if not err and raw_count > 0:
                status = "ok" if kept else "empty"
                all_articles.extend(kept)
                health_rows.append(
                    FeedHealth(
                        source_id=source.id,
                        source_name=source.name,
                        region=source.region,
                        tier=source.tier,
                        paywall=source.paywall,
                        url_used=source.url,
                        via_google_news_rss=source.via_google_news_rss,
                        status=status,
                        http_status=status_code,
                        item_count_raw=raw_count,
                        item_count_kept=len(kept),
                        error="",
                    )
                )
                continue

            if source.fallback_url:
                if made_gnews_request and gnews_delay_sec > 0:
                    time.sleep(gnews_delay_sec)
                fb_kept, fb_status, fb_raw, fb_err = _try_fetch_url(
                    http_client,
                    source.fallback_url,
                    source,
                    cutoff_utc,
                    is_gnews=True,
                    max_items=max_items_per_source,
                )
                made_gnews_request = True
                if not fb_err and fb_raw > 0:
                    all_articles.extend(fb_kept)
                    health_rows.append(
                        FeedHealth(
                            source_id=source.id,
                            source_name=source.name,
                            region=source.region,
                            tier=source.tier,
                            paywall=source.paywall,
                            url_used=source.fallback_url,
                            via_google_news_rss=True,
                            status="ok_fallback" if fb_kept else "empty",
                            http_status=fb_status,
                            item_count_raw=fb_raw,
                            item_count_kept=len(fb_kept),
                            error=f"primary failed: {err or 'empty'}",
                        )
                    )
                    continue
                err = f"primary: {err or 'empty'} | fallback: {fb_err or 'empty'}"
                status_code = fb_status or status_code

            final_status = "empty" if (not err and raw_count == 0) else _classify_failure(status_code, err)
            health_rows.append(
                FeedHealth(
                    source_id=source.id,
                    source_name=source.name,
                    region=source.region,
                    tier=source.tier,
                    paywall=source.paywall,
                    url_used=source.url,
                    via_google_news_rss=source.via_google_news_rss,
                    status=final_status,
                    http_status=status_code,
                    item_count_raw=raw_count,
                    item_count_kept=0,
                    error=err,
                )
            )
    finally:
        if owns_client:
            http_client.close()

    return all_articles, health_rows
