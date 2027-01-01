"use client";

import { useMutation } from "@tanstack/react-query";

import { Switch } from "@/components/ui/Switch";
import { api, errorMessage } from "@/lib/api/client";
import { updateList } from "@/lib/lists/contract";

import { CopyLink } from "./CopyLink";

const publicUrl = (listId: string) =>
  `${window.location.origin}/lists/${listId}`;

/** Held by the dialog, so changing view does not forget a save in progress. */
export function usePublicLink(
  listId: string,
  onChange: (isPublic: boolean) => void,
) {
  return useMutation({
    mutationFn: (next: boolean) =>
      api(updateList, { params: { id: listId }, body: { isPublic: next } }),
    onSuccess: ({ list }) => onChange(list.isPublic),
  });
}

interface PublicLinkProps {
  listId: string;
  isPublic: boolean;
  save: ReturnType<typeof usePublicLink>;
}

/** The owner's switch. It saves at once, and shows the link while it is on. */
export function PublicLink({ listId, isPublic, save }: PublicLinkProps) {
  const shown = save.isPending ? save.variables : isPublic;

  return (
    <section className="flex flex-col gap-3 border-t border-gray-800 pt-6">
      <Switch
        label="Public Link"
        isSelected={shown}
        isDisabled={save.isPending}
        onChange={(next) => save.mutate(next)}
        helperText="Anyone with the link can view the list without an account."
      />
      {save.isError && (
        <p role="alert" className="text-sm text-red-400">
          {errorMessage(save.error, "Failed to save the public link")}
        </p>
      )}
      {isPublic && shown && (
        <CopyLink url={publicUrl(listId)} label="Public link" />
      )}
    </section>
  );
}

/** What members see of a public list's link. */
export function PublicLinkForMember({ listId }: { listId: string }) {
  return (
    <section className="flex flex-col gap-3 border-t border-gray-800 pt-6">
      <h3 className="text-sm font-medium text-gray-200">Public Link</h3>
      <CopyLink url={publicUrl(listId)} label="Public link" />
    </section>
  );
}
