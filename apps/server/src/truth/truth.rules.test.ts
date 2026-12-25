import { emptyProfile, type Resume } from "@jobpilot/contracts";
import { describe, expect, it } from "vitest";
import { resumeText } from "../text/resume-text.ts";
import { applyTailoring, checkSentences, findUnsupported } from "./truth.rules.ts";

const master: Resume = {
  ...emptyProfile().resume, summary: "Backend engineer who likes payments.", skills: ["Java", "SQL"],
  experience: [{ id: "a", company: "Example Bank", title: "Engineer", location: "Pune", start: "2022", end: "", bullets: ["Built payment services in Java for 40 stores", "Wrote SQL reports", "Helped new colleagues"] }],
};
const text = resumeText(master);

describe("findUnsupported", () => {
  it("accepts the same facts in other words", () => expect(findUnsupported("Developed Java payment services used by 40 stores", master.experience[0].bullets[0])).toEqual([]));
  it.each([
    ["Built payment services in Java for 400 stores", "400"], ["Built payment services in Java for forty-five stores and three banks", "three"], ["Built payment services in Java at Google", "Google"],
    ["Built Kubernetes payment services", "Kubernetes"], ["Led payment services in Java", "Led"], ["Managed payment services", "Managed"], ["Built payment services with 30% less cost", "30%"],
  ])("notices what was added: %s", (claim, added) => {
    const found = findUnsupported(claim, master.experience[0].bullets[0]);
    expect(found).toContain(added);
  });
});

describe("applyTailoring", () => {
  const tailor = (change: object) => applyTailoring(master, { summary: "", skills: [], roles: [], projects: [], ...change }, text);
  it("reorders and rewords, without changing the master resume", () => {
    const before = structuredClone(master);
    const { resume, notes } = tailor({ skills: ["sql"], roles: [{ number: 1, bullets: [{ source: 2, text: "Created SQL reports" }, { source: 1, text: "Built Java payment services for 40 stores" }] }] });
    expect(resume.skills).toEqual(["SQL", "Java"]);
    expect(resume.experience[0].bullets).toEqual(["Created SQL reports", "Built Java payment services for 40 stores"]);
    expect(resume.experience[0]).toMatchObject({ company: "Example Bank", title: "Engineer", start: "2022" });
    expect(notes).toEqual([]);
    expect(master).toEqual(before);
  });
  it("puts the original back for anything invented, and says so", () => {
    const { resume, notes } = tailor({ summary: "Kubernetes expert", skills: ["Kubernetes", "Java"], roles: [{ number: 1, bullets: [{ source: 1, text: "Built Terraform for 900 stores" }, { source: 2, text: "Wrote SQL reports" }] }] });
    expect(JSON.stringify(resume)).not.toMatch(/Kubernetes|Terraform|900/);
    expect(resume.summary).toBe(master.summary);
    expect(notes).toHaveLength(3);
  });
  it("ignores points and roles that do not exist, and never empties a role", () => {
    const { resume } = tailor({ roles: [{ number: 1, bullets: [{ source: 9, text: "x" }, { source: 1, text: "Built it" }] }, { number: 5, bullets: [] }] });
    expect(resume.experience[0].bullets).toEqual(master.experience[0].bullets);
  });
});

describe("checkSentences", () => {
  const job = { company: "Acme", title: "Kubernetes Engineer", description: "We run Kubernetes for 900 hospitals." };
  const check = (sentence: string, about: "applicant" | "job") => checkSentences([{ text: sentence, about }], text, job);
  it("accepts truthful sentences", () => {
    expect(check("I would like to apply for the Kubernetes Engineer role at Acme.", "applicant")).toEqual([]);
    expect(check("At Example Bank I built payment services in Java for 40 stores.", "applicant")).toEqual([]);
    expect(check("Running Kubernetes for 900 hospitals is work that matters.", "job")).toEqual([]);
  });
  it("refuses the advert's skills as the applicant's own, even when labelled as being about the job", () => {
    expect(check("I have used Kubernetes for years.", "applicant")[0]).toContain("Kubernetes");
    expect(check("I’ve worked with Kubernetes in 900 hospitals.", "job")[0]).toContain("Kubernetes");
    expect(check("My background is in Kubernetes.", "job")[0]).toContain("Kubernetes");
  });
  it("refuses facts about the job that the advert does not state", () => expect(check("Acme won the Nobel Prize.", "job")[0]).toContain("Nobel"));
});
