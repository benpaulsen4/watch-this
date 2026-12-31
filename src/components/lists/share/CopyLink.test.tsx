import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { CopyLink } from "./CopyLink";

const url = "https://watch.test/invite/tok";
const press = async (writeText: () => Promise<void>) => {
  // After setup, which installs a clipboard of its own.
  const user = userEvent.setup();
  const write = vi.fn(writeText);
  vi.spyOn(navigator.clipboard, "writeText").mockImplementation(write);
  render(<CopyLink url={url} label="Invite link" />);
  await user.click(screen.getByRole("button", { name: "Copy" }));
  return write;
};

describe("CopyLink", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("copies the link, and says so for a moment", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const write = await press(async () => undefined);

    expect(write).toHaveBeenCalledWith(url);
    expect(screen.getByRole("button", { name: "Copied" })).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(2000));
    expect(screen.getByRole("button", { name: "Copy" })).toBeInTheDocument();
  });

  it("selects the link when copying is blocked", async () => {
    await press(async () => {
      throw new Error("blocked");
    });

    const input = screen.getByRole<HTMLInputElement>("textbox", {
      name: "Invite link",
    });
    expect(input).toHaveFocus();
    expect(input.selectionEnd).toBe(url.length);
    expect(input.selectionStart).toBe(0);
    expect(screen.getByRole("button", { name: "Copy" })).toBeInTheDocument();
  });
});
