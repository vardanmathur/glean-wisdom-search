import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import type { Highlight } from "@/lib/data";

const calls = vi.hoisted(() => ({ highlights: 0 }));
const h = (id: string, text: string): Highlight => ({ id, text, bookTitle: "My Book", author: "A", tags: [] });

vi.mock("@/lib/data", async (orig) => ({
  ...(await orig<typeof import("@/lib/data")>()),
  getBookByTitle: async () => ({ id: "b1", title: "My Book", author: "A", description: "" }),
  getHighlightsByBook: async () => {
    calls.highlights++;
    return [h("1", "short river"), h("2", "a much longer line about the river and the sea"), h("3", "habits")];
  },
}));
vi.mock("@/context/AuthContext", () => ({ useAuth: () => ({ user: null }) }));
vi.mock("@/hooks/useIsAdmin", () => ({ useIsAdmin: () => ({ isAdmin: false, loading: false }) }));
vi.mock("@/hooks/useAllTags", () => ({ useAllTags: () => [] }));
vi.mock("@/hooks/useHighlightSaves", () => ({ useHighlightSaveCounts: () => ({ data: new Map() }) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: vi.fn(), functions: { invoke: vi.fn() } } }));
vi.mock("@/components/HighlightCard", () => ({ default: ({ highlight }: { highlight: Highlight }) => <div>card {highlight.id}</div> }));
vi.mock("@/components/BookCover", () => ({ default: () => null }));
vi.mock("@/components/studio/AddHighlightModal", () => ({ default: () => null }));

import BookDetail from "./BookDetail";

const show = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={["/book/My%20Book"]}>
        <Routes>
          <Route path="/book/:title" element={<BookDetail />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
const cards = () => screen.queryAllByText(/^card /).map((c) => c.textContent);
const box = () => screen.getByLabelText("Search quotes in this book") as HTMLInputElement;
const type = (value: string) => fireEvent.change(box(), { target: { value } });

describe("search within a book", () => {
  it("filters after a short pause, shows N of M, handles no match, and clears with the X", async () => {
    calls.highlights = 0;
    show();
    await screen.findByText("card 1");
    expect(screen.getByText("Highlights (3)")).toBeTruthy();
    expect(screen.queryByLabelText("Clear search")).toBeNull();

    type("  RIVER ");
    expect(cards()).toHaveLength(3); // not yet: debounced
    await waitFor(() => expect(cards()).toEqual(["card 1", "card 2"]));
    expect(screen.getByText("Highlights (2 of 3)")).toBeTruthy();

    type("river zebra");
    expect(await screen.findByText("No highlights match")).toBeTruthy();
    expect(screen.getByText("Highlights (0 of 3)")).toBeTruthy();

    fireEvent.click(screen.getByLabelText("Clear search"));
    expect(box().value).toBe("");
    expect(cards()).toHaveLength(3); // at once, no wait
    expect(screen.getByText("Highlights (3)")).toBeTruthy();
    expect(screen.queryByText("No highlights match")).toBeNull();
    expect(calls.highlights).toBe(1); // searching never refetches
  });
});
