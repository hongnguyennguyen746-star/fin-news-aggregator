from __future__ import annotations

import argparse
import hashlib
import json
import re
import time
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path
from typing import Any
from urllib.parse import urljoin, urlparse, urlunparse

import httpx
import yaml
from bs4 import BeautifulSoup
from dotenv import load_dotenv

from src.db import NewsDB
from src.main import _init_gemini_client

ICT = timezone(timedelta(hours=7))

REPORT_HTTP_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
    ),
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "vi-VN,vi;q=0.9,en-US;q=0.8,en;q=0.7",
}

_WS_RE = re.compile(r"\s+")
_VIETSTOCK_LINK_RE = re.compile(r"/bao-cao-phan-tich/(\d+)/([^/?#]+\.htm)", re.IGNORECASE)
_CAFEF_LINK_RE = re.compile(r"/du-lieu/report/([^/?#]+-([a-f0-9]{16,32})\.chn)", re.IGNORECASE)
_DATE_DMY_RE = re.compile(r"\b(\d{1,2})/(\d{1,2})/(\d{4})\b")
_SINGLE_STOCK_RE = re.compile(
    r"(?:\bkhuyến\s+nghị\s+(?:mua|bán|nắm\s+giữ|khả\s+quan|trung\s+lập|outperform|buy|hold|sell)\b"
    r"|\bgiá\s+mục\s+tiêu\b"
    r"|^[A-Z0-9]{3}\s*[:\-–]\s*(?:khuyến\s+nghị|cập\s+nhật|mua|bán|báo\s+cáo\s+cập\s+nhật))",
    re.IGNORECASE,
)

_FIRM_ALIASES: tuple[tuple[str, str], ...] = (
    ("sài gòn - ssi", "SSI"),
    ("chứng khoán ssi", "SSI"),
    ("chứng khoán mb", "MBS"),
    (" - mbs", "MBS"),
    ("bản việt", "Vietcap"),
    ("vietcap", "Vietcap"),
    ("vcsc", "Vietcap"),
    ("vndirect", "VNDirect"),
    ("đầu tư và phát triển việt nam", "BSC"),
    (" - bsc", "BSC"),
    ("kỹ thương", "TCBS"),
    ("techcom", "TCBS"),
    ("tcbs", "TCBS"),
    ("ngoại thương", "VCBS"),
    (" - vcbs", "VCBS"),
    ("rồng việt", "VDSC"),
    ("vdsc", "VDSC"),
    ("kb việt nam", "KBSV"),
    ("kbsv", "KBSV"),
    ("mirae asset", "MAS"),
    ("kis việt nam", "KIS"),
    (" - kis", "KIS"),
    ("fpts", "FPTS"),
    ("chứng khoán fpt", "FPTS"),
    ("acbs", "ACBS"),
    ("yuanta", "Yuanta"),
    ("maybank", "MSVN"),
    ("shinhan", "SSV"),
    (" - ssv", "SSV"),
    ("kafi", "KAFI"),
    ("vikkibanks", "VikkiBankS"),
    ("agribank", "Agriseco"),
    ("bảo việt", "BVSC"),
    ("bvsc", "BVSC"),
    ("hsc", "HSC"),
    ("tp.hcm - hsc", "HSC"),
    ("thành phố hồ chí minh", "HSC"),
    ("tiên phong", "TPS"),
    ("ors", "TPS"),
    ("vpbank", "VPBankS"),
    ("vpbanks", "VPBankS"),
    ("vietstock", "Vietstock"),
)

_MACRO_SUBSTACK_KEYWORDS = (
    "rate", "yield", "inflation", "cpi", "pce", "gdp", "fed", "ecb", "boj",
    "tariff", "trade", "treasury", "liquidity", "fiscal", "debt", "deficit",
    "dollar", "fx", "currency", "oil", "brent", "energy", "credit", "bond",
    "bank", "macro", "econom", "china", "asia", "vietnam", "asean", "export",
    "import", "supply chain", "central bank", "monetary", "recession",
    "growth", "labor", "employment", "wage", "tax", "capital", "equity",
)
_OFFTOPIC_SUBSTACK_RE = re.compile(
    r"(?:\bhappy\s+xmas\b|\bmerry\s+christmas\b|\bgreeting\s+card\b|\bmusic\s+playlist\b"
    r"|\bcarbon\s+for\s+christmas\b|\bmy\s+latest\s+book\b|^top\s+links\s+\d+\b)",
    re.IGNORECASE,
)

_NUM_EXTRACT_RE = re.compile(r"\d+(?:[.,]\d+)?")
_WORD_NORM_RE = re.compile(r"[a-z0-9à-ỹđ]+", re.IGNORECASE)
_TITLE_STOPWORDS = {
    "báo", "cáo", "phân", "tích", "vĩ", "mô", "chiến", "lược", "đầu", "tư",
    "thị", "trường", "tháng", "năm", "tuần", "quý", "triển", "vọng", "cập", "nhật",
    "report", "macro", "strategy", "vietnam", "việt", "nam",
}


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


def _dmy_to_iso(dmy: str) -> str | None:
    m = _DATE_DMY_RE.search(dmy or "")
    if not m:
        return None
    day, month, year = int(m.group(1)), int(m.group(2)), int(m.group(3))
    try:
        return datetime(year, month, day, 9, 0, tzinfo=ICT).isoformat()
    except ValueError:
        return None


def normalize_firm_name(raw: str) -> str:
    clean = _clean(raw)
    clean = re.sub(r"^nguồn(?:\s+báo\s+cáo)?\s*[:\-]?\s*", "", clean, flags=re.IGNORECASE).strip()
    if not clean:
        return "CTCK"
    low = clean.lower()
    for needle, code in _FIRM_ALIASES:
        if needle in low:
            return code
    m = re.search(r"[-–]\s*([A-Z0-9]{2,10})$", clean)
    if m:
        return m.group(1)
    if len(clean) <= 14:
        return clean
    clean = re.sub(r"^công\s+ty\s+(?:cổ\s+phần\s+|tnhh\s+)?chứng\s+khoán\s+", "", clean, flags=re.IGNORECASE).strip()
    return clean[:24].strip() or "CTCK"


def classify_report_topic(title: str, body: str = "", default_region: str = "vn") -> str:
    hay = f"{title} {body[:800]}".lower()
    if any(k in hay for k in ("lãi suất", "tỷ giá", "tín dụng", "ngân hàng", "omo", "sbv", "nhnn", "trái phiếu", "thanh khoản", "interest rate", "yield", "liquidity", "treasury", "central bank", "fed ")):
        return "banking"
    if any(k in hay for k in ("xuất khẩu", "nhập khẩu", "thương mại", "xuất siêu", "nhập siêu", "fdi", "thuế quan", "tariff", "trade", "export", "decoupling", "supply chain")):
        return "trade"
    if any(k in hay for k in ("thuế", "ngân sách", "đầu tư công", "tài khóa", "vat", "fiscal", "deficit", "public debt")):
        return "fiscal"
    if any(k in hay for k in ("vn-index", "hose", "hnx", "cổ phiếu", "chiến lược", "chứng khoán", "định giá", "etf", "equity", "stock")):
        return "markets"
    if default_region == "global" and not any(k in hay for k in ("việt nam", "vietnam", "vnd")):
        return "global"
    return "macro"


def is_duplicate_report(firm: str, title: str, existing: list[tuple[str, str]]) -> bool:
    norm_firm = normalize_firm_name(firm).lower()
    tokens = {
        w for w in _WORD_NORM_RE.findall(title.lower())
        if len(w) >= 2 and w not in _TITLE_STOPWORDS
    }
    if not tokens:
        return False

    for ex_firm, ex_title in existing:
        ex_norm_firm = normalize_firm_name(ex_firm).lower()
        ex_tokens = {
            w for w in _WORD_NORM_RE.findall(ex_title.lower())
            if len(w) >= 2 and w not in _TITLE_STOPWORDS
        }
        if not ex_tokens:
            continue
        overlap = len(tokens & ex_tokens) / max(1, min(len(tokens), len(ex_tokens)))
        if norm_firm == ex_norm_firm and overlap >= 0.72:
            return True
        if overlap >= 0.9:
            return True
    return False


def parse_vietstock_listing_html(
    html_text: str,
    base_url: str = "https://finance.vietstock.vn",
    max_items: int = 8,
) -> list[dict[str, Any]]:
    if not html_text:
        return []
    soup = BeautifulSoup(html_text, "html.parser")
    grouped: dict[str, dict[str, Any]] = {}
    order: list[str] = []

    for a in soup.select('a[href*="/bao-cao-phan-tich/"]'):
        href = (a.get("href") or "").strip()
        m = _VIETSTOCK_LINK_RE.search(href)
        if not m:
            continue
        rep_id = m.group(1)
        full_url = _strip_query(urljoin(base_url, href))
        if rep_id not in grouped:
            grouped[rep_id] = {
                "id": f"vs-{rep_id}",
                "report_num": rep_id,
                "canonical_url": full_url,
                "report_url": full_url,
                "title": "",
                "image_url": "",
                "author_or_firm": "Vietstock",
                "published_at": None,
                "inline_summary": "",
            }
            order.append(rep_id)

        entry = grouped[rep_id]
        txt = _clean(a.get_text(" "))
        if len(txt) > len(entry["title"]) and txt.lower() not in ("tải về", "xem chi tiết"):
            entry["title"] = txt

        img = a.find("img")
        if img and img.get("src") and not entry["image_url"]:
            entry["image_url"] = _ensure_https(urljoin(base_url, img.get("src")))

        box = a.find_parent(class_=re.compile(r"edoc-(?:child|first|item|row)")) or a.find_parent(["tr", "li", "article"])
        if box is None:
            cur = a.parent
            for _ in range(4):
                if cur is None:
                    break
                cur_txt = _clean(cur.get_text(" "))
                if "nguồn" in cur_txt.lower() or len(cur_txt) > 700:
                    break
                cur = cur.parent
            box = cur

        if box is not None:
            if not entry["image_url"]:
                b_img = box.find("img")
                if b_img and b_img.get("src"):
                    entry["image_url"] = _ensure_https(urljoin(base_url, b_img.get("src")))
            ctx = _clean(box.get_text(" | "))
            fm = re.search(
                r"Nguồn(?:\s|\|)*:(?:\s|\|)*([A-Za-z0-9À-ỹĐđ\s\-&.]{2,40}?)(?:\s*\||\s*Tải về|\s*Loại báo cáo|\s*Ngày phát hành|\s*\d{1,2}/\d{1,2}/\d{4}|$)",
                ctx,
                flags=re.IGNORECASE,
            )
            if fm:
                cand_firm = normalize_firm_name(fm.group(1))
                if cand_firm not in ("CTCK", "Vietstock") or entry["author_or_firm"] in ("CTCK", "Vietstock"):
                    entry["author_or_firm"] = cand_firm
            header_ctx = ctx.split("Nội dung tóm tắt")[0]
            iso_dt = _dmy_to_iso(header_ctx)
            if iso_dt and not entry["published_at"]:
                entry["published_at"] = iso_dt
            sm = re.search(r"Nội dung tóm tắt\s*:\s*(?:\|\s*)?(.+)$", ctx, flags=re.IGNORECASE)
            if sm and not entry["inline_summary"]:
                entry["inline_summary"] = _clean(sm.group(1).replace("|", " "))[:600]

    results: list[dict[str, Any]] = []
    for rep_id in order:
        it = grouped[rep_id]
        title = it["title"]
        if len(title) < 12 or _SINGLE_STOCK_RE.search(title):
            continue
        if not it["image_url"]:
            it["image_url"] = f"https://static1.vietstock.vn/edocs/{rep_id}/{rep_id}.jpg"
        results.append(it)
        if len(results) >= max_items:
            break
    return results


def parse_vietstock_detail_html(
    html_text: str,
    base_url: str = "https://finance.vietstock.vn",
) -> dict[str, str]:
    if not html_text:
        return {"abstract": "", "pdf_url": "", "author_or_firm": "", "published_at": ""}
    soup = BeautifulSoup(html_text, "html.parser")
    for sel in (".modal", "script", "style", "noscript", "nav", "header", "footer"):
        for node in soup.select(sel):
            node.decompose()

    abstract = ""
    firm = ""
    pub_iso = ""
    edoc = soup.select_one("div.edoc-content")
    if edoc:
        abstract = _clean(edoc.get_text(" "))
        meta_parent = edoc.parent if edoc.parent else edoc
        p_ctx = _clean(meta_parent.get_text(" | "))
        fm = re.search(
            r"Nguồn(?:\s|\|)*:(?:\s|\|)*([A-Za-z0-9À-ỹĐđ\s\-&.]{2,40}?)(?:\s*\||\s*Loại báo cáo|\s*Ngày phát hành|\s*Tải về|$)",
            p_ctx,
            flags=re.IGNORECASE,
        )
        if fm:
            firm = normalize_firm_name(fm.group(1))
        dm = re.search(r"Ngày phát hành(?:\s|\|)*:(?:\s|\|)*(\d{1,2}/\d{1,2}/\d{4})", p_ctx, flags=re.IGNORECASE)
        if dm:
            pub_iso = _dmy_to_iso(dm.group(1)) or ""

    if len(abstract) < 40:
        meta = soup.find("meta", attrs={"name": "description"}) or soup.find("meta", property="og:description")
        if meta and meta.get("content"):
            cand = _clean(meta.get("content"))
            if "vietstock" not in cand.lower()[:30]:
                abstract = cand

    pdf_url = ""
    fallback_dl = ""
    for a in soup.select("a[href]"):
        href = (a.get("href") or "").strip()
        low = href.lower()
        if ".pdf" in low and "/edocs/" in low:
            pdf_url = _ensure_https(urljoin(base_url, href))
            break
        if "/downloadedoc/" in low and not fallback_dl:
            fallback_dl = _ensure_https(urljoin(base_url, href))

    return {
        "abstract": abstract[:3000],
        "pdf_url": pdf_url or fallback_dl,
        "author_or_firm": firm,
        "published_at": pub_iso,
    }


def parse_cafef_listing_html(
    html_text: str,
    base_url: str = "https://cafef.vn",
    max_items: int = 6,
) -> list[dict[str, Any]]:
    if not html_text:
        return []
    soup = BeautifulSoup(html_text, "html.parser")
    grouped: dict[str, dict[str, Any]] = {}
    order: list[str] = []

    for a in soup.select('a[href*="/du-lieu/report/"]'):
        href = (a.get("href") or "").strip()
        m = _CAFEF_LINK_RE.search(href)
        if not m:
            continue
        rep_hash = m.group(2)
        full_url = _strip_query(urljoin(base_url, href))
        if rep_hash not in grouped:
            grouped[rep_hash] = {
                "id": f"cf-{rep_hash[:16]}",
                "canonical_url": full_url,
                "report_url": full_url,
                "title": "",
                "published_at": None,
                "inline_summary": "",
            }
            order.append(rep_hash)

        entry = grouped[rep_hash]
        txt = _clean(a.get_text(" "))
        if len(txt) > len(entry["title"]) and txt.lower() not in ("tải về", "tóm tắt ai", "chi tiết"):
            entry["title"] = txt

        box = a.find_parent(["tr", "li", "article", "div"])
        if box and len(_clean(box.get_text(" "))) < len(txt) + 15 and box.parent:
            box = box.parent
        if box:
            ctx = _clean(box.get_text(" | "))
            iso_dt = _dmy_to_iso(ctx)
            if iso_dt and not entry["published_at"]:
                entry["published_at"] = iso_dt

    results: list[dict[str, Any]] = []
    for rep_hash in order:
        it = grouped[rep_hash]
        title = it["title"]
        if len(title) < 10 or _SINGLE_STOCK_RE.search(title):
            continue
        results.append(it)
        if len(results) >= max_items:
            break
    return results


def parse_cafef_detail_html(
    html_text: str,
    base_url: str = "https://cafef.vn",
) -> dict[str, str]:
    if not html_text:
        return {"author_or_firm": "CTCK", "abstract": "", "pdf_url": "", "image_url": ""}
    soup = BeautifulSoup(html_text, "html.parser")

    firm = "CTCK"
    for item in soup.select(".item-first-content-body-item"):
        txt = _clean(item.get_text(" "))
        if "nguồn" in txt.lower():
            val = item.select_one(".value")
            firm = normalize_firm_name(val.get_text(" ") if val else txt)
            break

    body_el = soup.select_one("div.detail-body") or soup.select_one("div.detail-body-wrap")
    abstract = _clean(body_el.get_text(" ")) if body_el else ""

    pdf_url = ""
    for node in soup.select('a[href*=".pdf"], iframe[src*=".pdf"]'):
        raw = node.get("href") or node.get("src") or ""
        if raw and "du-lieu-download" not in raw:
            pdf_url = _ensure_https(urljoin(base_url, raw))
            break

    image_url = ""
    og = soup.find("meta", property="og:image")
    if og and og.get("content"):
        cand = _ensure_https(og.get("content"))
        if "cafef-1200x630" not in cand.lower() and "logo" not in cand.lower():
            image_url = cand

    return {
        "author_or_firm": firm,
        "abstract": abstract[:3000],
        "pdf_url": pdf_url,
        "image_url": image_url,
    }


def is_macro_relevant_substack(title: str, body_text: str) -> bool:
    clean_title = _clean(title)
    if _OFFTOPIC_SUBSTACK_RE.search(clean_title):
        return False
    hay = f"{clean_title} {body_text[:1800]}".lower()
    if _OFFTOPIC_SUBSTACK_RE.search(hay[:300]):
        return False
    hits = sum(1 for kw in _MACRO_SUBSTACK_KEYWORDS if kw in hay)
    return hits >= 2


def parse_substack_feed_xml(
    xml_text: str,
    source_id: str,
    author_label: str,
    max_items: int = 5,
    max_age_days: int = 65,
) -> list[dict[str, Any]]:
    if not xml_text:
        return []
    root = ET.fromstring(xml_text)
    content_tag = "{http://purl.org/rss/1.0/modules/content/}encoded"
    out: list[dict[str, Any]] = []
    cutoff_dt = datetime.now(timezone.utc) - timedelta(days=max_age_days)

    for item in root.findall(".//item"):
        title = _clean(item.findtext("title") or "")
        raw_link = _clean(item.findtext("link") or "")
        if not title or not raw_link:
            continue
        canon = _strip_query(raw_link)
        pub_raw = _clean(item.findtext("pubDate") or "")
        pub_iso: str | None = None
        if pub_raw:
            try:
                parsed_dt = parsedate_to_datetime(pub_raw).astimezone(timezone.utc)
                if max_age_days > 0 and parsed_dt < cutoff_dt:
                    continue
                pub_iso = parsed_dt.isoformat()
            except Exception:
                pub_iso = None

        ce_el = item.find(content_tag)
        html_body = (ce_el.text if ce_el is not None and ce_el.text else "") or (item.findtext("description") or "")

        chart_img = ""
        if html_body:
            bs = BeautifulSoup(html_body, "html.parser")
            for img in bs.find_all("img"):
                src = (img.get("src") or "").strip()
                if not src or any(skip in src.lower() for skip in ("avatar", "icon", "emoji", "1x1", "pixel")):
                    continue
                w = str(img.get("width") or "")
                if w.isdigit() and int(w) < 120:
                    continue
                chart_img = _ensure_https(src)
                break
            for tag in bs.find_all(["script", "style", "figcaption", "button"]):
                tag.decompose()
            body_text = _clean(bs.get_text(" "))
        else:
            body_text = ""

        if not chart_img:
            enc = item.find("enclosure")
            if enc is not None and enc.attrib.get("url"):
                chart_img = _ensure_https(enc.attrib["url"])

        if not is_macro_relevant_substack(title, body_text):
            continue

        short_hash = hashlib.sha1(canon.encode("utf-8")).hexdigest()[:14]
        out.append(
            {
                "id": f"sb-{short_hash}",
                "canonical_url": canon,
                "report_url": canon,
                "source_id": source_id,
                "source_type": "substack",
                "author_or_firm": author_label,
                "region": "global",
                "title": title,
                "body_text": body_text[:3500],
                "image_url": chart_img,
                "pdf_url": "",
                "published_at": pub_iso,
                "topic_tag": classify_report_topic(title, body_text, default_region="global"),
            }
        )
        if len(out) >= max_items:
            break
    return out


def _normalized_number_tokens(text: str) -> set[str]:
    tokens: set[str] = set()
    for raw in _NUM_EXTRACT_RE.findall(text or ""):
        tokens.add(raw)
        dot_norm = raw.replace(",", ".")
        tokens.add(dot_norm)
        tokens.add(raw.replace(".", "").replace(",", "."))
        tokens.add(raw.replace(",", ""))
        if "." in dot_norm:
            stripped = dot_norm.rstrip("0").rstrip(".")
            if stripped:
                tokens.add(stripped)
    return tokens


def filter_grounded_takeaways(candidates: list[str], source_text: str) -> list[str]:
    allowed = _normalized_number_tokens(source_text)
    kept: list[str] = []
    for line in candidates:
        clean_line = _clean(str(line or ""))
        if not clean_line:
            continue
        nums = _NUM_EXTRACT_RE.findall(clean_line)
        ungrounded = False
        for n in nums:
            variants = {
                n,
                n.replace(",", "."),
                n.replace(".", "").replace(",", "."),
                n.replace(",", ""),
                n.replace(",", ".").rstrip("0").rstrip("."),
            }
            if not (variants & allowed):
                ungrounded = True
                break
        if not ungrounded:
            kept.append(clean_line)
    return kept[:3]


def summarize_report_fallback(title: str, abstract_text: str, source_type: str) -> dict[str, Any]:
    clean_abs = _clean(abstract_text)
    if len(clean_abs) < 45:
        return {
            "title_vi": title,
            "title_en": title,
            "summary_vi": (
                "Báo cáo chuyên sâu dạng PDF từ công ty chứng khoán — mở tài liệu gốc để xem biểu đồ và số liệu chi tiết."
                if source_type == "vn_brokerage"
                else "Bài phân tích chuyên sâu — mở nguồn gốc để xem toàn văn và biểu đồ."
            ),
            "summary_en": (
                "Brokerage PDF research report — open the original file for full charts and quantitative tables."
                if source_type == "vn_brokerage"
                else "Long-form analytical essay — open original post for full charts and data."
            ),
            "takeaways_vi": [],
            "takeaways_en": [],
            "evidence_level": "title_only",
            "ai_assisted": False,
        }

    snippet = clean_abs[:280].rsplit(" ", 1)[0] + ("…" if len(clean_abs) > 280 else "")
    return {
        "title_vi": title,
        "title_en": title,
        "summary_vi": snippet,
        "summary_en": snippet,
        "takeaways_vi": [],
        "takeaways_en": [],
        "evidence_level": "full_text" if len(clean_abs) >= 900 else "snippet",
        "ai_assisted": False,
    }


def _strip_fences(raw: str) -> str:
    txt = (raw or "").strip()
    if txt.startswith("```"):
        txt = re.sub(r"^```(?:json)?\s*", "", txt, flags=re.IGNORECASE)
        txt = re.sub(r"\s*```$", "", txt)
    return txt.strip()


def summarize_report_bilingual(
    title: str,
    body_text: str,
    source_type: str,
    author_or_firm: str,
    default_topic: str,
    gemini_client: Any | None,
    chat_model: str,
) -> dict[str, Any]:
    clean_body = _clean(body_text)
    fallback = summarize_report_fallback(title, clean_body, source_type)
    if gemini_client is None:
        fallback["topic_tag"] = default_topic
        return fallback

    today_ict = datetime.now(ICT).strftime("%Y-%m-%d")
    if len(clean_body) < 45:
        prompt = (
            f"CURRENT_DATE: {today_ict}\n"
            "Translate this financial research report title accurately between Vietnamese and English. "
            "Do NOT invent any summary numbers or takeaways. Return strict JSON:\n"
            '{"title_vi": "...", "title_en": "...", "topic_tag": "macro|banking|fiscal|trade|markets|global"}\n\n'
            f"AUTHOR/FIRM: {author_or_firm}\nTITLE: {title}\n"
        )
        try:
            resp = gemini_client.models.generate_content(
                model=chat_model,
                contents=prompt,
                config={"response_mime_type": "application/json"},
            )
            obj = json.loads(_strip_fences(getattr(resp, "text", "") or ""))
            if isinstance(obj, list) and obj:
                obj = obj[0]
            if isinstance(obj, dict):
                fallback["title_vi"] = _clean(str(obj.get("title_vi") or title))
                fallback["title_en"] = _clean(str(obj.get("title_en") or title))
                tag = str(obj.get("topic_tag") or default_topic).strip().lower()
                fallback["topic_tag"] = tag if tag in ("macro", "banking", "fiscal", "trade", "markets", "global") else default_topic
                return fallback
        except Exception:
            pass
        fallback["topic_tag"] = default_topic
        return fallback

    prompt = (
        f"CURRENT_DATE (Vietnam UTC+7): {today_ict}\n"
        "You are a senior macroeconomic research editor at FinBrief Vietnam.\n"
        "Summarize the following public research report / macro essay in BOTH Vietnamese and English.\n"
        "Return strict JSON matching this schema:\n"
        "{\n"
        '  "title_vi": "Accurate, natural Vietnamese title (keep original if already Vietnamese)",\n'
        '  "title_en": "Accurate English title (keep original if already English)",\n'
        '  "summary_vi": "1-2 sharp sentences stating the core thesis and why it matters for macro/markets (<= 45 words)",\n'
        '  "summary_en": "1-2 sharp sentences in English stating the core thesis (<= 45 words)",\n'
        '  "takeaways_vi": ["2-3 concise bullet points quoting ONLY real figures/mechanisms from SOURCE_TEXT"],\n'
        '  "takeaways_en": ["2-3 concise bullet points in English quoting ONLY real figures/mechanisms from SOURCE_TEXT"],\n'
        '  "topic_tag": "macro|banking|fiscal|trade|markets|global"\n'
        "}\n\n"
        "STRICT HONESTY RULES:\n"
        "- NEVER invent or extrapolate numbers, percentages, dates, or targets not explicitly present in TITLE or SOURCE_TEXT.\n"
        "- Preserve forecast/estimate qualifiers ('ước', 'dự báo', 'kỳ vọng', 'projected', 'estimated').\n"
        "- Keep financial terminology accurate (CPI, YoY, MoM, bps, OMO, tỷ giá, xuất siêu, lợi suất).\n\n"
        f"SOURCE_TYPE: {source_type}\n"
        f"AUTHOR/FIRM: {author_or_firm}\n"
        f"TITLE: {title}\n"
        f"SOURCE_TEXT:\n{clean_body[:3200]}\n"
    )

    for attempt in range(3):
        try:
            resp = gemini_client.models.generate_content(
                model=chat_model,
                contents=prompt,
                config={"response_mime_type": "application/json"},
            )
            obj = json.loads(_strip_fences(getattr(resp, "text", "") or ""))
            if isinstance(obj, list) and obj:
                obj = obj[0]
            if not isinstance(obj, dict):
                break
            grounding_corpus = f"{title}\n{clean_body}"
            raw_vi = [str(x) for x in (obj.get("takeaways_vi") or []) if str(x).strip()]
            raw_en = [str(x) for x in (obj.get("takeaways_en") or []) if str(x).strip()]
            tag = str(obj.get("topic_tag") or default_topic).strip().lower()
            if tag not in ("macro", "banking", "fiscal", "trade", "markets", "global"):
                tag = default_topic
            return {
                "title_vi": _clean(str(obj.get("title_vi") or title)),
                "title_en": _clean(str(obj.get("title_en") or title)),
                "summary_vi": _clean(str(obj.get("summary_vi") or fallback["summary_vi"])),
                "summary_en": _clean(str(obj.get("summary_en") or fallback["summary_en"])),
                "takeaways_vi": filter_grounded_takeaways(raw_vi, grounding_corpus),
                "takeaways_en": filter_grounded_takeaways(raw_en, grounding_corpus),
                "evidence_level": "full_text" if len(clean_body) >= 900 else "snippet",
                "ai_assisted": True,
                "topic_tag": tag,
            }
        except Exception as exc:
            msg = str(exc)
            if attempt < 2 and any(t in msg for t in ("503", "UNAVAILABLE", "429", "Expecting", "JSONDecodeError", "Unterminated")):
                time.sleep(1.8 * (attempt + 1))
                continue
            break

    fallback["topic_tag"] = default_topic
    return fallback


def load_reports_sources(config_path: Path) -> dict[str, list[dict[str, Any]]]:
    data = yaml.safe_load(config_path.read_text(encoding="utf-8")) or {}
    return {
        "vn_brokerage": list(data.get("vn_brokerage") or []),
        "substack": list(data.get("substack") or []),
    }


def ingest_reports(
    db: NewsDB,
    config_path: Path = Path("config/reports_sources.yaml"),
    gemini_client: Any | None = None,
    chat_model: str = "gemini-2.5-flash",
    max_new_ai: int = 18,
) -> dict[str, int]:
    if not config_path.exists():
        return {"fetched": 0, "inserted": 0, "skipped": 0}

    cfg = load_reports_sources(config_path)
    seen_urls = db.get_seen_report_urls()
    existing_pairs = db.get_existing_report_titles()

    candidates: list[dict[str, Any]] = []
    with httpx.Client(headers=REPORT_HTTP_HEADERS, timeout=18.0, follow_redirects=True) as client:
        for src in cfg["vn_brokerage"]:
            kind = src.get("kind")
            url = str(src.get("url") or "")
            max_items = int(src.get("max_items", 6))
            try:
                resp = client.get(url)
                if resp.status_code != 200:
                    print(f"  [reports] Skip {src.get('id')} HTTP {resp.status_code}")
                    continue
            except Exception as exc:
                print(f"  [reports] Fetch error {src.get('id')}: {exc}")
                continue

            if kind == "vietstock_html":
                listed = parse_vietstock_listing_html(resp.text, max_items=max_items)
                for it in listed:
                    if it["canonical_url"] in seen_urls:
                        continue
                    if is_duplicate_report(it["author_or_firm"], it["title"], existing_pairs):
                        continue
                    abstract = it.get("inline_summary") or ""
                    pdf_url = ""
                    firm = it["author_or_firm"]
                    pub_at = it["published_at"]
                    try:
                        d_resp = client.get(it["report_url"])
                        if d_resp.status_code == 200:
                            det = parse_vietstock_detail_html(d_resp.text)
                            if len(det["abstract"]) > len(abstract):
                                abstract = det["abstract"]
                            pdf_url = det["pdf_url"]
                            if det.get("author_or_firm") and firm in ("Vietstock", "CTCK"):
                                firm = det["author_or_firm"]
                            if det.get("published_at"):
                                pub_at = det["published_at"]
                    except Exception:
                        pass
                    if is_duplicate_report(firm, it["title"], existing_pairs):
                        continue
                    candidates.append(
                        {
                            "id": it["id"],
                            "canonical_url": it["canonical_url"],
                            "report_url": it["report_url"],
                            "source_id": str(src["id"]),
                            "source_type": "vn_brokerage",
                            "author_or_firm": firm,
                            "region": "vn",
                            "title": it["title"],
                            "body_text": abstract,
                            "image_url": it["image_url"],
                            "pdf_url": pdf_url,
                            "published_at": pub_at,
                            "topic_tag": classify_report_topic(it["title"], abstract, default_region="vn"),
                        }
                    )
                    existing_pairs.append((firm, it["title"]))
                    seen_urls.add(it["canonical_url"])

            elif kind == "cafef_html":
                listed = parse_cafef_listing_html(resp.text, max_items=max_items)
                for it in listed:
                    if it["canonical_url"] in seen_urls:
                        continue
                    firm = "CTCK"
                    abstract = ""
                    pdf_url = ""
                    image_url = ""
                    try:
                        d_resp = client.get(it["report_url"])
                        if d_resp.status_code == 200:
                            det = parse_cafef_detail_html(d_resp.text)
                            firm = det["author_or_firm"]
                            abstract = det["abstract"]
                            pdf_url = det["pdf_url"]
                            image_url = det["image_url"]
                    except Exception:
                        pass
                    if is_duplicate_report(firm, it["title"], existing_pairs):
                        continue
                    candidates.append(
                        {
                            "id": it["id"],
                            "canonical_url": it["canonical_url"],
                            "report_url": it["report_url"],
                            "source_id": str(src["id"]),
                            "source_type": "vn_brokerage",
                            "author_or_firm": firm,
                            "region": "vn",
                            "title": it["title"],
                            "body_text": abstract,
                            "image_url": image_url,
                            "pdf_url": pdf_url,
                            "published_at": it["published_at"],
                            "topic_tag": classify_report_topic(it["title"], abstract, default_region="vn"),
                        }
                    )
                    existing_pairs.append((firm, it["title"]))
                    seen_urls.add(it["canonical_url"])

        for src in cfg["substack"]:
            url = str(src.get("url") or "")
            max_items = int(src.get("max_items", 4))
            try:
                resp = client.get(url)
                if resp.status_code != 200:
                    print(f"  [reports] Skip {src.get('id')} HTTP {resp.status_code}")
                    continue
                parsed_items = parse_substack_feed_xml(
                    resp.text,
                    source_id=str(src["id"]),
                    author_label=str(src.get("author") or src.get("name") or "Substack"),
                    max_items=max_items,
                )
                for it in parsed_items:
                    if it["canonical_url"] in seen_urls:
                        continue
                    if is_duplicate_report(it["author_or_firm"], it["title"], existing_pairs):
                        continue
                    candidates.append(it)
                    existing_pairs.append((it["author_or_firm"], it["title"]))
                    seen_urls.add(it["canonical_url"])
            except Exception as exc:
                print(f"  [reports] Substack error {src.get('id')}: {exc}")

    inserted = 0
    ai_used = 0
    for cand in candidates:
        use_client = gemini_client if ai_used < max_new_ai else None
        summary_data = summarize_report_bilingual(
            title=cand["title"],
            body_text=cand["body_text"],
            source_type=cand["source_type"],
            author_or_firm=cand["author_or_firm"],
            default_topic=cand["topic_tag"],
            gemini_client=use_client,
            chat_model=chat_model,
        )
        if use_client is not None:
            ai_used += 1
            time.sleep(0.5)

        was_new = db.upsert_report(
            {
                "id": cand["id"],
                "canonical_url": cand["canonical_url"],
                "source_id": cand["source_id"],
                "source_type": cand["source_type"],
                "author_or_firm": cand["author_or_firm"],
                "region": cand["region"],
                "topic_tag": summary_data["topic_tag"],
                "title_vi": summary_data["title_vi"],
                "title_en": summary_data["title_en"],
                "summary_vi": summary_data["summary_vi"],
                "summary_en": summary_data["summary_en"],
                "takeaways_vi": summary_data["takeaways_vi"],
                "takeaways_en": summary_data["takeaways_en"],
                "evidence_level": summary_data["evidence_level"],
                "ai_assisted": summary_data["ai_assisted"],
                "image_url": cand["image_url"],
                "report_url": cand["report_url"],
                "pdf_url": cand["pdf_url"],
                "published_at": cand["published_at"],
                "review_status": "approved",
            }
        )
        if was_new:
            inserted += 1

    return {"fetched": len(candidates), "inserted": inserted, "ai_used": ai_used}


def main(argv: list[str] | None = None) -> int:
    load_dotenv()
    parser = argparse.ArgumentParser(description="Ingest public VN brokerage macro reports & Substack macro essays")
    parser.add_argument("--config", type=Path, default=Path("config/reports_sources.yaml"))
    parser.add_argument("--no-llm", action="store_true", help="Skip Gemini bilingual summarization")
    parser.add_argument("--max-ai", type=int, default=18, help="Max new reports to summarize with Gemini per run")
    parser.add_argument("--sqlite-only", action="store_true", help="Force local SQLite DB even if DATABASE_URL is set")
    args = parser.parse_args(argv)

    db = NewsDB(database_url="sqlite://local" if args.sqlite_only else None)
    try:
        db.init_schema()
        gemini_client, chat_model, _ = _init_gemini_client(args.no_llm)
        stats = ingest_reports(
            db,
            config_path=args.config,
            gemini_client=gemini_client,
            chat_model=chat_model,
            max_new_ai=args.max_ai,
        )
        print(
            f"[reports] Fetched {stats['fetched']} new candidates -> inserted {stats['inserted']} "
            f"(AI summarized: {stats.get('ai_used', 0)})."
        )
        return 0
    finally:
        db.close()


if __name__ == "__main__":
    raise SystemExit(main())
