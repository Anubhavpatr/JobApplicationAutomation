import type { Answer, FormField } from "@jobpilot/contracts";
import { describe, expect, it } from "vitest";
import { createOutcomeReader, findBlockers, findChanges } from "./submission.rules.ts";

const field = (key: string, change: Partial<FormField> = {}): FormField => ({ key, label: key, help: "", kind: "text", required: true, options: [], multiple: false, ...change });
const answer = (key: string, ...values: string[]): Answer => ({ key, values, source: "saved" });

describe("findChanges", () => {
  const reviewed = [field("name"), field("tool", { kind: "radio", options: ["A", "B"] }), field("extra", { required: false }), field("cv", { kind: "resume" })];
  const answers = [answer("name", "Asha"), answer("tool", "A"), answer("extra")];
  const changes = (now: FormField[]) => findChanges(reviewed, now, answers);
  it("accepts the same form, in any order, and new optional questions", () => expect(changes([...reviewed.toReversed(), field("new", { required: false })])).toEqual([]));
  it("notices everything that makes the approved answers unfit", () => {
    expect(changes([...reviewed, field("new")])).toHaveLength(1);
    expect(changes([...reviewed, field("portfolio", { kind: "file" })])).toHaveLength(1);
    expect(changes(reviewed.map((item) => ({ ...item, required: true })))).toEqual(['"extra" is required now.']);
    expect(changes(reviewed.filter(({ key }) => key !== "name"))).toHaveLength(1);
    expect(changes(reviewed.map((item) => (item.key === "tool" ? { ...item, options: ["B", "C"] } : item)))).toHaveLength(1);
  });
});

it("hands over what JobPilot cannot or may not fill in", () => {
  const fields = [field("name"), field("letter", { kind: "cover_letter" }), field("cv", { kind: "resume" })];
  expect(findBlockers(fields, [answer("name", "Asha")], true, [{ key: "name", ok: true }])).toEqual([]);
  expect(findBlockers(fields, [answer("name", "Asha")], false, [{ key: "cv", ok: false }])).toHaveLength(2);
  expect(findBlockers([...fields, field("work sample", { kind: "file" })], [answer("name")], true, [])).toHaveLength(2);
});

describe("createOutcomeReader", () => {
  const form = { state: "form", detail: "" } as const;
  const error = (detail: string) => ({ state: "errors", detail }) as const;
  it("needs proof", () => {
    const read = createOutcomeReader(form);
    expect(read(form, 0)).toBeUndefined();
    expect(read(undefined, 100)).toBeUndefined();
    expect(read(form, 60_000)).toBeUndefined();
    expect(read({ state: "confirmed", detail: "Thank you" }, 60_100)?.state).toBe("submitted");
  });
  it("believes an error only if it is new and stays", () => {
    const read = createOutcomeReader(error("Old message"));
    expect(read(error("Old message"), 0)).toBeUndefined();
    expect(read(error("Old message"), 9_000)).toBeUndefined();
    expect(read(error("Phone is wrong"), 10_000)).toBeUndefined();
    expect(read(form, 11_000)).toBeUndefined();
    expect(read(error("Phone is wrong"), 12_000)).toBeUndefined();
    expect(read(error("Phone is wrong"), 15_000)?.state).toBe("needs_you");
  });
});
