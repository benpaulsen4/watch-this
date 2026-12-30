"use client";

import { Calendar, Play, Star, X } from "lucide-react";
import Image from "next/image";
import {
  Button as AriaButton,
  Dialog,
  Heading,
  Modal,
  ModalOverlay,
} from "react-aria-components";

import { useBackToClose } from "@/hooks/useBackToClose";
import type { TMDBContent } from "@/lib/content-status/types";
import { getImageUrl } from "@/lib/tmdb/client";
import { cn, formatReleaseYear, formatVoteAverage } from "@/lib/utils";

import { Badge } from "../ui/Badge";
import { PosterImage } from "./PosterImage";

/** Delays a `stagger-in` section by its place in the dialog. */
export const staggerIndex = (i: number) => ({ "--i": i }) as React.CSSProperties;

interface ContentDetailsFrameProps {
  content: TMDBContent;
  isOpen: boolean;
  onClose: () => void;
  /** Shrinks the dialog to short content. Leave off when the content loads or changes. */
  fitContent?: boolean;
  /** More facts, after the rating and release date. */
  stats?: React.ReactNode;
  children: React.ReactNode;
}

/** A title's details dialog, up to its rating and release date. */
export function ContentDetailsFrame({
  content,
  isOpen,
  onClose,
  fitContent = false,
  stats,
  children,
}: ContentDetailsFrameProps) {
  useBackToClose(isOpen, onClose);

  const backdropUrl = getImageUrl(content.backdropPath, "w780");
  const year = formatReleaseYear(content.releaseDate);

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
          "bg-gray-900 rounded-xl max-w-4xl w-full shadow-2xl relative flex flex-col data-entering:animate-panel-in data-exiting:animate-panel-out",
          fitContent
            ? "max-h-[90dvh] sm:max-h-[min(90dvh,864px)]"
            : "h-[90dvh] sm:h-[min(90dvh,864px)]",
          isOpen && "content-card",
        )}
      >
        <Dialog className="relative flex min-h-0 grow flex-col outline-none">
          {/* Close Button */}
          <AriaButton
            aria-label="Close"
            onPress={onClose}
            className="absolute top-4 right-4 z-100 bg-black/50 hover:bg-black/70 text-white rounded-full p-2 transition-colors"
          >
            <X className="h-5 w-5" />
          </AriaButton>
          <div className="relative min-h-0 grow overflow-y-auto rounded-xl">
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

                    {stats}
                  </div>

                  {children}
                </div>
              </div>
            </div>
          </div>
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
}
