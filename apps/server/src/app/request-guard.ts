import type { IncomingHttpHeaders } from "node:http";

/**
 * The backend has no sign-in, so it must refuse requests that other websites make through the user's
 * browser. Checking Host stops DNS rebinding; checking Origin and Sec-Fetch-Site stops cross-site requests.
 */
export function isAllowedRequest(headers: IncomingHttpHeaders, port: number, isWebSocket = false): boolean {
  const hosts = [`localhost:${port}`, `127.0.0.1:${port}`];
  if (!headers.host || !hosts.includes(headers.host)) return false;
  if (headers.origin) return hosts.some((host) => headers.origin === `http://${host}`);
  if (isWebSocket) return false; // browsers always send Origin when opening a WebSocket
  const site = headers["sec-fetch-site"];
  return site === undefined || site === "same-origin" || site === "none" || headers["sec-fetch-mode"] === "navigate";
}
