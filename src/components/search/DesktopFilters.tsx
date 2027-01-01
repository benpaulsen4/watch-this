"use client";

import { useRef } from "react";

import { TypeFilter } from "@/components/content/TypeFilter";
import { Button } from "@/components/ui/Button";
import {
  countFilters,
  NO_FILTERS,
  releasedLabel,
  withType,
} from "@/lib/discover/filters";

import { FilterMenu } from "./FilterMenu";
import {
  type FilterControlsProps,
  genreOptions,
  genreSummary,
  releasedChoices,
} from "./options";
import { ServicesSwitch } from "./ServicesSwitch";
import { SortSelect } from "./SortSelect";

/** One row of filters. Every change applies at once. */
export function DesktopFilters({
  filters,
  onChange,
  thisYear,
  services,
}: FilterControlsProps) {
  const genreRef = useRef<HTMLButtonElement>(null);
  const isFiltered = filters.type !== "all" || countFilters(filters) > 0;
  return (
    <div className="flex flex-wrap items-center gap-3">
      <TypeFilter
        value={filters.type}
        onChange={(type) => onChange(withType(filters, type))}
      />
      <FilterMenu
        buttonRef={genreRef}
        name="Genre"
        summary={genreSummary(filters.genres)}
        hint="Matches any you pick"
        options={genreOptions(filters.type)}
        selected={filters.genres}
        onChange={(genres) => onChange({ ...filters, genres })}
      />
      <FilterMenu
        name="Released"
        summary={
          filters.released ? releasedLabel(filters.released) : "Released"
        }
        options={releasedChoices(thisYear)}
        selected={filters.released ? [filters.released] : []}
        onChange={([released = null]) => onChange({ ...filters, released })}
        single
      />
      <ServicesSwitch
        services={services}
        isSelected={filters.services}
        onChange={(isOn) => onChange({ ...filters, services: isOn })}
      />
      {isFiltered && (
        <Button
          variant="ghost"
          onClick={() => {
            onChange({ ...NO_FILTERS, sort: filters.sort });
            // This button goes, and would take the focus with it.
            genreRef.current?.focus();
          }}
        >
          Clear All
        </Button>
      )}
      <SortSelect
        value={filters.sort}
        onChange={(sort) => onChange({ ...filters, sort })}
        className="ml-auto w-32"
      />
    </div>
  );
}
