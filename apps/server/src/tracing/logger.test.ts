import { expect, it, vi } from "vitest";
import { traced } from "./context.ts";
import { allowedFields, describeError, log } from "./logger.ts";

const PRIVATE = { resume: "Asha Rao, Pune", password: "purple kettle", key: "sk-secret", email: "asha@example.com" };

function lines(task: () => void) {
  const written: string[] = [];
  const spy = vi.spyOn(process.stdout, "write").mockImplementation((text) => { written.push(String(text)); return true; });
  try { task(); } finally { spy.mockRestore(); }
  return written.join("");
}

it("never writes a resume, password or key, wherever it is passed", () => {
  const error = Object.assign(new TypeError(`duplicate value ${JSON.stringify(PRIVATE)}`, { cause: Object.assign(new Error(PRIVATE.email), { code: "23505" }) }), { detail: PRIVATE });
  const text = lines(() => {
    log.warn("Something failed", { ...PRIVATE, status: PRIVATE, application: 7 } as object, error);
    log.error("Something else failed", {}, PRIVATE.resume);
  });
  for (const secret of Object.values(PRIVATE)) expect(text).not.toContain(secret);
  expect(text).toContain("application=7");
  expect(text).toContain("error=TypeError");
  expect(text).toContain("cause=Error 23505");
});

it("adds the tracing number and the IDs of the running work", async () => {
  const text = lines(() => traced({ trace: "abc", account: 3 }, () => traced({ application: 5 }, () => log.warn("Started"))));
  expect(text).toMatch(/trace=abc account=3 application=5/);
});

it("keeps only short plain values with known names", () => {
  expect(allowedFields({ step: "x".repeat(500), count: 3, status: true, reason: { a: 1 }, other: "no" })).toEqual({ step: "x".repeat(200), count: 3, status: true });
});

it("says where in our code an error came from", () => {
  const error = new Error("text");
  error.stack = "Error: text\n    at x (node_modules/pg/client.js:1:2)\n    at run (C:\\code\\apps\\server\\src\\features\\jobs\\ranking.ts:12:3)";
  expect(describeError(error)).toEqual({ error: "Error", at: "src/features/jobs/ranking.ts:12:3" });
});
