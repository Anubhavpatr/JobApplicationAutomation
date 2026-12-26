import { STEP_STATUSES } from "@jobpilot/contracts";
import { expect, it } from "vitest";
import { UnavailableError, UserFacingError } from "../../errors/user-facing-error.ts";
import { AiError } from "../../integrations/ai/ai-provider.ts";
import { ChromeError } from "../../integrations/browser/shared-chrome.ts";
import { canBecome, decide, pauseSeconds, topicOf } from "./steps.rules.ts";

it("allows exactly the changes of status in the specification", () => {
  const allowed = STEP_STATUSES.flatMap((from) => STEP_STATUSES.filter((to) => canBecome(from, to)).map((to) => `${from} > ${to}`));
  expect(allowed).toEqual([
    "pending > published", "published > pending", "published > processing", "processing > retrying", "processing > waiting", "processing > done", "processing > failed",
    "retrying > processing", "retrying > failed", "waiting > pending", "failed > pending",
  ]);
});

it.each([
  ["a missing key", new UserFacingError("Add a key", 409), "waiting"],
  ["a provider that refuses everything", new AiError("Limit reached", "limit"), "waiting"],
  ["no Chrome", new ChromeError("not found"), "waiting"],
  ["a payment service that does not answer", new UnavailableError("No answer"), "waiting"],
  ["a closed job", new UserFacingError("The company closed this job."), "failed"],
  ["a page without a form", new Error("No application form was found on this page"), "failed"],
  ["a page that is too slow", new Error("page.goto: Timeout 45000ms exceeded"), "retrying"],
  ["a reply that was unusable twice", new AiError("Unusable", "reply"), "failed"],
  ["something unknown", "text", "retrying"],
])("after %s, the step is %s", (_, error, to) => { expect(decide(error, 1).to).toBe(to); });

it("tries again with growing pauses, and gives up after the fifth attempt", () => {
  expect([1, 2, 3, 4].map((attempts) => pauseSeconds(attempts))).toEqual([5, 15, 45, 135]);
  expect(decide(new Error("x"), 4).to).toBe("retrying");
  expect(decide(new Error("x"), 5).to).toBe("failed");
  expect(decide(new AiError("Limit reached", "limit"), 50).to).toBe("waiting"); // not the step's fault
});

it("puts only AI work that a user is watching ahead", () => {
  expect([topicOf("suggest_titles"), topicOf("suggest_titles", true), topicOf("read_resume"), topicOf("fill_form", true)]).toEqual(["ai-requests", "ai-priority", "ai-priority", "forms"]);
});
