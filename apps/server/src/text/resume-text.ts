import type { Resume } from "@jobpilot/contracts";

const line = (...parts: string[]) => parts.filter(Boolean).join(", ");
const dates = (start: string, end: string) => (start || end ? `(${start || "?"} to ${end || "present"})` : "");
const bullets = (number: number, list: string[]) => list.map((text, index) => `  ${number}.${index + 1} ${text}`);

/**
 * The master resume as numbered text. Every AI request about it uses this same text, so providers can charge less for
 * repeating it. It has no name or contact details, because the AI does not need them.
 */
export function resumeText({ summary, skills, experience, projects, education, certifications }: Resume): string {
  return [
    summary && `SUMMARY\n${summary}`,
    skills.length && `SKILLS\n${skills.join(", ")}`,
    experience.length && ["EXPERIENCE", ...experience.flatMap((role, index) => [`Role ${index + 1}: ${line(role.title, role.company, role.location)} ${dates(role.start, role.end)}`, ...bullets(index + 1, role.bullets)])].join("\n"),
    projects.length && ["PROJECTS", ...projects.flatMap((project, index) => [`Project ${index + 1}: ${project.name}`, ...bullets(index + 1, project.bullets)])].join("\n"),
    education.length && ["EDUCATION", ...education.map((item) => `${line(item.degree, item.school, item.details)} ${dates(item.start, item.end)}`)].join("\n"),
    certifications.length && ["CERTIFICATIONS", ...certifications].join("\n"),
  ].filter(Boolean).join("\n\n");
}
