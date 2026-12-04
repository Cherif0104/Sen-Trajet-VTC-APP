import { NextResponse } from "next/server";
import { getCurrentUser } from "@/server/auth";
import { homeFor } from "@/lib/permissions";

export async function GET() {
  const user = await getCurrentUser();
  const account = user ? { name: user.fullName, href: homeFor(user.role) } : null;
  return NextResponse.json({ account }, { headers: { "Cache-Control": "private, no-store" } });
}
