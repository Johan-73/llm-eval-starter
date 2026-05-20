/**
 * Tests for baseline diff logic — the regression detector.
 *
 * We test the pure function, not the CLI wrapper.
 */
import { describe, it, expect } from "vitest";
import { diff } from "./lib/diff.js";
import type { Summary, CaseResult } from "./lib/report.js";

function mkCase(id: string, status: "pass" | "fail", latencyMs = 500): CaseResult {
  return {
    id,
    prompt: `prompt-${id}`,
    expectedCriteria: "any",
    status,
    judgeReason: status === "pass" ? "ok" : "missed criterion",
    judgeModel: "gpt-4.1",
    latencyMs,
    attempts: 1,
    tokenCost: 0.0008,
  };
}

function mkSummary(cases: CaseResult[], p50 = 500, p95 = 900): Summary {
  const passing = cases.filter((c) => c.status === "pass").length;
  return {
    runAt: new Date().toISOString(),
    judgeProvider: "openai",
    judgeModel: "gpt-4.1",
    passRate: { passing, total: cases.length },
    latencyP50Ms: p50,
    latencyP95Ms: p95,
    avgCostPerMessage: 0.0008,
    cases,
  };
}

describe("diff()", () => {
  it("detects a regression (pass → fail)", () => {
    const baseline = mkSummary([mkCase("EV-001", "pass"), mkCase("EV-002", "pass")]);
    const current = mkSummary([mkCase("EV-001", "pass"), mkCase("EV-002", "fail")]);
    const d = diff(current, baseline);
    expect(d.regressions).toHaveLength(1);
    expect(d.regressions[0].id).toBe("EV-002");
    expect(d.hasRegressions).toBe(true);
  });

  it("detects a recovery (fail → pass)", () => {
    const baseline = mkSummary([mkCase("EV-001", "fail")]);
    const current = mkSummary([mkCase("EV-001", "pass")]);
    const d = diff(current, baseline);
    expect(d.recoveries).toHaveLength(1);
    expect(d.recoveries[0].id).toBe("EV-001");
    expect(d.regressions).toHaveLength(0);
    expect(d.hasRegressions).toBe(false);
  });

  it("flags added cases", () => {
    const baseline = mkSummary([mkCase("EV-001", "pass")]);
    const current = mkSummary([mkCase("EV-001", "pass"), mkCase("EV-002", "pass")]);
    const d = diff(current, baseline);
    expect(d.added).toHaveLength(1);
    expect(d.added[0].id).toBe("EV-002");
  });

  it("flags removed cases", () => {
    const baseline = mkSummary([mkCase("EV-001", "pass"), mkCase("EV-002", "pass")]);
    const current = mkSummary([mkCase("EV-001", "pass")]);
    const d = diff(current, baseline);
    expect(d.removed).toHaveLength(1);
    expect(d.removed[0].id).toBe("EV-002");
  });

  it("computes latency drift", () => {
    const baseline = mkSummary([mkCase("EV-001", "pass", 500)], 500, 800);
    const current = mkSummary([mkCase("EV-001", "pass", 700)], 700, 1100);
    const d = diff(current, baseline);
    expect(d.latencyDrift.p50Ms).toBe(200);
    expect(d.latencyDrift.p95Ms).toBe(300);
  });

  it("returns hasRegressions=false when only recoveries", () => {
    const baseline = mkSummary([mkCase("EV-001", "fail")]);
    const current = mkSummary([mkCase("EV-001", "pass")]);
    expect(diff(current, baseline).hasRegressions).toBe(false);
  });
});
