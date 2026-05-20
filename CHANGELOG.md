# Changelog

## 0.2.0 — 2026-05-20

**Adds production-aware features and restructures the code.**

- **Multi-provider judge.** OpenAI (`gpt-4.1`) and Anthropic (`claude-sonnet-4-5`) supported. Pick via `JUDGE_PROVIDER` env var. Anthropic uses native `fetch` (no SDK dep added).
- **Endpoint auto-detect.** Runner now handles SSE streaming, JSON responses, and plain-text endpoints. Reads `Content-Type` and adapts.
- **Retry with exponential backoff.** 5xx and network errors retry up to 3 times (500ms, 1s, 2s). 4xx is not retried (won't fix itself). Per-case `attempts` count is recorded in the JSON.
- **Baseline diff / regression detection.** `--baseline path` compares a run against a stored baseline; surfaces regressions, recoveries, added, removed, latency drift. `--fail-on-regression` exits 2 if anything regressed — useful as a CI gate.
- **Multi-format reports.** JSON (canonical), HTML (visual, viewable in browser), Markdown (GitHub PR comments).
- **Code restructure.** Split into `lib/` modules — `chat-client.ts`, `cli.ts`, `report.ts`, `diff.ts`. Each module is small and independently testable. ~600 LOC total.
- **Tests.** Vitest tests for `parseJudgeOutput` (code-fence stripping, schema validation) and `diff()` (regressions, recoveries, latency drift).
- **CLI flags.** `--cases`, `--out`, `--html`, `--md`, `--filter`, `--judge`, `--baseline`, `--fail-on-regression`, `--cost-per-msg`. Parser is hand-rolled (~25 lines) to avoid a dependency.
- **Pretty terminal output.** Colored ANSI progress per case, retry-count annotation, summary line.
- **Bigger `cases.example.yml`.** 8 cases across 6 patterns with inline comments.
- **No license file** — README is explicit that no formal license is declared; users are invited to open an issue if they need one.

## 0.1.0 — 2026-05-20

- Initial release. Single OpenAI judge, SSE-only endpoint, no CLI flags, 5 example cases.
