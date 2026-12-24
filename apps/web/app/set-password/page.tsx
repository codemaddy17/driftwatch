import type { Metadata } from "next";
import Link from "next/link";
import { setPassword } from "@/app/actions";
import s from "@/components/Account.module.css";
import { AccountShell } from "@/components/AccountShell";
import { AuthForm } from "@/components/AuthForm";
import { auth } from "@/lib/session";

/* The address holds a one-time token, so never send it on as a referrer. Opening the page
   doesn't use the token up: mail scanners that follow links can't spend it. */
export const metadata: Metadata = { title: "Choose a password | Driftwatch", referrer: "no-referrer" };

export default async function SetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  // Check the link before asking for a password, so an old one says so straight away.
  const works = token ? await (await auth()).linkWorks(token) : false;

  if (!works) {
    return (
      <AccountShell title="That link has expired.">
        <div className={s.panel} role="status">
          <p>
            Sign-up and reset links work once, for an hour. If you asked for more than one, try the newest email, or get
            a new link here.
          </p>
          <Link href="/forgot" className={s.action}>
            Email me a new link
          </Link>
        </div>
      </AccountShell>
    );
  }

  return (
    <AccountShell title="Choose a password.">
      <AuthForm action={setPassword} submit="Save and log in" password="new" token={token} />
      <p className={s.other}>
        Link not working? <Link href="/forgot">Get a new one</Link>
      </p>
    </AccountShell>
  );
}
