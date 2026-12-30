"use client";

import { useMutation } from "@tanstack/react-query";
import { AlertCircle, Check, Edit3,Globe, X } from "lucide-react";
import { useMemo, useState } from "react";

import { Button } from "@/components/ui/Button";
import Dropdown from "@/components/ui/Dropdown";
import { api, errorMessage } from "@/lib/api/client";
import * as authApi from "@/lib/auth/contract";

type Props = {
  user: { timezone?: string };
  onUserUpdate: () => Promise<void> | void;
};

function supportedTimezones(): string[] {
  try {
    // Type-safe check for supportedValuesOf method
    const intlWithSupported = Intl as typeof Intl & {
      supportedValuesOf?: (type: string) => string[];
    };

    const supported = intlWithSupported.supportedValuesOf
      ? intlWithSupported.supportedValuesOf("timeZone")
      : [];
    if (supported && Array.isArray(supported) && supported.length > 0) {
      if (!supported.includes("UTC")) supported.push("UTC"); // UTC not included in chrome supported list
      return supported;
    }
    // Fallback small list
    return [
      "UTC",
      "America/Los_Angeles",
      "America/New_York",
      "Europe/London",
      "Europe/Paris",
      "Asia/Tokyo",
      "Asia/Singapore",
      "Australia/Sydney",
    ];
  } catch {
    return ["UTC"];
  }
}

export function TimezoneSelector({ user, onUserUpdate }: Props) {
  const timezones = useMemo(() => supportedTimezones(), []);
  const [timezone, setTimezone] = useState<string>(user.timezone || "UTC");
  const [isEditing, setIsEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Re-sync the selection when the saved timezone changes (adjusting state
  // during render rather than in an effect, per the React docs).
  const [syncedTimezone, setSyncedTimezone] = useState(user.timezone);
  if (user.timezone !== syncedTimezone) {
    setSyncedTimezone(user.timezone);
    setTimezone(user.timezone || "UTC");
  }

  const handleSave = async () => {
    setError(null);
    try {
      await saveTimezoneMutation.mutateAsync();
    } catch {
      // Error state handled in onError
    }
  };

  const saveTimezoneMutation = useMutation({
    mutationFn: () => api(authApi.updateSession, { body: { timezone } }),
    onSuccess: async () => {
      await onUserUpdate();
      setIsEditing(false);
    },
    onError: (e: unknown) => {
      setError(errorMessage(e, "Failed to update timezone"));
    },
  });
  const saving = saveTimezoneMutation.isPending;

  const handleCancel = () => {
    setTimezone(user.timezone || "UTC");
    setIsEditing(false);
    setError(null);
  };

  const localTZ = useMemo(
    () => Intl.DateTimeFormat().resolvedOptions().timeZone,
    [],
  );

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-6">
        {/* Timezone Icon */}
        <div className="hidden flex-shrink-0 sm:block">
          <div className="w-12 h-12 rounded-full bg-gray-800 border-2 border-gray-700 flex items-center justify-center">
            <Globe className="h-6 w-6 text-gray-400" />
          </div>
        </div>

        {/* Timezone Management */}
        <div className="min-w-0 flex-1 space-y-4">
          <div>
            <h3 className="text-lg font-medium text-gray-100 mb-2">Timezone</h3>
            <p className="text-sm text-gray-400">
              Set your timezone for accurate activity tracking and scheduling.
            </p>
          </div>

          {isEditing ? (
            <div className="space-y-4">
              <div>
                <label
                  htmlFor="timezone"
                  className="block text-sm font-medium text-gray-300 mb-2"
                >
                  Timezone
                </label>
                <div className="relative">
                  <Dropdown
                    placeholder="Select timezone..."
                    selectedKey={timezone}
                    onSelectionChange={(key) =>
                      setTimezone(String(key ?? timezone))
                    }
                    isDisabled={saving}
                    options={timezones.map((tz) => ({ key: tz, label: tz }))}
                  />
                </div>
                <p className="text-xs text-gray-500 mt-1">
                  Browser detected: {localTZ}
                </p>
              </div>

              {error && (
                <div className="flex items-center gap-2 text-red-400 text-sm">
                  <AlertCircle className="h-4 w-4" />
                  {error}
                </div>
              )}

              <div className="flex gap-3">
                <Button
                  onClick={handleSave}
                  disabled={saving || timezone === user.timezone}
                  loading={saving}
                  size="sm"
                >
                  <Check className="h-4 w-4 mr-2" />
                  Save
                </Button>
                <Button
                  variant="outline"
                  onClick={handleCancel}
                  disabled={saving}
                  size="sm"
                >
                  <X className="h-4 w-4 mr-2" />
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <p className="text-lg font-medium text-gray-100">
                {user.timezone || "UTC"}
              </p>
              <p className="text-sm text-gray-400">
                Browser detected: {localTZ}
              </p>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsEditing(true)}
              >
                <Edit3 className="h-4 w-4 mr-2" />
                Change Timezone
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
