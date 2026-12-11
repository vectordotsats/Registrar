"use client";

import { phoneDigits } from "@/lib/phone";

// Nigerian phone box: 🇳🇬 +234, then the 10-digit number. `value` is the
// digits after +234 ("8012345678"); pasting 0801… or +234801… also works.
// `action` puts a small button on the right (e.g. "Use Email").
export default function PhoneInput({
  value,
  onChange,
  action,
  autoFocus,
  required,
  id,
}: {
  value: string;
  onChange: (digits: string) => void;
  action?: React.ReactNode;
  autoFocus?: boolean;
  required?: boolean;
  id?: string;
}) {
  return (
    <div className="flex items-center gap-2 w-full px-4 rounded-xl border border-gray-300 focus-within:ring-2 focus-within:ring-[var(--color-primary)] focus-within:border-transparent">
      <span className="text-base leading-none" aria-hidden>
        🇳🇬
      </span>
      <span className="text-sm text-gray-900 font-medium">+234</span>
      <input
        id={id}
        type="tel"
        inputMode="numeric"
        autoComplete="tel-national"
        value={value}
        onChange={(e) => onChange(phoneDigits(e.target.value))}
        placeholder="8012345678"
        autoFocus={autoFocus}
        required={required}
        aria-label="Phone number"
        className="flex-1 min-w-0 py-3 bg-transparent text-sm text-gray-900 placeholder-gray-400 focus:outline-none"
      />
      {action}
    </div>
  );
}
