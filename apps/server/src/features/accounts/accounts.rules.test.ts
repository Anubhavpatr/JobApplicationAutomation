import { expect, it } from "vitest";
import { isLastAdmin, nextStep, passwordChange } from "./accounts.rules.ts";

it("allows a password change on screen only while the email check is off", () => {
  const account = { hasPassword: true, passwordIsTemporary: false, checksEmail: false };
  expect(passwordChange(account)).toBe("on screen with the current one");
  expect(passwordChange({ ...account, passwordIsTemporary: true })).toBe("on screen");
  expect(passwordChange({ ...account, checksEmail: true })).toBe("by link");
  expect(passwordChange({ ...account, checksEmail: true, passwordIsTemporary: true })).toBe("by link");
  expect(passwordChange({ ...account, hasPassword: false })).toBe("by link");
});

it("asks for the code first, then a new password, then an authenticator app", () => {
  const account = { passwordIsTemporary: true, hasAuthenticator: true, authenticatorRequired: true };
  expect(nextStep(account, { needsCode: true })).toBe("code");
  expect(nextStep(account, { needsCode: false })).toBe("password");
  expect(nextStep({ ...account, passwordIsTemporary: false, hasAuthenticator: false }, { needsCode: false })).toBe("authenticator");
  expect(nextStep({ passwordIsTemporary: false, hasAuthenticator: false, authenticatorRequired: false }, { needsCode: false })).toBeNull();
});

it("knows the last admin that works", () => {
  expect(isLastAdmin({ role: "admin", state: "active" }, 0)).toBe(true);
  expect(isLastAdmin({ role: "admin", state: "active" }, 1)).toBe(false);
  expect(isLastAdmin({ role: "admin", state: "disabled" }, 0)).toBe(false);
  expect(isLastAdmin({ role: "user", state: "active" }, 0)).toBe(false);
});
