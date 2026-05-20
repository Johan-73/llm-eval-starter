/**
 * Baseline regression detection.
 *
 * Compares a new run against a stored baseline (typically the last committed
 * results.json on main). Surfaces:
 *   - cases that regressed (pass → fail)
 *   - cases that recovered (fail → pass)
 *   - new cases added
 *   - cases removed
 *   - latency drift on the p50 / p95
 *
 * The eval runner can call `npm run run -- --fail-on-regression --baseline path`
 * to exit non-zero if anything regressed — useful for blocking deploys.
 */

import { readFileSync } from "node:fs";
import type { Summary, CaseResult } from "./report.js";

export interface DiffReport {
  regressions: CaseResult[];
  recoveries: CaseResult[];
  added: CaseResult[];
  removed: { id: string }[];
  latencyDrift: { p50Ms: number; p95Ms: number };
  hasRegressions: boolean;
}

export function loadBaseline(path: string): Summary | null {
  try {
    return JSON.parse(readFileSync(path, "utf8")) as Summary;
  } catch {
    return null;
  }
}

export function diff(current: Summary, baseline: Summary): DiffReport {
  const baselineById = new Map(baseline.cases.map((c) => [c.id, c]));
  const currentById = new Map(current.cases.map((c) => [c.id, c]));

  const regressions: CaseResult[] = [];
  const recoveries: CaseResult[] = [];
  const added: CaseResult[] = [];
  const removed: { id: string }[] = [];

  for (const cur of current.cases) {
    const base = baselineById.get(cur.id);
    if (!base) {
      added.push(cur);
      continue;
    }
    if (base.status === "pass" && cur.status === "fail") regressions.push(cur);
    if (base.status === "fail" && cur.status === "pass") recoveries.push(cur);
  }

  for (const [id] of baselineById) {
    if (!currentById.has(id)) removed.push({ id });
  }

  return {
    regressions,
    recoveries,
    added,
    removed,
    latencyDrift: {
      p50Ms: current.latencyP50Ms - baseline.latencyP50Ms,
      p95Ms: current.latencyP95Ms - baseline.latencyP95Ms,
    },
    hasRegressions: regressions.length > 0,
  };
}

export function formatDiff(d: DiffReport): string {
  const lines: string[] = [];
  if (d.regressions.length > 0) {
    lines.push(`Regressions (${d.regressions.length}):`);
    for (const r of d.regressions) lines.push(`  ✗ ${r.id}: ${r.judgeReason}`);
  }
  if (d.recoveries.length > 0) {
    lines.push(`Recoveries (${d.recoveries.length}):`);
    for (const r of d.recoveries) lines.push(`  ✓ ${r.id}: ${r.judgeReason}`);
  }
  if (d.added.length > 0) lines.push(`Added (${d.added.length}): ${d.added.map((c) => c.id).join(", ")}`);
  if (d.removed.length > 0) lines.push(`Removed (${d.removed.length}): ${d.removed.map((c) => c.id).join(", ")}`);
  const p50 = d.latencyDrift.p50Ms;
  const p95 = d.latencyDrift.p95Ms;
  if (Math.abs(p50) > 50 || Math.abs(p95) > 100) {
    lines.push(`Latency drift: p50 ${p50 >= 0 ? "+" : ""}${p50}ms · p95 ${p95 >= 0 ? "+" : ""}${p95}ms`);
  }
  return lines.length > 0 ? lines.join("\n") : "(no changes vs baseline)";
}
