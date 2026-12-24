"use client";

import { useActionState } from "react";
import { connectSlack } from "@/app/actions";
import s from "./Account.module.css";

/** Connects a Slack incoming webhook; the server sends a test message before saving it. */
export function SlackForm() {
  const [state, run, pending] = useActionState(connectSlack, {});
  return (
    <form action={run} className={s.panel}>
      <label>
        Slack alerts
        <input
          name="url"
          type="url"
          required
          maxLength={300}
          placeholder="https://hooks.slack.com/services/…"
          autoComplete="off"
          spellCheck={false}
          aria-describedby="slack-hint"
        />
      </label>
      <p id="slack-hint" className={s.hint}>
        In Slack, add an incoming webhook for the channel you want, then paste its URL. We&rsquo;ll send a test
        message.
      </p>
      <p className={s.error} role="alert">
        {state.error}
      </p>
      <button type="submit" disabled={pending}>
        {pending ? "Sending a test…" : "Connect Slack"}
      </button>
    </form>
  );
}
