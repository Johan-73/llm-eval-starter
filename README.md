# LLM Eval Starter

A small but production-aware starter for evaluating LLM-powered chat features in CI. Sanitized from a real pipeline (the chat assistant on [johan-73.github.io/Portafolio](https://johan-73.github.io/Portafolio/)).

About **600 lines of TypeScript**. Easy to read in one sitting. Easy to extend.

## What you get out of the box

- **LLM-as-judge** with two backends (OpenAI `gpt-4.1` and Anthropic `claude-sonnet-4-5`). Switch via `JUDGE_PROVIDER` env.
- **Endpoint auto-detect** — handles SSE streaming, JSON responses, and plain-text endpoints. No assumption about your chat API shape.
- **Retry with exponential backoff** on 5xx + network errors. 4xx is not retried (won't fix itself).
- **Baseline diff / regression detection** — compare a run against a stored baseline JSON; surface regressions, recoveries, added/removed cases, latency drift. Optional `--fail-on-regression` for CI gating.
- **Multi-format reports** — `results.json` (canonical), `results.html` (visual), `results.md` (GitHub PR comments).
- **Pretty terminal output** — colored progress, per-case latency, retry counts, summary line.
- **CLI flags** — pick cases by ID prefix, override judge model, choose output paths.
- **Tests** — Vitest tests for the judge-output parser and the regression-diff logic.

## What this deliberately is NOT

- Not a full eval framework. Use [DeepEval](https://github.com/confident-ai/deepeval), [Promptfoo](https://github.com/promptfoo/promptfoo), or [Inspect AI](https://inspect.ai-safety-institute.org.uk/) if you need datasets-as-code, statistical analysis, fine-tuning evals, or a UI.
- Not a safety harness. No PII redaction, toxicity scoring, jailbreak benchmark suites.
- Not a test runner. Don't reinvent vitest/jest here.

It is opinionated, small, and easy to fork. That's the point.

## Comparison

| | This | DeepEval | Promptfoo | Inspect AI |
|---|---|---|---|---|
| Lines to read | ~600 | 10k+ | 30k+ | 50k+ |
| Judge backends | OpenAI + Anthropic | many | many | many |
| Endpoint adapter (SSE+JSON) | auto-detect | DIY | DIY | DIY |
| Baseline diff | built-in | via plugin | via plugin | yes |
| Stats / confidence intervals | no | yes | yes | yes |
| Datasets-as-code | no | yes | yes | yes |
| UI dashboard | HTML file only | yes | yes | yes |
| **Best for** | small teams shipping chat, who want every line readable | medium teams | medium teams | research / safety teams |

If you outgrow this starter, the migration to DeepEval / Promptfoo / Inspect AI is straightforward — your `cases.yml` translates directly.

## Files (~600 lines total)

```
.
├── cases.example.yml          # 8 cases across 6 patterns — copy to cases.yml
├── run.ts                     # entry point + orchestration (~180 lines)
├── judge.ts                   # OpenAI + Anthropic judge backends (~100 lines)
├── judge.test.ts              # vitest tests for parseJudgeOutput
├── diff.test.ts               # vitest tests for baseline diff
├── lib/
│   ├── chat-client.ts         # endpoint adapter + retry (~110 lines)
│   ├── cli.ts                 # tiny argv parser (~25 lines)
│   ├── report.ts              # JSON / HTML / Markdown writers (~120 lines)
│   └── diff.ts                # baseline regression detector (~75 lines)
├── .github/workflows/evals.yml  # nightly + on-push CI
└── README.md
```

## Quick start

```bash
git clone https://github.com/Johan-73/llm-eval-starter
cd llm-eval-starter
npm install
cp cases.example.yml cases.yml      # edit cases.yml with your prompts

# Run against your chat endpoint (OpenAI judge — the default)
OPENAI_API_KEY=sk-... \
CHAT_ENDPOINT_URL=https://your-api.example.com/chat \
npm run run

# Or use Claude as the judge
ANTHROPIC_API_KEY=sk-ant-... \
JUDGE_PROVIDER=anthropic \
CHAT_ENDPOINT_URL=https://your-api.example.com/chat \
npm run run

# Run just one case to debug
npm run run -- --filter EV-004 --html=none

# Use a different judge model
npm run run -- --judge gpt-4o-mini

# Regression mode — compare to stored baseline, fail CI if anything regressed
npm run run -- --baseline ./baseline.json --fail-on-regression

# Generate a Markdown report (for GitHub PR comments)
npm run run -- --md ./report.md
```

## Endpoint contract

Your chat API must:

- Accept `POST` with JSON body `{ messages: [{ role: "user", content: "..." }] }`
- Respond with ONE of:
  - **SSE stream** (`Content-Type: text/event-stream`) — chunks `data: {"delta": "..."}\n\n` ending with `data: [DONE]\n\n`
  - **JSON** (`Content-Type: application/json`) — look for `text` | `message` | `response` | `content` field, or whole object stringified
  - **Plain text**
- Optionally honor an `X-Eval-Token` header (rate-limit bypass for CI)

If your endpoint is different, edit `lib/chat-client.ts` (~110 lines, plain TypeScript).

## CLI flags

| Flag | Default | Purpose |
|---|---|---|
| `--cases <path>` | `./cases.yml` | YAML cases file |
| `--out <path>` | `./public/evals/results.json` | JSON output |
| `--html <path\|none>` | `./public/evals/results.html` | HTML report path, or `none` to skip |
| `--md <path>` | (none) | Markdown report path (for GitHub PR comments) |
| `--filter <id-prefix>` | (none) | Only run cases whose id starts with this |
| `--judge <model>` | `gpt-4.1` or `claude-sonnet-4-5` | Override judge model |
| `--baseline <path>` | (none) | Compare against a stored baseline `results.json` |
| `--fail-on-regression` | false | Exit code 2 if any case regressed (pass → fail) |
| `--cost-per-msg <number>` | `0.0008` | Estimated cost per chat call — used in reports |

## Environment variables

| Var | Required | Notes |
|---|---|---|
| `CHAT_ENDPOINT_URL` | yes | your chat API |
| `OPENAI_API_KEY` | one of | used when `JUDGE_PROVIDER=openai` (default) |
| `ANTHROPIC_API_KEY` | one of | used when `JUDGE_PROVIDER=anthropic`; auto-selected if only this key is set |
| `JUDGE_API_KEY` | optional | overrides provider-specific keys |
| `JUDGE_PROVIDER` | optional | `openai` (default) or `anthropic` |
| `EVAL_BYPASS_TOKEN` | optional | sent as `X-Eval-Token` header — useful when your chat endpoint enforces per-IP rate limits CI would trip |

## CI / GitHub Actions

The included workflow (`.github/workflows/evals.yml`) runs:
- on every push to `cases.yml` / `run.ts` / `judge.ts` / `lib/**`
- nightly at 06:00 UTC
- manually via "Run workflow"

It writes `results.json` and auto-commits it back to `main` with `[skip ci]`. Wire `OPENAI_API_KEY` (or `ANTHROPIC_API_KEY`), `CHAT_ENDPOINT_URL`, and `EVAL_BYPASS_TOKEN` as repo secrets.

For regression gating in PR builds, add a separate workflow that calls `--baseline ./main/results.json --fail-on-regression` against the main branch's committed baseline.

## Cost estimate

- Chat call (gpt-4.1-nano default in the reference impl): ~$0.001 per case
- Judge call (gpt-4.1): ~$0.002 per case
- **8 cases per run ≈ $0.024**
- Nightly + on-push (~30 runs/month): **~$0.75/month**

Anthropic judge (claude-sonnet-4-5) bumps the judge cost ~3× but you may prefer it for subtle criteria.

## Tests

```bash
npm test
```

Tests cover:
- `parseJudgeOutput` — code-fence stripping, malformed JSON, schema validation
- `diff()` — regressions, recoveries, added, removed, latency drift

## License

No formal license declared yet — this is a starter, code is provided as-is for reference and personal/commercial use. If you'd like a specific license added, open an issue.

---

Built by [Johan Pérez](https://johan-73.github.io/Portafolio/). The unsanitized version powers the chat assistant on his portfolio. PRs welcome — see [CONTRIBUTING.md](CONTRIBUTING.md).
