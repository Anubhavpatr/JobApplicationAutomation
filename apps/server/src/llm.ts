import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { getKey, getSettings, type ProviderId, type Settings } from "./settings.ts";

export class LlmError extends Error {}

const BASE: Record<Exclude<ProviderId, "claude" | "custom">, string> = {
  gemini: "https://generativelanguage.googleapis.com/v1beta/openai",
  groq: "https://api.groq.com/openai/v1",
};
const baseUrl = (s: Settings) => (s.provider === "custom" ? s.customBaseUrl.replace(/\/+$/, "") : BASE[s.provider as "gemini" | "groq"]);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function llmReady() {
  const s = await getSettings();
  if (!s.models[s.provider]) return false;
  return s.provider === "custom" ? !!s.customBaseUrl : !!(await getKey(s.provider));
}

/** Asks the selected provider for JSON matching the schema. */
export async function ask<T>(schema: z.ZodType<T>, system: string, user: string): Promise<T> {
  const s = await getSettings();
  const model = s.models[s.provider];
  if (!model) throw new LlmError(`Choose a ${s.provider} model in Settings`);
  const key = await getKey(s.provider);
  if (!key && s.provider !== "custom") throw new LlmError(`Add a ${s.provider} API key in Settings`);
  return s.provider === "claude" ? askClaude(key!, model, schema, system, user) : askCompatible(baseUrl(s), key, model, schema, system, user);
}

async function askClaude<T>(apiKey: string, model: string, schema: z.ZodType<T>, system: string, user: string): Promise<T> {
  const client = new Anthropic({ apiKey, maxRetries: 5 });
  const current = /^claude-(opus|sonnet|fable)-5/.test(model);
  try {
    const res = await client.beta.messages.stream({
      model,
      max_tokens: 32000,
      system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
      messages: [{ role: "user", content: user }],
      output_config: { format: zodOutputFormat(schema), ...(current ? { effort: "medium" as const } : {}) },
      // If a safety check declines a request by mistake, the API retries it on another Claude model.
      ...(current && model !== "claude-sonnet-5" ? { betas: ["server-side-fallback-2026-07-01" as const], fallbacks: "default" as const } : {}),
    }).finalMessage();
    if (res.stop_reason !== "end_turn") throw new LlmError(`Claude stopped early (${res.stop_reason})`);
    return parse(schema, res.content.map((b) => (b.type === "text" ? b.text : "")).join(""));
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) throw new LlmError("Claude rejected the API key");
    if (e instanceof Anthropic.RateLimitError) throw new LlmError("Claude rate limit reached; lower the number of workers or try later");
    if (e instanceof Anthropic.APIError) throw new LlmError(`Claude API error: ${e.message}`);
    throw e;
  }
}

function parse<T>(schema: z.ZodType<T>, text: string): T {
  const body = text.trim().replace(/^```(?:json)?\s*|\s*```$/g, "");
  let data: unknown;
  try { data = JSON.parse(body); } catch { throw new LlmError("The AI returned text that is not valid JSON"); }
  const r = schema.safeParse(data);
  if (!r.success) throw new LlmError(`The AI's answer had the wrong shape: ${z.prettifyError(r.error)}`);
  return r.data;
}

async function askCompatible<T>(base: string, key: string | undefined, model: string, schema: z.ZodType<T>, system: string, user: string): Promise<T> {
  const js = z.toJSONSchema(schema);
  delete js.$schema;
  let format: object | undefined = { type: "json_schema", json_schema: { name: "result", strict: true, schema: js } };
  let last = new LlmError("No answer from the AI provider");
  let bad = 0;
  for (let i = 0; i < 7; i++) {
    const res = await fetch(`${base}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", ...(key ? { authorization: `Bearer ${key}` } : {}) },
      body: JSON.stringify({
        model, ...(format ? { response_format: format } : {}),
        messages: [
          { role: "system", content: `${system}\n\nReply with one JSON object that matches this JSON Schema, and nothing else:\n${JSON.stringify(js)}` },
          { role: "user", content: user },
        ],
      }),
      signal: AbortSignal.timeout(180_000),
    }).catch((e: Error) => { throw new LlmError(`Could not reach the AI provider: ${e.message}`); });
    if (res.status === 429 || res.status >= 500) {
      last = new LlmError(`AI provider returned ${res.status}: ${(await res.text()).slice(0, 200)}`);
      await sleep(Math.min(Number(res.headers.get("retry-after")) * 1000 || 1000 * 2 ** i, 60_000));
      continue;
    }
    if (res.status === 400 && format) { // the model does not support this JSON mode: step down
      last = new LlmError(`AI provider rejected the request: ${(await res.text()).slice(0, 300)}`);
      format = "json_schema" in format ? { type: "json_object" } : undefined;
      continue;
    }
    if (!res.ok) throw new LlmError(`AI provider returned ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const body: any = await res.json();
    try { return parse(schema, body.choices?.[0]?.message?.content ?? ""); }
    catch (e) { last = e as LlmError; if (++bad >= 2) break; }
  }
  throw last;
}

/** Lists the models the saved key can use. Doubles as the "test this key" check. */
export async function listModels(): Promise<string[]> {
  const s = await getSettings();
  const key = await getKey(s.provider);
  if (s.provider === "claude") {
    if (!key) throw new LlmError("Add a Claude API key first");
    const ids: string[] = [];
    try { for await (const m of new Anthropic({ apiKey: key }).models.list()) ids.push(m.id); }
    catch (e) { throw new LlmError(e instanceof Anthropic.APIError ? `Claude: ${e.message}` : String(e)); }
    return ids;
  }
  const base = baseUrl(s);
  if (!base) throw new LlmError("Set the base URL first");
  if (!key && s.provider !== "custom") throw new LlmError(`Add a ${s.provider} API key first`);
  const res = await fetch(`${base}/models`, { headers: key ? { authorization: `Bearer ${key}` } : {}, signal: AbortSignal.timeout(20_000) })
    .catch((e: Error) => { throw new LlmError(`Could not reach ${base}: ${e.message}`); });
  if (!res.ok) throw new LlmError(`${s.provider} returned ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const body: any = await res.json();
  return (body.data ?? []).map((m: any) => String(m.id).replace(/^models\//, "")).sort();
}
