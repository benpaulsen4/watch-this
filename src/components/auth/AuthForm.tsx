"use client";

import { Fingerprint, Smartphone } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { UAParser } from "ua-parser-js";

import { useAuth } from "@/components/providers/AuthProvider";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useProgressRouter } from "@/hooks/useProgressRouter";
import { errorMessage, isApiError } from "@/lib/api/client";
import {
  authenticatePasskey,
  isPasskeySupported,
  isPlatformAuthenticatorAvailable,
  registerPasskey,
} from "@/lib/auth/client";
import * as authApi from "@/lib/auth/contract";
import { safeRedirect } from "@/lib/auth/safe-redirect";

/** Whether a registration failure is about the username, to show it there. */
function isUsernameError(error: unknown) {
  return (
    isApiError(error, authApi.registerBegin) &&
    (error.code === "usernameTaken" ||
      (error.issues ?? []).some((issue) => issue.path === "username"))
  );
}

type AuthMode = "signin" | "register";

/** Signs in or creates an account with a passkey, then goes to `?redirect=`. */
export function AuthForm() {
  const router = useProgressRouter();
  const { refreshSession, clearAuth } = useAuth();
  const searchParams = useSearchParams();
  const redirectTo = safeRedirect(searchParams.get("redirect"));

  const [mode, setMode] = useState<AuthMode>(
    searchParams.get("mode") === "register" ? "register" : "signin",
  );
  const [username, setUsername] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [usernameError, setUsernameError] = useState("");
  const [support, setSupport] = useState<
    "checking" | "full" | "limited" | "none"
  >("checking");

  useEffect(() => {
    const checkSupport = async () => {
      if (!isPasskeySupported()) return setSupport("none");
      const available = await isPlatformAuthenticatorAvailable();
      setSupport(available ? "full" : "limited");
    };

    checkSupport();
  }, []);

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!username.trim()) {
      setUsernameError("Username is required");
      return;
    }

    setLoading(true);
    setError("");
    setUsernameError("");

    try {
      const { browser, os } = UAParser(navigator.userAgent);
      await registerPasskey({
        username: username.trim(),
        deviceName: `${browser.name ?? "Unknown Browser"} on ${
          os.name ?? "Unknown OS"
        } ${os.version}`,
      });
      // A failed refresh keeps the held user, who may be someone else.
      clearAuth();
      await refreshSession();
      // Replaced, so going back does not offer to sign in again.
      router.replace(redirectTo);
    } catch (err) {
      const message = errorMessage(err, "Registration failed");
      if (isUsernameError(err)) setUsernameError(message);
      else setError(message);
    } finally {
      setLoading(false);
    }
  };

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();

    setLoading(true);
    setError("");
    setUsernameError("");

    try {
      await authenticatePasskey();
      // A failed refresh keeps the held user, who may be someone else.
      clearAuth();
      await refreshSession();
      // Replaced, so going back does not offer to sign in again.
      router.replace(redirectTo);
    } catch (err) {
      setError(errorMessage(err, "Authentication failed"));
    } finally {
      setLoading(false);
    }
  };

  if (support === "none") {
    return (
      <>
        <Heading title="Passkeys Not Supported">
          Your browser doesn&apos;t support passkeys. Please use a modern browser
          like Chrome, Safari, or Firefox.
        </Heading>
        <Button
          size="lg"
          variant="outline"
          onClick={() => window.location.reload()}
        >
          Refresh Page
        </Button>
      </>
    );
  }

  const registering = mode === "register";

  return (
    <>
      <Heading title={registering ? "Create Account" : "Welcome Back"}>
        {registering
          ? "Pick a username, then confirm with your fingerprint, face or PIN."
          : "Sign in with your fingerprint, face or PIN."}
      </Heading>

      <form
        onSubmit={registering ? handleRegister : handleSignIn}
        className="flex flex-col gap-6"
      >
        {registering && (
          <Input
            label="Username"
            type="text"
            autoComplete="username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="Enter your username"
            required={true}
            error={usernameError || undefined}
          />
        )}

        {error && (
          <div
            role="alert"
            className="rounded-lg border border-red-500/30 bg-red-600/20 p-3"
          >
            <p className="text-sm text-red-400">{error}</p>
          </div>
        )}

        {support === "limited" && (
          <div className="flex gap-2 rounded-lg border border-yellow-500/30 bg-yellow-600/20 p-3">
            <Smartphone
              aria-hidden="true"
              className="mt-0.5 h-4 w-4 flex-none text-yellow-400"
            />
            <div>
              <p className="text-sm font-medium text-yellow-400">
                Limited Passkey Support
              </p>
              <p className="mt-1 text-xs text-yellow-300">
                Your device may not support platform authenticators. You can
                still use security keys.
              </p>
            </div>
          </div>
        )}

        <Button
          type="submit"
          size="lg"
          disabled={support === "checking"}
          loading={loading}
        >
          {loading ? (
            registering ? (
              "Creating Account..."
            ) : (
              "Signing In..."
            )
          ) : (
            <>
              <Fingerprint aria-hidden="true" className="mr-2 h-4 w-4" />
              {registering
                ? "Create Account with Passkey"
                : "Sign In with Passkey"}
            </>
          )}
        </Button>
      </form>

      <p className="text-sm text-gray-400">
        {registering ? "Already have an account?" : "Don't have an account?"}{" "}
        <button
          type="button"
          onClick={() => {
            setMode(registering ? "signin" : "register");
            setError("");
            setUsernameError("");
            setUsername("");
          }}
          className="-my-3 rounded px-1 py-3 font-medium text-red-400 hover:text-red-300 focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:outline-none"
        >
          {registering ? "Sign In" : "Create Account"}
        </button>
      </p>
    </>
  );
}

function Heading({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <h1 className="mb-2 text-2xl leading-tight font-bold text-white">
        {title}
      </h1>
      <p className="text-sm text-gray-400">{children}</p>
    </div>
  );
}
