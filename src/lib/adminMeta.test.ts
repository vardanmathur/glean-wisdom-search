import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { applyBookedFilter, bookedSelect, mergeAdminMeta, type AdminMeta, type BookedFilter } from "./adminMeta";

const m = (booked_status: AdminMeta["booked_status"], location: string | null = null): AdminMeta => ({ booked_status, location });

describe("merging when a duplicate is deleted", () => {
  it("keeps the stronger status: Booked > Concept covered > none", () => {
    expect(mergeAdminMeta(m(null), m("Booked")).booked_status).toBe("Booked");
    expect(mergeAdminMeta(m("Concept covered"), m("Booked")).booked_status).toBe("Booked");
    expect(mergeAdminMeta(m("Booked"), m("Concept covered")).booked_status).toBe("Booked");
    expect(mergeAdminMeta(m(null), m("Concept covered")).booked_status).toBe("Concept covered");
    expect(mergeAdminMeta(m("Concept covered"), m(null)).booked_status).toBe("Concept covered");
  });

  it("keeps a location if either copy had one, preferring the kept copy's", () => {
    expect(mergeAdminMeta(m(null), m(null, "page 2")).location).toBe("page 2");
    expect(mergeAdminMeta(m(null, "page 1"), m(null, "page 2")).location).toBe("page 1");
    expect(mergeAdminMeta(m(null, "page 1"), m(null)).location).toBe("page 1");
    expect(mergeAdminMeta(m(null, "  "), m(null, "page 2")).location).toBe("page 2");
  });

  it("says when there is nothing to write", () => {
    expect(mergeAdminMeta(m(null), m(null)).changed).toBe(false);
    expect(mergeAdminMeta(m("Booked", "p1"), m("Concept covered", "p2")).changed).toBe(false);
    expect(mergeAdminMeta(m(null), m("Booked")).changed).toBe(true);
    expect(mergeAdminMeta(m("Booked"), m(null, "p2")).changed).toBe(true);
  });
});

// The request supabase-js would actually send, captured without any network
async function requestFor(filter: BookedFilter): Promise<URLSearchParams> {
  let url = "";
  const client = createClient("http://example.test", "test-key", {
    auth: { persistSession: false },
    global: {
      fetch: async (input) => {
        url = String(input);
        return new Response("[]", { headers: { "Content-Type": "application/json" } });
      },
    },
  });
  const query = client.from("highlights").select(("id" + bookedSelect(filter)) as "*");
  await applyBookedFilter(query as never, filter);
  return new URL(url).searchParams;
}

describe("Admin Studio booked filter", () => {
  it("'All' leaves the query alone, so the page does not touch the new table", async () => {
    const p = await requestFor("all");
    expect(p.get("select")).toBe("id");
    expect([...p.keys()]).toEqual(["select"]);
  });

  it("'Booked' and 'Concept covered' require a row with that status", async () => {
    for (const [filter, status] of [["booked", "Booked"], ["concept", "Concept covered"]] as const) {
      const p = await requestFor(filter);
      expect(p.get("select")).toBe("id,booked:highlight_admin_meta!inner(booked_status)");
      expect(p.get("booked.booked_status")).toBe(`eq.${status}`);
    }
  });

  it("'Not booked' is an anti-join: no row with a status, which includes highlights with no row at all", async () => {
    const p = await requestFor("none");
    // not an inner join, so highlights without a row survive
    expect(p.get("select")).toBe("id,booked:highlight_admin_meta(booked_status)");
    expect(p.get("booked.booked_status")).toBe("not.is.null"); // embed only rows that have a status
    expect(p.get("booked")).toBe("is.null"); // keep highlights where that embed is empty
  });
});
