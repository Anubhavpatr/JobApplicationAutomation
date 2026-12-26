import { z } from "zod";
import { fetchFrom } from "../../../tracing/call-service.ts";
import { AiError, type AiConnection, type AiProvider, type TokenUse } from "../ai-provider.ts";
import { parseAnswer } from "../parse-answer.ts";

/** A longer pause would only hold up the switch to another provider. */
const LONGEST_PAUSE_MS = 5_000;
const LIST_TIMEOUT_MS = 20_000;

const Tokens = z.object({ prompt_tokens: z.number().default(0), completion_tokens: z.number().default(0), total_tokens: z.number().default(0), prompt_tokens_details: z.object({ cached_tokens: z.number().nullish() }).nullish() });
const ChatReply = z.object({ choices: z.array(z.object({ finish_reason: z.string().nullish(), message: z.object({ content: z.string().nullish() }) })).min(1), usage: Tokens.nullish() });
const ModelList = z.object({ data: z.array(z.object({ id: z.string() })) });

export function openAiCompatible({ name, apiKey, baseUrl, fetch: through }: AiConnection): AiProvider {
  const base = (baseUrl ?? "").replace(/\/+$/, "");
  const headers = { "content-type": "application/json", ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}) };

  async function send(path: string, timeout: number, body?: object): Promise<Response> {
    try {
      return await fetchFrom({ service: `ai ${name}`, operation: body ? "ask" : "list models", timeoutMs: timeout, passTrace: true, through }, `${base}${path}`, {
        method: body ? "POST" : "GET", headers, body: body && JSON.stringify(body),
      });
    } catch (error) {
      if (error instanceof Error && error.name === "TimeoutError") throw new AiError("The AI provider took too long to answer.", "unreachable");
      throw new AiError(`Could not reach the AI provider at ${base}.`, "unreachable");
    }
  }

  return {
    async ask({ model, schema, system, context, input, maxTokens, timeoutMs }) {
      const end = performance.now() + timeoutMs;
      const { $schema: _, ...jsonSchema } = z.toJSONSchema(schema);
      const messages = [
        { role: "system", content: `${system}\n\nReply with one JSON object matching this JSON Schema and nothing else:\n${JSON.stringify(jsonSchema)}${context ? `\n\n${context}` : ""}` },
        { role: "user", content: input },
      ];
      // Not every model supports every JSON mode, so step down when one is refused.
      const formats: (object | undefined)[] = [
        { type: "json_schema", json_schema: { name: "answer", strict: true, schema: jsonSchema } },
        { type: "json_object" },
        undefined,
      ];
      for (let repeated = false; ;) {
        const response = await send("/chat/completions", Math.max(end - performance.now(), 1), { model, messages, max_tokens: maxTokens, ...(formats[0] ? { response_format: formats[0] } : {}) });
        if (response.ok) return readReply(schema, await response.text());
        const failure = await describe(response);
        if (response.status === 400 && formats.length > 1) { formats.shift(); continue; }
        const pause = pauseBefore(response);
        if (repeated || (response.status !== 429 && response.status < 500) || pause > LONGEST_PAUSE_MS) throw failure;
        repeated = true;
        await new Promise((resolve) => setTimeout(resolve, pause));
      }
    },
    async listModels() {
      const response = await send("/models", LIST_TIMEOUT_MS);
      if (!response.ok) throw await describe(response);
      return parseAnswer(ModelList, await response.text()).data.map((model) => model.id.replace(/^models\//, "")).sort();
    },
  };
}

function readReply<T>(schema: z.ZodType<T>, text: string) {
  const { choices: [{ message, finish_reason }], usage } = parseAnswer(ChatReply, text);
  const use = usage ? count(usage) : undefined;
  if (finish_reason === "length") throw new AiError("The AI's answer was too long and got cut off. Try again or choose another model.", "reply", use);
  return { data: parseAnswer(schema, message.content ?? "", use), use: use ?? { input: 0, cached: 0, written: 0, output: 0 } };
}

function count({ prompt_tokens, completion_tokens, total_tokens, prompt_tokens_details }: z.infer<typeof Tokens>): TokenUse {
  const cached = Math.min(prompt_tokens_details?.cached_tokens ?? 0, prompt_tokens);
  // Gemini counts what it thinks only in the total, but charges for it.
  return { input: prompt_tokens - cached, cached, written: 0, output: Math.max(completion_tokens, total_tokens - prompt_tokens) };
}

async function describe(response: Response): Promise<AiError> {
  const { status } = response;
  const text = (await response.text()).slice(0, 300);
  if (status === 401 || status === 403 || (status === 400 && /api.?key (?:not valid|invalid|expired)|invalid api.?key/i.test(text))) return new AiError("The AI provider did not accept the API key.", "key");
  if (status === 402) return new AiError("The credit for the AI provider is used up.", "credit");
  if (status === 429) return new AiError("The AI provider's rate limit was reached. Wait a little and try again.", "limit");
  return new AiError(`The AI provider returned an error (${status}): ${text}`, status >= 500 ? "provider" : "request");
}

function pauseBefore(response: Response) {
  const requested = Number(response.headers.get("retry-after") ?? NaN) * 1000;
  return Number.isFinite(requested) ? requested : 1000;
}
