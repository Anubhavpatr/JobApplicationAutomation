import { z } from "zod";
import { AiError, NO_USE, type TokenUse } from "./ai-provider.ts";

export function parseAnswer<T>(schema: z.ZodType<T>, text: string, use: TokenUse = NO_USE): T {
  const json = text.trim().replace(/^```(?:json)?\s*|\s*```$/g, "");
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    throw new AiError("The AI replied with something that is not valid JSON. Try again or choose another model.", "reply", use);
  }
  const result = schema.safeParse(data);
  if (!result.success) throw new AiError(`The AI's reply had missing or wrong fields: ${z.prettifyError(result.error)}`, "reply", use);
  return result.data;
}
