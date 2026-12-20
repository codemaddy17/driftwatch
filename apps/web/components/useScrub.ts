"use client";

import { useEffect, type RefObject } from "react";
import { progressOf } from "./StageCanvas";

/** Calls `apply` with a section's scroll progress while it is on screen. Skipped for reduced motion. */
export function useScrub(ref: RefObject<HTMLElement | null>, apply: (p: number) => void, measure?: () => void) {
  useEffect(() => {
    const el = ref.current;
    if (!el || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    el.dataset.live = "";
    let frame = 0;
    const run = () => {
      frame = 0;
      apply(progressOf(el));
    };
    const wake = () => {
      frame ||= requestAnimationFrame(run);
    };
    const resize = () => {
      measure?.();
      wake();
    };
    const io = new IntersectionObserver(([e]) => {
      if (e!.isIntersecting) addEventListener("scroll", wake, { passive: true });
      else removeEventListener("scroll", wake);
      wake();
    });
    void document.fonts.ready.then(resize);
    io.observe(el);
    addEventListener("resize", resize);
    return () => {
      io.disconnect();
      cancelAnimationFrame(frame);
      removeEventListener("scroll", wake);
      removeEventListener("resize", resize);
    };
    // `apply` and `measure` only touch refs, so the first ones stay valid.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
