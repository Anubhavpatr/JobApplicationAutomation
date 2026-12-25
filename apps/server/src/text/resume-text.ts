import type { Resume } from "@jobpilot/contracts";

const line = (...parts: string[]) => parts.filter(Boolean).join(", ");
const dates = (start: string, end: string) => (start || end ? `(${start || "?"} to ${end || "present"})` : "");

/**
 * The master resume as numbered text. Every AI request about it uses this same text, so providers can charge less for
 * repeating it. It has no name or contact details, because the AI does not need them.
 */
export const resumeText = (resume: Resume) => write(resume, true);

/** Only what the resume itself says. Claims are checked against this, because our own numbers would count as facts. */
export const resumeFacts = (resume: Resume) => write(resume, false);

function write({ summary, skills, experience, projects, education, certifications }: Resume, numbered: boolean): string {
  const name = (kind: string, index: number) => (numbered ? `${kind} ${index + 1}: ` : "");
  const bullets = (entry: number, list: string[]) => list.map((text, index) => (numbered ? `  ${entry + 1}.${index + 1} ${text}` : `  ${text}`));
  return [
    summary && `SUMMARY\n${summary}`,
    skills.length && `SKILLS\n${skills.join(", ")}`,
    experience.length && ["EXPERIENCE", ...experience.flatMap((role, index) => [`${name("Role", index)}${line(role.title, role.company, role.location)} ${dates(role.start, role.end)}`, ...bullets(index, role.bullets)])].join("\n"),
    projects.length && ["PROJECTS", ...projects.flatMap((project, index) => [`${name("Project", index)}${project.name}`, ...bullets(index, project.bullets)])].join("\n"),
    education.length && ["EDUCATION", ...education.map((item) => `${line(item.degree, item.school, item.details)} ${dates(item.start, item.end)}`)].join("\n"),
    certifications.length && ["CERTIFICATIONS", ...certifications].join("\n"),
  ].filter(Boolean).join("\n\n");
}
