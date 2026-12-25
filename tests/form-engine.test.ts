import type { FillInstruction } from "@jobpilot/contracts";
import type { Browser } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { launchChrome } from "../apps/server/src/integrations/browser/chrome.ts";
import { openForm, type FormPage } from "../apps/server/src/integrations/browser/form-page.ts";
import { startTestForms } from "./test-form/server.ts";

let browser: Browser;
let forms: Awaited<ReturnType<typeof startTestForms>>;
beforeAll(async () => { [browser, forms] = await Promise.all([launchChrome(), startTestForms()]); });
afterAll(async () => { await browser?.close(); await forms?.stop(); });

async function onForm<T>(address: string, use: (form: FormPage) => Promise<T>): Promise<T> {
  const form = await openForm(browser, `${forms.url}/${address}`);
  try { return await use(form); } finally { await form.close(); }
}
const pdf = (name: string) => ({ name, type: "application/pdf", base64: Buffer.from("%PDF-1.4 test").toString("base64") });
const submit = async (form: FormPage) => {
  await form.page.evaluate(() => document.querySelector("form")?.setAttribute("novalidate", "")); // Chrome would not send an empty form
  await form.submit();
  // A slow computer needs longer. A page that stays silent keeps showing the form.
  for (let waited = 0; waited < 2000 && (await form.outcome()).state === "form"; waited += 200) await form.page.waitForTimeout(200);
  return form.outcome();
};

const PLACE = "Melbourne, Victoria, Australia";
/** For each platform: the fields that must be found, a full set of answers, and what the site must receive. */
const CASES: Record<string, { fields: unknown[][]; fill: FillInstruction[]; sent: Record<string, string> }> = {
  greenhouse: {
    fields: [
      ["First Name", "text", true, []], ["Last Name", "text", true, []], ["Email", "text", true, []],
      ["Country", "combobox", true, ["United States +1", "Australia +61", "India +91"]], ["Phone", "text", true, []], ["Location (City)", "typeahead", true, []],
      ["Resume/CV", "resume", true, []], ["Cover Letter", "cover_letter", false, []],
      ["Are you authorised to work in Australia?", "combobox", true, ["Yes", "No"]], ["How did you hear about this job?", "combobox", true, ["Job Board", "Social Media", "Company Website"]],
      ["Which languages do you speak?", "combobox", false, ["English", "Hindi", "Marathi"]], ["Privacy notice: Acknowledge", "checkbox", true, ["Yes", "No"]],
      ["What excites you about this job?", "textarea", true, []],
    ],
    fill: [
      { key: "first name", values: ["Asha"] }, { key: "last name", values: ["Rao"] }, { key: "email", values: ["asha@example.com"] }, { key: "country", values: ["Australia +61"] },
      { key: "phone", values: ["+61 400 000 000"] }, { key: "location (city)", values: ["Melbourne, Australia"] }, { key: "are you authorised to work in australia?", values: ["No"] },
      { key: "how did you hear about this job?", values: ["Company Website"] }, { key: "which languages do you speak?", values: ["Hindi", "English"] }, { key: "privacy notice: acknowledge", values: ["Yes"] },
      { key: "what excites you about this job?", values: ["The team.\nAnd the work."] }, { key: "cover letter", file: pdf("letter.pdf") }, { key: "resume/cv", file: pdf("resume.pdf") },
    ],
    sent: {
      "First Name": "Asha", "Last Name": "Rao", Email: "asha@example.com", Country: "Australia +61", Phone: "+61 400 000 000", "Location (City)": PLACE, "Resume/CV": "resume.pdf", "Cover Letter": "letter.pdf",
      "Are you authorised to work in Australia?": "No", "How did you hear about this job?": "Company Website", "Which languages do you speak?": "Hindi; English", "Privacy notice": "Acknowledge",
      "What excites you about this job?": "The team.\nAnd the work.",
    },
  },
  lever: {
    fields: [
      ["Resume/CV", "resume", true, []], ["Full name", "text", true, []], ["Email", "text", true, []], ["Phone", "text", true, []], ["Current location", "typeahead", true, []], ["LinkedIn URL", "text", false, []],
      ["Notice period", "select", true, ["2 weeks", "4 weeks"]], ["Do you need visa sponsorship?", "radio", true, ["Yes", "No"]], ["Which tools have you used?", "checkboxes", false, ["Jira", "Figma", "Excel"]],
      ["Add a cover letter or anything else you want to share.", "textarea", false, []],
    ],
    fill: [
      { key: "resume/cv", file: pdf("resume.pdf") }, { key: "full name", values: ["Asha Rao"] }, { key: "email", values: ["asha@example.com"] }, { key: "phone", values: ["0400000000"] },
      { key: "current location", values: ["Melbourne, Australia"] }, { key: "notice period", values: ["4 weeks"] }, { key: "do you need visa sponsorship?", values: ["No"] }, { key: "which tools have you used?", values: ["Jira", "Excel"] },
    ],
    sent: {
      resume: "resume.pdf", name: "Asha Rao", email: "asha@example.com", phone: "0400000000", location: PLACE, selectedLocation: PLACE, "cards[1][field0]": "4", "cards[1][field1]": "No", "cards[1][field2]": "Jira; Excel",
    },
  },
  ashby: {
    fields: [
      ["Full Name", "text", true, []], ["Email", "text", true, []], ["Resume", "resume", true, []], ["Phone Number", "text", true, []],
      ["Phone Number: Do you agree to receive text messages about your application?", "radio", false, ["Yes - I consent", "No - I do not consent"]], ["Location", "typeahead", true, []],
      ["Will you now or in the future require visa sponsorship?", "buttons", true, ["Yes", "No"]], ["Can you work from our office?", "radio", false, ["Yes, I live nearby", "No"]],
      ["Which communities do you belong to?", "checkboxes", false, ["Veteran", "Parent", "Prefer not to say"]], ["I certify that my answers are true.: I confirm", "checkbox", true, ["Yes", "No"]],
    ],
    fill: [
      { key: "full name", values: ["Asha Rao"] }, { key: "email", values: ["asha@example.com"] }, { key: "resume", file: pdf("resume.pdf") }, { key: "phone number", values: ["+61400000000"] },
      { key: "phone number: do you agree to receive text messages about your application?", values: ["No - I do not consent"] }, { key: "location", values: ["Melbourne, Australia"] },
      { key: "will you now or in the future require visa sponsorship?", values: ["No"] }, { key: "can you work from our office?", values: ["Yes, I live nearby"] },
      { key: "which communities do you belong to?", values: ["Parent"] }, { key: "i certify that my answers are true.: i confirm", values: ["Yes"] },
    ],
    sent: {
      "Full Name": "Asha Rao", Email: "asha@example.com", Resume: "resume.pdf", "Phone Number": "+61400000000", "Text messages": "No - I do not consent", Location: PLACE,
      "Will you now or in the future require visa sponsorship?": "No", "Can you work from our office?": "Yes, I live nearby", "Which communities do you belong to?": "Parent", "I certify": "I confirm",
    },
  },
};

describe.concurrent.each(Object.entries(CASES))("%s", (platform, { fields, fill, sent }) => {
  it("finds every field with its options", () => onForm(`${platform}/1`, async (form) => {
    expect((await form.read()).map(({ label, kind, required, options }) => [label, kind, required, options])).toEqual(fields);
    expect((await form.outcome()).state).toBe("form");
  }));

  it("fills everything, reads it back, and the site receives exactly that", () => onForm(`${platform}/sent`, async (form) => {
    await form.read(); // as the workers do, since reading opens every list
    const { results } = await form.fill(fill);
    expect(results.filter((result) => !result.ok)).toEqual([]);
    const received = () => forms.submissions.filter((submission) => submission.platform === platform && submission.job === "sent");
    expect(received()).toHaveLength(0); // filling never submits
    expect((await submit(form)).state).toBe("confirmed");
    expect(received()[0].answers).toMatchObject(sent);
  }));

  it("can fill the same form twice without changing the choices", () => onForm(`${platform}/1`, async (form) => {
    const answers = fill.filter(({ file }) => !file);
    await form.fill(answers);
    expect((await form.fill(answers)).results.filter((result) => !result.ok)).toEqual([]);
  }));

  it("reports answers that do not fit instead of guessing", () => onForm(`${platform}/1`, async (form) => {
    const choice = fields.find(([, , , options]) => (options as string[]).length)![0] as string;
    const place = fields.find(([, kind]) => kind === "typeahead")![0] as string;
    const { results } = await form.fill([{ key: choice.toLowerCase(), values: ["Not offered"] }, { key: place.toLowerCase(), values: ["Melbourne, India"] }, { key: "no such field", values: ["x"] }]);
    expect(results.map(({ ok }) => ok)).toEqual([false, false, false]);
  }));

  it("waits for the site while it is still sending, although the advert thanks people too", () => onForm(`${platform}/slow?after=slow`, async (form) => {
    expect((await submit(form)).state).toBe("confirmed");
    expect(forms.submissions.filter((submission) => submission.platform === platform && submission.job === "slow")).toHaveLength(1);
  }));

  it("does not take the advert's own thanks on the next page for a confirmation", () => onForm(`${platform}/1?after=advert`, async (form) => {
    await form.page.evaluate(() => document.querySelector("form")?.setAttribute("novalidate", ""));
    await form.submit();
    await form.page.waitForURL("**/advert");
    expect((await form.outcome()).state).toBe("form");
  }));

  it.each([["captcha", "captcha"], ["code", "code"], ["error", "errors"], ["silent", "form"]])("recognises %s after Submit", (after, state) =>
    onForm(`${platform}/1?after=${after}`, async (form) => { expect((await submit(form)).state).toBe(state); }));
});

it.concurrent("reports a question that appears only after another is answered", () => onForm("ashby/1", async (form) => {
  const { fields } = await form.fill([{ key: "will you now or in the future require visa sponsorship?", values: ["Yes"] }]);
  expect(fields.find(({ label }) => label === "Which visa do you hold?")).toMatchObject({ required: true });
}));

it.concurrent("reads the explanation beside a question", () => onForm("ashby/1", async (form) => {
  expect((await form.read()).find(({ key }) => key === "can you work from our office?")?.help).toBe("We work together in person three days a week.");
}));

it.concurrent("tells the three ways of taking a cover letter apart", async () => {
  const kindOf = (letter: string) => onForm(`greenhouse/1?letter=${letter}`, async (form) => (await form.read()).find(({ label }) => /cover letter/i.test(label))?.kind);
  expect(await Promise.all(["file", "text", "none"].map(kindOf))).toEqual(["cover_letter", "textarea", undefined]);
});
