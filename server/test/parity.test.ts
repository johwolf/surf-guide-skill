// TypeScript side of the parity tests: the port must produce exactly the
// expected output stored in tests/fixtures/*.json, like forecast.py does.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { pyRound, report, type Spot } from "../src/analysis";

const DIR = join(__dirname, "..", "..", "tests", "fixtures");
const files = readdirSync(DIR).filter((f) => f.endsWith(".json")).sort();

describe("parity with forecast.py", () => {
  it("has fixtures", () => expect(files.length).toBeGreaterThanOrEqual(4));
  for (const f of files) {
    it(f, () => {
      const c = JSON.parse(readFileSync(join(DIR, f), "utf8"));
      const got = report(c.spots as Spot[], c.marine, c.weather, c.hours, "x");
      const { fetched_at: _, ...rest } = JSON.parse(JSON.stringify(got));
      // toEqual treats -0 and 0 as equal, like Python's ==
      expect(rest).toEqual(c.expected);
    });
  }
});

describe("pyRound matches Python's round()", () => {
  const cases: Array<[number, number, number]> = [
    [0.5, 0, 0], [1.5, 0, 2], [2.5, 0, 2], [-0.5, 0, -0], [0.25, 1, 0.2],
    [0.35, 1, 0.3], [1.005, 2, 1], [2.675, 2, 2.67], [0.125, 2, 0.12],
    [13.75, 1, 13.8], [-1.25, 1, -1.2], [7.45, 1, 7.5],
  ];
  for (const [x, nd, want] of cases) {
    it(`round(${x}, ${nd})`, () => expect(pyRound(x, nd)).toBe(want));
  }
});
