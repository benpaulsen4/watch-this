"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowUp, Calendar, ChevronDown } from "lucide-react";
import Link from "next/link";
import {
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { ContentDetailsModal } from "@/components/content/ContentDetailsModal";
import { PageHeading } from "@/components/shell/PageHeading";
import { Button } from "@/components/ui/Button";
import { afterBackToClose } from "@/hooks/useBackToClose";
import { useMonthInView } from "@/hooks/useMonthInView";
import { api } from "@/lib/api/client";
import * as calendarApi from "@/lib/calendar/contract";
import type {
  CalendarEntry,
  CalendarResponse,
  UndatedEntry,
} from "@/lib/calendar/types";
import type { TMDBContent } from "@/lib/content-status/types";
import { refetchOnResume } from "@/lib/refetch-on-resume";
import { cn } from "@/lib/utils";

import { CalendarAgenda, dayId } from "./CalendarAgenda";
import { CalendarEmptyState } from "./CalendarEmptyState";
import { CalendarFilter, type CalendarFilterValue } from "./CalendarFilter";
import { CalendarSkeleton } from "./CalendarSkeleton";
import { formatDay, groupByMonth, monthOf } from "./days";
import { HoldScroll } from "./HoldScroll";
import { JumpToDate } from "./JumpToDate";
import { MonthGrid } from "./MonthGrid";
import { NoDateYet } from "./NoDateYet";
import { notePlace, restorePlace } from "./place";
import { usePickedMonth } from "./usePickedMonth";

const QUERY_KEY = ["calendar"];
/** Between batches while the server fetches titles it has never seen. */
const PENDING_REFETCH_MS = 500;

export function CalendarClient() {
  const [filter, setFilter] = useState<CalendarFilterValue>("all");
  const { data, isError, isFetching, refetch } = useQuery({
    queryKey: QUERY_KEY,
    queryFn: ({ signal }) =>
      api(calendarApi.getCalendar, undefined, { signal }),
    refetchInterval: ({ state }) =>
      state.status === "success" && state.data?.pending
        ? PENDING_REFETCH_MS
        : false,
    refetchOnWindowFocus: refetchOnResume,
  });

  // With nothing to show, a failure is the same as the first load failing.
  const stalled =
    isError && data?.pending && !data.entries.length && !data.undated.length;

  if (data && !stalled) {
    return (
      <CalendarPage
        data={data}
        failed={isError}
        filter={filter}
        onFilter={setFilter}
      />
    );
  }

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <PageHeading title="Calendar" />
      {isError ? (
        <div className="py-12 text-center">
          <p className="mb-4 text-gray-300">Couldn&apos;t load your calendar</p>
          <Button
            variant="outline"
            loading={isFetching}
            onClick={() => refetch()}
          >
            Try Again
          </Button>
        </div>
      ) : (
        <CalendarSkeleton />
      )}
    </main>
  );
}

const typeOf = (entry: CalendarEntry | UndatedEntry) =>
  "contentType" in entry
    ? entry.contentType
    : entry.kind === "movie"
      ? "movie"
      : "tv";

interface CalendarPageProps {
  data: CalendarResponse;
  /** The last request failed, so nothing more is coming for now. */
  failed: boolean;
  filter: CalendarFilterValue;
  onFilter: (filter: CalendarFilterValue) => void;
}

function CalendarPage({
  data,
  failed,
  filter,
  onFilter,
}: CalendarPageProps) {
  const { today, from, country, pending } = data;
  const queryClient = useQueryClient();
  const [shownFrom, setShownFrom] = useState(today);
  const [jumpOpen, setJumpOpen] = useState(false);
  const [opened, setOpened] = useState<TMDBContent | null>(null);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const agendaRef = useRef<HTMLDivElement>(null);

  const titles = useMemo(
    () => new Map(data.titles.map((t) => [`${t.contentType}:${t.tmdbId}`, t])),
    [data.titles],
  );
  const titleFor = useCallback(
    (entry: CalendarEntry | UndatedEntry) =>
      titles.get(`${typeOf(entry)}:${entry.tmdbId}`),
    [titles],
  );

  const { entries, undated } = useMemo(() => {
    const matches = (entry: CalendarEntry | UndatedEntry) =>
      filter === "all" || typeOf(entry) === filter;
    return {
      entries: data.entries.filter(matches),
      undated: data.undated.filter(matches),
    };
  }, [data, filter]);

  // `today` can move on while the page is open; never hide it.
  const start = shownFrom < today ? shownFrom : today;
  const earlier = entries.findLast((entry) => entry.date < start);
  const months = useMemo(
    () => groupByMonth(entries.filter((e) => e.date >= start), today),
    [entries, start, today],
  );

  const picked = usePickedMonth();
  const inView = useMonthInView(agendaRef);
  const monthShown = picked.month ?? inView ?? monthOf(today);
  const monthName = formatDay(`${monthShown}-01`, { month: "long" });
  const lastEntryDay = entries.at(-1)?.date ?? today;
  const lastMonth = monthOf(lastEntryDay > today ? lastEntryDay : today);

  const focusDay = useRef<string | null>(null);
  const jumpTo = useRef<string | null>(null);
  const jumpAfterClose = useRef<string | null>(null);
  // Runs after HoldScroll has put the page back, so a jump wins over it.
  useLayoutEffect(() => {
    if (focusDay.current) {
      const row = document.getElementById(dayId(focusDay.current));
      focusDay.current = null;
      row?.focus({ preventScroll: true });
    }
    if (jumpTo.current) {
      const row = document.getElementById(dayId(jumpTo.current));
      jumpTo.current = null;
      row?.scrollIntoView();
      picked.land();
    }
  });

  const showEarlier = () => {
    if (!earlier) return;
    const from = `${monthOf(earlier.date)}-01`;
    // The button goes with the last earlier month, and focus would go with it.
    if (!entries.some((entry) => entry.date < from))
      focusDay.current = entries.find((entry) => entry.date >= from)!.date;
    setShownFrom(from);
  };

  const [, rerender] = useState(0);
  const pickDay = (day: string) => {
    const days = [...entries.map((entry) => entry.date), today].sort();
    const target = days.find((d) => d >= day) ?? days.at(-1)!;
    if (target < start) setShownFrom(`${monthOf(target)}-01`);
    picked.pick(target);
    if (jumpOpen) {
      jumpAfterClose.current = target;
      setJumpOpen(false);
    } else {
      jumpTo.current = target;
      rerender((count) => count + 1);
    }
    return target;
  };

  const onJumpClosed = () => {
    const day = jumpAfterClose.current;
    if (!day) return;
    jumpAfterClose.current = null;
    afterBackToClose(() => {
      const row = document.getElementById(dayId(day));
      row?.scrollIntoView();
      row?.focus({ preventScroll: true });
      picked.land();
    });
  };

  const refresh = () =>
    void queryClient.invalidateQueries({ queryKey: QUERY_KEY });

  const open = useCallback((title: TMDBContent) => {
    setOpened(title);
    setIsDialogOpen(true);
  }, []);

  // Closing goes back in history, which returns the scroll to where it was when
  // the dialog opened, however the page has changed since.
  const close = () => {
    const place = notePlace();
    picked.pause();
    setIsDialogOpen(false);
    afterBackToClose(() => {
      restorePlace(place);
      picked.land();
      refresh();
    });
  };

  const changeFilter = (value: CalendarFilterValue) => {
    picked.clear();
    onFilter(value);
  };

  const hasUpcoming = entries.some((entry) => entry.date >= today);
  const isEmpty = entries.length === 0 && undated.length === 0;
  const followsMovie = data.titles.some((t) => t.contentType === "movie");

  const monthGrid = (
    <MonthGrid
      entries={entries}
      today={today}
      firstMonth={monthOf(from)}
      lastMonth={lastMonth}
      month={monthShown}
      onPick={pickDay}
    />
  );

  const adding =
    pending > 0 && !failed
      ? `Adding dates for ${pending} more ${pending === 1 ? "title" : "titles"}…`
      : "";

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 [overflow-anchor:none]">
      <PageHeading
        title="Calendar"
        actions={
          <>
            <Button
              variant="outline"
              className="lg:hidden"
              aria-label={`${monthName}, jump to a date`}
              onClick={() => setJumpOpen(true)}
            >
              <Calendar className="mr-2 h-4 w-4" />
              {monthName}
              <ChevronDown className="ml-2 h-4 w-4" />
            </Button>
            <div className="hidden sm:block">
              <CalendarFilter value={filter} onChange={changeFilter} />
            </div>
          </>
        }
      />
      <div className="mb-6 sm:hidden">
        <CalendarFilter value={filter} onChange={changeFilter} />
      </div>

      {/* Always mounted, or screen readers miss the changes. */}
      <p
        role="status"
        className={cn("text-sm text-gray-400", adding && "mb-4")}
      >
        {adding}
      </p>
      {country === null && followsMovie && filter !== "tv" && (
        <p className="mb-4 text-sm text-gray-400">
          <Link
            href="/profile#streaming"
            className="text-red-400 underline underline-offset-4 hover:text-red-300"
          >
            Set your country
          </Link>{" "}
          to see local movie dates.
        </p>
      )}

      {isEmpty ? (
        pending === 0 && (
          <CalendarEmptyState kind={data.titles.length === 0 ? "all" : filter} />
        )
      ) : (
        <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-10">
          <div ref={agendaRef}>
            {earlier && (
              <div className="mb-4 flex justify-center">
                <Button variant="ghost" onClick={showEarlier}>
                  <ArrowUp className="mr-2 h-4 w-4" />
                  Show Earlier
                </Button>
              </div>
            )}
            <HoldScroll filter={filter} start={start} onHeld={picked.follow}>
              {(hasUpcoming || start < today) && (
                <CalendarAgenda
                  months={months}
                  today={today}
                  titleFor={titleFor}
                  onOpen={open}
                />
              )}
            </HoldScroll>
            {!hasUpcoming && pending === 0 && (
              <CalendarEmptyState kind={filter} />
            )}
          </div>
          <aside className="space-y-4 lg:sticky lg:top-24 lg:max-h-[calc(100dvh-7rem)] lg:self-start lg:overflow-y-auto">
            <div className="hidden rounded-xl border border-gray-800 bg-gray-900 p-4 lg:block">
              {monthGrid}
            </div>
            <NoDateYet entries={undated} titleFor={titleFor} onOpen={open} />
          </aside>
        </div>
      )}

      <JumpToDate
        isOpen={jumpOpen}
        onClose={() => setJumpOpen(false)}
        onClosed={onJumpClosed}
      >
        {monthGrid}
      </JumpToDate>

      {opened && (
        <ContentDetailsModal
          key={`${opened.contentType}:${opened.tmdbId}`}
          content={opened}
          isOpen={isDialogOpen}
          onClose={close}
          // A save can still be running when the dialog closes.
          onShowStatusChanged={refresh}
        />
      )}
    </main>
  );
}
