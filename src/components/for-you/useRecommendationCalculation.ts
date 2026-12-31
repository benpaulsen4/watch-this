import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";

import { api } from "@/lib/api/client";
import * as forYouApi from "@/lib/for-you/contract";
import type { ForYouResponse } from "@/lib/for-you/types";

import { FOR_YOU_KEY } from "./query-key";

const RETRY_AFTER_MS = 5 * 60_000;
const POLL_MS = 3000;
const GIVE_UP_MS = 60_000;

/**
 * Has recommendations worked out when a load says they are due. Returns whether
 * a first set is still on its way.
 */
export function useRecommendationCalculation(
  data: ForYouResponse | undefined,
  dataUpdatedAt: number,
  refresh: () => Promise<void>,
): boolean {
  const queryClient = useQueryClient();
  const startedAt = useRef(0);
  const mounted = useRef(true);
  const stopPause = useRef(() => {});

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      stopPause.current();
    };
  }, []);

  const pause = () =>
    new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, POLL_MS);
      stopPause.current = () => {
        clearTimeout(timer);
        resolve();
      };
    });
  const stillMissing = () =>
    queryClient.getQueryData<ForYouResponse>(FOR_YOU_KEY)?.recommendations ===
    "missing";

  const { isIdle, isPending, mutate } = useMutation({
    mutationFn: async (wasMissing: boolean) => {
      const deadline = Date.now() + GIVE_UP_MS;
      await api(forYouApi.updateRecommendations);
      // Over a set already on screen, the new one waits for the next load.
      if (!wasMissing || !mounted.current) return;
      await refresh();
      // Still missing means another request is working it out.
      while (
        mounted.current &&
        stillMissing() &&
        Date.now() + POLL_MS <= deadline
      ) {
        await pause();
        if (mounted.current) await refresh();
      }
    },
  });

  const state = data?.recommendations ?? "ready";
  // Judged on every load: "due" can follow "due".
  useEffect(() => {
    if (state === "ready" || isPending) return;
    if (Date.now() - startedAt.current < RETRY_AFTER_MS) return;
    startedAt.current = Date.now();
    mutate(state === "missing");
  }, [dataUpdatedAt, isPending, mutate, state]);

  return state === "missing" && (isIdle || isPending);
}
