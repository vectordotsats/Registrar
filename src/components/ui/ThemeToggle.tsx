"use client";

import { useSyncExternalStore } from "react";
import { Moon, Sun } from "lucide-react";

// Sun / moon switch for light and dark mode. The choice is saved on the
// device ("registrar_dark_mode") and applied before the page paints
// (theme-init script in the root layout).
const DARK_KEY = "registrar_dark_mode";

const subscribe = (cb: () => void) => {
  const mo = new MutationObserver(cb);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return () => mo.disconnect();
};
const isDarkNow = () => document.documentElement.classList.contains("dark");

export function setDarkMode(dark: boolean) {
  document.documentElement.classList.toggle("dark", dark);
  try {
    localStorage.setItem(DARK_KEY, String(dark));
  } catch {}
}

export default function ThemeToggle({ className = "" }: { className?: string }) {
  const dark = useSyncExternalStore(subscribe, isDarkNow, () => false);
  return (
    <button
      type="button"
      role="switch"
      aria-checked={dark}
      aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
      onClick={() => setDarkMode(!dark)}
      className={`relative inline-flex items-center w-[64px] h-8 rounded-full p-1 transition-colors cursor-pointer shrink-0 ${
        dark ? "bg-[#2a2547]" : "bg-amber-100"
      } ${className}`}
    >
      {/* sliding knob */}
      <span
        className={`absolute top-1 left-1 w-6 h-6 rounded-full shadow-sm transition-transform duration-300 ${
          dark ? "translate-x-8 bg-[#6C5CE7]" : "translate-x-0 bg-white/95"
        }`}
      />
      <Sun
        size={14}
        className={`relative z-10 ml-[5px] transition-colors ${dark ? "text-gray-500" : "text-amber-500"}`}
      />
      <Moon
        size={14}
        className={`relative z-10 ml-auto mr-[5px] transition-colors ${dark ? "text-white" : "text-gray-400"}`}
      />
    </button>
  );
}
