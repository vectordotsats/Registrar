import "server-only";
import { createClient } from "@supabase/supabase-js";
import type { SupabaseClient } from "@supabase/supabase-js";
import { sessionIdFromToken } from "@/lib/session";

// After a sign-in: make this session the account's only one.
//  1. record it as users.active_session_id (other devices check this and
//     sign themselves out)
//  2. revoke every other session's refresh token
// `supabase` must be a server client carrying the new session (cookies).
export async function claimActiveSession(supabase: SupabaseClient) {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false as const, error: "Not signed in" };

  const {
    data: { session },
  } = await supabase.auth.getSession();
  const sid = sessionIdFromToken(session?.access_token);
  if (!sid) return { ok: false as const, error: "No session" };

  const admin = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } },
  );
  const { error } = await admin
    .from("users")
    .update({ active_session_id: sid })
    .eq("id", user.id);
  if (error) return { ok: false as const, error: error.message };

  await supabase.auth.signOut({ scope: "others" });
  return { ok: true as const };
}
