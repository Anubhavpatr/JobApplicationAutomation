import { APPLICATION_STATES } from "@jobpilot/contracts";
import { expect, it } from "vitest";
import { canMove, chooseWithinLimit, statesBefore } from "./applications.rules.ts";

it("has no way back to sending once the result is unclear or final", () => {
  for (const state of ["needs_you", "check_result", "submitted", "skipped"] as const) {
    for (const next of ["queued", "ready", "approved", "submitting"] as const) expect(canMove(state, next)).toBe(false);
  }
  expect(APPLICATION_STATES.filter((state) => canMove("submitted", state) || canMove("skipped", state))).toEqual([]);
  expect(statesBefore("submitting")).toEqual(["approved"]);
});

it("takes the best jobs within the limit for each company, whatever its capitals", () => {
  const jobs = [[1, "Acme"], [2, "ACME"], [3, "Beta"], [4, "acme"], [5, "Beta"]].map(([id, company]) => ({ id: id as number, company: company as string }));
  const { chosen, overLimit } = chooseWithinLimit(jobs, 2, new Map([["beta", 1]]), 10);
  expect(chosen.map(({ id }) => id)).toEqual([1, 2, 3]);
  expect(overLimit).toBe(2);
});
