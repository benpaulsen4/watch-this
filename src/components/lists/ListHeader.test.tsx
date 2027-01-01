import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRouter } from "next/navigation";
import { beforeEach,describe, expect, it, vi } from "vitest";

import ListHeader from "./ListHeader";

// Mock hooks
vi.mock("next/navigation", () => ({
  useRouter: vi.fn(),
}));

// Mock modals
vi.mock("./share/ShareListModal", () => ({
  ShareListModal: ({ isOpen, onPublicChange, onMembersChange, onLeft }: any) =>
    isOpen ? (
      <div data-testid="share-modal">
        <button onClick={() => onPublicChange(false)}>Make private</button>
        <button onClick={onMembersChange}>Someone joined</button>
        <button onClick={onLeft}>Leave</button>
      </div>
    ) : null,
}));

vi.mock("./ListSettingsModal", () => ({
  default: ({ isOpen, isOwner, onClose, onListUpdate, onListDelete }: any) =>
    isOpen ? (
      <div data-testid="settings-modal">
        {isOwner && <p>Owner controls</p>}
        <button onClick={onClose}>Close</button>
        <button onClick={() => onListUpdate({ name: "Updated Name" })}>
          Update
        </button>
        <button onClick={onListDelete}>Delete</button>
      </div>
    ) : null,
}));

/**
 * Emulates the sub-640px layout. Tailwind's `hidden` is display:none, which is
 * what drops the labels out of the accessibility tree; applying it inline is the
 * jsdom equivalent, and unlike a stylesheet it does not outlive the render.
 */
function hideLabelsBelowSmBreakpoint() {
  document
    .querySelectorAll<HTMLElement>(".hidden")
    .forEach((el) => (el.style.display = "none"));
}

describe("ListHeader", () => {
  const mockRouter = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() };

  const initialList = {
    access: "owner",
    id: "list-1",
    name: "My List",
    description: "Desc",
    listType: "mixed",
    isPublic: true,
    syncWatchStatus: true,
    ownerId: "user-1",
    ownerUsername: "me",
    ownerProfilePictureUrl: null,
    createdAt: "2023-01-01",
    updatedAt: "2023-01-01",
    itemCount: 5,
    collaborators: 2,
    posterPaths: [],
  };

  beforeEach(() => {
    vi.clearAllMocks();
    (useRouter as any).mockReturnValue(mockRouter);
  });

  it("renders list details correctly", () => {
    render(<ListHeader initialList={initialList as any} />);

    expect(screen.getByText("My List")).toBeInTheDocument();
    expect(screen.getByText("Desc")).toBeInTheDocument();
    expect(screen.getByText("Public")).toBeInTheDocument();
    expect(screen.getByText("Sync")).toBeInTheDocument();
    expect(screen.getByText("2 collaborators")).toBeInTheDocument();
    expect(screen.getByText("5 items")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Back to My Lists" }),
    ).toHaveAttribute("href", "/lists");
  });

  it("counts one collaborator and one item in the singular", () => {
    render(
      <ListHeader
        initialList={{ ...initialList, collaborators: 1, itemCount: 1 } as any}
      />,
    );

    expect(screen.getByText("1 collaborator")).toBeInTheDocument();
    expect(screen.getByText("1 item")).toBeInTheDocument();
  });

  it("shows a change to the public link straight away", async () => {
    render(<ListHeader initialList={initialList as any} />);
    await userEvent.click(screen.getByRole("button", { name: "Share" }));
    await userEvent.click(screen.getByRole("button", { name: "Make private" }));

    expect(screen.getByText("Private")).toBeInTheDocument();
    expect(mockRouter.refresh).toHaveBeenCalled();
  });

  it("counts people again after someone joins", async () => {
    const { rerender } = render(<ListHeader initialList={initialList as any} />);
    await userEvent.click(screen.getByRole("button", { name: "Share" }));
    await userEvent.click(screen.getByRole("button", { name: "Someone joined" }));
    expect(mockRouter.refresh).toHaveBeenCalled();

    rerender(
      <ListHeader initialList={{ ...initialList, collaborators: 3 } as any} />,
    );
    expect(screen.getByText("3 collaborators")).toBeInTheDocument();
  });

  it("goes to My Lists after leaving", async () => {
    render(<ListHeader initialList={initialList as any} />);
    await userEvent.click(screen.getByRole("button", { name: "Share" }));
    await userEvent.click(screen.getByRole("button", { name: "Leave" }));
    expect(mockRouter.replace).toHaveBeenCalledWith("/lists");
  });

  it("opens the Share dialog", async () => {
    const user = userEvent.setup();
    render(<ListHeader initialList={initialList as any} />);

    const shareBtn = screen.getByRole("button", { name: /share/i });
    await user.click(shareBtn);

    expect(screen.getByTestId("share-modal")).toBeInTheDocument();
  });

  it("opens settings modal on settings click", async () => {
    const user = userEvent.setup();
    render(<ListHeader initialList={initialList as any} />);

    const settingsBtn = screen.getByRole("button", { name: /settings/i });
    await user.click(settingsBtn);

    expect(screen.getByTestId("settings-modal")).toBeInTheDocument();
    expect(screen.getByText("Owner controls")).toBeInTheDocument();
  });

  it("gives someone who can only view no owner controls or Add Content", async () => {
    const user = userEvent.setup();
    render(
      <ListHeader initialList={{ ...initialList, access: "viewer" } as any} />,
    );

    await user.click(screen.getByRole("button", { name: /settings/i }));

    expect(screen.queryByText("Owner controls")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Add Content" }),
    ).not.toBeInTheDocument();
  });

  it("gives a collaborator Add Content but no owner controls", async () => {
    const user = userEvent.setup();
    render(
      <ListHeader
        initialList={{ ...initialList, access: "collaborator" } as any}
      />,
    );
    expect(
      screen.getByRole("button", { name: "Add Content" }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /settings/i }));
    expect(screen.queryByText("Owner controls")).not.toBeInTheDocument();
  });

  it("follows a change of access after a refresh", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<ListHeader initialList={initialList as any} />);
    await user.click(screen.getByRole("button", { name: /settings/i }));
    expect(screen.getByText("Owner controls")).toBeInTheDocument();

    rerender(
      <ListHeader initialList={{ ...initialList, access: "viewer" } as any} />,
    );

    expect(screen.queryByText("Owner controls")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Add Content" }),
    ).not.toBeInTheDocument();
  });

  it("navigates to search on add content click", async () => {
    const user = userEvent.setup();
    render(<ListHeader initialList={initialList as any} />);

    const addBtn = screen.getByRole("button", { name: /add content/i });
    await user.click(addBtn);

    expect(mockRouter.push).toHaveBeenCalledWith("/search");
  });

  // "Content" is hidden on a phone, so the name cannot come from the text.
  it("names the header actions when their visible labels are hidden", () => {
    render(<ListHeader initialList={initialList as any} />);
    hideLabelsBelowSmBreakpoint();

    expect(screen.getByRole("button", { name: "Share" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Settings" })).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Add Content" }),
    ).toBeInTheDocument();
  });

  it("renders archived badge when list is archived", () => {
    const archivedList = { ...initialList, isArchived: true };
    render(<ListHeader initialList={archivedList as any} />);

    expect(screen.getByText("Archived")).toBeInTheDocument();
  });

  it("handles list updates from settings modal", async () => {
    const user = userEvent.setup();
    render(<ListHeader initialList={initialList as any} />);

    // Open settings
    await user.click(screen.getByRole("button", { name: /settings/i }));

    // Trigger update
    await user.click(screen.getByRole("button", { name: /update/i }));

    expect(mockRouter.refresh).toHaveBeenCalled();
    // Name should update in UI (state change)
    expect(screen.getByText("Updated Name")).toBeInTheDocument();
  });

  it("handles list delete from settings modal", async () => {
    const user = userEvent.setup();
    render(<ListHeader initialList={initialList as any} />);

    // Open settings
    await user.click(screen.getByRole("button", { name: /settings/i }));

    // Trigger delete
    await user.click(screen.getByRole("button", { name: /delete/i }));

    expect(mockRouter.replace).toHaveBeenCalledWith("/lists");
  });
});
