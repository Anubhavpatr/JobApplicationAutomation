import { expect, it } from "vitest";
import { hashPassword, isPassword, passwordProblem, temporaryPassword } from "./passwords.ts";

it("stores only a salted hash, and recognises the password", async () => {
  const [first, second] = await Promise.all([hashPassword("correct horse battery"), hashPassword("correct horse battery")]);
  expect(first).toMatch(/^\$argon2id\$/);
  expect(first).not.toContain("correct");
  expect(first).not.toBe(second);
  expect(await isPassword(first, "correct horse battery")).toBe(true);
  expect(await isPassword(first, "correct horse batterY")).toBe(false);
  expect(await isPassword(null, "correct horse battery")).toBe(false);
  expect(await isPassword(undefined, "")).toBe(false);
});

it.each([["short"], ["password1234"], ["aaaaaaaaaaaaaa"], ["asharaoasharao1", "Asha", "asharao"]])("refuses the weak password %s", (password, ...known) => {
  expect(passwordProblem(password, known)).toBeTruthy();
});
it("accepts long phrases, whatever the name is", () => {
  expect(passwordProblem("purple kettle sings loudly", ["Asha", null])).toBeUndefined();
  expect(passwordProblem("asha owns nine green ladders", ["Asha"])).toBeUndefined();
});

it("makes temporary passwords that pass its own rules and never repeat", () => {
  const made = Array.from({ length: 200 }, temporaryPassword);
  expect(new Set(made).size).toBe(200);
  for (const password of made) expect(password).toMatch(/^([a-zA-Z2-9]{4}-){3}[a-zA-Z2-9]{4}$/);
});
