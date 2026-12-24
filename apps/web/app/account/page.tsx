import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { deleteAccount, disconnectSlack, logOut, removeWatch, setEmailAlerts } from "@/app/actions";
import s from "@/components/Account.module.css";
import { AccountShell } from "@/components/AccountShell";
import { AddRepo } from "@/components/AddRepo";
import { AuthForm } from "@/components/AuthForm";
import { RepoTools } from "@/components/RepoTools";
import { SlackForm } from "@/components/SlackForm";
import { PROVIDERS } from "@driftwatch/watch";
import { currentUser, watches } from "@/lib/session";
import { workflowYaml } from "@/lib/workflow";

export const metadata: Metadata = { title: "Your account | Driftwatch" };

const when = (d: Date) => `${d.toISOString().slice(0, 16).replace("T", " ")} UTC`;

export default async function AccountPage() {
  const user = await currentUser();
  if (!user) redirect("/login");
  const service = await watches();
  const [repos, { email, slack }] = await Promise.all([service.list(user.id), service.settings(user.id)]);

  return (
    <AccountShell title="You’re in.">
      {repos.map((repo) => (
        <section key={repo.id} className={s.panel} aria-labelledby={`repo-${repo.id}`}>
          <h2 id={`repo-${repo.id}`} className={s.repo}>
            {repo.name}
          </h2>
          {repo.reports.length === 0 ? (
            <p>Waiting for the first report. Run the workflow from the repo&rsquo;s Actions tab to send one now.</p>
          ) : (
            repo.reports.map((report) => {
              const lines = report.findings.length;
              return (
                <div key={report.provider} className={s.report}>
                  <p>
                    <strong>{PROVIDERS[report.provider]?.name ?? report.provider}</strong> {report.fromTag} →{" "}
                    {report.toTag}, checked {when(report.createdAt)}.{" "}
                    {lines === 0
                      ? `None of ${report.upstreamChanges} breaking changes reach this code.`
                      : `${lines} line${lines === 1 ? "" : "s"} break.`}
                  </p>
                  {lines > 0 ? (
                    <ul className={s.findings}>
                      {report.findings.map((f, i) => (
                        <li key={i}>
                          <code>
                            {f.file}:{f.line}
                          </code>{" "}
                          {f.detail}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              );
            })
          )}
          <RepoTools id={repo.id} name={repo.name} slack={repo.slack} />
          <form action={removeWatch}>
            <input type="hidden" name="id" value={repo.id} />
            <button type="submit" className={s.quiet}>
              Stop watching
            </button>
          </form>
        </section>
      ))}
      <AddRepo workflow={workflowYaml()} />
      <form action={setEmailAlerts} className={s.panel}>
        <input type="hidden" name="on" value={email ? "false" : "true"} />
        <p>
          <strong>Email alerts are {email ? "on" : "off"}.</strong>{" "}
          {email
            ? `New breakage in your repos is emailed to ${user.email}.`
            : "New breakage still shows here and in Slack, if connected."}
        </p>
        <button type="submit" className={s.quiet}>
          {email ? "Turn email alerts off" : "Turn email alerts on"}
        </button>
      </form>
      {slack.connected ? (
        <form action={disconnectSlack} className={s.panel}>
          <p>
            <strong>Slack alerts are on.</strong> New breakage goes to the channel behind the webhook ending in{" "}
            <code>…{slack.ending}</code>, except for repos with a channel of their own.
          </p>
          <button type="submit" className={s.quiet}>
            Disconnect Slack
          </button>
        </form>
      ) : (
        <SlackForm />
      )}
      <form action={logOut} className={s.panel}>
        <p>
          Signed in as <strong>{user.email}</strong>
        </p>
        <button type="submit">Log out</button>
      </form>
      <details className={s.other}>
        <summary>Delete my account</summary>
        <p>This removes your email, password, watched repos and Slack connection for good. Enter your password to confirm.</p>
        <AuthForm action={deleteAccount} submit="Delete account" password="current" />
      </details>
    </AccountShell>
  );
}
