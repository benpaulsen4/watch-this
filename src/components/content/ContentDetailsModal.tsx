"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Calendar,
  Clock,
  Loader2,
  Play,
  SkipForward,
  Star,
  Tv,
  X,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import {
  Button as AriaButton,
  Dialog,
  Heading,
  Modal,
  ModalOverlay,
  SelectionIndicator,
  Tab,
  TabList,
  TabPanel,
  Tabs,
} from "react-aria-components";

import { useBackToClose } from "@/hooks/useBackToClose";
import { useFollowedState } from "@/hooks/useFollowedState";
import { api, errorMessage } from "@/lib/api/client";
import * as contentStatusApi from "@/lib/content-status/contract";
import type { TMDBContent } from "@/lib/content-status/types";
import type { WatchStatusEnum } from "@/lib/db/schema";
import * as episodesApi from "@/lib/episodes/contract";
import type {
  TMDBMovieDetails,
  TMDBTVShowDetails,
  UserStreamingProvider,
} from "@/lib/tmdb/client";
import { getImageUrl } from "@/lib/tmdb/client";
import * as tmdbApi from "@/lib/tmdb/contract";
import { cn, formatReleaseYear, formatVoteAverage } from "@/lib/utils";

import { useStreamingPreferences } from "../providers/AuthProvider";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { LoadingSpinner } from "../ui/LoadingSpinner";
import { CastTab } from "./CastTab";
import { EpisodeTracker } from "./EpisodeTracker";
import { ListSelector } from "./ListSelector";
import { PosterImage } from "./PosterImage";
import { ScheduleManager } from "./ScheduleManager";
import { StatusSegmentedSelector } from "./StatusSegmentedSelector";

export interface ContentDetailsModalProps {
  content: TMDBContent;
  isOpen: boolean;
  onClose: () => void;
  onInclusionChange?: () => void;
  onShowStatusChanged?: (status: WatchStatusEnum) => void;
  currentListId?: string;
}

const staggerIndex = (i: number) => ({ "--i": i }) as React.CSSProperties;

export function ContentDetailsModal({
  content,
  isOpen,
  onClose,
  onInclusionChange,
  onShowStatusChanged,
  currentListId,
}: ContentDetailsModalProps) {
  const [watchStatus, setWatchStatus] = useFollowedState(
    content.watchStatus ?? null,
  );
  const [selectedTab, setSelectedTab] = useState<string>("overview");
  useBackToClose(isOpen, onClose);

  // Use streaming preferences from context
  const { streamingPreferences } = useStreamingPreferences();

  const backdropUrl = getImageUrl(content.backdropPath, "w780");
  const year = formatReleaseYear(content.releaseDate);

  // Type-specific data from detailed content
  const detailsQuery = useQuery({
    queryKey: ["tmdb", "details", content.contentType, content.tmdbId],
    enabled: isOpen,
    queryFn: ({ signal }) =>
      api(
        tmdbApi.getContentDetails,
        { query: { type: content.contentType, id: content.tmdbId } },
        { signal },
      ),
  });
  const detailedContent: TMDBMovieDetails | TMDBTVShowDetails | null =
    detailsQuery.data ?? null;
  const runtime =
    detailedContent && "runtime" in detailedContent
      ? detailedContent.runtime
      : null;
  const seasons =
    detailedContent && "number_of_seasons" in detailedContent
      ? detailedContent.number_of_seasons
      : null;
  const episodes =
    detailedContent && "number_of_episodes" in detailedContent
      ? detailedContent.number_of_episodes
      : null;

  const contentProvidersQuery = useQuery({
    queryKey: [
      "watch",
      "content",
      content.contentType,
      content.tmdbId,
      streamingPreferences?.country?.toUpperCase() ?? null,
    ],
    enabled: isOpen && !!streamingPreferences?.country,
    queryFn: ({ signal }) =>
      api(
        tmdbApi.getContentWatchProviders,
        {
          query: {
            type: content.contentType,
            id: content.tmdbId,
            region: streamingPreferences!.country!.toUpperCase(),
          },
        },
        { signal },
      ),
  });
  const streamingLoading = contentProvidersQuery.isLoading;
  const contentStreaming = contentProvidersQuery.data?.providers || null;

  const updateStatusMutation = useMutation({
    mutationFn: (newStatus: WatchStatusEnum) =>
      api(contentStatusApi.createOrUpdateContentStatus, {
        body: {
          tmdbId: content.tmdbId,
          contentType: content.contentType,
          status: newStatus,
        },
      }),
    onSuccess: (_data, variables) => {
      setWatchStatus(variables);
      onShowStatusChanged?.(variables);
    },
  });

  const queryClient = useQueryClient();
  const [markNextMessage, setMarkNextMessage] = useState("");

  const markNextMutation = useMutation({
    mutationFn: () =>
      api(episodesApi.markNextEpisodeWatched, {
        body: { tmdbId: content.tmdbId },
      }),
    onSuccess: (result) => {
      if (result.newStatus) {
        setWatchStatus(result.newStatus);
        onShowStatusChanged?.(result.newStatus);
      }
      const { seasonNumber, episodeNumber } = result.episodeDetails;
      setMarkNextMessage(`S${seasonNumber}E${episodeNumber} watched`);
      queryClient.invalidateQueries({ queryKey: ["episodes", content.tmdbId] });
      queryClient.invalidateQueries({ queryKey: ["calendar"] });
    },
    onError: (error) =>
      setMarkNextMessage(errorMessage(error, "Failed to mark next episode")),
  });

  useEffect(() => {
    if (!markNextMessage) return;
    const timeout = setTimeout(() => setMarkNextMessage(""), 3000);
    return () => clearTimeout(timeout);
  }, [markNextMessage]);

  // Reset tab on close
  if (!isOpen && selectedTab !== "overview") {
    setSelectedTab("overview");
  }

  const tabClass =
    "relative px-4 py-2 text-sm font-medium text-gray-300 transition-colors flex-shrink-0 hover:text-gray-100 data-[selected]:text-red-400";
  const tabIndicator = (
    <SelectionIndicator className="absolute left-0 bottom-0 w-full h-0.5 bg-red-500 transition-[translate,width] duration-200 ease-[var(--ease-enter)] motion-reduce:transition-none" />
  );

  return (
    <ModalOverlay
      isOpen={isOpen}
      onOpenChange={onClose}
      isDismissable
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 px-[max(1rem,env(safe-area-inset-left),env(safe-area-inset-right))] data-entering:animate-fade-in data-exiting:animate-fade-out"
    >
      <Modal
        data-details-panel
        className={cn(
          "bg-gray-900 rounded-xl max-w-4xl w-full h-[90dvh] sm:h-[min(90dvh,864px)] shadow-2xl relative data-entering:animate-panel-in data-exiting:animate-panel-out",
          isOpen && "content-card",
        )}
      >
        <Dialog className="relative h-full outline-none">
          {/* Close Button */}
          <AriaButton
            aria-label="Close"
            onPress={onClose}
            className="absolute top-4 right-4 z-100 bg-black/50 hover:bg-black/70 text-white rounded-full p-2 transition-colors"
          >
            <X className="h-5 w-5" />
          </AriaButton>
          <div className="relative h-full overflow-y-auto rounded-xl">
            {/* Backdrop Image */}
            {backdropUrl && (
              <div className="relative h-64 w-full">
                <Image
                  src={backdropUrl}
                  alt={content.title}
                  fill
                  sizes="(max-width: 896px) 100vw, 896px"
                  className="object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-gray-900 via-gray-900/60 to-transparent" />
              </div>
            )}

            {/* Content */}
            <div
              className={cn(
                "p-4 sm:p-6",
                backdropUrl ? "-mt-32 relative z-10" : "",
              )}
            >
              <div className="flex flex-col lg:flex-row gap-6">
                {/* Poster */}
                <div className="flex-shrink-0 self-center lg:self-start">
                  {content.posterPath ? (
                    <PosterImage
                      posterPath={content.posterPath}
                      title={content.title}
                      className={cn(
                        "rounded-lg shadow-lg w-32 h-48 sm:w-48 sm:h-72 object-cover",
                        isOpen && "content-poster",
                      )}
                    />
                  ) : (
                    <div
                      className={cn(
                        "w-32 h-48 sm:w-48 sm:h-72 bg-gray-700 rounded-lg flex items-center justify-center",
                        isOpen && "content-poster",
                      )}
                    >
                      <Play className="h-8 w-8 sm:h-12 sm:w-12 text-gray-400" />
                    </div>
                  )}
                </div>

                {/* Details */}
                <div className="flex-1 min-w-0">
                  <Heading
                    slot="title"
                    className={cn(
                      "text-2xl sm:text-3xl font-bold text-gray-100 mb-2",
                      isOpen && "content-title",
                    )}
                  >
                    {content.title}
                  </Heading>

                  {/* Badges */}
                  <div
                    className="stagger-in flex items-center gap-2 mb-4 flex-wrap"
                    style={staggerIndex(0)}
                  >
                    <Badge variant="year" size="sm">
                      {year}
                    </Badge>
                    <Badge variant="genre" size="sm">
                      {content.contentType === "movie" ? "Movie" : "TV Show"}
                    </Badge>
                    {content.contentType === "movie" && content.adult && (
                      <Badge variant="watching" size="sm">
                        18+
                      </Badge>
                    )}
                  </div>

                  {/* Rating and Stats */}
                  <div
                    className="stagger-in flex items-center gap-2 sm:gap-4 mb-4 flex-wrap text-sm sm:text-base"
                    style={staggerIndex(1)}
                  >
                    <div className="flex items-center gap-1">
                      <Star className="h-4 w-4 text-yellow-400 fill-current" />
                      <span className="text-gray-100 font-medium">
                        {formatVoteAverage(content.voteAverage)}
                      </span>
                      <span className="text-gray-400 text-xs sm:text-sm">
                        ({content.voteCount.toLocaleString()} votes)
                      </span>
                    </div>

                    {year !== "TBA" && (
                      <div className="flex items-center gap-1 text-gray-400">
                        <Calendar className="h-4 w-4" />
                        <span className="text-xs sm:text-sm">
                          {new Date(content.releaseDate).toLocaleDateString(undefined, {
                            timeZone: "UTC",
                          })}
                        </span>
                      </div>
                    )}

                    {runtime && (
                      <div className="flex items-center gap-1 text-gray-400">
                        <Clock className="h-4 w-4" />
                        <span className="text-xs sm:text-sm">{runtime} min</span>
                      </div>
                    )}

                    {seasons && (
                      <div className="flex items-center gap-1 text-gray-400">
                        <Tv className="h-4 w-4" />
                        <span className="text-xs sm:text-sm">
                          {seasons} season{seasons !== 1 ? "s" : ""}
                          {episodes && ` • ${episodes} episodes`}
                        </span>
                      </div>
                    )}

                    {content.contentType === "tv" && (
                      <div className="flex items-center gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-7 gap-1.5 rounded-full px-2.5"
                          aria-disabled={markNextMutation.isPending}
                          onClick={() => {
                            if (!markNextMutation.isPending) markNextMutation.mutate();
                          }}
                        >
                          {markNextMutation.isPending ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <SkipForward className="h-3.5 w-3.5" />
                          )}
                          Mark Next
                        </Button>
                        <span role="status" className="text-xs sm:text-sm text-gray-300">
                          {markNextMessage}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Watch Status */}
                  <div className="stagger-in mb-3" style={staggerIndex(2)}>
                    <StatusSegmentedSelector
                      value={watchStatus}
                      contentType={content.contentType}
                      onValueChange={(newStatus) =>
                        updateStatusMutation.mutate(newStatus)
                      }
                    />
                  </div>

                  {/* Tabs */}
                  <Tabs
                    selectedKey={selectedTab}
                    onSelectionChange={(key) => setSelectedTab(key as string)}
                    className="stagger-in mb-6"
                    style={staggerIndex(3)}
                  >
                    <TabList className="flex border-b border-gray-700 mb-4 overflow-x-auto whitespace-nowrap -mx-3 px-3">
                      <Tab id="overview" className={tabClass}>
                        Overview
                        {tabIndicator}
                      </Tab>
                      {content.contentType === "tv" && (
                        <Tab id="episodes" className={tabClass}>
                          Episodes
                          {tabIndicator}
                        </Tab>
                      )}
                      <Tab id="cast" className={tabClass}>
                        Cast
                        {tabIndicator}
                      </Tab>
                      <Tab id="lists" className={tabClass}>
                        Lists
                        {tabIndicator}
                      </Tab>
                      {content.contentType === "tv" && !!watchStatus && (
                        <Tab id="schedule" className={tabClass}>
                          Schedule
                          {tabIndicator}
                        </Tab>
                      )}
                    </TabList>

                    <TabPanel
                      id="overview"
                      className="focus:outline-none animate-fade-in"
                    >
                      {/* Overview */}
                      {content.overview && (
                        <div className="mb-6">
                          <h3 className="text-lg font-semibold text-gray-100 mb-2">
                            Overview
                          </h3>
                          <p className="text-gray-300 leading-relaxed text-sm sm:text-base">
                            {content.overview}
                          </p>
                        </div>
                      )}

                      {/* Genres */}
                      {detailedContent?.genres &&
                        detailedContent.genres.length > 0 && (
                          <div className="mb-6">
                            <h3 className="text-lg font-semibold text-gray-100 mb-2">
                              Genres
                            </h3>
                            <div className="flex flex-wrap gap-2">
                              {detailedContent.genres.map((genre) => (
                                <Badge key={genre.id} variant="genre" size="sm">
                                  {genre.name}
                                </Badge>
                              ))}
                            </div>
                          </div>
                        )}

                      {/* Streaming */}
                      {(!streamingPreferences?.country || !streamingLoading) && (
                        <div className="mb-6">
                          <h3 className="text-lg font-semibold text-gray-100 mb-2">
                            Streaming
                          </h3>
                          {!streamingPreferences?.country ? (
                            <div className="p-4 border border-gray-700 rounded-lg bg-gray-800/50">
                              <p className="text-sm text-gray-300 mb-3">
                                Set up your streaming preferences to see where
                                this content is available.
                              </p>
                              <Link
                                href="/profile#streaming"
                                className="inline-flex items-center gap-2 px-3 py-2 text-sm font-medium text-red-400 hover:text-red-300 border border-red-500/50 hover:border-red-500 rounded-md transition-colors"
                              >
                                <Tv className="w-4 h-4" />
                                Configure Streaming Settings
                              </Link>
                            </div>
                          ) : streamingLoading ? (
                            <LoadingSpinner text="Loading streaming providers..." />
                          ) : !contentStreaming?.flatrate &&
                            !contentStreaming?.ads ? (
                            <p className="text-sm text-gray-400">
                              No streaming providers found for{" "}
                              {streamingPreferences.country.toUpperCase()}.
                            </p>
                          ) : (
                            <div className="flex flex-wrap gap-3">
                              {(() => {
                                // Get subscribed provider IDs
                                const subscribedProviders = (
                                  (streamingPreferences?.providers as UserStreamingProvider[]) ||
                                  []
                                )
                                  .filter(
                                    (provider: UserStreamingProvider) =>
                                      provider.region ===
                                      streamingPreferences.country?.toUpperCase(),
                                  )
                                  .map(
                                    (provider: UserStreamingProvider) =>
                                      provider.id,
                                  );

                                // Combine and deduplicate providers
                                const allProviders = [
                                  ...(contentStreaming?.flatrate || []),
                                  ...(contentStreaming?.ads || []),
                                ];

                                // Remove duplicates based on provider_id
                                const uniqueProviders = allProviders.filter(
                                  (provider, index, self) =>
                                    index ===
                                    self.findIndex(
                                      (p) =>
                                        p.provider_id === provider.provider_id,
                                    ),
                                );

                                // Sort providers: subscribed first, then others
                                const sortedProviders = uniqueProviders.sort(
                                  (a, b) => {
                                    const aIsSubscribed =
                                      subscribedProviders.includes(a.provider_id);
                                    const bIsSubscribed =
                                      subscribedProviders.includes(b.provider_id);

                                    if (aIsSubscribed && !bIsSubscribed)
                                      return -1;
                                    if (!aIsSubscribed && bIsSubscribed) return 1;
                                    return 0;
                                  },
                                );

                                return sortedProviders.map((p) => {
                                  const isSubscribed =
                                    subscribedProviders.includes(p.provider_id);
                                  const logoUrl = getImageUrl(p.logo_path, "w92");
                                  return (
                                    <div
                                      key={`${p.provider_id}`}
                                      className={`flex items-center gap-2 px-3 py-2 rounded-md border text-sm ${
                                        isSubscribed
                                          ? "border-red-500/50 bg-red-500/10 text-red-300"
                                          : "border-gray-700 text-gray-300 opacity-60"
                                      }`}
                                    >
                                      {logoUrl ? (
                                        <Image
                                          src={logoUrl}
                                          alt={p.provider_name}
                                          width={24}
                                          height={24}
                                          className="w-6 h-6 rounded"
                                        />
                                      ) : (
                                        <div className="w-6 h-6 bg-gray-800 rounded" />
                                      )}
                                      <span>{p.provider_name}</span>
                                    </div>
                                  );
                                });
                              })()}
                            </div>
                          )}
                        </div>
                      )}

                      {/* Attribution */}
                      <div className="mb-6">
                        <h3 className="text-lg font-semibold text-gray-100 mb-2">
                          Powered By
                        </h3>
                        <div className="flex flex-wrap items-center gap-4">
                          <Image
                            src="/tmdb.svg"
                            alt="TMDB"
                            width={96}
                            height={12}
                          />
                          <Image
                            src="/justwatch.svg"
                            alt="JustWatch"
                            width={96}
                            height={16}
                          />
                        </div>
                      </div>
                    </TabPanel>

                    <TabPanel
                      id="cast"
                      className="focus:outline-none animate-fade-in"
                    >
                      <CastTab
                        contentType={content.contentType}
                        contentId={content.tmdbId}
                      />
                    </TabPanel>

                    {content.contentType === "tv" && (
                      <TabPanel
                        id="episodes"
                        className="focus:outline-none animate-fade-in"
                      >
                        {!detailedContent ? (
                          <LoadingSpinner text="Loading show details..." />
                        ) : (
                          <EpisodeTracker
                            tvShowId={content.tmdbId}
                            tvShowDetails={detailedContent as TMDBTVShowDetails}
                            onShowStatusChanged={(status) => {
                              setWatchStatus(status);
                              onShowStatusChanged?.(status);
                            }}
                          />
                        )}
                      </TabPanel>
                    )}

                    {content.contentType === "tv" && !!watchStatus && (
                      <TabPanel
                        id="schedule"
                        className="focus:outline-none animate-fade-in"
                      >
                        <ScheduleManager
                          tmdbId={content.tmdbId}
                          watchStatus={watchStatus}
                        />
                      </TabPanel>
                    )}

                    <TabPanel
                      id="lists"
                      className="focus:outline-none animate-fade-in"
                    >
                      <ListSelector
                        contentType={content.contentType}
                        contentId={content.tmdbId}
                        currentListId={currentListId}
                        onInclusionChange={onInclusionChange}
                      />
                    </TabPanel>
                  </Tabs>
                </div>
              </div>
            </div>
          </div>
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
}
