"use client";

import { useMutation } from "@tanstack/react-query";
import { Check, type LucideIcon, Play, Star } from "lucide-react";
import { forwardRef, useEffect, useRef, useState } from "react";
import { mergeProps, useIsSSR, useLongPress, usePress } from "react-aria";

import { useFollowedState } from "@/hooks/useFollowedState";
import { api, errorMessage } from "@/lib/api/client";
import * as contentStatusApi from "@/lib/content-status/contract";
import type { WatchStatusEnum } from "@/lib/db/schema";
import * as episodesApi from "@/lib/episodes/contract";
import { morph } from "@/lib/morph";
import { cn, formatReleaseYear, formatVoteAverage } from "@/lib/utils";

import { ContentDetailsModal } from "./ContentDetailsModal";
import { OPEN_PARAM, openParamFor } from "./openParam";
import { PosterImage } from "./PosterImage";
import { PublicContentDetails } from "./PublicContentDetails";
import { StatusBadge } from "./StatusBadge";

const STRIP_TONES = {
  red: "bg-red-600 text-white",
  green: "bg-green-700 text-white",
  white: "bg-gray-100 text-gray-900",
  dark: "bg-gray-950 text-gray-200",
} as const;

const TICK =
  "absolute top-2 right-2 flex h-9 w-9 items-center justify-center rounded-full border text-white";

export interface CardStrip {
  tone: keyof typeof STRIP_TONES;
  icon: LucideIcon;
  text: string;
}

export interface ContentCardProps extends Omit<
  React.HTMLAttributes<HTMLDivElement>,
  "content"
> {
  content: TMDBContent;
  onContentClick?: (content: TMDBContent) => void;
  // List-specific props
  onListInclusionChanged?: () => void;
  addedDate?: string;
  showAddedDate?: boolean;
  currentListId?: string;
  // Watch status props
  showWatchStatus?: boolean;
  /** For signed-out visitors: opens the details, but shows and changes no status. */
  readOnly?: boolean;
  /** A line across the foot of the poster saying why the title is here. */
  strip?: CardStrip;
  /**
   * A tick at the top right that marks the next episode watched, or shows that
   * it is. Give the card a positioned parent, because the tick sits beside it.
   * With `episode`, the tick and a long press mark that one or nothing.
   */
  tick?: {
    label: string;
    done: boolean;
    episode?: { season: number; episode: number };
  };
  /** Marked watched from the card. Runs once the message has gone. */
  onQuickCompleted?: () => void;
  /** Could not be marked. Runs once the message has gone. */
  onQuickCompleteFailed?: () => void;
  onDetailsClosed?: () => void;
  /** True while its dialog or quick-complete message is up. */
  onBusyChange?: (busy: boolean) => void;
  /** Opens the details if `?open=` in the address names this title. */
  openFromUrl?: boolean;
}

const ContentCard = forwardRef<HTMLDivElement, ContentCardProps>(
  (
    {
      content,
      onContentClick,
      addedDate,
      showAddedDate = false,
      currentListId,
      showWatchStatus = true,
      readOnly = false,
      openFromUrl = false,
      className,
      onListInclusionChanged,
      strip,
      tick,
      onQuickCompleted,
      onQuickCompleteFailed,
      onDetailsClosed,
      onBusyChange,
      ...props
    },
    ref,
  ) => {
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [isInclusionChanging, setIsInclusionChanging] = useState(false);
    const [watchStatus, setWatchStatus] = useFollowedState(
      content.watchStatus ?? null,
    );
    const [isQuickCompleting, setIsQuickCompleting] = useState(false);
    const [showTickAnimation, setShowTickAnimation] = useState(false);
    const [isOverlayLeaving, setIsOverlayLeaving] = useState(false);
    const [isPosterLoaded, setIsPosterLoaded] = useState(false);
    const [quickCompleteMessage, setQuickCompleteMessage] =
      useState<string>("");

    const posterRef = useRef<HTMLDivElement>(null);
    const messageTimeoutRef = useRef<NodeJS.Timeout | null>(null);
    const unreportedRef = useRef<"completed" | "failed" | null>(null);
    const onQuickCompletedRef = useRef(onQuickCompleted);
    const onQuickCompleteFailedRef = useRef(onQuickCompleteFailed);

    const onBusyChangeRef = useRef(onBusyChange);

    useEffect(() => {
      onQuickCompletedRef.current = onQuickCompleted;
      onQuickCompleteFailedRef.current = onQuickCompleteFailed;
      onBusyChangeRef.current = onBusyChange;
    });

    const isBusy = isModalOpen || showTickAnimation;
    // The cleanup also covers a card that is unmounted while busy.
    useEffect(() => {
      if (!isBusy) return;
      onBusyChangeRef.current?.(true);
      return () => onBusyChangeRef.current?.(false);
    }, [isBusy]);

    const reportOutcome = () => {
      const outcome = unreportedRef.current;
      unreportedRef.current = null;
      if (outcome === "completed") onQuickCompletedRef.current?.();
      if (outcome === "failed") onQuickCompleteFailedRef.current?.();
    };

    const completeMovieMutation = useMutation({
      mutationFn: () =>
        api(contentStatusApi.createOrUpdateContentStatus, {
          body: {
            tmdbId: content.tmdbId,
            contentType: "movie",
            status: "completed",
          },
        }),
      onSuccess: () => {
        setWatchStatus("completed" as WatchStatusEnum);
        setQuickCompleteMessage("Movie marked as watched!");
      },
    });

    const completeNextEpisodeMutation = useMutation({
      mutationFn: () =>
        api(episodesApi.markNextEpisodeWatched, {
          body: {
            tmdbId: content.tmdbId,
            ...(tick?.episode && {
              expected: {
                seasonNumber: tick.episode.season,
                episodeNumber: tick.episode.episode,
              },
            }),
          },
        }),
      onSuccess: (result) => {
        if (result.newStatus)
          setWatchStatus(result.newStatus as WatchStatusEnum);
        const episodeDetails = result.episodeDetails;
        setQuickCompleteMessage(
          `S${episodeDetails.seasonNumber}E${episodeDetails.episodeNumber}: ${episodeDetails.name} marked as watched!`,
        );
      },
    });

    // Held in a ref so the unmount cleanup can cancel it. A card that is
    // unmounted while the overlay is up - navigating away, or a list re-render
    // after the status change it just made - would otherwise set state on a
    // component that is gone.
    const dismissOverlayAfter = (delayMs: number) => {
      if (messageTimeoutRef.current) {
        clearTimeout(messageTimeoutRef.current);
      }
      messageTimeoutRef.current = setTimeout(() => {
        setIsOverlayLeaving(true);
        messageTimeoutRef.current = setTimeout(() => {
          setShowTickAnimation(false);
          setIsOverlayLeaving(false);
          setQuickCompleteMessage("");
          reportOutcome();
        }, 150);
      }, delayMs);
    };

    const handleQuickComplete = async () => {
      if (isQuickCompleting) return;
      // An earlier message must not dismiss, or report, while this one is out.
      if (messageTimeoutRef.current) clearTimeout(messageTimeoutRef.current);
      setIsQuickCompleting(true);
      setShowTickAnimation(true);
      setIsOverlayLeaving(false);
      try {
        if (content.contentType === "movie") {
          await completeMovieMutation.mutateAsync();
        } else {
          await completeNextEpisodeMutation.mutateAsync();
        }
        unreportedRef.current = "completed";
        dismissOverlayAfter(2000);
      } catch (error) {
        console.error("Quick complete error:", error);
        // An earlier success still to be reported matters more.
        unreportedRef.current ??= "failed";
        setQuickCompleteMessage(
          errorMessage(error, "Failed to update status"),
        );
        dismissOverlayAfter(3000);
      } finally {
        setIsQuickCompleting(false);
      }
    };

    const { pressProps } = usePress({
      onPress: () => {
        if (onContentClick) {
          onContentClick(content);
        } else {
          morph(cardElement(), "open", () => setIsModalOpen(true));
        }
      },
    });

    const isHydrating = useIsSSR();
    const { longPressProps } = useLongPress({
      pointerType: "touch",
      isDisabled: readOnly,
      onLongPress: () => {
        void handleQuickComplete();
      },
      // Cards share one element for this. A card hydrating after others have
      // mounted would find it there, and not match what the server sent.
      accessibilityDescription: isHydrating
        ? undefined
        : content.contentType === "movie"
          ? "Long press to mark as watched"
          : "Long press to mark the next episode watched",
    });

    useEffect(() => {
      return () => {
        if (messageTimeoutRef.current) {
          clearTimeout(messageTimeoutRef.current);
        }
        reportOutcome();
      };
    }, []);

    const openKey = openParamFor(content);
    useEffect(() => {
      if (!openFromUrl) return;
      // Read here, not on the server, because going back can restore a cached
      // page. The timeout lets Next patch replaceState, to follow the change.
      // The state is null because Next ignores calls that carry its own state.
      const timer = setTimeout(() => {
        const url = new URL(window.location.href);
        if (url.searchParams.get(OPEN_PARAM) !== openKey) return;
        url.searchParams.delete(OPEN_PARAM);
        window.history.replaceState(null, "", url);
        setIsModalOpen(true);
      });
      return () => clearTimeout(timer);
    }, [openFromUrl, openKey]);

    const onClose = () => {
      morph(cardElement(), "close", () => setIsModalOpen(false));
      if (isInclusionChanging) {
        onListInclusionChanged?.();
      }
      onDetailsClosed?.();
    };

    const cardElement = () =>
      posterRef.current?.closest<HTMLElement>("[data-morph=card]") ?? null;

    return (
      <>
        <div
          ref={ref}
          role="button"
          tabIndex={0}
          className={cn(
            "group min-w-0 cursor-pointer select-none rounded-xl transition-transform [-webkit-touch-callout:none] hover:-translate-y-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2 focus-visible:ring-offset-gray-950",
            className,
          )}
          data-morph="card"
          aria-label={`${content.title}, ${
            content.contentType === "movie" ? "movie" : "TV show"
          }${strip ? `, ${strip.text}` : ""}`}
          {...mergeProps(props, pressProps, longPressProps)}
        >
          <div className="relative aspect-2/3 overflow-hidden rounded-xl ring-1 ring-gray-800">
            <div
              ref={posterRef}
              data-morph="poster"
              className={cn(
                "relative h-full w-full overflow-hidden rounded-xl bg-gray-700",
                content.posterPath && !isPosterLoaded && "animate-pulse",
                tick?.done && "opacity-60",
              )}
            >
              {content.posterPath && !isPosterLoaded && (
                <Play className="absolute inset-0 m-auto h-12 w-12 text-gray-400" />
              )}
              {content.posterPath ? (
                <PosterImage
                  posterPath={content.posterPath}
                  title={content.title}
                  onLoad={() => setIsPosterLoaded(true)}
                  className={cn(
                    "absolute inset-0 h-full w-full object-cover transition-opacity duration-200",
                    isPosterLoaded ? "opacity-100" : "opacity-0",
                  )}
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center">
                  <Play className="h-12 w-12 text-gray-400" />
                </div>
              )}
            </div>

            {strip && (
              <div
                className={cn(
                  "absolute inset-x-0 bottom-0 flex items-center gap-2 px-2.5 py-2 text-xs font-semibold",
                  STRIP_TONES[strip.tone],
                )}
              >
                <strip.icon className="h-3.5 w-3.5 flex-none" aria-hidden />
                <span className="truncate">{strip.text}</span>
              </div>
            )}

            {/* Quick complete animation overlay */}
            {showTickAnimation && (
              <div
                className={cn(
                  "absolute inset-0 bg-green-500/80 flex items-center justify-center backdrop-blur-sm",
                  isOverlayLeaving ? "animate-fade-out" : "animate-fade-in",
                )}
              >
                <div className="text-center">
                  <div className="relative">
                    <svg
                      className="h-16 w-16 mx-auto mb-2"
                      viewBox="0 0 24 24"
                      fill="none"
                      xmlns="http://www.w3.org/2000/svg"
                    >
                      <path
                        d="M4 12L9 17L20 6"
                        stroke="white"
                        strokeWidth={3}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className="animate-[draw_0.8s_ease-in-out_forwards]"
                        style={{
                          strokeDasharray: "24",
                          strokeDashoffset: "24",
                        }}
                      />
                    </svg>
                  </div>
                  {quickCompleteMessage && (
                    <p className="text-white text-sm font-medium px-4 text-center leading-tight">
                      {quickCompleteMessage}
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* Rating badge */}
            {content.voteAverage > 0 && (
              <div className="absolute top-2 left-2 flex items-center gap-1 bg-black/70 rounded-lg px-2 py-1">
                <Star className="h-3 w-3 text-yellow-400 fill-current" />
                <span className="text-xs text-white font-medium">
                  {formatVoteAverage(content.voteAverage)}
                </span>
              </div>
            )}

            {/* Watch status badge */}
            {showWatchStatus && !readOnly && watchStatus && (
              <div className="absolute bottom-2 right-2">
                <StatusBadge
                  status={watchStatus}
                  contentType={content.contentType}
                  size="sm"
                />
              </div>
            )}
          </div>

          <div className="mt-3">
            <h3
              data-morph="title"
              className="font-semibold text-gray-100 truncate group-hover:text-red-400 transition-colors"
            >
              {content.title}
            </h3>

            <p className="text-sm text-gray-400">
              {content.contentType === "movie" ? "Movie" : "TV Show"} ·{" "}
              {formatReleaseYear(content.releaseDate)}
            </p>

            {showAddedDate && addedDate && (
              <span className="text-xs text-gray-400">
                Added {new Date(addedDate).toLocaleDateString()}
              </span>
            )}
          </div>
        </div>

        {/* Beside the card, not in it: a button cannot hold another. */}
        {tick &&
          (tick.done ? (
            <span
              className={cn(
                TICK,
                "pointer-events-none border-green-700 bg-green-700",
              )}
            >
              <Check className="h-5 w-5" aria-hidden />
            </span>
          ) : (
            <button
              type="button"
              aria-label={tick.label}
              disabled={isQuickCompleting || showTickAnimation}
              onClick={() => {
                // The tick is about to go, and focus would go with it.
                cardElement()?.focus({ preventScroll: true });
                void handleQuickComplete();
              }}
              className={cn(
                TICK,
                "border-white/70 bg-gray-950/80 transition-colors before:absolute before:-inset-1.5 hover:bg-green-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2 focus-visible:ring-offset-gray-950 disabled:opacity-0",
              )}
            >
              <Check className="h-5 w-5" aria-hidden />
            </button>
          ))}

        {readOnly ? (
          <PublicContentDetails
            content={content}
            isOpen={isModalOpen}
            onClose={onClose}
          />
        ) : (
          <ContentDetailsModal
            content={{ ...content, watchStatus }}
            isOpen={isModalOpen}
            onClose={onClose}
            currentListId={currentListId}
            onInclusionChange={() => setIsInclusionChanging(true)}
            onShowStatusChanged={(status) => setWatchStatus(status)}
          />
        )}
      </>
    );
  },
);

ContentCard.displayName = "ContentCard";

export { ContentCard };
import type { TMDBContent } from "@/lib/content-status/types";
