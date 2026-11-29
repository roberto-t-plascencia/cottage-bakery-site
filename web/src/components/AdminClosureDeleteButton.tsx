"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

/** Removes a closure, reopening those dates for orders. */
export function AdminClosureDeleteButton({ id, label }: { id: string; label: string }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/admin/closures/${id}`, { method: "DELETE" });
    setBusy(false);
    if (!res.ok) {
      setError("Couldn't remove — try again.");
      return;
    }
    startTransition(() => router.refresh());
  }

  const working = busy || isPending;

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={remove}
        disabled={working}
        aria-label={`Reopen ${label}`}
        className="-mr-2 px-2 py-3 text-sm font-medium text-brand-800 hover:underline disabled:opacity-50 dark:text-brand-400"
      >
        {working ? "Removing…" : "Reopen"}
      </button>
      {error && <p className="text-xs text-red-700 dark:text-red-400">{error}</p>}
    </div>
  );
}
