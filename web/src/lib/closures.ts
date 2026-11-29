import type { Closure } from "./types";

/**
 * Closed dates (holidays, vacations) on the web side: what the banner
 * says, when it shows, and which dates the checkout form refuses.
 * api/ enforces the same rule on every order — this file is the UX
 * half. See ../../../docs/adr/0011-closed-dates.md.
 *
 * Every date is a bare "YYYY-MM-DD" string; those compare correctly as
 * plain strings, so no timezone can shift a closure by a day.
 */

/** The banner appears this many days before a closure starts. */
export const BANNER_LEAD_DAYS = 14;

/** "2026-12-31" + 1 → "2027-01-01". Date-only arithmetic, done in UTC. */
export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const next = new Date(Date.UTC(y, m - 1, d + days));
  return next.toISOString().slice(0, 10);
}

type DateRange = Pick<Closure, "startDate" | "endDate">;

export function closureForDate<T extends DateRange>(date: string, closures: T[]): T | undefined {
  return closures.find((c) => c.startDate <= date && date <= c.endDate);
}

/**
 * The first date on or after `date` that isn't closed. Back-to-back or
 * overlapping closures are walked through one after another.
 */
export function firstOpenDate(date: string, closures: DateRange[]): string {
  let candidate = date;
  for (let i = 0; i <= closures.length; i++) {
    const closure = closureForDate(candidate, closures);
    if (!closure) return candidate;
    candidate = addDays(closure.endDate, 1);
  }
  return candidate;
}

/** Closures to announce today: not over yet, and starting within the lead time. */
export function bannerClosures<T extends DateRange>(
  closures: T[],
  today: string,
  leadDays: number = BANNER_LEAD_DAYS
): T[] {
  const horizon = addDays(today, leadDays);
  return closures
    .filter((c) => c.endDate >= today && c.startDate <= horizon)
    .sort((a, b) => a.startDate.localeCompare(b.startDate));
}

function parts(date: string) {
  const [y, m, d] = date.split("-").map(Number);
  const asDate = new Date(Date.UTC(y, m - 1, d));
  const fmt = (opts: Intl.DateTimeFormatOptions) =>
    asDate.toLocaleDateString("en-US", { ...opts, timeZone: "UTC" });
  return { y, m, d, weekday: fmt({ weekday: "short" }), month: fmt({ month: "short" }) };
}

/**
 * "Thu, Nov 26" for one day, "Dec 24–26" within a month,
 * "Dec 30 – Jan 2" across months.
 */
export function formatClosureRange(closure: DateRange): string {
  const s = parts(closure.startDate);
  if (closure.startDate === closure.endDate) return `${s.weekday}, ${s.month} ${s.d}`;
  const e = parts(closure.endDate);
  if (s.y === e.y && s.m === e.m) return `${s.month} ${s.d}–${e.d}`;
  return `${s.month} ${s.d} – ${e.month} ${e.d}`;
}

/** "Dec 24–26 for Christmas", or just the dates when there's no reason. */
export function describeClosure(closure: DateRange & { reason: string | null }): string {
  const range = formatClosureRange(closure);
  return closure.reason ? `${range} for ${closure.reason}` : range;
}

/** The banner's sentence, or null when there's nothing to announce. */
export function closureBannerText(
  closures: (DateRange & { reason: string | null })[]
): string | null {
  if (closures.length === 0) return null;
  const list = closures.map(describeClosure);
  const joined =
    list.length === 1
      ? list[0]
      : `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`;
  return `We're closed ${joined}. Orders for other dates are open.`;
}
