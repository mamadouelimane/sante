"use server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str, toInt } from "@/lib/format";

const W = ["admin", "caisse", "accueil", "medecin"] as const;
const KINDS = ["consultation", "service", "forfait", "examen", "autre", "medicament", "sejour", "acte"];
const enc = encodeURIComponent;

export async function createQuote(f: FormData) {
  await requireRole([...W]);
  const supabase = await createClient();
  const patient_id = str(f.get("patient_id"));
  const { data: p } = await supabase.from("patients").select("payer_id, coverage_rate").eq("id", patient_id ?? "").maybeSingle();
  const { data, error } = await supabase.from("quotes").insert({ patient_id, title: str(f.get("title")) ?? "", valid_until: str(f.get("valid_until")) ?? undefined,
    payer_id: p?.payer_id ?? null, coverage_rate: p?.payer_id ? p.coverage_rate ?? 0 : 0, notes: str(f.get("notes")) }).select("id").single();
  if (error) redirect(`/devis/nouveau?patient=${patient_id}&erreur=${enc(error.message)}`);
  redirect(`/devis/${data!.id}?ok=cree`);
}

export async function addQuoteItem(id: string, f: FormData) {
  await requireRole([...W]);
  const supabase = await createClient();
  const pick = String(f.get("pick") ?? "");
  let kind = String(f.get("kind") ?? "acte"), label = str(f.get("label")), price = toInt(f.get("unit_price")), ref: string | null = null;
  if (pick) {
    const [t, rid] = pick.split(":");
    const table = t === "service" ? "services" : t === "forfait" ? "packages" : null;
    if (table) {
      const { data } = await supabase.from(table).select("id, name, price").eq("id", rid).maybeSingle();
      if (data) { kind = t; label = data.name; ref = data.id; if (!str(f.get("unit_price"))) price = data.price; }
    }
  }
  if (!label) redirect(`/devis/${id}?erreur=${enc("Choisissez un acte ou saisissez un libellé.")}`);
  const { error } = await supabase.from("quote_items").insert({ quote_id: id, kind: KINDS.includes(kind) ? kind : "acte", ref_id: ref, label, quantity: Math.max(1, toInt(f.get("quantity")) || 1), unit_price: Math.max(0, price) });
  if (error) redirect(`/devis/${id}?erreur=${enc(error.message.includes("row-level") ? "Devis déjà facturé ou refusé : il ne se modifie plus." : error.message)}`);
  redirect(`/devis/${id}?ok=ligne`);
}

export async function removeQuoteItem(id: string, itemId: string) {
  await requireRole([...W]);
  const supabase = await createClient();
  await supabase.from("quote_items").delete().eq("id", itemId);
  redirect(`/devis/${id}`);
}

export async function setQuoteStatus(id: string, status: "remis" | "accepte" | "refuse", f: FormData) {
  await requireRole([...W]);
  const supabase = await createClient();
  const { error } = await supabase.from("quotes").update({ status, discount: f.get("discount") !== null ? Math.max(0, toInt(f.get("discount"))) : undefined }).eq("id", id).neq("status", "facture");
  if (error) redirect(`/devis/${id}?erreur=${enc(error.message)}`);
  redirect(`/devis/${id}?ok=${status}`);
}

export async function convertQuote(id: string) {
  await requireRole(["admin", "caisse"]);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("quote_to_invoice", { p_quote: id });
  if (error) redirect(`/devis/${id}?erreur=${enc(error.message)}`);
  redirect(`/factures/${data}?ok=creee`);
}
