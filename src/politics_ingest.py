from __future__ import annotations

import argparse
import hashlib
import json
import re
import time
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path
from typing import Any
from urllib.parse import urlparse, urlunparse

import feedparser
import httpx
import yaml
from bs4 import BeautifulSoup
from dotenv import load_dotenv

from src.db import NewsDB
from src.main import _init_gemini_client

ICT = timezone(timedelta(hours=7))

HTTP_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
    ),
    "Accept": "application/rss+xml,application/xml,text/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "vi-VN,vi;q=0.9,en-US;q=0.8,en;q=0.7",
}

_WS_RE = re.compile(r"\s+")
_WORD_RE = re.compile(r"[a-z0-9à-ỹđ]+", re.IGNORECASE)
_STOPWORDS = {
    "và", "của", "cho", "các", "với", "trong", "được", "theo", "tại", "đến",
    "trên", "một", "những", "về", "là", "có", "từ", "năm", "tháng", "ngày",
    "the", "and", "for", "with", "that", "from", "into", "over", "after", "says",
}

# Strict anti-tabloid / anti-accident / anti-crime / non-political noise filters
_EXCLUDE_PATTERNS = re.compile(
    r"(?:"
    r"\btai\s+nạn\b|\btử\s+vong\b|\bcháy\s+(?:lớn|nhà|chung\s+cư|rừng|xưởng)\b|\bngập\s+lụt\b|\bmưa\s+lớn\b|\bnắng\s+nóng\b"
    r"|\bbị\s+bắt\b|\bkhởi\s+tố\b|\bbắt\s+giữ\b|\bma\s+túy\b|\blừa\s+đảo\b|\bcướp\b|\bán\s+mạng\b|\bsát\s+hại\b"
    r"|\bva\s+chạm\b|\bkẹt\s+xe\b|\bsạt\s+lở\b|\bđuối\s+nước\b|\brơi\s+xuống\b|\bmất\s+tích\b|\bnhiễm\s+độc\b"
    r"|\bhoa\s+hậu\b|\bdiễn\s+viên\b|\bca\s+sĩ\b|\bbóng\s+đá\b|\bshowbiz\b|\bthể\s+thao\b|\bgiải\s+trí\b|\blịch\s+nghỉ\s+tết\b"
    r"|\bdự\s+báo\s+thời\s+tiết\b|\bxổ\s+số\b|\blễ\s+hội\b|\bdu\s+lịch\b|\bquỹ\s+hy\s+vọng\b|\btừ\s+thiện\b"
    r"|\bearthquake\b|\bwildfire\b|\bflood(?:ing)?\b|\bmurder\b|\bshooting\b|\bplane\s+crash\b|\btraffic\b"
    r"|\bcelebrity\b|\bfootball\b|\bsoccer\b|\bweather\b|\bsports?\b|\bbox\s+office\b"
    r"|\bstock\s+market\b|\bearnings\b|\bcrypto\b|\bbitcoin\b"
    r")",
    re.IGNORECASE,
)

_POLITICS_REQUIRED_KW = (
    # VN governance, legislation, leadership & diplomacy
    "quốc hội", "chính phủ", "thủ tướng", "phó thủ tướng", "chủ tịch nước", "tổng bí thư",
    "bộ chính trị", "ban bí thư", "trung ương", "ủy ban", "bộ trưởng", "nghị quyết",
    "nghị định", "dự thảo luật", "thông tư", "luật ", "sáp nhập", "tinh gọn", "nhân sự",
    "bổ nhiệm", "miễn nhiệm", "bầu cử", "đại hội", "ngoại giao", "hiệp định", "đối ngoại",
    "bộ ngoại giao", "quốc phòng", "an ninh", "cải cách", "pháp quyền", "chủ quyền",
    "biên giới", "đàm phán", "thượng đỉnh", "lệnh trừng phạt", "trừng phạt", "cắt quan hệ",
    "chính trị", "tổng thống", "nghị viện", "hạ viện", "thượng viện", "nato", "asean",
    "liên hợp quốc", "liên minh châu âu", "chiến tranh", "ngừng bắn", "quân sự", "hạt nhân",
    # EN global politics & geopolitics
    "election", "parliament", "senate", "congress", "president", "prime minister", "minister",
    "cabinet", "diplomacy", "diplomatic", "foreign policy", "treaty", "summit", "sanction",
    "ceasefire", "military", "defense", "defence", "nuclear", "nato", "asean", "un ",
    "united nations", "geopolitic", "sovereignty", "referendum", "coalition", "lawmaker",
    "legislation", "constitutional", "supreme court", "embassy", "bilateral", "multilateral",
    "coup", "opposition", "governing", "ruling party", "talks", "blockade", "taiwan", "ukraine",
    "iran", "israel", "gaza", "cuba", "russia", "china", "beijing", "washington", "kremlin",
)

_VALID_TOPICS = ("policy", "diplomacy", "geopolitics", "election")


def _clean(text: str) -> str:
    return _WS_RE.sub(" ", (text or "")).strip()


def _strip_query(url: str) -> str:
    p = urlparse((url or "").strip())
    return urlunparse((p.scheme or "https", p.netloc, p.path, "", "", ""))


def _ensure_https(url: str) -> str:
    u = (url or "").strip()
    if u.startswith("http://"):
        return "https://" + u[len("http://") :]
    return u


def _strip_source_suffix(title: str) -> str:
    return re.sub(
        r"\s*[-–—]\s*(?:Reuters|AP News|Associated Press|Nikkei Asia|BBC|CNBC|The Guardian|Bloomberg|FT|WSJ)\s*$",
        "",
        _clean(title),
        flags=re.IGNORECASE,
    ).strip()


def classify_politics_topic(title: str, summary: str = "") -> str:
    hay = f"{title} {summary}".lower()
    if any(k in hay for k in ("bầu cử", "election", "vote", "ballot", "trưng cầu", "referendum", "thắng cử", "candidate", "presidential race", "coalition")):
        return "election"
    if any(k in hay for k in ("quân sự", "tên lửa", "phong tỏa", "xung đột", "chiến tranh", "ngừng bắn", "hạt nhân", "nato", "blockade", "ceasefire", "military", "war", "nuclear", "missile", "sanction", "trừng phạt")):
        return "geopolitics"
    if any(k in hay for k in ("ngoại giao", "đối ngoại", "hiệp định", "thượng đỉnh", "cắt quan hệ", "đàm phán", "thăm chính thức", "embassy", "diplomacy", "diplomatic", "treaty", "summit", "bilateral", "asean", "un ", "united nations", "foreign minister", "talks")):
        return "diplomacy"
    return "policy"


def is_politics_item(title: str, summary: str = "", require_policy_kw: bool = True) -> bool:
    clean_title = _clean(title)
    if len(clean_title) < 16:
        return False
    hay = f"{clean_title} {summary[:400]}".lower()
    if _EXCLUDE_PATTERNS.search(hay):
        return False
    if require_policy_kw:
        return any(kw in hay for kw in _POLITICS_REQUIRED_KW)
    return True


def is_duplicate_politics_title(title: str, existing_titles: list[str]) -> bool:
    tokens = {w for w in _WORD_RE.findall(title.lower()) if len(w) >= 2 and w not in _STOPWORDS}
    if len(tokens) < 3:
        return False
    for ex in existing_titles:
        ex_tokens = {w for w in _WORD_RE.findall(ex.lower()) if len(w) >= 2 and w not in _STOPWORDS}
        if len(ex_tokens) < 3:
            continue
        overlap = len(tokens & ex_tokens) / max(1, min(len(tokens), len(ex_tokens)))
        if overlap >= 0.72:
            return True
    return False


def _extract_entry_image_and_snippet(entry: Any) -> tuple[str, str]:
    image_url = ""
    for media_list in (entry.get("media_content"), entry.get("media_thumbnail")):
        if isinstance(media_list, list):
            for m in media_list:
                u = str(m.get("url") or "").strip() if isinstance(m, dict) else ""
                if u and not any(s in u.lower() for s in ("logo", "avatar", "icon", "1x1")):
                    image_url = _ensure_https(u)
                    break
        if image_url:
            break

    raw_html = str(entry.get("summary") or entry.get("description") or "")
    snippet = ""
    if raw_html:
        soup = BeautifulSoup(raw_html, "html.parser")
        if not image_url:
            for img in soup.find_all("img"):
                src = (img.get("src") or "").strip()
                if src and not any(s in src.lower() for s in ("logo", "avatar", "icon", "1x1")):
                    image_url = _ensure_https(src)
                    break
        snippet = _clean(soup.get_text(" "))
        # Google News RSS descriptions repeat only the headline + outlet name.
        snippet = re.sub(r"\s+(?:Reuters|AP News|Nikkei Asia)\s*$", "", snippet).strip()
    return image_url, snippet[:450]


def parse_politics_feed_xml(
    xml_text: str,
    source_id: str,
    source_name: str,
    region: str,
    lang: str,
    require_policy_kw: bool = True,
    max_items: int = 6,
    max_age_hours: int = 96,
) -> list[dict[str, Any]]:
    if not xml_text:
        return []
    clean_xml = xml_text.lstrip("\ufeff \t\r\n")
    fp = feedparser.parse(clean_xml)
    cutoff = datetime.now(timezone.utc) - timedelta(hours=max_age_hours)
    out: list[dict[str, Any]] = []

    for entry in fp.entries or []:
        raw_title = str(entry.get("title") or "")
        title = _strip_source_suffix(raw_title) if lang == "en" else _clean(raw_title)
        link = str(entry.get("link") or "").strip()
        if not title or not link:
            continue

        image_url, snippet = _extract_entry_image_and_snippet(entry)
        # Avoid echoing duplicate title-only GNews snippets as summaries.
        if snippet and snippet.lower().startswith(title.lower()[:32]) and len(snippet) < len(title) + 25:
            snippet = ""

        if not is_politics_item(title, snippet, require_policy_kw=require_policy_kw):
            continue

        pub_iso: str | None = None
        pub_raw = str(entry.get("published") or entry.get("updated") or "")
        if pub_raw:
            try:
                pdt = parsedate_to_datetime(pub_raw).astimezone(timezone.utc)
                if max_age_hours > 0 and pdt < cutoff:
                    continue
                pub_iso = pdt.isoformat()
            except Exception:
                pub_iso = None

        # Keep clean query-stripped URL except GNews links where query isn't needed for /rss/articles/
        canon = _strip_query(link)
        short_hash = hashlib.sha1(canon.encode("utf-8")).hexdigest()[:14]
        out.append(
            {
                "id": f"pol-{short_hash}",
                "canonical_url": canon,
                "article_url": link,
                "source_id": source_id,
                "source_name": source_name,
                "region": region,
                "lang": lang,
                "topic_tag": classify_politics_topic(title, snippet),
                "title": title,
                "snippet": snippet,
                "image_url": image_url,
                "published_at": pub_iso,
            }
        )
        if len(out) >= max_items:
            break
    return out


def _strip_fences(raw: str) -> str:
    txt = (raw or "").strip()
    if txt.startswith("```"):
        txt = re.sub(r"^```(?:json)?\s*", "", txt, flags=re.IGNORECASE)
        txt = re.sub(r"\s*```$", "", txt)
    return txt.strip()


def translate_and_brief_politics_batch(
    items: list[dict[str, Any]],
    gemini_client: Any | None,
    chat_model: str,
) -> list[dict[str, Any]]:
    if not items:
        return []
    defaults = [
        {
            "title_vi": it["title"],
            "title_en": it["title"],
            "summary_vi": it["snippet"][:220] if it["lang"] == "vi" else "",
            "summary_en": it["snippet"][:220] if it["lang"] == "en" else "",
            "topic_tag": it["topic_tag"],
            "ai_assisted": False,
        }
        for it in items
    ]
    if gemini_client is None:
        return defaults

    today_ict = datetime.now(ICT).strftime("%Y-%m-%d")
    payload_rows = [
        {
            "idx": i,
            "source": it["source_name"],
            "lang": it["lang"],
            "title": it["title"],
            "snippet": it["snippet"][:300],
        }
        for i, it in enumerate(items)
    ]
    prompt = (
        f"CURRENT_DATE (Vietnam UTC+7): {today_ict}\n"
        "You are a neutral, factual news desk editor for FinBrief.\n"
        "Translate and concisely summarize these verified politics/diplomacy headlines into BOTH Vietnamese and English.\n"
        "Return a strict JSON array with one object per input item:\n"
        '[{"idx": 0, "title_vi": "...", "title_en": "...", "summary_vi": "1 neutral sentence grounded strictly in title/snippet (empty if title-only EN/VI lacks details)", "summary_en": "1 neutral sentence in English", "topic_tag": "policy|diplomacy|geopolitics|election"}]\n\n'
        "STRICT RULES:\n"
        "- Be strictly neutral and non-partisan.\n"
        "- Do NOT invent facts, quotes, dates, or numbers not present in title/snippet.\n"
        "- If snippet is empty, keep summary_vi/summary_en empty rather than guessing.\n\n"
        f"ITEMS:\n{json.dumps(payload_rows, ensure_ascii=False)}\n"
    )

    for attempt in range(3):
        try:
            resp = gemini_client.models.generate_content(
                model=chat_model,
                contents=prompt,
                config={"response_mime_type": "application/json"},
            )
            parsed = json.loads(_strip_fences(getattr(resp, "text", "") or ""))
            if not isinstance(parsed, list):
                break
            by_idx = {
                int(obj["idx"]): obj
                for obj in parsed
                if isinstance(obj, dict) and str(obj.get("idx", "")).isdigit()
            }
            for i, it in enumerate(items):
                obj = by_idx.get(i)
                if not obj:
                    continue
                tag = str(obj.get("topic_tag") or it["topic_tag"]).strip().lower()
                if tag not in _VALID_TOPICS:
                    tag = it["topic_tag"]
                defaults[i] = {
                    "title_vi": _clean(str(obj.get("title_vi") or it["title"])),
                    "title_en": _clean(str(obj.get("title_en") or it["title"])),
                    "summary_vi": _clean(str(obj.get("summary_vi") or "")) if it["snippet"] else "",
                    "summary_en": _clean(str(obj.get("summary_en") or "")) if it["snippet"] else "",
                    "topic_tag": tag,
                    "ai_assisted": True,
                }
            return defaults
        except Exception as exc:
            if attempt < 2 and any(t in str(exc) for t in ("503", "UNAVAILABLE", "429", "Expecting")):
                time.sleep(1.5 * (attempt + 1))
                continue
            break
    return defaults


def ingest_politics(
    db: NewsDB,
    config_path: Path = Path("config/politics_sources.yaml"),
    gemini_client: Any | None = None,
    chat_model: str = "gemini-2.5-flash",
    max_total_new: int = 24,
) -> dict[str, int]:
    if not config_path.exists():
        return {"fetched": 0, "inserted": 0, "ai_batches": 0}

    cfg = yaml.safe_load(config_path.read_text(encoding="utf-8")) or {}
    sources = list(cfg.get("sources") or [])
    seen_urls = db.get_seen_politics_urls()
    seen_titles = db.get_existing_politics_titles()

    candidates: list[dict[str, Any]] = []
    with httpx.Client(headers=HTTP_HEADERS, timeout=15.0, follow_redirects=True) as client:
        for src in sources:
            url = str(src.get("url") or "")
            try:
                resp = client.get(url)
                if resp.status_code != 200:
                    print(f"  [politics] Skip {src.get('id')} HTTP {resp.status_code}")
                    continue
                items = parse_politics_feed_xml(
                    resp.text,
                    source_id=str(src["id"]),
                    source_name=str(src["name"]),
                    region=str(src.get("region") or "global"),
                    lang=str(src.get("lang") or "en"),
                    require_policy_kw=bool(src.get("require_policy_kw", True)),
                    max_items=int(src.get("max_items", 5)),
                )
                for it in items:
                    if it["canonical_url"] in seen_urls:
                        continue
                    if is_duplicate_politics_title(it["title"], seen_titles):
                        continue
                    candidates.append(it)
                    seen_urls.add(it["canonical_url"])
                    seen_titles.append(it["title"])
                    if len(candidates) >= max_total_new:
                        break
            except Exception as exc:
                print(f"  [politics] Fetch error {src.get('id')}: {exc}")
            if len(candidates) >= max_total_new:
                break

    inserted = 0
    ai_batches = 0
    batch_size = 6
    for start in range(0, len(candidates), batch_size):
        chunk = candidates[start : start + batch_size]
        enriched = translate_and_brief_politics_batch(chunk, gemini_client, chat_model)
        if gemini_client is not None:
            ai_batches += 1
            time.sleep(0.4)
        for it, meta in zip(chunk, enriched):
            was_new = db.upsert_politics_item(
                {
                    "id": it["id"],
                    "canonical_url": it["canonical_url"],
                    "source_id": it["source_id"],
                    "source_name": it["source_name"],
                    "region": it["region"],
                    "topic_tag": meta["topic_tag"],
                    "title_vi": meta["title_vi"],
                    "title_en": meta["title_en"],
                    "summary_vi": meta["summary_vi"],
                    "summary_en": meta["summary_en"],
                    "ai_assisted": meta["ai_assisted"],
                    "image_url": it["image_url"],
                    "article_url": it["article_url"],
                    "published_at": it["published_at"],
                    "review_status": "approved",
                }
            )
            if was_new:
                inserted += 1

    return {"fetched": len(candidates), "inserted": inserted, "ai_batches": ai_batches}


def main(argv: list[str] | None = None) -> int:
    load_dotenv()
    parser = argparse.ArgumentParser(description="Ingest isolated politics & geopolitics RSS items (0đ)")
    parser.add_argument("--config", type=Path, default=Path("config/politics_sources.yaml"))
    parser.add_argument("--no-llm", action="store_true", help="Skip Gemini bilingual translation/briefing")
    parser.add_argument("--max-new", type=int, default=24, help="Max new politics items per run")
    parser.add_argument("--sqlite-only", action="store_true", help="Force local SQLite DB even if DATABASE_URL is set")
    args = parser.parse_args(argv)

    db = NewsDB(database_url="sqlite://local" if args.sqlite_only else None)
    try:
        db.init_schema()
        gemini_client, chat_model, _ = _init_gemini_client(args.no_llm)
        stats = ingest_politics(
            db,
            config_path=args.config,
            gemini_client=gemini_client,
            chat_model=chat_model,
            max_total_new=args.max_new,
        )
        print(
            f"[politics] Fetched {stats['fetched']} clean candidates -> inserted {stats['inserted']} "
            f"(AI batches: {stats['ai_batches']})."
        )
        return 0
    finally:
        db.close()


if __name__ == "__main__":
    raise SystemExit(main())
