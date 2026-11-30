import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ rows: [] as { highlight_id: string }[], inCalls: [] as string[][], ranges: [] as number[][], fail: false }));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({
      select: () => ({
        in: async (_column: string, ids: string[]) => {
          db.inCalls.push(ids);
          if (db.fail) return { data: null, error: new Error("no access") };
          return { data: db.rows.filter((r) => ids.includes(r.highlight_id)), error: null };
        },
        order: () => ({
          range: async (from: number, to: number) => {
            db.ranges.push([from, to]);
            if (db.fail) return { data: null, error: new Error("no access") };
            return { data: db.rows.slice(from, to + 1), error: null };
          },
        }),
      }),
    }),
  },
}));

import { fetchAdminMetaByIds, fetchAllAdminMeta } from "./adminMetaStore";

const rows = (n: number) => Array.from({ length: n }, (_, i) => ({ highlight_id: `h${i}`, booked_status: "Booked", location: `p${i}` }));

describe("reading admin fields", () => {
  beforeEach(() => {
    db.rows = rows(2300);
    db.inCalls = [];
    db.ranges = [];
    db.fail = false;
  });

  it("reads everything for the export, page by page past the 1,000-row cap", async () => {
    const all = await fetchAllAdminMeta();
    expect(all.size).toBe(2300);
    expect(all.get("h2299")).toEqual({ booked_status: "Booked", location: "p2299" });
    expect(db.ranges).toEqual([[0, 999], [1000, 1999], [2000, 2999]]);
  });

  it("asks for ids in batches of 100", async () => {
    const ids = Array.from({ length: 230 }, (_, i) => `h${i}`);
    const got = await fetchAdminMetaByIds(ids);
    expect(got.size).toBe(230);
    expect(db.inCalls.map((c) => c.length)).toEqual([100, 100, 30]);
  });

  it("throws when the read fails, so the caller can say so", async () => {
    db.fail = true;
    await expect(fetchAllAdminMeta()).rejects.toThrow("no access");
    await expect(fetchAdminMetaByIds(["h1"])).rejects.toThrow("no access");
  });
});
