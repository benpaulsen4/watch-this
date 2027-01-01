"use client";

import { Check, Copy } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";

interface CopyLinkProps {
  url: string;
  /** Names the link for screen readers. */
  label: string;
  variant?: "default" | "outline";
}

export function CopyLink({ url, label, variant = "outline" }: CopyLinkProps) {
  const input = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      // Copying can be blocked, so leave the link ready to copy by hand.
      input.current?.focus();
      input.current?.select();
    }
  };

  return (
    <div className="flex gap-2">
      <div className="min-w-0 flex-1">
        <Input
          ref={input}
          value={url}
          readOnly
          aria-label={label}
          onFocus={(event) => event.target.select()}
        />
      </div>
      <Button variant={copied ? "outline" : variant} onClick={copy}>
        {copied ? (
          <Check aria-hidden="true" className="mr-2 h-4 w-4" />
        ) : (
          <Copy aria-hidden="true" className="mr-2 h-4 w-4" />
        )}
        <span aria-live="polite">{copied ? "Copied" : "Copy"}</span>
      </Button>
    </div>
  );
}
