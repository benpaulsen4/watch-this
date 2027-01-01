"use client";

import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";

import { Button } from "@/components/ui/Button";
import { useProgressRouter } from "@/hooks/useProgressRouter";
import * as activityApi from "@/lib/activity/contract";
import { api } from "@/lib/api/client";
import { refetchOnResume } from "@/lib/refetch-on-resume";

import { LoadingSpinner } from "../ui/LoadingSpinner";
import { ActivityEntry } from "./ActivityEntry";

interface ActivityFeedProps {
  currentUsername: string;
}

// The feed shows one column on mobile and two from md up, so it draws half as
// many rows' worth of entries on a narrow screen.
const MOBILE_ACTIVITY_COUNT = 5;
const DESKTOP_ACTIVITY_COUNT = 10;

export function ActivityFeed({ currentUsername }: ActivityFeedProps) {
  const router = useProgressRouter();
  // Resolved from matchMedia on the first client render rather than defaulted to
  // false and corrected in the effect. It is only used to slice, so getting it
  // right up front avoids rendering five entries and then ten.
  const [mdUp, setMdUp] = useState(() =>
    typeof window === "undefined"
      ? false
      : window.matchMedia("(min-width: 768px)").matches,
  );

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 768px)");
    const handler = () => setMdUp(mq.matches);
    handler();
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);

  // One fixed request, sliced for the viewport. The limit used to be derived
  // from `mdUp` and `mdUp` was part of the query key, so a desktop load fetched
  // limit=5 under one key and then limit=10 under another: two requests for the
  // same feed, and a visible jump between the two results.
  const {
    data: activitiesData,
    isLoading,
    error,
  } = useQuery({
    queryKey: ["activity", "feed"],
    queryFn: ({ signal }) =>
      api(
        activityApi.listActivityTimeline,
        { query: { limit: DESKTOP_ACTIVITY_COUNT } },
        { signal },
      ),
    refetchOnWindowFocus: refetchOnResume,
  });

  const activities = useMemo(
    () =>
      (activitiesData?.activities ?? []).slice(
        0,
        mdUp ? DESKTOP_ACTIVITY_COUNT : MOBILE_ACTIVITY_COUNT,
      ),
    [activitiesData?.activities, mdUp],
  );

  if (isLoading) {
    return (
      <div>
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-2xl font-bold text-gray-100">Activity</h2>
          <Button
            variant="outline"
            onClick={() => router.push("/activity")}
          >
            View All
          </Button>
        </div>
        <div className="flex flex-col items-center justify-center py-24">
          <LoadingSpinner
            size="lg"
            variant="primary"
            text="Loading activities..."
          />
        </div>
      </div>
    );
  }

  // A failed background refresh keeps its data; stale activity beats an error.
  if (error && !activitiesData) {
    return (
      <div>
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-2xl font-bold text-gray-100">Activity</h2>
          <Button
            variant="outline"
            onClick={() => router.push("/activity")}
          >
            View All
          </Button>
        </div>
        <div className="flex flex-col items-center justify-center py-24">
          <p className="text-red-600 dark:text-red-400 mb-4">
            {(error as Error).message}
          </p>
        </div>
      </div>
    );
  }

  if (activities.length === 0) return null;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-2xl font-bold text-gray-100">Activity</h2>
        <Button
          variant="outline"
          onClick={() => router.push("/activity")}
        >
          View All
        </Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2">
        {activities.map((activity) => (
          <ActivityEntry
            key={activity.id}
            activity={activity}
            currentUsername={currentUsername}
          />
        ))}
      </div>
    </div>
  );
}
