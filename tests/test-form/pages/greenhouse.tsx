import { useState } from "react";
import Select, { type SingleValue, type MultiValue } from "react-select";
import AsyncSelect from "react-select/async";
import { option, readNameFromResume, Sent, show, useSubmit, type Answers } from "./page.tsx";

type Choice = { value: string; label: string };
const choices = (labels: string[]): Choice[] => labels.map((label) => ({ value: label, label }));
const PLACES = ["Melbourne, Florida, United States", "Melbourne, Victoria, Australia", "Pune, Maharashtra, India"];

function Greenhouse() {
  const [answers, setAnswers] = useState<Answers>({});
  const set = (label: string) => (value: string) => setAnswers((all) => ({ ...all, [label]: value }));
  const { sent, sending, submit, message } = useSubmit(answers);
  if (sent) return <Sent />;
  const text = (id: string, label: string, required = true, type = "text") => <TextInput {...{ id, label, required, type }} value={answers[label] ?? ""} onChange={set(label)} />;
  const letter = option("letter") || "file";
  return (
    <form id="application-form" className="application--form" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
      {text("first_name", "First Name")}{text("last_name", "Last Name")}{text("email", "Email")}
      <fieldset className="phone-input">
        <legend className="visually-hidden">Phone</legend>
        <List id="country" label="Country" labels={["United States +1", "Australia +61", "India +91"]} onChange={set("Country")} />
        {text("phone", "Phone", true, "tel")}
      </fieldset>
      <List id="candidate-location" label="Location (City)" labels={PLACES} onChange={set("Location (City)")} searchOnly />
      <Upload id="resume" label="Resume/CV" required onChange={(name) => { set("Resume/CV")(name); readNameFromResume(set("First Name")); }} />
      {letter === "file" && <Upload id="cover_letter" label="Cover Letter" onChange={set("Cover Letter")} />}
      <List id="question_1" label="Are you authorised to work in Australia?" labels={["Yes", "No"]} onChange={set("Are you authorised to work in Australia?")} />
      <List id="question_2" label="How did you hear about this job?" labels={["Job Board", "Social Media", "Company Website"]} onChange={set("How did you hear about this job?")} />
      <List id="question_3" label="Which languages do you speak?" labels={["English", "Hindi", "Marathi"]} onChange={set("Which languages do you speak?")} multiple required={false} />
      <fieldset className="checkbox" id="question_4[]" aria-required>
        <legend className="label checkbox__description">Privacy notice <span className="required">*</span></legend>
        <div className="checkbox__input"><input type="checkbox" id="question_4_1" name="question_4[]" value="758888591" onChange={(e) => set("Privacy notice")(e.target.checked ? "Acknowledge" : "")} /></div>
        <label htmlFor="question_4_1">Acknowledge</label>
      </fieldset>
      {letter === "text" && <TextArea id="question_5" label="Cover letter" value={answers["Cover letter"] ?? ""} onChange={set("Cover letter")} />}
      <TextArea id="question_6" label="What excites you about this job?" value={answers["What excites you about this job?"] ?? ""} onChange={set("What excites you about this job?")} />
      {option("extra") && text("question_7", "What is your notice period?")}
      {message}
      <div className="application--submit"><button type="submit" className="btn btn--pill">{sending ? "Submitting…" : "Submit application"}</button></div>
    </form>
  );
}

interface TextProps { id: string; label: string; value: string; onChange(value: string): void }

function TextInput({ id, label, required, type, value, onChange }: TextProps & { required: boolean; type: string }) {
  return (
    <div className="field-wrapper"><div className="text-input-wrapper"><div className="input-wrapper">
      <label id={`${id}-label`} htmlFor={id} className="label">{label}{required && <span aria-hidden>*</span>}</label>
      <input id={id} aria-label={label} aria-required={required} type={type} maxLength={255} value={value} onChange={(event) => onChange(event.target.value)} />
    </div></div></div>
  );
}

function TextArea({ id, label, value, onChange }: TextProps) {
  return (
    <div className="field-wrapper"><div className="text-input-wrapper"><div className="input-wrapper">
      <label id={`${id}-label`} htmlFor={id} className="label">{label}<span aria-hidden>*</span></label>
      <textarea id={id} aria-label={label} aria-required value={value} onChange={(event) => onChange(event.target.value)} />
    </div></div></div>
  );
}

interface ListProps { id: string; label: string; labels: string[]; onChange(value: string): void; multiple?: boolean; required?: boolean; searchOnly?: boolean }

/** As on the real page, the list is opened by mouseup and closed by keyup, not by react-select itself. */
function List({ id, label, labels, onChange, multiple = false, required = true, searchOnly }: ListProps) {
  const [open, setOpen] = useState(false);
  const props = {
    inputId: id, classNamePrefix: "select", isMulti: multiple, menuIsOpen: open, onMenuClose: () => setOpen(false), "aria-labelledby": `${id}-label`, required,
    onChange: (chosen: SingleValue<Choice> | MultiValue<Choice>) => onChange([chosen ?? []].flat().map((choice) => (choice as Choice).label).join("; ")),
  };
  const search = async (typed: string) => {
    await new Promise((resolve) => setTimeout(resolve, 150));
    return choices(labels.filter((place) => place.toLowerCase().startsWith(typed.toLowerCase())));
  };
  return (
    <div className="field-wrapper"><div className="select"><div className="select__container">
      <label id={`${id}-label`} htmlFor={id} className="label select__label">{label}{required && <span aria-hidden>*</span>}</label>
      <div onMouseUp={() => setOpen(!open)} onKeyUp={(event) => setOpen(event.code !== "Escape" && event.code !== "Tab" && (event.code !== "Enter" || open))}>
        {searchOnly ? <AsyncSelect {...props} loadOptions={search} /> : <Select {...props} options={choices(labels)} />}
      </div>
    </div></div></div>
  );
}

/** Once a file is chosen, the page shows its name instead of the file input. */
function Upload({ id, label, required = false, onChange }: { id: string; label: string; required?: boolean; onChange(name: string): void }) {
  const [name, setName] = useState("");
  return (
    <div className="field-wrapper"><div role="group" aria-labelledby={`upload-label-${id}`} aria-required={required} className="file-upload">
      <div id={`upload-label-${id}`} className="label upload-label">{label}{required && <span className="required">*</span>}</div>
      {name ? <div className="file-upload__filename"><p>{name}</p><button type="button">Remove file</button></div> : (
        <div className="secondary-button">
          <button type="button">Attach</button><label className="visually-hidden" htmlFor={id}>Attach</label>
          <input id={id} className="visually-hidden" type="file" onChange={(event) => { const file = event.target.files?.[0]; if (file) { setName(file.name); onChange(file.name); } }} />
        </div>
      )}
    </div></div>
  );
}

show(<Greenhouse />);
