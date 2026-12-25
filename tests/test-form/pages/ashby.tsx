import { useState, type ReactNode } from "react";
import { option, readNameFromResume, Sent, show, useSubmit, type Answers } from "./page.tsx";

const PLACES = ["Melbourne, Florida, United States", "Melbourne, Victoria, Australia", "Pune, Maharashtra, India"];

function Ashby() {
  const [answers, setAnswers] = useState<Answers>({});
  const set = (label: string) => (value: string) => setAnswers((all) => ({ ...all, [label]: value }));
  const { sent, sending, submit, message } = useSubmit(answers);
  if (sent) return <Sent />;
  const text = (id: string, label: string, type = "text") => (
    <Entry id={id} label={label} required><input placeholder="Type here..." id={id} name={id} required type={type} value={answers[label] ?? ""} onChange={(event) => set(label)(event.target.value)} /></Entry>
  );
  const sponsorship = "Will you now or in the future require visa sponsorship?";
  return (
    <div className="ashby-application-form-container">
      <div className="ashby-application-form-autofill-input-root"><input type="file" /><button type="button">Autofill from resume</button></div>
      {text("_systemfield_name", "Full Name")}{text("_systemfield_email", "Email", "email")}
      <Entry id="_systemfield_resume" label="Resume" required>
        <input type="file" id="_systemfield_resume" required tabIndex={-1} style={{ display: "none" }}
          onChange={(event) => { set("Resume")(event.target.files?.[0]?.name ?? ""); readNameFromResume(set("Full Name")); }} />
        <button type="button">Upload File</button>{answers.Resume && <span>{answers.Resume}</span>}
      </Entry>
      <Entry id="phone" label="Phone Number" required>
        <input id="phone" name="phone" required type="tel" value={answers["Phone Number"] ?? ""} onChange={(event) => set("Phone Number")(event.target.value)} />
        <div><p>Do you agree to receive text messages about your application?</p>
          <div>{["Yes - I consent", "No - I do not consent"].map((choice) => <label key={choice}><input type="radio" name="communicationConsent" value={choice} onChange={() => set("Text messages")(choice)} /><div>{choice}</div></label>)}</div>
        </div>
      </Entry>
      <Entry id="_systemfield_location" label="Location" required><Location onChange={set("Location")} /></Entry>
      <Entry id="q1" label={sponsorship} required><YesNo name="q1" onChange={set(sponsorship)} /></Entry>
      {answers[sponsorship] === "Yes" && text("q2", "Which visa do you hold?")}
      <Group kind="radio" id="q3" label="Can you work from our office?" help="We work together in person three days a week." choices={["Yes, I live nearby", "No"]} onChange={set("Can you work from our office?")} />
      <Group kind="checkbox" id="q4" label="Which communities do you belong to?" choices={["Veteran", "Parent", "Prefer not to say"]} onChange={set("Which communities do you belong to?")} />
      <Group kind="checkbox" id="q5" label="I certify that my answers are true." choices={["I confirm"]} required onChange={set("I certify")} />
      {option("extra") && text("q6", "What is your notice period?")}
      {message}
      <button type="button" className="ashby-application-form-submit-button" onClick={() => void submit()}>{sending ? "Submitting…" : "Submit Application"}</button>
    </div>
  );
}

interface EntryProps { id: string; label: string; required?: boolean; children: ReactNode }

function Entry({ id, label, required, children }: EntryProps) {
  return <div className="_fieldEntry_1 ashby-application-form-field-entry"><label className={`${required ? "_required_f7cvd_91 " : ""}ashby-application-form-question-title`} htmlFor={id}>{label}</label>{children}</div>;
}

function YesNo({ name, onChange }: { name: string; onChange(value: string): void }) {
  const [chosen, setChosen] = useState("");
  const press = (value: string) => { const next = chosen === value ? "" : value; setChosen(next); onChange(next); };
  return (
    <div role="group" className="ashby-application-form-input-yesno">
      {["Yes", "No"].map((value) => <button key={value} type="button" aria-pressed={chosen === value} onClick={() => press(value)}>{value}</button>)}
      <input type="checkbox" tabIndex={-1} name={name} style={{ display: "none" }} readOnly checked={chosen === "Yes"} />
    </div>
  );
}

function Group({ kind, id, label, help, choices, required, onChange }: { kind: "radio" | "checkbox"; id: string; label: string; help?: string; choices: string[]; required?: boolean; onChange(value: string): void }) {
  const [chosen, setChosen] = useState<string[]>([]);
  const toggle = (choice: string, on: boolean) => {
    const next = kind === "radio" ? [choice] : choices.filter((other) => (other === choice ? on : chosen.includes(other)));
    setChosen(next); onChange(next.join("; "));
  };
  return (
    <fieldset className={`_fieldEntry_1 ashby-application-form-input-${kind}-group`}>
      <label className={`${required ? "_required_f7cvd_91 " : ""}ashby-application-form-question-title`} htmlFor={id}>{label}</label>
      {help && <div className="ashby-application-form-question-description"><p>{help}</p></div>}
      {choices.map((choice, index) => (
        <div key={choice}><input type={kind} id={`${id}-${index}`} name={kind === "radio" ? id : choice} checked={chosen.includes(choice)} onChange={(event) => toggle(choice, event.target.checked)} />
          <label htmlFor={`${id}-${index}`}>{choice}</label></div>
      ))}
    </fieldset>
  );
}

/** The list is drawn at the end of the page, away from the question. */
function Location({ onChange }: { onChange(value: string): void }) {
  const [typed, setTyped] = useState("");
  const [found, setFound] = useState<string[]>([]);
  const change = (text: string) => { setTyped(text); setTimeout(() => setFound(text ? PLACES.filter((place) => place.toLowerCase().startsWith(text.toLowerCase())) : []), 150); };
  return (
    <>
      <input className="ashby-application-form-input-autocomplete" placeholder="Start typing..." aria-autocomplete="list" aria-expanded={found.length > 0} aria-controls={found.length ? "places" : undefined} role="combobox"
        value={typed} onChange={(event) => change(event.target.value)} />
      {found.length > 0 && <div id="places" role="listbox">{found.map((place) => <div key={place} role="option" onClick={() => { setTyped(place); setFound([]); onChange(place); }}>{place}</div>)}</div>}
    </>
  );
}

show(<Ashby />);
