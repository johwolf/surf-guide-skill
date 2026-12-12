// fetchSpots: cache per rounded coordinate, days and hour; misses batched.
import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchSpots } from "../src/index";

class MemCache {
  store = new Map<string, string>();
  async match(req: Request) {
    const v = this.store.get(req.url);
    return v === undefined ? undefined : new Response(v);
  }
  async put(req: Request, res: Response) { this.store.set(req.url, await res.text()); }
}

const fake = (n: number) => Array.from({ length: n }, (_, i) => ({ hourly: { time: [`t${i}`] } }));

afterEach(() => vi.unstubAllGlobals());

describe("fetchSpots", () => {
  it("fetches misses in one request per API, then serves from cache", async () => {
    const calls: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      calls.push(url);
      const n = new URL(url).searchParams.get("latitude")!.split(",").length;
      return new Response(JSON.stringify(n === 1 ? fake(1)[0] : fake(n)));
    }));
    const cache = new MemCache() as unknown as Cache;
    const spots = [
      { name: "A", lat: 43.6712, lon: -1.4499, facing: 270 },
      { name: "B", lat: 28.68, lon: -14.03, facing: null },
    ];
    const now = new Date("2026-12-13T10:15:00Z");
    const first = await fetchSpots(spots, 3, cache, now);
    expect(first.stats).toEqual({ hits: 0, misses: 4 });
    expect(calls).toHaveLength(2);
    expect(calls[0]).toContain("latitude=43.67%2C28.68"); // rounded to 2 dp

    const second = await fetchSpots(spots, 3, cache, now);
    expect(second.stats).toEqual({ hits: 4, misses: 0 });
    expect(calls).toHaveLength(2);
    expect(second.marine).toEqual(first.marine);

    // a new hour or a different number of days is a new cache entry
    await fetchSpots(spots, 3, cache, new Date("2026-12-13T11:00:00Z"));
    await fetchSpots(spots, 2, cache, now);
    expect(calls).toHaveLength(6);
  });

  it("works without a cache", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(fake(1)[0]))));
    const r = await fetchSpots([{ name: "A", lat: 1, lon: 1, facing: null }], 1, null);
    expect(r.stats).toEqual({ hits: 0, misses: 2 });
  });
});
