"use client";

import {
  LogOut,
  type LucideIcon,
  Settings,
  Shield,
  Tv,
  User as UserIcon,
} from "lucide-react";

import { CrewComparisonToggle } from "@/components/series-finale/CrewComparisonToggle";
import { ProfileFinaleRows } from "@/components/series-finale/ProfileFinaleRows";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { useFragmentNavigation } from "@/hooks/useFragmentNavigation";
import { useProgressRouter } from "@/hooks/useProgressRouter";
import { api, isApiError } from "@/lib/api/client";
import type { User } from "@/lib/auth/client";
import * as authApi from "@/lib/auth/contract";
import { cn } from "@/lib/utils";

import { useAuth } from "../providers/AuthProvider";
import { PageHeading } from "../shell/PageHeading";
import { DataExportImport } from "./DataExportImport";
import { PasskeyDevicesViewer } from "./PasskeyDevicesViewer";
import { ProfilePictureManager } from "./ProfilePictureManager";
import { StreamingPreferences } from "./StreamingPreferences";
import { TimezoneSelector } from "./TimezoneSelector";
import { UsernameChanger } from "./UsernameChanger";

type ProfileTab = "profile" | "security" | "data" | "streaming";

const TABS: Array<{
  key: ProfileTab;
  label: string;
  /** The rest of the label, where there is room for it. */
  more?: string;
  icon: LucideIcon;
}> = [
  { key: "profile", label: "Profile", icon: UserIcon },
  { key: "security", label: "Security", icon: Shield },
  { key: "streaming", label: "Streaming", icon: Tv },
  { key: "data", label: "Data", more: "Management", icon: Settings },
];

// Outside the component because useFragmentNavigation memoises on this array's
// identity: a new array each render would re-subscribe its popstate listener.
const PROFILE_TABS = TABS.map(({ key }) => key);

export function ProfileClient({ initialUser }: { initialUser: User }) {
  const router = useProgressRouter();
  const { user: contextUser, refreshSession, clearAuth } = useAuth();

  // Seeded from the server render, so there is nothing to wait on: the page has
  // already resolved the session. The context takes over once refreshSession()
  // lands after a username, picture or timezone change, which is the only way
  // this data changes while the page is open. Falling back to initialUser also
  // covers the moment after signout, when the context clears but the router has
  // not yet navigated away.
  const user = contextUser ?? initialUser;

  const { activeTab, setActiveTab } = useFragmentNavigation<ProfileTab>({
    defaultTab: "profile",
    validTabs: PROFILE_TABS,
  });

  const handleLogout = async () => {
    try {
      // Any answer from the server signs out here, an error included, as the
      // plain fetch this replaced did; only an unreachable server stops it.
      await api(authApi.signOut).catch((error: unknown) => {
        if (!isApiError(error, authApi.signOut) || error.code === "network") {
          throw error;
        }
      });
      // Navigation alone leaves the context holding this user. Clearing it
      // is what makes AuthProvider drop the query cache, so the next person
      // to sign in on this tab never sees this user's cached data.
      clearAuth();
      router.push("/auth");
    } catch (error) {
      console.error("Logout failed:", error);
    }
  };

  const handleUserUpdate = async () => await refreshSession();

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <PageHeading
          title="My Profile"
          actions={
            <Button variant="destructive" onClick={handleLogout}>
              <LogOut className="mr-2 h-5 w-5" />
              Logout
            </Button>
          }
        />

        <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
          {/* A row of tabs, then a sidebar from lg. */}
          <nav
            aria-label="Profile sections"
            className="flex h-fit rounded-lg border border-gray-600 bg-gray-800 p-1 lg:col-span-1 lg:flex-col lg:gap-2 lg:rounded-xl lg:border-gray-700 lg:bg-gray-800/50 lg:p-4 lg:shadow-xl lg:shadow-black/25 lg:backdrop-blur-sm"
          >
            {TABS.map(({ key, label, more, icon: Icon }) => (
              <button
                key={key}
                type="button"
                onClick={() => setActiveTab(key)}
                aria-current={activeTab === key ? "true" : undefined}
                className={cn(
                  "flex flex-1 items-center justify-center rounded-md px-2 py-1.5 text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:outline-none",
                  "lg:justify-start lg:gap-3 lg:rounded-lg lg:px-3 lg:py-2 lg:text-base lg:font-normal",
                  activeTab === key
                    ? "bg-red-600 text-white lg:border lg:border-red-500/30 lg:bg-red-500/20 lg:text-red-400"
                    : "text-gray-300 hover:bg-gray-700 hover:text-white lg:hover:bg-gray-800 lg:hover:text-gray-100",
                )}
              >
                <Icon aria-hidden="true" className="hidden h-4 w-4 lg:block" />
                <span>
                  {label}
                  {more && (
                    <>
                      {" "}
                      <span className="hidden lg:inline">{more}</span>
                    </>
                  )}
                </span>
              </button>
            ))}
          </nav>

          {/* Main Content */}
          <div className="lg:col-span-3">
            {activeTab === "profile" && (
              <div className="space-y-6">
                <Card variant="entertainment">
                  <CardHeader>
                    <CardTitle className="text-gray-100">
                      Profile Information
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-6">
                    <ProfilePictureManager
                      user={user}
                      onUserUpdate={handleUserUpdate}
                    />
                    <UsernameChanger
                      user={user}
                      onUserUpdate={handleUserUpdate}
                    />
                    <TimezoneSelector
                      user={user}
                      onUserUpdate={handleUserUpdate}
                    />
                  </CardContent>
                </Card>
              </div>
            )}

            {activeTab === "security" && (
              <div className="space-y-6">
                <Card variant="entertainment">
                  <CardHeader>
                    <CardTitle className="text-gray-100">
                      Security Settings
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <PasskeyDevicesViewer />
                  </CardContent>
                </Card>
              </div>
            )}

            {activeTab === "data" && (
              <div className="space-y-6">
                <Card variant="entertainment">
                  <CardHeader>
                    <CardTitle className="text-gray-100">
                      Data Management
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <DataExportImport />
                  </CardContent>
                </Card>

                <Card variant="entertainment">
                  <CardHeader>
                    <CardTitle className="text-gray-100">
                      Series Finale
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-6">
                    <ProfileFinaleRows />
                    <div className="border-t border-gray-800 pt-6">
                      <CrewComparisonToggle
                        user={user}
                        onUpdate={handleUserUpdate}
                      />
                    </div>
                  </CardContent>
                </Card>
              </div>
            )}

            {activeTab === "streaming" && (
              <div className="space-y-6">
                <Card variant="entertainment">
                  <CardHeader>
                    <CardTitle className="text-gray-100">
                      Streaming Preferences
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <StreamingPreferences />
                  </CardContent>
                </Card>
              </div>
            )}
          </div>
        </div>
      </main>
  );
}
