"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowUp,
  Calendar,
  ChevronDown,
  type LucideIcon,
  Search,
  Ticket,
  Tv,
} from "lucide-react";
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

import { CalendarAgenda, dayId } from "./CalendarAgenda";
import { CalendarFilter, type CalendarFilterValue } from "./CalendarFilter";
import { CalendarSkeleton } from "./CalendarSkeleton";
import { formatDay, groupByMonth, monthOf } from "./days";
import { JumpToDate } from "./JumpToDate";
import { MonthGrid } from "./MonthGrid";
import { NoDateYet } from "./NoDateYet";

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

  if (data) {
    return <CalendarPage data={data} filter={filter} onFilter={setFilter} />;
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
  filter: CalendarFilterValue;
  onFilter: (filter: CalendarFilterValue) => void;
}

function CalendarPage({ data, filter, onFilter }: CalendarPageProps) {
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

  const monthInView = useMonthInView(agendaRef) ?? monthOf(today);
  const lastEntryDay = entries.at(-1)?.date ?? today;
  const lastMonth = monthOf(lastEntryDay > today ? lastEntryDay : today);

  // Earlier months go in above what is being read, so hold it still.
  const held = useRef<{ day: string; top: number } | null>(null);
  const jumpTo = useRef<string | null>(null);
  const jumpAfterClose = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (jumpTo.current) {
      const row = document.getElementById(dayId(jumpTo.current));
      jumpTo.current = null;
      held.current = null;
      row?.scrollIntoView();
    } else if (held.current) {
      const { day, top } = held.current;
      held.current = null;
      const row = document.getElementById(dayId(day));
      if (row) window.scrollBy(0, row.getBoundingClientRect().top - top);
    }
  });

  const showEarlier = () => {
    if (!earlier) return;
    const day = months[0]!.days[0]!.day;
    const row = document.getElementById(dayId(day));
    if (row) held.current = { day, top: row.getBoundingClientRect().top };
    setShownFrom(`${monthOf(earlier.date)}-01`);
  };

  const [, rerender] = useState(0);
  const pickDay = (day: string) => {
    const days = [...entries.map((entry) => entry.date), today].sort();
    const target = days.find((d) => d >= day) ?? days.at(-1)!;
    if (target < start) setShownFrom(`${monthOf(target)}-01`);
    if (jumpOpen) {
      jumpAfterClose.current = target;
      setJumpOpen(false);
    } else {
      jumpTo.current = target;
      rerender((count) => count + 1);
    }
  };

  const onJumpClosed = () => {
    const day = jumpAfterClose.current;
    if (!day) return;
    jumpAfterClose.current = null;
    afterBackToClose(() => {
      const row = document.getElementById(dayId(day));
      row?.scrollIntoView();
      row?.focus({ preventScroll: true });
    });
  };

  const open = useCallback((title: TMDBContent) => {
    setOpened(title);
    setIsDialogOpen(true);
  }, []);

  const hasUpcoming = entries.some((entry) => entry.date >= today);
  const isEmpty = entries.length === 0 && undated.length === 0;
  const followsMovie = data.titles.some((t) => t.contentType === "movie");

  const monthGrid = (
    <MonthGrid
      entries={entries}
      today={today}
      firstMonth={monthOf(from)}
      lastMonth={lastMonth}
      month={monthInView}
      onPick={pickDay}
    />
  );

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 [overflow-anchor:none]">
      <PageHeading
        title="Calendar"
        actions={
          <>
            <Button
              variant="outline"
              className="lg:hidden"
              aria-label="Jump to a date"
              onClick={() => setJumpOpen(true)}
            >
              <Calendar className="mr-2 h-4 w-4" />
              {formatDay(`${monthInView}-01`, { month: "long" })}
              <ChevronDown className="ml-2 h-4 w-4" />
            </Button>
            <div className="hidden sm:block">
              <CalendarFilter value={filter} onChange={onFilter} />
            </div>
          </>
        }
      />
      <div className="mb-6 sm:hidden">
        <CalendarFilter value={filter} onChange={onFilter} />
      </div>

      {pending > 0 && (
        <p role="status" className="mb-4 text-sm text-gray-400">
          Adding dates for {pending} more {pending === 1 ? "title" : "titles"}…
        </p>
      )}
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
          <EmptyState kind={data.titles.length === 0 ? "all" : filter} />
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
            {(hasUpcoming || start < today) && (
              <CalendarAgenda
                months={months}
                today={today}
                titleFor={titleFor}
                onOpen={open}
              />
            )}
            {!hasUpcoming && <EmptyState kind={filter} />}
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
          onClose={() => {
            setIsDialogOpen(false);
            void queryClient.invalidateQueries({ queryKey: QUERY_KEY });
          }}
        />
      )}
    </main>
  );
}

const EMPTY: Record<
  CalendarFilterValue,
  { icon: LucideIcon; heading: string; hint: string }
> = {
  all: {
    icon: Calendar,
    heading: "Nothing to look forward to",
    hint: "Give a show or movie a watch status and its release dates will appear here.",
  },
  tv: {
    icon: Tv,
    heading: "No episodes coming up",
    hint: "Give a show a watch status to see when its next episode airs.",
  },
  movie: {
    icon: Ticket,
    heading: "No movies coming up",
    hint: "Mark an unreleased movie as Planning to see when it arrives in cinemas and at home.",
  },
};

function EmptyState({ kind }: { kind: CalendarFilterValue }) {
  const { icon: Icon, heading, hint } = EMPTY[kind];
  return (
    <div className="flex flex-col items-center py-12 text-center">
      <span className="mb-5 flex h-16 w-16 items-center justify-center rounded-full bg-gray-800">
        <Icon className="h-7 w-7 text-gray-400" aria-hidden />
      </span>
      <h2 className="mb-2 text-xl font-medium text-gray-100">{heading}</h2>
      <p className="mb-6 max-w-sm text-gray-400">{hint}</p>
      <Button asChild>
        <Link href="/search">
          <Search className="mr-2 h-4 w-4" />
          Discover Content
        </Link>
      </Button>
    </div>
  );
}
