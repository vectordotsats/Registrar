import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { normaliseNgPhone } from "@/lib/phone";
import { createClient as createServerClient } from "@/lib/supabase-server";
import { claimActiveSession } from "@/lib/activeSession";

const admin = () =>
  createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } },
  );

// GET ?phone=… — is this number free for a new account? (sign-up form)
export async function GET(request: Request) {
  const phone = normaliseNgPhone(
    new URL(request.url).searchParams.get("phone") || "",
  );
  if (!phone) {
    return NextResponse.json(
      { error: "Enter a valid Nigerian phone number" },
      { status: 400 },
    );
  }
  const { data } = await admin()
    .from("users")
    .select("id")
    .eq("phone", phone)
    .limit(1);
  return NextResponse.json({ phone, available: !data?.length });
}

// POST { phone, password } — sign in with phone + password.
// The account's email never leaves the server: we look it up and sign in
// here, and the session comes back as cookies. Then this becomes the only
// signed-in device. Any mistake gets the same message.
export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const phone = normaliseNgPhone(String(body.phone ?? ""));
  const password = String(body.password ?? "");
  const wrong = NextResponse.json(
    { error: "Wrong phone number or password" },
    { status: 401 },
  );
  if (!phone || !password) return wrong;

  const { data } = await admin()
    .from("users")
    .select("email")
    .eq("phone", phone)
    .limit(1);
  const email = data?.[0]?.email;
  if (!email) return wrong;

  const supabase = await createServerClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return wrong;

  await claimActiveSession(supabase);
  return NextResponse.json({ ok: true });
}
