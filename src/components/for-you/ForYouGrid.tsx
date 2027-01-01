"use client";

import { ChevronDown, ChevronUp } from "lucide-react";
import { useState } from "react";

import { ContentCardSkeleton } from "@/components/content/ContentCardSkeleton";
import { PosterGrid } from "@/components/content/PosterGrid";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";

const FULL = 12;

/** Hides all but two rows, at each of PosterGrid's column counts. */
const TWO_ROWS =
  "max-sm:[&>*:nth-child(n+5)]:hidden sm:max-md:[&>*:nth-child(n+7)]:hidden md:max-xl:[&>*:nth-child(n+9)]:hidden xl:[&>*:nth-child(n+13)]:hidden";

/** Hides the button where two rows already show everything. */
function buttonVisibility(count: number): string {
  if (count <= 4) return "hidden";
  if (count <= 6) return "sm:hidden";
  if (count <= 8) return "md:hidden";
  if (count <= 12) return "xl:hidden";
  return "";
}

interface ForYouGridProps {
  /** The cards. */
  children?: React.ReactNode[];
  /** Fills the grid with placeholders. */
  loading?: boolean;
  onCollapse?: () => void;
  /** The Show All button. */
  toggleRef?: React.Ref<HTMLButtonElement>;
}

export function ForYouGrid({
  children = [],
  loading = false,
  onCollapse,
  toggleRef,
}: ForYouGridProps) {
  const [expanded, setExpanded] = useState(false);
  const count = children.length;
  const placeholders = loading ? Math.max(0, FULL - count) : 0;

  const toggle = () => {
    setExpanded(!expanded);
    if (expanded) onCollapse?.();
  };

  return (
    <>
      <PosterGrid className={expanded ? undefined : TWO_ROWS}>
        {children}
        {Array.from({ length: placeholders }, (_, i) => (
          <ContentCardSkeleton key={`placeholder-${i}`} index={i} />
        ))}
      </PosterGrid>
      <div className={cn("mt-6 flex justify-center", buttonVisibility(count))}>
        <Button
          ref={toggleRef}
          variant="outline"
          aria-expanded={expanded}
          onClick={toggle}
        >
          {expanded ? "Show Less" : `Show All ${count}`}
          {expanded ? (
            <ChevronUp className="ml-2 h-4 w-4" />
          ) : (
            <ChevronDown className="ml-2 h-4 w-4" />
          )}
        </Button>
      </div>
    </>
  );
}
