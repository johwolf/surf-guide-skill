// Global Open-Meteo budget: counting, windows and how fetching reacts.
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_LIMITS, decide, parseLimits, unitsFor } from "../src/budget";
import { fetchSpots } from "../src/index";

afterEach(() => vi.unstubAllGlobals());

describe("unitsFor", () => {
  it("counts locations, variables over 10 and days over 14 like Open-Meteo", () => {
    expect(unitsFor(3, 14, 7)).toBe(6);  // marine: 14 variables = 2 calls each
    expect(unitsFor(3, 6, 7)).toBe(3);   // weather
    expect(unitsFor(1, 10, 15)).toBe(2);
  });
});

describe("parseLimits", () => {
  it("reads minute,hour,day and ignores anything invalid", () => {
    expect(parseLimits("5, 50,500")).toEqual({ minute: 5, hour: 50, day: 500 });
    for (const bad of [undefined, "", "1,2", "a,b,c", "0,1,2", "1.5,2,3"]) expect(parseLimits(bad)).toEqual(DEFAULT_LIMITS);
  });
});

describe("decide", () => {
  const limits = { minute: 10, hour: 25, day: 40 };
  const t0 = Date.UTC(2026, 11, 13, 10, 0, 5);

  it("allows until a window is full, then reports when it frees up", () => {
    const s = new Map<string, number>();
    expect(decide(s, 6, t0, limits).ok).toBe(true);
    expect(decide(s, 4, t0, limits).ok).toBe(true);
    const no = decide(s, 1, t0, limits);
    expect(no.ok).toBe(false);
    expect(no.retryAfterS).toBe(55);          // rest of the minute
    expect(no.used.minute).toBe(10);
  });

  it("does not count refused requests", () => {
    const s = new Map<string, number>();
    decide(s, 10, t0, limits);
    decide(s, 5, t0, limits);
    expect(decide(s, 10, t0 + 60_000, limits).used.hour).toBe(20);
  });

  it("enforces the hour window across minutes", () => {
    const s = new Map<string, number>();
    for (let m = 0; m < 2; m++) expect(decide(s, 10, t0 + m * 60_000, limits).ok).toBe(true);
    const no = decide(s, 10, t0 + 2 * 60_000, limits); // 30 > 25 per hour
    expect(no.ok).toBe(false);
    expect(no.retryAfterS).toBeGreaterThan(60);
  });

  it("forgets windows that are over", () => {
    const s = new Map<string, number>();
    decide(s, 5, t0, limits);
    decide(s, 1, t0 + 2 * 3_600_000, limits);
    expect([...s.keys()].filter((k) => k.startsWith("minute:"))).toHaveLength(1);
    expect([...s.keys()].filter((k) => k.startsWith("hour:"))).toHaveLength(1);
  });
});

describe("fetchSpots with a budget", () => {
  it("asks for units per API and stops before fetching when refused", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ hourly: { time: [] } })));
    vi.stubGlobal("fetch", fetchMock);
    const asked: number[] = [];
    const refuse = async (units: number) => {
      asked.push(units);
      return { ok: false, retryAfterS: 120, used: { minute: 0, hour: 0, day: 0 } };
    };
    await expect(fetchSpots([{ name: "A", lat: 1, lon: 1, facing: null }], 3, null, new Date(), refuse))
      .rejects.toThrow(/budget/);
    expect(asked).toEqual([2]);              // marine first: 1 location x 14 variables
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
