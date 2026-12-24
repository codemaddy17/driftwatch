import type { Metadata } from "next";
import Link from "next/link";
import { requestLink } from "@/app/actions";
import s from "@/components/Account.module.css";
import { AccountShell } from "@/components/AccountShell";
import { AuthForm } from "@/components/AuthForm";

export const metadata: Metadata = { title: "Reset your password | Driftwatch" };

export default function ForgotPage() {
  return (
    <AccountShell title="Lost it?">
      <AuthForm action={requestLink} submit="Email me a reset link" email />
      <p className={s.other}>
        Remembered it? <Link href="/login">Log in</Link>
      </p>
    </AccountShell>
  );
}
