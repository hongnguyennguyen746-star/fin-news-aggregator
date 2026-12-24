from __future__ import annotations

import argparse
import os
import sys
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

from dotenv import load_dotenv

from src.clean import clean_and_dedupe_urls
from src.cluster import cluster_articles
from src.fetch import fetch_all_sources
from src.models import load_sources, load_weights
from src.report import write_outputs
from src.score import score_clusters


def _init_gemini_client(no_llm: bool) -> tuple[object | None, str, str]:
    chat_model = os.getenv("GEMINI_CHAT_MODEL", "gemini-3.5-flash-lite").strip() or "gemini-3.5-flash-lite"
    embed_model = os.getenv("GEMINI_EMBED_MODEL", "gemini-embedding-001").strip() or "gemini-embedding-001"
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if no_llm or not api_key:
        return None, chat_model, embed_model
    try:
        from google import genai

        return genai.Client(api_key=api_key), chat_model, embed_model
    except Exception as exc:
        print(f"[warn] Could not initialize Gemini client ({exc}); falling back to heuristic mode.", file=sys.stderr)
        return None, chat_model, embed_model


def main(argv: list[str] | None = None) -> int:
    load_dotenv()
    parser = argparse.ArgumentParser(description="Financial News Aggregator — Spike Pipeline")
    parser.add_argument("--no-llm", action="store_true", help="Force TF-IDF + heuristic mode (no Gemini calls)")
    parser.add_argument("--hours", type=int, default=72, help="Lookback window in hours (default: 72)")
    parser.add_argument("--limit", type=int, default=0, help="Cap kept articles before clustering (0 = unlimited)")
    parser.add_argument("--out", type=Path, default=Path("output"), help="Output directory")
    parser.add_argument("--sources", type=Path, default=Path("config/sources.yaml"), help="Sources YAML path")
    parser.add_argument("--weights", type=Path, default=Path("config/weights.yaml"), help="Weights YAML path")
    parser.add_argument("--batch-size", type=int, default=8, help="Clusters per Gemini scoring request (default: 8)")
    parser.add_argument("--max-gemini", type=int, default=60, help="Max eligible clusters sent to Gemini (default: 60)")
    args = parser.parse_args(argv)

    sources = load_sources(args.sources)
    weights = load_weights(args.weights)
    gemini_client, chat_model, embed_model = _init_gemini_client(args.no_llm)

    mode_label = "gemini" if gemini_client is not None else "heuristic"
    print(f"[1/5] Fetching {len(sources)} sources (window: {args.hours}h, mode: {mode_label})...")
    raw_articles, health = fetch_all_sources(
        sources,
        hours=args.hours,
        max_items_per_source=weights.max_items_per_source,
    )

    print(f"[2/5] Cleaning & scope filtering {len(raw_articles)} articles...")
    kept, dropped = clean_and_dedupe_urls(raw_articles, weights)
    if args.limit and args.limit > 0:
        kept = kept[: args.limit]

    print(f"[3/5] Clustering {len(kept)} in-scope articles ({len(dropped)} dropped out-of-scope)...")
    clusters = cluster_articles(kept, weights, gemini_client=gemini_client, embed_model=embed_model)
    clustering_mode = clusters[0].clustering_mode if clusters else "tfidf"

    print(f"[4/5] Scoring {len(clusters)} event clusters...")
    scored = score_clusters(
        clusters,
        weights,
        gemini_client=gemini_client,
        chat_model=chat_model,
        batch_size=args.batch_size,
        max_gemini_clusters=args.max_gemini,
    )
    gemini_scored_count = sum(1 for sc in scored if sc.scoring_mode == "gemini")

    run_meta = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "hours": args.hours,
        "mode": mode_label,
        "chat_model": chat_model if gemini_client is not None else "",
        "embed_model": embed_model if gemini_client is not None else "",
        "gemini_scored_clusters": gemini_scored_count,
        "clustering_mode": clustering_mode,
        "sources_total": len(sources),
        "raw_articles": len(raw_articles),
        "in_scope_articles": len(kept),
        "dropped_out_of_scope": len(dropped),
        "clusters_total": len(scored),
    }

    print(f"[5/5] Writing outputs to {args.out}...")
    paths = write_outputs(args.out, scored, health, weights, run_meta)

    health_counts = Counter(h.status for h in health)
    bucket_counts = Counter(sc.bucket for sc in scored)
    print("\n--- Feed Health ---")
    for status, cnt in sorted(health_counts.items()):
        print(f"  {status:12s}: {cnt}")
    print("\n--- Cluster Buckets ---")
    for bucket in ("daily_feed", "watchlist", "timeline_only", "perspective", "filtered_out"):
        print(f"  {bucket:14s}: {bucket_counts.get(bucket, 0)}")
    print("\n--- Outputs ---")
    for key, path in paths.items():
        print(f"  {key:16s}: {path.resolve()}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
