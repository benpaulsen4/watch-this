import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { TrendingCard } from "./TrendingCard";

vi.mock("./ContentCard", () => ({
  ContentCard: ({ content, onDetailsClosed, onQuickCompleted }: any) => (
    <>
      <p>{content.title}</p>
      <button onClick={onDetailsClosed}>Close dialog</button>
      <button onClick={onQuickCompleted}>Finish tick</button>
    </>
  ),
}));

describe("TrendingCard", () => {
  it.each(["Close dialog", "Finish tick"])(
    "has For You reload after %s",
    async (action) => {
      const client = new QueryClient();
      client.setQueryData(["for-you"], {});
      render(
        <QueryClientProvider client={client}>
          <TrendingCard content={{ title: "Dune" } as any} />
        </QueryClientProvider>,
      );
      expect(client.getQueryState(["for-you"])?.isInvalidated).toBe(false);

      await userEvent.click(screen.getByRole("button", { name: action }));
      expect(client.getQueryState(["for-you"])?.isInvalidated).toBe(true);
    },
  );
});
