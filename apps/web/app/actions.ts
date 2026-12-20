"use server";

import { redirect } from "next/navigation";
import { auth, clearSession, sessionToken, setSession, visitorIp } from "@/lib/session";

/* Next.js rejects server actions posted from another origin, which covers cross-site forgery. */

export interface FormState {
  error?: string;
  /** Kept so a failed attempt doesn't empty the field. */
  email?: string;
  /** An email with a link is on its way. */
  sent?: boolean;
}

const field = (form: FormData, name: string) => String(form.get(name) ?? "");

/** Sign-up and "forgot password" are the same request: email me a link. */
export async function requestLink(_: FormState, form: FormData): Promise<FormState> {
  const email = field(form, "email");
  let result;
  try {
    result = await (await auth()).requestLink(email, await visitorIp());
  } catch (err) {
    console.error(err);
    return { error: "We couldn't send the email. Try again in a minute.", email };
  }
  return result.ok ? { sent: true, email } : { error: result.error, email };
}

export async function setPassword(_: FormState, form: FormData): Promise<FormState> {
  const result = await (await auth()).setPassword(field(form, "token"), field(form, "password"));
  if (!result.ok) return { error: result.error };
  await setSession(result.token, result.expires);
  redirect("/account");
}

export async function logIn(_: FormState, form: FormData): Promise<FormState> {
  const email = field(form, "email");
  const result = await (await auth()).logIn(email, field(form, "password"), await visitorIp());
  if (!result.ok) return { error: result.error, email };
  await setSession(result.token, result.expires);
  redirect("/account");
}

export async function logOut(): Promise<void> {
  await (await auth()).logOut(await sessionToken());
  await clearSession();
  redirect("/");
}

export async function deleteAccount(_: FormState, form: FormData): Promise<FormState> {
  const result = await (await auth()).deleteAccount(await sessionToken(), field(form, "password"), await visitorIp());
  if (!result.ok) return { error: result.error };
  await clearSession();
  redirect("/");
}
