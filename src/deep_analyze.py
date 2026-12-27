from __future__ import annotations

import json
import re
import time
from datetime import datetime, timedelta, timezone
from typing import Any
from urllib.parse import quote_plus, urlparse

import feedparser
import httpx
from bs4 import BeautifulSoup

DEFAULT_HTML_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (compatible; FinBrief/1.0; +https://github.com/local/fin-news-aggregator)"
    ),
    "Accept": "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "vi-VN,vi;q=0.9,en;q=0.8",
}

_WHITESPACE_RE = re.compile(r"\s+")
_NUM_TOKEN_RE = re.compile(r"\b\d{2,}(?:[.,]\d{2,})+\b|\b\d{3,}\b")
_WORD_RE = re.compile(r"[a-zA-ZÀ-ỹĐđ0-9]+")
_VI_STOP = {
    "và", "của", "cho", "các", "với", "trong", "được", "này", "theo", "tại",
    "đến", "trên", "như", "khi", "một", "những", "về", "là", "có", "từ",
    "năm", "tháng", "ngày", "đã", "đang", "sẽ", "không", "ra", "sau", "trước",
    "the", "and", "for", "with", "that", "from", "this", "into", "over", "after",
    "đồng", "tỷ", "triệu", "người", "việt", "nam", "hơn", "khoảng", "gần",
}
_BODY_SELECTORS = (
    ".fck_detail",
    ".detail-content",
    ".detail__content",
    ".article-content",
    ".article__body",
    ".contentdetail",
    "#main-detail-body",
    ".singular-content",
    "article",
    "main",
)
_NOISE_TAGS = ("script", "style", "noscript", "nav", "header", "footer", "aside", "form", "button", "svg")

FREE_ALTERNATE_DOMAINS = (
    "reuters.com",
    "apnews.com",
    "cnbc.com",
    "finance.yahoo.com",
    "marketwatch.com",
    "investing.com",
    "federalreserve.gov",
    "ecb.europa.eu",
    "worldbank.org",
    "imf.org",
    "vnexpress.net",
    "vneconomy.vn",
    "cafef.vn",
    "baodautu.vn",
    "baochinhphu.vn",
    "vietstock.vn",
    "thesaigontimes.vn",
    "mof.gov.vn",
    "sbv.gov.vn",
    "gso.gov.vn",
)
PAYWALL_DOMAINS = ("bloomberg.com", "ft.com", "wsj.com", "asia.nikkei.com", "economist.com")


def _strip_json_fences(text: str) -> str:
    clean = (text or "").strip()
    if clean.startswith("```"):
        clean = re.sub(r"^```(?:json)?\s*", "", clean, flags=re.IGNORECASE)
        clean = re.sub(r"\s*```$", "", clean)
    return clean.strip()


def _clean_text(raw: str) -> str:
    return _WHITESPACE_RE.sub(" ", raw or "").strip()


def extract_article_text(html_text: str, max_chars: int = 3500) -> str:
    if not html_text:
        return ""
    soup = BeautifulSoup(html_text, "html.parser")
    for tag_name in _NOISE_TAGS:
        for node in soup.find_all(tag_name):
            node.decompose()

    container = None
    best_len = 0
    for selector in _BODY_SELECTORS:
        found = soup.select_one(selector)
        if not found:
            continue
        p_text = " ".join(_clean_text(p.get_text(" ")) for p in found.find_all("p"))
        if len(p_text) > best_len:
            best_len = len(p_text)
            container = found

    root = container or soup
    seen: set[str] = set()
    paragraphs: list[str] = []
    for p in root.find_all("p"):
        txt = _clean_text(p.get_text(" "))
        if len(txt) < 35:
            continue
        key = txt.lower()
        if key in seen:
            continue
        seen.add(key)
        paragraphs.append(txt)

    joined = "\n".join(paragraphs)
    if len(joined) > max_chars:
        joined = joined[:max_chars].rsplit(" ", 1)[0].rstrip() + "…"
    return joined


def fetch_article_full_text(
    url: str,
    paywall: bool = False,
    via_gnews: bool = False,
    timeout_sec: float = 10.0,
    max_chars: int = 3500,
    client: httpx.Client | None = None,
) -> str:
    if paywall or via_gnews or not url or not url.startswith(("http://", "https://")):
        return ""
    owns_client = client is None
    http_client = client or httpx.Client(timeout=timeout_sec)
    try:
        try:
            resp = http_client.get(url, headers=DEFAULT_HTML_HEADERS, follow_redirects=True)
        except httpx.HTTPError:
            return ""
        if resp.status_code != 200:
            return ""
        content_type = resp.headers.get("content-type", "").lower()
        if "html" not in content_type:
            return ""
        return extract_article_text(resp.text, max_chars=max_chars)
    finally:
        if owns_client:
            http_client.close()


def _extract_distinctive_numbers(text: str) -> set[str]:
    out: set[str] = set()
    for match in _NUM_TOKEN_RE.findall(text or ""):
        norm = match.replace(".", "").replace(",", "")
        # Ignore plain calendar years like 2025/2026/2027.
        if norm in {"2024", "2025", "2026", "2027", "2028", "2029", "2030"}:
            continue
        if len(norm) >= 4:
            out.add(norm)
    return out


def _extract_keywords(text: str) -> set[str]:
    tokens = set()
    for tok in _WORD_RE.findall((text or "").lower()):
        if len(tok) < 3 or tok in _VI_STOP:
            continue
        tokens.add(tok)
    return tokens


def _is_redundant_summary(title: str, summary: str) -> bool:
    norm_t = re.sub(r"[^a-z0-9à-ỹđ]+", "", (title or "").lower())
    norm_s = re.sub(r"[^a-z0-9à-ỹđ]+", "", (summary or "").lower())
    if not norm_s:
        return True
    if norm_s == norm_t:
        return True
    if norm_s.startswith(norm_t) and len(norm_s) - len(norm_t) <= 35:
        return True
    return False


def _domain_matches(url_or_host: str, domains: tuple[str, ...]) -> bool:
    raw = (url_or_host or "").strip().lower()
    host = urlparse(raw).hostname or raw
    host = host.removeprefix("www.")
    return any(host == d or host.endswith("." + d) for d in domains)


def lookup_free_alternate_coverage(
    title: str,
    lang: str = "en",
    max_items: int = 2,
    timeout_sec: float = 8.0,
    client: httpx.Client | None = None,
) -> list[dict[str, Any]]:
    """Search public Google News RSS strictly for free, non-paywall alternate coverage."""
    clean_title = _clean_text(title)
    if not clean_title:
        return []
    clean_title = re.sub(r"\s+[-–|]\s+[^-–|]{2,40}$", "", clean_title).strip()
    keywords = [tok for tok in _WORD_RE.findall(clean_title) if len(tok) >= 3 and tok.lower() not in _VI_STOP][:8]
    if len(keywords) < 2:
        return []

    query = " ".join(keywords) + " when:7d"
    if lang == "vi":
        url = f"https://news.google.com/rss/search?q={quote_plus(query)}&hl=vi&gl=VN&ceid=VN:vi"
    else:
        url = f"https://news.google.com/rss/search?q={quote_plus(query)}&hl=en-US&gl=US&ceid=US:en"

    owns_client = client is None
    http_client = client or httpx.Client(timeout=timeout_sec)
    try:
        try:
            resp = http_client.get(url, headers=DEFAULT_HTML_HEADERS, follow_redirects=True)
        except httpx.HTTPError:
            return []
        if resp.status_code != 200:
            return []

        parsed = feedparser.parse(resp.content)
        target_kw = {k.lower() for k in keywords}
        hits: list[dict[str, Any]] = []
        seen_sources: set[str] = set()

        for entry in parsed.entries:
            src_obj = entry.get("source") if isinstance(entry, dict) else getattr(entry, "source", None)
            src_url = ""
            src_name = ""
            if isinstance(src_obj, dict):
                src_url = str(src_obj.get("href") or "")
                src_name = str(src_obj.get("title") or "").strip()
            entry_link = str(entry.get("link") or "").strip()
            check_url = src_url or entry_link

            if not check_url or _domain_matches(check_url, PAYWALL_DOMAINS):
                continue
            if not _domain_matches(check_url, FREE_ALTERNATE_DOMAINS):
                continue

            entry_title = _clean_text(BeautifulSoup(str(entry.get("title") or ""), "html.parser").get_text(" "))
            raw_desc = str(entry.get("summary") or entry.get("description") or "")
            summary = _clean_text(BeautifulSoup(raw_desc, "html.parser").get_text(" "))
            entry_title_base = re.sub(r"\s+[-–|]\s+[^-–|]{2,40}$", "", entry_title).strip()
            if len(summary) < 60 or _is_redundant_summary(entry_title_base, summary):
                continue

            cand_kw = _extract_keywords(f"{entry_title_base} {summary}")
            if len(target_kw & cand_kw) < 2:
                continue

            dedupe_key = (src_name or urlparse(check_url).hostname or "").lower()
            if dedupe_key in seen_sources:
                continue
            seen_sources.add(dedupe_key)

            display_source = f"{src_name or 'Free Press'} (miễn phí đối chiếu)"
            hits.append(
                {
                    "id": "",
                    "primary_source_name": display_source,
                    "primary_url": entry_link or src_url,
                    "title_vi": entry_title_base,
                    "title_en": entry_title_base,
                    "summary_text": summary[:700],
                    "via_free_lookup": True,
                }
            )
            if len(hits) >= max_items:
                break
        return hits
    finally:
        if owns_client:
            http_client.close()


def find_related_clusters(
    target: dict[str, Any],
    candidates: list[dict[str, Any]],
    max_items: int = 3,
    min_score: float = 0.22,
) -> list[dict[str, Any]]:
    target_id = str(target.get("id", ""))
    target_slug = str(target.get("storyline_slug") or "").strip().lower()
    target_text = " ".join(
        str(target.get(k) or "") for k in ("title_vi", "title_en", "facts_text", "summary_text")
    )
    t_nums = _extract_distinctive_numbers(target_text)
    t_words = _extract_keywords(target_text)
    if not t_words:
        return []

    scored: list[tuple[float, dict[str, Any]]] = []
    for cand in candidates:
        cid = str(cand.get("id", ""))
        if not cid or cid == target_id:
            continue
        cand_slug = str(cand.get("storyline_slug") or "").strip().lower()
        cand_text = " ".join(
            str(cand.get(k) or "") for k in ("title_vi", "title_en", "facts_text", "summary_text")
        )
        c_words = _extract_keywords(cand_text)
        if not c_words:
            continue

        inter = len(t_words & c_words)
        union = len(t_words | c_words)
        jaccard = inter / union if union else 0.0

        c_nums = _extract_distinctive_numbers(cand_text)
        num_overlap = len(t_nums & c_nums)
        num_bonus = min(0.45, num_overlap * 0.25)
        slug_bonus = 0.12 if (target_slug and cand_slug == target_slug) else 0.0

        score = jaccard + num_bonus + slug_bonus
        if score >= min_score:
            scored.append((score, cand))

    scored.sort(key=lambda pair: pair[0], reverse=True)
    return [pair[1] for pair in scored[:max_items]]


_CHAIN_NUM_RE = re.compile(r"\d+(?:[.,]\d+)*")


def _normalize_number_forms(token: str) -> set[str]:
    """Return canonical numeric representations across VN (36.555,48) and EN (36,555.48) formats."""
    forms: set[str] = {token}
    # Strip thousands separators and unify decimal to dot
    if "." in token and "," in token:
        if token.rfind(",") > token.rfind("."):
            # VN format: 36.555,48
            unified = token.replace(".", "").replace(",", ".")
        else:
            # EN format: 36,555.48
            unified = token.replace(",", "")
        forms.add(unified)
        forms.add(unified.split(".")[0])
    elif "," in token:
        parts = token.split(",")
        if len(parts) == 2 and len(parts[1]) in (1, 2):
            # Likely VN decimal: 15,5 or 8,66
            forms.add(f"{parts[0]}.{parts[1]}")
            forms.add(parts[0])
        else:
            # Likely EN thousands: 36,555
            forms.add(token.replace(",", ""))
    elif "." in token:
        parts = token.split(".")
        if len(parts) == 2 and len(parts[1]) in (1, 2):
            # Likely EN decimal: 15.5 or 8.66
            forms.add(f"{parts[0]},{parts[1]}")
            forms.add(parts[0])
        else:
            # Likely VN thousands: 36.555
            forms.add(token.replace(".", ""))
    return forms


def extract_numeric_tokens(text: str) -> list[str]:
    return _CHAIN_NUM_RE.findall(text or "")


def validate_transmission_chain(
    raw_chain: Any,
    source_text: str,
    evidence_used: str,
    max_steps: int = 4,
) -> list[dict[str, str]]:
    """Keep only well-formed 2-4 step chains where EVERY number in 'fact' steps exists in source_text."""
    if evidence_used == "title_only" or len(_clean_text(source_text)) < 100:
        return []
    if not isinstance(raw_chain, list):
        return []

    source_forms: set[str] = set()
    for tok in extract_numeric_tokens(source_text):
        source_forms.update(_normalize_number_forms(tok))

    validated: list[dict[str, str]] = []
    for entry in raw_chain:
        if not isinstance(entry, dict):
            continue
        label_vi = _clean_text(str(entry.get("label_vi") or ""))
        detail_vi = _clean_text(str(entry.get("detail_vi") or ""))
        label_en = _clean_text(str(entry.get("label_en") or ""))
        detail_en = _clean_text(str(entry.get("detail_en") or ""))
        kind = str(entry.get("kind") or "inference").strip().lower()
        if kind not in ("fact", "inference"):
            kind = "inference"
        if not (label_vi or label_en) or not (detail_vi or detail_en):
            continue

        if kind == "fact":
            step_nums = extract_numeric_tokens(f"{label_vi} {detail_vi} {label_en} {detail_en}")
            ungrounded = False
            for num in step_nums:
                cand_forms = _normalize_number_forms(num)
                if not (cand_forms & source_forms):
                    ungrounded = True
                    break
            if ungrounded:
                continue

        validated.append(
            {
                "label_vi": label_vi or label_en,
                "detail_vi": detail_vi or detail_en,
                "label_en": label_en or label_vi,
                "detail_en": detail_en or detail_vi,
                "kind": kind,
            }
        )
        if len(validated) >= max_steps:
            break

    return validated if len(validated) >= 2 else []


def _as_str_list(val: Any) -> list[str]:
    if isinstance(val, list):
        return [_clean_text(str(x)) for x in val if _clean_text(str(x))]
    return []


def deep_analyze_cluster(
    target_row: dict[str, Any],
    target_articles: list[dict[str, Any]],
    related_rows: list[dict[str, Any]],
    full_text: str,
    gemini_client: object,
    chat_model: str = "gemini-3.5-flash-lite",
) -> dict[str, Any]:
    clean_full = _clean_text(full_text)
    rss_snippets = [
        f"[{a.get('source_name', 'Source')}] {_clean_text(str(a.get('summary') or ''))}"
        for a in target_articles
        if _clean_text(str(a.get("summary") or ""))
    ]
    related_block_lines = []
    related_meta = []
    for r in related_rows:
        r_text = _clean_text(str(r.get("summary_text") or r.get("facts_text") or ""))
        if not r_text:
            continue
        src = str(r.get("primary_source_name") or "Source")
        title = str(r.get("title_vi") or r.get("title_en") or "")
        url = str(r.get("primary_url") or "")
        related_block_lines.append(f"- ({src}) {title}: {r_text[:600]}")
        related_meta.append(
            {
                "id": str(r.get("id") or ""),
                "source_name": src,
                "title": title,
                "url": url,
            }
        )

    evidence_used = "full_text" if len(clean_full) >= 400 else ("snippet" if (rss_snippets or related_block_lines) else "title_only")
    if evidence_used == "title_only":
        return {
            "evidence_level": "title_only",
            "confidence": "low",
            "facts_en": [],
            "facts_vi": [],
            "so_what_en": "Insufficient evidence (headline only).",
            "so_what_vi": "Chưa đủ dữ kiện",
            "transmission_en": [],
            "transmission_vi": [],
            "transmission_chain": [],
            "winners_en": [],
            "winners_vi": [],
            "losers_en": [],
            "losers_vi": [],
            "watch_next_en": [],
            "watch_next_vi": [],
            "deep_analysis": {
                "evidence_used": "title_only",
                "source_chars": 0,
                "related_sources": [],
                "ratios_vi": [],
                "ratios_en": [],
                "counter_vi": [],
                "counter_en": [],
                "falsifier_vi": [],
                "falsifier_en": [],
            },
        }

    primary_evidence = full_text[:3500] if evidence_used == "full_text" else "\n".join(rss_snippets)[:1800]
    related_text = "\n".join(related_block_lines) if related_block_lines else "(None)"
    primary_source = str(target_row.get("primary_source_name") or "")

    current_date_vn = (datetime.now(timezone.utc) + timedelta(hours=7)).strftime("%Y-%m-%d")

    prompt = (
        f"CURRENT_DATE (Vietnam UTC+7): {current_date_vn}\n"
        "You are a senior Vietnamese macroeconomic research analyst (think SSI/Vietcap Research quality) writing a DEEP BRIEF for FinBrief.\n"
        "Purpose: Help readers deeply understand WHAT this Vietnam macro event REALLY means — scale, base effects, transmission lag, counter-arguments, and falsifiable checkpoints.\n"
        "Return ONE valid JSON object with these exact keys:\n"
        "{\n"
        '  "confidence": "low|medium|high",\n'
        '  "title_vi": "Accurate natural Vietnamese translation of HEADLINE (EN) if HEADLINE (VI) is still in English; otherwise preserve HEADLINE (VI)",\n'
        '  "facts_vi": ["Exact facts directly stated in PRIMARY_EVIDENCE or RELATED_ARTICLES (attribute source in parentheses when citing a related article)"],\n'
        '  "facts_en": ["Same facts in concise English"],\n'
        '  "ratios_vi": ["ONLY exact arithmetic ratios, shares, or scale comparisons derived strictly from the cited numbers (show formula, e.g. 23.120 / 120.000 ≈ 19,3%), or [] if insufficient numbers"],\n'
        '  "ratios_en": ["Same ratios in English, or []"],\n'
        '  "so_what_vi": "2-3 crisp analytical sentences: is this actually BIG or SMALL relative to its denominator/system, what bottleneck or lag matters, and the core macro takeaway for Vietnam",\n'
        '  "so_what_en": "2-3 crisp analytical sentences in English",\n'
        '  "transmission_vi": ["Cause -> Channel -> VN Effect (note lag/magnitude)"],\n'
        '  "transmission_en": ["Cause -> Channel -> VN Effect"],\n'
        '  "transmission_chain": [{"label_vi": "Cụm ngắn 2-5 từ", "detail_vi": "1 dòng giải thích <= 16 từ", "label_en": "Short 2-5 word label", "detail_en": "1-line <= 16 words", "kind": "fact|inference"}],\n'
        '  "winners_vi": ["Specific beneficiary group + short mechanism"],\n'
        '  "winners_en": ["Specific beneficiary group + short mechanism"],\n'
        '  "losers_vi": ["Specific pressured group + short mechanism"],\n'
        '  "losers_en": ["Specific pressured group + short mechanism"],\n'
        '  "counter_vi": ["1-2 concrete caveats, low-base effects, limitations, or counter-arguments showing why impact may be smaller/slower than headline implies"],\n'
        '  "counter_en": ["Same caveats/counter-arguments in English"],\n'
        '  "watch_next_vi": ["1-2 specific metrics & timeframes to track next"],\n'
        '  "watch_next_en": ["Same metrics & timeframes in English"],\n'
        '  "falsifier_vi": ["1 concrete threshold/condition that would prove or disprove this thesis"],\n'
        '  "falsifier_en": ["Same threshold/condition in English"]\n'
        "}\n\n"
        "STRICT TRUTH & HONESTY RULES:\n"
        "- NEVER invent numbers, dates, interest rates, or quotes not present in PRIMARY_EVIDENCE or RELATED_ARTICLES.\n"
        "- All future watch_next timeframes MUST be strictly after CURRENT_DATE (never write past years or quarters).\n"
        "- NEVER drop estimate qualifiers ('ước', 'dự kiến', 'estimated', 'projected') from full-year or forecast figures.\n"
        "- Every number in ratios_vi/ratios_en MUST be computed solely from numbers explicitly present in the evidence text. Show the division clearly.\n"
        "- Avoid vague clichés like 'thúc đẩy tăng trưởng kinh tế' or 'hỗ trợ lĩnh vực ưu tiên' without explaining scale/mechanism.\n"
        "- Clearly separate observed facts (facts_*) from calculated ratios (ratios_*), analytical inference (transmission_*, winners_*, losers_*, counter_*), and future checkpoints (watch_next_*, falsifier_*).\n"
        "- Preserve exact financial terms (bps, CPI, GDP, PMI, USD/VND, Fed, OMO, tín phiếu, NƠXH).\n"
        "- For transmission_chain: return 3-4 steps. Mark steps stating directly reported events/numbers as kind='fact' (EVERY number in a fact step MUST appear verbatim in PRIMARY_EVIDENCE or RELATED_ARTICLES); mark analytical projections/impacts as kind='inference'.\n\n"
        f"HEADLINE (VI): {target_row.get('title_vi', '')}\n"
        f"HEADLINE (EN): {target_row.get('title_en', '')}\n"
        f"PRIMARY SOURCE: {primary_source}\n"
        f"EVIDENCE LEVEL: {evidence_used}\n\n"
        f"PRIMARY_EVIDENCE:\n{primary_evidence}\n\n"
        f"RELATED_ARTICLES (cross-check context from DB):\n{related_text}\n"
    )

    models_api = getattr(gemini_client, "models")
    parsed: dict[str, Any] | None = None
    last_err: Exception | None = None
    for attempt in range(3):
        try:
            resp = models_api.generate_content(
                model=chat_model,
                contents=prompt,
                config={"response_mime_type": "application/json"},
            )
            raw_text = _strip_json_fences(getattr(resp, "text", "") or "")
            obj = json.loads(raw_text)
            if isinstance(obj, list) and obj and isinstance(obj[0], dict):
                obj = obj[0]
            if not isinstance(obj, dict):
                raise ValueError("Deep analysis response must be a JSON object")
            parsed = obj
            break
        except Exception as exc:
            last_err = exc
            msg = str(exc)
            is_transient = any(tok in msg for tok in ("503", "UNAVAILABLE", "Expecting", "JSONDecodeError", "Unterminated"))
            if is_transient and attempt < 2:
                time.sleep(2.5 * (attempt + 1))
                continue
            raise

    if parsed is None:
        raise last_err or RuntimeError("Deep analysis failed")

    conf = str(parsed.get("confidence", "medium")).strip().lower()
    if conf not in ("low", "medium", "high"):
        conf = "medium"

    title_vi_out = _clean_text(str(parsed.get("title_vi") or ""))

    combined_source_text = "\n".join(
        [
            primary_evidence,
            related_text if related_text != "(None)" else "",
            str(target_row.get("title_vi") or ""),
            str(target_row.get("title_en") or ""),
        ]
    )
    validated_chain = validate_transmission_chain(
        parsed.get("transmission_chain"),
        combined_source_text,
        evidence_used,
    )

    return {
        "evidence_level": evidence_used,
        "confidence": conf,
        **({"title_vi": title_vi_out} if title_vi_out else {}),
        "facts_vi": _as_str_list(parsed.get("facts_vi")),
        "facts_en": _as_str_list(parsed.get("facts_en")),
        "so_what_vi": _clean_text(str(parsed.get("so_what_vi") or "")),
        "so_what_en": _clean_text(str(parsed.get("so_what_en") or "")),
        "transmission_vi": _as_str_list(parsed.get("transmission_vi")),
        "transmission_en": _as_str_list(parsed.get("transmission_en")),
        "transmission_chain": validated_chain,
        "winners_vi": _as_str_list(parsed.get("winners_vi")),
        "winners_en": _as_str_list(parsed.get("winners_en")),
        "losers_vi": _as_str_list(parsed.get("losers_vi")),
        "losers_en": _as_str_list(parsed.get("losers_en")),
        "watch_next_vi": _as_str_list(parsed.get("watch_next_vi")),
        "watch_next_en": _as_str_list(parsed.get("watch_next_en")),
        "deep_analysis": {
            "evidence_used": evidence_used,
            "source_chars": len(full_text) if evidence_used == "full_text" else sum(len(s) for s in rss_snippets),
            "related_sources": related_meta,
            "ratios_vi": _as_str_list(parsed.get("ratios_vi")),
            "ratios_en": _as_str_list(parsed.get("ratios_en")),
            "counter_vi": _as_str_list(parsed.get("counter_vi")),
            "counter_en": _as_str_list(parsed.get("counter_en")),
            "falsifier_vi": _as_str_list(parsed.get("falsifier_vi")),
            "falsifier_en": _as_str_list(parsed.get("falsifier_en")),
        },
    }
