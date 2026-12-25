import type { z } from "zod";

interface Options { method?: "GET" | "POST" | "PUT" | "DELETE"; body?: unknown }

/** Gives a function that calls the backend and checks the reply. Error messages from the backend are written for the user. */
export const createApi = (backend: string) => async function api<T>(path: string, schema: z.ZodType<T>, { method = "GET", body }: Options = {}): Promise<T> {
  const isForm = body instanceof FormData;
  let response: Response;
  try {
    response = await fetch(`${backend}/api${path}`, {
      method,
      ...(isForm ? { body } : body === undefined ? {} : { body: JSON.stringify(body), headers: { "content-type": "application/json" } }),
    });
  } catch {
    throw new Error("The backend is not running. Start it with npm start.");
  }
  const data: unknown = await response.json().catch(() => undefined);
  if (!response.ok) {
    const message = (data as { error?: unknown } | undefined)?.error;
    throw new Error(typeof message === "string" ? message : `The backend returned an error (${response.status}).`);
  }
  const result = schema.safeParse(data);
  if (!result.success) throw new Error("The backend sent data this page does not understand. Restart it with npm start, then reload the page.");
  return result.data;
};
