import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { PageHeader } from "@/components/ui/PageHeader";

describe("PageHeader", () => {
  it("shows the title beside a named back link", () => {
    render(
      <PageHeader
        title="Help Center"
        backLinkHref="/"
        backLinkLabel="Back to home"
      />,
    );

    expect(
      screen.getByRole("heading", { level: 1, name: "Help Center" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to home" })).toHaveAttribute(
      "href",
      "/",
    );
  });
});
