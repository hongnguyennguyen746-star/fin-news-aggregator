from __future__ import annotations

import re
import sys
import time

import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

from src.clean import extract_cited_outlet, shingle_jaccard
from src.models import Article, EventCluster, WeightsConfig


def _canonical_outlet_key(article: Article) -> str:
    raw = f"{article.source_id} {article.source_name}".lower()
    for token in (
        "bloomberg",
        "reuters",
        "financial times",
        "wall street journal",
        "nikkei",
        "cnbc",
        "marketwatch",
        "yahoo finance",
        "cafef",
        "vnexpress",
        "vneconomy",
        "vietstock",
        "baodautu",
        "saigontimes",
    ):
        if token in raw:
            if token == "financial times":
                return "ft"
            if token == "wall street journal":
                return "wsj"
            return token
    if article.source_id.lower() in ("ft", "wsj", "ap", "ap_business"):
        return "ap" if article.source_id.lower() == "ap_business" else article.source_id.lower()
    return article.source_id.lower()


def select_representative(articles: list[Article]) -> tuple[Article, list[Article]]:
    if not articles:
        raise ValueError("Cannot select representative from empty cluster")
    ranked = sorted(
        articles,
        key=lambda a: (
            a.paywall,
            a.tier,
            -a.numeric_token_count,
            a.via_google_news_rss,
            -len(a.summary),
        ),
    )
    return ranked[0], ranked[1:]


def count_independent_sources(
    articles: list[Article],
    rehash_threshold: float = 0.85,
) -> tuple[int, list[str], int]:
    ordered = sorted(
        articles,
        key=lambda a: (bool(a.cited_outlet), a.tier, a.paywall, a.via_google_news_rss),
    )
    seen_roots: set[str] = set()
    accepted_blobs: list[str] = []
    independent_names: list[str] = []
    rehash_count = 0

    for art in ordered:
        blob = f"{art.title} {art.summary}".strip()
        cited = art.cited_outlet or extract_cited_outlet(blob)
        root_key = cited.lower() if cited else _canonical_outlet_key(art)

        if root_key in seen_roots:
            rehash_count += 1
            continue

        if any(shingle_jaccard(blob, prev_blob, k=5) >= rehash_threshold for prev_blob in accepted_blobs):
            rehash_count += 1
            continue

        seen_roots.add(root_key)
        accepted_blobs.append(blob)
        # Label with the cited canonical source if the original itself wasn't pulled.
        label = art.source_name if not cited else cited.title()
        independent_names.append(label)

    return len(independent_names), independent_names, rehash_count


def _parse_retry_delay_sec(exc: Exception, default: float = 62.0) -> float:
    match = re.search(r"retryDelay['\"]?\s*[:=]\s*['\"]?(\d+(?:\.\d+)?)s", str(exc))
    if not match:
        match = re.search(r"retry in (\d+(?:\.\d+)?)s", str(exc), re.IGNORECASE)
    if match:
        return min(90.0, float(match.group(1)) + 2.0)
    return default


def _embed_with_gemini(
    texts: list[str],
    gemini_client: object,
    embed_model: str,
    batch_size: int = 32,
    rpm_item_budget: int = 90,
) -> np.ndarray:
    vectors: list[list[float]] = []
    models_api = getattr(gemini_client, "models")
    sent_in_window = 0
    window_start = time.monotonic()

    for i in range(0, len(texts), batch_size):
        chunk = texts[i : i + batch_size]
        if sent_in_window > 0 and sent_in_window + len(chunk) > rpm_item_budget:
            elapsed = time.monotonic() - window_start
            wait_sec = max(0.0, 62.0 - elapsed)
            if wait_sec > 0:
                print(
                    f"[info] Embedding rate-limit pacer: sent {sent_in_window} items, waiting {wait_sec:.0f}s...",
                    file=sys.stderr,
                )
                time.sleep(wait_sec)
            sent_in_window = 0
            window_start = time.monotonic()

        try:
            resp = models_api.embed_content(model=embed_model, contents=chunk)
        except Exception as exc:
            if "429" in str(exc) or "RESOURCE_EXHAUSTED" in str(exc):
                delay = _parse_retry_delay_sec(exc)
                print(f"[warn] Embedding 429; sleeping {delay:.0f}s and retrying chunk once...", file=sys.stderr)
                time.sleep(delay)
                sent_in_window = 0
                window_start = time.monotonic()
                resp = models_api.embed_content(model=embed_model, contents=chunk)
            else:
                raise

        sent_in_window += len(chunk)
        embeddings = getattr(resp, "embeddings", None)
        if not embeddings:
            raise ValueError("Gemini embed_content returned empty embeddings")
        for emb in embeddings:
            vals = getattr(emb, "values", None)
            if not vals:
                raise ValueError("Gemini embedding entry missing values")
            vectors.append(list(vals))
    arr = np.asarray(vectors, dtype=np.float32)
    norms = np.linalg.norm(arr, axis=1, keepdims=True)
    norms[norms == 0] = 1.0
    return arr / norms


def _build_vectors(
    articles: list[Article],
    gemini_client: object | None,
    embed_model: str,
) -> tuple[np.ndarray, str]:
    texts = [f"{a.title}. {a.summary[:300]}".strip() for a in articles]
    if gemini_client is not None:
        try:
            return _embed_with_gemini(texts, gemini_client, embed_model), "gemini_embed"
        except Exception as exc:
            print(f"[warn] Gemini embedding failed ({exc}); falling back to TF-IDF.", file=sys.stderr)

    vectorizer = TfidfVectorizer(ngram_range=(1, 2), sublinear_tf=True, min_df=1)
    dense = vectorizer.fit_transform(texts).toarray().astype(np.float32)
    norms = np.linalg.norm(dense, axis=1, keepdims=True)
    norms[norms == 0] = 1.0
    return dense / norms, "tfidf"


def _greedy_cluster_indices(vectors: np.ndarray, threshold: float) -> list[list[int]]:
    n = vectors.shape[0]
    if n == 0:
        return []
    sim_matrix = cosine_similarity(vectors)
    groups: list[list[int]] = []
    centroids: list[np.ndarray] = []

    for idx in range(n):
        best_group = -1
        best_sim = -1.0
        for g_idx, members in enumerate(groups):
            # Compare against centroid and seed to avoid unrelated transitive chains.
            centroid_sim = float(np.dot(vectors[idx], centroids[g_idx]))
            seed_sim = float(sim_matrix[idx, members[0]])
            score = max(centroid_sim, seed_sim)
            if score >= threshold and score > best_sim:
                best_sim = score
                best_group = g_idx
        if best_group == -1:
            groups.append([idx])
            centroids.append(vectors[idx].copy())
        else:
            groups[best_group].append(idx)
            mean_vec = vectors[groups[best_group]].mean(axis=0)
            norm = np.linalg.norm(mean_vec)
            centroids[best_group] = mean_vec / norm if norm > 0 else mean_vec
    return groups


def cluster_articles(
    articles: list[Article],
    weights: WeightsConfig,
    gemini_client: object | None = None,
    embed_model: str = "gemini-embedding-001",
) -> list[EventCluster]:
    if not articles:
        return []

    vectors, mode = _build_vectors(articles, gemini_client, embed_model)
    threshold = (
        weights.cluster_cosine_threshold_embed
        if mode == "gemini_embed"
        else weights.cluster_cosine_threshold_tfidf
    )
    groups = _greedy_cluster_indices(vectors, threshold)

    clusters: list[EventCluster] = []
    for idx, member_indices in enumerate(groups, start=1):
        members = [articles[i] for i in member_indices]
        primary, refs = select_representative(members)
        indep_count, indep_names, rehash_count = count_independent_sources(
            members, rehash_threshold=weights.rehash_similarity_threshold
        )
        clusters.append(
            EventCluster(
                cluster_id=f"c-{idx:03d}",
                articles=members,
                primary_article=primary,
                reference_sources=refs,
                best_tier=min(a.tier for a in members),
                independent_source_count=indep_count,
                independent_source_names=indep_names,
                rehash_count=rehash_count,
                clustering_mode=mode,
            )
        )
    return clusters
