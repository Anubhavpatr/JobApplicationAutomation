import type { z } from "zod";

interface Options { method?: "GET" | "POST" | "PUT" | "DELETE"; body?: unknown }

/** The backend refused. The message is written for the user. */
export class ApiError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

export interface BackendAccess {
  /** For the extension. The dashboard has a cookie, which the browser adds by itself. */
  readToken?(): Promise<string | undefined>;
  /** The backend no longer knows this session. */
  onSignedOut?(): void;
}

/** Gives a function that calls the backend and checks the reply. Error messages from the backend are written for the user. */
export const createApi = (backend: string, { readToken, onSignedOut }: BackendAccess = {}) => async function api<T>(path: string, schema: z.ZodType<T>, { method = "GET", body }: Options = {}): Promise<T> {
  const isForm = body instanceof FormData;
  const token = await readToken?.();
  const headers = { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(isForm || body === undefined ? {} : { "content-type": "application/json" }) };
  let response: Response;
  try {
    response = await fetch(`${backend}/api${path}`, {
      method, headers, ...(isForm ? { body } : body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch {
    throw new Error("The backend is not running. Start it with npm start.");
  }
  const data: unknown = await response.json().catch(() => undefined);
  if (!response.ok) {
    if (response.status === 401 && !path.startsWith("/sign-in")) onSignedOut?.(); // while signing in it means a wrong password or code
    const { error: message, trace } = (data ?? {}) as { error?: unknown; trace?: unknown };
    // Only for problems nobody expects. With it, monitoring shows everything that happened.
    const number = response.status >= 500 && typeof trace === "string" ? `\nProblem number: ${trace}` : "";
    throw new ApiError((typeof message === "string" ? message : `The backend returned an error (${response.status}).`) + number, response.status);
  }
  const result = schema.safeParse(data);
  if (!result.success) throw new Error("The backend sent data this page does not understand. Restart it with npm start, then reload the page.");
  return result.data;
};
