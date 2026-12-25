import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "./Button.tsx";

export function Pages({ label, page, pages, onPage }: { label: string; page: number; pages: number; onPage(page: number): void }) {
  if (pages <= 1) return null;
  return (
    <nav aria-label={label} className="flex items-center justify-center gap-4">
      <Button icon={ChevronLeft} disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</Button>
      <span className="text-muted tabular-nums">Page {page} of {pages}</span>
      <Button icon={ChevronRight} disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</Button>
    </nav>
  );
}
