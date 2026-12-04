"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getStaff, requireRole } from "@/lib/session";
import { str } from "@/lib/format";

const msg = (s: string) => encodeURIComponent(s);

export async function assignOrder(id: string, f: FormData) {
  await requireRole(["admin", "technique"]);
  const supabase = await createClient();
  const to = str(f.get("assigned_to"));
  const { error } = await supabase.from("work_orders").update({ assigned_to: to }).eq("id", id);
  revalidatePath("/maintenance/planning");
  redirect(`/maintenance/planning?${error ? `erreur=${msg(error.message)}` : "ok=1"}`);
}

/** Réception des travaux par le service (visa) : non satisfaisante → ordre de reprise. */
export async function acceptOrder(id: string, f: FormData) {
  const staff = await getStaff();
  const supabase = await createClient();
  const satisfied = f.get("satisfied") === "oui";
  const { error } = await supabase.from("work_order_acceptances").insert({ work_order_id: id, clinic_id: staff.clinic_id, accepted_by: staff.id, signer_name: str(f.get("signer_name")) ?? staff.full_name, satisfied, comment: str(f.get("comment")) });
  if (error) redirect(`/maintenance/ot/${id}?erreur=${msg(error.message.includes("check") ? "Indiquez ce qui ne va pas." : error.code === "23505" ? "La réception est déjà enregistrée." : error.message)}`);
  revalidatePath(`/maintenance/ot/${id}`);
  redirect(`/maintenance/ot/${id}?ok=${satisfied ? "recu" : "reprise"}`);
}
