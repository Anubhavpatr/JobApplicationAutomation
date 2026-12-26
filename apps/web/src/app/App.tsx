import { useLiveUpdates } from "@jobpilot/ui";
import { BriefcaseBusiness, Building2, CircleHelp, CreditCard, Eye, FileCheck2, ListChecks, Settings, UserRound, WifiOff, type LucideIcon } from "lucide-react";
import { useEffect, useState, type ComponentType } from "react";
import { AccountMenu } from "../components/AccountMenu.tsx";
import { AccountGate } from "../features/account/AccountGate.tsx";
import { ApplicationsPage } from "../features/applications/ApplicationsPage.tsx";
import { useWork } from "../features/applications/applications.queries.ts";
import { ReviewPage } from "../features/applications/ReviewPage.tsx";
import { JobsPage } from "../features/jobs/JobsPage.tsx";
import { PausedNotice } from "../features/plans/PausedNotice.tsx";
import { PlansPage } from "../features/plans/PlansPage.tsx";
import { ProfilePage } from "../features/profile/ProfilePage.tsx";
import { useQuestions } from "../features/questions/questions.queries.ts";
import { QuestionsPage } from "../features/questions/QuestionsPage.tsx";
import { SettingsPage } from "../features/settings/SettingsPage.tsx";
import { SourcesPage } from "../features/sources/SourcesPage.tsx";
import { forgetAccount } from "../lib/api.ts";
import { useUnsavedWarning } from "../lib/use-form.ts";
import { ModelSwitch } from "./ModelSwitch.tsx";

const PAGES: Record<string, { title: string; Icon: LucideIcon; Page: ComponentType<{ id?: string }> }> = {
  jobs: { title: "Jobs", Icon: ListChecks, Page: JobsPage },
  review: { title: "Review", Icon: Eye, Page: ReviewPage },
  applications: { title: "Applications", Icon: FileCheck2, Page: ApplicationsPage },
  questions: { title: "Questions", Icon: CircleHelp, Page: QuestionsPage },
  profile: { title: "Profile", Icon: UserRound, Page: ProfilePage },
  sources: { title: "Sources", Icon: Building2, Page: SourcesPage },
  settings: { title: "Settings", Icon: Settings, Page: SettingsPage },
  plan: { title: "Plan", Icon: CreditCard, Page: PlansPage },
};

/** Addresses look like #/applications or #/applications/12. */
function currentPage() {
  const [name, id] = location.hash.replace(/^#\//, "").split("/");
  return Object.hasOwn(PAGES, name) ? { name, id } : { name: "jobs" };
}

export const App = () => <AccountGate role="user">{(me) => <Dashboard name={me.name} />}</AccountGate>;

function Dashboard({ name: userName }: { name: string }) {
  const [{ name: page, id }, setPage] = useState<{ name: string; id?: string }>(currentPage);
  const waiting: Record<string, number | undefined> = { questions: useQuestions().data?.open.length, review: useWork().data?.counts.ready };
  const { connected } = useLiveUpdates(location.origin, { onEnded: forgetAccount });
  useUnsavedWarning();
  useEffect(() => {
    const update = () => { setPage(currentPage()); scrollTo(0, 0); };
    addEventListener("hashchange", update);
    return () => removeEventListener("hashchange", update);
  }, []);
  const { title, Page } = PAGES[page];
  useEffect(() => { document.title = `${title} · JobPilot`; }, [title]);

  return (
    <>
      <header className="flex flex-wrap items-center gap-x-7 gap-y-2 border-b border-line bg-surface px-6 py-2.5">
        <span className="flex items-center gap-2 font-semibold"><BriefcaseBusiness aria-hidden className="size-5 text-accent" />JobPilot</span>
        <nav aria-label="Main" className="flex flex-wrap gap-1">
          {Object.entries(PAGES).map(([name, { title, Icon }]) => (
            <a key={name} href={`#/${name}`} aria-current={name === page ? "page" : undefined}
              className="flex items-center gap-2 rounded-md px-3 py-1.5 text-muted hover:text-ink aria-[current]:bg-page aria-[current]:font-semibold aria-[current]:text-ink">
              <Icon aria-hidden className="size-4" />{title}
              {(waiting[name] ?? 0) > 0 && <span className="rounded-full bg-warn px-2 text-sm font-semibold text-on-warn tabular-nums">{waiting[name]}<span className="sr-only"> waiting for you</span></span>}
            </a>
          ))}
        </nav>
        <ModelSwitch />
        <AccountMenu name={userName} />
      </header>
      {!connected && (
        <p role="status" className="flex items-center justify-center gap-2 bg-warn px-4 py-2 text-on-warn">
          <WifiOff aria-hidden className="size-4 shrink-0" />Not connected to the backend. Trying again…
        </p>
      )}
      <PausedNotice />
      <main className="mx-auto max-w-4xl px-4 pt-7 pb-16 sm:px-6"><Page id={id} /></main>
    </>
  );
}
