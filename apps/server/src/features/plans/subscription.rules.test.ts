import { expect, it } from "vitest";
import { whatHappened, type Standing } from "./subscription.rules.ts";

const end = new Date();
const standing = (status: Standing["status"], plan: number | null = 1, endsAt: Date | null = null): Standing => ({ status, plan, endsAt });

it.each<[string, Standing, Standing, string[]]>([
  ["a first payment", standing("none", null), standing("active"), ["subscription started"]],
  ["paying again after the end", standing("ended", 1, end), standing("active"), ["subscription started"]],
  ["another plan", standing("active", 1), standing("active", 2), ["subscription changed"]],
  ["cancelling", standing("active"), standing("active", 1, end), ["subscription cancelled"]],
  ["taking that back", standing("active", 1, end), standing("active"), ["subscription continued"]],
  ["the end", standing("active", 1, end), standing("ended", 1, end), ["subscription ended"]],
  ["the same news again", standing("active", 1, end), standing("active", 1, end), []],
  ["a month that is not paid yet", standing("active"), standing("unpaid"), []],
])("records %s", (_, before, after, kinds) => { expect(whatHappened(before, after)).toEqual(kinds); });
