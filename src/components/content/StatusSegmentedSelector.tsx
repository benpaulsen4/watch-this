"use client";

import {
  type Key,
  SelectionIndicator,
  ToggleButton,
  ToggleButtonGroup,
} from "react-aria-components";

import { ContentTypeEnum, WatchStatusEnum } from "@/lib/db/schema";
import { cn } from "@/lib/utils";

import { getAvailableStatuses, getStatusConfig } from "./StatusBadge";

export type StatusSelection = WatchStatusEnum | "none";

interface StatusSegmentedSelectorBaseProps {
  contentType?: ContentTypeEnum;
  disabled?: boolean;
  className?: string;
  size?: "default" | "sm" | "lg";
  includeNone?: boolean;
}

/**
 * `multiple` decides both what `value` holds and what `onValueChange` receives,
 * so the two modes are separate shapes. Callers then get an exactly-typed
 * callback instead of having to cast whatever comes back.
 */
export type StatusSegmentedSelectorProps =
  | (StatusSegmentedSelectorBaseProps & {
      multiple?: false;
      value: WatchStatusEnum | null;
      onValueChange: (status: WatchStatusEnum) => void;
    })
  | (StatusSegmentedSelectorBaseProps & {
      multiple: true;
      value: StatusSelection[] | null;
      onValueChange: (statuses: StatusSelection[]) => void;
    });

const statusColors = {
  planning: "bg-yellow-400",
  watching: "bg-green-400",
  paused: "bg-orange-400",
  completed: "bg-blue-400",
  dropped: "bg-red-400",
  none: "bg-gray-400",
} as const;

const sizeClasses = {
  sm: { container: "p-1", button: "px-2 py-1 text-xs min-h-[24px]" },
  default: { container: "p-1", button: "px-3 py-1.5 text-sm min-h-[32px]" },
  lg: { container: "p-1.5", button: "px-4 py-2 text-base min-h-[40px]" },
};

export function StatusSegmentedSelector(props: StatusSegmentedSelectorProps) {
  const {
    value,
    contentType,
    disabled = false,
    className,
    size = "default",
    multiple = false,
    includeNone = false,
  } = props;

  let availableStatuses: StatusSelection[] = contentType
    ? getAvailableStatuses(contentType)
    : ["planning", "watching", "paused", "completed", "dropped"];
  if (includeNone) {
    availableStatuses = ["none", ...availableStatuses];
  }

  const selectedKeys: StatusSelection[] = Array.isArray(value)
    ? value
    : value
      ? [value]
      : [];

  // Narrowing on `props.multiple` keeps the value/callback pairing the union enforces.
  const handleSelectionChange = (keys: Set<Key>) => {
    const selected = [...keys] as StatusSelection[];
    if (props.multiple) {
      props.onValueChange(selected);
    } else if (selected[0] && selected[0] !== "none" && selected[0] !== value) {
      props.onValueChange(selected[0]);
    }
  };

  return (
    <ToggleButtonGroup
      selectionMode={multiple ? "multiple" : "single"}
      disallowEmptySelection={!multiple}
      selectedKeys={selectedKeys}
      onSelectionChange={handleSelectionChange}
      isDisabled={disabled}
      aria-label={`Select watch status${contentType ? ` for ${contentType}` : ""}`}
      className={cn(
        "inline-flex flex-wrap bg-gray-800 border border-gray-600 rounded-lg",
        "justify-center sm:justify-start",
        "data-[disabled]:opacity-50 data-[disabled]:cursor-not-allowed",
        sizeClasses[size].container,
        className,
      )}
    >
      {availableStatuses.map((status) => {
        const config =
          status === "none"
            ? { label: "None", description: "No status" }
            : getStatusConfig(status);

        return (
          <ToggleButton
            key={status}
            id={status}
            aria-label={`${config?.label || status} status${
              config?.description ? `: ${config.description}` : ""
            }`}
            className={cn(
              "group relative flex items-center justify-center gap-1.5 rounded-md font-medium",
              "text-gray-300 transition-colors hover:bg-gray-700 hover:text-white data-[selected]:text-white",
              "outline-none data-[focus-visible]:ring-2 data-[focus-visible]:ring-red-500 data-[focus-visible]:ring-offset-2 data-[focus-visible]:ring-offset-gray-800",
              "data-[disabled]:cursor-not-allowed",
              sizeClasses[size].button,
            )}
          >
            <SelectionIndicator className="absolute left-0 top-0 size-full rounded-md bg-red-600 shadow-sm transition-[translate,width,height] duration-200 ease-[var(--ease-enter)] motion-reduce:transition-none data-[exiting]:animate-fade-out" />
            <span
              aria-hidden="true"
              className={cn(
                "relative w-2 h-2 rounded-full flex-shrink-0 group-data-[selected]:bg-white",
                statusColors[status],
              )}
            />
            <span className="relative truncate">{config?.label}</span>
          </ToggleButton>
        );
      })}
    </ToggleButtonGroup>
  );
}

export default StatusSegmentedSelector;
