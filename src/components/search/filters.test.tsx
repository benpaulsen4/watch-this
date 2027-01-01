import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { useDiscoverFilters } from "@/hooks/useDiscoverFilters";
import { NO_FILTERS } from "@/lib/discover/filters";

import { DesktopFilters } from "./DesktopFilters";
import { PhoneFilters } from "./PhoneFilters";

vi.mock("next/navigation", () => ({
  usePathname: () => "/search",
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

function Filters() {
  const { filters, setFilters } = useDiscoverFilters();
  const controls = {
    filters,
    onChange: setFilters,
    thisYear: 2027,
    services: ["Netflix", "Stan"],
  };
  return (
    <>
      <div data-testid="desktop">
        <DesktopFilters {...controls} />
      </div>
      <div data-testid="phone">
        <PhoneFilters {...controls} />
      </div>
    </>
  );
}

function open(address = "/search") {
  window.history.replaceState(null, "", address);
  render(<Filters />);
  return userEvent.setup();
}

const desktop = () => within(screen.getByTestId("desktop"));
const phone = () => within(screen.getByTestId("phone"));

describe("Discover's filters", () => {
  it("applies desktop filters at once, and keeps them in the address", async () => {
    const user = open("/search?utm=x");
    await user.click(desktop().getByRole("button", { name: "Genre" }));
    await user.click(screen.getByRole("button", { name: "Sci-Fi" }));
    await user.click(screen.getByRole("button", { name: "Mystery" }));

    expect(window.location.search).toBe("?utm=x&genre=mystery&genre=sci-fi");

    await user.click(screen.getByRole("button", { name: "Clear" }));
    expect(window.location.search).toBe("?utm=x");
  });

  it("offers Clear All once filtered, which keeps the sort", async () => {
    const user = open("/search?sort=newest");
    expect(desktop().queryByText("Clear All")).not.toBeInTheDocument();

    await user.click(desktop().getByRole("radio", { name: "Shows" }));
    await user.click(desktop().getByText("Clear All"));
    expect(window.location.search).toBe("?sort=newest");
  });

  it("drops a genre the new type does not have", async () => {
    const user = open("/search?genre=drama&genre=horror");
    await user.click(desktop().getByRole("radio", { name: "Shows" }));
    expect(window.location.search).toBe("?type=tv&genre=drama");
  });

  it("moves focus to Genre when Clear All goes", async () => {
    const user = open("/search?genre=drama");
    desktop().getByRole("button", { name: "Clear All" }).focus();
    await user.keyboard("{Enter}");

    expect(desktop().queryByText("Clear All")).not.toBeInTheDocument();
    expect(desktop().getByRole("button", { name: "Genre" })).toHaveFocus();
  });

  it("sums up three genres as the first and a count", () => {
    open("/search?genre=sci-fi&genre=thriller&genre=war");
    expect(
      desktop().getByRole("button", { name: /^Genre:\s?Sci-Fi \+2$/ }),
    ).toBeInTheDocument();
  });

  it("picks and clears when it was released", async () => {
    const user = open();
    await user.click(desktop().getByRole("button", { name: "Released" }));
    await user.click(screen.getByRole("radio", { name: "1980s" }));
    expect(window.location.search).toBe("?released=1980s");

    await user.click(screen.getByRole("button", { name: "Clear" }));
    expect(window.location.search).toBe("");
  });

  it("keeps focus in the menu after Clear, so Escape closes it", async () => {
    const user = open("/search?genre=drama");
    await user.click(desktop().getByRole("button", { name: /^Genre/ }));
    const clear = screen.getByRole("button", { name: "Clear" });
    await user.click(clear);

    // A browser drops focus from a natively disabled button. jsdom does not.
    expect(clear).not.toHaveAttribute("disabled");
    expect(clear).toHaveAttribute("aria-disabled", "true");
    expect(clear).toHaveFocus();
    await user.keyboard("{Escape}");
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
  });

  it("turns the services switch off when none are saved", () => {
    render(
      <DesktopFilters
        filters={{ ...NO_FILTERS, services: true }}
        onChange={vi.fn()}
        thisYear={2027}
        services={[]}
      />,
    );
    const toggle = screen.getByRole("switch", { name: "On My Services" });
    expect(toggle).not.toBeChecked();
    expect(toggle).toBeDisabled();
    expect(
      screen.getByRole("link", { name: "Choose Your Services" }),
    ).toHaveAttribute("href", "/profile#streaming");
  });

  describe("on a phone", () => {
    const openFilters = async (user: ReturnType<typeof userEvent.setup>) => {
      await user.click(phone().getByRole("button", { name: /^Filters/ }));
      return within(screen.getByRole("dialog"));
    };

    it("applies nothing until Show Results", async () => {
      const user = open();
      const dialog = await openFilters(user);
      await user.click(dialog.getByRole("button", { name: "Western" }));
      await user.click(dialog.getByRole("radio", { name: "1980s" }));
      expect(window.location.search).toBe("");

      await user.click(dialog.getByRole("button", { name: "Show Results" }));
      await waitFor(() =>
        expect(window.location.search).toBe("?genre=western&released=1980s"),
      );
      expect(
        phone().getByRole("button", { name: "Filters · 2" }),
      ).toBeInTheDocument();
    });

    it("discards the changes when closed", async () => {
      const user = open("/search?genre=drama");
      const dialog = await openFilters(user);
      await user.click(dialog.getByRole("button", { name: "Western" }));
      await user.click(dialog.getByRole("button", { name: "Close" }));
      await waitFor(() =>
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
      );
      expect(window.location.search).toBe("?genre=drama");

      const again = await openFilters(user);
      expect(again.getByRole("button", { name: "Western" })).toHaveAttribute(
        "aria-pressed",
        "false",
      );
      // An open dialog would go back in history during the next test.
      await user.click(again.getByRole("button", { name: "Close" }));
      await waitFor(() =>
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
      );
    });

    it("clears the copy, but not the type or sort", async () => {
      const user = open("/search?type=tv&genre=drama&services=1&sort=rated");
      const dialog = await openFilters(user);
      await user.click(dialog.getByRole("button", { name: "Clear All" }));
      await user.click(dialog.getByRole("button", { name: "Show Results" }));
      await waitFor(() =>
        expect(window.location.search).toBe("?type=tv&sort=rated"),
      );
    });

    it("removes filters one at a time, moving focus along", async () => {
      const user = open("/search?genre=drama&genre=war&services=1");
      const remove = (name: string) =>
        phone().getByRole("button", { name: `Remove ${name}` });

      await user.click(remove("Drama"));
      expect(remove("War")).toHaveFocus();
      await user.click(remove("My Services"));
      expect(phone().getByRole("button", { name: /^Filters/ })).toHaveFocus();
      expect(window.location.search).toBe("?genre=war");
    });

    it("names the saved services", async () => {
      const user = open();
      const dialog = await openFilters(user);
      expect(dialog.getByText("Netflix and Stan")).toBeInTheDocument();
    });
  });
});
