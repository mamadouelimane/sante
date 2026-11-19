"use server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";

const P = "/salle-attente";
const fail = (m: string): never => redirect(`${P}?erreur=${encodeURIComponent(m)}`);

export async function setRoom(f: FormData) {
  await requireRole(["admin", "accueil", "caisse", "medecin", "infirmier"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_my_room", { p_room: str(f.get("room")) ?? "" });
  if (error) fail(error.message);
  redirect(`${P}?ok=salle`);
}

export async function callNext(f: FormData) {
  const staff = await requireRole(["admin", "accueil", "caisse"]);
  const supabase = await createClient();
  const { data: me } = await supabase.from("profiles").select("room").eq("id", staff.id).single();
  const { data, error } = await supabase.rpc("call_next_ticket", { p_counter: me?.room ?? "", p_department: str(f.get("department_id")) });
  if (error) fail(error.message);
  redirect(data ? `${P}?appel=${encodeURIComponent(String(data))}` : `${P}?ok=vide`);
}

export async function ticketAction(ticketId: string, action: string) {
  await requireRole(["admin", "accueil", "caisse"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("ticket_action", { p_ticket: ticketId, p_action: action });
  if (error) fail(error.message);
  redirect(`${P}?ok=${action}`);
}
