import { ApplicationListSchema, QuestionListSchema, WorkSchema } from "@jobpilot/contracts";
import { forgetLoadedData, Notice, useLiveUpdates } from "@jobpilot/ui";
import { useQuery } from "@tanstack/react-query";
import { BriefcaseBusiness, CircleHelp, ExternalLink, Eye, Hand, type LucideIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { api, BACKEND } from "../lib/backend.ts";
import { forgetConnection, readConnection, type Connection } from "../lib/connection.ts";
import { Connect } from "./Connect.tsx";

const MOST_SHOWN = 5;

export function Popup() {
  const [connection, setConnection] = useState<Connection | null>(); // undefined while it is being read
  useEffect(() => {
    const read = () => void readConnection().then((found) => setConnection(found ?? null));
    read();
    chrome.storage.local.onChanged.addListener(read); // forgotten when the backend refuses the token
    return () => chrome.storage.local.onChanged.removeListener(read);
  }, []);
  return (
    <main className="grid w-80 gap-4 p-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="flex items-center gap-2 font-semibold"><BriefcaseBusiness aria-hidden className="size-4.5 text-accent" />JobPilot</h1>
        <Link to="">Open dashboard</Link>
      </div>
      {connection === null && <Connect onConnected={setConnection} />}
      {connection && <WaitingForUser key={connection.token} connection={connection} />}
    </main>
  );
}

/** What waits for the user. Everything is decided in the dashboard, so this only leads there. */
function WaitingForUser({ connection: { token, name } }: { connection: Connection }) {
  useLiveUpdates(BACKEND, { token, onEnded: () => { forgetLoadedData(); void forgetConnection(); } });
  const work = useQuery({ queryKey: ["applications", "work"], queryFn: () => api("/applications/work", WorkSchema) });
  const questions = useQuery({ queryKey: ["questions"], queryFn: () => api("/questions", QuestionListSchema) });
  const byHand = useQuery({ queryKey: ["applications", "needs_you"], queryFn: () => api("/applications?state=needs_you", ApplicationListSchema) });
  const error = work.error ?? questions.error ?? byHand.error;
  return (
    <>
      {error ? <Notice kind="bad">{error.message}</Notice> : !work.data || !questions.data || !byHand.data ? <p role="status">Connecting…</p> : (
        <>
          <Notice kind="good">{`Connected to JobPilot as ${name}`}</Notice>
          <Waiting icon={Eye} to="review" count={work.data.counts.ready} one="1 application to review" many="applications to review" none="Nothing to review" />
          <Waiting icon={CircleHelp} to="questions" count={questions.data.open.length} one="1 open question" many="open questions" none="No open questions" />
          <section className="grid gap-1.5">
            <h2 className="flex items-center gap-2 font-semibold"><Hand aria-hidden className="size-4" />To finish by hand</h2>
            {byHand.data.total === 0 && <p className="text-muted">Nothing</p>}
            <ul className="grid gap-1.5">
              {byHand.data.applications.slice(0, MOST_SHOWN).map(({ id, title, company }) => <li key={id} className="break-words"><Link to={`applications/${id}`}>{title}, {company}</Link></li>)}
            </ul>
            {byHand.data.total > MOST_SHOWN && <Link to="applications">{`See all ${byHand.data.total}`}</Link>}
          </section>
        </>
      )}
    </>
  );
}

function Waiting({ icon: Icon, to, count, one, many, none }: { icon: LucideIcon; to: string; count: number; one: string; many: string; none: string }) {
  return (
    <p className="flex items-center gap-2">
      <Icon aria-hidden className="size-4 shrink-0" />
      {count ? <Link to={to}>{count === 1 ? one : `${count} ${many}`}</Link> : <span className="text-muted">{none}</span>}
    </p>
  );
}

const Link = ({ to, children }: { to: string; children: React.ReactNode }) => (
  <a href={`${BACKEND}/#/${to}`} target="_blank" rel="noreferrer" className="text-accent underline">{children}<ExternalLink aria-hidden className="ml-1 inline size-3.5" /></a>
);
