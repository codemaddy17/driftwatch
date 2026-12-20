"use client";

import { useActionState } from "react";
import type { FormState } from "@/app/actions";
import s from "./Account.module.css";

export function AuthForm({
  action,
  submit,
  creating,
}: {
  action: (state: FormState, form: FormData) => Promise<FormState>;
  submit: string;
  /** A new account: lets password managers suggest one, and states the rule. */
  creating?: boolean;
}) {
  const [state, run, pending] = useActionState(action, {});

  return (
    <form action={run} className={s.panel}>
      <label>
        Email
        <input name="email" type="email" autoComplete="email" required maxLength={254} defaultValue={state.email} />
      </label>
      <label>
        Password
        <input
          name="password"
          type="password"
          autoComplete={creating ? "new-password" : "current-password"}
          required
          minLength={creating ? 8 : undefined}
          maxLength={200}
          aria-describedby={creating ? "password-rule" : undefined}
        />
      </label>
      {creating ? (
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
