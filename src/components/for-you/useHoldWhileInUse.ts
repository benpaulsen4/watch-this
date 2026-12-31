import { useQueryClient } from "@tanstack/react-query";
import { useRef } from "react";

import { refetchOnResume } from "@/lib/refetch-on-resume";

import { FOR_YOU_KEY } from "./query-key";

/**
 * Holds back reloads of For You while any card is in use. `onAllFree` runs
 * when the last one is freed, ahead of any reload that was wanted.
 */
export function useHoldWhileInUse(onAllFree: () => void) {
  const queryClient = useQueryClient();
  const busy = useRef(new Set<string>());
  const wanted = useRef(false);

  const refresh = () => {
    if (busy.current.size > 0) {
      wanted.current = true;
      return Promise.resolve();
    }
    return queryClient.invalidateQueries({ queryKey: FOR_YOU_KEY });
  };

  const setBusy = (key: string, isBusy: boolean) => {
    if (isBusy) {
      busy.current.add(key);
      // A load already out may not have what this card is about to save.
      // Paused offline counts: it would be sent when the network returns.
      const state = queryClient.getQueryState(FOR_YOU_KEY);
      if (state && state.fetchStatus !== "idle") {
        wanted.current = true;
        void queryClient.cancelQueries({ queryKey: FOR_YOU_KEY });
      }
      return;
    }
    busy.current.delete(key);
    if (busy.current.size > 0) return;
    onAllFree();
    if (wanted.current) {
      wanted.current = false;
      void refresh();
    }
  };

  /** For `refetchOnWindowFocus` and `refetchOnReconnect`. */
  const mayRefetch = (due: boolean) => {
    if (busy.current.size === 0) return due;
    if (due) wanted.current = true;
    return false;
  };

  return {
    refresh,
    setBusy,
    refetchOnWindowFocus: (query: Parameters<typeof refetchOnResume>[0]) =>
      mayRefetch(refetchOnResume(query)),
    refetchOnReconnect: () => mayRefetch(true),
  };
}
