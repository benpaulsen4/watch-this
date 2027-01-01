"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";

import { useAuth } from "@/components/providers/AuthProvider";
import { Button } from "@/components/ui/Button";
import { ProfileImage } from "@/components/ui/ProfileImage";
import type { User } from "@/lib/auth/client";
import { cn } from "@/lib/utils";

import { NAV_ITEMS, type NavKey, navKeyFor } from "./nav";
import { NavSelectionContext, type Selection } from "./NavSelection";
import { BAR, TopBar } from "./TopBar";

const SELECTED = "border-red-500/30 bg-red-500/20 text-red-400";
const UNSELECTED = "border-transparent text-gray-300";
const TOP_LINK =
  "flex h-10 items-center gap-2 rounded-lg border text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:outline-none";

interface AppShellProps {
  /** The user the server rendered this page for. */
  user: User | null;
  children: React.ReactNode;
}

export function AppShell({ user: serverUser, children }: AppShellProps) {
  const { user: contextUser, loading, error, refreshSession } = useAuth();
  const pathname = usePathname();
  const [selected, setSelected] = useState<Selection>();

  // A check that is running or failed says nothing about who is signed in.
  const user = contextUser ?? (loading || error ? serverUser : null);

  // The provider can settle on nobody before a sign-in in another tab, so a user
  // the server newly reports is worth one more check. Only one: the same id
  // with no user afterwards means they signed out here.
  const serverUserId = serverUser?.id ?? null;
  const checkedId = useRef<string | null>(null);
  useEffect(() => {
    if (loading || checkedId.current === serverUserId) return;
    checkedId.current = serverUserId;
    if (serverUserId && !contextUser && !error) void refreshSession();
  }, [serverUserId, contextUser, loading, error, refreshSession]);

  const current = selected === undefined ? navKeyFor(pathname) : selected;

  // One tree for both, so signing out does not remount the page.
  return (
    <NavSelectionContext value={setSelected}>
      <TopBar
        homeHref={user ? "/dashboard" : "/"}
        center={user && <TopNav current={current} />}
        right={
          user ? (
            <ProfileLink user={user} selected={current === "profile"} />
          ) : (
            <Suspense>
              <SignInLink pathname={pathname} />
            </Suspense>
          )
        }
      />
      <div
        className={cn(
          user && "max-md:pb-[calc(68px+env(safe-area-inset-bottom))]",
        )}
      >
        {children}
      </div>
      {user && <TabBar current={current} />}
    </NavSelectionContext>
  );
}

function SignInLink({ pathname }: { pathname: string }) {
  const query = useSearchParams().toString();
  const here = query ? `${pathname}?${query}` : pathname;
  return (
    <Button variant="outline" asChild>
      <Link href={`/auth?redirect=${encodeURIComponent(here)}`}>Sign In</Link>
    </Button>
  );
}

function ProfileLink({ user, selected }: { user: User; selected: boolean }) {
  return (
    <Link
      href="/profile"
      aria-label={`Profile for ${user.username}`}
      aria-current={selected ? "page" : undefined}
      className={cn(
        TOP_LINK,
        "px-1.5 sm:pr-3",
        selected ? SELECTED : cn(UNSELECTED, "hover:text-white"),
      )}
    >
      <ProfileImage
        src={user.profilePictureUrl}
        username={user.username}
        size="sm"
      />
      <span className="hidden max-w-32 truncate sm:block">
        {user.username}
      </span>
    </Link>
  );
}

function TopNav({ current }: { current: NavKey | null }) {
  return (
    <nav aria-label="Main" className="hidden gap-1 md:flex">
      {NAV_ITEMS.map(({ key, label, href, icon: Icon }) => (
        <Link
          key={key}
          href={href}
          aria-current={key === current ? "page" : undefined}
          className={cn(
            TOP_LINK,
            "px-3.5",
            key === current ? SELECTED : cn(UNSELECTED, "hover:text-white"),
          )}
        >
          <Icon aria-hidden="true" className="h-4.5 w-4.5" />
          {label}
        </Link>
      ))}
    </nav>
  );
}

function TabBar({ current }: { current: NavKey | null }) {
  return (
    <nav
      aria-label="Main"
      className={cn(
        "fixed inset-x-0 bottom-0 z-40 border-t pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] md:hidden",
        BAR,
      )}
    >
      <div className="flex h-[67px]">
        {NAV_ITEMS.map(({ key, label, href, icon: Icon }) => (
          <Link
            key={key}
            href={href}
            aria-current={key === current ? "page" : undefined}
            className={cn(
              "flex flex-1 flex-col items-center justify-center gap-1 text-xs font-medium focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:outline-none focus-visible:ring-inset",
              key === current ? "text-red-400" : "text-gray-300",
            )}
          >
            <span
              className={cn(
                "rounded-lg border px-4 py-0.5",
                key === current ? SELECTED : UNSELECTED,
              )}
            >
              <Icon aria-hidden="true" className="h-5 w-5" />
            </span>
            {label}
          </Link>
        ))}
      </div>
    </nav>
  );
}
