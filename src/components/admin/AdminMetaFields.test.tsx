import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AdminMeta } from "@/lib/adminMeta";
import type { Highlight } from "@/lib/data";

const state = vi.hoisted(() => ({
  isAdmin: true,
  load: null as unknown as () => Promise<AdminMeta>,
  saved: [] as [string, AdminMeta][],
  saveFails: false,
  highlightUpdates: [] as unknown[],
}));

vi.mock("@/hooks/useIsAdmin", () => ({ useIsAdmin: () => ({ isAdmin: state.isAdmin, loading: false }) }));
vi.mock("@/lib/adminMetaStore", () => ({
  fetchAdminMeta: () => state.load(),
  saveAdminMeta: async (id: string, meta: AdminMeta) => {
    if (state.saveFails) throw new Error("nope");
    state.saved.push([id, meta]);
  },
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({
      update: (u: unknown) => ({
        eq: async () => {
          state.highlightUpdates.push(u);
          return { error: null };
        },
      }),
    }),
    functions: { invoke: vi.fn() },
  },
}));
vi.mock("@/lib/refreshFingerprint", () => ({ refreshFingerprintAfterEdit: vi.fn() }));

import HighlightEditPanel from "@/components/HighlightEditPanel";

const highlight: Highlight = { id: "h1", text: "A line.", bookTitle: "B", author: "A", tags: [] };

const setup = (mode: "full" | "note-only" = "full") => {
  const onOpenChange = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <HighlightEditPanel mode={mode} highlight={highlight} allTags={[]} open onOpenChange={onOpenChange} />
    </QueryClientProvider>,
  );
  return onOpenChange;
};
const location = () => screen.getByLabelText("Location") as HTMLInputElement;
const choice = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;
const save = () => fireEvent.click(screen.getByRole("button", { name: "Save" }));

describe("admin Location and Booked fields in the highlight editor", () => {
  beforeEach(() => {
    sessionStorage.clear();
    state.isAdmin = true;
    state.load = async () => ({ location: "page 3", booked_status: "Concept covered" });
    state.saved = [];
    state.saveFails = false;
    state.highlightUpdates = [];
  });

  it("are shown to admins in full mode only", async () => {
    setup();
    await waitFor(() => expect(location().value).toBe("page 3"));
    expect(choice("Concept covered").getAttribute("aria-pressed")).toBe("true");
  });

  it("are absent for non-admins and in note-only mode", () => {
    state.isAdmin = false;
    setup();
    expect(screen.queryByLabelText("Location")).toBeNull();
    state.isAdmin = true;
    setup("note-only");
    expect(screen.queryByLabelText("Location")).toBeNull();
  });

  it("write nothing until the stored values have loaded", async () => {
    let arrive: (m: AdminMeta) => void = () => {};
    state.load = () => new Promise((r) => (arrive = r));
    const onOpenChange = setup();
    expect(location().disabled).toBe(true);
    expect(choice("Booked").disabled).toBe(true);
    save();
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(state.saved).toEqual([]);
    arrive({ location: "page 3", booked_status: "Booked" });
    expect(state.saved).toEqual([]);
  });

  it("write nothing when they were not changed", async () => {
    const onOpenChange = setup();
    await waitFor(() => expect(location().disabled).toBe(false));
    save();
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(state.saved).toEqual([]);
    expect(state.highlightUpdates).toHaveLength(1);
  });

  it("save as a separate write, never as columns on the highlight", async () => {
    const onOpenChange = setup();
    await waitFor(() => expect(location().disabled).toBe(false));
    fireEvent.change(location(), { target: { value: "  Location 10-12  " } });
    fireEvent.click(choice("Booked"));
    save();
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(state.saved).toEqual([["h1", { location: "Location 10-12", booked_status: "Booked" }]]);
    expect(Object.keys(state.highlightUpdates[0] as object).sort()).toEqual(["my_notes", "quote", "tags", "visibility"]);
  });

  it("can clear both back to Not booked and no location", async () => {
    const onOpenChange = setup();
    await waitFor(() => expect(location().disabled).toBe(false));
    fireEvent.change(location(), { target: { value: "" } });
    fireEvent.click(choice("Not booked"));
    save();
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(state.saved).toEqual([["h1", { location: null, booked_status: null }]]);
  });

  it("keep the editor open and change nothing if their save fails", async () => {
    state.saveFails = true;
    const onOpenChange = setup();
    await waitFor(() => expect(location().disabled).toBe(false));
    fireEvent.click(choice("Booked"));
    save();
    await new Promise((r) => setTimeout(r, 50));
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(state.highlightUpdates).toEqual([]);
  });

  it("stay locked, and never write, if loading failed", async () => {
    state.load = () => {
      const p = Promise.reject(new Error("no table"));
      p.catch(() => {});
      return p;
    };
    const onOpenChange = setup();
    expect(await screen.findByText("Couldn't load location and booked status.")).toBeTruthy();
    expect(location().disabled).toBe(true);
    save();
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(state.saved).toEqual([]);
  });
});
