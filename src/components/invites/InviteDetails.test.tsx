import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { OpenInvite } from "@/lib/lists/types";

import { InviteDetails } from "./InviteDetails";

const invite: OpenInvite = {
  state: "open",
  permissionLevel: "collaborator",
  listName: "Friday movie night",
  ownerUsername: "harper",
  ownerProfilePictureUrl: null,
  syncWatchStatus: false,
  itemCount: 24,
  peopleCount: 3,
  posterPaths: [],
};
const FINALE =
  "You may appear in other members' Series Finale, and they may appear in yours.";
const EDIT = "You can add and remove items.";
const VIEW = "You can see the list, but not change it.";

describe("InviteDetails", () => {
  it.each<[string, Partial<OpenInvite>, string[]]>([
    ["can edit", {}, [EDIT, FINALE]],
    ["can view", { permissionLevel: "viewer" }, [VIEW, FINALE]],
    [
      "can edit a synced list",
      { syncWatchStatus: true },
      [
        EDIT,
        "This list syncs watch status. When a member updates one of its items, everyone's status changes, including yours.",
        FINALE,
      ],
    ],
    [
      "can view a synced list",
      { permissionLevel: "viewer", syncWatchStatus: true },
      [
        VIEW,
        "This list syncs watch status. When a member who can edit updates one of its items, your status changes too.",
        FINALE,
      ],
    ],
  ])("says what joining means for someone who %s", (_who, change, terms) => {
    render(<InviteDetails invite={{ ...invite, ...change }} />);
    expect(
      screen.getAllByRole("listitem").map((item) => item.textContent),
    ).toEqual(terms);
  });

  it("counts items and people", () => {
    const { rerender } = render(<InviteDetails invite={invite} />);
    expect(screen.getByText("24 items · 3 people")).toBeInTheDocument();

    rerender(
      <InviteDetails invite={{ ...invite, itemCount: 1, peopleCount: 1 }} />,
    );
    expect(screen.getByText("1 item · 1 person")).toBeInTheDocument();
  });
});
