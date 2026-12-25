import type { FormField } from "@jobpilot/contracts";
import { expect, it } from "vitest";
import { findUnfinished } from "./find-unfinished.ts";

const field = (key: string, kind: FormField["kind"] = "text"): FormField => ({ key, label: key, help: "", kind, required: true, options: [], multiple: false });
const letter = { name: "Letter.pdf", type: "application/pdf", base64: "" };

it("lists what JobPilot cannot or may not fill in", () => {
  const fields = [field("name"), field("letter", "cover_letter"), field("cv", "resume")];
  const answers = [{ key: "name", values: ["Asha"] }];
  expect(findUnfinished(fields, { answers, letter }, [{ key: "name", ok: true }])).toEqual([]);
  expect(findUnfinished(fields, { answers, letter: null }, [{ key: "cv", ok: false }])).toHaveLength(2);
  expect(findUnfinished([...fields, field("work sample", "file")], { answers: [{ key: "name", values: [] }], letter }, [])).toHaveLength(2);
});
