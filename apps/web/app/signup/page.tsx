import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { signUp } from "@/app/actions";
import s from "@/components/Account.module.css";
import { AccountShell } from "@/components/AccountShell";
import { AuthForm } from "@/components/AuthForm";
import { currentUser } from "@/lib/session";

export const metadata: Metadata = { title: "Sign up | Driftwatch" };

export default async function SignUpPage() {
  if (await currentUser()) redirect("/account");
  return (
    <AccountShell title="Get there first.">
      <AuthForm action={signUp} submit="Create account" creating />
      <p className={s.other}>
        Already have an account? <Link href="/login">Log in</Link>
      </p>
    </AccountShell>
  );
}
