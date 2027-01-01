"use client";

import { useQueryClient } from "@tanstack/react-query";

import { FOR_YOU_KEY } from "@/components/for-you/query-key";

import { ContentCard, type ContentCardProps } from "./ContentCard";

/** A card outside For You whose changes For You has to pick up. */
export function TrendingCard(
  props: Pick<ContentCardProps, "content" | "className" | "style">,
) {
  const queryClient = useQueryClient();
  const reloadForYou = () =>
    void queryClient.invalidateQueries({ queryKey: FOR_YOU_KEY });

  return (
    <ContentCard
      {...props}
      onDetailsClosed={reloadForYou}
      onQuickCompleted={reloadForYou}
    />
  );
}
