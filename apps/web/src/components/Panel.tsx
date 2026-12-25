import { useId, type ReactNode } from "react";

interface Props { title: string; description?: ReactNode; action?: ReactNode; children: ReactNode }

export function Panel({ title, description, action, children }: Props) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="grid gap-4 rounded-lg border border-line bg-surface p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid gap-1">
          <h2 id={id} className="text-[17px] font-semibold">{title}</h2>
          {description && <p className="text-muted">{description}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}
