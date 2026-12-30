import type { UndatedEntry } from "@/lib/calendar/types";
import type { TMDBContent } from "@/lib/content-status/types";

import { CalendarRow } from "./CalendarRow";

interface NoDateYetProps {
  entries: UndatedEntry[];
  titleFor: (entry: UndatedEntry) => TMDBContent | undefined;
  onOpen: (title: TMDBContent) => void;
}

export function NoDateYet({ entries, titleFor, onOpen }: NoDateYetProps) {
  if (entries.length === 0) return null;

  return (
    <section className="rounded-xl border border-gray-800 bg-gray-900 p-4">
      <h2 className="mb-3 font-semibold text-gray-100">No Date Yet</h2>
      <ul className="grid grid-cols-1 gap-3">
        {entries.map((entry) => {
          const title = titleFor(entry);
          return (
            title && (
              <li key={`${entry.contentType}-${entry.tmdbId}`}>
                <CalendarRow
                  title={title}
                  detail={
                    entry.season === null
                      ? "Movie"
                      : `Season ${entry.season} announced`
                  }
                  onOpen={onOpen}
                />
              </li>
            )
          );
        })}
      </ul>
    </section>
  );
}
