export function CalendarSkeleton() {
  return (
    <div role="status" aria-label="Loading calendar">
      <div className="mb-4 h-6 w-40 animate-pulse rounded bg-gray-800" />
      {Array.from({ length: 7 }, (_, row) => (
        <div
          key={row}
          className="flex animate-pulse gap-5 border-t border-gray-800 py-3 lg:gap-14"
        >
          <div className="h-10 w-10 flex-none rounded-full bg-gray-800" />
          <div className="h-[66px] w-11 flex-none rounded-md bg-gray-800" />
          <div className="flex-1 space-y-2 self-center">
            <div className="h-4 w-2/5 rounded bg-gray-800" />
            <div className="h-3 w-3/5 rounded bg-gray-800" />
          </div>
        </div>
      ))}
    </div>
  );
}
