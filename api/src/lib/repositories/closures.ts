import { supabase } from "../supabase";
import type { Closure } from "../closures";

type ClosureRow = {
  id: string;
  start_date: string;
  end_date: string;
  reason: string | null;
  created_at: string;
};

function rowToClosure(row: ClosureRow): Closure {
  return { id: row.id, startDate: row.start_date, endDate: row.end_date, reason: row.reason };
}

/** Closures that haven't ended as of `today`, soonest first. */
export async function listUpcomingClosures(today: string): Promise<Closure[]> {
  const { data, error } = await supabase
    .from("closures")
    .select("*")
    .gte("end_date", today)
    .order("start_date", { ascending: true });

  if (error) throw new Error(`listUpcomingClosures: ${error.message}`);
  return (data as ClosureRow[]).map(rowToClosure);
}

/** Closures that include `date` — what order validation checks. */
export async function closuresCovering(date: string): Promise<Closure[]> {
  const { data, error } = await supabase
    .from("closures")
    .select("*")
    .lte("start_date", date)
    .gte("end_date", date);

  if (error) throw new Error(`closuresCovering: ${error.message}`);
  return (data as ClosureRow[]).map(rowToClosure);
}

export async function createClosure(input: {
  startDate: string;
  endDate: string;
  reason: string | null;
}): Promise<Closure> {
  const { data, error } = await supabase
    .from("closures")
    .insert({ start_date: input.startDate, end_date: input.endDate, reason: input.reason })
    .select("*")
    .single();

  if (error) throw new Error(`createClosure: ${error.message}`);
  return rowToClosure(data as ClosureRow);
}

/** False when no closure had that id. */
export async function deleteClosure(id: string): Promise<boolean> {
  const { data, error } = await supabase.from("closures").delete().eq("id", id).select("id");
  if (error) throw new Error(`deleteClosure: ${error.message}`);
  return (data ?? []).length > 0;
}

/**
 * Orders already placed for a date in [startDate, endDate] that still
 * need the bakery to do something — so not cancelled, not completed.
 * Closing those dates doesn't touch these orders; the admin is told how
 * many there are so the baker can contact those customers.
 */
export async function countOpenOrdersBetween(startDate: string, endDate: string): Promise<number> {
  const { count, error } = await supabase
    .from("orders")
    .select("id", { count: "exact", head: true })
    .gte("requested_date", startDate)
    .lte("requested_date", endDate)
    .not("status", "in", "(CANCELLED,COMPLETED)");

  if (error) throw new Error(`countOpenOrdersBetween: ${error.message}`);
  return count ?? 0;
}
