"use client";

import { ArrowDown, ArrowUp } from "lucide-react";
import { usePathname, useSearchParams } from "next/navigation";
import { useCallback } from "react";

import { StatusSegmentedSelector } from "@/components/content/StatusSegmentedSelector";
import { Button } from "@/components/ui/Button";
import { useProgressRouter } from "@/hooks/useProgressRouter";
import { ListTypeEnum, WatchStatusEnum } from "@/lib/db/schema";
import { cn } from "@/lib/utils";

interface ListFiltersProps {
  listType: ListTypeEnum;
  /** Off for signed-out visitors, who have no watch status. */
  showStatus?: boolean;
}

export function ListFilters({
  listType,
  showStatus = true,
}: ListFiltersProps) {
  const router = useProgressRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const createQueryString = useCallback(
    (params: Record<string, string | string[] | null>) => {
      const newSearchParams = new URLSearchParams(searchParams.toString());

      for (const [key, value] of Object.entries(params)) {
        if (value === null) {
          newSearchParams.delete(key);
        } else if (Array.isArray(value)) {
          newSearchParams.delete(key);
          value.forEach((v) => newSearchParams.append(key, v));
        } else {
          newSearchParams.set(key, value);
        }
      }

      return newSearchParams.toString();
    },
    [searchParams]
  );

  const currentSortOrder =
    searchParams.get("sortOrder") === "descending" ? "descending" : "ascending";
  const currentWatchStatuses = searchParams.getAll("watchStatus") as (
    | WatchStatusEnum
    | "none"
  )[];

  const handleStatusChange = (statuses: (WatchStatusEnum | "none")[]) => {
    // If empty, we can remove the param to imply "all".
    if (statuses.length === 0) {
      router.push(`${pathname}?${createQueryString({ watchStatus: null })}`);
    } else {
      router.push(
        `${pathname}?${createQueryString({ watchStatus: statuses })}`
      );
    }
  };

  const toggleSortOrder = () => {
    const newOrder =
      currentSortOrder === "ascending" ? "descending" : "ascending";
    router.push(`${pathname}?${createQueryString({ sortOrder: newOrder })}`);
  };

  const contentType = listType === "movies" ? "movie" : undefined;

  return (
    <div className="flex flex-row items-center justify-between gap-4 mb-6">
      {showStatus && (
        <StatusSegmentedSelector
          value={currentWatchStatuses}
          onValueChange={handleStatusChange}
          multiple={true}
          includeNone={true}
          size="sm"
          contentType={contentType}
        />
      )}

      <Button
        variant="ghost"
        onClick={toggleSortOrder}
        className="ml-auto flex-none gap-2 px-3 text-gray-400 sm:px-4"
      >
        <span className={cn(showStatus && "sr-only sm:not-sr-only")}>
          {currentSortOrder === "ascending" ? "Oldest first" : "Newest first"}
        </span>
        {currentSortOrder === "ascending" ? (
          <ArrowUp aria-hidden="true" className="h-4 w-4" />
        ) : (
          <ArrowDown aria-hidden="true" className="h-4 w-4" />
        )}
      </Button>
    </div>
  );
}
