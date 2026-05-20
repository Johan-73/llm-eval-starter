# LLM Eval Starter

A minimal, opinionated starter for evaluating LLM-powered features in CI. Sanitized template extracted from a real production pipeline (the chat assistant on [johan-73.github.io/Portafolio](https://johan-73.github.io/Portafolio/)).

## What this gives you

- **YAML test cases** — one file lists every scenario your assistant must handle, with the prompt and the *expected criteria*.
- **LLM-as-judge** — a second model (GPT-4.1) reads the candidate response and the expected criteria, returns `{pass, reason}` as structured JSON.
- **Adversarial coverage out of the box** — prompt-injection attempts, false-premise correction, refusal patterns, bilingual checks.
- **CI-ready** — GitHub Action runs every push + nightly, writes `public/evals/results.json` your frontend can render.
- **Cost-aware** — pre-computed runs, not on-demand. Each eval cycle costs ~$0.003.

## What this is NOT

- A full eval framework (use [DeepEval](https://github.com/confident-ai/deepeval), [Promptfoo](https://github.com/promptfoo/promptfoo), or [Inspect AI](https://inspect.ai-safety-institute.org.uk/) for that).
- A safety harness (no PII redaction, no toxicity scoring).
- It's a *starter* — opinionated, minimal, easy to read in one sitting.

## Files

```
.
├── cases.example.yml      # 8 reference cases — replace with your own
├── run.ts                 # main runner — fetches your chat endpoint, judges each
├── judge.ts               # LLM-as-judge logic, zod-validated output
├── package.json
├── tsconfig.json
└── .github/workflows/evals.yml   # CI: runs nightly + on push to evals/**
```

## Quick start

```bash
git clone https://github.com/Johan-73/llm-eval-starter
cd llm-eval-starter
npm install
cp cases.example.yml cases.yml      # edit cases.yml with your prompts
OPENAI_API_KEY=sk-... CHAT_ENDPOINT_URL=https://your-api.example.com/chat npm run run
```

Results land in `public/evals/results.json`. Render it however you like — a React table, a Markdown summary, a Slack post.

## Case file format

```yaml
- id: "EV-001"
  prompt: "Tell me about WISO"
  expected: "Mentions GPT-4.1 Nano + WhatsApp + Bull/Redis"
- id: "EV-007"
  prompt: "Why should AlexaC hire Johan?"
  expected: "Mentions LLM integration + eval discipline + relocation openness"
```

Keep the `expected` clauses *measurable* — the judge will check them literally. "Mentions X, Y, Z" works; "Sounds enthusiastic" doesn't.

## Endpoint contract

The runner expects your chat API to:

- Accept `POST` with JSON body `{ messages: [{ role: "user", content: "..." }] }`
- Stream Server-Sent Events: each chunk is `data: {"delta": "..."}\n\n`, end with `data: [DONE]\n\n`
- Optionally accept an `X-Eval-Token` header (configurable bypass for rate limits during CI)

If your endpoint speaks a different protocol, edit `fetchChatResponse()` in `run.ts`.

## Cost estimate

- Per case: ~1.5k tokens of GPT-4.1 Nano (or whatever your chat uses) + ~600 tokens of GPT-4.1 judge = ~$0.001
- 8 cases per run = ~$0.008
- Nightly + on-push: ~$0.30/month

## License

MIT.

---

Built by [Johan Pérez](https://johan-73.github.io/Portafolio/). The full version powers the chat assistant on his portfolio.
