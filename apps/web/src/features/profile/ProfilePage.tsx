import { ProfileInputSchema, type ProfileView } from "@jobpilot/contracts";
import { Loading } from "../../components/Loading.tsx";
import { SaveBar } from "../../components/SaveBar.tsx";
import { useForm } from "../../lib/use-form.ts";
import { FactsSection } from "./FactsSection.tsx";
import { useProfile, useSaveProfile } from "./profile.queries.ts";
import { ResumeSection } from "./ResumeSection.tsx";
import { ResumeUpload } from "./ResumeUpload.tsx";

export function ProfilePage() {
  const { data, error, refetch } = useProfile();
  return (
    <div className="grid gap-5">
      <div className="grid gap-1">
        <h1 className="text-2xl font-semibold">Profile</h1>
        <p className="text-muted">Your master resume. Every tailored resume, cover letter and answer may use only what is written here.</p>
      </div>
      {data ? <ProfileForm view={data} /> : <Loading error={error} onRetry={refetch} />}
    </div>
  );
}

function ProfileForm({ view }: { view: ProfileView }) {
  const form = useForm("profile", view.profile, ProfileInputSchema);
  const save = useSaveProfile();
  const { facts, resume } = form.value;
  return (
    <>
      <ResumeUpload replaces={view.saved || form.edited} onRead={form.change} />
      <FactsSection facts={facts} errorOf={form.errorOf} onChange={(next) => form.change({ ...form.value, facts: next })} />
      <ResumeSection resume={resume} errorOf={form.errorOf} onChange={(next) => form.change({ ...form.value, resume: next })} />
      <SaveBar label="Save profile" edited={form.edited} invalid={form.invalid} saving={save.isPending} saved={save.isSuccess} error={save.error}
        idle={view.saved ? "All changes are saved." : "Nothing saved yet."} onSave={() => void form.submit(save.mutateAsync).catch(() => undefined /* shown by save.error */)} />
    </>
  );
}
