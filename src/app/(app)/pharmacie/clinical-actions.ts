"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";

const enc = encodeURIComponent;
const rx = (id: string, q: string): never => { revalidatePath(`/prescriptions/${id}`); redirect(`/prescriptions/${id}?${q}`); };

export async function validateRx(id: string, f: FormData) {
  await requireRole(["admin", "pharmacie"]);
  const { error } = await (await createClient()).rpc("pharma_validate", { p_rx: id, p_note: str(f.get("note")) });
  if (error) rx(id, `erreur=${enc(error.message)}`);
  rx(id, "ok=analyse");
}
export async function intervene(id: string, f: FormData) {
  await requireRole(["admin", "pharmacie"]);
  const { error } = await (await createClient()).rpc("pharma_intervene", { p_rx: id, p_item: str(f.get("item_id")), p_problem: String(f.get("problem") ?? ""),
    p_intervention: String(f.get("intervention") ?? ""), p_detail: str(f.get("detail")) ?? "" });
  if (error) rx(id, `erreur=${enc(error.message)}`);
  rx(id, "ok=intervention");
}
export async function respond(id: string, intId: string, f: FormData) {
  await requireRole(["admin", "medecin"]);
  const { error } = await (await createClient()).rpc("pharma_respond", { p_int: intId, p_status: String(f.get("status") ?? ""), p_response: str(f.get("response")) });
  if (error) rx(id, `erreur=${enc(error.message)}`);
  rx(id, "ok=reponse");
}
export async function reassess(id: string, itemId: string, f: FormData) {
  await requireRole(["admin", "medecin"]);
  const { error } = await (await createClient()).rpc("abx_reassess", { p_item: itemId, p_decision: String(f.get("decision") ?? ""), p_note: str(f.get("note")) });
  const back = str(f.get("back"));
  if (back === "abx") { revalidatePath("/pharmacie/antibiotiques"); redirect(`/pharmacie/antibiotiques?${error ? `erreur=${enc(error.message)}` : "ok=1"}`); }
  if (error) rx(id, `erreur=${enc(error.message)}`);
  rx(id, "ok=reevaluation");
}
export async function countNarcotic(f: FormData) {
  await requireRole(["admin", "pharmacie"]);
  const counted = parseInt(String(f.get("counted") ?? ""), 10);
  if (!(counted >= 0)) redirect(`/pharmacie/stupefiants?erreur=${enc("Saisissez la quantité comptée.")}`);
  const { data, error } = await (await createClient()).rpc("narcotic_count", { p_drug: String(f.get("drug_id") ?? ""), p_counted: counted, p_witness: str(f.get("witness_id")), p_note: str(f.get("note")) });
  if (error) redirect(`/pharmacie/stupefiants?erreur=${enc(error.message)}`);
  revalidatePath("/pharmacie/stupefiants");
  redirect(`/pharmacie/stupefiants?ok=${data === 0 ? "conforme" : "ecart"}`);
}
