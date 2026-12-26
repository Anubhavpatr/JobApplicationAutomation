import { z } from "zod";
import { fetchFrom } from "../../../tracing/call-service.ts";
import { AiError, type AiConnection, type AiProvider } from "../ai-provider.ts";
import { parseAnswer } from "../parse-answer.ts";

const MAX_ATTEMPTS = 6;
const MAX_WAIT_MS = 30_000;
const ASK_TIMEOUT_MS = 180_000;
const LIST_TIMEOUT_MS = 20_000;

const ChatReply = z.object({ choices: z.array(z.object({ message: z.object({ content: z.string().nullish() }) })).min(1) });
const ModelList = z.object({ data: z.array(z.object({ id: z.string() })) });

export function openAiCompatible({ name, apiKey, baseUrl }: AiConnection): AiProvider {
  const base = (baseUrl ?? "").replace(/\/+$/, "");
  const headers = { "content-type": "application/json", ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}) };

  async function send(path: string, timeout: number, body?: object): Promise<Response> {
    try {
      return await fetchFrom({ service: `ai ${name}`, operation: body ? "ask" : "list models", timeoutMs: timeout, passTrace: true }, `${base}${path}`, {
        method: body ? "POST" : "GET", headers, body: body && JSON.stringify(body),
      });
    } catch {
      throw new AiError(`Could not reach the AI provider at ${base}.`, true);
    }
  }

  return {
    async ask({ model, schema, system, context, input }) {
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
      let failure = new AiError("The AI provider did not answer.");
      let unusableReplies = 0;
      for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
        const response = await send("/chat/completions", ASK_TIMEOUT_MS, { model, messages, ...(formats[0] ? { response_format: formats[0] } : {}) });
        if (response.status === 429 || response.status >= 500) {
          failure = await describe(response);
          if (attempt < MAX_ATTEMPTS - 1) await pause(waitTime(response, attempt));
        } else if (response.status === 400 && formats.length > 1) {
          failure = await describe(response);
          formats.shift();
        } else if (!response.ok) {
          throw await describe(response);
        } else {
          try {
            const reply = parseAnswer(ChatReply, await response.text());
            return parseAnswer(schema, reply.choices[0].message.content ?? "");
          } catch (error) {
            if (!(error instanceof AiError) || ++unusableReplies === 2) throw error;
            failure = error;
          }
        }
      }
      throw failure;
    },
    async listModels() {
      const response = await send("/models", LIST_TIMEOUT_MS);
      if (!response.ok) throw await describe(response);
      return parseAnswer(ModelList, await response.text()).data.map((model) => model.id.replace(/^models\//, "")).sort();
    },
  };
}

async function describe(response: Response): Promise<AiError> {
  if (response.status === 401 || response.status === 403) return new AiError("The AI provider did not accept the API key.", true);
  if (response.status === 429) return new AiError("The AI provider's rate limit was reached. Wait a little and try again.", true);
  return new AiError(`The AI provider returned an error (${response.status}): ${(await response.text()).slice(0, 300)}`, response.status >= 500 || response.status === 402);
}

function waitTime(response: Response, attempt: number) {
  const requested = Number(response.headers.get("retry-after") ?? NaN) * 1000;
  return Math.min(Number.isFinite(requested) ? requested : 1000 * 2 ** attempt, MAX_WAIT_MS);
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
