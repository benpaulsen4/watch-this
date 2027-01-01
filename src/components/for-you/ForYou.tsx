"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Search, Sparkles } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef } from "react";

import { formatDay } from "@/components/calendar/days";
import { Button } from "@/components/ui/Button";
import { api } from "@/lib/api/client";
import * as forYouApi from "@/lib/for-you/contract";
import type { ForYouItem, ForYouResponse } from "@/lib/for-you/types";

import { ForYouCard } from "./ForYouCard";
import { ForYouGrid } from "./ForYouGrid";
import { FOR_YOU_KEY } from "./query-key";
import { useHoldWhileInUse } from "./useHoldWhileInUse";
import { useRecommendationCalculation } from "./useRecommendationCalculation";

const keyOf = ({ content }: ForYouItem) =>
  `${content.contentType}:${content.tmdbId}`;

/** Turns the card green where it is. */
function markWatched(items: ForYouItem[], key: string): ForYouItem[] {
  return items.map((item) =>
    keyOf(item) === key && item.kind === "today"
      ? { ...item, watched: true, episode: null }
      : item,
  );
}

/**
 * Puts today's watched shows behind the unwatched ones, by title as the server
 * does. Null if they are there already.
 */
function moveWatchedBack(items: ForYouItem[]): ForYouItem[] | null {
  const todays = (watched: boolean) =>
    items.filter((item) => item.kind === "today" && item.watched === watched);
  const moved = [
    ...todays(false),
    ...todays(true).sort((a, b) =>
      a.content.title.localeCompare(b.content.title),
    ),
    ...items.filter((item) => item.kind !== "today"),
  ];
  return moved.some((item, index) => item !== items[index]) ? moved : null;
}

export function ForYou() {
  const queryClient = useQueryClient();
  const headingRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const focusedRef = useRef<Element | null>(null);
  const moveTicked = () => {
    const old = queryClient.getQueryData<ForYouResponse>(FOR_YOU_KEY);
    const items = old && moveWatchedBack(old.items);
    if (!items) return;
    focusedRef.current = document.activeElement;
    queryClient.setQueryData<ForYouResponse>(FOR_YOU_KEY, { ...old, items });
  };
  const { refresh, setBusy, refetchOnWindowFocus, refetchOnReconnect } =
    useHoldWhileInUse(moveTicked);
  const {
    data,
    dataUpdatedAt,
    errorUpdateCount,
    isFetching,
    refetch,
  } = useQuery({
    queryKey: FOR_YOU_KEY,
    queryFn: ({ signal }) => api(forYouApi.getForYou, undefined, { signal }),
    refetchOnWindowFocus,
    refetchOnReconnect,
  });

  const isPreparing = useRecommendationCalculation(data, dataUpdatedAt, refresh);

  // A card can move into the hidden rows and take focus with it.
  useEffect(() => {
    // Not until the move is on screen: the tick's own render can come after it.
    if (!data || moveWatchedBack(data.items)) return;
    const focused = focusedRef.current;
    focusedRef.current = null;
    if (focused?.checkVisibility?.() === false)
      toggleRef.current?.focus({ preventScroll: true });
  }, [data]);

  const onWatched = (item: ForYouItem) => {
    void queryClient.invalidateQueries({ queryKey: ["activity", "feed"] });
    if (item.kind !== "today") return refresh();
    // Not reloaded: finishing a show clears its schedule, and its card would go.
    queryClient.setQueryData<ForYouResponse>(
      FOR_YOU_KEY,
      (old) => old && { ...old, items: markWatched(old.items, keyOf(item)) },
    );
  };

  const showHeading = () => {
    const heading = headingRef.current;
    if (heading && heading.getBoundingClientRect().top < 0)
      heading.scrollIntoView();
  };

  const isNew = data && !data.tracksAnything;

  return (
    <section className="mb-10">
      <div
        ref={headingRef}
        className="mb-6 flex scroll-mt-20 flex-wrap items-baseline gap-x-3"
      >
        <h1 className="py-1 text-2xl font-bold text-gray-100">For You</h1>
        {data && !isNew && (
          <p className="text-gray-400">
            {formatDay(data.today, {
              weekday: "long",
              day: "numeric",
              month: "long",
            })}
          </p>
        )}
      </div>

      {data ? (
        data.items.length > 0 || isPreparing ? (
          <ForYouGrid
            loading={isPreparing}
            onCollapse={showHeading}
            toggleRef={toggleRef}
          >
            {data.items.map((item, index) => (
              <ForYouCard
                key={keyOf(item)}
                item={item}
                index={index}
                onQuickCompleted={() => void onWatched(item)}
                onQuickCompleteFailed={() => void refresh()}
                onDetailsClosed={() => void refresh()}
                onBusyChange={(busy) => setBusy(keyOf(item), busy)}
              />
            ))}
          </ForYouGrid>
        ) : (
          <Empty isNew={!!isNew} />
        )
      ) : errorUpdateCount > 0 ? (
        // Stays through a retry, which puts the query back to pending.
        <div className="py-12 text-center">
          <p className="mb-4 text-gray-300">Couldn&apos;t load your picks</p>
          <Button
            variant="outline"
            loading={isFetching}
            onClick={() => refetch()}
          >
            Try Again
          </Button>
        </div>
      ) : (
        <ForYouGrid loading />
      )}
    </section>
  );
}

function Empty({ isNew }: { isNew: boolean }) {
  return (
    <div className="flex flex-col items-center py-12 text-center">
      <span className="mb-5 flex h-16 w-16 items-center justify-center rounded-full bg-gray-800">
        <Sparkles className="h-7 w-7 text-gray-400" aria-hidden />
      </span>
      <h2 className="mb-2 text-xl font-medium text-gray-100">
        {isNew ? "Nothing here yet" : "Nothing to suggest right now"}
      </h2>
      {isNew && (
        <p className="max-w-sm text-gray-400">
          Set a watch status on a few shows and movies, and this fills up with
          what to watch next.
        </p>
      )}
      <Button className="mt-6" asChild>
        <Link href="/search">
          <Search className="mr-2 h-4 w-4" />
          Discover Content
        </Link>
      </Button>
    </div>
  );
}
