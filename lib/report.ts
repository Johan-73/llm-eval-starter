/**
 * Report writers: JSON, HTML, Markdown.
 *
 * - JSON is the canonical artifact (committed to repo, consumed by frontends).
 * - HTML is for human eyeballs without a portal.
 * - Markdown is for GitHub PR comments + Slack-friendly summaries.
 */

import { writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

export interface CaseResult {
  id: string;
  prompt: string;
  expectedCriteria: string;
  status: "pass" | "fail";
  judgeReason: string;
  judgeModel: string;
  latencyMs: number;
  attempts: number;
  tokenCost: number;
}

export interface Summary {
  runAt: string;
  judgeProvider: string;
  judgeModel: string;
  passRate: { passing: number; total: number };
  latencyP50Ms: number;
  latencyP95Ms: number;
  avgCostPerMessage: number;
  cases: CaseResult[];
}

export function writeJSON(path: string, summary: Summary): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(summary, null, 2));
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function writeHTML(path: string, summary: Summary): void {
  mkdirSync(dirname(path), { recursive: true });
  const passColor = "#10F0A6";
  const failColor = "#FF6B6B";
  const rows = summary.cases
    .map(
      (r) => `
    <tr>
      <td class="mono cyan">${r.id}</td>
      <td>${escapeHtml(r.prompt)}</td>
      <td class="muted small">${escapeHtml(r.expectedCriteria)}</td>
      <td><span class="badge ${r.status}">${r.status === "pass" ? "✓ PASS" : "✗ FAIL"}</span></td>
      <td class="mono muted">${r.latencyMs}ms</td>
      <td class="mono muted small">${escapeHtml(r.judgeReason)}</td>
    </tr>`,
    )
    .join("");
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>Eval results · ${summary.runAt}</title>
<style>
  body{font-family:ui-sans-serif,system-ui,sans-serif;max-width:1100px;margin:40px auto;padding:0 20px;color:#222;line-height:1.5;}
  h1{font-size:24px;margin-bottom:4px;}
  .meta{color:#666;font-size:13px;margin-bottom:24px;font-family:ui-monospace,monospace;}
  .cards{display:grid;grid-template-columns:repeat(4,1fr);gap:16px;margin-bottom:32px;}
  .card{border:1px solid #eee;border-radius:8px;padding:16px;background:#fafafa;}
  .card .label{font-size:11px;text-transform:uppercase;letter-spacing:0.1em;color:#999;font-family:ui-monospace,monospace;}
  .card .value{font-size:32px;font-weight:600;margin-top:6px;}
  table{width:100%;border-collapse:collapse;}
  th{text-align:left;padding:10px 8px;font-size:11px;text-transform:uppercase;letter-spacing:0.1em;color:#999;font-family:ui-monospace,monospace;border-bottom:2px solid #eee;}
  td{padding:10px 8px;border-bottom:1px solid #f0f0f0;vertical-align:top;}
  .mono{font-family:ui-monospace,monospace;}
  .cyan{color:#06aacc;}
  .muted{color:#666;}
  .small{font-size:12px;}
  .badge{display:inline-block;padding:2px 8px;border-radius:999px;font-family:ui-monospace,monospace;font-size:11px;font-weight:600;}
  .badge.pass{background:rgba(16,240,166,0.12);color:${passColor};}
  .badge.fail{background:rgba(255,107,107,0.12);color:${failColor};}
</style></head><body>
<h1>Evaluation results</h1>
<div class="meta">Generated ${summary.runAt} · judge ${summary.judgeProvider}/${summary.judgeModel}</div>
<div class="cards">
  <div class="card"><div class="label">Pass Rate</div><div class="value">${summary.passRate.passing}/${summary.passRate.total}</div></div>
  <div class="card"><div class="label">p50 Latency</div><div class="value">${(summary.latencyP50Ms / 1000).toFixed(1)}s</div></div>
  <div class="card"><div class="label">p95 Latency</div><div class="value">${(summary.latencyP95Ms / 1000).toFixed(1)}s</div></div>
  <div class="card"><div class="label">Cost / Msg</div><div class="value">$${summary.avgCostPerMessage.toFixed(4)}</div></div>
</div>
<table>
  <thead><tr><th>ID</th><th>Prompt</th><th>Expected</th><th>Status</th><th>Latency</th><th>Judge Reason</th></tr></thead>
  <tbody>${rows}</tbody>
</table>
</body></html>`;
  writeFileSync(path, html);
}

export function writeMarkdown(path: string, summary: Summary): void {
  mkdirSync(dirname(path), { recursive: true });
  const lines: string[] = [];
  lines.push(`# Eval results`);
  lines.push("");
  lines.push(
    `**${summary.passRate.passing}/${summary.passRate.total}** passing · p50 \`${(summary.latencyP50Ms / 1000).toFixed(1)}s\` · p95 \`${(summary.latencyP95Ms / 1000).toFixed(1)}s\` · judge \`${summary.judgeProvider}/${summary.judgeModel}\``,
  );
  lines.push("");
  lines.push(`Run at \`${summary.runAt}\``);
  lines.push("");
  lines.push(`| ID | Prompt | Status | Latency | Judge reason |`);
  lines.push(`|---|---|---|---|---|`);
  for (const r of summary.cases) {
    const status = r.status === "pass" ? "✅ PASS" : "❌ FAIL";
    lines.push(
      `| \`${r.id}\` | ${r.prompt.replace(/\|/g, "\\|").slice(0, 80)} | ${status} | ${r.latencyMs}ms | ${r.judgeReason.replace(/\|/g, "\\|").slice(0, 120)} |`,
    );
  }
  writeFileSync(path, lines.join("\n"));
}
