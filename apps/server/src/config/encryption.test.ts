import { expect, it } from "vitest";
import { decrypt, encrypt } from "./encryption.ts";

it("returns the original text, and never encrypts it the same way twice", () => {
  const first = encrypt("secret-key"), second = encrypt("secret-key");
  expect(decrypt(first)).toBe("secret-key");
  expect(first).not.toBe(second);
  expect(Buffer.from(first, "base64").toString("latin1")).not.toContain("secret-key");
});

it("refuses text that was changed", () => {
  const bytes = Buffer.from(encrypt("secret-key"), "base64");
  bytes[bytes.length - 1] ^= 1;
  expect(() => decrypt(bytes.toString("base64"))).toThrow();
});
