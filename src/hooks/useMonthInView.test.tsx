import { act, render, screen } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useMonthInView } from "./useMonthInView";

describe("useMonthInView", () => {
  // Each section is 1000px tall, in a viewport whose line is at 200px.
  let scrolled = 0;

  beforeEach(() => {
    scrolled = 0;
    vi.stubGlobal("innerHeight", 800);
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
      function (this: Element) {
        const index = [...this.parentElement!.children].indexOf(this);
        return { top: index * 1000 - scrolled } as DOMRect;
      },
    );
  });
  afterEach(() => {
    Reflect.deleteProperty(document.documentElement, "scrollHeight");
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  function Reader({ months }: { months: string[] }) {
    const ref = useRef<HTMLDivElement>(null);
    const month = useMonthInView(ref);
    return (
      <>
        <output>{month ?? "none"}</output>
        <div ref={ref}>
          {months.map((m) => (
            <section key={m} data-month={m} />
          ))}
        </div>
      </>
    );
  }

  const reported = () => screen.getByRole("status").textContent;
  const scrollTo = (top: number, event = "scroll") =>
    act(() => {
      scrolled = top;
      window.dispatchEvent(new Event(event));
    });
  const months = ["2027-01", "2027-02", "2027-03"];

  it("gives the first section at the top of the page", () => {
    render(<Reader months={months} />);
    expect(reported()).toBe("2027-01");
  });

  it("is null with no sections", () => {
    render(<Reader months={[]} />);
    expect(reported()).toBe("none");
  });

  it("follows scrolling down and back, and resizing", () => {
    render(<Reader months={months} />);
    scrollTo(799);
    expect(reported()).toBe("2027-01");
    scrollTo(800);
    expect(reported()).toBe("2027-02");
    // Between tops, where no section starts near the line.
    scrollTo(1500);
    expect(reported()).toBe("2027-02");
    scrollTo(0);
    expect(reported()).toBe("2027-01");
    scrollTo(1800, "resize");
    expect(reported()).toBe("2027-03");
  });

  it("moves off a section that is removed", () => {
    const { rerender } = render(<Reader months={months} />);
    scrollTo(800);
    expect(reported()).toBe("2027-02");
    rerender(<Reader months={["2027-01"]} />);
    expect(reported()).toBe("2027-01");
  });

  // The third section starts 400px down the viewport at the very end of this
  // page, so it never reaches the line.
  const pageHeight = (height: number) =>
    Object.defineProperty(document.documentElement, "scrollHeight", {
      configurable: true,
      value: height,
    });
  const scrollPageTo = (top: number) => {
    vi.stubGlobal("scrollY", top);
    scrollTo(top);
  };

  it("gives a short last section once the page is scrolled to its end", () => {
    pageHeight(2400);
    render(<Reader months={months} />);
    scrollPageTo(1597);
    expect(reported()).toBe("2027-02");
    scrollPageTo(1598);
    expect(reported()).toBe("2027-03");
    scrollPageTo(1500);
    expect(reported()).toBe("2027-02");
  });

  it("gives the first section on a page that cannot scroll", () => {
    pageHeight(800);
    render(<Reader months={months} />);
    expect(reported()).toBe("2027-01");
  });
});
