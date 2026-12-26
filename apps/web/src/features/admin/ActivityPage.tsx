import { ACTIVITY_KINDS, type ActivityKind } from "@jobpilot/contracts";
import { useState } from "react";
import { CONTROL, Field } from "../../components/Field.tsx";
import { Loading } from "../../components/Loading.tsx";
import { Pages } from "../../components/Pages.tsx";
import { Panel } from "../../components/Panel.tsx";
import { timeAgo } from "../../lib/dates.ts";
import { useActivity } from "./admin.queries.ts";

const capital = (text: string) => text[0].toUpperCase() + text.slice(1);

export function ActivityPage() {
  const [page, setPage] = useState(1);
  const [kind, setKind] = useState<ActivityKind | "">("");
  const { data, error, refetch } = useActivity(page, kind);
  return (
    <div className="grid gap-5">
      <h1 className="text-2xl font-semibold">Activity</h1>
      <div className="max-w-xs">
        <Field label="Show">
          {(control) => (
            <select {...control} value={kind} onChange={(event) => { setKind(event.target.value as typeof kind); setPage(1); }} className={CONTROL}>
              <option value="">Everything</option>{ACTIVITY_KINDS.map((one) => <option key={one} value={one}>{capital(one)}</option>)}
            </select>
          )}
        </Field>
      </div>
      {data ? (
        <Panel title={`${data.total.toLocaleString("en")} ${data.total === 1 ? "entry" : "entries"}`}>
          <ul>
            {data.activity.map(({ id, at, kind: what, account, about, detail }) => (
              <li key={id} className="border-t border-line py-2.5">
                <p><span className="font-semibold">{capital(what)}</span>{detail && ` · ${detail}`}</p>
                <p className="text-sm break-words text-muted">{[account ?? "Nobody signed in", about && about !== account ? `about ${about}` : "", timeAgo(at)].filter(Boolean).join(" · ")}</p>
              </li>
            ))}
          </ul>
          <Pages label="Pages of activity" page={page} pages={Math.ceil(data.total / data.pageSize)} onPage={setPage} />
        </Panel>
      ) : <Loading error={error} onRetry={refetch} />}
    </div>
  );
}
