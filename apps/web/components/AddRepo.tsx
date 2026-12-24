"use client";

import { useActionState } from "react";
import { addWatch, type WatchState } from "@/app/actions";
import s from "./Account.module.css";
import { CopyButton } from "./CopyButton";

/** Adds a watched repo, then shows its token once with the two setup steps. */
export function AddRepo({ workflow }: { workflow: string }) {
  const [state, run, pending] = useActionState<WatchState, FormData>(addWatch, {});

  if (state.token) {
    return (
      <div className={s.panel} role="status">
        <p>
          <strong>Now watching {state.name}.</strong> Two steps in that repo on GitHub:
        </p>
        <p>
          1. In <em>Settings → Secrets and variables → Actions</em>, add a secret named{" "}
          <code>DRIFTWATCH_TOKEN</code> with this value. It&rsquo;s shown only once.
        </p>
        <pre tabIndex={0} aria-label="Report token">
          <code>{state.token}</code>
        </pre>
        <CopyButton text={state.token} className={s.copy} label="Copy token" />
        <p>
          2. Commit this as <code>.github/workflows/driftwatch.yml</code>. It checks the repo every day and on
          each push, and sends us only the results.
        </p>
        <pre tabIndex={0} aria-label="Workflow file">
          <code>{workflow}</code>
        </pre>
        <CopyButton text={workflow} className={s.copy} label="Copy workflow" />
      </div>
    );
  }

  return (
    <form action={run} className={s.panel}>
      <label>
        Watch a repo
        <input
          name="name"
          required
          maxLength={100}
          placeholder="acme/shop"
          autoComplete="off"
          spellCheck={false}
          defaultValue={state.name}
        />
      </label>
      <p className={s.error} role="alert">
        {state.error}
      </p>
      <button type="submit" disabled={pending}>
        {pending ? "One moment…" : "Watch it"}
      </button>
    </form>
  );
}
