"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/Button";
import type { CalendarEntry } from "@/lib/calendar/types";
import { cn } from "@/lib/utils";

import {
  addDays,
  addMonths,
  formatDay,
  formatMonth,
  isHighlight,
  monthOf,
  monthWeeks,
} from "./days";

interface MonthGridProps {
  entries: CalendarEntry[];
  today: string;
  /** The first and last months that can be opened. */
  firstMonth: string;
  lastMonth: string;
  /** The month being read in the agenda. The grid follows it. */
  month: string;
  /** May return the day jumped to, if that is not the one picked. */
  onPick: (day: string) => string | void;
}

const WEEKDAYS = Array.from({ length: 7 }, (_, i) => addDays("2024-01-01", i));

const KEY_STEPS: Record<string, number> = {
  ArrowLeft: -1,
  ArrowRight: 1,
  ArrowUp: -7,
  ArrowDown: 7,
};

const END_STYLE =
  "aria-disabled:pointer-events-none aria-disabled:opacity-50";

const clamp = (value: string, low: string, high: string) =>
  value < low ? low : value > high ? high : value;

export function MonthGrid({
  entries,
  today,
  firstMonth,
  lastMonth,
  month: agendaMonth,
  onPick,
}: MonthGridProps) {
  const startDay = (month: string) =>
    month === monthOf(today) ? today : `${month}-01`;

  // The one day Tab reaches. Its month is the month shown.
  const [storedDay, setFocusedDay] = useState(startDay(agendaMonth));
  const [followed, setFollowed] = useState(agendaMonth);

  let focusedDay = storedDay;
  if (agendaMonth !== followed) {
    setFollowed(agendaMonth);
    if (agendaMonth !== monthOf(focusedDay))
      focusedDay = startDay(agendaMonth);
  }
  const month = clamp(monthOf(focusedDay), firstMonth, lastMonth);
  if (month !== monthOf(focusedDay)) focusedDay = startDay(month);
  if (focusedDay !== storedDay) setFocusedDay(focusedDay);

  // Replacing the month's buttons drops focus without a blur React sees, so
  // this stays true and focus is put back.
  const hasFocus = useRef(false);
  const movedByKey = useRef(false);
  const gridRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!hasFocus.current) return;
    gridRef.current
      ?.querySelector<HTMLElement>(`[data-day="${focusedDay}"]`)
      // An arrow key should bring its day into view; other moves should not
      // scroll the page or the dialog.
      ?.focus({ preventScroll: !movedByKey.current });
    movedByKey.current = false;
  }, [focusedDay]);

  const byDay = new Map<string, CalendarEntry[]>();
  for (const entry of entries) {
    if (monthOf(entry.date) !== month) continue;
    byDay.set(entry.date, [...(byDay.get(entry.date) ?? []), entry]);
  }

  const onKeyDown = (event: React.KeyboardEvent) => {
    const step = KEY_STEPS[event.key];
    // Alt+Left, for one, is the browser's Back.
    if (!step || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    const day = addDays(focusedDay, step);
    if (monthOf(day) < firstMonth || monthOf(day) > lastMonth) return;
    movedByKey.current = true;
    setFocusedDay(day);
  };

  const atStart = month <= firstMonth;
  const atEnd = month >= lastMonth;
  const turn = (count: number) =>
    setFocusedDay(startDay(addMonths(month, count)));

  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <h2 aria-live="polite" className="font-semibold text-gray-100">
          {formatMonth(month)}
        </h2>
        <div className="-mr-2.5 flex">
          <Button
            variant="ghost"
            size="icon"
            aria-label="Previous month"
            // Not `disabled`, which would drop focus on reaching the end.
            aria-disabled={atStart}
            className={END_STYLE}
            onClick={() => atStart || turn(-1)}
          >
            <ChevronLeft className="h-5 w-5" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Next month"
            // Not `disabled`, which would drop focus on reaching the end.
            aria-disabled={atEnd}
            className={END_STYLE}
            onClick={() => atEnd || turn(1)}
          >
            <ChevronRight className="h-5 w-5" />
          </Button>
        </div>
      </div>

      <div
        ref={gridRef}
        role="grid"
        aria-label={formatMonth(month)}
        onKeyDown={onKeyDown}
        onFocus={() => (hasFocus.current = true)}
        onBlur={() => (hasFocus.current = false)}
        className="text-sm"
      >
        <div role="row" className="grid grid-cols-7">
          {WEEKDAYS.map((day) => (
            <span
              key={day}
              role="columnheader"
              aria-label={formatDay(day, { weekday: "long" })}
              className="py-1 text-center text-xs text-gray-400"
            >
              {formatDay(day, { weekday: "narrow" })}
            </span>
          ))}
        </div>
        {monthWeeks(month).map((week, index) => (
          <div key={index} role="row" className="grid grid-cols-7">
            {week.map((day, column) => {
              if (!day) return <span key={column} role="gridcell" />;
              const onDay = byDay.get(day) ?? [];
              const count = onDay.length;
              return (
                <span key={day} role="gridcell" className="flex justify-center">
                  <button
                    type="button"
                    data-day={day}
                    tabIndex={day === focusedDay ? 0 : -1}
                    aria-current={day === today ? "date" : undefined}
                    aria-label={`${formatDay(day, {
                      weekday: "long",
                      day: "numeric",
                      month: "long",
                    })}, ${
                      count === 0
                        ? "nothing out"
                        : `${count} ${count === 1 ? "release" : "releases"}`
                    }`}
                    onClick={() => {
                      const target = onPick(day) ?? day;
                      setFocusedDay(
                        monthOf(target) === monthOf(day) ? day : target,
                      );
                    }}
                    className={cn(
                      "group flex h-11 w-full flex-col items-center rounded-md pt-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500",
                      count > 0 ? "text-gray-100" : "text-gray-400",
                    )}
                  >
                    <span
                      className={cn(
                        "flex h-8 w-8 items-center justify-center rounded-full",
                        day === today
                          ? "bg-red-600 font-semibold text-white"
                          : "group-hover:bg-gray-800",
                      )}
                    >
                      {Number(day.slice(8))}
                    </span>
                    {count > 0 && (
                      <Marker highlight={onDay.some(isHighlight)} />
                    )}
                  </button>
                </span>
              );
            })}
          </div>
        ))}
      </div>

      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 border-t border-gray-800 pt-3 text-xs text-gray-400">
        <span className="flex items-center gap-1.5">
          <Marker highlight={false} /> Episode
        </span>
        <span className="flex items-center gap-1.5">
          <Marker highlight /> New season, finale or movie
        </span>
      </div>
    </div>
  );
}

function Marker({ highlight }: { highlight: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        "rounded-full",
        highlight ? "h-1 w-3.5 bg-gray-100" : "h-1 w-1 bg-gray-400",
      )}
    />
  );
}
