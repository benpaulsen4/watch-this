"use client";

import { useEffect, useRef } from "react";

import { Modal } from "@/components/ui/Modal";

interface JumpToDateProps {
  isOpen: boolean;
  onClose: () => void;
  /** After the dialog has left the page and given scrolling back. */
  onClosed: () => void;
  children: React.ReactNode;
}

export function JumpToDate({
  isOpen,
  onClose,
  onClosed,
  children,
}: JumpToDateProps) {
  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Jump to a Date" size="sm">
      <OnUnmount run={onClosed} />
      {children}
    </Modal>
  );
}

function OnUnmount({ run }: { run: () => void }) {
  const latest = useRef(run);
  useEffect(() => {
    latest.current = run;
  });
  useEffect(() => () => latest.current(), []);
  return null;
}
