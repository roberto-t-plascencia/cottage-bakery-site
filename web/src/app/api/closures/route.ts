import { NextResponse } from "next/server";
import { apiClient } from "@/lib/apiClient";

// The checkout form asks this which dates are closed, so it can refuse
// them before the order is submitted. See docs/adr/0011-closed-dates.md.
export const dynamic = "force-dynamic";

export async function GET() {
  const closures = await apiClient.listClosures();
  return NextResponse.json({ closures });
}
