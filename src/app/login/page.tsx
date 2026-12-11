"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { createClient } from "@/lib/supabase-browser";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { normaliseBusinessCode } from "@/lib/businessCode";
import { normaliseNgPhone } from "@/lib/phone";
import { SIGNED_OUT_ELSEWHERE } from "@/lib/session";
import PhoneInput from "@/components/ui/PhoneInput";
import ThemeToggle from "@/components/ui/ThemeToggle";

const CODES_KEY = "registrar.businessCodes";

const normaliseCode = normaliseBusinessCode;

const noSubscribe = () => () => {};
const readSavedCodes = () => {
  try {
    return localStorage.getItem(CODES_KEY) || "[]";
  } catch {
    return "[]";
  }
};
const readLinkCode = () =>
  new URLSearchParams(window.location.search).get("code") || "";
const readSignedOut = () =>
  new URLSearchParams(window.location.search).get("signedout") || "";
// Phone or email on the Phone / Email tab — last choice remembered
const WITH_KEY = "registrar.loginWith";
const readLoginWith = () => {
  try {
    return localStorage.getItem(WITH_KEY) || "phone";
  } catch {
    return "phone";
  }
};

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const router = useRouter();
  const supabase = createClient();
  const [loginMode, setLoginMode] = useState<"email" | "username">("username");
  const [username, setUsername] = useState("");
  const [phone, setPhone] = useState("");
  const savedWith = useSyncExternalStore(noSubscribe, readLoginWith, () => "phone");
  const [pickedWith, setPickedWith] = useState<"phone" | "email" | null>(null);
  const loginWith = pickedWith ?? (savedWith === "email" ? "email" : "phone");
  const switchWith = (w: "phone" | "email") => {
    setPickedWith(w);
    setError("");
    try {
      localStorage.setItem(WITH_KEY, w);
    } catch {}
  };
  const signedOut = useSyncExternalStore(noSubscribe, readSignedOut, () => "");
  // Business codes used on this device (most recent first). The last one is
  // filled in for the user; the rest show as suggestions on the field.
  // A shared link like /login?code=mamaputfoods fills it in too.
  const savedRaw = useSyncExternalStore(noSubscribe, readSavedCodes, () => "[]");
  const linkCode = useSyncExternalStore(noSubscribe, readLinkCode, () => "");
  const savedCodes = useMemo<string[]>(() => {
    try {
      const v = JSON.parse(savedRaw);
      return Array.isArray(v) ? v : [];
    } catch {
      return [];
    }
  }, [savedRaw]);
  const [typedCode, setTypedCode] = useState<string | null>(null);
  const businessCode =
    typedCode ?? (normaliseCode(linkCode) || savedCodes[0] || "");

  const rememberCode = (code: string) => {
    const codes = [code, ...savedCodes.filter((c) => c !== code)].slice(0, 5);
    try {
      localStorage.setItem(CODES_KEY, JSON.stringify(codes));
    } catch {}
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");

    // Phone + password: the server signs in (the account's email never
    // reaches the browser) and makes this the only signed-in device
    if (loginMode === "email" && loginWith === "phone") {
      if (!normaliseNgPhone(phone)) {
        setError("Enter a valid Nigerian phone number");
        setLoading(false);
        return;
      }
      const res = await fetch("/api/auth/phone", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone, password }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error || "Wrong phone number or password");
        setLoading(false);
        return;
      }
      router.push("/dashboard");
      router.refresh();
      return;
    }

    let loginEmail = email;

    // If username mode, look up the internal email first
    if (loginMode === "username") {
      const res = await fetch("/api/auth/username", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          businessCode: normaliseCode(businessCode),
          username: username.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Wrong business code, username or password");
        setLoading(false);
        return;
      }
      loginEmail = data.email;
    }

    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: loginEmail,
      password,
    });

    if (signInError) {
      setError(
        loginMode === "username"
          ? "Wrong business code, username or password"
          : "Invalid credentials",
      );
      setLoading(false);
      return;
    }

    if (loginMode === "username") rememberCode(normaliseCode(businessCode));

    // Make this the only signed-in device (others sign out)
    await fetch("/api/auth/session", { method: "POST" }).catch(() => {});

    router.push("/dashboard");
    router.refresh();
  };

  return (
    <div className="min-h-screen flex">
      {/* Left panel — branding (hidden on mobile) */}
      <div className="hidden lg:flex lg:w-1/2 bg-[var(--color-primary)] relative overflow-hidden items-center justify-center">
        {/* Decorative circles */}
        <div className="absolute top-[-80px] right-[-80px] w-64 h-64 rounded-full bg-white/5" />
        <div className="absolute bottom-[-120px] left-[-60px] w-96 h-96 rounded-full bg-white/5" />
        <div className="absolute top-1/3 left-1/4 w-32 h-32 rounded-full bg-white/5" />

        <div className="relative z-10 max-w-md px-12">
          <img
            src="/icon.svg"
            alt="Registrar"
            className="w-16 h-16 rounded-2xl mb-8"
          />
          <h2 className="text-4xl font-bold text-white mb-4 leading-tight">
            Every unit,
            <br />
            every location.
          </h2>
          <p className="text-white/70 text-lg leading-relaxed">
            Track stock across all your warehouses, record every movement, and
            always know exactly what&apos;s where — all from one place.
          </p>
        </div>
      </div>

      {/* Right panel — login form */}
      <div className="w-full lg:w-1/2 flex flex-col items-center justify-center bg-gray-50 px-6 py-8">

        <div className="w-full max-w-sm">
          <div className="flex justify-end mb-4">
            <ThemeToggle />
          </div>
          {signedOut === SIGNED_OUT_ELSEWHERE && (
            <div className="mb-4 px-4 py-3 rounded-xl bg-amber-50 border border-amber-100 text-sm text-amber-700 dark:text-amber-300">
              You were signed out because your account was signed in on
              another device.
            </div>
          )}
          <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-8">
            <h2 className="text-xl font-semibold text-gray-900 mb-1">
              Welcome back
            </h2>
            <p className="text-sm text-gray-500 mb-8">
              Sign in to your account
            </p>

            {/* Login mode toggle */}
            <div className="flex gap-1 bg-gray-100 rounded-xl p-1 mb-6">
              <button
                type="button"
                onClick={() => setLoginMode("username")}
                className={`flex-1 py-2 rounded-lg text-sm font-medium transition-all cursor-pointer ${loginMode === "username" ? "bg-white text-gray-900 shadow-sm" : "text-gray-500"}`}
              >
                Username
              </button>
              <button
                type="button"
                onClick={() => setLoginMode("email")}
                className={`flex-1 py-2 rounded-lg text-sm font-medium transition-all cursor-pointer ${loginMode === "email" ? "bg-white text-gray-900 shadow-sm" : "text-gray-500"}`}
              >
                Phone / Email
              </button>
            </div>

            <form onSubmit={handleLogin} className="space-y-5">
              {/* Email */}
              {loginMode === "email" ? (
                loginWith === "phone" ? (
                  <div>
                    <label
                      htmlFor="login-phone"
                      className="block text-sm font-medium text-gray-700 mb-2"
                    >
                      Phone number
                    </label>
                    <PhoneInput
                      id="login-phone"
                      value={phone}
                      onChange={setPhone}
                      required
                      action={
                        <SwitchPill onClick={() => switchWith("email")}>
                          Use Email
                        </SwitchPill>
                      }
                    />
                  </div>
                ) : (
                  <div>
                    <label
                      htmlFor="login-email"
                      className="block text-sm font-medium text-gray-700 mb-2"
                    >
                      Email address
                    </label>
                    <div className="flex items-center gap-2 w-full pr-3 rounded-xl border border-gray-300 focus-within:ring-2 focus-within:ring-[var(--color-primary)] focus-within:border-transparent">
                      <input
                        id="login-email"
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@example.com"
                        required
                        className="flex-1 min-w-0 pl-4 py-3 bg-transparent text-sm text-gray-900 placeholder-gray-400 focus:outline-none"
                      />
                      <SwitchPill onClick={() => switchWith("phone")}>
                        Use Phone
                      </SwitchPill>
                    </div>
                  </div>
                )
              ) : (
                <>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Business code
                  </label>
                  <input
                    type="text"
                    value={businessCode}
                    onChange={(e) =>
                      setTypedCode(normaliseCode(e.target.value))
                    }
                    list="saved-business-codes"
                    placeholder="e.g. mamaputfoods"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    required
                    className="w-full px-4 py-3 rounded-xl border border-gray-300 text-sm text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)] focus:border-transparent"
                  />
                  <datalist id="saved-business-codes">
                    {savedCodes.map((c) => (
                      <option key={c} value={c} />
                    ))}
                  </datalist>
                  <p className="text-xs text-gray-400 mt-1">
                    Ask your admin if you don&apos;t have it
                  </p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Username
                  </label>
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Enter your username"
                    autoCapitalize="none"
                    autoCorrect="off"
                    required
                    className="w-full px-4 py-3 rounded-xl border border-gray-300 text-sm text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)] focus:border-transparent"
                  />
                </div>
                </>
              )}

              {/* Password */}
              <div>
                <label
                  htmlFor="password"
                  className="block text-sm font-medium text-gray-700 mb-2"
                >
                  Password
                </label>
                <div className="relative">
                  <input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    required
                    className="w-full px-4 py-3 rounded-xl border border-gray-300 text-sm text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)] focus:border-transparent transition-shadow pr-12"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 p-1"
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>

              {/* Error */}
              {error && (
                <div className="bg-red-50 text-red-600 text-sm px-4 py-3 rounded-xl border border-red-100">
                  {error}
                </div>
              )}

              {/* Submit */}
              <button
                type="submit"
                disabled={loading}
                className="w-full bg-[var(--color-primary)] hover:bg-[var(--color-primary-dark)] text-white font-medium py-3 px-4 rounded-xl transition-colors disabled:opacity-60 disabled:cursor-not-allowed flex items-center justify-center gap-2 text-sm shadow-sm cursor-pointer"
              >
                {loading ? (
                  <>
                    <Loader2 size={18} className="animate-spin" />
                    Signing in...
                  </>
                ) : (
                  "Sign in"
                )}
              </button>
            </form>
          </div>

          <p className="text-center text-sm text-gray-500 mt-6">
            Don&apos;t have an account?{" "}
            <a
              href="/register"
              className="text-[var(--color-primary)] font-bold hover:underline"
            >
              Create one
            </a>
          </p>
        </div>
      </div>
    </div>
  );
}

// Small pill inside a field to switch between phone and email
function SwitchPill({
  onClick,
  children,
}: {
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="shrink-0 px-3 py-1.5 rounded-full text-xs font-medium bg-[var(--color-primary-light)] text-[var(--color-primary)] hover:opacity-90 cursor-pointer"
    >
      {children}
    </button>
  );
}
