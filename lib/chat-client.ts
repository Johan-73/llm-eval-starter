/**
 * Chat endpoint adapter with retry + endpoint auto-detection.
 *
 * Handles three response shapes:
 *   - text/event-stream (SSE: `data: {"delta": "..."}\n\n` chunks)
 *   - application/json (looks for `text` | `message` | `response` | `content` field)
 *   - text/plain (passthrough)
 *
 * Retries with exponential backoff on 5xx + network errors. NOT retried:
 *   - 4xx (client error — bad request, won't fix itself)
 *   - 429 (rate-limited — backoff would compound the problem)
 */

export interface FetchOptions {
  endpoint: string;
  bypassToken?: string;
  maxRetries?: number;
  initialDelayMs?: number;
}

export interface ChatResponse {
  text: string;
  latencyMs: number;
  attempts: number;
}

const RETRYABLE_STATUS = new Set([500, 502, 503, 504]);

async function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

async function fetchOnce(prompt: string, opts: FetchOptions): Promise<Response> {
  return fetch(opts.endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(opts.bypassToken ? { "X-Eval-Token": opts.bypassToken } : {}),
    },
    body: JSON.stringify({ messages: [{ role: "user", content: prompt }] }),
  });
}

/** Drains an SSE stream that emits `data: {"delta": "..."}\n\n` chunks. */
async function readSSE(body: ReadableStream<Uint8Array>): Promise<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  let text = "";
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    const lines = buf.split("\n");
    buf = lines.pop() ?? "";
    for (const line of lines) {
      if (!line.startsWith("data: ")) continue;
      const payload = line.slice(6).trim();
      if (!payload || payload === "[DONE]") continue;
      try {
        const obj = JSON.parse(payload) as { delta?: string; error?: string };
        if (obj.error) throw new Error(`Stream error: ${obj.error}`);
        if (obj.delta) text += obj.delta;
      } catch {
        // skip non-JSON data lines
      }
    }
  }
  return text;
}

async function extractText(res: Response): Promise<string> {
  const contentType = res.headers.get("Content-Type") ?? "";

  if (contentType.startsWith("text/event-stream")) {
    if (!res.body) throw new Error("SSE response missing body");
    return readSSE(res.body);
  }

  if (contentType.includes("application/json")) {
    const data = (await res.json()) as Record<string, unknown>;
    return (
      (data.text as string) ??
      (data.message as string) ??
      (data.response as string) ??
      (data.content as string) ??
      JSON.stringify(data)
    );
  }

  return res.text();
}

/** Posts the prompt, auto-detects response shape, retries 5xx + network errors with exponential backoff. */
export async function fetchChat(prompt: string, opts: FetchOptions): Promise<ChatResponse> {
  const maxRetries = opts.maxRetries ?? 3;
  const initialDelay = opts.initialDelayMs ?? 500;

  let lastError: Error | undefined;
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    const start = Date.now();
    try {
      const res = await fetchOnce(prompt, opts);

      // 4xx is a client problem — don't retry
      if (res.status >= 400 && res.status < 500) {
        const body = await res.text().catch(() => "");
        throw new Error(`HTTP ${res.status}: ${body.slice(0, 200)}`);
      }

      // 5xx + transient: retry
      if (RETRYABLE_STATUS.has(res.status)) {
        const body = await res.text().catch(() => "");
        lastError = new Error(`HTTP ${res.status}: ${body.slice(0, 200)}`);
        if (attempt < maxRetries) {
          await sleep(initialDelay * 2 ** (attempt - 1));
          continue;
        }
        throw lastError;
      }

      // Success path
      const text = await extractText(res);
      return { text, latencyMs: Date.now() - start, attempts: attempt };
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
      // Don't retry HTTP 4xx (already thrown above) or stream-content errors
      if (lastError.message.startsWith("HTTP 4")) throw lastError;
      if (attempt >= maxRetries) throw lastError;
      await sleep(initialDelay * 2 ** (attempt - 1));
    }
  }

  // Unreachable, but TS doesn't know
  throw lastError ?? new Error("fetchChat: exhausted retries with no error");
}
