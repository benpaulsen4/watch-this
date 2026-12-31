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

/** Turns the card green and moves it behind today's unwatched shows. */
function markWatched(items: ForYouItem[], key: string): ForYouItem[] {
  const ticked = items.find((item) => keyOf(item) === key);
  if (ticked?.kind !== "today" || ticked.watched) return items;
  const todays = (watched: boolean) =>
    items.filter(
      (item) =>
        item.kind === "today" && item !== ticked && item.watched === watched,
    );
  const watched = [
    ...todays(true),
    { ...ticked, watched: true, episode: null },
  ].sort((a, b) => a.content.title.localeCompare(b.content.title));
  return [
    ...todays(false),
    ...watched,
    ...items.filter((item) => item.kind !== "today"),
  ];
}

export function ForYou() {
  const queryClient = useQueryClient();
  const headingRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const focusedTickRef = useRef<Element | null>(null);
  const { refresh, setBusy, refetchOnWindowFocus, refetchOnReconnect } =
    useHoldWhileInUse();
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

  // A ticked card can move into the hidden rows and take focus with it.
  useEffect(() => {
    const focused = focusedTickRef.current;
    focusedTickRef.current = null;
    if (focused?.checkVisibility?.() === false) toggleRef.current?.focus();
  }, [data]);

  const onWatched = (item: ForYouItem, focused: Element | null) => {
    void queryClient.invalidateQueries({ queryKey: ["activity", "feed"] });
    if (item.kind !== "today") return refresh();
    if (!item.watched) focusedTickRef.current = focused;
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
                onWatched={(focused) => void onWatched(item, focused)}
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
