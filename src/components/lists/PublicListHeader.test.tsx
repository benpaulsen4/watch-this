import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { PublicList } from "@/lib/lists/types";

import { PublicListHeader } from "./PublicListHeader";

const list: PublicList = {
  access: "anonymous",
  name: "Friday movie night",
  description: "One pick each.",
  listType: "mixed",
  itemCount: 24,
  ownerUsername: "harper",
};

describe("PublicListHeader", () => {
  it("shows the list, its owner and its size, with nothing to press", () => {
    render(<PublicListHeader list={list} />);

    expect(
      screen.getByRole("heading", { name: "Friday movie night" }),
    ).toBeInTheDocument();
    expect(screen.getByText("harper")).toBeInTheDocument();
    expect(screen.getByText("24 items")).toBeInTheDocument();
    expect(screen.getByText("One pick each.")).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("counts one item in the singular", () => {
    render(<PublicListHeader list={{ ...list, itemCount: 1 }} />);
    expect(screen.getByText("1 item")).toBeInTheDocument();
  });
});
