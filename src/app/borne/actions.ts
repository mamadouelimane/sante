"use server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";

export async function takeTicket(departmentId: string | null) {
  await requireRole(["admin", "accueil"]);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("take_ticket", { p_department: departmentId });
  if (error) redirect(`/borne?erreur=${encodeURIComponent(error.message)}`);
  const t = data as { label: string; service: string; avant: number };
  redirect(`/borne?ticket=${encodeURIComponent(t.label)}&service=${encodeURIComponent(t.service)}&avant=${t.avant}`);
}

export async function takePreAdmissionTicket() {
  await requireRole(["admin", "accueil"]);
  const { data, error } = await (await createClient()).rpc("take_preadmission_ticket");
  if (error) redirect("/borne?erreur=Impossible+d’imprimer+le+ticket");
  const ticket = data as { label: string; service: string; avant: number };
  redirect(`/borne?${new URLSearchParams({
    ticket: ticket.label, service: ticket.service, avant: String(ticket.avant),
  })}`);
}
