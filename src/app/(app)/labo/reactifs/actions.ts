"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str, toInt } from "@/lib/format";

const enc = encodeURIComponent;

export async function addReagentLot(f: FormData) {
  await requireRole(["admin", "labo"]);
  const supabase = await createClient();
  const tests = f.getAll("test_id").map(String).filter(Boolean);
  const name = str(f.get("name")), lot = str(f.get("lot_number")), expiry = str(f.get("expiry"));
  if (!name || !lot || !expiry) redirect(`/labo/reactifs?erreur=${enc("Réactif, numéro de lot et péremption obligatoires.")}`);
  if (!tests.length) redirect(`/labo/reactifs?erreur=${enc("Indiquez au moins une analyse servie par ce réactif.")}`);
  const { error } = await supabase.from("lab_reagent_lots").insert({ name, lot_number: lot, expiry, manufacturer: str(f.get("manufacturer")),
    stability_days: toInt(f.get("stability_days")), quantity: toInt(f.get("quantity")) ?? 0, test_ids: tests });
  if (error) redirect(`/labo/reactifs?erreur=${enc(error.code === "23505" ? "Ce lot de ce réactif est déjà enregistré." : error.message)}`);
  revalidatePath("/labo/reactifs");
  redirect("/labo/reactifs?ok=ajoute");
}

export async function setReagentStatus(id: string, status: "en_service" | "epuise" | "retire") {
  await requireRole(["admin", "labo"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("reagent_set_status", { p_lot: id, p_status: status });
  revalidatePath("/labo/reactifs");
  redirect(error ? `/labo/reactifs?erreur=${enc(error.message)}` : `/labo/reactifs?ok=${status}`);
}
