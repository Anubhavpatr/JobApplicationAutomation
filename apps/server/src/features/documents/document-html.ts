import type { Facts, Resume } from "@jobpilot/contracts";

const escape = (text: string) => text.replace(/[&<>"]/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[character]!);
const join = (parts: string[], separator: string) => parts.filter(Boolean).map(escape).join(separator);
const dates = (start: string, end: string) => escape(start || end ? [start, end || "Present"].filter(Boolean).join(" – ") : "");

const STYLE = `@page{size:A4;margin:16mm 18mm}body{font:10.2pt/1.4 Calibri,Carlito,Arial,sans-serif;color:#1a1a1a;margin:0}
h1{font-size:20pt;line-height:1.2;margin:0}h2{font-size:10.5pt;margin:12pt 0 4pt;border-bottom:.75pt solid #888;padding-bottom:1pt;break-after:avoid}
.contact{margin:2pt 0 0;color:#333}.row{display:flex;justify-content:space-between;gap:12pt;margin-top:6pt;break-after:avoid}.row span{white-space:nowrap;color:#333}
ul{margin:2pt 0 0;padding-left:14pt}li{margin:1.2pt 0;break-inside:avoid}p{margin:0}
.letter{font-size:10.8pt;line-height:1.5}.letter p{margin:0 0 9pt}.letter .contact{margin:2pt 0 20pt}`;

const page = (title: string, body: string, name = "") => `<!doctype html><html lang="en"><meta charset="utf-8"><title>${escape(title)}</title><style>${STYLE}</style><body class="${name}">${body}</body></html>`;

function heading(facts: Facts) {
  const links = [facts.linkedin, facts.github, facts.website].map((link) => link.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, ""));
  return `<h1>${escape(facts.fullName)}</h1><p class="contact">${join([facts.email, facts.phone, [facts.city, facts.country].filter(Boolean).join(", "), ...links], "  |  ")}</p>`;
}

export function resumeHtml(facts: Facts, resume: Resume): string {
  const list = (items: string[]) => (items.length ? `<ul>${items.map((item) => `<li>${escape(item)}</li>`).join("")}</ul>` : "");
  const section = (title: string, body: string) => (body ? `<h2>${title}</h2>${body}` : "");
  const row = (main: string, rest: string, side: string) => `<div class="row"><div><b>${escape(main)}</b>${rest && `, ${escape(rest)}`}</div><span>${side}</span></div>`;
  return page(`${facts.fullName} - Resume`, [
    heading(facts),
    section("Summary", resume.summary && `<p>${escape(resume.summary)}</p>`),
    section("Skills", resume.skills.length ? `<p>${join(resume.skills, ", ")}</p>` : ""),
    section("Experience", resume.experience.map((role) => row(role.title, [role.company, role.location].filter(Boolean).join(", "), dates(role.start, role.end)) + list(role.bullets)).join("")),
    section("Projects", resume.projects.map((project) => row(project.name, "", escape(project.link)) + list(project.bullets)).join("")),
    section("Education", resume.education.map((item) => row(item.degree || item.school, item.degree ? item.school : "", join([item.start, item.end], " – ")) + (item.details ? `<p>${escape(item.details)}</p>` : "")).join("")),
    section("Certifications", list(resume.certifications)),
  ].join("\n"));
}

export const letterHtml = (facts: Facts, letter: string) =>
  page(`${facts.fullName} - Cover letter`, `${heading(facts)}${letter.split(/\n{2,}/).map((paragraph) => `<p>${escape(paragraph).replaceAll("\n", "<br>")}</p>`).join("")}`, "letter");
