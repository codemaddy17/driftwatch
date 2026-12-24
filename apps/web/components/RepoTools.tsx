"use client";

import { useActionState } from "react";
import { connectRepoSlack, disconnectRepoSlack, rotateToken, type FormState, type WatchState } from "@/app/actions";
import s from "./Account.module.css";
import { CopyButton } from "./CopyButton";

/** Per-repo controls: a new report token, and a Slack channel of its own. */
export function RepoTools({ id, name, slack }: { id: number; name: string; slack?: { ending: string } }) {
  const [token, newToken, rotating] = useActionState<WatchState, FormData>(rotateToken, {});
  const [slackState, connect, connecting] = useActionState<FormState, FormData>(connectRepoSlack, {});

  return (
    <div className={s.tools}>
      {token.token ? (
        <div role="status" className={s.reveal}>
          <p>
            <strong>New token for {name}.</strong> Replace the <code>DRIFTWATCH_TOKEN</code> secret in that repo with
            it. The old token has stopped working, and this one is shown only once.
          </p>
          <pre tabIndex={0} aria-label="New report token">
            <code>{token.token}</code>
          </pre>
          <CopyButton text={token.token} className={s.copy} label="Copy token" />
        </div>
      ) : (
        <form action={newToken}>
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="name" value={name} />
          <p className={s.error} role="alert">
            {token.error}
          </p>
          <button type="submit" className={s.quiet} disabled={rotating}>
            {rotating ? "One moment…" : "New token"}
          </button>
        </form>
      )}

      {slack ? (
        <form action={disconnectRepoSlack}>
          <input type="hidden" name="id" value={id} />
          <p>
            Alerts for this repo go to its own Slack channel (webhook ending in <code>…{slack.ending}</code>).
          </p>
          <button type="submit" className={s.quiet}>
            Use the account&rsquo;s Slack instead
          </button>
        </form>
      ) : (
        <details>
          <summary>Slack channel for this repo</summary>
          <form action={connect} className={s.inline}>
            <input type="hidden" name="id" value={id} />
            <label>
              Incoming webhook URL
              <input
                name="url"
                type="url"
                required
                maxLength={300}
                placeholder="https://hooks.slack.com/services/…"
                autoComplete="off"
                spellCheck={false}
              />
            </label>
            <p className={s.error} role="alert">
              {slackState.error}
            </p>
            <button type="submit" className={s.quiet} disabled={connecting}>
              {connecting ? "Sending a test…" : "Connect"}
            </button>
          </form>
        </details>
      )}
    </div>
  );
}
