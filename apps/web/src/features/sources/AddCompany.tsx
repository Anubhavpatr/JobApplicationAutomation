import { AddSourceSchema } from "@jobpilot/contracts";
import { Button, Notice } from "@jobpilot/ui";
import { Plus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { CONTROL, Field } from "../../components/Field.tsx";
import { Panel } from "../../components/Panel.tsx";
import { useAddSource } from "./sources.queries.ts";

export function AddCompany() {
  const add = useAddSource();
  const [url, setUrl] = useState("");
  const [problem, setProblem] = useState<string>();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const result = AddSourceSchema.safeParse({ url });
    setProblem(result.error?.issues[0].message);
    if (result.success) add.mutate(result.data.url, { onSuccess: () => setUrl("") });
  };
  return (
    <Panel title="Add a company" description="Many companies, in any country, list their jobs on Greenhouse, Lever or Ashby. Open a company's careers page, choose a job, and copy the address. Everyone who uses this JobPilot can then use the company too.">
      <form onSubmit={submit} noValidate className="grid justify-items-start gap-3">
        <div className="w-full">
          <Field label="Address of the job page" hint="For example job-boards.greenhouse.io/company, jobs.lever.co/company or jobs.ashbyhq.com/company" error={problem ?? add.error?.message}>
            {(control) => <input {...control} type="url" value={url} autoComplete="off" onChange={(e) => { setUrl(e.target.value); setProblem(undefined); add.reset(); }} className={CONTROL} />}
          </Field>
        </div>
        <Button type="submit" icon={Plus} busy={add.isPending}>Add company</Button>
        {add.isSuccess && <Notice kind="good">Added. Its jobs are in the list.</Notice>}
      </form>
    </Panel>
  );
}
