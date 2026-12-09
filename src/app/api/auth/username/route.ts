import { createClient } from "@supabase/supabase-js";
import { createHmac } from "crypto";
import { NextResponse } from "next/server";
import { normaliseBusinessCode } from "@/lib/businessCode";

// POST — resolve business code + username to the internal sign-in email.
//
// Usernames are only unique inside a business, so the business code is required.
// When there's no match we still answer 200 with a stand-in email that can never
// sign in, so the response doesn't reveal which codes or usernames exist — the
// sign-in step then fails with the same "wrong details" message either way.
export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const username = String(body.username ?? "").trim().toLowerCase();
  // Codes are lowercase letters and numbers only ("mamaputfoods2")
  const businessCode = normaliseBusinessCode(String(body.businessCode ?? ""));

  if (!username || !businessCode) {
    return NextResponse.json(
      { error: "Business code and username are required" },
      { status: 400 },
    );
  }

  const adminClient = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } },
  );

  const { data: business } = await adminClient
    .from("businesses")
    .select("id")
    .eq("code", businessCode)
    .limit(1);

  const businessId = business?.[0]?.id;

  if (businessId) {
    const { data: userRecord } = await adminClient
      .from("users")
      .select("email")
      .eq("business_id", businessId)
      .eq("username", username)
      .limit(1);

    const email = userRecord?.[0]?.email;
    if (email) return NextResponse.json({ email });
  }

  // Stand-in: same shape as a real internal email, stable for the same input.
  const fakeId = createHmac("sha256", process.env.SUPABASE_SERVICE_ROLE_KEY!)
    .update(`${businessCode}:${username}`)
    .digest("hex");
  const uuidLike = `${fakeId.slice(0, 8)}-${fakeId.slice(8, 12)}-4${fakeId.slice(13, 16)}-a${fakeId.slice(17, 20)}-${fakeId.slice(20, 32)}`;

  return NextResponse.json({ email: `${username}.${uuidLike}@registrar.internal` });
}
