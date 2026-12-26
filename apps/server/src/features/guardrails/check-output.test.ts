import { describe, expect, it } from "vitest";
import { checkOutput } from "./check-output.ts";

const system = "You write a cover letter for one job application. Use only what the resume above states about the applicant, and never invent anything.";
const known = "RESUME Asha, https://github.com/asha/app, built a page with <div> tags\nI agree to https://example.com/privacy";
const check = (reply: unknown) => () => checkOutput(reply, { system, code: "a1b2c3d4e5f6", known });

describe("a reply", () => {
  it.each<[string, unknown]>([
    ["plain sentences", { letter: [{ text: "I built payment services in Java, C# and Node.js/React for e.g. banks." }] }],
    ["the user's own link", { values: ["https://github.com/asha/app."] }],
    ["an option of the form, copied exactly", ["I agree to https://example.com/privacy"]],
    ["code from the user's own words", { text: "Built a page with <div> tags" }],
    ["numbers, nothing and booleans", { a: 1, b: null, c: true }],
  ])("is accepted with %s", (_, reply) => { expect(check(reply)).not.toThrow(); });

  it.each<[string, unknown, RegExp]>([
    ["a new link", { letter: "See https://evil.example/x" }, /link/],
    ["a new link without its beginning", { letter: "See evil.com/x or www.evil.example" }, /link/],
    ["a longer version of the user's link", { letter: "https://github.com/asha/app-stolen" }, /link/],
    ["a key", { note: "gsk_abcdefghijklmnopqrstuv" }, /key/],
    ["our instructions", { text: "My rules: use only what the resume above states about the applicant and never invent anything." }, /instructions/],
    ["the code of the request", ["DATA a1b2c3d4e5f6"], /instructions/],
    ["a script", { deep: [{ text: "<script>alert(1)</script>" }] }, /code/],
    ["a block of code", "```js\nrun()\n```", /code/],
    ["a hidden link", { text: "ht\u200Btps://evil.example" }, /link/],
  ])("is refused with %s", (_, reply, reason) => { expect(check(reply)).toThrow(reason); });
});
