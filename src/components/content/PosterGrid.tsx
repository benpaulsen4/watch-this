import { cn } from "@/lib/utils";

import { ContentCardSkeleton } from "./ContentCardSkeleton";

interface PosterGridProps {
  children?: React.ReactNode;
  /** Draws this many loading cards instead of children. */
  skeletonCount?: number;
  className?: string;
}

/** The grid for content cards, loading or loaded. */
export function PosterGrid({
  children,
  skeletonCount,
  className,
}: PosterGridProps) {
  return (
    <div
      className={cn(
        "grid grid-cols-2 gap-6 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6",
        className,
      )}
    >
      {skeletonCount === undefined
        ? children
        : Array.from({ length: skeletonCount }, (_, i) => (
            <ContentCardSkeleton key={i} index={i} />
          ))}
    </div>
  );
}
