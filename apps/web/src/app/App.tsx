import { BriefcaseBusiness, Building2, ListChecks, Settings, UserRound, WifiOff, type LucideIcon } from "lucide-react";
import { useEffect, useState, type ComponentType } from "react";
import { JobsPage } from "../features/jobs/JobsPage.tsx";
import { ProfilePage } from "../features/profile/ProfilePage.tsx";
import { SettingsPage } from "../features/settings/SettingsPage.tsx";
import { SourcesPage } from "../features/sources/SourcesPage.tsx";
import { useUnsavedWarning } from "../lib/use-form.ts";
import { useLiveUpdates } from "./use-live-updates.ts";

const PAGES: Record<string, { title: string; Icon: LucideIcon; Page: ComponentType }> = {
  jobs: { title: "Jobs", Icon: ListChecks, Page: JobsPage },
  profile: { title: "Profile", Icon: UserRound, Page: ProfilePage },
  sources: { title: "Sources", Icon: Building2, Page: SourcesPage },
  settings: { title: "Settings", Icon: Settings, Page: SettingsPage },
};

function currentPage() {
  const name = location.hash.replace(/^#\//, "");
  return Object.hasOwn(PAGES, name) ? name : "jobs";
}

export function App() {
  const [page, setPage] = useState(currentPage);
  const { connected } = useLiveUpdates();
  useUnsavedWarning();
  useEffect(() => {
    const update = () => setPage(currentPage());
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
            </a>
          ))}
        </nav>
      </header>
      {!connected && (
        <p role="status" className="flex items-center justify-center gap-2 bg-warn px-4 py-2 text-on-warn">
          <WifiOff aria-hidden className="size-4 shrink-0" />Not connected to the backend. Trying again…
        </p>
      )}
      <main className="mx-auto max-w-4xl px-4 pt-7 pb-16 sm:px-6"><Page /></main>
    </>
  );
}
