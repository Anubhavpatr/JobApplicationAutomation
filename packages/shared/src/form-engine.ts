/**
 * Reads and fills job application forms. Runs inside the page: injected by the backend's
 * Playwright workers and by the browser extension's content script. No dependencies.
 */
import type { FieldKind, FillInstruction, FillResult, FormField } from "./index.ts";

type El = HTMLElement;
type Input = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
interface Bound { field: FormField; els: El[]; container: El | null }

const CONTAINER = [
  ".ashby-application-form-field-entry", ".application-question", ".custom-question",
  ".file-upload", ".select__container", ".input-wrapper", ".text-input-wrapper", "fieldset",
].join(",");
const IGNORED = [
  "[name='g-recaptcha-response']", "[name='h-captcha-response']", ".iti__search-input",
  "[class*='requiredInput']", ".ashby-application-form-autofill-input-root *",
  ".cc-window *", "[id*='cookie'] *", "[class*='autofill-uploader'] *",
].join(",");

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const clean = (s: string | null | undefined) =>
  (s ?? "").replace(/[✱*]/g, " ").replace(/\(required\)/gi, " ").replace(/\s+/g, " ").trim();
export const same = (a: string, b: string) => clean(a).toLowerCase() === clean(b).toLowerCase();
const isInput = (e: El): e is HTMLInputElement => e.tagName === "INPUT";

async function waitFor<T>(fn: () => T | null | undefined | false, ms: number): Promise<T | null> {
  const end = Date.now() + ms;
  for (;;) {
    const v = fn();
    if (v) return v;
    if (Date.now() > end) return null;
    await sleep(40);
  }
}

function visible(e: El) {
  const s = getComputedStyle(e);
  return s.display !== "none" && s.visibility !== "hidden" && e.getClientRects().length > 0;
}

function byIds(ids: string | null) {
  return clean((ids ?? "").split(/\s+/).map((i) => (i && document.getElementById(i)?.textContent) || "").join(" "));
}

/** Text of a label without the text of controls nested in it (options, buttons, help). */
function labelText(l: Element) {
  const c = l.cloneNode(true) as Element;
  c.querySelectorAll("select,option,button,input,textarea,svg,ul,.application-field,.visually-hidden").forEach((n) => n.remove());
  return clean(c.textContent);
}

function containerTitle(c: El | null): { text: string; el: Element | null } {
  if (!c) return { text: "", el: null };
  const own = byIds(c.getAttribute("aria-labelledby"));
  if (own) return { text: own, el: document.getElementById(c.getAttribute("aria-labelledby")!.split(/\s+/)[0]) };
  for (const s of [".ashby-application-form-question-title", ".application-label .text", ".application-label", "legend", ".upload-label", ".label"]) {
    const el = c.querySelector(s);
    if (el) { const text = labelText(el); if (text) return { text, el }; }
  }
  return { text: "", el: null };
}

function optionLabel(e: El) {
  const l = (e as HTMLInputElement).labels?.[0];
  return clean((l && labelText(l)) || e.getAttribute("aria-label") || (e as HTMLInputElement).value);
}

function requiredBy(els: El[], c: El | null, title: Element | null) {
  if (els.some((e) => (e as HTMLInputElement).required || e.getAttribute("aria-required") === "true")) return true;
  if (c?.getAttribute("aria-required") === "true") return true;
  if (title && (/[✱*]\s*$/.test((title.textContent ?? "").trim()) || /required/i.test(title.className) || title.querySelector(".required"))) return true;
  return (els as HTMLInputElement[]).some((e) => /[✱*]\s*$/.test((e.labels?.[0]?.textContent ?? "").trim()) && els.length === 1);
}

function scan(): Bound[] {
  const out: Bound[] = [];
  const done = new Set<El>();
  const keys = new Map<string, number>();
  const add = (kind: FieldKind, label: string, els: El[], container: El | null, title: Element | null, options: string[] = []) => {
    els.forEach((e) => done.add(e));
    if (!label) label = clean(els[0].getAttribute("placeholder")) || "Unlabelled field";
    const base = `${kind}:${label.toLowerCase().slice(0, 160)}`;
    const n = keys.get(base) ?? 0;
    keys.set(base, n + 1);
    out.push({ field: { key: n ? `${base}#${n}` : base, label, kind, required: requiredBy(els, container, title), options }, els, container });
  };

  for (const e of document.querySelectorAll<El>("input,textarea,select")) {
    if (done.has(e) || e.matches(IGNORED)) continue;
    const type = isInput(e) ? e.type : "";
    if (["hidden", "submit", "button", "reset", "image", "search"].includes(type)) continue;
    const c = e.closest<El>(CONTAINER);
    const title = containerTitle(c);

    // Ashby renders Yes/No as two buttons backed by a hidden checkbox.
    if (type === "checkbox" && c?.matches(".ashby-application-form-field-entry")) {
      const btns = [...c.querySelectorAll<El>("button")].filter((b) => clean(b.textContent));
      if (btns.length >= 2) { done.add(e); add("buttons", title.text, btns, c, title.el, btns.map((b) => clean(b.textContent))); continue; }
    }
    if (type === "radio" || type === "checkbox") {
      const name = (e as HTMLInputElement).name;
      const scope = c?.closest<El>(".ashby-application-form-field-entry") ?? c;
      const inScope = scope ? [...scope.querySelectorAll<HTMLInputElement>(`input[type=${type}]`)] : [];
      const named = name ? [...document.querySelectorAll<HTMLInputElement>(`input[type=${type}]`)].filter((i) => i.name === name) : [];
      const group = named.length > 1 ? named : inScope.length ? inScope : [e as HTMLInputElement];
      if (type === "checkbox" && group.length === 1) {
        const opt = optionLabel(e);
        add("checkbox", title.text && title.text !== opt ? `${title.text} ${opt}`.trim() : opt, [e], c, title.el, ["Yes", "No"]);
      } else {
        const t = scope ? containerTitle(scope) : title;
        add(type === "radio" ? "radio" : "checkboxes", t.text, group, scope, t.el, group.map(optionLabel));
      }
      continue;
    }
    if (type === "file") {
      const hint = `${title.text} ${e.id} ${(e as HTMLInputElement).name}`;
      const kind: FieldKind = /cover/i.test(hint) ? "cover_letter" : /resume|\bcv\b/i.test(hint) ? "resume" : "file";
      if (kind === "file" && !title.text) continue; // the platforms' own "autofill from resume" helpers
      add(kind, title.text || "Attachment", [e], c, title.el);
      continue;
    }
    if (!visible(e)) continue;
    const direct = (e as HTMLInputElement).labels?.[0];
    const label = (direct && labelText(direct)) || byIds(e.getAttribute("aria-labelledby")) || title.text || clean(e.getAttribute("aria-label"));
    const titleEl = direct ?? title.el;
    if (e.tagName === "SELECT") {
      const opts = [...(e as HTMLSelectElement).options].filter((o) => o.value && !o.disabled).map((o) => clean(o.textContent));
      add("select", title.text || label, [e], c, title.el ?? titleEl, opts);
    } else if (e.getAttribute("role") === "combobox" || e.matches(".location-input")) {
      add(e.matches(".select__input") ? "combobox" : "typeahead", label, [e], c, titleEl);
    } else {
      add(e.tagName === "TEXTAREA" ? "textarea" : "text", label, [e], c, titleEl);
    }
  }
  return out;
}

// ---- dropdown widgets ----

const mouse = (e: Element, type: string) => e.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, view: window }));
const press = (e: Element) => { mouse(e, "mousedown"); mouse(e, "mouseup"); mouse(e, "click"); };

function openOptions(input: El): El[] {
  const id = input.getAttribute("aria-controls") || input.getAttribute("aria-owns");
  const list = id ? document.getElementById(id) : null;
  if (list) return [...list.querySelectorAll<El>("[role=option]")];
  const near = input.closest<El>(".select__container,.select-shell,.application-question,.ashby-application-form-field-entry");
  const local = near ? [...near.querySelectorAll<El>("[role=option],.select__option,.dropdown-results > div,.dropdown-location")] : [];
  return local.length ? local : [...document.querySelectorAll<El>("[role=listbox] [role=option]")].filter(visible);
}

async function openMenu(input: El) {
  input.focus();
  if (!openOptions(input).length) mouse(input.closest(".select__control") ?? input, "mousedown");
  await waitFor(() => openOptions(input).length, 900);
  return openOptions(input);
}

function closeMenu(input: El) {
  input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  input.blur();
}

function setValue(e: Input, v: string) {
  const proto = e.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : e.tagName === "SELECT" ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(e, v); // the native setter, so React notices
  e.dispatchEvent(new Event("input", { bubbles: true }));
  e.dispatchEvent(new Event("change", { bubbles: true }));
}

const comboValue = (e: El) => {
  const box = e.closest<El>(".select__control");
  const chosen = box ? [...box.querySelectorAll<El>(".select__single-value,.select__multi-value__label")].map((x) => clean(x.textContent)) : [];
  return chosen.length ? chosen.join(", ") : clean((e as HTMLInputElement).value);
};

// ---- public API ----

/** Lists every field. Opens dropdowns briefly, because their options only exist while open. */
export async function extract(): Promise<FormField[]> {
  await waitFor(() => document.querySelector("input[type=file]"), 15000);
  await sleep(300);
  const bound = scan();
  for (const b of bound) {
    if (b.field.kind !== "combobox") continue;
    b.field.options = (await openMenu(b.els[0])).map((o) => clean(o.textContent)).filter(Boolean);
    closeMenu(b.els[0]);
    if (!b.field.options.length) b.field.kind = "typeahead"; // options appear only after typing
  }
  return bound.map((b) => b.field);
}

async function fillOne(b: Bound, ins: FillInstruction): Promise<string> {
  const e = b.els[0];
  const kind = b.field.kind;
  const wanted = ins.value === undefined ? [] : Array.isArray(ins.value) ? ins.value : [ins.value];
  const first = wanted[0] ?? "";

  if (ins.file) {
    const bytes = Uint8Array.from(atob(ins.file.base64), (ch) => ch.charCodeAt(0));
    const dt = new DataTransfer();
    dt.items.add(new File([bytes], ins.file.name, { type: ins.file.type }));
    (e as HTMLInputElement).files = dt.files;
    e.dispatchEvent(new Event("input", { bubbles: true }));
    e.dispatchEvent(new Event("change", { bubbles: true }));
    await sleep(600);
    return ins.file.name;
  }
  switch (kind) {
    case "text": case "textarea":
      e.focus(); setValue(e as Input, first); e.blur();
      return (e as HTMLInputElement).value;
    case "select": {
      const o = [...(e as HTMLSelectElement).options].find((x) => same(x.textContent ?? "", first));
      if (o) setValue(e as Input, o.value);
      return clean((e as HTMLSelectElement).selectedOptions[0]?.textContent);
    }
    case "radio": case "checkboxes": {
      for (const i of b.els as HTMLInputElement[]) {
        const want = wanted.some((w) => same(w, optionLabel(i)));
        if (want !== i.checked && (kind === "checkboxes" || want)) i.click();
      }
      await sleep(30);
      return (b.els as HTMLInputElement[]).filter((i) => i.checked).map(optionLabel).join(", ");
    }
    case "checkbox": {
      const i = e as HTMLInputElement;
      if (i.checked !== /^yes$/i.test(first)) i.click();
      await sleep(30);
      return i.checked ? "Yes" : "No";
    }
    case "buttons": {
      const btn = b.els.find((x) => same(x.textContent ?? "", first));
      if (!btn) return "";
      btn.click();
      await sleep(60);
      return clean(btn.textContent);
    }
    case "combobox":
      for (const w of wanted) {
        const o = (await openMenu(e)).find((x) => same(x.textContent ?? "", w));
        if (o) press(o);
        await sleep(60);
      }
      closeMenu(e);
      return comboValue(e);
    case "typeahead": {
      await openMenu(e);
      setValue(e as Input, first);
      const town = first.split(",")[0].trim().toLowerCase();
      const hit = await waitFor(() => openOptions(e).find((o) => clean(o.textContent).toLowerCase().includes(town)), 4000);
      if (!hit) { closeMenu(e); return ""; }
      press(hit);
      await sleep(150);
      return comboValue(e);
    }
    default:
      return "";
  }
}

/** Fills the given fields and reads every value back from the page. */
export async function fill(instructions: FillInstruction[]): Promise<FillResult[]> {
  await waitFor(() => document.querySelector("input[type=file]"), 15000);
  await sleep(300);
  const results: FillResult[] = [];
  // Files first: some platforms parse the resume and overwrite fields with their own guess.
  for (const ins of [...instructions].sort((a, b) => Number(!!b.file) - Number(!!a.file))) {
    const all = scan();
    const b = all.find((x) => x.field.key === ins.key);
    if (!b) { results.push({ key: ins.key, ok: false, actual: "(field not found)" }); continue; }
    // A dropdown that opens empty only offers options after typing.
    if (b.field.kind === "combobox" && !(await openMenu(b.els[0])).length) b.field.kind = "typeahead";
    const actual = await fillOne(b, ins);
    results.push({ key: ins.key, ok: matches(b.field.kind, ins, actual), actual });
  }
  return results;
}

function matches(kind: FieldKind, ins: FillInstruction, actual: string) {
  if (ins.file) return actual === ins.file.name;
  const wanted = Array.isArray(ins.value) ? ins.value : [ins.value ?? ""];
  if (kind === "typeahead") return actual.toLowerCase().includes(wanted[0].split(",")[0].trim().toLowerCase()) && actual !== "";
  if (kind === "text") {
    const digits = (s: string) => s.replace(/\D/g, "");
    if (clean(actual) === clean(wanted[0])) return true;
    return /^[+\d\s().-]{7,}$/.test(wanted[0]) && digits(actual).length > 6 && digits(wanted[0]).endsWith(digits(actual)); // reformatted phone
  }
  if (kind === "checkboxes" || kind === "combobox") return wanted.every((w) => actual.toLowerCase().includes(clean(w).toLowerCase())) && actual !== "";
  return same(actual, wanted[0]);
}

export function submitButton(): HTMLElement | null {
  const all = [...document.querySelectorAll<El>("button,input[type=submit]")].filter(visible);
  return all.find((b) => /^submit( your)?( job)? application$|^submit$|^apply$|^send application$/i.test(clean(b.textContent || (b as HTMLInputElement).value)) && (b as HTMLButtonElement).type === "submit")
    ?? document.querySelector<El>("#btn-submit,#submit_app");
}

export type PageState = "form" | "confirmed" | "captcha" | "code" | "errors";

/** What the page looks like now. Used after pressing submit. */
export function pageState(): { state: PageState; detail: string } {
  const text = clean(document.body.innerText).slice(0, 20000);
  const formGone = !document.querySelector("input[type=file]");
  const thanks = /thank(s| you) for (applying|your (application|interest|submission))|application (has been |was )?(successfully )?(received|submitted)|we('ve| have) received your application/i.exec(text);
  if (/\/(thanks|confirmation)\b/.test(location.pathname) || (thanks && formGone)) return { state: "confirmed", detail: thanks?.[0] ?? location.pathname };
  const challenge = [...document.querySelectorAll<HTMLIFrameElement>("iframe")].find((f) => {
    const r = f.getBoundingClientRect();
    return /hcaptcha|recaptcha|turnstile/i.test(f.src) && !/size=invisible|anchor/.test(f.src) && r.width > 200 && r.height > 200 && visible(f) && r.top > -100;
  });
  if (challenge) return { state: "captcha", detail: "The site is asking for a CAPTCHA" };
  if (/(security|verification) code/i.test(text) && /(sent|emailed|enter)/i.test(text)) return { state: "code", detail: "The site sent a code to your email" };
  const errors = [...document.querySelectorAll<El>("[role=alert],.helper-text--error,[class*='error']")]
    .filter(visible).map((x) => clean(x.innerText)).filter((t) => t && t.length < 300);
  if (errors.length) return { state: "errors", detail: [...new Set(errors)].slice(0, 5).join("; ") };
  return { state: "form", detail: "" };
}
