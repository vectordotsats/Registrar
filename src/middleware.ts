import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { SIGNED_OUT_ELSEWHERE, sessionIdFromToken } from "@/lib/session";

export async function middleware(request: NextRequest) {
  let supabaseResponse = NextResponse.next({
    request,
  });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          supabaseResponse = NextResponse.next({
            request,
          });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  // One device at a time: if this account has since signed in on another
  // device, this session is stale — clear it and send to login with a reason.
  // (No check on /api so a fresh sign-in can claim its session.)
  const path = request.nextUrl.pathname;
  if (user && !path.startsWith("/api")) {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    const sid = sessionIdFromToken(session?.access_token);
    const { data: row } = await supabase
      .from("users")
      .select("active_session_id")
      .eq("id", user.id)
      .limit(1);
    const active = row?.[0]?.active_session_id as string | null | undefined;
    if (sid && active && active !== sid) {
      const url = request.nextUrl.clone();
      url.pathname = "/login";
      url.search = `?signedout=${SIGNED_OUT_ELSEWHERE}`;
      const res = path.startsWith("/login")
        ? NextResponse.next({ request })
        : NextResponse.redirect(url);
      request.cookies
        .getAll()
        .filter((c) => c.name.startsWith("sb-"))
        .forEach((c) => res.cookies.delete(c.name));
      return res;
    }
  }

  // If user is not logged in and trying to access protected routes
  if (
    !user &&
    !request.nextUrl.pathname.startsWith("/login") &&
    !request.nextUrl.pathname.startsWith("/register") &&
    !request.nextUrl.pathname.startsWith("/api") &&
    request.nextUrl.pathname !== "/"
  ) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }

  // If user is logged in and trying to access login page
  if (user && request.nextUrl.pathname.startsWith("/login")) {
    const url = request.nextUrl.clone();
    url.pathname = "/dashboard";
    return NextResponse.redirect(url);
  }

  // Redirect root to dashboard if logged in
  if (user && request.nextUrl.pathname === "/") {
    const url = request.nextUrl.clone();
    url.pathname = "/dashboard";
    return NextResponse.redirect(url);
  }

  return supabaseResponse;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|sw.js|.well-known|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};