"use server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { todayISO } from "@/lib/format";
import { ACCOUNTING } from "@/lib/types";

const msg = (s: string) => encodeURIComponent(s);

/** Lettre de relance au niveau suivant (1 rappel, 2 relance, 3 mise en demeure) pour les pièces échues d'un client. */
export async function sendDunning(tiersId: string) {
  const staff = await requireRole(ACCOUNTING);
  const supabase = await createClient();
  const today = todayISO();
  const [{ data: items }, { data: soldes }, { data: last }] = await Promise.all([
    supabase.rpc("tiers_due_items", { p_side: "clients", p_date: today }),
    supabase.rpc("tiers_solde_at", { p_date: today }),
    supabase.from("dunning_letters").select("level, sent_on").eq("third_party_id", tiersId).order("sent_on", { ascending: false }).order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const due = ((items ?? []) as { third_party_id: string; number: string; entry_date: string; label: string; amount: number; due_date: string; days_late: number }[])
    .filter((i) => i.third_party_id === tiersId && i.days_late > 0).sort((a, b) => a.due_date.localeCompare(b.due_date));
  const solde = Number(((soldes ?? []) as { third_party_id: string; solde: number }[]).find((s) => s.third_party_id === tiersId)?.solde ?? 0);
  const amount = Math.min(due.reduce((s, i) => s + Number(i.amount), 0), solde);
  if (!due.length || amount <= 0) redirect(`/comptabilite/echeancier?erreur=${msg("Aucune somme échue à réclamer à ce tiers.")}`);
  const level = Math.min(3, (last?.level ?? 0) + 1);
  const { data, error } = await supabase.from("dunning_letters").insert({
    clinic_id: staff.clinic_id, third_party_id: tiersId, level, amount,
    items: due.map((i) => ({ number: i.number, date: i.entry_date, label: i.label, amount: Number(i.amount), due: i.due_date, late: i.days_late })),
  }).select("id").single();
  if (error) redirect(`/comptabilite/echeancier?erreur=${msg(error.message)}`);
  redirect(`/comptabilite/echeancier/lettre/${data!.id}`);
}
