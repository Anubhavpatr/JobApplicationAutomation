import { useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";

const options = new URLSearchParams(location.search);
export const option = (name: string) => options.get(name) ?? "";
export const [, platform, job] = location.pathname.split("/");

export type Answers = Record<string, string>;
export const show = (page: ReactNode) => createRoot(document.getElementById("root")!).render(location.pathname.endsWith("/thanks") ? <Sent /> : location.pathname.endsWith("/advert") ? null : page);

/** Sends the answers and shows what the real sites can show afterwards. */
export function useSubmit(answers: Answers) {
  const [after, setAfter] = useState("");
  const [sending, setSending] = useState(false);
  const submit = async () => {
    const outcome = option("after") || "confirm";
    if (outcome === "page") { // the browser leaves for another page at once
      navigator.sendBeacon("/submissions", JSON.stringify({ platform, job, answers }));
      location.assign(`${location.pathname}/thanks`);
      return;
    }
    if (outcome === "advert") return location.assign(`${location.pathname}/advert`); // back to the advert, without a word
    if (outcome === "slow") {
      setSending(true);
      await new Promise((resolve) => setTimeout(resolve, 1_000));
    }
    if (!["captcha", "error"].includes(outcome)) await fetch("/submissions", { method: "POST", body: JSON.stringify({ platform, job, answers }) });
    setAfter(outcome);
  };
  return { sent: ["confirm", "slow"].includes(after), sending, submit, message: <After state={after} /> };
}

function After({ state }: { state: string }) {
  if (state === "captcha") return <iframe title="hCaptcha challenge" style={{ width: 400, height: 500 }} />;
  if (state === "code") return <p>We emailed you a security code. Enter it to continue.</p>;
  if (state === "error") return <p role="alert">Phone is not valid.</p>;
  return null;
}

export const Sent = () => <h2>Thank you for applying.</h2>;

/** The real sites read an attached resume and put what they found into the form. */
export const readNameFromResume = (setName: (name: string) => void) => setTimeout(() => setName("Name From Resume"), 250);
