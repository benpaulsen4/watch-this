import { Play } from "lucide-react";

/** Matches ContentCard's shape. */
export function ContentCardSkeleton({ index = 0 }: { index?: number }) {
  return (
    <div
      className="min-w-0 skeleton-in"
      style={{ "--i": index } as React.CSSProperties}
      aria-label="Loading content"
    >
      <div className="animate-pulse">
        <div className="flex aspect-2/3 items-center justify-center rounded-xl bg-gray-700">
          <Play className="h-12 w-12 text-gray-400" />
        </div>
        <div className="mt-3 space-y-2">
          <div className="h-5 w-3/4 rounded bg-gray-700" />
          <div className="h-4 w-1/2 rounded bg-gray-700" />
        </div>
      </div>
    </div>
  );
}
