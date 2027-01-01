"use client";

import { type Key, ToggleButton, ToggleButtonGroup } from "react-aria-components";

interface FilterChipsProps<T extends string> {
  label: string;
  options: { value: T; label: string }[];
  selected: T[];
  onChange: (selected: T[]) => void;
  /** Picking one unpicks the last. Picking it again leaves none. */
  single?: boolean;
}

export function FilterChips<T extends string>({
  label,
  options,
  selected,
  onChange,
  single = false,
}: FilterChipsProps<T>) {
  return (
    <ToggleButtonGroup
      aria-label={label}
      selectionMode={single ? "single" : "multiple"}
      selectedKeys={selected}
      onSelectionChange={(keys: Set<Key>) =>
        onChange(
          options.flatMap(({ value }) => (keys.has(value) ? value : [])),
        )
      }
      className="flex flex-wrap gap-2"
    >
      {options.map(({ value, label: text }) => (
        <ToggleButton
          key={value}
          id={value}
          className="min-h-11 rounded-lg border border-gray-600 px-3 text-sm font-medium text-gray-300 outline-none transition-colors hover:border-gray-500 hover:text-white data-[selected]:border-red-500 data-[selected]:bg-red-600 data-[selected]:text-white data-[focus-visible]:ring-2 data-[focus-visible]:ring-red-500 data-[focus-visible]:ring-offset-2 data-[focus-visible]:ring-offset-gray-900 md:min-h-9"
        >
          {text}
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  );
}
