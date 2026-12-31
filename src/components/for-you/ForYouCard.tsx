"use client";

import { Calendar, Check, Sparkles, Tv } from "lucide-react";
import { useRef } from "react";

import {
  type CardStrip,
  ContentCard,
  type ContentCardProps,
} from "@/components/content/ContentCard";
import type { ForYouItem } from "@/lib/for-you/types";

const episodeCode = (item: ForYouItem) =>
  item.kind === "today" && item.episode
    ? `S${item.episode.season}E${item.episode.episode}`
    : null;

function stripOf(item: ForYouItem): CardStrip {
  switch (item.kind) {
    case "today": {
      if (item.watched) return { tone: "green", icon: Check, text: "Watched" };
      const code = episodeCode(item);
      const text = code ? `Today · ${code}` : "Today";
      return { tone: "red", icon: Calendar, text };
    }
    case "newSeason":
      return {
        tone: "white",
        icon: Tv,
        text: `Season ${item.season} out now`,
      };
    case "recommendation":
      return {
        tone: "dark",
        icon: Sparkles,
        text: item.like ? `Like ${item.like}` : "Recommended",
      };
  }
}

interface ForYouCardProps extends Pick<
  ContentCardProps,
  "onDetailsClosed" | "onBusyChange"
> {
  item: ForYouItem;
  index: number;
  /** `ContentCard`'s `onQuickCompleted`, with what had focus in this card. */
  onWatched: (focused: Element | null) => void;
}

export function ForYouCard({
  item,
  index,
  onWatched,
  ...callbacks
}: ForYouCardProps) {
  const ref = useRef<HTMLDivElement>(null);
  const tick =
    item.kind === "today"
      ? {
          label: `Mark ${episodeCode(item) ?? "the next episode"} of ${item.content.title} watched`,
          done: item.watched,
        }
      : undefined;

  return (
    // This lifts instead of the card, so that the tick moves with it.
    <div
      ref={ref}
      className="card-in relative min-w-0 transition-transform hover:-translate-y-1"
      style={{ "--i": index } as React.CSSProperties}
    >
      <ContentCard
        content={item.content}
        className="hover:translate-y-0"
        showWatchStatus={false}
        strip={stripOf(item)}
        tick={tick}
        {...callbacks}
        onQuickCompleted={() => {
          const focused = document.activeElement;
          onWatched(ref.current?.contains(focused) ? focused : null);
        }}
      />
    </div>
  );
}
