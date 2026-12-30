import type { CalendarEntry } from "@/lib/calendar/types";
import type { TMDBContent } from "@/lib/content-status/types";
import { cn } from "@/lib/utils";

import { CalendarRow, EntryTags } from "./CalendarRow";
import {
  type DayGroup,
  entryDetail,
  formatDay,
  formatMonth,
  type MonthGroup,
} from "./days";

interface CalendarAgendaProps {
  months: MonthGroup[];
  today: string;
  titleFor: (entry: CalendarEntry) => TMDBContent | undefined;
  onOpen: (title: TMDBContent) => void;
}

export const dayId = (day: string) => `day-${day}`;

export function CalendarAgenda({
  months,
  today,
  titleFor,
  onOpen,
}: CalendarAgendaProps) {
  const renderDay = ({ day, entries }: DayGroup) => {
    const isToday = day === today;
    return (
      <li
        key={day}
        id={dayId(day)}
        // So a jump to this day can put focus here.
        tabIndex={-1}
        className="flex gap-5 border-t border-gray-800 py-3 outline-none focus-visible:ring-2 focus-visible:ring-red-500 lg:gap-14"
      >
        <h3
          aria-label={`${isToday ? "Today, " : ""}${formatDay(day, {
            weekday: "long",
            day: "numeric",
            month: "long",
          })}`}
          className="flex w-10 flex-none flex-col items-center text-xs text-gray-400"
        >
          <span className={cn(isToday && "text-red-400")}>
            {isToday ? "Today" : formatDay(day, { weekday: "short" })}
          </span>
          <span
            className={cn(
              "mt-0.5 flex h-10 w-10 items-center justify-center text-xl font-semibold text-gray-100",
              isToday && "rounded-full bg-red-600 text-white",
            )}
          >
            {Number(day.slice(8))}
          </span>
        </h3>
        {entries.length === 0 ? (
          <p className="self-center text-sm text-gray-400">Nothing out today</p>
        ) : (
          <ul className="grid min-w-0 flex-1 grid-cols-1 gap-3 lg:grid-cols-2 lg:gap-x-8">
            {entries.map((entry) => {
              const title = titleFor(entry);
              const part =
                entry.kind === "movie"
                  ? entry.tags.join()
                  : `${entry.season}-${entry.first}`;
              return (
                title && (
                  <li key={`${entry.kind}-${entry.tmdbId}-${part}`}>
                    <CalendarRow
                      title={title}
                      detail={entryDetail(entry)}
                      watched={entry.watched}
                      onOpen={onOpen}
                    >
                      <EntryTags entry={entry} />
                    </CalendarRow>
                  </li>
                )
              );
            })}
          </ul>
        )}
      </li>
    );
  };

  return months.map(({ month, days }) => (
    <section key={month} data-month={month} className="mb-8">
      <h2 className="mb-3 text-xl font-semibold text-gray-100">
        {formatMonth(month)}
      </h2>
      <ul>{days.map(renderDay)}</ul>
    </section>
  ));
}
