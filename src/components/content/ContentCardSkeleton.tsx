import { Play } from "lucide-react";

import { Card } from "@/components/ui/Card";

export function ContentCardSkeleton({ index = 0 }: { index?: number }) {
  return (
    <Card
      variant="entertainment"
      className="overflow-hidden skeleton-in"
      style={{ "--i": index } as React.CSSProperties}
      size="sm"
      aria-label="Loading content"
    >
      <div className="animate-pulse">
        <div className="flex h-64 w-full items-center justify-center rounded-lg bg-gray-700">
          <Play className="h-12 w-12 text-gray-400" />
        </div>
        <div className="mt-4">
          <div className="h-6 bg-gray-700 rounded w-3/4 mb-2" />
          <div className="h-5 bg-gray-700 rounded w-1/2" />
        </div>
      </div>
    </Card>
  );
}
