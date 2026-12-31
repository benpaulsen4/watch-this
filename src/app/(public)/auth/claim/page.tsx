"use client";

import { startRegistration } from "@simplewebauthn/browser";
import { useMutation } from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";

import { EntryPage } from "@/components/entry/EntryPage";
import { Button } from "@/components/ui/Button";
import { LoadingSpinner } from "@/components/ui/LoadingSpinner";
import { useProgressRouter } from "@/hooks/useProgressRouter";
import {
  beginClaimRegistration,
  verifyClaimRegistration,
} from "@/lib/auth/client";

function ClaimPageContent() {
  const searchParams = useSearchParams();
  const router = useProgressRouter();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const token = searchParams.get("token") || "";

  const runClaimMutation = useMutation({
    mutationFn: async () => {
      if (!token) throw new Error("Missing token");
      const { options, challengeToken } = await beginClaimRegistration(token);
      const registrationResponse = await startRegistration({
        optionsJSON: options,
      });
      await verifyClaimRegistration({
        token,
        challengeToken,
        registrationResponse,
      });
    },
    onSuccess: () => {
      router.replace("/auth?redirect=%2Fdashboard");
    },
    onError: (e: unknown) => {
      setError(e instanceof Error ? e.message : "Failed to add passkey");
    },
    onSettled: () => setLoading(false),
  });

  useEffect(() => {
    runClaimMutation.mutate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <>
      <h1 className="text-2xl leading-tight font-bold text-white">
        Add Passkey
      </h1>
      {loading ? (
        <LoadingSpinner
          variant="primary"
          size="lg"
          text="Starting registration..."
        />
      ) : error ? (
        <>
          <div
            role="alert"
            className="rounded-lg border border-red-500/30 bg-red-600/20 p-3"
          >
            <p className="text-sm text-red-400">{error}</p>
          </div>
          <Button variant="outline" onClick={() => router.replace("/auth")}>
            Back to Auth
          </Button>
        </>
      ) : (
        <p className="text-sm text-gray-300">Passkey added. Redirecting...</p>
      )}
    </>
  );
}

export default function ClaimsPage() {
  return (
    <EntryPage className="gap-6 md:w-100">
      <Suspense fallback={<LoadingSpinner variant="primary" size="lg" />}>
        <ClaimPageContent />
      </Suspense>
    </EntryPage>
  );
}
