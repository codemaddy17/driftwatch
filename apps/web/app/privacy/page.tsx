import type { Metadata } from "next";
import s from "@/components/Account.module.css";
import { AccountShell } from "@/components/AccountShell";

export const metadata: Metadata = { title: "Privacy | Driftwatch" };

/* Every statement here describes the code. Change one when you change the other. */
export default function PrivacyPage() {
  const contact = process.env.CONTACT_EMAIL;
  return (
    <AccountShell title="Privacy.">
      <div className={s.panel}>
        <p>
          <strong>What we store when you make an account:</strong> your email address and a scrypt hash of your
          password, never the password itself.
        </p>
        <p>
          <strong>Cookie:</strong> one, to keep you logged in for up to 30 days. There is no analytics or tracking.
        </p>
        <p>
          <strong>To stop abuse:</strong> we record the IP address and email behind login and email requests for about
          a day.
        </p>
        <p>
          <strong>Email:</strong> sign-up and reset links are sent through our email provider, Resend, which processes
          your address to deliver them.
        </p>
        <p>
          <strong>Your code:</strong> the checker and watcher run on your machine, and the GitHub Action runs in your
          own GitHub Actions job. We never receive your code. When you watch a repo from your account, the Action sends
          us its results: the two Stripe versions compared, a few counts, and for each affected line its file path,
          line number and the Stripe change that reaches it. Stopping watching or deleting your account removes them.
        </p>
        <p>
          <strong>Fix pull requests:</strong> if you turn on <code>fix</code> in the GitHub Action, the files with
          affected lines go from your GitHub Actions job to Anthropic, under your own Anthropic API key, so Claude can
          write the fix. They never pass through us.
        </p>
        <p>
          <strong>Slack:</strong> if you connect Slack, we keep the webhook URL you paste and send your alerts to it,
          so Slack receives the repo name and the affected lines. Disconnecting or deleting your account removes the URL.
        </p>
        <p>
          <strong>Deleting:</strong> the button on your account page removes your account. We don&rsquo;t sell your
          data.
        </p>
        <p>
          <strong>Questions:</strong>{" "}
          {contact ? (
            <a href={`mailto:${contact}`}>{contact}</a>
          ) : (
            <a href="https://github.com/codemaddy17/driftwatch/issues">open an issue on GitHub</a>
          )}
        </p>
      </div>
    </AccountShell>
  );
}
