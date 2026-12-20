"use client";

import { useEffect, useRef } from "react";
import type { Stage, StageState } from "./scene";

/** How far a tall section with a pinned child has been scrolled, 0..1. */
export function progressOf(el: Element): number {
  const r = el.getBoundingClientRect();
  return Math.min(1, Math.max(0, -r.top / Math.max(1, r.height - innerHeight)));
}

/**
 * One fixed canvas behind the page, driven by scroll. Sections marked `data-scene` are
 * transparent and show through to it. Without WebGL, or with reduced motion, it never starts
 * and the page shows its plain headings instead.
 */
export function StageCanvas() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current!;
    const root = document.documentElement;
    const still = matchMedia("(prefers-reduced-motion: reduce)");
    if (still.matches) return;

    const scenes = [...document.querySelectorAll<HTMLElement>("[data-scene]")];
    const captions = [...document.querySelectorAll<HTMLElement>("[data-from]")].map((el) => ({
      el,
      from: Number(el.dataset.from),
      to: Number(el.dataset.to),
    }));
    let stage: Stage | undefined;
    let gone = false;
    let frame = 0;
    let last = 0;
    const now: StageState = { scene: "open", p: 0, x: 0, y: 0 };
    const want: StageState = { ...now };

    const read = () => {
      const on = scenes.find((s) => {
        const r = s.getBoundingClientRect();
        return r.top < innerHeight && r.bottom > 0;
      });
      if (!on) return false;
      want.scene = on.dataset.scene as StageState["scene"];
      // The closing scene starts assembling as soon as it enters the screen.
      const r = on.getBoundingClientRect();
      want.p =
        want.scene === "open" ? progressOf(on) : Math.min(1, Math.max(0, (innerHeight - r.top) / r.height));
      return true;
    };

    const tick = (time: number) => {
      frame = 0;
      if (!stage || !read()) {
        last = 0;
        return;
      }
      const k = last ? 1 - Math.exp(-(time - last) / 90) : 1;
      last = time;
      if (now.scene !== want.scene) {
        now.scene = want.scene;
        now.p = want.p;
      }
      now.p += (want.p - now.p) * k;
      now.x += (want.x - now.x) * k * 0.6;
      now.y += (want.y - now.y) * k * 0.6;
      stage.render(now);
      for (const c of captions) c.el.toggleAttribute("data-on", now.p >= c.from && now.p <= c.to);
      const moving = Math.abs(want.p - now.p) + Math.abs(want.x - now.x) + Math.abs(want.y - now.y) > 0.0006;
      if (moving) wake();
      else last = 0;
    };
    const wake = () => {
      if (!frame && stage) frame = requestAnimationFrame(tick);
    };
    const onPointer = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      want.x = (e.clientX / innerWidth) * 2 - 1;
      want.y = (e.clientY / innerHeight) * 2 - 1;
      wake();
    };
    const onResize = () => {
      stage?.resize();
      wake();
    };
    const stop = () => {
      gone = true;
      cancelAnimationFrame(frame);
      delete root.dataset.stage;
      stage?.dispose();
      stage = undefined;
    };

    const lite = innerWidth < 768 || (navigator.hardwareConcurrency ?? 8) <= 4;
    import("./scene")
      .then((mod) => mod.createStage(canvas, lite))
      .then((s) => {
        if (gone) return s.dispose();
        stage = s;
        root.dataset.stage = "on";
        s.resize();
        wake();
      })
      .catch(() => {
        // No WebGL: the plain headings stay.
      });

    addEventListener("scroll", wake, { passive: true });
    addEventListener("pointermove", onPointer, { passive: true });
    addEventListener("resize", onResize);
    still.addEventListener("change", stop);
    canvas.addEventListener("webglcontextlost", stop);
    return () => {
      removeEventListener("scroll", wake);
      removeEventListener("pointermove", onPointer);
      removeEventListener("resize", onResize);
      still.removeEventListener("change", stop);
      canvas.removeEventListener("webglcontextlost", stop);
      stop();
    };
  }, []);

  return <canvas ref={ref} className="stage" aria-hidden="true" />;
}
