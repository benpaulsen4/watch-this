import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { NewInvite } from "./NewInvite";

const show = (answer: () => Response) => {
  const fetchMock = vi
    .spyOn(global, "fetch")
    .mockImplementation(async () => answer());
  const onCreated = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NewInvite listId="l1" onCreated={onCreated} />
    </QueryClientProvider>,
  );
  const sent = () =>
    JSON.parse(String(fetchMock.mock.calls.at(-1)![1]!.body)) as unknown;
  return { onCreated, sent };
};
const create = () =>
  userEvent.click(screen.getByRole("button", { name: "Create Link" }));
const invite = { id: "i1" };

describe("NewInvite", () => {
  it("makes a single-use link for editing unless told otherwise", async () => {
    const { onCreated, sent } = show(() =>
      Response.json({ invite }, { status: 201 }),
    );
    expect(screen.getByText("Single use")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Fewer people" })).toBeDisabled();

    await create();
    await waitFor(() => expect(onCreated).toHaveBeenCalledWith(invite));
    expect(sent()).toEqual({ permissionLevel: "collaborator", maxUses: 1 });
  });

  it("sends the chosen access and number of people", async () => {
    const { onCreated, sent } = show(() =>
      Response.json({ invite }, { status: 201 }),
    );
    await userEvent.click(screen.getByRole("radio", { name: /Can view/ }));
    const more = screen.getByRole("button", { name: "More people" });
    await userEvent.click(more);
    await userEvent.click(more);
    expect(screen.getByText("Stops working after 3 people")).toBeInTheDocument();

    await create();
    await waitFor(() => expect(onCreated).toHaveBeenCalled());
    expect(sent()).toEqual({ permissionLevel: "viewer", maxUses: 3 });
  });

  it("stops at 25 people", async () => {
    show(() => Response.json({ invite }));
    const more = screen.getByRole("button", { name: "More people" });
    for (let i = 1; i < 25; i++) await userEvent.click(more);
    expect(
      screen.getByRole("status", { name: "People who can join" }),
    ).toHaveTextContent("25");
    expect(more).toBeDisabled();
  });

  it("explains a failure and lets them try again", async () => {
    const { onCreated } = show(() =>
      Response.json({ error: "Something broke" }, { status: 500 }),
    );
    await create();
    expect(await screen.findByRole("alert")).toHaveTextContent("Something broke");
    expect(onCreated).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Create Link" })).toBeEnabled();
  });
});
