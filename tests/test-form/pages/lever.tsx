import { useRef, useState, type ReactNode } from "react";
import { option, readNameFromResume, Sent, show, useSubmit, type Answers } from "./page.tsx";

const PLACES = ["Melbourne, FL, United States", "Melbourne, Victoria, Australia", "Pune, Maharashtra, India"];

/** Lever's page is plain HTML, so the inputs keep their own values and are read when the form is sent. */
function Lever() {
  const form = useRef<HTMLFormElement>(null);
  const [answers] = useState<Answers>({});
  const { sent, sending, submit, message } = useSubmit(answers);
  if (sent) return <Sent />;
  const collect = () => {
    for (const key of Object.keys(answers)) delete answers[key];
    for (const [name, value] of new FormData(form.current!)) answers[name] = [answers[name], typeof value === "string" ? value : value.name].filter(Boolean).join("; ");
  };
  return (
    <form id="application-form" ref={form} onSubmit={(event) => event.preventDefault()}>
      <ul>
        <Question label="Resume/CV" required>
          <a href="#"><span className="default-label">ATTACH RESUME/CV</span>
            <input className="application-file-input" id="resume-upload-input" name="resume" type="file"
              onChange={() => readNameFromResume((name) => { form.current!.querySelector<HTMLInputElement>("[name=name]")!.value = name; })} /></a>
          <span className="hidden error-message">Couldn't auto-read resume.</span>
        </Question>
        <Question label="Full name" required><input type="text" name="name" required /></Question>
        <Question label="Email" required><input type="email" name="email" required /></Question>
        <Question label="Phone" required><input type="text" name="phone" required /></Question>
        <Question label="Current location" required><Location /></Question>
        <Question label="LinkedIn URL"><input type="text" name="urls[LinkedIn]" /></Question>
        <Card label="Notice period" required><select name="cards[1][field0]" required><option value="">Select...</option><option value="2">2 weeks</option><option value="4">4 weeks</option></select></Card>
        <Card label="Do you need visa sponsorship?" required>
          <ul>{["Yes", "No"].map((choice) => <li key={choice}><label><input type="radio" name="cards[1][field1]" value={choice} required /><span className="application-answer-alternative">{choice}</span></label></li>)}</ul>
        </Card>
        <Card label="Which tools have you used?">
          <ul>{["Jira", "Figma", "Excel"].map((choice) => <li key={choice}><label><input type="checkbox" name="cards[1][field2]" value={choice} /><span className="application-answer-alternative">{choice}</span></label></li>)}</ul>
        </Card>
        {option("followups") && ["Have you led a team?", "Have you worked abroad?"].flatMap((label, index) => [label, "If yes, please explain"].map((text, part) => (
          <Card key={text + index} label={text} required><input type="text" name={`cards[2][field${index * 2 + part}]`} required /></Card>
        )))}
        {option("extra") && <Card label="Why did you leave your last job?" required><textarea name="cards[1][field3]" required /></Card>}
      </ul>
      <textarea name="comments" id="additional-information" placeholder="Add a cover letter or anything else you want to share." />
      <input id="hcaptchaResponseInput" type="hidden" name="h-captcha-response" /><button id="hcaptchaSubmitBtn" type="submit" className="hidden" />
      {message}
      <button id="btn-submit" type="button" className="postings-btn" onClick={() => { collect(); void submit(); }}>{sending ? "Submitting…" : "Submit application"}</button>
    </form>
  );
}

function Question({ label, required, children }: { label: string; required?: boolean; children: ReactNode }) {
  return <li className="application-question"><label><div className="application-label">{label}{required && <span className="required">✱</span>}</div><div className="application-field">{children}</div></label></li>;
}

function Card({ label, required, children }: { label: string; required?: boolean; children: ReactNode }) {
  return (
    <li className="application-question custom-question"><div>
      <div className="application-label full-width"><div className="text">{label}{required && <span className="required">✱</span>}</div></div>
      <div className="application-field full-width">{children}</div>
    </div></li>
  );
}

/** The address only counts once it is picked from the list, which fills in the hidden field. */
function Location() {
  const [typed, setTyped] = useState("");
  const [picked, setPicked] = useState("");
  const [found, setFound] = useState<string[]>([]);
  const change = (text: string) => {
    setTyped(text); setPicked("");
    setTimeout(() => setFound(text.length > 2 ? PLACES.filter((place) => place.toLowerCase().startsWith(text.toLowerCase())) : []), 150);
  };
  return (
    <>
      <input className="location-input" id="location-input" type="text" maxLength={100} name="location" required value={typed} onChange={(event) => change(event.target.value)} />
      <input id="selected-location" type="hidden" name="selectedLocation" value={picked} />
      <div className="dropdown-container"><div className="dropdown-results">
        {found.map((place) => <div key={place} className="dropdown-location" onMouseDown={() => { setTyped(place); setPicked(place); setFound([]); }}>{place}</div>)}
      </div></div>
    </>
  );
}

show(<Lever />);
