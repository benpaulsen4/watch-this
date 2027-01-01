"use client";

import { cva, type VariantProps } from "class-variance-authority";
import { ArrowLeft, type LucideIcon, X } from "lucide-react";
import React from "react";
import {
  Button as AriaButton,
  Dialog,
  Heading,
  Modal as AriaModal,
  ModalOverlay,
} from "react-aria-components";

import { useBackToClose } from "@/hooks/useBackToClose";
import { cn } from "@/lib/utils";

const modalVariants = cva(
  "relative w-full rounded-xl shadow-2xl max-h-[90vh]",
  {
    variants: {
      variant: {
        default: "border border-gray-800 bg-gray-900",
        glass: "border border-gray-700 bg-gray-900/60 backdrop-blur-md",
        outline: "border border-gray-700 bg-transparent",
      },
      size: {
        sm: "max-w-md",
        md: "max-w-lg",
        lg: "max-w-2xl",
        xl: "max-w-4xl",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "lg",
    },
  },
);

export interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Shows a back button, for a dialog with more than one view. */
  onBack?: () => void;
  title?: string;
  subtitle?: string;
  size?: VariantProps<typeof modalVariants>["size"];
  variant?: VariantProps<typeof modalVariants>["variant"];
  children: React.ReactNode;
  footer?: React.ReactNode;
  hideCloseButton?: boolean;
  isDismissable?: boolean;
  className?: string;
}

export function Modal({
  isOpen,
  onClose,
  onBack,
  title,
  subtitle,
  size = "lg",
  variant = "default",
  children,
  footer,
  hideCloseButton = false,
  isDismissable = true,
  className,
}: ModalProps) {
  useBackToClose(isOpen, onClose);
  const hasHeader = !!title || !!subtitle;
  const hasFooter = !!footer;

  // Adjust max-height when header or footer are present
  const contentMaxHeightClass =
    hasHeader || hasFooter ? "max-h-[calc(90vh-128px)]" : "max-h-[90vh]";

  return (
    <ModalOverlay
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      isDismissable={isDismissable}
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 px-[max(1rem,env(safe-area-inset-left),env(safe-area-inset-right))] data-entering:animate-fade-in data-exiting:animate-fade-out"
    >
      <AriaModal
        className={cn(
          modalVariants({ variant, size, className }),
          "data-entering:animate-panel-in data-exiting:animate-panel-out",
        )}
      >
        <Dialog aria-label={title ? undefined : "Dialog"} className="relative outline-none">
          {!hasHeader && !hideCloseButton && (
            <HeaderButton
              label="Close"
              icon={X}
              onPress={onClose}
              className="absolute top-4 right-4 z-10"
            />
          )}

          <div className="flex flex-col">
            {hasHeader && (
              <div
                className={cn(
                  "flex items-center gap-4 rounded-t-xl border-b border-gray-800 bg-gray-900/60 py-4 pr-4 pl-6",
                  onBack && "gap-3 pl-4",
                )}
              >
                {onBack && (
                  <HeaderButton label="Back" icon={ArrowLeft} onPress={onBack} />
                )}
                <div className="min-w-0 flex-1">
                  {title && (
                    <Heading
                      slot="title"
                      className="text-xl font-semibold text-gray-100"
                    >
                      {title}
                    </Heading>
                  )}
                  {subtitle && (
                    <p className="mt-1 text-sm break-words text-gray-400">
                      {subtitle}
                    </p>
                  )}
                </div>
                {!hideCloseButton && (
                  <HeaderButton label="Close" icon={X} onPress={onClose} />
                )}
              </div>
            )}

            <div className={cn("p-6 overflow-y-auto", contentMaxHeightClass)}>
              {children}
            </div>

            {hasFooter && (
              <div className="px-6 py-4 rounded-b-xl border-t border-gray-800 bg-gray-900/60">
                {footer}
              </div>
            )}
          </div>
        </Dialog>
      </AriaModal>
    </ModalOverlay>
  );
}

function HeaderButton({
  label,
  icon: Icon,
  onPress,
  className,
}: {
  label: string;
  icon: LucideIcon;
  onPress: () => void;
  className?: string;
}) {
  return (
    <AriaButton
      aria-label={label}
      onPress={onPress}
      className={cn(
        "flex h-9 w-9 flex-none items-center justify-center rounded-full bg-gray-800 text-white transition-colors outline-none hover:bg-gray-700 data-focus-visible:ring-2 data-focus-visible:ring-red-500",
        className,
      )}
    >
      <Icon aria-hidden="true" className="h-5 w-5" />
    </AriaButton>
  );
}

export default Modal;
export { modalVariants };
