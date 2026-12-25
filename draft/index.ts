export type Ats = "greenhouse" | "lever" | "ashby";

export type FieldKind =
  | "text" | "textarea" | "select" | "combobox" | "typeahead"
  | "radio" | "checkbox" | "checkboxes" | "buttons" | "resume" | "cover_letter" | "file";

export interface FormField {
  key: string;
  label: string;
  kind: FieldKind;
  required: boolean;
  options: string[];
}

export type AnswerValue = string | string[];
export type AnswerSource = "profile" | "saved" | "similar" | "resume" | "draft" | "user" | "file" | "blank";

export interface Answer {
  key: string;
  value: AnswerValue;
  source: AnswerSource;
  /** Why this value was chosen: a resume quote, or the earlier question that matched. */
  evidence?: string;
}

export interface FilePayload { name: string; type: string; base64: string }
export interface FillInstruction { key: string; value?: AnswerValue; file?: FilePayload }
export interface FillResult { key: string; ok: boolean; actual: string }

export type AppStatus =
  | "queued" | "preparing" | "needs_answers" | "ready" | "approved" | "submitting"
  | "submitted" | "needs_manual" | "unconfirmed" | "failed" | "skipped";

export interface ResumeItem {
  id: string; company: string; title: string; location: string; start: string; end: string; bullets: string[];
}
export interface ResumeProject { id: string; name: string; link: string; bullets: string[] }
export interface ResumeEducation { school: string; degree: string; start: string; end: string; details: string }
export interface Resume {
  summary: string;
  skills: string[];
  experience: ResumeItem[];
  projects: ResumeProject[];
  education: ResumeEducation[];
  certifications: string[];
}
export interface Facts {
  fullName: string; firstName: string; lastName: string; preferredName: string;
  email: string; phone: string; city: string; country: string;
  linkedin: string; github: string; website: string;
  currentCompany: string; currentTitle: string;
}

export type ServerEvent =
  | { type: "question"; id: number; text: string }
  | { type: "application"; id: number; status: AppStatus }
  | { type: "refresh"; scope: "jobs" | "sources" | "questions" | "applications" | "settings" }
  | { type: "log"; level: "info" | "error"; message: string };

/** Only these pages ever receive the user's data from the extension. */
export const ATS_HOSTS = ["job-boards.greenhouse.io", "job-boards.eu.greenhouse.io", "boards.greenhouse.io", "jobs.lever.co", "jobs.eu.lever.co", "jobs.ashbyhq.com"];
