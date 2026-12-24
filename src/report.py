from __future__ import annotations

import csv
import json
from dataclasses import asdict
from pathlib import Path
from typing import Any

from src.models import FeedHealth, ScoredCluster, WeightsConfig


def _safe_json_for_script(payload: Any) -> str:
    dumped = json.dumps(payload, ensure_ascii=False)
    return (
        dumped.replace("</", r"<\/")
        .replace("\u2028", r"\u2028")
        .replace("\u2029", r"\u2029")
    )


def _serialize_cluster(sc: ScoredCluster) -> dict[str, Any]:
    primary = sc.cluster.primary_article
    return {
        "cluster_id": sc.cluster.cluster_id,
        "bucket": sc.bucket,
        "event_type": sc.event_type,
        "storyline_key": sc.storyline_key,
        "trust_passed": sc.trust_passed,
        "trust_reason": sc.trust_reason,
        "scoring_mode": sc.scoring_mode,
        "clustering_mode": sc.cluster.clustering_mode,
        "best_tier": sc.cluster.best_tier,
        "independent_source_count": sc.cluster.independent_source_count,
        "independent_source_names": sc.cluster.independent_source_names,
        "rehash_count": sc.cluster.rehash_count,
        "impact_norm": sc.impact_norm,
        "consensus_norm": sc.consensus_norm,
        "vn_relevance_norm": sc.vn_relevance_norm,
        "novelty_norm": sc.novelty_norm,
        "total_score": sc.total_score,
        "title_en": sc.title_en,
        "title_vi": sc.title_vi,
        "bullets_en": sc.bullets_en,
        "bullets_vi": sc.bullets_vi,
        "vn_implication_en": sc.vn_implication_en,
        "vn_implication_vi": sc.vn_implication_vi,
        "reason_en": sc.reason_en,
        "reason_vi": sc.reason_vi,
        "primary": {
            "source_id": primary.source_id,
            "source_name": primary.source_name,
            "region": primary.region,
            "tier": primary.tier,
            "paywall": primary.paywall,
            "lang": primary.lang,
            "title": primary.title,
            "url": primary.url,
            "published_at": primary.published_at.isoformat() if primary.published_at else None,
            "timestamp_missing": primary.timestamp_missing,
            "via_google_news_rss": primary.via_google_news_rss,
        },
        "reference_sources": [
            {
                "source_name": ref.source_name,
                "tier": ref.tier,
                "paywall": ref.paywall,
                "url": ref.url,
                "title": ref.title,
                "cited_outlet": ref.cited_outlet,
                "via_google_news_rss": ref.via_google_news_rss,
            }
            for ref in sc.cluster.reference_sources
        ],
    }


def _write_csv(path: Path, rows: list[dict[str, Any]]) -> None:
    fieldnames = [
        "cluster_id",
        "bucket",
        "total_score",
        "event_type",
        "storyline_key",
        "best_tier",
        "trust_passed",
        "independent_source_count",
        "rehash_count",
        "impact_norm",
        "consensus_norm",
        "vn_relevance_norm",
        "novelty_norm",
        "primary_source",
        "primary_paywall",
        "primary_via_gnews",
        "primary_url",
        "title_en",
        "title_vi",
        "scoring_mode",
        "clustering_mode",
        "reason_en",
    ]
    with path.open("w", encoding="utf-8-sig", newline="") as fh:
        writer = csv.DictWriter(fh, fieldnames=fieldnames)
        writer.writeheader()
        for row in rows:
            primary = row["primary"]
            writer.writerow(
                {
                    "cluster_id": row["cluster_id"],
                    "bucket": row["bucket"],
                    "total_score": row["total_score"],
                    "event_type": row["event_type"],
                    "storyline_key": row["storyline_key"],
                    "best_tier": row["best_tier"],
                    "trust_passed": row["trust_passed"],
                    "independent_source_count": row["independent_source_count"],
                    "rehash_count": row["rehash_count"],
                    "impact_norm": row["impact_norm"],
                    "consensus_norm": row["consensus_norm"],
                    "vn_relevance_norm": row["vn_relevance_norm"],
                    "novelty_norm": row["novelty_norm"],
                    "primary_source": primary["source_name"],
                    "primary_paywall": primary["paywall"],
                    "primary_via_gnews": primary["via_google_news_rss"],
                    "primary_url": primary["url"],
                    "title_en": row["title_en"],
                    "title_vi": row["title_vi"],
                    "scoring_mode": row["scoring_mode"],
                    "clustering_mode": row["clustering_mode"],
                    "reason_en": row["reason_en"],
                }
            )


_HTML_TEMPLATE = """<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Financial News Aggregator — Spike Rubric Tuner</title>
  <style>
    :root {
      --bg: #f5f4f0;
      --surface: #ffffff;
      --ink: #16181d;
      --muted: #58606d;
      --line: #e2e0d8;
      --accent: #0f4c5c;
      --accent-soft: #e6f0f2;
      --good: #1f6f43;
      --good-bg: #e9f5ee;
      --warn: #8a5300;
      --warn-bg: #fff4e0;
      --bad: #9b2226;
      --bad-bg: #fdecec;
      --mono: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      --sans: "Inter", "Segoe UI", system-ui, -apple-system, sans-serif;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      background: var(--bg);
      color: var(--ink);
      font-family: var(--sans);
      line-height: 1.48;
      font-size: 14px;
    }
    .wrap { max-width: 1180px; margin: 0 auto; padding: 24px 20px 64px; }
    header {
      display: flex; flex-wrap: wrap; justify-content: space-between; align-items: flex-end;
      gap: 16px; border-bottom: 2px solid var(--ink); padding-bottom: 14px; margin-bottom: 20px;
    }
    h1 { margin: 0; font-size: 24px; letter-spacing: -0.02em; }
    .subtitle { margin: 4px 0 0; color: var(--muted); font-size: 13px; }
    .lang-toggle { display: inline-flex; border: 1px solid var(--line); background: var(--surface); border-radius: 6px; overflow: hidden; }
    .lang-toggle button {
      border: 0; background: transparent; padding: 6px 12px; cursor: pointer; font-weight: 600; color: var(--muted);
    }
    .lang-toggle button.active { background: var(--accent); color: #fff; }
    .stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; margin-bottom: 18px; }
    .stat { background: var(--surface); border: 1px solid var(--line); border-radius: 8px; padding: 12px 14px; }
    .stat .label { font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em; color: var(--muted); }
    .stat .val { font-size: 22px; font-weight: 700; margin-top: 2px; font-variant-numeric: tabular-nums; }
    .panel { background: var(--surface); border: 1px solid var(--line); border-radius: 8px; padding: 16px; margin-bottom: 18px; }
    .panel h2 { margin: 0 0 12px; font-size: 14px; text-transform: uppercase; letter-spacing: 0.05em; color: var(--accent); }
    .sliders { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 12px 20px; }
    .slider-row label { display: flex; justify-content: space-between; font-size: 12px; font-weight: 600; margin-bottom: 4px; }
    .slider-row input[type="range"] { width: 100%; accent-color: var(--accent); }
    .controls-bar { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 10px; margin-bottom: 14px; }
    .tabs { display: flex; flex-wrap: wrap; gap: 8px; }
    .tab {
      border: 1px solid var(--line); background: var(--surface); color: var(--ink);
      border-radius: 999px; padding: 6px 14px; font-weight: 600; font-size: 13px; cursor: pointer;
    }
    .tab.active { background: var(--ink); color: #fff; border-color: var(--ink); }
    .search-box { padding: 6px 10px; border: 1px solid var(--line); border-radius: 6px; min-width: 220px; background: var(--surface); }
    .cards { display: grid; gap: 12px; }
    .card { background: var(--surface); border: 1px solid var(--line); border-radius: 8px; padding: 14px 16px; }
    .card-top { display: flex; justify-content: space-between; gap: 12px; align-items: flex-start; }
    .score-pill {
      min-width: 58px; text-align: center; padding: 6px 8px; border-radius: 6px;
      font-weight: 800; font-size: 18px; font-variant-numeric: tabular-nums;
      background: var(--accent-soft); color: var(--accent);
    }
    .score-pill.daily { background: var(--good-bg); color: var(--good); }
    .score-pill.timeline { background: var(--warn-bg); color: var(--warn); }
    .score-pill.out { background: var(--bad-bg); color: var(--bad); }
    .headline { margin: 0 0 4px; font-size: 16px; font-weight: 700; }
    .headline a { color: inherit; text-decoration: none; }
    .headline a:hover { text-decoration: underline; color: var(--accent); }
    .headline-alt { margin: 0 0 6px; font-size: 13px; color: var(--muted); }
    .badges { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 8px; }
    .badge {
      display: inline-block; font-size: 11px; font-weight: 600; padding: 2px 8px; border-radius: 4px;
      background: #efede7; color: #393d45;
    }
    .badge.tier0 { background: #dceef5; color: #0b4f6c; }
    .badge.tier1 { background: #e3e8fb; color: #263f8c; }
    .badge.gnews { background: var(--warn-bg); color: var(--warn); }
    .badge.cap { background: var(--bad-bg); color: var(--bad); }
    .bullets { margin: 6px 0; padding-left: 18px; color: #2d323b; }
    .axes { display: grid; grid-template-columns: repeat(4, minmax(100px, 1fr)); gap: 8px; margin-top: 8px; font-family: var(--mono); font-size: 11px; }
    .axis-box { background: #f8f7f3; border: 1px solid var(--line); border-radius: 4px; padding: 4px 8px; }
    .reason { margin: 8px 0 0; font-size: 12px; color: var(--muted); }
    .refs { margin: 8px 0 0; font-size: 12px; color: var(--muted); }
    .refs a { color: var(--accent); margin-right: 10px; }
    details summary { cursor: pointer; font-weight: 700; color: var(--accent); }
    table { width: 100%; border-collapse: collapse; font-size: 12px; margin-top: 10px; }
    th, td { text-align: left; padding: 6px 8px; border-bottom: 1px solid var(--line); }
    th { font-size: 11px; text-transform: uppercase; color: var(--muted); }
    .status-ok { color: var(--good); font-weight: 700; }
    .status-ok_fallback { color: var(--warn); font-weight: 700; }
    .status-blocked, .status-dead { color: var(--bad); font-weight: 700; }
    .empty-msg { text-align: center; color: var(--muted); padding: 32px; background: var(--surface); border: 1px dashed var(--line); border-radius: 8px; }
    .reset-btn { border: 1px solid var(--line); background: var(--surface); border-radius: 6px; padding: 5px 10px; font-size: 12px; cursor: pointer; }
  </style>
</head>
<body>
  <div class="wrap">
    <header>
      <div>
        <h1>Financial News Aggregator — Spike Rubric Tuner</h1>
        <p class="subtitle" id="meta-line">Loading run metadata…</p>
      </div>
      <div class="lang-toggle" role="group" aria-label="Language">
        <button data-lang="en" class="active">EN</button>
        <button data-lang="vi">VI</button>
        <button data-lang="both">EN + VI</button>
      </div>
    </header>

    <section class="stats" id="stats"></section>

    <section class="panel">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
        <h2 style="margin:0;">Live Rubric Weights &amp; Thresholds</h2>
        <button class="reset-btn" id="reset-weights">Reset defaults</button>
      </div>
      <div class="sliders">
        <div class="slider-row">
          <label><span>Impact (Quantitative / Policy)</span><span id="val-w-impact">35</span></label>
          <input type="range" id="w-impact" min="0" max="100" value="35">
        </div>
        <div class="slider-row">
          <label><span>Consensus (Independent Sources)</span><span id="val-w-consensus">20</span></label>
          <input type="range" id="w-consensus" min="0" max="100" value="20">
        </div>
        <div class="slider-row">
          <label><span>VN Relevance / Core Macro</span><span id="val-w-vn">25</span></label>
          <input type="range" id="w-vn" min="0" max="100" value="25">
        </div>
        <div class="slider-row">
          <label><span>Novelty / Storyline Delta</span><span id="val-w-novelty">20</span></label>
          <input type="range" id="w-novelty" min="0" max="100" value="20">
        </div>
        <div class="slider-row">
          <label><span>Daily Feed Threshold</span><span id="val-t-daily">70</span></label>
          <input type="range" id="t-daily" min="30" max="95" value="70">
        </div>
        <div class="slider-row">
          <label><span>Timeline Threshold</span><span id="val-t-timeline">45</span></label>
          <input type="range" id="t-timeline" min="10" max="80" value="45">
        </div>
        <div class="slider-row">
          <label><span>Watchlist Threshold (1-src T2)</span><span id="val-t-watchlist">65</span></label>
          <input type="range" id="t-watchlist" min="30" max="95" value="65">
        </div>
      </div>
    </section>

    <div class="controls-bar">
      <div class="tabs" id="tabs">
        <button class="tab active" data-bucket="daily_feed">Daily Feed</button>
        <button class="tab" data-bucket="watchlist">Single-Source Watchlist</button>
        <button class="tab" data-bucket="timeline_only">Timeline Only</button>
        <button class="tab" data-bucket="perspective">Perspective</button>
        <button class="tab" data-bucket="filtered_out">Filtered Out</button>
      </div>
      <input class="search-box" id="search" type="search" placeholder="Filter headline, source, storyline…">
    </div>

    <main class="cards" id="cards"></main>

    <section class="panel" style="margin-top:24px;">
      <details open>
        <summary>Source Feed Health (direct vs. via Google News RSS)</summary>
        <table>
          <thead>
            <tr>
              <th>Source</th><th>Region</th><th>Tier</th><th>Paywall</th>
              <th>Transport</th><th>Status</th><th>HTTP</th><th>Raw</th><th>Kept (72h)</th><th>Notes</th>
            </tr>
          </thead>
          <tbody id="health-body"></tbody>
        </table>
      </details>
    </section>
  </div>

  <script id="spike-data" type="application/json">__PAYLOAD__</script>
  <script>
    (function () {
      const payload = JSON.parse(document.getElementById("spike-data").textContent);
      const defaults = payload.defaults;
      let state = {
        lang: defaults.default_lang || "en",
        bucket: "daily_feed",
        query: "",
        wImpact: defaults.impact,
        wConsensus: defaults.consensus,
        wVn: defaults.vn_relevance,
        wNovelty: defaults.novelty,
        tDaily: defaults.daily_threshold,
        tTimeline: defaults.timeline_threshold,
        tWatchlist: defaults.watchlist_threshold,
      };

      const el = (tag, cls, text) => {
        const node = document.createElement(tag);
        if (cls) node.className = cls;
        if (text !== undefined && text !== null) node.textContent = String(text);
        return node;
      };

      const meta = payload.meta || {};
      document.getElementById("meta-line").textContent =
        "Window: " + (meta.hours || 72) + "h | Mode: " + (meta.mode || "heuristic") +
        " | Clustering: " + (meta.clustering_mode || "tfidf") +
        " | Raw: " + (meta.raw_articles || 0) +
        " | In-scope: " + (meta.in_scope_articles || 0) +
        " | Clusters: " + payload.clusters.length;

      function recalc(item) {
        const sumW = state.wImpact + state.wConsensus + state.wVn + state.wNovelty;
        const score = sumW <= 0 ? 0 : (
          item.impact_norm * state.wImpact +
          item.consensus_norm * state.wConsensus +
          item.vn_relevance_norm * state.wVn +
          item.novelty_norm * state.wNovelty
        ) / sumW;
        const total = Math.round(score * 10) / 10;
        let bucket = "filtered_out";
        if (item.event_type !== "noise") {
          if (!item.trust_passed) {
            if (item.event_type === "hard_event" && item.best_tier >= 2 && total >= state.tWatchlist) {
              bucket = "watchlist";
            }
          } else if (item.event_type === "perspective") {
            if (item.best_tier <= 1 && total >= state.tTimeline) bucket = "perspective";
          } else if (total >= state.tDaily) {
            bucket = "daily_feed";
          } else if (total >= state.tTimeline && item.storyline_key) {
            bucket = "timeline_only";
          }
        }
        return { total, bucket };
      }

      function renderHealth() {
        const tbody = document.getElementById("health-body");
        tbody.replaceChildren();
        for (const h of payload.health) {
          const tr = el("tr");
          tr.appendChild(el("td", "", h.source_name));
          tr.appendChild(el("td", "", h.region.toUpperCase()));
          tr.appendChild(el("td", "", "T" + h.tier));
          tr.appendChild(el("td", "", h.paywall ? "Paywall" : "Free"));
          tr.appendChild(el("td", "", h.via_google_news_rss ? "via Google News RSS" : "Direct RSS"));
          tr.appendChild(el("td", "status-" + h.status, h.status));
          tr.appendChild(el("td", "", h.http_status == null ? "-" : h.http_status));
          tr.appendChild(el("td", "", h.item_count_raw));
          tr.appendChild(el("td", "", h.item_count_kept));
          tr.appendChild(el("td", "", h.error || ""));
          tbody.appendChild(tr);
        }
      }

      function render() {
        const computed = payload.clusters.map((item) => ({ item, calc: recalc(item) }));
        computed.sort((a, b) => b.calc.total - a.calc.total);

        const counts = { daily_feed: 0, watchlist: 0, timeline_only: 0, perspective: 0, filtered_out: 0 };
        for (const row of computed) counts[row.calc.bucket] += 1;

        const stats = document.getElementById("stats");
        stats.replaceChildren();
        const cardsData = [
          ["Daily Feed", counts.daily_feed],
          ["Watchlist (1-src T2)", counts.watchlist],
          ["Timeline Only", counts.timeline_only],
          ["Perspective", counts.perspective],
          ["Filtered Out", counts.filtered_out],
          ["Soft Cap", defaults.soft_daily_cap],
        ];
        for (const [label, val] of cardsData) {
          const box = el("div", "stat");
          box.appendChild(el("div", "label", label));
          box.appendChild(el("div", "val", val));
          stats.appendChild(box);
        }

        const labelMap = {
          daily_feed: "Daily Feed",
          watchlist: "Single-Source Watchlist",
          timeline_only: "Timeline Only",
          perspective: "Perspective",
          filtered_out: "Filtered Out",
        };
        document.querySelectorAll(".tab").forEach((btn) => {
          const key = btn.dataset.bucket;
          btn.textContent = labelMap[key] + " (" + counts[key] + ")";
          btn.classList.toggle("active", key === state.bucket);
        });

        const q = state.query.trim().toLowerCase();
        const visible = computed.filter(({ item }) => {
          if (q) {
            const hay = [
              item.title_en, item.title_vi, item.storyline_key,
              item.primary.source_name, item.reason_en, item.reason_vi,
            ].join(" ").toLowerCase();
            if (!hay.includes(q)) return false;
          }
          return true;
        }).filter(({ calc }) => calc.bucket === state.bucket);

        const container = document.getElementById("cards");
        container.replaceChildren();
        if (visible.length === 0) {
          container.appendChild(el("div", "empty-msg", "No clusters in this bucket under current weights/thresholds."));
          return;
        }

        visible.forEach(({ item, calc }, idx) => {
          const card = el("article", "card");
          const top = el("div", "card-top");
          const left = el("div");

          const h = el("h3", "headline");
          const link = el("a", "", state.lang === "vi" ? item.title_vi : item.title_en);
          link.href = item.primary.url;
          link.target = "_blank";
          link.rel = "noopener noreferrer";
          h.appendChild(link);
          left.appendChild(h);

          if (state.lang === "both" && item.title_vi && item.title_vi !== item.title_en) {
            left.appendChild(el("p", "headline-alt", item.title_vi));
          }

          const badges = el("div", "badges");
          badges.appendChild(el("span", "badge tier" + item.best_tier, "Best Tier T" + item.best_tier));
          badges.appendChild(el("span", "badge", item.primary.source_name + (item.primary.paywall ? " (Paywall)" : " (Free)")));
          badges.appendChild(el("span", "badge", item.independent_source_count + " independent"));
          if (item.rehash_count > 0) badges.appendChild(el("span", "badge", item.rehash_count + " rehash collapsed"));
          if (item.primary.via_google_news_rss) badges.appendChild(el("span", "badge gnews", "via Google News RSS"));
          if (item.storyline_key) badges.appendChild(el("span", "badge", "#" + item.storyline_key));
          badges.appendChild(el("span", "badge", item.event_type));
          if (calc.bucket === "daily_feed" && idx >= defaults.soft_daily_cap) {
            badges.appendChild(el("span", "badge cap", "Over soft cap (" + defaults.soft_daily_cap + ")"));
          }
          left.appendChild(badges);

          const pillCls = calc.bucket === "daily_feed" ? "daily" : ((calc.bucket === "timeline_only" || calc.bucket === "watchlist") ? "timeline" : (calc.bucket === "filtered_out" ? "out" : ""));
          const pill = el("div", "score-pill " + pillCls, calc.total.toFixed(1));
          top.appendChild(left);
          top.appendChild(pill);
          card.appendChild(top);

          const bullets = state.lang === "vi" && item.bullets_vi.length ? item.bullets_vi : item.bullets_en;
          if (bullets && bullets.length) {
            const ul = el("ul", "bullets");
            for (const b of bullets) ul.appendChild(el("li", "", b));
            card.appendChild(ul);
          }

          const imp = state.lang === "vi" ? item.vn_implication_vi : item.vn_implication_en;
          if (imp) card.appendChild(el("p", "reason", "VN impact: " + imp));

          const axes = el("div", "axes");
          axes.appendChild(el("div", "axis-box", "Impact: " + item.impact_norm));
          axes.appendChild(el("div", "axis-box", "Consensus: " + item.consensus_norm));
          axes.appendChild(el("div", "axis-box", "VN Rel: " + item.vn_relevance_norm));
          axes.appendChild(el("div", "axis-box", "Novelty: " + item.novelty_norm));
          card.appendChild(axes);

          card.appendChild(el("p", "reason", "Why: " + (state.lang === "vi" ? item.reason_vi : item.reason_en)));

          if (item.reference_sources && item.reference_sources.length) {
            const refs = el("div", "refs");
            refs.appendChild(el("span", "", "Sources / Đối chiếu: "));
            for (const r of item.reference_sources) {
              const a = el("a", "", r.source_name + " (T" + r.tier + (r.paywall ? ", paywall" : "") + ")");
              a.href = r.url;
              a.target = "_blank";
              a.rel = "noopener noreferrer";
              refs.appendChild(a);
            }
            card.appendChild(refs);
          }

          container.appendChild(card);
        });
      }

      const bindings = [
        ["w-impact", "wImpact"],
        ["w-consensus", "wConsensus"],
        ["w-vn", "wVn"],
        ["w-novelty", "wNovelty"],
        ["t-daily", "tDaily"],
        ["t-timeline", "tTimeline"],
        ["t-watchlist", "tWatchlist"],
      ];
      function syncSliders() {
        for (const [id, key] of bindings) {
          const input = document.getElementById(id);
          input.value = state[key];
          document.getElementById("val-" + id).textContent = state[key];
        }
      }
      for (const [id, key] of bindings) {
        document.getElementById(id).addEventListener("input", (e) => {
          state[key] = Number(e.target.value);
          document.getElementById("val-" + id).textContent = state[key];
          render();
        });
      }
      document.getElementById("reset-weights").addEventListener("click", () => {
        state.wImpact = defaults.impact;
        state.wConsensus = defaults.consensus;
        state.wVn = defaults.vn_relevance;
        state.wNovelty = defaults.novelty;
        state.tDaily = defaults.daily_threshold;
        state.tTimeline = defaults.timeline_threshold;
        state.tWatchlist = defaults.watchlist_threshold;
        syncSliders();
        render();
      });
      document.querySelectorAll(".tab").forEach((btn) => {
        btn.addEventListener("click", () => {
          state.bucket = btn.dataset.bucket;
          render();
        });
      });
      document.querySelectorAll(".lang-toggle button").forEach((btn) => {
        btn.addEventListener("click", () => {
          state.lang = btn.dataset.lang;
          document.querySelectorAll(".lang-toggle button").forEach((b) => b.classList.toggle("active", b === btn));
          render();
        });
      });
      document.getElementById("search").addEventListener("input", (e) => {
        state.query = e.target.value;
        render();
      });

      syncSliders();
      renderHealth();
      render();
    })();
  </script>
</body>
</html>
"""


def write_outputs(
    out_dir: Path,
    scored: list[ScoredCluster],
    health: list[FeedHealth],
    weights: WeightsConfig,
    run_meta: dict[str, Any],
) -> dict[str, Path]:
    out_dir.mkdir(parents=True, exist_ok=True)
    serialized = [_serialize_cluster(sc) for sc in scored]
    health_rows = [asdict(h) for h in health]

    clusters_json = out_dir / "clusters.json"
    clusters_json.write_text(json.dumps(serialized, ensure_ascii=False, indent=2), encoding="utf-8")

    clusters_csv = out_dir / "clusters.csv"
    _write_csv(clusters_csv, serialized)

    feed_health_json = out_dir / "feed_health.json"
    feed_health_json.write_text(json.dumps(health_rows, ensure_ascii=False, indent=2), encoding="utf-8")

    payload = {
        "meta": run_meta,
        "defaults": {
            "impact": weights.impact,
            "consensus": weights.consensus,
            "vn_relevance": weights.vn_relevance,
            "novelty": weights.novelty,
            "daily_threshold": weights.daily_threshold,
            "timeline_threshold": weights.timeline_threshold,
            "watchlist_threshold": weights.watchlist_threshold,
            "soft_daily_cap": weights.soft_daily_cap,
            "default_lang": weights.default_lang,
        },
        "health": health_rows,
        "clusters": serialized,
    }
    html_text = _HTML_TEMPLATE.replace("__PAYLOAD__", _safe_json_for_script(payload))
    report_html = out_dir / "report.html"
    report_html.write_text(html_text, encoding="utf-8")

    return {
        "report_html": report_html,
        "clusters_json": clusters_json,
        "clusters_csv": clusters_csv,
        "feed_health_json": feed_health_json,
    }
