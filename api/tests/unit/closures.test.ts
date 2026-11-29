import { describe, expect, it } from "vitest";
import { closedDateMessage, closureForDate, isDateInClosure } from "../../src/lib/closures";

const christmas = { id: "c1", startDate: "2026-12-24", endDate: "2026-12-26", reason: "Christmas" };
const oneDay = { id: "c2", startDate: "2026-11-26", endDate: "2026-11-26", reason: null };

describe("isDateInClosure", () => {
  it("includes both the first and last day", () => {
    expect(isDateInClosure("2026-12-24", christmas)).toBe(true);
    expect(isDateInClosure("2026-12-25", christmas)).toBe(true);
    expect(isDateInClosure("2026-12-26", christmas)).toBe(true);
  });

  it("excludes the days either side", () => {
    expect(isDateInClosure("2026-12-23", christmas)).toBe(false);
    expect(isDateInClosure("2026-12-27", christmas)).toBe(false);
  });

  it("handles a single-day closure", () => {
    expect(isDateInClosure("2026-11-26", oneDay)).toBe(true);
    expect(isDateInClosure("2026-11-27", oneDay)).toBe(false);
  });

  it("compares across a month and year boundary", () => {
    const newYear = { startDate: "2026-12-31", endDate: "2027-01-02" };
    expect(isDateInClosure("2027-01-01", newYear)).toBe(true);
    expect(isDateInClosure("2027-01-03", newYear)).toBe(false);
  });
});

describe("closureForDate", () => {
  it("finds the closure covering a date, or nothing", () => {
    expect(closureForDate("2026-12-25", [oneDay, christmas])).toBe(christmas);
    expect(closureForDate("2026-12-01", [oneDay, christmas])).toBeUndefined();
  });
});

describe("closedDateMessage", () => {
  it("names the day and the reason", () => {
    expect(closedDateMessage("2026-12-25", christmas)).toBe(
      "We're closed on Fri, Dec 25 (Christmas). Please pick another date."
    );
  });

  it("leaves out the reason when there isn't one", () => {
    expect(closedDateMessage("2026-11-26", oneDay)).toBe(
      "We're closed on Thu, Nov 26. Please pick another date."
    );
  });
});
