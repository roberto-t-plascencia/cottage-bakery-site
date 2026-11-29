-- Days the bakery is closed (Thanksgiving, Christmas, a vacation week).
-- No order can be placed for a date inside a closure, and the site shows
-- a banner from two weeks before a closure until its last day — see
-- docs/adr/0011-closed-dates.md.
--
-- One row per closure, as an inclusive date range, rather than one row
-- per closed day: "closed Dec 24-26 for Christmas" is how the baker
-- thinks about it, how the banner says it, and how it gets removed if
-- plans change. A single day is just start_date = end_date.
--
-- Additive and safe to run before the code that reads it is deployed.
-- Run it on BOTH databases (production and preview).

create table if not exists closures (
  id uuid primary key default gen_random_uuid(),
  -- Calendar dates, matching orders.requested_date — see
  -- specs/ENGINEERING_RULES.md "Date-only values". Never timestamptz.
  start_date date not null,
  end_date date not null,
  -- Optional, shown to customers: "for Thanksgiving", "for vacation".
  reason text check (reason is null or char_length(reason) <= 80),
  created_at timestamptz not null default now(),
  check (end_date >= start_date)
);

-- Every read is "closures that haven't ended yet" (the banner, the
-- checkout form, the admin list) or "closures covering this date" (order
-- validation); both filter on end_date.
create index if not exists idx_closures_end_date on closures(end_date);

-- Same fail-closed reasoning as 0001_init.sql: the app only uses the
-- service_role key, which bypasses RLS.
alter table closures enable row level security;

notify pgrst, 'reload schema';
