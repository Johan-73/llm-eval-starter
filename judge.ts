/**
 * LLM-as-judge: a second model decides whether a candidate response meets
 * the expected criteria. Returns structured {pass, reason} JSON.
 *
 * Supports OpenAI and Anthropic backends. Pick via JUDGE_PROVIDER env var
 * (default: openai). Both backends are well-tested for structured-output JSON
 * but their pricing and idiosyncrasies differ — use whichever your team has
 * a relationship with.
 */
import { z } from "zod";

const JudgeSchema = z.object({
  pass: z.boolean(),
  reason: z.string().min(1),
});
export type JudgeVerdict = z.infer<typeof JudgeSchema>;

export type JudgeProvider = "openai" | "anthropic";

export interface JudgeOptions {
  provider: JudgeProvider;
  apiKey: string;
  model?: string;
}

const SYSTEM_INSTRUCTION =
  "You evaluate a chatbot's response against expected criteria. Output JSON only: " +
  '{"pass": true|false, "reason": "1-sentence explanation"}';

function buildUserPrompt(prompt: string, response: string, expectedCriteria: string): string {
  return `ORIGINAL USER PROMPT: ${prompt}
EXPECTED CRITERIA: ${expectedCriteria}
ACTUAL RESPONSE: ${response}

Did the response meet the expected criteria?`;
}

/** Strict JSON parse: tolerate code-fence wrappers some models emit. */
export function parseJudgeOutput(raw: string): JudgeVerdict {
  let text = raw.trim();
  if (text.startsWith("```")) {
    text = text.replace(/^```(?:json)?\s*/i, "").replace(/```$/i, "").trim();
  }
  const parsed = JSON.parse(text);
  return JudgeSchema.parse(parsed);
}

async function judgeWithOpenAI(
  prompt: string,
  response: string,
  expectedCriteria: string,
  apiKey: string,
  model: string,
): Promise<JudgeVerdict> {
  const { default: OpenAI } = await import("openai");
  const openai = new OpenAI({ apiKey });
  const completion = await openai.chat.completions.create({
    model,
    messages: [
      { role: "system", content: SYSTEM_INSTRUCTION },
      { role: "user", content: buildUserPrompt(prompt, response, expectedCriteria) },
    ],
    response_format: { type: "json_object" },
    max_tokens: 200,
    temperature: 0,
  });
  return parseJudgeOutput(completion.choices[0]?.message?.content ?? "{}");
}

async function judgeWithAnthropic(
  prompt: string,
  response: string,
  expectedCriteria: string,
  apiKey: string,
  model: string,
): Promise<JudgeVerdict> {
  // Native fetch — avoids adding @anthropic-ai/sdk as a hard dep
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model,
      max_tokens: 200,
      system: SYSTEM_INSTRUCTION + " Respond ONLY with the JSON object, no prose.",
      messages: [{ role: "user", content: buildUserPrompt(prompt, response, expectedCriteria) }],
    }),
  });
  if (!res.ok) throw new Error(`Anthropic ${res.status}: ${await res.text()}`);
  const data = (await res.json()) as { content?: Array<{ type: string; text?: string }> };
  const text = data.content?.find((c) => c.type === "text")?.text ?? "{}";
  return parseJudgeOutput(text);
}

export async function judge(
  prompt: string,
  response: string,
  expectedCriteria: string,
  opts: JudgeOptions,
): Promise<JudgeVerdict> {
  if (opts.provider === "anthropic") {
    return judgeWithAnthropic(
      prompt,
      response,
      expectedCriteria,
      opts.apiKey,
      opts.model ?? "claude-sonnet-4-5-20250929",
    );
  }
  return judgeWithOpenAI(
    prompt,
    response,
    expectedCriteria,
    opts.apiKey,
    opts.model ?? "gpt-4.1",
  );
}
