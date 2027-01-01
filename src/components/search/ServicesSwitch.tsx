"use client";

import Link from "next/link";

import { Switch } from "@/components/ui/Switch";

interface ServicesSwitchProps {
  /** Names of the saved services. Undefined until known. */
  services: string[] | undefined;
  isSelected: boolean;
  onChange: (isSelected: boolean) => void;
}

export function ServicesSwitch({
  services,
  isSelected,
  onChange,
}: ServicesSwitchProps) {
  const hasNone = services?.length === 0;
  return (
    <div className="flex min-h-10 flex-wrap items-center gap-x-3">
      <Switch
        isSelected={isSelected && !hasNone}
        onChange={onChange}
        isDisabled={hasNone}
        label="On My Services"
        // Inline, it would sit above the middle of the row.
        className="flex min-h-11 md:min-h-10"
      />
      {hasNone && (
        <Link
          href="/profile#streaming"
          className="inline-flex min-h-11 items-center text-sm text-red-400 underline underline-offset-4 hover:text-red-300 md:min-h-0"
        >
          Choose Your Services
        </Link>
      )}
    </div>
  );
}
