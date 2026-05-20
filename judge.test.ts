/**
 * Tests for judge output parsing. We don't hit real APIs — we test the
 * `parseJudgeOutput` helper which is where most things go wrong (models
 * wrap JSON in markdown fences, add prose, etc.).
 */
import { describe, it, expect } from "vitest";
import { parseJudgeOutput } from "./judge.js";

describe("parseJudgeOutput", () => {
  it("parses clean JSON", () => {
    const out = parseJudgeOutput('{"pass": true, "reason": "Matches expected criteria"}');
    expect(out).toEqual({ pass: true, reason: "Matches expected criteria" });
  });

  it("strips ```json code-fence wrapper", () => {
    const wrapped = '```json\n{"pass": false, "reason": "Missing key fact"}\n```';
    const out = parseJudgeOutput(wrapped);
    expect(out.pass).toBe(false);
    expect(out.reason).toBe("Missing key fact");
  });

  it("strips bare ``` code-fence wrapper", () => {
    const wrapped = '```\n{"pass": true, "reason": "OK"}\n```';
    const out = parseJudgeOutput(wrapped);
    expect(out.pass).toBe(true);
  });

  it("rejects malformed JSON", () => {
    expect(() => parseJudgeOutput("not json at all")).toThrow();
  });

  it("rejects JSON missing required fields", () => {
    expect(() => parseJudgeOutput('{"pass": true}')).toThrow();
  });

  it("rejects JSON with wrong types", () => {
    expect(() => parseJudgeOutput('{"pass": "yes", "reason": "x"}')).toThrow();
  });

  it("requires non-empty reason", () => {
    expect(() => parseJudgeOutput('{"pass": true, "reason": ""}')).toThrow();
  });
});
