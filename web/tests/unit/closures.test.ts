import { describe, expect, it } from "vitest";
import {
  addDays,
  bannerClosures,
  closureBannerText,
  closureForDate,
  describeClosure,
  firstOpenDate,
  formatClosureRange,
} from "@/lib/closures";

const thanksgiving = { id: "t", startDate: "2026-11-26", endDate: "2026-11-26", reason: "Thanksgiving" };
const christmas = { id: "c", startDate: "2026-12-24", endDate: "2026-12-26", reason: "Christmas" };
const newYear = { id: "n", startDate: "2026-12-31", endDate: "2027-01-02", reason: null };

describe("addDays", () => {
  it("crosses month and year boundaries", () => {
    expect(addDays("2026-11-30", 1)).toBe("2026-12-01");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-11-12", 14)).toBe("2026-11-26");
  });
});

describe("closureForDate / firstOpenDate", () => {
  it("finds the closure covering a date, inclusive of both ends", () => {
    expect(closureForDate("2026-12-24", [christmas])).toBe(christmas);
    expect(closureForDate("2026-12-26", [christmas])).toBe(christmas);
    expect(closureForDate("2026-12-27", [christmas])).toBeUndefined();
  });

  it("returns an open date unchanged", () => {
    expect(firstOpenDate("2026-12-20", [christmas])).toBe("2026-12-20");
  });

  it("skips to the day after a closure", () => {
    expect(firstOpenDate("2026-12-25", [christmas])).toBe("2026-12-27");
  });

  it("walks through back-to-back closures", () => {
    const after = { startDate: "2026-12-27", endDate: "2026-12-28" };
    expect(firstOpenDate("2026-12-24", [after, christmas])).toBe("2026-12-29");
  });
});

describe("bannerClosures", () => {
  const all = [christmas, thanksgiving, newYear];

  it("shows a closure from two weeks before it starts", () => {
    expect(bannerClosures(all, "2026-11-11")).toEqual([]);
    expect(bannerClosures(all, "2026-11-12")).toEqual([thanksgiving]);
  });

  it("keeps showing it through the last closed day, then drops it", () => {
    expect(bannerClosures(all, "2026-12-26")).toEqual([christmas, newYear]);
    expect(bannerClosures(all, "2026-12-27")).toEqual([newYear]);
    expect(bannerClosures(all, "2027-01-03")).toEqual([]);
  });

  it("lists overlapping announcements soonest first", () => {
    expect(bannerClosures([newYear, christmas], "2026-12-20").map((c) => c.id)).toEqual(["c", "n"]);
  });
});

describe("wording", () => {
  it("formats one day, a range in a month, and a range across months", () => {
    expect(formatClosureRange(thanksgiving)).toBe("Thu, Nov 26");
    expect(formatClosureRange(christmas)).toBe("Dec 24–26");
    expect(formatClosureRange(newYear)).toBe("Dec 31 – Jan 2");
  });

  it("adds the reason when there is one", () => {
    expect(describeClosure(christmas)).toBe("Dec 24–26 for Christmas");
    expect(describeClosure(newYear)).toBe("Dec 31 – Jan 2");
  });

  it("builds the banner sentence", () => {
    expect(closureBannerText([])).toBeNull();
    expect(closureBannerText([thanksgiving])).toBe(
      "We're closed Thu, Nov 26 for Thanksgiving. Orders for other dates are open."
    );
    expect(closureBannerText([christmas, newYear])).toBe(
      "We're closed Dec 24–26 for Christmas and Dec 31 – Jan 2. Orders for other dates are open."
    );
  });
});
