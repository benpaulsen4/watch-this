"use client";

import { useQueryClient } from "@tanstack/react-query";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { useProgressRouter } from "@/hooks/useProgressRouter";
import { api, ApiError, errorMessage } from "@/lib/api/client";
import { getCurrentSession, User } from "@/lib/auth/client";
import * as authApi from "@/lib/auth/contract";
import { isSignedOut } from "@/lib/auth/signed-out";
import * as streamingApi from "@/lib/profile/streaming/contract";
import { StreamingPreferences } from "@/lib/profile/streaming/types";

interface AuthState {
  user: User | null;
  loading: boolean;
  error: string | null;
  streamingPreferences: StreamingPreferences | null;
  streamingLoading: boolean;
  /**
   * Whether a load has been attempted for the current user, successfully or
   * not. `streamingPreferences` alone cannot answer that: a failed attempt
   * leaves it null, which is indistinguishable from "not tried yet".
   */
  streamingLoaded: boolean;
  streamingError: string | null;
}

interface AuthContextType extends AuthState {
  refreshSession: () => Promise<void>;
  refreshStreamingPreferences: () => Promise<void>;
  clearAuth: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AuthState>({
    user: null,
    loading: true,
    error: null,
    streamingPreferences: null,
    streamingLoading: false,
    streamingLoaded: false,
    streamingError: null,
  });

  // Counts checks and sign-outs, so an answer that either has overtaken is
  // ignored.
  const latestCheck = useRef(0);

  const refreshSession = useCallback(async () => {
    const check = ++latestCheck.current;
    try {
      setState((prev) => ({ ...prev, loading: true, error: null }));
      const session = await getCurrentSession();
      if (check !== latestCheck.current) return;
      setState((prev) => {
        const user = session?.user || null;
        // A different user must not inherit the previous one's preferences, and
        // the loaded flag has to fall back with them or they never reload.
        const switchedUser = prev.user?.id !== user?.id;
        return {
          ...prev,
          user,
          loading: false,
          error: null,
          ...(switchedUser
            ? {
                streamingPreferences: null,
                streamingLoaded: false,
                streamingError: null,
              }
            : {}),
        };
      });
    } catch (error) {
      if (check !== latestCheck.current) return;
      console.error("Failed to refresh session:", error);
      // Says nothing about who is signed in, so any user already held stays.
      setState((prev) => ({
        ...prev,
        loading: false,
        error: errorMessage(error, "Failed to load session"),
      }));
    }
  }, []);

  const refreshStreamingPreferences = useCallback(async () => {
    try {
      setState((prev) => ({
        ...prev,
        streamingLoading: true,
        streamingError: null,
      }));
      const data = await api(streamingApi.getStreamingPreferences);
      setState((prev) => ({
        ...prev,
        streamingPreferences: data,
        streamingLoading: false,
        streamingLoaded: true,
        streamingError: null,
      }));
    } catch (error) {
      console.error("Failed to refresh streaming preferences:", error);
      setState((prev) => ({
        ...prev,
        streamingPreferences: null,
        streamingLoading: false,
        streamingLoaded: true,
        // A server answer keeps its status in the message; a failed request
        // has none.
        streamingError:
          error instanceof ApiError && error.status > 0
            ? `Failed to load streaming preferences (${error.status})`
            : errorMessage(error, "Failed to load streaming preferences"),
      }));
    }
  }, []);

  const clearAuth = useCallback(() => {
    latestCheck.current++;
    setState({
      user: null,
      loading: false,
      error: null,
      streamingPreferences: null,
      streamingLoading: false,
      streamingLoaded: false,
      streamingError: null,
    });
  }, []);

  useEffect(() => {
    refreshSession();
  }, [refreshSession]);

  // The app has one QueryClient, and much of what it caches is keyed without
  // a user id -- the recap payload, the share card -- because the server scopes
  // it by session. So whenever the signed-in user changes (A to signed out,
  // signed out to B, A to B), everything cached belongs to someone else and
  // is dropped. Not on the first resolution: nobody has been replaced yet,
  // and clearing would only throw away the first page's data.
  //
  // `undefined` means no session has resolved yet; afterwards it is the
  // resolved user id, or null for signed out. A ref, not state: this records
  // whose data the cache holds and never drives a render.
  const queryClient = useQueryClient();
  const cacheOwner = useRef<string | null | undefined>(undefined);
  const userId = state.user?.id ?? null;
  useEffect(() => {
    if (state.loading) return;
    const previous = cacheOwner.current;
    cacheOwner.current = userId;
    if (previous === undefined || previous === userId) return;
    if (userId === null) {
      queryClient.clear();
      return;
    }
    // A page may already be loading for the new user. `clear` would cancel its
    // requests and leave it waiting, so what is on screen is refetched instead.
    queryClient.getMutationCache().clear();
    queryClient.removeQueries({
      predicate: (query) => query.getObserversCount() === 0,
    });
    void queryClient.resetQueries();
  }, [state.loading, userId, queryClient]);

  // A query or mutation answered 401: the session may have expired, or been
  // revoked from another device, while this page was open. Ask the server. If
  // it confirms the session is gone, drop the user (which clears the cache
  // above) and refresh the route, so an authenticated page's `requireUser`
  // redirects to /auth with this page as `?redirect`. If another account has
  // signed in from a different tab, load that one instead. Only while a user
  // is held: an anonymous visitor's 401s are expected. One check at a time,
  // because a dead session fails every request on the page at once.
  const router = useProgressRouter();
  const heldUserId = useRef<string | null>(null);
  // A layout effect, so a 401 landing between the commit that shows the user
  // and React's passive effects is not taken for an anonymous visitor's.
  useLayoutEffect(() => {
    heldUserId.current = userId;
  }, [userId]);
  const checkingSession = useRef(false);
  useEffect(() => {
    const onError = async (error: unknown) => {
      if (!isSignedOut(error) || !heldUserId.current || checkingSession.current) {
        return;
      }
      checkingSession.current = true;
      try {
        const { user } = await api(authApi.getSession);
        if (user.id !== heldUserId.current) {
          // A failed refresh keeps the held user, who is no longer signed in.
          clearAuth();
          void refreshSession();
        }
      } catch (sessionError) {
        // Only the server saying so ends the session; a failed check does not.
        if (isSignedOut(sessionError)) {
          // Before the re-render syncs it, so a 401 still in flight is ignored.
          heldUserId.current = null;
          clearAuth();
          router.refresh();
        }
      } finally {
        checkingSession.current = false;
      }
    };
    const unsubscribeQueries = queryClient.getQueryCache().subscribe((event) => {
      if (event.type === "updated" && event.action.type === "error") {
        void onError(event.action.error);
      }
    });
    const unsubscribeMutations = queryClient
      .getMutationCache()
      .subscribe((event) => {
        if (event.type === "updated" && event.action.type === "error") {
          void onError(event.action.error);
        }
      });
    return () => {
      unsubscribeQueries();
      unsubscribeMutations();
    };
  }, [queryClient, clearAuth, refreshSession, router]);

  // Load streaming preferences once the user is known. The guard is
  // `streamingLoaded`, not `streamingPreferences`: a failed request leaves the
  // preferences null and clears the loading flag, which restores the entry
  // condition exactly, so keying off them re-fires this effect forever and
  // hammers /api/profile/streaming for as long as it keeps failing.
  useEffect(() => {
    if (state.user && !state.streamingLoaded && !state.streamingLoading) {
      refreshStreamingPreferences();
    }
  }, [
    state.user,
    state.streamingLoaded,
    state.streamingLoading,
    refreshStreamingPreferences,
  ]);

  // Rebuilding this object every render re-renders every consumer's subtree on
  // any auth state change, and on renders caused by something else entirely.
  const value = useMemo<AuthContextType>(
    () => ({
      ...state,
      refreshSession,
      refreshStreamingPreferences,
      clearAuth,
    }),
    [state, refreshSession, refreshStreamingPreferences, clearAuth],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}

// Convenience hooks for common use cases
export function useUser() {
  const { user } = useAuth();
  return user;
}

export function useStreamingPreferences() {
  const {
    streamingPreferences,
    streamingLoading,
    streamingError,
    refreshStreamingPreferences,
  } = useAuth();
  return {
    streamingPreferences,
    streamingLoading,
    streamingError,
    refreshStreamingPreferences,
  };
}
