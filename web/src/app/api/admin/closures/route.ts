import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { apiClient, ApiError } from "@/lib/apiClient";
import { ADMIN_SESSION_COOKIE_NAME } from "@/lib/auth";

// The "Closed dates" admin tab posts here. Same cookie-to-bearer relay
// as the other admin routes: api/ does the real auth and validation.
export async function POST(request: Request) {
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_SESSION_COOKIE_NAME)?.value;
  if (!token) {
    return NextResponse.json({ errors: ["Unauthorized"] }, { status: 401 });
  }

  const body = await request.json().catch(() => ({}));
  const { startDate, endDate, reason } = body ?? {};
  if (typeof startDate !== "string" || typeof endDate !== "string") {
    return NextResponse.json({ errors: ["Start and end dates are required."] }, { status: 400 });
  }

  try {
    const result = await apiClient.createClosure(
      { startDate, endDate, ...(typeof reason === "string" && reason.trim() ? { reason } : {}) },
      token
    );
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    if (err instanceof ApiError) {
      return NextResponse.json({ errors: err.errors }, { status: err.status });
    }
    throw err;
  }
}
