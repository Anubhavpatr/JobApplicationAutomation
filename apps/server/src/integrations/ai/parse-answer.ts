import { z } from "zod";
import { AiError } from "./ai-provider.ts";

export function parseAnswer<T>(schema: z.ZodType<T>, text: string): T {
  const json = text.trim().replace(/^```(?:json)?\s*|\s*```$/g, "");
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    throw new AiError("The AI replied with something that is not valid JSON. Try again or choose another model.");
  }
  const result = schema.safeParse(data);
  if (!result.success) throw new AiError(`The AI's reply had missing or wrong fields: ${z.prettifyError(result.error)}`);
  return result.data;
}
