"use client";

import { ChevronDown } from "lucide-react";
import type { Ref } from "react";
import {
  Button as AriaButton,
  Dialog,
  DialogTrigger,
  Popover,
} from "react-aria-components";

import { buttonVariants } from "@/components/ui/Button";
import { cn } from "@/lib/utils";

import { FilterChips } from "./FilterChips";

interface FilterMenuProps<T extends string> {
  name: string;
  /** What is picked, or the name when nothing is. */
  summary: string;
  hint?: string;
  options: { value: T; label: string }[];
  selected: T[];
  onChange: (selected: T[]) => void;
  single?: boolean;
  buttonRef?: Ref<HTMLButtonElement>;
}

/** A button that opens a menu of chips. Each pick applies at once. */
export function FilterMenu<T extends string>({
  name,
  summary,
  hint,
  options,
  selected,
  onChange,
  single,
  buttonRef,
}: FilterMenuProps<T>) {
  return (
    <DialogTrigger>
      <AriaButton
        ref={buttonRef}
        className={cn(
          buttonVariants({ variant: "outline" }),
          selected.length > 0 && "border-red-500",
        )}
      >
        {selected.length > 0 && <span className="sr-only">{name}: </span>}
        {summary}
        <ChevronDown className="ml-2 h-4 w-4" aria-hidden />
      </AriaButton>
      <Popover
        placement="bottom start"
        className="w-[min(28rem,calc(100vw-2rem))] rounded-lg border border-gray-700 bg-gray-900 shadow-xl shadow-black/30 data-entering:animate-popover-in data-exiting:animate-fade-out"
      >
        <Dialog aria-label={name} className="p-4 outline-none">
          <FilterChips
            label={name}
            options={options}
            selected={selected}
            onChange={onChange}
            single={single}
          />
          <div className="mt-4 flex items-center justify-between border-t border-gray-800 pt-3 text-sm text-gray-400">
            <span>{hint}</span>
            <button
              type="button"
              // Natively disabling it would drop focus, and Escape with it.
              aria-disabled={selected.length === 0}
              onClick={() => selected.length > 0 && onChange([])}
              className="rounded text-red-400 hover:text-red-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 aria-disabled:opacity-50"
            >
              Clear
            </button>
          </div>
        </Dialog>
      </Popover>
    </DialogTrigger>
  );
}
