import { z } from "zod";

const text = z.string();

export const FactsSchema = z.object({
  fullName: text, firstName: text, lastName: text, preferredName: text,
  email: text, phone: text, city: text, country: text,
  linkedin: text, github: text, website: text,
  currentCompany: text, currentTitle: text,
});
export type Facts = z.infer<typeof FactsSchema>;

export const ExperienceSchema = z.object({
  id: text, company: text, title: text, location: text, start: text, end: text, bullets: z.array(text),
});
export const ProjectSchema = z.object({ id: text, name: text, link: text, bullets: z.array(text) });
export const EducationSchema = z.object({ school: text, degree: text, start: text, end: text, details: text });

/** The master resume: the only source of truth for tailored documents and answers. */
export const ResumeSchema = z.object({
  summary: text,
  skills: z.array(text),
  experience: z.array(ExperienceSchema),
  projects: z.array(ProjectSchema),
  education: z.array(EducationSchema),
  certifications: z.array(text),
});
export type Resume = z.infer<typeof ResumeSchema>;

export const ProfileSchema = z.object({ facts: FactsSchema, resume: ResumeSchema });
export type Profile = z.infer<typeof ProfileSchema>;

const PHONE = /^\+?[\d\s().-]{6,25}$/;
const LINK = /^(https?:\/\/)?([\w-]+\.)+[a-z]{2,}([/?#]\S*)?$/i;
const required = (message: string) => text.trim().min(1, message);
const blankOr = (pattern: RegExp, message: string) => text.trim().refine((value) => !value || pattern.test(value), message);
const link = blankOr(LINK, "Enter a web address, such as linkedin.com/in/name");

/** What the user may save. Checked by the form and again by the backend. Unknown details may stay blank. */
export const ProfileInputSchema = z.object({
  facts: FactsSchema.extend({
    fullName: required("Enter your full name"),
    email: z.union([z.literal(""), z.email("Enter a valid email address")]),
    phone: blankOr(PHONE, "Enter a phone number, such as +61 400 000 000"),
    linkedin: link, github: link, website: link,
  }),
  resume: ResumeSchema.extend({
    experience: z.array(ExperienceSchema.extend({ title: required("Enter the job title"), company: required("Enter the company") })),
    projects: z.array(ProjectSchema.extend({ name: required("Enter the project name") })),
    education: z.array(EducationSchema.extend({ school: required("Enter the school") })),
  }),
});

export const ProfileViewSchema = z.object({ profile: ProfileSchema, saved: z.boolean() });
export type ProfileView = z.infer<typeof ProfileViewSchema>;
export const SkillInputSchema = z.object({ skill: z.string().trim().min(1).max(100) });
export const ReadResumeReplySchema = z.object({ profile: ProfileSchema });

export const emptyProfile = (): Profile => ({
  facts: {
    fullName: "", firstName: "", lastName: "", preferredName: "", email: "", phone: "", city: "", country: "",
    linkedin: "", github: "", website: "", currentCompany: "", currentTitle: "",
  },
  resume: { summary: "", skills: [], experience: [], projects: [], education: [], certifications: [] },
});
