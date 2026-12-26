import { expect, it } from "vitest";
import { refusal } from "./access.ts";

const user = { role: "user", kind: "dashboard", next: null } as const;
const admin = { ...user, role: "admin" } as const;

it.each([
  ["public", undefined, undefined], ["account", undefined, 401], ["user", undefined, 401], ["admin", undefined, 401], [undefined, undefined, 401],
  ["public", user, undefined], ["account", user, undefined], ["user", user, undefined], ["admin", user, 403], [undefined, user, 403],
  ["public", admin, undefined], ["account", admin, undefined], ["user", admin, 403], ["admin", admin, undefined], [undefined, admin, 403],
] as const)("decides about a %s endpoint", (access, account, status) => {
  expect(refusal(access, {}, account)?.status).toBe(status);
});

it("lets an unfinished sign-in reach only what it needs", () => {
  for (const next of ["code", "password", "authenticator"] as const) {
    expect(refusal("account", {}, { ...user, next })?.status).toBe(403);
    expect(refusal("account", { before: [next] }, { ...user, next })).toBeUndefined();
    expect(refusal("admin", { before: [next] }, { ...user, next })?.status).toBe(403);
  }
  expect(refusal("account", { before: ["password"] }, { ...user, next: "code" })?.status).toBe(403);
});

it("lets the extension reach only what is marked for it", () => {
  const extension = { ...user, kind: "extension" } as const;
  expect(refusal("user", {}, extension)?.status).toBe(403);
  expect(refusal("user", { extension: true }, extension)).toBeUndefined();
});
