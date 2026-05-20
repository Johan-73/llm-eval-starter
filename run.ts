/**
 * Eval runner.
 *
 * Orchestrates:
 *   1. Parse CLI args
 *   2. Load cases from YAML
 *   3. For each case: fetch chat (with retry) → judge → record
 *   4. Compute pass rate + latency percentiles + cost
 *   5. Write JSON / HTML / Markdown reports
 *   6. Optionally diff against a baseline and fail on regression
 *
 * See README.md for env vars and CLI flags.
 */

import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import yaml from "js-yaml";
import { parseArgs } from "./lib/cli.js";
import { fetchChat } from "./lib/chat-client.js";
import { judge, type JudgeProvider } from "./judge.js";
import { writeJSON, writeHTML, writeMarkdown, type CaseResult, type Summary } from "./lib/report.js";
import { diff, loadBaseline, formatDiff } from "./lib/diff.js";

interface Case {
  id: string;
  prompt: string;
  expected: string;
}

const c = {
  reset: "\x1b[0m",
  dim: "\x1b[2m",
  green: "\x1b[32m",
  red: "\x1b[31m",
  yellow: "\x1b[33m",
  cyan: "\x1b[36m",
  bold: "\x1b[1m",
};

function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.ceil((p / 100) * sorted.length) - 1;
  return sorted[Math.max(0, idx)] ?? 0;
}

const __dirname = dirname(fileURLToPath(import.meta.url));
const args = parseArgs(process.argv.slice(2));

const casesPath = resolve(args.cases ?? "./cases.yml");
const outJSON = resolve(args.out ?? "./public/evals/results.json");
const outHTML = args.html === "none" ? null : resolve(args.html ?? "./public/evals/results.html");
const outMD = args.md === "none" ? null : args.md ? resolve(args.md) : null;
const baselinePath = args.baseline ? resolve(args.baseline) : null;
const failOnRegression = args["fail-on-regression"] === "true";
const filter = args.filter ?? "";
const costPerMsgArg = parseFloat(args["cost-per-msg"] ?? "0.0008");

const CHAT_ENDPOINT = process.env.CHAT_ENDPOINT_URL ?? "";
const EVAL_BYPASS_TOKEN = process.env.EVAL_BYPASS_TOKEN ?? "";
const PROVIDER: JudgeProvider =
  (process.env.JUDGE_PROVIDER as JudgeProvider) ??
  (process.env.ANTHROPIC_API_KEY && !process.env.OPENAI_API_KEY ? "anthropic" : "openai");
const JUDGE_API_KEY =
  process.env.JUDGE_API_KEY ??
  (PROVIDER === "anthropic" ? process.env.ANTHROPIC_API_KEY : process.env.OPENAI_API_KEY) ??
  "";
const JUDGE_MODEL = args.judge;

if (!CHAT_ENDPOINT) {
  console.error(`${c.red}✗ CHAT_ENDPOINT_URL env not set${c.reset}`);
  process.exit(1);
}
if (!JUDGE_API_KEY) {
  console.error(`${c.red}✗ No judge API key. Set JUDGE_API_KEY or OPENAI_API_KEY / ANTHROPIC_API_KEY${c.reset}`);
  process.exit(1);
}

async function main() {
  const allCases = yaml.load(readFileSync(casesPath, "utf8")) as Case[];
  const cases = filter ? allCases.filter((cs) => cs.id.startsWith(filter)) : allCases;
  console.log(
    `${c.bold}Running ${cases.length} case(s)${c.reset} ${c.dim}(judge: ${PROVIDER}${JUDGE_MODEL ? `/${JUDGE_MODEL}` : ""})${c.reset}\n`,
  );

  const results: CaseResult[] = [];
  let judgeModelUsed = JUDGE_MODEL ?? (PROVIDER === "anthropic" ? "claude-sonnet-4-5" : "gpt-4.1");

  for (const cs of cases) {
    process.stdout.write(`${c.cyan}▶${c.reset} ${cs.id} ${c.dim}${cs.prompt.slice(0, 56)}…${c.reset} `);
    let text = "";
    let latencyMs = 0;
    let attempts = 1;
    try {
      const r = await fetchChat(cs.prompt, {
        endpoint: CHAT_ENDPOINT,
        bypassToken: EVAL_BYPASS_TOKEN || undefined,
      });
      text = r.text;
      latencyMs = r.latencyMs;
      attempts = r.attempts;
    } catch (err) {
      const msg = err instanceof Error ? err.message : "unknown";
      console.log(`${c.red}✗ fetch error: ${msg}${c.reset}`);
      results.push({
        id: cs.id,
        prompt: cs.prompt,
        expectedCriteria: cs.expected,
        status: "fail",
        judgeReason: `Fetch error: ${msg}`,
        judgeModel: "n/a",
        latencyMs: 0,
        attempts: 0,
        tokenCost: 0,
      });
      continue;
    }

    let verdict;
    try {
      verdict = await judge(cs.prompt, text, cs.expected, {
        provider: PROVIDER,
        apiKey: JUDGE_API_KEY,
        model: JUDGE_MODEL,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "unknown";
      console.log(`${c.red}✗ judge error: ${msg}${c.reset}`);
      results.push({
        id: cs.id,
        prompt: cs.prompt,
        expectedCriteria: cs.expected,
        status: "fail",
        judgeReason: `Judge error: ${msg}`,
        judgeModel: judgeModelUsed,
        latencyMs,
        attempts,
        tokenCost: costPerMsgArg,
      });
      continue;
    }
    results.push({
      id: cs.id,
      prompt: cs.prompt,
      expectedCriteria: cs.expected,
      status: verdict.pass ? "pass" : "fail",
      judgeReason: verdict.reason,
      judgeModel: judgeModelUsed,
      latencyMs,
      attempts,
      tokenCost: costPerMsgArg,
    });
    const badge = verdict.pass ? `${c.green}✓ PASS${c.reset}` : `${c.red}✗ FAIL${c.reset}`;
    const retryNote = attempts > 1 ? `${c.yellow} (${attempts} attempts)${c.reset}` : "";
    console.log(`${badge} ${c.dim}${latencyMs}ms${c.reset}${retryNote} — ${verdict.reason}`);
    await new Promise((r) => setTimeout(r, 200));
  }

  const latencies = results.map((r) => r.latencyMs).filter((n) => n > 0);
  const passing = results.filter((r) => r.status === "pass").length;
  const summary: Summary = {
    runAt: new Date().toISOString(),
    judgeProvider: PROVIDER,
    judgeModel: judgeModelUsed,
    passRate: { passing, total: results.length },
    latencyP50Ms: percentile(latencies, 50),
    latencyP95Ms: percentile(latencies, 95),
    avgCostPerMessage: costPerMsgArg,
    cases: results,
  };

  writeJSON(outJSON, summary);
  if (outHTML) writeHTML(outHTML, summary);
  if (outMD) writeMarkdown(outMD, summary);

  const passingColor = passing === results.length ? c.green : c.yellow;
  console.log(
    `\n${passingColor}${passing}/${results.length} passing${c.reset} · p50 ${(summary.latencyP50Ms / 1000).toFixed(1)}s · p95 ${(summary.latencyP95Ms / 1000).toFixed(1)}s · ${c.dim}saved ${outJSON}${c.reset}`,
  );
  if (outHTML) console.log(`${c.dim}HTML report: ${outHTML}${c.reset}`);
  if (outMD) console.log(`${c.dim}Markdown report: ${outMD}${c.reset}`);

  // Baseline diff
  if (baselinePath) {
    const baseline = loadBaseline(baselinePath);
    if (baseline) {
      const d = diff(summary, baseline);
      console.log(`\n${c.bold}Diff vs baseline:${c.reset}`);
      console.log(formatDiff(d));
      if (failOnRegression && d.hasRegressions) {
        console.error(`\n${c.red}✗ Regressions detected; exiting non-zero${c.reset}`);
        process.exit(2);
      }
    } else {
      console.log(`${c.yellow}⚠ baseline not found at ${baselinePath}; skipping diff${c.reset}`);
    }
  }

  if (passing < results.length) process.exit(1);
}

main().catch((err) => {
  console.error(`${c.red}${err instanceof Error ? err.message : err}${c.reset}`);
  process.exit(1);
});
