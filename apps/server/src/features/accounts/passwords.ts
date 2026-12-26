import { randomInt } from "node:crypto";
import { readFileSync } from "node:fs";
import { SHORTEST_PASSWORD } from "@jobpilot/contracts";
import argon2 from "argon2";

/** Values recommended by OWASP for Argon2id: 19 MB of memory and 2 rounds, about a twentieth of a second. */
const COST = { type: argon2.argon2id, memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const;
const common = new Set(readFileSync(new URL("./data/common-passwords.txt", import.meta.url), "utf8").split(/\r?\n/).filter(Boolean));

export const hashPassword = (password: string) => argon2.hash(password, COST);

/** Takes equally long when there is no account or no password, so the time does not reveal which accounts exist. */
export async function isPassword(hash: string | null | undefined, password: string): Promise<boolean> {
  const matches = await argon2.verify(hash ?? (await nobody()), password);
  return matches && Boolean(hash);
}
let nobodysHash: Promise<string> | undefined;
const nobody = () => (nobodysHash ??= hashPassword(temporaryPassword()));

/** Says what is wrong with a new password, or nothing if it is good. `known` are words others can guess, such as the user's name. */
export function passwordProblem(password: string, known: (string | null)[] = []): string | undefined {
  if (password.length < SHORTEST_PASSWORD) return `Use at least ${SHORTEST_PASSWORD} characters.`;
  const plain = password.toLowerCase();
  const letters = plain.replace(/[^a-z]/g, "");
  if (common.has(plain) || (letters.length > 3 && common.has(letters))) return "This password is too common. Choose another one, for example four unrelated words.";
  if (new Set(plain).size < 5) return "This password repeats too few characters.";
  if (known.some((word) => word && word.length > 3 && plain.replaceAll(word.toLowerCase(), "").length < 6)) return "This password is too close to your name or email address.";
  return undefined;
}

const EASY_TO_READ = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // without 0, O, 1, l, I and similar
/** Four groups of four, which can be read out over the phone. */
export const temporaryPassword = () => Array.from({ length: 4 }, () => Array.from({ length: 4 }, () => EASY_TO_READ[randomInt(EASY_TO_READ.length)]).join("")).join("-");
