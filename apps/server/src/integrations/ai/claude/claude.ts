import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { callService } from "../../../tracing/call-service.ts";
import { currentContext } from "../../../tracing/context.ts";
import { AiError, type AiConnection, type AiProvider } from "../ai-provider.ts";
import { parseAnswer } from "../parse-answer.ts";

const ASK_TIMEOUT_MS = 10 * 60_000;
const SUPPORTS_EFFORT = /^claude-(opus|sonnet|fable|haiku)-5/;
const SUPPORTS_FALLBACK = /^claude-(opus-5|sonnet-5-[56]|fable-5)/;

export function claude({ name, apiKey, baseUrl }: AiConnection): AiProvider {
  const client = new Anthropic({ apiKey, ...(baseUrl ? { baseURL: baseUrl } : {}), maxRetries: 4 });
  return {
    async ask({ model, schema, system, context, input }) {
      // Only the schema is passed on. Given the whole helper, the SDK would check the reply before we can see
      // why it stopped, and raise its own technical error.
      const { type, schema: jsonSchema } = zodOutputFormat(schema);
      try {
        const message = await callService({ service: `ai ${name}`, operation: "ask", timeoutMs: ASK_TIMEOUT_MS }, (signal) => client.beta.messages.stream({
          model,
          max_tokens: 32_000,
          system: [
            ...(context ? [{ type: "text" as const, text: system }] : []),
            { type: "text", text: context ?? system, cache_control: { type: "ephemeral" } },
          ],
          messages: [{ role: "user", content: input }],
          output_config: { format: { type, schema: jsonSchema }, ...(SUPPORTS_EFFORT.test(model) ? { effort: "medium" as const } : {}) },
          // If a safety check wrongly declines a request, the API retries it on another Claude model.
          ...(SUPPORTS_FALLBACK.test(model) ? { betas: ["server-side-fallback-2026-07-01" as const], fallbacks: "default" as const } : {}),
        }, { signal, headers: { "x-request-id": currentContext().trace } }).finalMessage());
        if (message.stop_reason !== "end_turn") throw new AiError(`Claude stopped before finishing (${message.stop_reason}). Try again.`);
        return parseAnswer(schema, message.content.map((block) => (block.type === "text" ? block.text : "")).join(""));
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
  if (error instanceof Anthropic.AuthenticationError) return new AiError("Claude did not accept the API key.", true);
  if (error instanceof Anthropic.RateLimitError) return new AiError("Claude's rate limit was reached. Wait a little and try again.", true);
  if (error instanceof Anthropic.APIConnectionError) return new AiError("Could not reach Claude. Check your internet connection.", true);
  if (error instanceof Anthropic.APIError && /credit balance|billing/i.test(error.message)) return new AiError(`Claude cannot be used: ${error.message}`, true);
  if (error instanceof Anthropic.APIError && (error.status ?? 0) >= 500) return new AiError("Claude is having problems. Try again in a few minutes.", true);
  if (error instanceof Anthropic.APIError) return new AiError(`Claude returned an error: ${error.message}`);
  return error;
}
