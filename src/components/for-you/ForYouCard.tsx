"use client";

import { Calendar, Check, Sparkles, Tv } from "lucide-react";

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
  | "onQuickCompleted"
  | "onQuickCompleteFailed"
  | "onDetailsClosed"
  | "onBusyChange"
> {
  item: ForYouItem;
  index: number;
}

export function ForYouCard({ item, index, ...callbacks }: ForYouCardProps) {
  const tick =
    item.kind === "today"
      ? {
          label: `Mark ${episodeCode(item) ?? "the next episode"} of ${item.content.title} watched`,
          done: item.watched,
          episode: item.episode ?? undefined,
        }
      : undefined;

  return (
    // This lifts instead of the card, so that the tick moves with it.
    <div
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
      />
    </div>
  );
}
