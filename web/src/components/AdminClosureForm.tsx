"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

/**
 * Closes a date range to orders. When orders already exist for those
 * dates they're left in place, and this says how many so the baker can
 * contact those customers. See docs/adr/0011-closed-dates.md.
 */
export function AdminClosureForm({ today }: { today: string }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [notice, setNotice] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErrors([]);
    setNotice(null);
    const res = await fetch("/api/admin/closures", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ startDate, endDate: endDate || startDate, reason }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) {
      setErrors(data.errors ?? ["Couldn't save — try again."]);
      return;
    }
    const affected: number = data.affectedOrders ?? 0;
    setNotice(
      affected > 0
        ? `Saved. ${affected} ${affected === 1 ? "order was" : "orders were"} already placed for those dates — they're still open, so contact ${affected === 1 ? "that customer" : "those customers"}.`
        : "Saved. No orders were placed for those dates."
    );
    setStartDate("");
    setEndDate("");
    setReason("");
    startTransition(() => router.refresh());
  }

  const working = busy || isPending;

  return (
    <form onSubmit={submit} className="space-y-4 rounded-xl border border-black/10 p-4 dark:border-white/10">
      <div className="grid gap-4 sm:grid-cols-3">
        <label className="block">
          <span className="mb-1 block text-sm font-medium">First closed day</span>
          <input
            required
            type="date"
            min={today}
            value={startDate}
            onChange={(e) => {
              setStartDate(e.target.value);
              if (!endDate || endDate < e.target.value) setEndDate(e.target.value);
            }}
            className="input"
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium">Last closed day</span>
          <input
            required
            type="date"
            min={startDate || today}
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="input"
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium">Reason (optional)</span>
          <input
            type="text"
            maxLength={80}
            placeholder="Thanksgiving, vacation…"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className="input"
          />
        </label>
      </div>
      <p className="text-xs text-black/50 dark:text-white/50">
        For one day, use the same date twice. Customers see a banner from two weeks before, and
        checkout won&rsquo;t accept these dates.
      </p>
      {errors.length > 0 && (
        <ul className="text-sm text-red-700 dark:text-red-400">
          {errors.map((err) => (
            <li key={err}>{err}</li>
          ))}
        </ul>
      )}
      {notice && <p className="text-sm text-black/70 dark:text-white/70">{notice}</p>}
      <button
        type="submit"
        disabled={working}
        className="rounded-full bg-brand-700 px-6 py-2 font-medium text-white hover:bg-brand-800 disabled:opacity-50"
      >
        {working ? "Saving…" : "Close these dates"}
      </button>
    </form>
  );
}
