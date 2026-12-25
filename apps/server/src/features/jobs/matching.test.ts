import { emptyProfile, type Resume } from "@jobpilot/contracts";
import { describe, expect, it } from "vitest";
import { describeJob, scoreJob } from "./job-score.ts";
import { matchSkills, mentions } from "../../text/skills.ts";
import { titleWords } from "./title-words.ts";

describe("titleWords", () => {
  it.each<[string, string[]]>([
    ["Sr. Software Engineer, Payments", ["senior", "software", "engineer", "payments"]],
    ["Full-Stack Developer", ["fullstack", "developer"]], ["Front End Engineer", ["frontend", "engineer"]],
    ["C++ Developer", ["cplusplus", "developer"]], ["C# / .NET Developer", ["csharp", "dotnet", "developer"]],
  ])("%s", (title, words) => expect(titleWords(title)).toEqual(words));
});

describe("mentions", () => {
  it.each<[string, string, boolean]>([
    ["We use Go and Rust", "Go", true], ["Our Go to market team", "Go", false], ["ready to go", "Go", false],
    ["JavaScript only", "Java", false], ["the rest of the team", "REST", false], ["R&D budget", "R", false],
    ["C++ and C#", "C", false], ["C++ and C#", "C#", true], ["spring-boot services", "Spring Boot", true], ["We use .NET.", ".NET", true],
  ])("%s / %s: %s", (text, skill, expected) => expect(mentions(text, skill)).toBe(expected));
});

describe("matching a resume", () => {
  it("knows other names, and skills written outside the skill list", () => {
    const match = matchSkills(["Postgres", "Quarkus"], "Ran services on K8s\nPostgres", "PostgreSQL, Kubernetes, Quarkus and Terraform");
    expect(match).toEqual({ matched: ["PostgreSQL", "Kubernetes", "Quarkus"], missing: ["Terraform"] });
  });
  const resume: Resume = { ...emptyProfile().resume, skills: ["Java", "SQL"] };
  it("scores from 0 to 100, higher for more covered skills", () => {
    const score = (similarity: number, description: string) => scoreJob(similarity, resume, { title: "Engineer", description }).score;
    expect(score(0.65, "Java and SQL")).toBe(100);
    expect(score(-1, "Terraform")).toBe(0);
    expect(score(0.4, "Java and SQL")).toBeGreaterThan(score(0.4, "Java and Terraform"));
    expect(score(0.65, "No known skill")).toBe(100);
  });
  it("skips the company introduction", () => {
    expect(describeJob({ title: "Engineer", description: `${"We are great. ".repeat(20)}Responsibilities: Java. ${"More. ".repeat(80)}` })).toMatch(/^Engineer\nResponsibilities/);
  });
});
