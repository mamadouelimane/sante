"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { MSG_MAX } from "@/lib/patient-messages";

const ROLES = ["admin", "medecin", "infirmier", "accueil"] as const;
const enc = encodeURIComponent;

export async function replyThread(id: string, f: FormData) {
  await requireRole([...ROLES]);
  const body = String(f.get("body") ?? "").trim().slice(0, MSG_MAX);
  if (!body) redirect(`/messagerie/${id}?erreur=${enc("Écrivez la réponse.")}`);
  const supabase = await createClient();
  const { error } = await supabase.rpc("staff_message_reply", { p_thread: id, p_body: body, p_close: f.get("close") === "1" });
  revalidatePath("/messagerie");
  redirect(`/messagerie/${id}?${error ? "erreur=" + enc(error.message) : "ok=repondu"}`);
}

export async function threadAction(id: string, action: "prendre" | "clore" | "rouvrir") {
  await requireRole([...ROLES]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("staff_message_action", { p_thread: id, p_action: action });
  revalidatePath("/messagerie");
  redirect(`/messagerie/${id}?${error ? "erreur=" + enc(error.message) : "ok=" + action}`);
}

export async function setThreadFollowUp(id: string, f: FormData) {
  await requireRole([...ROLES]);
  const due = String(f.get("due") ?? "").trim();
  if (due && !/^\d{4}-\d{2}-\d{2}$/.test(due)) redirect(`/messagerie/${id}?erreur=${enc("Date invalide.")}`);
  const db = await createClient();
  const { error } = await db.rpc("set_patient_message_follow_up", { p_thread: id, p_due: due || null });
  revalidatePath("/messagerie");
  redirect(`/messagerie/${id}?${error ? "erreur=" + enc(error.message) : "ok=echeance"}`);
}

export async function transferThread(id: string, previous: string | null, f: FormData) {
  await requireRole([...ROLES]);
  const db = await createClient();
  const { error } = await db.rpc("transfer_patient_message", {
    p_thread: id, p_previous: previous, p_recipient: String(f.get("recipient") ?? ""), p_reason: String(f.get("reason") ?? ""),
  });
  revalidatePath("/messagerie");
  redirect(`/messagerie/${id}?${error ? "erreur=" + enc(error.message) : "ok=transfert"}`);
}

export async function acceptHandoff(id: string, handoff: number) {
  await requireRole([...ROLES]);
  const db = await createClient();
  const { error } = await db.rpc("accept_patient_message_handoff", { p_thread: id, p_handoff: handoff });
  redirect(`/messagerie/${id}?${error ? "erreur=" + enc(error.message) : "ok=accepte"}`);
}
