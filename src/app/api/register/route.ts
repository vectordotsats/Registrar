import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { normaliseNgPhone } from "@/lib/phone";

export async function POST(request: Request) {
  const { name, email, password, businessName, phone: rawPhone } =
    await request.json();

  if (!name || !email || !password || !businessName) {
    return NextResponse.json({ error: "All fields are required" }, { status: 400 });
  }

  // Phone is optional here (older app versions don't send it), but must be
  // a valid Nigerian number when given
  const phone = rawPhone ? normaliseNgPhone(String(rawPhone)) : null;
  if (rawPhone && !phone) {
    return NextResponse.json(
      { error: "Enter a valid Nigerian phone number" },
      { status: 400 },
    );
  }

  if (password.length < 6) {
    return NextResponse.json({ error: "Password must be at least 6 characters" }, { status: 400 });
  }

  const adminClient = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );

  // 1. Create the business first. The database gives it a code from its name
  //    (migration 07). Retry if another business grabbed the same code at the
  //    same instant.
  let business = null;
  let bizError = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await adminClient
      .from("businesses")
      .insert({ name: businessName.trim() })
      .select()
      .single();
    business = res.data;
    bizError = res.error;
    if (!bizError || bizError.code !== "23505") break;
  }

  if (bizError || !business) {
    return NextResponse.json({ error: bizError?.message || "Failed to create business" }, { status: 400 });
  }

  // 2. Create the auth user with business_id in metadata
  const { data: newUser, error: userError } = await adminClient.auth.admin.createUser({
    email: email.trim().toLowerCase(),
    password,
    email_confirm: true,
    user_metadata: {
      name: name.trim(),
      role: "admin",
      business_id: business.id,
    },
  });

  if (userError) {
    // Clean up the business if user creation fails
    await adminClient.from("businesses").delete().eq("id", business.id);
    return NextResponse.json({ error: userError.message }, { status: 400 });
  }

  // 3. Update the business with the creator's ID
  await adminClient
    .from("businesses")
    .update({ created_by: newUser.user.id })
    .eq("id", business.id);

  // 4. Make sure the owner's profile row is explicitly marked admin,
  //    and store their username (don't depend on the DB trigger's default).
  await adminClient
    .from("users")
    .update({
      role: "admin",
      business_id: business.id,
      username: name.trim().toLowerCase(),
    })
    .eq("id", newUser.user.id);

  // 5. Phone (unique; checked before the email code, so a clash here means
  //    someone took it in the last few minutes — the account still works)
  if (phone) {
    const { error: phoneError } = await adminClient
      .from("users")
      .update({ phone })
      .eq("id", newUser.user.id);
    if (phoneError) {
      return NextResponse.json({
        success: true,
        warning: "Your phone number couldn't be saved — add it in My Profile.",
      });
    }
  }

  return NextResponse.json({ success: true });
}