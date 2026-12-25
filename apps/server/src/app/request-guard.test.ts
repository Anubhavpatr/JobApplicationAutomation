import { describe, expect, it } from "vitest";
import { isAllowedRequest } from "./request-guard.ts";

const host = "localhost:4100";
describe("isAllowedRequest", () => {
  it("accepts the dashboard and local tools", () => {
    expect(isAllowedRequest({ host, origin: "http://localhost:4100" }, 4100)).toBe(true);
    expect(isAllowedRequest({ host, "sec-fetch-site": "same-origin" }, 4100)).toBe(true);
    expect(isAllowedRequest({ host }, 4100)).toBe(true);
  });
  it("accepts following a link to the dashboard", () => {
    expect(isAllowedRequest({ host, "sec-fetch-site": "cross-site", "sec-fetch-mode": "navigate" }, 4100)).toBe(true);
  });
  it("refuses other websites, other local apps and DNS rebinding", () => {
    expect(isAllowedRequest({ host, origin: "https://evil.example" }, 4100)).toBe(false);
    expect(isAllowedRequest({ host, origin: "http://localhost:3000" }, 4100)).toBe(false);
    expect(isAllowedRequest({ host, origin: "null" }, 4100)).toBe(false);
    expect(isAllowedRequest({ host, "sec-fetch-site": "cross-site", "sec-fetch-mode": "no-cors" }, 4100)).toBe(false);
    expect(isAllowedRequest({ host: "evil.example:4100" }, 4100)).toBe(false);
    expect(isAllowedRequest({}, 4100)).toBe(false);
  });
  it("needs an origin for WebSockets", () => {
    expect(isAllowedRequest({ host }, 4100, true)).toBe(false);
    expect(isAllowedRequest({ host, origin: "http://localhost:4100" }, 4100, true)).toBe(true);
  });
});
