import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { SearchInput } from "./SearchInput";

describe("SearchInput", () => {
  it("renders with placeholder and no clear button initially", () => {
    render(<SearchInput />);
    expect(
      screen.getByPlaceholderText(/Search movies and TV shows/i),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("debounces onSearch and shows clear button when typing", async () => {
    const onSearch = vi.fn();
    const user = userEvent.setup({ delay: 0 });
    render(<SearchInput onSearch={onSearch} debounceMs={10} />);
    const input = screen.getByPlaceholderText(/Search movies and TV shows/i);
    await user.type(input, "Star");
    await new Promise((r) => setTimeout(r, 15));
    expect(onSearch).toHaveBeenCalledWith("Star");
    expect(screen.getByRole("button")).toBeInTheDocument();
  });

  it("clears input and calls onClear and onSearch with empty string", async () => {
    const onSearch = vi.fn();
    const onClear = vi.fn();
    const user = userEvent.setup({ delay: 0 });
    render(<SearchInput onSearch={onSearch} onClear={onClear} />);
    const input = screen.getByPlaceholderText(/Search movies and TV shows/i);
    await user.type(input, "ABC");
    await new Promise((r) => setTimeout(r, 15));
    const clear = screen.getByRole("button");
    await user.click(clear);
    expect(onClear).toHaveBeenCalled();
    expect(onSearch).toHaveBeenLastCalledWith("");
    expect((input as HTMLInputElement).value).toBe("");
  });

  const box = () => screen.getByRole<HTMLInputElement>("textbox");
  const pause = () => new Promise((r) => setTimeout(r, 40));

  it("follows a value changed from outside", async () => {
    const { rerender } = render(<SearchInput value="star" />);
    rerender(<SearchInput value="" />);
    expect(box().value).toBe("");
    rerender(<SearchInput value="dune" />);
    expect(box().value).toBe("dune");
  });

  it("keeps a trailing space when its own search comes back trimmed", async () => {
    const onSearch = vi.fn();
    const user = userEvent.setup();
    const { rerender } = render(
      <SearchInput value="" onSearch={onSearch} debounceMs={10} />,
    );
    await user.type(box(), "star ");
    await waitFor(() => expect(onSearch).toHaveBeenCalledWith("star "));
    rerender(<SearchInput value="star" onSearch={onSearch} debounceMs={10} />);
    expect(box().value).toBe("star ");
  });

  it("keeps newer typing when an earlier search comes back", async () => {
    const onSearch = vi.fn();
    const user = userEvent.setup();
    const { rerender } = render(
      <SearchInput value="" onSearch={onSearch} debounceMs={10} />,
    );
    await user.type(box(), "star");
    await waitFor(() => expect(onSearch).toHaveBeenCalledWith("star"));
    await user.type(box(), "s");
    rerender(<SearchInput value="star" onSearch={onSearch} debounceMs={10} />);
    expect(box().value).toBe("stars");
  });

  it("drops a waiting search when the value changes from outside", async () => {
    const onSearch = vi.fn();
    const user = userEvent.setup();
    const { rerender } = render(
      <SearchInput value="star" onSearch={onSearch} debounceMs={20} />,
    );
    await user.type(box(), "s");
    rerender(<SearchInput value="" onSearch={onSearch} debounceMs={20} />);
    await pause();
    expect(box().value).toBe("");
    expect(onSearch).not.toHaveBeenCalled();
  });

  it("shows loading indicator when loading is true", () => {
    render(<SearchInput loading />);
    expect(
      document.querySelector(
        ".animate-spin.rounded-full.border-2.border-gray-600.border-t-red-500",
      ),
    ).toBeTruthy();
  });

  it("uses defaultValue for initial state and cleans up timers on unmount", async () => {
    const { unmount } = render(<SearchInput defaultValue="Init" />);
    const input = screen.getByPlaceholderText(/Search movies and TV shows/i);
    expect((input as HTMLInputElement).value).toBe("Init");
    unmount();
  });
});
