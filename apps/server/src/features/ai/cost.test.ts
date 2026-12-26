import { expect, it } from "vitest";
import { costOf } from "./cost.ts";

const price = { inputPrice: 4, cachedPrice: 0.2, outputPrice: 20 };
const none = { input: 0, cached: 0, written: 0, output: 0 };

it("counts in millionths of a dollar", () => {
  expect(costOf({ ...none, input: 1_000_000 }, price)).toBe(4_000_000);
  expect(costOf({ input: 1000, cached: 5000, written: 400, output: 300 }, price)).toBe(4000 + 1000 + 2000 + 6000);
});
it("rounds up, so that nothing with a cost is free", () => {
  expect(costOf({ ...none, cached: 1 }, price)).toBe(1);
  expect(costOf(none, price)).toBe(0);
  expect(costOf({ ...none, input: 3 }, { ...price, inputPrice: 0.1 * 10 })).toBe(3);
});
