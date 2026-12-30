"use client";

import { useEffect, useRef, useState } from "react";

import { cn } from "@/lib/utils";

/** Text cut to three lines on a phone, with a button to read the rest. */
export function ClampedText({ children }: { children: string }) {
  const textRef = useRef<HTMLParagraphElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [overflows, setOverflows] = useState(false);

  useEffect(() => {
    if (expanded) return;
    const measure = () => {
      const el = textRef.current;
      if (el) setOverflows(el.scrollHeight > el.clientHeight);
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [children, expanded]);

  return (
    <div>
      <p
        ref={textRef}
        className={cn(
          "max-w-[65ch] whitespace-pre-line text-gray-300",
          !expanded && "max-md:line-clamp-3",
        )}
      >
        {children}
      </p>
      {overflows && (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
          className="min-h-11 text-sm font-medium text-red-400 hover:text-red-300 md:hidden"
        >
          {expanded ? "Show less" : "Show more"}
        </button>
      )}
    </div>
  );
}
