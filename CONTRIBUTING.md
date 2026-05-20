# Contributing

This is a starter — opinionated and minimal on purpose. PRs that fit the spirit are welcome.

## What fits

- Adapters for other endpoints (Anthropic Messages, custom JSON shapes, gRPC).
- Adapters for other judge models (Mistral, Gemini, local Ollama).
- Better reporters (Markdown summary, Slack notification, GitHub PR comment).
- More example case categories (factuality, math, code generation, multi-turn).
- Tests.

## What doesn't fit

- A full eval framework. Use [DeepEval](https://github.com/confident-ai/deepeval), [Promptfoo](https://github.com/promptfoo/promptfoo), or [Inspect AI](https://inspect.ai-safety-institute.org.uk/) if you need one.
- A safety harness. PII redaction, toxicity scoring, jailbreak benchmark suites are out of scope.
- A test runner replacement. Don't reinvent vitest/jest here.

## Local setup

```bash
git clone https://github.com/Johan-73/llm-eval-starter
cd llm-eval-starter
npm install
cp cases.example.yml cases.yml
export OPENAI_API_KEY=sk-...
export CHAT_ENDPOINT_URL=https://your-api.example.com/chat
npm run run
npm test
```

## Commit style

Conventional Commits (`feat:`, `fix:`, `docs:`, `chore:`). Keep PRs small — one concept per PR.
