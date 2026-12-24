from datetime import datetime, timedelta, timezone

import httpx

from src.fetch import fetch_all_sources, parse_feed_entries
from src.models import SourceConfig


def _sample_rss(items_xml: str) -> bytes:
    return (
        f'<?xml version="1.0" encoding="UTF-8"?>'
        f"<rss version=\"2.0\"><channel><title>Feed</title>{items_xml}</channel></rss>"
    ).encode("utf-8")


def _rfc2822(dt: datetime) -> str:
    return dt.strftime("%a, %d %b %Y %H:%M:%S +0000")


def _make_source(**overrides) -> SourceConfig:
    base = dict(
        id="cnbc",
        name="CNBC",
        region="global",
        tier=2,
        paywall=False,
        lang="en",
        url="https://example.com/primary.xml",
        fallback_url="https://news.google.com/rss/search?q=site:cnbc.com",
        via_google_news_rss=False,
    )
    base.update(overrides)
    return SourceConfig(**base)


def test_filters_entries_older_than_72h():
    now = datetime.now(timezone.utc)
    fresh = _rfc2822(now - timedelta(hours=12))
    stale = _rfc2822(now - timedelta(hours=120))
    xml = _sample_rss(
        f"<item><title>Fresh rate news</title><link>https://example.com/fresh</link>"
        f"<description>&lt;p&gt;Rate held steady&lt;/p&gt;</description><pubDate>{fresh}</pubDate></item>"
        f"<item><title>Old rate news</title><link>https://example.com/old</link>"
        f"<description>Old</description><pubDate>{stale}</pubDate></item>"
    )
    cutoff = now - timedelta(hours=72)
    articles = parse_feed_entries(xml, _make_source(), cutoff)

    assert len(articles) == 1
    assert articles[0].title == "Fresh rate news"
    assert articles[0].summary == "Rate held steady"
    assert articles[0].timestamp_missing is False
    assert articles[0].published_at is not None


def test_missing_timestamp_kept_with_flag():
    xml = _sample_rss(
        "<item><title>No date item</title><link>https://example.com/nodate</link>"
        "<description>Details</description></item>"
    )
    cutoff = datetime.now(timezone.utc) - timedelta(hours=72)
    articles = parse_feed_entries(xml, _make_source(), cutoff)

    assert len(articles) == 1
    assert articles[0].published_at is None
    assert articles[0].timestamp_missing is True


def test_fallback_to_google_news_rss_when_primary_fails():
    now = datetime.now(timezone.utc)
    fresh = _rfc2822(now - timedelta(hours=4))
    rss_xml = _sample_rss(
        f"<item><title>Fed holds rates - CNBC</title><link>https://news.google.com/rss/articles/1</link>"
        f"<description>Summary</description><pubDate>{fresh}</pubDate></item>"
    )

    def handler(request: httpx.Request) -> httpx.Response:
        if "example.com" in str(request.url):
            return httpx.Response(403, text="Forbidden")
        return httpx.Response(200, content=rss_xml, headers={"content-type": "application/rss+xml"})

    transport = httpx.MockTransport(handler)
    with httpx.Client(transport=transport) as client:
        articles, health = fetch_all_sources([_make_source()], hours=72, client=client)

    assert len(articles) == 1
    assert articles[0].via_google_news_rss is True
    assert len(health) == 1
    assert health[0].status == "ok_fallback"
    assert health[0].via_google_news_rss is True
    assert health[0].item_count_kept == 1


def test_blocked_source_records_health_without_raising():
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(403, text="Access Denied")

    transport = httpx.MockTransport(handler)
    with httpx.Client(transport=transport) as client:
        articles, health = fetch_all_sources([_make_source()], hours=72, client=client)

    assert articles == []
    assert len(health) == 1
    assert health[0].status == "blocked"
    assert health[0].http_status == 403


def test_gnews_delay_applied_between_consecutive_gnews_requests(monkeypatch):
    sleeps: list[float] = []
    monkeypatch.setattr("src.fetch.time.sleep", lambda s: sleeps.append(s))

    now = datetime.now(timezone.utc)
    fresh = _rfc2822(now - timedelta(hours=2))
    xml = _sample_rss(
        f"<item><title>Rate decision</title><link>https://news.google.com/rss/articles/x</link>"
        f"<pubDate>{fresh}</pubDate></item>"
    )
    s1 = _make_source(id="g1", via_google_news_rss=True, url="https://news.google.com/rss/search?q=a")
    s2 = _make_source(id="g2", via_google_news_rss=True, url="https://news.google.com/rss/search?q=b")

    transport = httpx.MockTransport(lambda req: httpx.Response(200, content=xml))
    with httpx.Client(transport=transport) as client:
        fetch_all_sources([s1, s2], hours=72, client=client, gnews_delay_sec=0.7)

    assert sleeps == [0.7]


def test_parse_feed_entries_extracts_thumbnail_from_description_img():
    now = datetime.now(timezone.utc)
    fresh = _rfc2822(now - timedelta(hours=2))
    xml = _sample_rss(
        f"<item><title>NHNN bơm ròng 24.400 tỷ</title><link>https://cafef.vn/nhnn.chn</link>"
        f'<description>&lt;a href="https://cafef.vn/nhnn.chn"&gt;&lt;img src="https://cafefcdn.com/thumb/nhnn.jpg" /&gt;&lt;/a&gt;Thanh khoản cuối năm</description>'
        f"<pubDate>{fresh}</pubDate></item>"
    )
    cutoff = now - timedelta(hours=72)
    articles = parse_feed_entries(xml, _make_source(id="cafef", name="CafeF", region="vn", lang="vi"), cutoff)
    assert len(articles) == 1
    assert articles[0].image_url == "https://cafefcdn.com/thumb/nhnn.jpg"
