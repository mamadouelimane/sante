"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getStaff, requireRole } from "@/lib/session";
import { str, toInt } from "@/lib/format";

const msg = (s: string) => encodeURIComponent(s);

export async function decide(id: string, ok: boolean, f: FormData) {
  await getStaff();
  const { data, error } = await (await createClient()).rpc("approval_decide", { p_approval: id, p_ok: ok, p_comment: str(f.get("comment")) ?? "" });
  revalidatePath("/validations");
  redirect(`/validations?${error ? `erreur=${msg(error.message)}` : `ok=${data}`}`);
}

const TYPES = ["demande_interne", "demande_achat", "bon_commande", "document"];
const back = (q: string): never => redirect(`/parametres/circuits?${q}`);

export async function addStep(type: string, f: FormData) {
  await requireRole(["admin"]);
  if (!TYPES.includes(type)) back("erreur=Type inconnu");
  const supabase = await createClient();
  const who = String(f.get("who") ?? "");
  let { data: c } = await supabase.from("approval_circuits").select("id").eq("object_type", type).maybeSingle();
  if (!c) { const r = await supabase.from("approval_circuits").insert({ object_type: type }).select("id").single(); if (r.error) back(`erreur=${msg(r.error.message)}`); c = r.data; }
  const { data: last } = await supabase.from("approval_steps").select("position").eq("circuit_id", c!.id).order("position", { ascending: false }).limit(1).maybeSingle();
  const row = { circuit_id: c!.id, position: (last?.position ?? 0) + 1, label: str(f.get("label")) ?? "Validation", min_amount: Math.max(0, toInt(f.get("min_amount"))),
    head_of_department: who === "chef", approver_role: who.startsWith("role:") ? who.slice(5) : null, approver_id: who.startsWith("user:") ? who.slice(5) : null };
  if (!who) back(`erreur=${msg("Choisissez qui valide cette étape.")}`);
  const { error } = await supabase.from("approval_steps").insert(row);
  back(error ? `erreur=${msg(error.message)}` : "ok=etape");
}

export async function removeStep(id: string) {
  await requireRole(["admin"]);
  const supabase = await createClient();
  const { data: s } = await supabase.from("approval_steps").select("circuit_id, position").eq("id", id).maybeSingle();
  await supabase.from("approval_steps").delete().eq("id", id);
  if (s) {
    const { data: rest } = await supabase.from("approval_steps").select("id, position").eq("circuit_id", s.circuit_id).gt("position", s.position).order("position");
    for (const r of rest ?? []) await supabase.from("approval_steps").update({ position: r.position - 1 }).eq("id", r.id);
  }
  back("ok=supprime");
}

export async function toggleCircuit(type: string, active: boolean) {
  await requireRole(["admin"]);
  await (await createClient()).from("approval_circuits").update({ active, updated_at: new Date().toISOString() }).eq("object_type", type);
  back(`ok=${active ? "active" : "suspendu"}`);
}
