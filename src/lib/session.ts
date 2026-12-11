// One device at a time: every sign-in records its session id on the user's
// row (users.active_session_id). Any other session that sees a different id
// signs itself out (middleware on page loads, AuthProvider while open).

// The session id inside a Supabase access token (the "session_id" claim)
export function sessionIdFromToken(token?: string | null): string | null {
  if (!token) return null;
  try {
    const part = token.split(".")[1];
    const json = atob(part.replace(/-/g, "+").replace(/_/g, "/"));
    return (JSON.parse(json).session_id as string) || null;
  } catch {
    return null;
  }
}

export const SIGNED_OUT_ELSEWHERE = "elsewhere";
