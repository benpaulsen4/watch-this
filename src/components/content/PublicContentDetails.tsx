"use client";

import { Eye, Plus } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";

import type { TMDBContent } from "@/lib/content-status/types";

import { Button } from "../ui/Button";
import { ContentDetailsFrame, staggerIndex } from "./ContentDetailsFrame";
import { OPEN_PARAM, openParamFor } from "./openParam";

interface PublicContentDetailsProps {
  content: TMDBContent;
  isOpen: boolean;
  onClose: () => void;
}

/**
 * A title's details for signed-out visitors. Makes no requests, because the
 * routes behind the full dialog need a session.
 */
export function PublicContentDetails({
  content,
  isOpen,
  onClose,
}: PublicContentDetailsProps) {
  const pathname = usePathname();
  const params = new URLSearchParams(useSearchParams());
  params.set(OPEN_PARAM, openParamFor(content));
  const signInHref = `/auth?redirect=${encodeURIComponent(`${pathname}?${params}`)}`;

  return (
    <ContentDetailsFrame
      content={content}
      isOpen={isOpen}
      onClose={onClose}
      fitContent
    >
      <div className="stagger-in mb-7" style={staggerIndex(2)}>
        <div className="flex gap-2 max-sm:*:flex-1">
          <Button asChild>
            <Link href={signInHref}>
              <Eye aria-hidden="true" className="mr-2 h-4 w-4" />
              Track this
            </Link>
          </Button>
          <Button variant="outline" asChild>
            <Link href={signInHref}>
              <Plus aria-hidden="true" className="mr-2 h-4 w-4" />
              Add to a list
            </Link>
          </Button>
        </div>
        <p className="mt-2.5 text-sm text-gray-400">
          You&apos;ll need to{" "}
          <Link
            href={signInHref}
            className="font-medium text-red-400 hover:text-red-300"
          >
            sign in
          </Link>{" "}
          first.
        </p>
      </div>

      <div className="stagger-in" style={staggerIndex(3)}>
        {content.overview && (
          <>
            <h3 className="mb-2 text-lg font-semibold text-gray-100">
              Overview
            </h3>
            <p className="mb-6 text-sm leading-relaxed text-gray-300 sm:text-base">
              {content.overview}
            </p>
          </>
        )}
        <h3 className="mb-2 text-lg font-semibold text-gray-100">Powered By</h3>
        <Image src="/tmdb.svg" alt="TMDB" width={96} height={12} />
      </div>
    </ContentDetailsFrame>
  );
}
