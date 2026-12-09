"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Check,
  CircleCheck,
  CircleX,
  Copy,
  Loader2,
  Share2,
  Sparkles,
  Store,
} from "lucide-react";
import {
  BUSINESS_CODE_MAX,
  BUSINESS_CODE_MIN,
  normaliseBusinessCode,
} from "@/lib/businessCode";

type CodeStatus = "current" | "short" | "checking" | "available" | "taken";

const inputClass =
  "w-full px-4 py-3 rounded-xl border border-gray-200 text-sm text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)] focus:border-transparent";

export default function BusinessDetails({
  initialName,
  initialCode,
  onSaved,
}: {
  initialName: string;
  initialCode: string;
  onSaved: (name: string, code: string) => void;
}) {
  // Saved values (what staff use right now) vs the edits on screen
  const [savedName, setSavedName] = useState(initialName);
  const [savedCode, setSavedCode] = useState(initialCode);
  const [name, setName] = useState(initialName);
  const [code, setCode] = useState(initialCode);

  const [checked, setChecked] = useState<{ code: string; available: boolean } | null>(null);
  const [suggested, setSuggested] = useState<{ name: string; code: string } | null>(null);

  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const codeChanged = code !== savedCode;
  const nameChanged = name.trim() !== savedName;
  const dirty = codeChanged || nameChanged;

  const status: CodeStatus = !codeChanged
    ? "current"
    : code.length < BUSINESS_CODE_MIN
      ? "short"
      : checked?.code === code
        ? checked.available
          ? "available"
          : "taken"
        : "checking";

  // Is the new code free? (debounced while typing)
  useEffect(() => {
    if (!codeChanged || code.length < BUSINESS_CODE_MIN) return;
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/business/code?code=${encodeURIComponent(code)}`);
        const data = await res.json();
        if (res.ok) setChecked({ code, available: !!data.available });
      } catch {}
    }, 400);
    return () => clearTimeout(t);
  }, [code, codeChanged]);

  // When the name changes, offer a matching code (first free one, e.g. "newname2")
  useEffect(() => {
    const trimmed = name.trim();
    if (!trimmed || trimmed === savedName) return;
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/business/code?name=${encodeURIComponent(trimmed)}`);
        const data = await res.json();
        if (res.ok && data.code) setSuggested({ name: trimmed, code: data.code });
      } catch {}
    }, 500);
    return () => clearTimeout(t);
  }, [name, savedName]);

  const suggestion =
    nameChanged && suggested?.name === name.trim() && suggested.code !== code
      ? suggested.code
      : null;

  const canSave =
    dirty &&
    !saving &&
    name.trim().length > 0 &&
    (status === "current" || status === "available");

  const save = async () => {
    setMsg(null);
    setSaving(true);
    const res = await fetch("/api/staff/profile", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "update_business",
        businessName: name,
        ...(codeChanged ? { businessCode: code } : {}),
      }),
    });
    const data = await res.json().catch(() => ({}));
    setSaving(false);

    if (!res.ok) {
      setMsg({ ok: false, text: data.error || "Failed to save" });
      if (res.status === 409) setChecked({ code, available: false });
      return;
    }

    const newName = data.business?.name ?? name.trim();
    const newCode = data.business?.code ?? code;
    setSavedName(newName);
    setSavedCode(newCode);
    setName(newName);
    setCode(newCode);
    onSaved(newName, newCode);
    setMsg({
      ok: true,
      text: codeChanged
        ? "Saved. Share the new business code with your staff."
        : "Saved",
    });
  };

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(savedCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  };

  const shareCode = async () => {
    const url = `${window.location.origin}/login?code=${savedCode}`;
    const text = `Sign in to ${savedName} on Registrar.\nBusiness code: ${savedCode}\n${url}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: "Registrar sign-in", text });
      } catch {}
    } else {
      try {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      } catch {}
    }
  };

  return (
    <div className="space-y-4">
      {/* Identity card — what staff see / need */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[var(--color-primary)] to-[var(--color-primary-dark)] p-5 text-white shadow-sm">
        <div className="absolute -top-10 -right-10 w-36 h-36 rounded-full bg-white/10" />
        <div className="absolute -bottom-14 right-16 w-28 h-28 rounded-full bg-white/5" />

        <div className="relative flex items-center gap-4">
          <div className="w-14 h-14 rounded-2xl bg-white/15 flex items-center justify-center text-xl font-semibold shrink-0">
            {savedName ? savedName.charAt(0).toUpperCase() : <Store size={24} />}
          </div>
          <div className="min-w-0">
            <p className="text-lg font-semibold truncate">{savedName || "Your business"}</p>
            <p className="text-xs text-white/70">Business code</p>
            <p className="font-mono text-base font-medium tracking-wide break-all">
              {savedCode || "—"}
            </p>
          </div>
        </div>

        {savedCode && (
          <div className="relative flex gap-2 mt-4">
            <button
              type="button"
              onClick={copyCode}
              className="flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-xs font-medium bg-white/15 hover:bg-white/25 transition-colors cursor-pointer"
            >
              {copied ? <Check size={14} /> : <Copy size={14} />}
              {copied ? "Copied" : "Copy code"}
            </button>
            <button
              type="button"
              onClick={shareCode}
              className="flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-xs font-medium bg-white text-[var(--color-primary)] hover:bg-white/90 transition-colors cursor-pointer"
            >
              <Share2 size={14} /> Share with staff
            </button>
          </div>
        )}
      </div>

      {/* Edit card */}
      <div className="bg-white rounded-2xl border border-gray-200 p-5 space-y-5">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">
            Business name
          </label>
          <input
            type="text"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setMsg(null);
            }}
            placeholder="e.g. Mama Put Foods"
            className={inputClass}
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">
            Business code
          </label>
          <div className="relative">
            <input
              type="text"
              value={code}
              onChange={(e) => {
                setCode(normaliseBusinessCode(e.target.value));
                setMsg(null);
              }}
              maxLength={BUSINESS_CODE_MAX}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              className={`${inputClass} font-mono pr-11`}
            />
            <span className="absolute right-4 top-1/2 -translate-y-1/2">
              {status === "checking" && (
                <Loader2 size={18} className="animate-spin text-gray-400" />
              )}
              {status === "available" && (
                <CircleCheck size={18} className="text-green-500" />
              )}
              {(status === "taken" || status === "short") && (
                <CircleX size={18} className="text-red-500" />
              )}
            </span>
          </div>

          <p
            className={`text-xs mt-1.5 ${
              status === "taken" || status === "short"
                ? "text-red-500"
                : status === "available"
                  ? "text-green-600"
                  : "text-gray-400"
            }`}
          >
            {status === "current" &&
              "Staff type this with their username and password. Letters and numbers only."}
            {status === "short" &&
              `At least ${BUSINESS_CODE_MIN} letters or numbers`}
            {status === "checking" && "Checking…"}
            {status === "available" && "Available"}
            {status === "taken" && "Taken by another business — try adding a number"}
          </p>

          {suggestion && (
            <button
              type="button"
              onClick={() => {
                setCode(suggestion);
                setMsg(null);
              }}
              className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium bg-[var(--color-primary-light)] text-[var(--color-primary)] cursor-pointer"
            >
              <Sparkles size={13} />
              Match new name: <span className="font-mono">{suggestion}</span>
            </button>
          )}

          {codeChanged && (
            <div className="mt-3 flex gap-2.5 px-3.5 py-3 rounded-xl bg-amber-50 border border-amber-100 text-xs text-amber-700 dark:text-amber-300">
              <AlertTriangle size={15} className="shrink-0 mt-0.5" />
              <p>
                Staff will need the new code the next time they sign in.
                Anyone signed in now stays signed in.
              </p>
            </div>
          )}
        </div>
      </div>

      {msg && (
        <div
          className={`px-4 py-3 rounded-xl text-sm border ${
            msg.ok
              ? "bg-green-50 text-green-600 border-green-100"
              : "bg-red-50 text-red-600 border-red-100"
          }`}
        >
          {msg.text}
        </div>
      )}

      <button
        onClick={save}
        disabled={!canSave}
        className="w-full py-3 bg-[var(--color-primary)] hover:bg-[var(--color-primary-dark)] text-white rounded-xl text-sm font-medium cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 shadow-sm"
      >
        {saving && <Loader2 size={16} className="animate-spin" />}
        {saving ? "Saving..." : dirty ? "Save changes" : "No changes"}
      </button>
    </div>
  );
}
