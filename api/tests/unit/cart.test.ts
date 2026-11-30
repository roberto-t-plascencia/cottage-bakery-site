import { describe, expect, it } from "vitest";
import { parseDateOnly } from "../../src/lib/cart";

describe("parseDateOnly", () => {
  it("parses a real date at local midnight", () => {
    const d = parseDateOnly("2026-02-28");
    expect([d.getFullYear(), d.getMonth(), d.getDate()]).toEqual([2026, 1, 28]);
    expect([d.getHours(), d.getMinutes()]).toEqual([0, 0]);
  });

  it("accepts Feb 29 in a leap year", () => {
    expect(Number.isNaN(parseDateOnly("2028-02-29").getTime())).toBe(false);
  });

  // new Date(y, m - 1, d) silently rolls these over (Feb 30 -> Mar 2,
  // month 13 -> next January), so a bad date would reach Postgres and
  // come back as a 500 instead of the 400 the caller checks for.
  it.each(["2026-02-30", "2026-13-01", "2026-02-29", "2026-04-31", "2026-00-10"])(
    "returns an invalid Date for the impossible date %s",
    (input) => {
      expect(Number.isNaN(parseDateOnly(input).getTime())).toBe(true);
    }
  );
});
