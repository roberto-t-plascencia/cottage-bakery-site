import { Router } from "express";
import { z } from "zod";
import {
  countOpenOrdersBetween,
  createClosure,
  deleteClosure,
  listUpcomingClosures,
} from "../lib/repositories/closures";
import { bakeryToday } from "../lib/cart";
import { requireAdmin } from "../middleware/requireAdmin";

export const closuresRouter = Router();

// See docs/adr/0011-closed-dates.md.

const DateOnly = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Dates must be in YYYY-MM-DD form.");

const CreateClosureSchema = z
  .object({
    startDate: DateOnly,
    endDate: DateOnly,
    reason: z.string().trim().max(80, "Keep the reason to 80 characters or fewer.").optional(),
  })
  .strict()
  .refine((c) => c.endDate >= c.startDate, {
    message: "The last closed day can't be before the first one.",
  });

function paramId(value: string | string[]): string {
  return Array.isArray(value) ? value[0] : value;
}

// GET /closures — public. Closures that haven't ended yet, soonest
// first. The site banner and the checkout form's date picker both use
// it, as does the admin list.
closuresRouter.get("/", async (_req, res) => {
  const closures = await listUpcomingClosures(bakeryToday());
  res.json({ closures });
});

// POST /closures — admin. Closes a date range. Orders already placed for
// those dates are left alone; the response says how many there are so
// the admin can contact those customers.
closuresRouter.post("/", requireAdmin, async (req, res) => {
  const parsed = CreateClosureSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ errors: parsed.error.issues.map((i) => i.message) });
    return;
  }
  const { startDate, endDate, reason } = parsed.data;

  if (endDate < bakeryToday()) {
    res.status(400).json({ errors: ["Those dates are already in the past."] });
    return;
  }

  const closure = await createClosure({ startDate, endDate, reason: reason || null });
  const affectedOrders = await countOpenOrdersBetween(startDate, endDate);
  res.status(201).json({ closure, affectedOrders });
});

// DELETE /closures/:id — admin. Reopens those dates.
closuresRouter.delete("/:id", requireAdmin, async (req, res) => {
  const id = paramId(req.params.id);
  if (!z.guid().safeParse(id).success) {
    res.status(404).json({ errors: ["Closure not found."] });
    return;
  }
  const deleted = await deleteClosure(id);
  if (!deleted) {
    res.status(404).json({ errors: ["Closure not found."] });
    return;
  }
  res.status(204).end();
});
