# ADR 0011: Closed dates (holidays and vacations)

**Status:** Accepted
**Date:** 2026-11-29

## Context

The bakery closes on some days: Thanksgiving, Christmas, a vacation
week. Customers need to know ahead of time, and the site must not take
orders for those days. The "sold out today" switch (ADR 0009) only
covers today, and per-day inventory (ADR 0010) caps each product rather
than the whole bakery, so neither fits.

## Decision

- **Storage.** A `closures` table (migration 0008): an inclusive
  `start_date`/`end_date` range of calendar dates plus an optional
  `reason` (up to 80 characters, shown to customers). One row per
  closure, not per day, because that's how the baker thinks about it
  ("closed Dec 24-26 for Christmas") and how it gets removed if plans
  change. A single day is `start_date = end_date`.
- **Ordering.** `api/` rejects `POST /orders` for any date inside a
  closure (400, "We're closed on Thu, Nov 26 (Thanksgiving). Please pick
  another date."). That is the rule that counts. The checkout form also
  starts its date picker on the first open date, shows the upcoming
  closures under it, and refuses a closed date before submitting.
- **Banner.** Every page shows a strip at the top ("We're closed Dec
  24–26 for Christmas. Orders for other dates are open.") from **14 days
  before** a closure starts through its last day. It appears and
  disappears on its own; nobody has to remember to take it down. The
  banner's data is cached for 60 seconds (`revalidate`) so static pages
  stay static; a new closure shows up within a minute.
- **Existing orders.** Closing a date that already has orders doesn't
  cancel or move them. `POST /closures` returns `affectedOrders`, the
  count of open orders (not cancelled, not completed) in the range, and
  the admin screen tells the baker to contact those customers.
- **API.** `GET /closures` (public, closures not yet ended),
  `POST /closures` and `DELETE /closures/{id}` (admin). The admin
  dashboard has a "Closed dates" tab to add and reopen closures.

## Consequences

- Dates are compared as `YYYY-MM-DD` strings throughout, so there is no
  timezone conversion to get wrong (see specs/ENGINEERING_RULES.md
  "Date-only values"). "Today" is the bakery's date in
  America/Los_Angeles, as everywhere else.
- Closing dates can't be done for the past; the API rejects a range
  that has already ended.
- Overlapping closures are allowed. The checkout form walks past
  back-to-back ones, and the banner lists each.
- The migration must be run on both databases before this ships;
  otherwise `GET /closures` errors (the banner hides itself, but the
  admin tab and order validation would fail).
