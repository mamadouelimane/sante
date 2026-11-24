"use server";
import { redirect } from "next/navigation";
import { getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export async function openTicket(f: FormData) {
  await getStaff();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("open_ticket", { p_category: String(f.get("category")), p_priority: String(f.get("priority")), p_subject: String(f.get("subject") ?? ""), p_description: String(f.get("description") ?? ""), p_page: String(f.get("page") ?? "") || null });
  if (error) redirect(`/support/nouvelle?erreur=${encodeURIComponent(error.message)}`);
  redirect(`/support/${data}?ok=cree`);
}
export async function replyTicket(f: FormData) {
  await getStaff();
  const supabase = await createClient();
  const id = String(f.get("id"));
  const { error } = await supabase.rpc("reply_ticket", { p_ticket: id, p_body: String(f.get("body") ?? ""), p_internal: false, p_status: String(f.get("status") ?? "") || null });
  redirect(`/support/${id}?${error ? `erreur=${encodeURIComponent(error.message)}` : "ok=reponse"}`);
}
export async function rateTicket(f: FormData) {
  await getStaff();
  const supabase = await createClient();
  const id = String(f.get("id"));
  const { error } = await supabase.rpc("rate_ticket", { p_ticket: id, p_score: Number(f.get("score")) });
  redirect(`/support/${id}?${error ? `erreur=${encodeURIComponent(error.message)}` : "ok=merci"}`);
}
