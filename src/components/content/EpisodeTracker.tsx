"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Calendar,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Eye,
  RotateCcw,
} from "lucide-react";
import { useState } from "react";

import { api, isApiError } from "@/lib/api/client";
import { WatchStatusEnum } from "@/lib/db";
import * as episodesApi from "@/lib/episodes/contract";
import type { EpisodeStatusItem } from "@/lib/episodes/types";
import type { TMDBSeason, TMDBTVShowDetails } from "@/lib/tmdb/client";
import * as tmdbApi from "@/lib/tmdb/contract";
import { cn } from "@/lib/utils";

import { Button } from "../ui/Button";
import { LoadingSpinner } from "../ui/LoadingSpinner";

export type EpisodeWatchStatus = EpisodeStatusItem;

export interface EpisodeTrackerProps {
  tvShowId: number;
  className?: string;
  onShowStatusChanged?: (status: WatchStatusEnum) => void;
  tvShowDetails: TMDBTVShowDetails;
}

interface SeasonData {
  season: TMDBSeason;
  watchStatuses: EpisodeWatchStatus[];
  isExpanded: boolean;
}

const hasAired = ({ air_date }: TMDBSeason["episodes"][number]) =>
  !!air_date && new Date(air_date) < new Date();

/**
 * EpisodeTracker component for tracking TV show episode watch progress
 *
 * @param tvShowId - TMDB ID of the TV show
 * @param className - Additional CSS classes
 */
export function EpisodeTracker({
  tvShowId,
  className,
  onShowStatusChanged,
  tvShowDetails,
}: EpisodeTrackerProps) {
  const [updatingEpisodes, setUpdatingEpisodes] = useState<Set<string>>(
    new Set(),
  );
  const [expandedSeasons, setExpandedSeasons] = useState<Set<number>>(
    new Set(),
  );
  const queryClient = useQueryClient();

  // Aggregate query: episode watch statuses and season episodes
  const seasonsQuery = useQuery<SeasonData[]>({
    queryKey: ["episodes", tvShowId],
    queryFn: async ({ signal }) => {
      const { episodes: watchStatuses } = await api(
        episodesApi.listEpisodeStatuses,
        { query: { tmdbId: tvShowId } },
      );

      // A season TMDB doesn't have is left out rather than failing the
      // whole tracker. Any other failure, such as a rate limit or an
      // unreachable server, fails it so the retry UI shows.
      const seasonPromises: Array<
        Promise<{ seasonNumber: number; season: TMDBSeason } | null>
      > = [];
      for (
        let seasonNum = 1;
        seasonNum <= tvShowDetails.number_of_seasons;
        seasonNum++
      ) {
        seasonPromises.push(
          api(
            tmdbApi.getSeasonOrEpisode,
            { params: { id: tvShowId }, query: { season: seasonNum } },
            { signal },
          )
            .then((data) =>
              "season" in data
                ? { seasonNumber: seasonNum, season: data.season }
                : null,
            )
            .catch((error: unknown) => {
              if (
                isApiError(error, tmdbApi.getSeasonOrEpisode) &&
                error.code === "seasonNotFound"
              ) {
                return null;
              }
              throw error;
            }),
        );
      }

      const seasonResults = await Promise.all(seasonPromises);
      const seasonsData: SeasonData[] = seasonResults
        .filter((result) => result !== null)
        .map((result) => ({
          season: result.season,
          watchStatuses: watchStatuses.filter(
            (status: EpisodeWatchStatus) =>
              status.seasonNumber === result.seasonNumber,
          ),
          isExpanded: false,
        }));
      return seasonsData;
    },
  });

  const seasons = seasonsQuery.data || [];
  const isLoading = seasonsQuery.isLoading;
  const error = seasonsQuery.error as Error | null;

  // Toggle episode watch status
  const toggleEpisodeMutation = useMutation({
    mutationFn: async ({
      seasonNumber,
      episodeNumber,
      watched,
    }: {
      seasonNumber: number;
      episodeNumber: number;
      watched: boolean;
    }) =>
      api(episodesApi.updateEpisodeStatus, {
        body: { tmdbId: tvShowId, seasonNumber, episodeNumber, watched },
      }),
    onSuccess: ({ newStatus }, variables) => {
      if (newStatus) onShowStatusChanged?.(newStatus as WatchStatusEnum);
      queryClient.invalidateQueries({ queryKey: ["calendar"] });
      queryClient.setQueryData<SeasonData[]>(["episodes", tvShowId], (prev) => {
        const prevSeasons = prev || [];
        return prevSeasons.map((seasonData) => {
          if (seasonData.season.season_number === variables.seasonNumber) {
            const updated = variables.watched
              ? [
                  ...seasonData.watchStatuses.filter(
                    (status) =>
                      !(
                        status.seasonNumber === variables.seasonNumber &&
                        status.episodeNumber === variables.episodeNumber
                      ),
                  ),
                  {
                    id: `temp-${Date.now()}`,
                    userId: "current-user",
                    tmdbId: tvShowId,
                    seasonNumber: variables.seasonNumber,
                    episodeNumber: variables.episodeNumber,
                    watched: true,
                    watchedAt: new Date().toISOString(),
                  },
                ]
              : seasonData.watchStatuses.filter(
                  (status) =>
                    !(
                      status.seasonNumber === variables.seasonNumber &&
                      status.episodeNumber === variables.episodeNumber
                    ),
                );
            return { ...seasonData, watchStatuses: updated };
          }
          return seasonData;
        });
      });
    },
  });

  const toggleEpisodeWatched = async (
    seasonNumber: number,
    episodeNumber: number,
    currentlyWatched: boolean,
  ) => {
    const episodeKey = `${seasonNumber}-${episodeNumber}`;
    setUpdatingEpisodes((prev) => new Set(prev).add(episodeKey));
    try {
      await toggleEpisodeMutation.mutateAsync({
        seasonNumber,
        episodeNumber,
        watched: !currentlyWatched,
      });
    } catch (err) {
      console.error("Error updating episode status:", err);
    } finally {
      setUpdatingEpisodes((prev) => {
        const newSet = new Set(prev);
        newSet.delete(episodeKey);
        return newSet;
      });
    }
  };

  // Toggle season expansion
  const toggleSeasonExpanded = (seasonNumber: number) => {
    setExpandedSeasons((prev) => {
      const next = new Set(prev);
      if (next.has(seasonNumber)) {
        next.delete(seasonNumber);
      } else {
        next.add(seasonNumber);
      }
      return next;
    });
  };

  // Marking covers aired episodes; resetting covers ticked ones, aired or not.
  const toggleSeasonMutation = useMutation({
    mutationFn: async (payload: {
      seasonNumber: number;
      episodes: Array<{
        seasonNumber: number;
        episodeNumber: number;
        watched: boolean;
      }>;
    }) =>
      api(episodesApi.batchUpdateEpisodeStatuses, {
        body: { tmdbId: tvShowId, episodes: payload.episodes },
      }),
    onSuccess: ({ newStatus }) => {
      if (newStatus) onShowStatusChanged?.(newStatus);
      queryClient.invalidateQueries({ queryKey: ["episodes", tvShowId] });
      queryClient.invalidateQueries({ queryKey: ["calendar"] });
    },
  });

  const toggleSeasonWatched = async (
    seasonNumber: number,
    markAsWatched: boolean,
  ) => {
    const seasonData = seasons.find(
      (s) => s.season.season_number === seasonNumber,
    );
    if (!seasonData) return;
    try {
      const targets = markAsWatched
        ? seasonData.season.episodes
            .filter(hasAired)
            .map((ep) => ep.episode_number)
        : seasonData.watchStatuses
            .filter((status) => status.watched)
            .map((status) => status.episodeNumber);
      const episodes = targets.map((episodeNumber) => ({
        seasonNumber,
        episodeNumber,
        watched: markAsWatched,
      }));
      await toggleSeasonMutation.mutateAsync({ seasonNumber, episodes });
    } catch (err) {
      console.error("Error updating season status:", err);
    }
  };

  // Get episode watch status
  const getEpisodeWatchStatus = (
    seasonNumber: number,
    episodeNumber: number,
  ): boolean => {
    const seasonData = seasons.find(
      (s) => s.season.season_number === seasonNumber,
    );
    if (!seasonData) return false;

    return seasonData.watchStatuses.some(
      (status) =>
        status.seasonNumber === seasonNumber &&
        status.episodeNumber === episodeNumber &&
        status.watched,
    );
  };

  // Get episode watch date
  const getEpisodeWatchDate = (
    seasonNumber: number,
    episodeNumber: number,
  ): Date | null => {
    const seasonData = seasons.find(
      (s) => s.season.season_number === seasonNumber,
    );
    if (!seasonData) return null;

    const episodeDate = seasonData.watchStatuses.find(
      (status) =>
        status.seasonNumber === seasonNumber &&
        status.episodeNumber === episodeNumber &&
        status.watched,
    )?.watchedAt;
    return episodeDate ? new Date(episodeDate) : null;
  };

  // Calculate season progress
  const getSeasonProgress = (seasonData: SeasonData) => {
    const totalEpisodes = seasonData.season.episodes.length;
    const watchedEpisodes = seasonData.watchStatuses.filter(
      (status) => status.watched,
    ).length;
    return { watched: watchedEpisodes, total: totalEpisodes };
  };

  if (isLoading) {
    return (
      <div className={cn("flex items-center justify-center p-8", className)}>
        <LoadingSpinner size="lg" text="Loading episodes..." />
      </div>
    );
  }

  if (error) {
    return (
      <div className={cn("p-6 text-center", className)}>
        <p className="text-red-400 mb-4">{error.message}</p>
        <Button
          onClick={() => seasonsQuery.refetch()}
          variant="outline"
          size="sm"
        >
          <RotateCcw className="h-4 w-4 mr-2" />
          Retry
        </Button>
      </div>
    );
  }

  return (
    <div className={cn("space-y-4", className)}>
      <h3 className="text-lg font-semibold text-gray-100">Episode Progress</h3>

      {seasons.map((seasonData) => {
        const progress = getSeasonProgress(seasonData);
        const canMarkAll = seasonData.season.episodes.some(
          (episode) =>
            hasAired(episode) &&
            !getEpisodeWatchStatus(
              seasonData.season.season_number,
              episode.episode_number,
            ),
        );
        const isExpanded = expandedSeasons.has(seasonData.season.season_number);
        const progressPercentage =
          progress.total > 0 ? (progress.watched / progress.total) * 100 : 0;

        return (
          <div
            key={seasonData.season.season_number}
            className="bg-gray-800 rounded-lg border border-gray-700"
          >
            {/* Season Header */}
            <div className="p-4">
              <div className="flex items-center justify-between">
                <button
                  onClick={() =>
                    toggleSeasonExpanded(seasonData.season.season_number)
                  }
                  className="flex items-center gap-3 text-left flex-1 hover:text-gray-300 transition-colors"
                >
                  {isExpanded ? (
                    <ChevronDown className="h-5 w-5 text-gray-400" />
                  ) : (
                    <ChevronRight className="h-5 w-5 text-gray-400" />
                  )}
                  <div>
                    <h4 className="font-medium text-gray-100">
                      {seasonData.season.name}
                    </h4>
                    <p className="text-sm text-gray-400">
                      {progress.watched} of {progress.total} episodes watched
                    </p>
                  </div>
                </button>

                <div className="flex flex-1 min-w-0 flex-wrap items-center justify-end gap-3">
                  {/* Progress Bar */}
                  <div className="w-24 h-2 bg-gray-700 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-green-500 transition-all duration-300"
                      style={{ width: `${progressPercentage}%` }}
                    />
                  </div>

                  {/* Season Actions */}
                  <div className="flex gap-1">
                    {canMarkAll && (
                      <Button
                        onClick={() =>
                          toggleSeasonWatched(
                            seasonData.season.season_number,
                            true,
                          )
                        }
                        size="sm"
                        variant="outline"
                        className="text-xs"
                      >
                        Mark All
                      </Button>
                    )}
                    {progress.watched > 0 && (
                      <Button
                        onClick={() =>
                          toggleSeasonWatched(
                            seasonData.season.season_number,
                            false,
                          )
                        }
                        size="sm"
                        variant="outline"
                        className="text-xs"
                      >
                        Reset
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {toggleSeasonMutation.isError &&
              toggleSeasonMutation.variables.seasonNumber ===
                seasonData.season.season_number && (
                <p role="alert" className="px-4 pb-4 text-sm text-red-400">
                  Couldn&apos;t update this season. Please try again.
                </p>
              )}

            {/* Episodes List */}
            {isExpanded && (
              <div className="border-t border-gray-700">
                <div className="p-4 space-y-2">
                  {seasonData.season.episodes.map((episode) => {
                    const isWatched = getEpisodeWatchStatus(
                      seasonData.season.season_number,
                      episode.episode_number,
                    );
                    const watchDate = getEpisodeWatchDate(
                      seasonData.season.season_number,
                      episode.episode_number,
                    );
                    const episodeKey = `${seasonData.season.season_number}-${episode.episode_number}`;
                    const isInFuture =
                      !episode.air_date ||
                      new Date(episode.air_date) > new Date();

                    const isUpdating = updatingEpisodes.has(episodeKey);

                    return (
                      <div
                        key={episode.episode_number}
                        className={cn(
                          "flex items-center gap-3 p-3 rounded-lg transition-colors",
                          "bg-gray-700/20 hover:bg-gray-700/50",
                          isWatched && "bg-gray-700/40",
                          isInFuture && "bg-transparent hover:bg-transparent",
                        )}
                      >
                        {/* Watch Toggle */}
                        <button
                          onClick={() =>
                            toggleEpisodeWatched(
                              seasonData.season.season_number,
                              episode.episode_number,
                              isWatched,
                            )
                          }
                          disabled={isUpdating || (isInFuture && !isWatched)}
                          className={cn(
                            "flex-shrink-0 w-6 h-6 rounded-full border-2 transition-colors",
                            "flex items-center justify-center",
                            isWatched
                              ? "bg-green-500 border-green-500 text-white"
                              : "border-gray-500 hover:border-gray-400",
                            isUpdating && "opacity-50 cursor-not-allowed",
                            isInFuture && !isWatched && "cursor-not-allowed",
                          )}
                        >
                          {isUpdating ? (
                            <div className="w-3 h-3 border border-gray-400 border-t-transparent rounded-full animate-spin" />
                          ) : isWatched ? (
                            <Check className="h-3 w-3" />
                          ) : (
                            isInFuture && (
                              <Clock className="h-3 w-3 text-white" />
                            )
                          )}
                        </button>

                        {/* Episode Info */}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 mb-1">
                            <span className="flex-2 md:flex-3 font-medium text-gray-100">
                              {episode.episode_number}. {episode.name}
                            </span>
                            <div className="flex flex-1 md:flex-2 flex-wrap items-center justify-end gap-2">
                              {episode.air_date && (
                                <div className="flex items-center gap-1 text-gray-400 text-xs">
                                  <Calendar className="h-3 w-3" />
                                  <span>
                                    {new Date(
                                      episode.air_date,
                                    ).toLocaleDateString()}
                                  </span>
                                </div>
                              )}
                              {episode.runtime && (
                                <div className="flex items-center gap-1 text-gray-400 text-xs">
                                  <Clock className="h-3 w-3" />
                                  <span>{episode.runtime}m</span>
                                </div>
                              )}
                              {watchDate && (
                                <div className="flex items-center gap-1 text-gray-400 text-xs">
                                  <Eye className="h-3 w-3" />
                                  <span>{watchDate.toLocaleDateString()}</span>
                                </div>
                              )}
                            </div>
                          </div>
                          {episode.overview && (
                            <p className="text-sm text-gray-400 line-clamp-3">
                              {episode.overview}
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
