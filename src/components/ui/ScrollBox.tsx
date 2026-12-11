"use client";

import { useEffect, useRef, useState } from "react";

// A list that keeps a fixed height and scrolls inside itself, so long lists
// don't stretch the page. The bottom fades out while there's more to see.
export default function ScrollBox({
  children,
  maxHeight = "19rem",
  className = "",
}: {
  children: React.ReactNode;
  maxHeight?: string;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);

  const update = () => {
    const el = ref.current;
    if (el) setMore(el.scrollHeight - el.scrollTop - el.clientHeight > 4);
  };

  // Re-check when the content or the box changes size
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => update());
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    return () => ro.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      onScroll={update}
      style={{ maxHeight }}
      className={`overflow-y-auto overscroll-contain thin-scroll ${more ? "scroll-fade" : ""} ${className}`}
    >
      <div>{children}</div>
    </div>
  );
}
