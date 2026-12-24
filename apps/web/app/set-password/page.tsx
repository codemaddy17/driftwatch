import type { Metadata } from "next";
import Link from "next/link";
import { setPassword } from "@/app/actions";
import s from "@/components/Account.module.css";
import { AccountShell } from "@/components/AccountShell";
import { AuthForm } from "@/components/AuthForm";

/* The address holds a one-time token, so never send it on as a referrer. Opening the page
   doesn't use the token up: mail scanners that follow links can't spend it. */
export const metadata: Metadata = { title: "Choose a password | Driftwatch", referrer: "no-referrer" };

export default async function SetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  return (
    <AccountShell title="Choose a password.">
      {token ? <AuthForm action={setPassword} submit="Save and log in" password="new" token={token} /> : null}
      <p className={s.other}>
        Link not working? <Link href="/forgot">Get a new one</Link>
      </p>
    </AccountShell>
  );
}
