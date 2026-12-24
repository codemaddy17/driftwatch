import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { deleteAccount, logOut, removeWatch } from "@/app/actions";
import s from "@/components/Account.module.css";
import { AccountShell } from "@/components/AccountShell";
import { AddRepo } from "@/components/AddRepo";
import { AuthForm } from "@/components/AuthForm";
import { currentUser, watches } from "@/lib/session";
import { workflowYaml } from "@/lib/workflow";

export const metadata: Metadata = { title: "Your account | Driftwatch" };

const when = (d: Date) => `${d.toISOString().slice(0, 16).replace("T", " ")} UTC`;

export default async function AccountPage() {
  const user = await currentUser();
  if (!user) redirect("/login");
  const repos = await (await watches()).list(user.id);

  return (
    <AccountShell title="You’re in.">
      {repos.map((repo) => {
        const last = repo.last;
        const lines = last?.findings.length ?? 0;
        return (
          <section key={repo.id} className={s.panel} aria-labelledby={`repo-${repo.id}`}>
            <h2 id={`repo-${repo.id}`} className={s.repo}>
              {repo.name}
            </h2>
            {!last ? (
              <p>Waiting for the first report. Run the workflow from the repo&rsquo;s Actions tab to send one now.</p>
            ) : (
              <>
                <p>
                  Checked {when(last.createdAt)}: Stripe {last.fromTag} → {last.toTag}.{" "}
                  {lines === 0
                    ? `None of ${last.upstreamChanges} breaking changes reach this code.`
                    : `${lines} line${lines === 1 ? "" : "s"} break.`}
                </p>
                {lines > 0 ? (
                  <ul className={s.findings}>
                    {last.findings.map((f, i) => (
                      <li key={i}>
                        <code>
                          {f.file}:{f.line}
                        </code>{" "}
                        {f.detail}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </>
            )}
            <form action={removeWatch}>
              <input type="hidden" name="id" value={repo.id} />
              <button type="submit" className={s.quiet}>
                Stop watching
              </button>
            </form>
          </section>
        );
      })}
      <AddRepo workflow={workflowYaml()} />
      <form action={logOut} className={s.panel}>
        <p>
          Signed in as <strong>{user.email}</strong>
        </p>
        <button type="submit">Log out</button>
      </form>
      <details className={s.other}>
        <summary>Delete my account</summary>
        <p>This removes your email, password and watched repos for good. Enter your password to confirm.</p>
        <AuthForm action={deleteAccount} submit="Delete account" password="current" />
      </details>
    </AccountShell>
  );
}
