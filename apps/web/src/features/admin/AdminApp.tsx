import { useLiveUpdates } from "@jobpilot/ui";
import { BriefcaseBusiness, CreditCard, ChartNoAxesColumn, History, Mail, Server, Sparkles, UserRound, Users, type LucideIcon } from "lucide-react";
import { useEffect, useState, type ComponentType } from "react";
import { AccountMenu } from "../../components/AccountMenu.tsx";
import { forgetAccount } from "../../lib/api.ts";
import { AccountGate } from "../account/AccountGate.tsx";
import { AccountSection } from "../account/AccountSection.tsx";
import { ActivityPage } from "./ActivityPage.tsx";
import { EmailPage } from "./EmailPage.tsx";
import { ProvidersPage } from "./ProvidersPage.tsx";
import { PlansPage } from "./PlansPage.tsx";
import { SystemPage } from "./SystemPage.tsx";
import { UsagePage } from "./UsagePage.tsx";
import { UsersPage } from "./UsersPage.tsx";

const PAGES: Record<string, { title: string; Icon: LucideIcon; Page: ComponentType }> = {
  users: { title: "Users", Icon: Users, Page: UsersPage },
  providers: { title: "AI providers", Icon: Sparkles, Page: ProvidersPage },
  usage: { title: "Usage", Icon: ChartNoAxesColumn, Page: UsagePage },
  plans: { title: "Plans", Icon: CreditCard, Page: PlansPage },
  email: { title: "Email", Icon: Mail, Page: EmailPage },
  activity: { title: "Activity", Icon: History, Page: ActivityPage },
  system: { title: "System", Icon: Server, Page: SystemPage },
  account: { title: "Your account", Icon: UserRound, Page: AccountPage },
};
function currentPage() {
  const name = location.hash.replace(/^#\//, "");
  return Object.hasOwn(PAGES, name) ? name : "users";
}

export const AdminApp = () => <AccountGate role="admin">{(me) => <Area name={me.name} />}</AccountGate>;

function Area({ name }: { name: string }) {
  const [page, setPage] = useState(currentPage);
  useLiveUpdates(location.origin, { onEnded: forgetAccount });
  useEffect(() => {
    const update = () => { setPage(currentPage()); scrollTo(0, 0); };
    addEventListener("hashchange", update);
    return () => removeEventListener("hashchange", update);
  }, []);
  const { title, Page } = PAGES[page];
  useEffect(() => { document.title = `${title} · JobPilot admin`; }, [title]);
  return (
    <>
      <header className="flex flex-wrap items-center gap-x-7 gap-y-2 border-b border-line bg-surface px-6 py-2.5">
        <span className="flex items-center gap-2 font-semibold"><BriefcaseBusiness aria-hidden className="size-5 text-accent" />JobPilot admin</span>
        <nav aria-label="Main" className="flex flex-wrap gap-1">
          {Object.entries(PAGES).map(([key, { title, Icon }]) => (
            <a key={key} href={`#/${key}`} aria-current={key === page ? "page" : undefined}
              className="flex items-center gap-2 rounded-md px-3 py-1.5 text-muted hover:text-ink aria-[current]:bg-page aria-[current]:font-semibold aria-[current]:text-ink">
              <Icon aria-hidden className="size-4" />{title}
            </a>
          ))}
        </nav>
        <div className="ml-auto"><AccountMenu name={name} /></div>
      </header>
      <main className="mx-auto max-w-4xl px-4 pt-7 pb-16 sm:px-6"><Page /></main>
    </>
  );
}

function AccountPage() {
  return <div className="grid gap-5"><h1 className="text-2xl font-semibold">Your account</h1><AccountSection /></div>;
}
