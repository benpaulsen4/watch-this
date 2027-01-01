"use client";

import {
  SelectionIndicator,
  ToggleButton,
  ToggleButtonGroup,
} from "react-aria-components";

export type CalendarFilterValue = "all" | "tv" | "movie";

const OPTIONS: { value: CalendarFilterValue; label: string }[] = [
  { value: "all", label: "All" },
  { value: "tv", label: "Shows" },
  { value: "movie", label: "Movies" },
];

interface CalendarFilterProps {
  value: CalendarFilterValue;
  onChange: (value: CalendarFilterValue) => void;
}

export function CalendarFilter({ value, onChange }: CalendarFilterProps) {
  return (
    <ToggleButtonGroup
      aria-label="Show"
      selectionMode="single"
      disallowEmptySelection
      selectedKeys={[value]}
      onSelectionChange={(keys) => {
        const [key] = keys;
        if (key) onChange(key as CalendarFilterValue);
      }}
      className="flex w-full rounded-lg border border-gray-600 bg-gray-800 p-1 sm:w-auto"
    >
      {OPTIONS.map(({ value: id, label }) => (
        <ToggleButton
          key={id}
          id={id}
          className="relative flex-1 rounded-md px-3 py-1.5 text-sm font-medium text-gray-300 outline-none transition-colors hover:text-white data-[selected]:text-white data-[focus-visible]:ring-2 data-[focus-visible]:ring-red-500 sm:flex-none"
        >
          <SelectionIndicator className="absolute left-0 top-0 size-full rounded-md bg-red-600 transition-[translate,width,height] duration-200 ease-[var(--ease-enter)] motion-reduce:transition-none" />
          <span className="relative">{label}</span>
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  );
}
