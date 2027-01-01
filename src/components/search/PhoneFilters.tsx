"use client";

import { Filter, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { TypeFilter } from "@/components/content/TypeFilter";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { afterBackToClose } from "@/hooks/useBackToClose";
import {
  countFilters,
  type DiscoverFilters,
  NO_FILTERS,
  releasedLabel,
  withType,
} from "@/lib/discover/filters";
import { GENRES } from "@/lib/discover/genres";

import { FilterChips } from "./FilterChips";
import {
  type FilterControlsProps,
  genreOptions,
  releasedChoices,
} from "./options";
import { ServicesSwitch } from "./ServicesSwitch";
import { SortSelect } from "./SortSelect";

const listNames = new Intl.ListFormat("en", { type: "conjunction" });

/** Type and sort in view, the rest in a dialog that applies all at once. */
export function PhoneFilters({
  filters,
  onChange,
  thisYear,
  services,
}: FilterControlsProps) {
  const [draft, setDraft] = useState(filters);
  const [isOpen, setIsOpen] = useState(false);
  const openRef = useRef<HTMLButtonElement>(null);
  const count = countFilters(filters);
  const focusOpener = useCallback(() => openRef.current?.focus(), []);

  const apply = () => {
    setIsOpen(false);
    // Closing goes back in history, which would undo a change to the address
    // made any sooner.
    afterBackToClose(() => onChange(draft));
  };

  return (
    <div className="space-y-3">
      <TypeFilter
        value={filters.type}
        onChange={(type) => onChange(withType(filters, type))}
      />
      <div className="flex gap-3">
        <Button
          ref={openRef}
          variant="outline"
          className="h-11"
          onClick={() => {
            setDraft(filters);
            setIsOpen(true);
          }}
        >
          <Filter className="mr-2 h-4 w-4" aria-hidden />
          {count ? `Filters · ${count}` : "Filters"}
        </Button>
        <SortSelect
          value={filters.sort}
          onChange={(sort) => onChange({ ...filters, sort })}
          className="min-w-0 flex-1 [&_button]:h-11"
        />
      </div>
      <ActiveFilters
        filters={filters}
        onChange={onChange}
        onLastRemoved={focusOpener}
      />

      <Modal
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        title="Filters"
        footer={
          <div className="flex gap-3">
            <Button
              variant="outline"
              className="h-11 flex-1"
              onClick={() =>
                setDraft({ ...NO_FILTERS, type: draft.type, sort: draft.sort })
              }
            >
              Clear All
            </Button>
            <Button className="h-11 flex-1" onClick={apply}>
              Show Results
            </Button>
          </div>
        }
      >
        <div className="space-y-6">
          <div>
            <ServicesSwitch
              services={services}
              isSelected={draft.services}
              onChange={(isOn) => setDraft({ ...draft, services: isOn })}
            />
            {!!services?.length && (
              <p className="mt-1 text-sm text-gray-400">
                {listNames.format(services)}
              </p>
            )}
          </div>
          <section>
            <h3 className="mb-3 font-semibold text-gray-100">Genre</h3>
            <FilterChips
              label="Genre"
              options={genreOptions(draft.type)}
              selected={draft.genres}
              onChange={(genres) => setDraft({ ...draft, genres })}
            />
          </section>
          <section>
            <h3 className="mb-3 font-semibold text-gray-100">Released</h3>
            <FilterChips
              label="Released"
              options={releasedChoices(thisYear)}
              selected={draft.released ? [draft.released] : []}
              onChange={([released = null]) => setDraft({ ...draft, released })}
              single
            />
          </section>
        </div>
      </Modal>
    </div>
  );
}

interface ActiveFiltersProps {
  filters: DiscoverFilters;
  onChange: (filters: DiscoverFilters) => void;
  onLastRemoved: () => void;
}

/** The filters that are on, each removable. */
function ActiveFilters({
  filters,
  onChange,
  onLastRemoved,
}: ActiveFiltersProps) {
  const listRef = useRef<HTMLDivElement>(null);
  const removedAt = useRef<number | null>(null);

  const active = [
    ...filters.genres.map((genre) => ({
      label: GENRES[genre].label,
      without: {
        ...filters,
        genres: filters.genres.filter((other) => other !== genre),
      },
    })),
    ...(filters.released
      ? [
          {
            label: releasedLabel(filters.released),
            without: { ...filters, released: null },
          },
        ]
      : []),
    ...(filters.services
      ? [{ label: "My Services", without: { ...filters, services: false } }]
      : []),
  ];
  // The removed chip took the focus with it.
  useEffect(() => {
    if (removedAt.current === null) return;
    const next = listRef.current?.querySelectorAll("button")[removedAt.current];
    removedAt.current = null;
    if (next) next.focus();
    else onLastRemoved();
  }, [active.length, onLastRemoved]);

  if (active.length === 0) return null;

  return (
    <div ref={listRef} className="flex flex-wrap gap-2">
      {active.map(({ label, without }, index) => (
        <button
          key={label}
          type="button"
          aria-label={`Remove ${label}`}
          onClick={() => {
            removedAt.current = index;
            onChange(without);
          }}
          className="flex min-h-11 items-center gap-1.5 rounded-lg border border-red-500 bg-red-500/10 px-3 text-sm font-medium text-gray-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
        >
          {label}
          <X className="h-4 w-4 text-gray-400" aria-hidden />
        </button>
      ))}
    </div>
  );
}
