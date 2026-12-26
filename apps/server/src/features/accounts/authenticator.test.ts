import { generate } from "otplib";
import { expect, it } from "vitest";
import { checkCode, newSecret, setupAddress } from "./authenticator.ts";

const now = 1_800_000_010_000;
const at = (secret: string, away = 0) => generate({ secret, epoch: now / 1000 + away });

it("accepts each code once, and allows for a clock that is slightly off", async () => {
  const secret = newSecret();
  const step = await checkCode(secret, await at(secret), 0, now);
  expect(step).toBe(Math.floor(now / 30_000));
  expect(await checkCode(secret, await at(secret), step!, now)).toBeUndefined();
  expect(await checkCode(secret, await at(secret, -30), 0, now)).toBe(step! - 1);
  expect(await checkCode(secret, await at(secret, 30), step!, now)).toBe(step! + 1);
});

it("refuses old codes and those of another account", async () => {
  const secret = newSecret();
  expect(await checkCode(secret, await at(secret, -300), 0, now)).toBeUndefined();
  expect(await checkCode(newSecret(), await at(secret), 0, now)).toBeUndefined();
});

it("puts the name and secret into the picture to scan", () => {
  expect(setupAddress("ABCDEFGHIJKLMNOP", "asha@example.com")).toMatch(/^otpauth:\/\/totp\/JobPilot:asha(@|%40)example\.com\?.*secret=ABCDEFGHIJKLMNOP/);
});
