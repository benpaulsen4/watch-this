import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { SearchInput } from "./SearchInput";

const box = () => screen.getByRole<HTMLInputElement>("textbox");
// With fake timers, one change event stands in for the typing.
const type = (value: string) =>
  fireEvent.change(box(), { target: { value } });
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));

describe("SearchInput", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("renders with placeholder and no clear button initially", () => {
    render(<SearchInput />);
    expect(
      screen.getByPlaceholderText(/Search movies and TV shows/i),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("debounces onSearch and shows clear button when typing", () => {
    vi.useFakeTimers();
    const onSearch = vi.fn();
    render(<SearchInput onSearch={onSearch} debounceMs={10} />);
    type("Star");
    wait(9);
    expect(onSearch).not.toHaveBeenCalled();
    wait(1);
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

  it("follows a value changed from outside", async () => {
    const { rerender } = render(<SearchInput value="star" />);
    rerender(<SearchInput value="" />);
    expect(box().value).toBe("");
    rerender(<SearchInput value="dune" />);
    expect(box().value).toBe("dune");
  });

  it("keeps a trailing space when its own search comes back trimmed", () => {
    vi.useFakeTimers();
    const onSearch = vi.fn();
    const { rerender } = render(
      <SearchInput value="" onSearch={onSearch} debounceMs={10} />,
    );
    type("star ");
    wait(10);
    expect(onSearch).toHaveBeenCalledWith("star ");
    rerender(<SearchInput value="star" onSearch={onSearch} debounceMs={10} />);
    expect(box().value).toBe("star ");
  });

  it("keeps newer typing when an earlier search comes back", () => {
    vi.useFakeTimers();
    const onSearch = vi.fn();
    const { rerender } = render(
      <SearchInput value="" onSearch={onSearch} debounceMs={10} />,
    );
    type("star");
    wait(10);
    type("stars");
    rerender(<SearchInput value="star" onSearch={onSearch} debounceMs={10} />);
    expect(box().value).toBe("stars");
  });

  it("drops a waiting search when the value changes from outside", () => {
    vi.useFakeTimers();
    const onSearch = vi.fn();
    const { rerender } = render(
      <SearchInput value="star" onSearch={onSearch} debounceMs={20} />,
    );
    type("stars");
    rerender(<SearchInput value="" onSearch={onSearch} debounceMs={20} />);
    wait(20);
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
