"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Eye, EyeOff } from "lucide-react";

// Swipeable summary cards at the top of Home (PiggyVest-style): one big
// number per card, moves on by itself, pauses while you touch it.
// A card marked `hideable` gets an eye toggle (for money values); the choice
// is remembered on the device.

export interface HeroAction {
  label: string;
  href?: string;
  onClick?: () => void;
  primary?: boolean;
}

export interface HeroSlide {
  key: string;
  label: string;
  value: React.ReactNode;
  valueSuffix?: React.ReactNode;
  sub?: React.ReactNode;
  tone: "purple" | "blue" | "green" | "teal" | "amber";
  smallValue?: boolean; // for long money values
  icon?: React.ReactNode;
  actions?: HeroAction[];
  hideable?: boolean;
}

const TONES: Record<HeroSlide["tone"], string> = {
  purple: "from-[#6C5CE7] to-[#5A4BD1]",
  blue: "from-[#2F6BFF] to-[#1F4FD6]",
  green: "from-[#0E9F6E] to-[#057A55]",
  teal: "from-[#0891B2] to-[#0E7490]",
  amber: "from-[#F59E0B] to-[#D97706]",
};

const AUTO_MS = 5000; // time on each card
const RESUME_MS = 8000; // pause after the user touches the carousel
const HIDE_KEY = "registrar.hideValues";

export default function HeroCarousel({ slides }: { slides: HeroSlide[] }) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const pausedUntil = useRef(0);
  const [hidden, setHidden] = useState(() => {
    if (typeof window === "undefined") return false;
    try {
      return localStorage.getItem(HIDE_KEY) === "1";
    } catch {
      return false;
    }
  });

  const goTo = useCallback((i: number) => {
    const el = trackRef.current;
    if (!el) return;
    el.scrollTo({ left: i * el.clientWidth, behavior: "smooth" });
  }, []);

  // event.timeStamp is on the same clock as performance.now()
  const pause = (e: React.SyntheticEvent) => {
    pausedUntil.current = e.timeStamp + RESUME_MS;
  };

  // Move on by itself (not when the user prefers less motion, the tab is
  // hidden, or they've just touched it)
  useEffect(() => {
    if (slides.length < 2) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setInterval(() => {
      const el = trackRef.current;
      if (!el || document.hidden || performance.now() < pausedUntil.current)
        return;
      const current = Math.round(el.scrollLeft / el.clientWidth);
      goTo((current + 1) % slides.length);
    }, AUTO_MS);
    return () => clearInterval(t);
  }, [slides.length, goTo]);

  const onScroll = () => {
    const el = trackRef.current;
    if (el) setIndex(Math.round(el.scrollLeft / el.clientWidth));
  };

  const toggleHidden = () => {
    setHidden((h) => {
      try {
        localStorage.setItem(HIDE_KEY, h ? "0" : "1");
      } catch {}
      return !h;
    });
  };

  return (
    <section
      aria-roledescription="carousel"
      aria-label="Summary"
      className="mb-6"
      onPointerDown={pause}
      onMouseEnter={pause}
      onFocus={pause}
    >
      <div
        ref={trackRef}
        onScroll={onScroll}
        className="flex overflow-x-auto snap-x snap-mandatory no-scrollbar rounded-3xl"
      >
        {slides.map((s, i) => (
          <div
            key={s.key}
            role="group"
            aria-roledescription="slide"
            aria-label={`${i + 1} of ${slides.length}: ${s.label}`}
            className={`relative w-full shrink-0 snap-center overflow-hidden bg-gradient-to-br ${TONES[s.tone]} text-white px-5 pt-5 pb-5 min-h-[11.5rem] flex flex-col`}
          >
            {/* soft shapes */}
            <div className="pointer-events-none absolute -top-12 -right-10 w-44 h-44 rounded-full bg-white/10" />
            <div className="pointer-events-none absolute -bottom-16 right-20 w-32 h-32 rounded-full bg-white/5" />

            <div className="relative flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-black/15 px-3 py-1 text-xs font-medium">
                {s.icon}
                {s.label}
              </span>
              {s.hideable && (
                <button
                  onClick={toggleHidden}
                  aria-label={hidden ? "Show value" : "Hide value"}
                  className="p-1.5 rounded-full hover:bg-white/15 cursor-pointer"
                >
                  {hidden ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              )}
            </div>

            <div className="relative mt-3 flex items-baseline gap-2 flex-wrap">
              <span
                className={`${s.smallValue ? "text-2xl" : "text-3xl"} font-bold tracking-tight break-all`}
              >
                {s.hideable && hidden ? "••••••" : s.value}
              </span>
              {s.valueSuffix && (
                <span className="text-sm text-white/80">{s.valueSuffix}</span>
              )}
            </div>
            {s.sub && (
              <div className="relative mt-1 text-sm text-white/85">{s.sub}</div>
            )}

            {s.actions && s.actions.length > 0 && (
              <div className="relative mt-auto pt-4 flex gap-2">
                {s.actions.map((a) => {
                  const cls = `inline-flex items-center justify-center px-4 py-2 rounded-full text-xs font-semibold transition active:scale-95 cursor-pointer ${
                    a.primary
                      ? "bg-white/95 text-gray-900 hover:bg-white"
                      : "bg-white/15 text-white hover:bg-white/25"
                  }`;
                  return a.href ? (
                    <Link key={a.label} href={a.href} className={cls}>
                      {a.label}
                    </Link>
                  ) : (
                    <button key={a.label} onClick={a.onClick} className={cls}>
                      {a.label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        ))}
      </div>

      {slides.length > 1 && (
        <div className="flex justify-center gap-1.5 mt-3">
          {slides.map((s, i) => (
            <button
              key={s.key}
              onClick={(e) => {
                pause(e);
                goTo(i);
              }}
              aria-label={`Show ${s.label}`}
              aria-current={i === index}
              className={`h-1.5 rounded-full transition-all cursor-pointer ${
                i === index
                  ? "w-5 bg-[var(--color-primary)]"
                  : "w-1.5 bg-gray-300"
              }`}
            />
          ))}
        </div>
      )}
    </section>
  );
}
