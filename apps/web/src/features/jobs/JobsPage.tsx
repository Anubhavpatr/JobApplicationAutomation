import { useState } from "react";
import { Loading } from "../../components/Loading.tsx";
import { useSearch } from "./jobs.queries.ts";
import { JobList } from "./JobList.tsx";
import { SearchPanel } from "./SearchPanel.tsx";

export function JobsPage() {
  const { data, error, refetch } = useSearch();
  const [page, setPage] = useState(1);
  return (
    <div className="grid gap-5">
      <h1 className="text-2xl font-semibold">Jobs</h1>
      {data ? <><SearchPanel view={data} onChanged={() => setPage(1)} /><JobList view={data} page={page} onPage={setPage} /></> : <Loading error={error} onRetry={refetch} />}
    </div>
  );
}
