"use client";

import { useActionState } from "react";
import type { FormState } from "@/app/actions";
import s from "./Account.module.css";

export function AuthForm({
  action,
  submit,
  email,
  password,
  token,
}: {
  action: (state: FormState, form: FormData) => Promise<FormState>;
  submit: string;
  email?: boolean;
  /** "new" lets password managers suggest one, and states the rule. */
  password?: "new" | "current";
  /** The one-time token from an emailed link. */
  token?: string;
}) {
  const [state, run, pending] = useActionState(action, {});

  if (state.sent) {
    return (
      <div className={s.panel} role="status">
        <p>
          <strong>Check your email.</strong>
        </p>
        <p>We sent a link to {state.email}. It works once, for an hour.</p>
      </div>
    );
  }

  return (
    <form action={run} className={s.panel}>
      {token ? <input type="hidden" name="token" value={token} /> : null}
      {email ? (
        <label>
          Email
          <input name="email" type="email" autoComplete="email" required maxLength={254} defaultValue={state.email} />
        </label>
      ) : null}
      {password ? (
        <label>
          {password === "new" ? "New password" : "Password"}
          <input
            name="password"
            type="password"
            autoComplete={password === "new" ? "new-password" : "current-password"}
            required
            minLength={password === "new" ? 8 : undefined}
            maxLength={200}
            aria-describedby={password === "new" ? "password-rule" : undefined}
          />
        </label>
      ) : null}
      {password === "new" ? (
        <p id="password-rule" className={s.hint}>
          At least 8 characters.
        </p>
      ) : null}
      <p className={s.error} role="alert">
        {state.error}
      </p>
      <button type="submit" disabled={pending}>
        {pending ? "One moment…" : submit}
      </button>
    </form>
  );
}
