/**
 * Closed dates: pure helpers, no database. The repository
 * (repositories/closures.ts) loads the rows; these decide what they
 * mean. See docs/adr/0011-closed-dates.md.
 *
 * Every date here is a bare "YYYY-MM-DD" string, and those compare
 * correctly as plain strings — so "is this date inside the range" is a
 * string comparison, with no Date objects and no timezone to get wrong
 * (specs/ENGINEERING_RULES.md "Date-only values").
 */

export type Closure = {
  id: string;
  /** First closed day, "YYYY-MM-DD". */
  startDate: string;
  /** Last closed day (inclusive), "YYYY-MM-DD". Equal to startDate for one day. */
  endDate: string;
  /** Shown to customers, e.g. "Thanksgiving". Null when none was given. */
  reason: string | null;
};

type DateRange = Pick<Closure, "startDate" | "endDate">;

export function isDateInClosure(date: string, closure: DateRange): boolean {
  return closure.startDate <= date && date <= closure.endDate;
}

/** The closure covering `date`, if any. */
export function closureForDate<T extends DateRange>(date: string, closures: T[]): T | undefined {
  return closures.find((c) => isDateInClosure(date, c));
}

/** "Thu, Nov 26" — short and unambiguous in an error message. */
function shortDate(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

/** The error a customer sees when they pick a closed date. */
export function closedDateMessage(date: string, closure: Closure): string {
  const why = closure.reason ? ` (${closure.reason})` : "";
  return `We're closed on ${shortDate(date)}${why}. Please pick another date.`;
}
