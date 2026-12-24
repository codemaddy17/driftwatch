import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { logIn } from "@/app/actions";
import s from "@/components/Account.module.css";
import { AccountShell } from "@/components/AccountShell";
import { AuthForm } from "@/components/AuthForm";
import { currentUser } from "@/lib/session";

export const metadata: Metadata = { title: "Log in | Driftwatch" };

export default async function LogInPage() {
  if (await currentUser()) redirect("/account");
  return (
    <AccountShell title="Back on watch.">
      <AuthForm action={logIn} submit="Log in" email password="current" />
      <p className={s.other}>
        <Link href="/forgot">Forgot your password?</Link>
      </p>
      <p className={s.other}>
        New here? <Link href="/signup">Sign up</Link>
      </p>
    </AccountShell>
  );
}
