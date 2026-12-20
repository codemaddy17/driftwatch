import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { logOut } from "@/app/actions";
import s from "@/components/Account.module.css";
import { AccountShell } from "@/components/AccountShell";
import { currentUser } from "@/lib/session";

export const metadata: Metadata = { title: "Your account | Driftwatch" };

export default async function AccountPage() {
  const user = await currentUser();
  if (!user) redirect("/login");
  return (
    <AccountShell title="You’re in.">
      <form action={logOut} className={s.panel}>
        <p>
          Signed in as <strong>{user.email}</strong>
        </p>
        <p>Watching repos from the website isn&rsquo;t built yet. For now, run the watcher on your machine:</p>
        <pre tabIndex={0} aria-label="Commands to watch a repo">
          <code>{`node apps/worker/src/cli.ts add /path/to/your/app
node apps/worker/src/cli.ts run --every 60`}</code>
        </pre>
        <button type="submit">Log out</button>
      </form>
    </AccountShell>
  );
}
