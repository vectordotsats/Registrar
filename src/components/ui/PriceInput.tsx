"use client";

import { forwardRef } from "react";

// Naira price box: ₦ sign, commas as you type, number keypad on phones.
// Works in whole naira; `value` / `onChange` use plain digits ("12500").
const PriceInput = forwardRef<
  HTMLInputElement,
  {
    value: string;
    onChange: (digits: string) => void;
    placeholder?: string;
    className?: string;
    autoFocus?: boolean;
    onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
    onBlur?: () => void;
    ariaLabel?: string;
  }
>(function PriceInput(
  { value, onChange, placeholder = "0", className = "", autoFocus, onKeyDown, onBlur, ariaLabel },
  ref,
) {
  const shown = value ? Number(value).toLocaleString("en-NG") : "";
  return (
    <div className={`relative ${className}`}>
      <span className="absolute left-4 top-1/2 -translate-y-1/2 text-sm text-gray-400 pointer-events-none">
        ₦
      </span>
      <input
        ref={ref}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        aria-label={ariaLabel}
        value={shown}
        autoFocus={autoFocus}
        onKeyDown={onKeyDown}
        onBlur={onBlur}
        onChange={(e) =>
          onChange(e.target.value.replace(/\D/g, "").replace(/^0+(?=\d)/, "").slice(0, 12))
        }
        placeholder={placeholder}
        className="w-full pl-9 pr-4 py-3 rounded-xl border border-gray-300 text-sm text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)] focus:border-transparent"
      />
    </div>
  );
});

export default PriceInput;
