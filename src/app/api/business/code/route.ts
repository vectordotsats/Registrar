import { createClient } from "@supabase/supabase-js";
import { createClient as createServerClient } from "@/lib/supabase-server";
import { NextResponse } from "next/server";
import { BUSINESS_CODE_MIN, normaliseBusinessCode } from "@/lib/businessCode";

// GET (admin only)
//   ?code=xyz  -> is this code free for my business?   { code, available }
//   ?name=Abc  -> first free code for this name         { code }
// Codes are unique across all businesses, which RLS hides from the admin,
// so this runs with the service role after checking who is asking.
export async function GET(request: Request) {
  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  const { data: profile } = await supabase
    .from("users")
    .select("role, business_id")
    .eq("id", user.id)
    .limit(1);
  const me = profile?.[0];
  if (me?.role !== "admin" || !me.business_id) {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const admin = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } },
  );

  const params = new URL(request.url).searchParams;

  const name = params.get("name");
  if (name !== null) {
    // Same generator the database uses for new businesses
    const { data, error } = await admin.rpc("generate_business_code", {
      p_name: name,
      p_exclude: me.business_id,
    });
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return NextResponse.json({ code: data as string });
  }

  const code = normaliseBusinessCode(params.get("code") ?? "");
  if (code.length < BUSINESS_CODE_MIN) {
    return NextResponse.json({ code, available: false });
  }

  const { data: taken } = await admin
    .from("businesses")
    .select("id")
    .eq("code", code)
    .neq("id", me.business_id)
    .limit(1);

  return NextResponse.json({ code, available: !taken?.length });
}
