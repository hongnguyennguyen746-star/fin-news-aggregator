# Financial News Aggregator — Spike

Stage-1 verification Spike for pulling, deduplicating, clustering, scoring, and browsing global + Vietnamese financial news with live rubric tuning.

See [docs/design.md](docs/design.md) for the approved design.

## Quickstart (3 commands)

```powershell
# 1. Create venv & install dependencies
python -m venv .venv
.\.venv\Scripts\pip install -e ".[dev]"

# 2. Run zero-key heuristic Spike (last 72h)
.\.venv\Scripts\python -m src.main --no-llm --hours 72

# 3. Open output/report.html in your browser
start .\output\report.html
```

To enable Gemini free-tier multilingual clustering, 4-axis scoring, and bilingual EN/VI summaries: copy `.env.example` to `.env`, set `GEMINI_API_KEY`, and run `.\.venv\Scripts\python -m src.main --hours 72`.
