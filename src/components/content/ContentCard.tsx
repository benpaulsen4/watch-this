"use client";

import { useMutation } from "@tanstack/react-query";
import { Play, Star } from "lucide-react";
import Image from "next/image";
import { forwardRef, useEffect, useRef, useState } from "react";
import { mergeProps, useLongPress, usePress } from "react-aria";

import { api, errorMessage } from "@/lib/api/client";
import * as contentStatusApi from "@/lib/content-status/contract";
import type { WatchStatusEnum } from "@/lib/db/schema";
import * as episodesApi from "@/lib/episodes/contract";
import { morph } from "@/lib/morph";
import { getImageUrl } from "@/lib/tmdb/client";
import { cn, formatVoteAverage } from "@/lib/utils";

import { Badge } from "../ui/Badge";
import { Card } from "../ui/Card";
import { ContentDetailsModal } from "./ContentDetailsModal";
import { StatusBadge } from "./StatusBadge";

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
      className,
      onListInclusionChanged,
      ...props
    },
    ref,
  ) => {
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [isInclusionChanging, setIsInclusionChanging] = useState(false);
    const [watchStatus, setWatchStatus] = useState(content.watchStatus);
    const [isQuickCompleting, setIsQuickCompleting] = useState(false);
    const [showTickAnimation, setShowTickAnimation] = useState(false);
    const [isOverlayLeaving, setIsOverlayLeaving] = useState(false);
    const [isPosterLoaded, setIsPosterLoaded] = useState(false);
    const [quickCompleteMessage, setQuickCompleteMessage] =
      useState<string>("");

    const posterRef = useRef<HTMLDivElement>(null);
    const messageTimeoutRef = useRef<NodeJS.Timeout | null>(null);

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
          body: { tmdbId: content.tmdbId },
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
        }, 150);
      }, delayMs);
    };

    const handleQuickComplete = async () => {
      if (isQuickCompleting) return;
      setIsQuickCompleting(true);
      setShowTickAnimation(true);
      setIsOverlayLeaving(false);
      try {
        if (content.contentType === "movie") {
          await completeMovieMutation.mutateAsync();
        } else {
          await completeNextEpisodeMutation.mutateAsync();
        }
        dismissOverlayAfter(2000);
      } catch (error) {
        console.error("Quick complete error:", error);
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

    const { longPressProps } = useLongPress({
      onLongPress: (e) => {
        if (e.pointerType !== "touch") return;
        void handleQuickComplete();
      },
      accessibilityDescription:
        content.contentType === "movie"
          ? "Long press to mark as watched"
          : "Long press to mark the next episode watched",
    });

    useEffect(() => {
      return () => {
        if (messageTimeoutRef.current) {
          clearTimeout(messageTimeoutRef.current);
        }
      };
    }, []);

    const onClose = () => {
      morph(cardElement(), "close", () => setIsModalOpen(false));
      if (isInclusionChanging) {
        onListInclusionChanged?.();
      }
    };

    const cardElement = () =>
      posterRef.current?.closest<HTMLElement>("[data-morph=card]") ?? null;

    const posterUrl = getImageUrl(content.posterPath, "w342");
    const year = new Date(content.releaseDate).getFullYear();

    return (
      <>
        <Card
          ref={ref}
          variant="entertainment"
          hover="lift"
          size="sm"
          className={cn(
            "group cursor-pointer overflow-hidden select-none [-webkit-touch-callout:none]",
            className,
          )}
          data-morph="card"
          aria-label={`${content.title}, ${
            content.contentType === "movie" ? "movie" : "TV show"
          }`}
          {...mergeProps(props, pressProps, longPressProps, {
            onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
          })}
        >
          <div className="relative">
            <div
              ref={posterRef}
              data-morph="poster"
              className={cn(
                "relative h-64 w-full rounded-lg bg-gray-700",
                posterUrl && !isPosterLoaded && "animate-pulse",
              )}
            >
              {posterUrl && !isPosterLoaded && (
                <Play className="absolute inset-0 m-auto h-12 w-12 text-gray-400" />
              )}
              {posterUrl ? (
                <Image
                  src={posterUrl}
                  alt={content.title}
                  width={200}
                  height={300}
                  onLoad={() => setIsPosterLoaded(true)}
                  className={cn(
                    "relative w-full h-64 object-cover rounded-lg transition-opacity duration-200",
                    isPosterLoaded ? "opacity-100" : "opacity-0",
                  )}
                />
              ) : (
                <div className="flex h-64 w-full items-center justify-center rounded-lg bg-gray-700">
                  <Play className="h-12 w-12 text-gray-400" />
                </div>
              )}
            </div>

            {/* Quick complete animation overlay */}
            {showTickAnimation && (
              <div
                className={cn(
                  "absolute inset-0 bg-green-500/80 rounded-lg flex items-center justify-center backdrop-blur-sm",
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
            <div className="absolute top-2 left-2 flex items-center gap-1 bg-black/70 rounded-lg px-2 py-1">
              <Star className="h-3 w-3 text-yellow-400 fill-current" />
              <span className="text-xs text-white font-medium">
                {formatVoteAverage(content.voteAverage)}
              </span>
            </div>

            {/* Watch status badge */}
            {showWatchStatus && watchStatus && (
              <div className="absolute bottom-2 right-2">
                <StatusBadge
                  status={watchStatus}
                  contentType={content.contentType}
                  size="sm"
                />
              </div>
            )}
          </div>

          <div className="mt-4">
            <h3
              data-morph="title"
              className="font-semibold text-gray-100 truncate group-hover:text-red-400 transition-colors"
            >
              {content.title}
            </h3>

            <div className="flex items-center gap-2 mt-2">
              <Badge variant="year" size="sm">
                {year || "TBA"}
              </Badge>
              <Badge variant="genre" size="sm">
                {content.contentType === "movie" ? "Movie" : "TV Show"}
              </Badge>
            </div>

            {showAddedDate && addedDate && (
              <span className="text-xs text-gray-500">
                Added {new Date(addedDate).toLocaleDateString()}
              </span>
            )}
          </div>
        </Card>

        <ContentDetailsModal
          content={content}
          isOpen={isModalOpen}
          onClose={onClose}
          currentListId={currentListId}
          onInclusionChange={() => setIsInclusionChanging(true)}
          onShowStatusChanged={(status) => setWatchStatus(status)}
        />
      </>
    );
  },
);

ContentCard.displayName = "ContentCard";

export { ContentCard };
import type { TMDBContent } from "@/lib/content-status/types";
