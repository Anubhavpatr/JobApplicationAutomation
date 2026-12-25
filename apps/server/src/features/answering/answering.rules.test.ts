import { emptyProfile, type FormField } from "@jobpilot/contracts";
import { describe, expect, it } from "vitest";
import { fitToField, haveSameDetails, nameFollowUps, scopeOf, withoutCompany, wordingOf } from "../questions/questions.rules.ts";
import { answerFromFacts, isOpenEnded, isQuoted, onlyTheUserMayAnswer } from "./answering.rules.ts";

const field = (label: string, change: Partial<FormField> = {}): FormField => ({ key: label.toLowerCase(), label, help: "", kind: "text", required: true, options: [], multiple: false, ...change });
const facts = { ...emptyProfile().facts, fullName: "Asha Rao", email: "a@example.com", phone: "+61 400 000 000", city: "Melbourne", country: "Australia" };
const melbourne = { company: "Acme", placeKeys: ["AU.07.2158177"] };

describe("answerFromFacts", () => {
  it.each([
    ["First Name", "Asha"], ["Surname", "Rao"], ["Full name", "Asha Rao"], ["E-mail address", "a@example.com"], ["Phone Number", "+61 400 000 000"], ["Location (City)", "Melbourne, Australia"], ["Current location", "Melbourne, Australia"],
  ])("%s", (label, value) => expect(answerFromFacts(field(label), facts)?.values).toEqual([value]));
  it("finds the country in a list of dialling codes", () =>
    expect(answerFromFacts(field("Country", { kind: "combobox", options: ["Austria +43", "Australia +61"] }), facts)?.values).toEqual(["Australia +61"]));
  it.each(["Name of your school", "LinkedIn Profile", "Company name", "Emergency contact phone"])("leaves out what is not known: %s", (label) => expect(answerFromFacts(field(label), facts)).toBeUndefined());
});

describe("scopeOf", () => {
  const scope = (label: string, job = melbourne, employers: string[] = [], kind: FormField["kind"] = "radio") => scopeOf({ label, kind }, job, employers).scope;
  it("keeps work permission separate for each country", () => {
    expect(scope("Are you legally authorised to work in the country of this job?")).toBe("place:AU");
    expect(scope("Will you require visa sponsorship?", { company: "Acme", placeKeys: ["IN.19.1277333"] })).toBe("place:IN");
    expect(scope("Are you authorized to work in the US?")).toBe("place:US");
    expect(scope("Do you have the right to work in the United Kingdom?")).toBe("place:GB");
    expect(scope("Do you need sponsorship?", { company: "Acme", placeKeys: [] })).toBe("company:acme");
  });
  it("keeps office questions to the place, and open company questions to the company", () => {
    expect(scope("Are you willing to work from our office 3 days a week?")).toBe("place:AU.07.2158177");
    expect(scope("Why do you want to work at Acme?", melbourne, [], "textarea")).toBe("company:acme");
  });
  it("asks once whether the user has worked at a company, unless they did", () => {
    expect(scope("Have you worked at Acme?")).toBe("everywhere");
    expect(scope("Have you worked at Acme?", melbourne, ["Acme Pty Ltd"])).toBe("company:acme");
    expect(wordingOf(withoutCompany("Have you worked at Acme?", "Acme"))).toBe(wordingOf(withoutCompany("Have you worked at Beta Corp?", "Beta Corp")));
  });
});

describe("nameFollowUps", () => {
  const labels = (...list: string[]) => nameFollowUps(list.map((label) => field(label))).map(({ label }) => label);
  it("tells the same follow-up to two questions apart", () => {
    expect(labels("Do you need a visa?", "If yes, please explain", "Have you been convicted?", "If yes, please explain"))
      .toEqual(["Do you need a visa?", "Do you need a visa? If yes, please explain", "Have you been convicted?", "Have you been convicted? If yes, please explain"]);
    expect(labels("Which tool?", "Other (please specify)", "Please provide more details")).toEqual(["Which tool?", "Which tool? Other (please specify)", "Which tool? Please provide more details"]);
  });
  it("leaves questions alone that say what they are about", () => {
    const own = ["Do you know Java?", "Please describe your experience with Java", "Why do you want this job?", "Other languages you speak"];
    expect(labels(...own)).toEqual(own);
  });
  it("gives a follow-up the scope of its question, and never shares one without a question", () => {
    const scope = (label: string) => scopeOf(field(label), melbourne, []).scope;
    expect(scope("Do you need a visa? If yes, please explain")).toBe("place:AU");
    expect(scope("If yes, please explain")).toBe("company:acme");
  });
});

describe("fitToField", () => {
  const choice = (options: string[], multiple = false) => field("x", { kind: "radio", options, multiple });
  it("uses only what the form offers", () => {
    expect(fitToField(["yes"], choice(["Yes", "No"]))).toEqual(["Yes"]);
    expect(fitToField(["Yes"], choice(["Yes, I live nearby", "No"]))).toEqual(["Yes, I live nearby"]);
    expect(fitToField(["Yes"], choice(["Yes, now", "Yes, later", "No"]))).toBeUndefined();
    expect(fitToField(["Maybe"], choice(["Yes", "No"]))).toBeUndefined();
    expect(fitToField(["C"], choice(["C++", "C#"]))).toBeUndefined();
    expect(fitToField(["a", "b"], choice(["a", "b"]))).toBeUndefined();
    expect(fitToField(["a", "b"], choice(["a", "b"], true))).toEqual(["a", "b"]);
    expect(fitToField(["too long"], field("x", { maxLength: 3 }))).toBeUndefined();
  });
});

it.each([
  ["Do you need sponsorship to work in the US?", "Do you need sponsorship to work in the UK?"], ["Do you have 3 years of Java?", "Do you have 5 years of Java?"],
  ["Are you able to travel?", "Are you unable to travel?"], ["Do you need sponsorship now?", "Will you need sponsorship in the future?"], ["What is your minimum salary?", "What is your maximum salary?"],
])("tells apart: %s | %s", (a, b) => expect(haveSameDetails(a, b)).toBe(false));

it.each([
  "Are you legally authorized to work in Australia?", "Desired salary", "What is your gender?", "Have you ever been convicted?", "I agree to the terms", "Are you at least 18 years of age?",
  "What are your working rights for Australia?", "Are you Aboriginal or Torres Strait Islander?", "What is your notice period?", "How did you hear about this job?",
])("never lets the AI answer: %s", (label) => expect(onlyTheUserMayAnswer(field(label))).toBe(true));
it("lets the AI try ordinary questions", () => {
  expect(onlyTheUserMayAnswer(field("Which programming languages do you know?"))).toBe(false);
  expect(isOpenEnded(field("Why do you want this job?", { kind: "textarea" }))).toBe(true);
  expect(isOpenEnded(field("Expected graduation year"))).toBe(false);
});

it("checks quotes word by word", () => {
  expect(isQuoted("payment services, in Java", "Built payment services in Java")).toBe(true);
  expect(isQuoted("in Java", "Built it in JavaScript")).toBe(false);
  expect(isQuoted("", "anything")).toBe(false);
});
