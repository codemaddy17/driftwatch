import Link from "next/link";
import s from "./Account.module.css";

/** The frame of the sign-up, log-in and account pages: brand, one huge heading, one panel. */
export function AccountShell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className={s.page}>
      <header className={s.nav}>
        <Link href="/" className={s.brand}>
          Driftwatch
        </Link>
      </header>
      <main className={s.main}>
        <h1 className={s.title}>{title}</h1>
        <div className={s.side}>{children}</div>
      </main>
    </div>
  );
}
