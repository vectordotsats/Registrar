"use client";

import { useEffect, useRef } from "react";

// Tapping the nav icon of the section you're already in sends this event, so
// the section can return to its main screen (e.g. from a warehouse's detail
// back to the warehouse list) — the URL alone doesn't change in that case.
export const NAV_HOME_EVENT = "registrar:nav-home";

export function goSectionHome(href: string) {
  window.dispatchEvent(new CustomEvent(NAV_HOME_EVENT, { detail: href }));
  window.scrollTo({ top: 0, behavior: "smooth" });
}

export function useNavHome(href: string, reset: () => void) {
  const resetRef = useRef(reset);
  useEffect(() => {
    resetRef.current = reset;
  });
  useEffect(() => {
    const onHome = (e: Event) => {
      if ((e as CustomEvent<string>).detail === href) resetRef.current();
    };
    window.addEventListener(NAV_HOME_EVENT, onHome);
    return () => window.removeEventListener(NAV_HOME_EVENT, onHome);
  }, [href]);
}
