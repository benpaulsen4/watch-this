import Image from "next/image";

import { getImageUrl } from "@/lib/tmdb/client";

interface PosterImageProps {
  posterPath: string;
  title: string;
  className?: string;
  onLoad?: () => void;
}

/**
 * A title's poster, for the card and its details dialog. Both must request the
 * same file, or the poster goes blank mid-morph while a second one loads. So
 * the size asked for is fixed here, and `className` sets the size drawn.
 */
export function PosterImage({
  posterPath,
  title,
  className,
  onLoad,
}: PosterImageProps) {
  return (
    <Image
      src={getImageUrl(posterPath, "w342")!}
      alt={title}
      width={342}
      height={513}
      onLoad={onLoad}
      className={className}
    />
  );
}
