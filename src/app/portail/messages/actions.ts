"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createServiceClient } from "@/lib/supabase/server";
import { portalSession } from "@/lib/portal";
import { MSG_CATEGORY, MSG_MAX } from "@/lib/patient-messages";

const enc = encodeURIComponent;
const clean = (v: FormDataEntryValue | null) => String(v ?? "").trim().slice(0, MSG_MAX);

export async function portalNewThread(f: FormData) {
  const s = await portalSession();
  if (!s) redirect("/portail?erreur=session");
  const subject = clean(f.get("subject")).slice(0, 120), body = clean(f.get("body")), cat = String(f.get("category") ?? "");
  if (subject.length < 3) redirect("/portail/messages?nouveau=1&erreur=" + enc("Indiquez un objet (3 caractères au moins)."));
  if (!MSG_CATEGORY[cat]) redirect("/portail/messages?nouveau=1&erreur=" + enc("Choisissez le sujet."));
  if (!body) redirect("/portail/messages?nouveau=1&erreur=" + enc("Écrivez votre message."));
  const { data, error } = await createServiceClient().rpc("portal_message_new", { p_patient: s.patient_id, p_subject: subject, p_category: cat, p_body: body });
  if (error) redirect("/portail/messages?nouveau=1&erreur=" + enc(error.message));
  redirect(`/portail/messages/${data}?ok=envoye`);
}

export async function portalReply(threadId: string, f: FormData) {
  const s = await portalSession();
  if (!s) redirect("/portail?erreur=session");
  const body = clean(f.get("body"));
  if (!body) redirect(`/portail/messages/${threadId}?erreur=${enc("Écrivez votre message.")}`);
  const { error } = await createServiceClient().rpc("portal_message_reply", { p_patient: s.patient_id, p_thread: threadId, p_body: body });
  revalidatePath(`/portail/messages/${threadId}`);
  redirect(`/portail/messages/${threadId}?${error ? "erreur=" + enc(error.message) : "ok=envoye"}`);
}

export async function portalAnswerOffer(offer: string, form: FormData) {
  const session = await portalSession();
  if (!session) redirect("/portail?erreur=session");
  const response = form.get("response");
  if (response !== "accept" && response !== "decline") redirect("/portail/messages?proposition=erreur#propositions");
  const { error } = await createServiceClient().rpc("portal_answer_appointment_offer", {
    p_token: session.token_hash, p_offer: offer, p_accept: response === "accept",
  });
  redirect(`/portail/messages?proposition=${error ? "erreur" : response}#propositions`);
}
