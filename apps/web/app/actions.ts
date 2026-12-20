"use server";

import { redirect } from "next/navigation";
import { auth, endSession, setSession } from "@/lib/session";

/* Next.js rejects server actions posted from another origin, which covers cross-site forgery. */

export interface FormState {
  error?: string;
  /** Kept so a failed attempt doesn't empty the field. */
  email?: string;
}

async function enter(how: "signUp" | "logIn", form: FormData): Promise<FormState> {
  const email = String(form.get("email") ?? "");
  const password = String(form.get("password") ?? "");
  const result = await (await auth())[how](email, password);
  if (!result.ok) return { error: result.error, email };
  await setSession(result.token, result.expires);
  redirect("/account");
}

export async function signUp(_: FormState, form: FormData): Promise<FormState> {
  return enter("signUp", form);
}

export async function logIn(_: FormState, form: FormData): Promise<FormState> {
  return enter("logIn", form);
}

export async function logOut(): Promise<void> {
  await endSession();
  redirect("/");
}
