"use client";

import Dropdown from "@/components/ui/Dropdown";
import type { DiscoverSort } from "@/lib/discover/filters";

export const SORT_OPTIONS: { key: DiscoverSort; label: string }[] = [
  { key: "popular", label: "Popular" },
  { key: "rated", label: "Top Rated" },
  { key: "newest", label: "Newest" },
];

interface SortSelectProps {
  value: DiscoverSort;
  onChange: (sort: DiscoverSort) => void;
  className?: string;
}

export function SortSelect({ value, onChange, className }: SortSelectProps) {
  return (
    <Dropdown
      ariaLabel="Sort by"
      options={SORT_OPTIONS}
      selectedKey={value}
      onSelectionChange={(key) => key && onChange(key as DiscoverSort)}
      className={className}
    />
  );
}
