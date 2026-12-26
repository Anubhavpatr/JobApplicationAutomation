import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { callService } from "../../../tracing/call-service.ts";
import { currentContext } from "../../../tracing/context.ts";
import { AiError, type AiConnection, type AiProvider } from "../ai-provider.ts";
import { parseAnswer } from "../parse-answer.ts";

const SUPPORTS_EFFORT = /^claude-(opus|sonnet|fable|haiku)-5/;
const SUPPORTS_FALLBACK = /^claude-(opus-5|sonnet-5-[56]|fable-5)/;

export function claude({ name, apiKey, baseUrl }: AiConnection): AiProvider {
  const client = new Anthropic({ apiKey, ...(baseUrl ? { baseURL: baseUrl } : {}), maxRetries: 1 /* another provider can help sooner */ });
  return {
    async ask({ model, schema, system, context, input, maxTokens, timeoutMs }) {
      // Only the schema is passed on. Given the whole helper, the SDK would check the reply before we can see
      // why it stopped, and raise its own technical error.
      const { type, schema: jsonSchema } = zodOutputFormat(schema);
      try {
        const message = await callService({ service: `ai ${name}`, operation: "ask", timeoutMs }, (signal) => client.beta.messages.stream({
          model,
          max_tokens: maxTokens,
          system: [
            ...(context ? [{ type: "text" as const, text: system }] : []),
            { type: "text", text: context ?? system, cache_control: { type: "ephemeral" } },
          ],
          messages: [{ role: "user", content: input }],
          output_config: { format: { type, schema: jsonSchema }, ...(SUPPORTS_EFFORT.test(model) ? { effort: "medium" as const } : {}) },
          // If a safety check wrongly declines a request, the API retries it on another Claude model.
          ...(SUPPORTS_FALLBACK.test(model) ? { betas: ["server-side-fallback-2026-07-01" as const], fallbacks: "default" as const } : {}),
        }, { signal, headers: { "x-request-id": currentContext().trace } }).finalMessage());
        const { input_tokens, cache_read_input_tokens, cache_creation_input_tokens, output_tokens } = message.usage;
        const use = { input: input_tokens, cached: cache_read_input_tokens ?? 0, written: cache_creation_input_tokens ?? 0, output: output_tokens };
        if (message.stop_reason !== "end_turn") throw new AiError(`Claude stopped before finishing (${message.stop_reason}). Try again.`, "reply", use);
        return { data: parseAnswer(schema, message.content.map((block) => (block.type === "text" ? block.text : "")).join(""), use), use };
      } catch (error) {
        throw explain(error);
      }
    },
    async listModels() {
      try {
        return await callService({ service: `ai ${name}`, operation: "list models" }, async (signal) => {
          const ids: string[] = [];
          for await (const model of client.models.list({}, { signal })) ids.push(model.id);
          return ids;
        });
      } catch (error) {
        throw explain(error);
      }
    },
  };
}

function explain(error: unknown): unknown {
  if (error instanceof AiError) return error;
  if (isTimeout(error)) return new AiError("Claude took too long to answer.", "unreachable");
  if (error instanceof Anthropic.APIConnectionError) return new AiError("Could not reach Claude. Check your internet connection.", "unreachable");
  if (!(error instanceof Anthropic.APIError)) return error;
  const status = error.status ?? 500; // an error in the middle of the answer has none
  if (status === 401 || status === 403) return new AiError("Claude did not accept the API key.", "key");
  if (status === 429) return new AiError("Claude's rate limit was reached. Wait a little and try again.", "limit");
  if (status === 402 || /credit balance|billing/i.test(error.message)) return new AiError("The credit for Claude is used up.", "credit");
  if (status >= 500) return new AiError("Claude is having problems. Try again in a few minutes.", "provider");
  return new AiError(`Claude refused the request: ${error.message}`, "request");
}

const isTimeout = (error: unknown) => error instanceof Anthropic.APIUserAbortError || (error instanceof Error && error.name === "TimeoutError");
