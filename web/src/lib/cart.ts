/**
 * Cart math, kept as pure functions with no framework or storage
 * dependencies. That's what makes cart.test.ts able to test real business
 * logic (rounding, empty carts, quantity edge cases) without spinning up
 * React or a database — the cheapest tests catch the most common bugs.
 */

export type CartLine = {
  productId: string;
  name: string;
  unitPriceCents: number;
  quantity: number;
};

// Same-day orders are accepted until these times (bakery time, minutes
// after midnight); from then on, the earliest ready date is tomorrow.
// Local delivery runs later than pickup. The bakery is open every day;
// running out of something for the day is handled per product, not by
// this rule.
const SAME_DAY_CUTOFF_MINUTES: Record<string, number> = {
  PICKUP: 20 * 60, // 8:00 PM
  LOCAL_DELIVERY: 21 * 60 + 30, // 9:30 PM
  IN_STATE_SHIPPING: 20 * 60, // 8:00 PM
};

export function sameDayCutoffMinutes(fulfillmentMethod: string): number {
  return SAME_DAY_CUTOFF_MINUTES[fulfillmentMethod] ?? SAME_DAY_CUTOFF_MINUTES.PICKUP;
}

/** "8 PM", "9:30 PM" */
export function formatCutoff(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "AM" : "PM"}`;
}

export function addToCart(
  cart: CartLine[],
  line: Omit<CartLine, "quantity">,
  quantity: number
): CartLine[] {
  if (quantity <= 0) {
    throw new Error("Quantity must be a positive integer");
  }

  const existing = cart.find((c) => c.productId === line.productId);
  if (existing) {
    return cart.map((c) =>
      c.productId === line.productId
        ? { ...c, quantity: c.quantity + quantity }
        : c
    );
  }

  return [...cart, { ...line, quantity }];
}

export function removeFromCart(cart: CartLine[], productId: string): CartLine[] {
  return cart.filter((c) => c.productId !== productId);
}

export function updateQuantity(
  cart: CartLine[],
  productId: string,
  quantity: number
): CartLine[] {
  if (quantity <= 0) {
    return removeFromCart(cart, productId);
  }
  return cart.map((c) => (c.productId === productId ? { ...c, quantity } : c));
}

export function cartSubtotalCents(cart: CartLine[]): number {
  return cart.reduce((sum, line) => sum + line.unitPriceCents * line.quantity, 0);
}

export function cartItemCount(cart: CartLine[]): number {
  return cart.reduce((sum, line) => sum + line.quantity, 0);
}

export function formatCents(cents: number): string {
  return (cents / 100).toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
  });
}

/**
 * Earliest date a new order could be ready: today until the same-day
 * cutoff, tomorrow after it.
 * Exported so the checkout form and server-side validation share one
 * definition instead of drifting apart.
 */
export function earliestReadyDate(
  fulfillmentMethod: string = "PICKUP",
  from: Date = new Date()
): Date {
  const result = bakeryCalendarDate(from);
  const now = bakeryNow(from);
  if (now.hour * 60 + now.minute >= sameDayCutoffMinutes(fulfillmentMethod)) {
    result.setDate(result.getDate() + 1);
  }
  return result;
}

/**
 * The bakery's timezone: every "which day is it?" question in this rule
 * is answered here, never in whatever timezone the code happens to run
 * in. Before this, the browser counted days in the customer's local time
 * while api/ (on Vercel) counted in UTC, so from 5 PM Pacific onward —
 * already "tomorrow" in UTC — the server's earliest date ran a day ahead
 * of the checkout form's, and every order placed that evening was
 * rejected as "too soon."
 */
export const BAKERY_TIME_ZONE = "America/Los_Angeles";

/**
 * The calendar date it currently is at the bakery, as a Date at *local*
 * midnight of that date — the same shape parseDateOnly returns, so the
 * lead-time comparison compares like with like in any runtime timezone.
 */
export function bakeryCalendarDate(now: Date = new Date()): Date {
  const { year, month, day } = bakeryNow(now);
  return new Date(year, month - 1, day);
}

/** Today's date at the bakery as "YYYY-MM-DD", e.g. for "sold out today" checks. */
export function bakeryToday(now: Date = new Date()): string {
  const { year, month, day } = bakeryNow(now);
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function bakeryNow(now: Date): { year: number; month: number; day: number; hour: number; minute: number } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: BAKERY_TIME_ZONE,
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    hourCycle: "h23",
  }).formatToParts(now);
  const get = (type: string) => Number(parts.find((p) => p.type === type)!.value);
  return { year: get("year"), month: get("month"), day: get("day"), hour: get("hour"), minute: get("minute") };
}

/**
 * Formats a Date as "YYYY-MM-DD" using its *local* calendar date — for
 * populating a `<input type="date">`'s value/min attribute. Deliberately
 * not `date.toISOString().slice(0, 10)`: toISOString converts to UTC
 * first, which silently rolls back to the previous day for any negative
 * UTC offset (e.g. US timezones) when the local time is past midnight but
 * before the UTC offset catches up — the classic "date picker is off by
 * one depending on what time of day it is" bug.
 */
export function toDateInputValue(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Formats a bare "YYYY-MM-DD" date-only string (as stored in Postgres'
 * `date` column and returned by Supabase) for display. Deliberately not
 * `new Date(isoDateOnly).toDateString()`: a date-only string is parsed as
 * UTC midnight per spec, which — once rendered in a negative-UTC-offset
 * local timezone — can display as the *previous* calendar day (e.g.
 * "2026-09-21" showing as "Sun Sep 20" in Pacific time). Building the
 * Date from explicit local year/month/day components sidesteps that.
 */
export function formatDateOnly(isoDateOnly: string): string {
  return parseDateOnly(isoDateOnly).toDateString();
}

/**
 * Parses a bare "YYYY-MM-DD" string (what `<input type="date">` sends,
 * and what gets stored in Postgres' `date` column) into a Date at *local*
 * midnight. Deliberately not `new Date(isoDateOnly)`: that parses as UTC
 * midnight, and every lead-time comparison in `validateOrder`
 * (src/lib/orders.ts) works in local time via `setHours(0, 0, 0, 0)` —
 * feeding it a UTC-midnight Date silently shifts the requested date back
 * a day for anyone west of UTC, which could reject a valid order as "too
 * soon" (or accept one that's actually a day short of the lead time) with
 * no visible cause. This is the single place that string becomes a Date,
 * so every caller (the order API route, tests) should go through this
 * rather than calling `new Date(...)` on it directly.
 *
 * Returns an invalid Date (NaN time) for impossible dates like
 * "2026-02-30" or "2026-13-01": the Date constructor would otherwise roll
 * them over to a real date (Mar 2, next January), so each part is checked
 * to have survived unchanged. Kept in sync with api/src/lib/cart.ts.
 */
export function parseDateOnly(isoDateOnly: string): Date {
  const [year, month, day] = isoDateOnly.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    return new Date(NaN);
  }
  return date;
}
