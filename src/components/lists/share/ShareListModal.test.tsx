import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ListInvite, MemberList } from "@/lib/lists/types";

import { ShareListModal } from "./ShareListModal";

const auth = vi.hoisted(() => ({ user: { id: "u-harper" } }));
vi.mock("@/components/providers/AuthProvider", () => ({
  useUser: () => auth.user,
}));

const list: MemberList = {
  access: "owner",
  id: "l1",
  name: "Friday movie night",
  description: null,
  listType: "mixed",
  isPublic: false,
  isArchived: false,
  syncWatchStatus: false,
  ownerId: "u-harper",
  ownerUsername: "harper",
  ownerProfilePictureUrl: null,
  createdAt: "2026-01-01",
  updatedAt: "2026-01-01",
  itemCount: 3,
  collaborators: 1,
};

const mika = {
  id: "c1",
  userId: "u-mika",
  username: "mika",
  profilePictureUrl: null,
  permissionLevel: "collaborator",
  createdAt: "2026-01-01",
};
const invite: ListInvite = {
  id: "i1",
  url: "https://watch.test/invite/tok",
  permissionLevel: "collaborator",
  maxUses: 5,
  uses: 2,
  expiresAt: "2027-01-06T12:00:00.000Z",
};

type Answer = () => Response | Promise<Response>;
let answers: Record<string, Answer>;
let calls: { request: string; body: unknown }[];
const json = (body: unknown, status = 200) => () =>
  Response.json(body, { status });
const sent = (request: string) => calls.filter((c) => c.request === request);

const MEMBERS = "GET /api/lists/l1/collaborators";
const INVITES = "GET /api/lists/l1/invites";
const ONE_MEMBER = "/api/lists/l1/collaborators/u-mika";

beforeEach(() => {
  auth.user = { id: "u-harper" };
  calls = [];
  answers = {
    [MEMBERS]: json({ collaborators: [mika] }),
    [INVITES]: json({ invites: [] }),
  };
  vi.spyOn(global, "fetch").mockImplementation(async (input, init) => {
    const request = `${init?.method ?? "GET"} ${String(input)}`;
    calls.push({
      request,
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    });
    const answer = answers[request];
    if (!answer) throw new Error(`Unexpected request: ${request}`);
    return answer();
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function show(changes: Partial<MemberList> = {}) {
  const handlers = {
    onClose: vi.fn(),
    onPublicChange: vi.fn(),
    onMembersChange: vi.fn(),
    onLeft: vi.fn(),
  };
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const ui = (isOpen: boolean) => (
    <QueryClientProvider client={client}>
      <ShareListModal isOpen={isOpen} list={{ ...list, ...changes }} {...handlers} />
    </QueryClientProvider>
  );
  const { rerender } = render(ui(true));
  return { ...handlers, setOpen: (open: boolean) => rerender(ui(open)) };
}

const asMember = (changes: Partial<MemberList> = {}) => {
  auth.user = { id: "u-mika" };
  return show({ access: "collaborator", ...changes });
};
/** An answer that waits to be let go. */
const held = (answer: Answer) => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  return { answer: () => gate.then(answer), release: () => release() };
};
const row = async (name: string) =>
  (await screen.findByText(name)).closest("li")!;
const pick = async (trigger: string | RegExp, option: string) => {
  await userEvent.click(await screen.findByRole("button", { name: trigger }));
  await userEvent.click(await screen.findByRole("option", { name: option }));
};

describe("ShareListModal for the owner", () => {
  it("lists who has access, with controls for everyone but the owner", async () => {
    show();
    expect(
      screen.getByRole("dialog", { name: "Share List" }),
    ).toBeInTheDocument();
    expect(await row("harper")).toHaveTextContent("harperYouOwner");
    expect(within(await row("mika")).getByRole("button")).toHaveTextContent(
      "Can edit",
    );
    expect(screen.queryByText("Active Invite Links")).toBeNull();
    expect(screen.queryByRole("button", { name: "Leave List" })).toBeNull();
  });

  it("adds someone by username", async () => {
    answers["POST /api/lists/l1/collaborators"] = json({ message: "" });
    const { onMembersChange } = show();
    const input = screen.getByRole("textbox", { name: "Username" });
    await pick(/^Access$|Access Can|Can edit Access/, "Can view");
    await userEvent.type(input, " theo {Enter}");

    await waitFor(() => expect(input).toHaveValue(""));
    expect(sent("POST /api/lists/l1/collaborators")[0]!.body).toEqual({
      username: "theo",
      permissionLevel: "viewer",
    });
    await waitFor(() => expect(sent(MEMBERS)).toHaveLength(2));
    expect(onMembersChange).toHaveBeenCalled();
  });

  it("keeps a name typed while the last one was being added", async () => {
    let finish!: () => void;
    answers["POST /api/lists/l1/collaborators"] = () =>
      new Promise<Response>((resolve) => {
        finish = () => resolve(Response.json({ message: "" }));
      });
    show();
    const input = screen.getByRole("textbox", { name: "Username" });
    await userEvent.type(input, "theo{Enter}");
    await userEvent.clear(input);
    await userEvent.type(input, "june");
    finish();
    await waitFor(() => expect(sent(MEMBERS)).toHaveLength(2));
    expect(input).toHaveValue("june");
  });

  it("says who could not be added after they start on the next name", async () => {
    const add = held(json({ error: "Invalid target user" }, 400));
    answers["POST /api/lists/l1/collaborators"] = add.answer;
    show();
    const input = screen.getByRole("textbox", { name: "Username" });
    await userEvent.type(input, "theo{Enter}");
    await userEvent.clear(input);
    await userEvent.type(input, "june");
    add.release();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn't add theo: Invalid target user",
    );
    expect(input).toHaveValue("june");
  });

  it("says why someone could not be added, until the next try", async () => {
    answers["POST /api/lists/l1/collaborators"] = json(
      { error: "Invalid target user", code: "invalidUser" },
      400,
    );
    show();
    const input = screen.getByRole("textbox", { name: "Username" });
    await userEvent.type(input, "nobody{Enter}");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Invalid target user",
    );
    expect(input).toHaveValue("nobody");
    answers["POST /api/lists/l1/collaborators"] = json({ message: "" });
    await userEvent.type(input, "{Enter}");
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  });

  it("changes what someone can do", async () => {
    answers[`PUT ${ONE_MEMBER}`] = json({ message: "" });
    show();
    await pick(/Access for mika/, "Can view");
    await waitFor(() =>
      expect(sent(`PUT ${ONE_MEMBER}`)[0]?.body).toEqual({
        permissionLevel: "viewer",
      }),
    );
  });

  it.each([
    ["removes them", 200, { message: "" }],
    ["finds they already left", 404, { error: "Gone", code: "notFound" }],
  ])("asks, then %s", async (_how, status, body) => {
    answers[`DELETE ${ONE_MEMBER}`] = json(body, status);
    const ask = vi.spyOn(window, "confirm").mockReturnValue(true);
    const { onMembersChange } = show();
    await row("mika");
    answers[MEMBERS] = json({ collaborators: [] });
    await pick(/Access for mika/, "Remove");

    expect(ask).toHaveBeenCalledWith("Remove mika from this list?");
    await waitFor(() => expect(screen.queryByText("mika")).toBeNull());
    expect(onMembersChange).toHaveBeenCalled();
    expect(screen.queryByRole("alert")).toBeNull();
    // Their row is gone, and the menu that had focus with it.
    expect(
      screen.getByRole("region", { name: "People with Access" }),
    ).toHaveFocus();
  });

  it("removes nobody if they change their mind", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(false);
    show();
    await pick(/Access for mika/, "Remove");
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(sent(`DELETE ${ONE_MEMBER}`)).toHaveLength(0);
  });

  it("warns that active links could bring someone back", async () => {
    answers[INVITES] = json({ invites: [invite] });
    const ask = vi.spyOn(window, "confirm").mockReturnValue(false);
    show();
    await screen.findByText("Active Invite Links");
    await pick(/Access for mika/, "Remove");
    expect(ask).toHaveBeenCalledWith(
      "Remove mika from this list? Any active invite links still work, so revoke those they could use to come back.",
    );
  });

  it("gives the same warning when the links could not be loaded", async () => {
    answers[INVITES] = json({ error: "Something broke" }, 500);
    const ask = vi.spyOn(window, "confirm").mockReturnValue(false);
    show();
    await screen.findByRole("alert");
    await pick(/Access for mika/, "Remove");
    expect(ask).toHaveBeenCalledWith(
      "Remove mika from this list? Any active invite links still work, so revoke those they could use to come back.",
    );
  });

  it("leaves someone typing where they are when a removal finishes", async () => {
    let finish!: () => void;
    answers[`DELETE ${ONE_MEMBER}`] = () =>
      new Promise<Response>((resolve) => {
        finish = () => resolve(Response.json({ message: "" }));
      });
    vi.spyOn(window, "confirm").mockReturnValue(true);
    show();
    await pick(/Access for mika/, "Remove");
    const input = screen.getByRole("textbox", { name: "Username" });
    await userEvent.type(input, "theo");
    answers[MEMBERS] = json({ collaborators: [] });
    finish();
    await waitFor(() => expect(screen.queryByText("mika")).toBeNull());
    expect(input).toHaveFocus();
  });

  it("leaves another person's open menu alone when a removal finishes", async () => {
    const theo = { ...mika, id: "c2", userId: "u-theo", username: "theo" };
    answers[MEMBERS] = json({ collaborators: [mika, theo] });
    const removal = held(json({ message: "" }));
    answers[`DELETE ${ONE_MEMBER}`] = removal.answer;
    vi.spyOn(window, "confirm").mockReturnValue(true);
    show();
    await pick(/Access for mika/, "Remove");
    await userEvent.click(
      await screen.findByRole("button", { name: /Access for theo/ }),
    );
    answers[MEMBERS] = json({ collaborators: [theo] });
    removal.release();
    await waitFor(() => expect(screen.queryByText("mika")).toBeNull());
    expect(screen.getByRole("option", { name: "Remove" })).toBeInTheDocument();
  });

  it("removes someone once, and says it is happening", async () => {
    answers[`DELETE ${ONE_MEMBER}`] = held(json({ message: "" })).answer;
    const ask = vi.spyOn(window, "confirm").mockReturnValue(true);
    show();
    await pick(/Access for mika/, "Remove");
    expect(await row("mika")).toHaveTextContent("Removing…");
    await pick(/Access for mika/, "Remove");
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it("sends two changes to one person in order", async () => {
    const first = held(json({ message: "" }));
    answers[`PUT ${ONE_MEMBER}`] = first.answer;
    show();
    await pick(/Access for mika/, "Can view");
    await pick(/Access for mika/, "Can edit");
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(sent(`PUT ${ONE_MEMBER}`)).toHaveLength(1);

    first.release();
    await waitFor(() => expect(sent(`PUT ${ONE_MEMBER}`)).toHaveLength(2));
    expect(sent(`PUT ${ONE_MEMBER}`)[1]!.body).toEqual({
      permissionLevel: "collaborator",
    });
  });

  it("takes a second change while the first is being saved", async () => {
    const theo = { ...mika, id: "c2", userId: "u-theo", username: "theo" };
    answers[MEMBERS] = json({ collaborators: [mika, theo] });
    answers[`PUT ${ONE_MEMBER}`] = () => new Promise<Response>(() => undefined);
    answers["PUT /api/lists/l1/collaborators/u-theo"] = json({ message: "" });
    show();
    await pick(/Access for mika/, "Can view");
    await pick(/Access for theo/, "Can view");
    await waitFor(() =>
      expect(sent("PUT /api/lists/l1/collaborators/u-theo")).toHaveLength(1),
    );
  });

  it("keeps focus on the menu while someone's access is changing", async () => {
    answers[`PUT ${ONE_MEMBER}`] = () => new Promise<Response>(() => undefined);
    show();
    await pick(/Access for mika/, "Can view");
    // Hidden from the page while the options are open.
    const menu = await screen.findByRole("button", { name: /Access for mika/ });
    await waitFor(() => expect(menu).toHaveFocus());
    expect(menu).toHaveTextContent("Can view");
  });

  it("explains a change that failed", async () => {
    answers[`PUT ${ONE_MEMBER}`] = json({ error: "Something broke" }, 500);
    show();
    await pick(/Access for mika/, "Can view");
    expect(await screen.findByRole("alert")).toHaveTextContent("Something broke");
    expect(within(await row("mika")).getByRole("button")).toHaveTextContent(
      "Can edit",
    );
  });

  it("says when the people could not be loaded", async () => {
    answers[MEMBERS] = json({ error: "Something broke" }, 500);
    show();
    expect(await screen.findByRole("alert")).toHaveTextContent("Something broke");
  });

  it.each([
    [2, 1],
    [1, 0],
  ])(
    "tells the page on closing when it had 1 person and now has %i",
    async (now, times) => {
      const theo = { ...mika, id: "c2", userId: "u-theo", username: "theo" };
      answers[MEMBERS] = json({ collaborators: [mika, theo].slice(0, now) });
      const { onClose, onMembersChange } = show();
      await row("mika");
      await userEvent.click(screen.getByRole("button", { name: "Close" }));
      expect(onClose).toHaveBeenCalled();
      expect(onMembersChange).toHaveBeenCalledTimes(times);
    },
  );
});

describe("ShareListModal invite links", () => {
  it("shows only links with places left", async () => {
    answers[INVITES] = json({
      invites: [invite, { ...invite, id: "i2", maxUses: 1, uses: 1 }],
    });
    show();
    expect(await screen.findByText("2 of 5 joined")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Show" })).toHaveLength(1);
  });

  it("makes a link, shows it, and lists it on going back", async () => {
    const created = { ...invite, maxUses: 1, uses: 0 };
    answers["POST /api/lists/l1/invites"] = () => {
      answers[INVITES] = json({ invites: [created] });
      return Response.json({ invite: created }, { status: 201 });
    };
    show();
    await userEvent.click(
      screen.getByRole("button", { name: /Create an Invite Link/ }),
    );
    expect(
      screen.getByRole("group", { name: "New Invite Link" }),
    ).toHaveFocus();
    await userEvent.click(screen.getByRole("button", { name: "Create Link" }));

    expect(
      await screen.findByRole("textbox", { name: "Invite link" }),
    ).toHaveValue(invite.url);
    expect(
      screen.getByText("Friday movie night · Can edit"),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByText("Not used yet")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Show" })).toBeInTheDocument();
  });

  it("notices someone joining while the link is showing", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    answers[INVITES] = json({ invites: [invite] });
    show();
    await user.click(await screen.findByRole("button", { name: "Show" }));
    expect(screen.getByRole("status")).toHaveTextContent("2 of 5 joined");

    answers[INVITES] = json({ invites: [{ ...invite, uses: 3 }] });
    await act(() => vi.advanceTimersByTimeAsync(5000));
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("3 of 5 joined"),
    );
  });

  it("returns to the main view, without the link, once revoked", async () => {
    answers[INVITES] = json({ invites: [invite] });
    answers["DELETE /api/lists/l1/invites/i1"] = () => {
      answers[INVITES] = json({ invites: [] });
      return Response.json({ message: "" });
    };
    show();
    await userEvent.click(await screen.findByRole("button", { name: "Show" }));
    await userEvent.click(screen.getByRole("button", { name: "Revoke Link" }));

    expect(await screen.findByText("People with Access")).toBeInTheDocument();
    expect(screen.queryByText("Active Invite Links")).toBeNull();
  });

  it.each(["revoked here", "gone from the server"])(
    "stops checking for joins once the link is %s",
    async (how) => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      answers[INVITES] = json({ invites: [invite] });
      answers["DELETE /api/lists/l1/invites/i1"] = json({ message: "" });
      show();
      await user.click(await screen.findByRole("button", { name: "Show" }));
      answers[INVITES] = json({ invites: [] });
      if (how === "revoked here") {
        await user.click(screen.getByRole("button", { name: "Revoke Link" }));
      } else {
        await act(() => vi.advanceTimersByTimeAsync(5000));
      }
      await screen.findByText("People with Access");

      const before = calls.length;
      await act(() => vi.advanceTimersByTimeAsync(20_000));
      expect(calls).toHaveLength(before);
    },
  );

  it("shows every link after making one when the first load failed", async () => {
    answers[INVITES] = json({ error: "Something broke" }, 500);
    const created = { ...invite, id: "i2", uses: 0 };
    answers["POST /api/lists/l1/invites"] = json({ invite: created }, 201);
    show();
    await screen.findByRole("alert");
    answers[INVITES] = json({ invites: [invite, created] });
    await userEvent.click(
      screen.getByRole("button", { name: /Create an Invite Link/ }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Create Link" }));
    await screen.findByRole("textbox", { name: "Invite link" });
    await userEvent.click(screen.getByRole("button", { name: "Back" }));
    await waitFor(() =>
      expect(screen.getAllByRole("button", { name: "Show" })).toHaveLength(2),
    );
    expect(
      screen.getAllByRole("button", { name: "Show" })[0],
    ).toHaveAccessibleDescription(/2 of 5 joined.*Can edit/);
  });

  it("stays on the main view if they went back before the link was made", async () => {
    let finish!: () => void;
    answers["POST /api/lists/l1/invites"] = () =>
      new Promise<Response>((resolve) => {
        finish = () => resolve(Response.json({ invite }, { status: 201 }));
      });
    show();
    await userEvent.click(
      screen.getByRole("button", { name: /Create an Invite Link/ }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Create Link" }));
    await userEvent.click(screen.getByRole("button", { name: "Back" }));
    answers[INVITES] = json({ invites: [invite] });
    finish();
    expect(await screen.findByRole("button", { name: "Show" })).toBeInTheDocument();
    expect(screen.getByText("People with Access")).toBeInTheDocument();
  });

  it("starts from the main view each time it opens", async () => {
    const { setOpen } = show();
    await userEvent.click(
      screen.getByRole("button", { name: /Create an Invite Link/ }),
    );
    setOpen(false);
    setOpen(true);
    expect(
      await screen.findByRole("dialog", { name: "Share List" }),
    ).toBeInTheDocument();
  });
});

describe("ShareListModal public link", () => {
  it("saves the switch at once, and nothing else about the list", async () => {
    answers["PUT /api/lists/l1"] = json({ list: { isPublic: true } });
    const { onPublicChange } = show();
    expect(screen.queryByRole("textbox", { name: "Public link" })).toBeNull();
    await userEvent.click(screen.getByRole("switch", { name: "Public Link" }));

    await waitFor(() => expect(onPublicChange).toHaveBeenCalledWith(true));
    expect(sent("PUT /api/lists/l1")[0]!.body).toEqual({ isPublic: true });
  });

  it("goes back if saving fails", async () => {
    answers["PUT /api/lists/l1"] = json({ error: "Something broke" }, 500);
    const { onPublicChange } = show({ isPublic: true });
    const control = screen.getByRole("switch", { name: "Public Link" });
    await userEvent.click(control);

    expect(await screen.findByRole("alert")).toHaveTextContent("Something broke");
    expect(control).toBeChecked();
    expect(onPublicChange).not.toHaveBeenCalled();
  });

  it("forgets a failed save once closed", async () => {
    answers["PUT /api/lists/l1"] = json({ error: "Something broke" }, 500);
    const { setOpen } = show();
    await userEvent.click(screen.getByRole("switch", { name: "Public Link" }));
    await screen.findByRole("alert");
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    setOpen(false);
    setOpen(true);
    await row("mika");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("remembers a save in progress when the view changes", async () => {
    answers["PUT /api/lists/l1"] = () => new Promise<Response>(() => undefined);
    show();
    await userEvent.click(screen.getByRole("switch", { name: "Public Link" }));
    await userEvent.click(
      screen.getByRole("button", { name: /Create an Invite Link/ }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Back" }));
    const control = screen.getByRole("switch", { name: "Public Link" });
    expect(control).toBeChecked();
    expect(control).toBeDisabled();
  });

  it("shows the link while it is on", () => {
    show({ isPublic: true });
    expect(screen.getByRole("textbox", { name: "Public link" })).toHaveValue(
      `${window.location.origin}/lists/l1`,
    );
  });
});

describe("ShareListModal for a member", () => {
  it("shows who has access and no controls", async () => {
    asMember();
    expect(await row("mika")).toHaveTextContent("mikaYouCan edit");
    expect(within(await row("mika")).queryByRole("button")).toBeNull();
    expect(
      screen.getByText("Only harper can invite people."),
    ).toBeInTheDocument();
    expect(screen.queryByText("Invite People")).toBeNull();
    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.queryByText("Public Link")).toBeNull();
    expect(sent(INVITES)).toHaveLength(0);
  });

  it("can copy the link of a public list", () => {
    asMember({ isPublic: true });
    expect(
      screen.getByRole("textbox", { name: "Public link" }),
    ).toBeInTheDocument();
  });

  it.each([
    ["leaves", 200, { message: "" }],
    ["was already removed", 404, { error: "Gone", code: "notFound" }],
  ])("goes to their lists when someone %s", async (_how, status, body) => {
    answers[`DELETE ${ONE_MEMBER}`] = json(body, status);
    const ask = vi.spyOn(window, "confirm").mockReturnValue(true);
    const { onLeft } = asMember();
    await userEvent.click(screen.getByRole("button", { name: "Leave List" }));
    expect(ask).toHaveBeenCalledWith('Leave "Friday movie night"?');
    await waitFor(() => expect(onLeft).toHaveBeenCalled());
    expect(screen.queryByRole("alert")).toBeNull();
    // Until the next page shows.
    expect(screen.queryByRole("button", { name: "Leave List" })).toBeNull();
  });

  it("stays if they change their mind", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(false);
    const { onLeft } = asMember();
    await userEvent.click(screen.getByRole("button", { name: "Leave List" }));
    expect(onLeft).not.toHaveBeenCalled();
    expect(sent(`DELETE ${ONE_MEMBER}`)).toHaveLength(0);
  });

  it("explains a failure to leave", async () => {
    answers[`DELETE ${ONE_MEMBER}`] = json({ error: "Something broke" }, 500);
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const { onLeft } = asMember();
    await userEvent.click(screen.getByRole("button", { name: "Leave List" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Something broke");
    expect(onLeft).not.toHaveBeenCalled();
  });
});
