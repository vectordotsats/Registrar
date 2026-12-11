import { NextResponse } from "next/server";
import { createClient as createServerClient } from "@/lib/supabase-server";
import { claimActiveSession } from "@/lib/activeSession";

// POST — called right after an email / username sign-in in the browser:
// make this the account's only signed-in device.
export async function POST() {
  const supabase = await createServerClient();
  const result = await claimActiveSession(supabase);
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 401 });
  }
  return NextResponse.json({ ok: true });
}
