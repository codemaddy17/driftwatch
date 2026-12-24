"use client";

import { useEffect, useRef, useState } from "react";

export function CopyButton({
  text,
  className,
  label = "Copy commands",
}: {
  text: string;
  className?: string;
  label?: string;
}) {
  const [state, setState] = useState<"idle" | "done" | "failed">("idle");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  async function copy() {
    let next: "done" | "failed" = "done";
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      next = "failed";
    }
    setState(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setState("idle"), 2000);
  }

  return (
    <button type="button" className={className} onClick={copy}>
      <span aria-live="polite">
        {state === "done" ? "Copied" : state === "failed" ? "Select the text to copy" : label}
      </span>
    </button>
  );
}
