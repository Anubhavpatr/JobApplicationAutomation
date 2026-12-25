import type { Place } from "@jobpilot/contracts";
import { ArrowDown, ArrowUp, X } from "lucide-react";
import { useId, useState, type KeyboardEvent } from "react";
import { CONTROL, Field } from "../../components/Field.tsx";
import { IconButton } from "../../components/IconButton.tsx";
import { useDelayed } from "../../lib/use-delayed.ts";
import { useJobPlaces, usePlaceSearch } from "./jobs.queries.ts";

const BUSIEST_SHOWN = 8;

export function PlaceChoice({ places, onChange }: { places: Place[]; onChange(places: Place[]): void }) {
  const isChosen = (key: string) => places.some((place) => place.key === key);
  const add = ({ key, label }: Place) => { if (!isChosen(key)) onChange([...places, { key, label }]); };
  const swap = (index: number, other: number) => onChange(places.with(index, places[other]).with(other, places[index]));
  const busiest = (useJobPlaces().data?.places ?? []).filter((place) => !isChosen(place.key)).slice(0, BUSIEST_SHOWN);
  return (
    <div className="grid content-start gap-3">
      <PlaceSearch onChoose={add} hint={places.length ? "Any city, state or country. Jobs in the first place are listed first." : "No places chosen, so jobs everywhere are shown."} />
      {places.length > 0 && (
        <ol aria-label="Chosen places, in order of preference" className="grid gap-1.5">
          {places.map(({ key, label }, index) => (
            <li key={key} className="flex items-center gap-1 rounded-md border border-line bg-page pl-2.5">
              <span className="mr-1 text-muted tabular-nums">{index + 1}</span>
              <span className="min-w-0 flex-1 break-words">{label}</span>
              <IconButton icon={ArrowUp} label={`Move ${label} up`} disabled={index === 0} onClick={() => swap(index, index - 1)} />
              <IconButton icon={ArrowDown} label={`Move ${label} down`} disabled={index === places.length - 1} onClick={() => swap(index, index + 1)} />
              <IconButton icon={X} label={`Remove ${label}`} onClick={() => onChange(places.filter((place) => place.key !== key))} />
            </li>
          ))}
        </ol>
      )}
      {busiest.length > 0 && (
        <details>
          <summary className="cursor-pointer text-sm text-muted">Places with the most jobs for your titles</summary>
          <div className="mt-2 flex flex-wrap gap-2">
            {busiest.map((place) => (
              <button key={place.key} type="button" onClick={() => add(place)} className="min-h-8 rounded-md border border-dashed border-control px-2.5 text-left hover:border-ink">
                <span className="sr-only">Add </span>{place.label} <span className="text-muted tabular-nums">({place.jobs})</span>
              </button>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}

/** A text box with a list of matching places, usable by mouse, keyboard and screen reader. */
function PlaceSearch({ hint, onChoose }: { hint: string; onChoose(place: Place): void }) {
  const listId = useId();
  const [text, setText] = useState("");
  const [active, setActive] = useState(0);
  const [open, setOpen] = useState(false);
  const wanted = useDelayed(text.trim(), 150);
  const { data, error, isPlaceholderData } = usePlaceSearch(wanted);
  const upToDate = wanted === text.trim() && !isPlaceholderData;
  const found = text.trim().length > 1 ? data?.places ?? [] : [];
  const showList = open && found.length > 0;

  const choose = (place: Place) => { onChoose(place); setText(""); setActive(0); setOpen(false); };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape") setOpen(false);
    // Wait for the list that belongs to the text, so that Enter never picks a place from an older one.
    if (event.key === "Enter" && showList && upToDate) { event.preventDefault(); choose(found[Math.min(active, found.length - 1)]); }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
      if (found.length) setActive((active + (event.key === "ArrowDown" ? 1 : found.length - 1)) % found.length);
    }
  };
  const nothing = text.trim().length > 1 && upToDate && data?.places.length === 0;
  return (
    <div className="relative" onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}>
      <Field label="Places" hint={hint} error={error?.message ?? (nothing ? "No city, state or country starts with this." : undefined)}>
        {(control) => (
          <div className="relative">
            <input {...control} role="combobox" aria-expanded={showList} aria-controls={listId} aria-autocomplete="list" autoComplete="off" placeholder="Type a city, state or country"
              aria-activedescendant={showList ? `${listId}-${active}` : undefined} value={text} className={CONTROL} onKeyDown={onKeyDown} onFocus={() => setOpen(true)}
              onChange={(e) => { setText(e.target.value); setActive(0); setOpen(true); }} />
            <ul id={listId} role="listbox" aria-label="Matching places" hidden={!showList} className="absolute z-10 mt-1 max-h-72 w-full overflow-auto rounded-md border border-control bg-surface py-1 shadow-lg">
              {found.map((place, index) => (
                <li key={place.key} id={`${listId}-${index}`} role="option" aria-selected={index === active} onMouseDown={(e) => { e.preventDefault(); choose(place); }}
                  className="cursor-pointer px-2.5 py-1.5 hover:bg-page aria-selected:bg-page aria-selected:font-semibold">{place.label}</li>
              ))}
            </ul>
          </div>
        )}
      </Field>
    </div>
  );
}
