"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { auth, clearSession, currentUser, sessionToken, setSession, visitorIp, watches } from "@/lib/session";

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

export interface WatchState {
  error?: string;
  /** Shown once, right after the repo is added; only its hash is kept. */
  token?: string;
  name?: string;
}

export async function addWatch(_: WatchState, form: FormData): Promise<WatchState> {
  const user = await currentUser();
  if (!user) redirect("/login");
  const result = await (await watches()).add(user.id, field(form, "name"));
  if (!result.ok) return { error: result.error, name: field(form, "name") };
  revalidatePath("/account");
  return { token: result.token, name: result.watch.name };
}

export async function removeWatch(form: FormData): Promise<void> {
  const user = await currentUser();
  if (!user) redirect("/login");
  await (await watches()).remove(user.id, Number(field(form, "id")));
  revalidatePath("/account");
}

export async function connectSlack(_: FormState, form: FormData): Promise<FormState> {
  const user = await currentUser();
  if (!user) redirect("/login");
  const result = await (await watches()).connectSlack(user.id, field(form, "url"));
  if (!result.ok) return { error: result.error };
  revalidatePath("/account");
  return {};
}

export async function disconnectSlack(): Promise<void> {
  const user = await currentUser();
  if (!user) redirect("/login");
  await (await watches()).disconnectSlack(user.id);
  revalidatePath("/account");
}

export async function rotateToken(_: WatchState, form: FormData): Promise<WatchState> {
  const user = await currentUser();
  if (!user) redirect("/login");
  const result = await (await watches()).rotateToken(user.id, Number(field(form, "id")));
  if (!result.ok) return { error: result.error };
  return { token: result.token, name: field(form, "name") };
}

export async function connectRepoSlack(_: FormState, form: FormData): Promise<FormState> {
  const user = await currentUser();
  if (!user) redirect("/login");
  const result = await (await watches()).connectRepoSlack(user.id, Number(field(form, "id")), field(form, "url"));
  if (!result.ok) return { error: result.error };
  revalidatePath("/account");
  return {};
}

export async function disconnectRepoSlack(form: FormData): Promise<void> {
  const user = await currentUser();
  if (!user) redirect("/login");
  await (await watches()).disconnectRepoSlack(user.id, Number(field(form, "id")));
  revalidatePath("/account");
}

export async function setEmailAlerts(form: FormData): Promise<void> {
  const user = await currentUser();
  if (!user) redirect("/login");
  await (await watches()).setEmailAlerts(user.id, field(form, "on") === "true");
  revalidatePath("/account");
}
