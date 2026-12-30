import { ContentCardSkeleton, PosterGrid } from "watch-this";

export function Single() {
  return (
    <div className="max-w-[220px]">
      <ContentCardSkeleton />
    </div>
  );
}

export function LoadingGrid() {
  return <PosterGrid skeletonCount={6} />;
}
