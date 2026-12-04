import Link from "next/link";
import { notFound } from "next/navigation";
import { PrintButton } from "@/components/print-button";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fcfa } from "@/lib/format";
import { ACCOUNTING_VIEW } from "@/lib/types";

export const metadata = { title: "Lettre de relance" };
const TITLE: Record<number, string> = { 1: "Rappel de paiement", 2: "Relance", 3: "Mise en demeure de payer" };
const BODY: Record<number, string> = {
  1: "Sauf erreur ou omission de notre part, les sommes ci-dessous restent dues à ce jour. Il s'agit peut-être d'un simple oubli : nous vous remercions de bien vouloir procéder à leur règlement.",
  2: "Malgré notre précédent rappel, les sommes ci-dessous restent impayées. Nous vous prions de bien vouloir en effectuer le règlement sous quinze jours, ou de prendre contact avec notre service comptable.",
  3: "Malgré nos rappels restés sans effet, les sommes ci-dessous restent impayées. Nous vous mettons en demeure de les régler sous huit jours à compter de la réception de la présente.",
};

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const staff = await requireRole(ACCOUNTING_VIEW);
  const { id } = await params;
  const supabase = await createClient();
  const { data: l } = await supabase.from("dunning_letters").select("level, sent_on, amount, items, tiers:third_parties(code, name, address, phone, email)").eq("id", id).maybeSingle();
  if (!l) notFound();
  const { data: c } = await supabase.from("clinics").select("name, address, phone, email").eq("id", staff.clinic_id).single();
  const t = l.tiers as unknown as { code: string; name: string; address: string | null; phone: string | null; email: string | null };
  const items = l.items as { number: string; date: string; label: string; amount: number; due: string; late: number }[];
  return (
    <div className="mx-auto max-w-3xl bg-surface p-8 text-sm leading-relaxed print:p-0" data-lettre={l.level}>
      <div className="mb-6 flex justify-between print:hidden"><Link className="text-primary" href="/comptabilite/echeancier">← Échéancier</Link><PrintButton /></div>
      <div className="flex justify-between">
        <div><div className="text-base font-bold">{c?.name}</div><div className="text-muted">{c?.address}</div><div className="text-muted">{[c?.phone, c?.email].filter(Boolean).join(" · ")}</div></div>
        <div className="mt-12 text-right"><div className="font-semibold">{t.name}</div><div>{t.address}</div><div className="text-xs text-muted">Compte {t.code}</div></div>
      </div>
      <p className="mt-8 text-right">Le {dateFr(l.sent_on)}</p>
      <h1 className="mt-6 text-lg font-bold">{TITLE[l.level]}</h1>
      <p className="mt-4">Madame, Monsieur,</p>
      <p className="mt-2">{BODY[l.level]}</p>
      <table className="mt-4 w-full border-collapse text-sm">
        <thead><tr className="border-b border-ink text-left"><th className="py-1">Pièce</th><th>Date</th><th>Libellé</th><th>Échéance</th><th className="text-right">Montant</th></tr></thead>
        <tbody>{items.map((i, k) => <tr key={k} className="border-b border-line"><td className="py-1">{i.number}</td><td>{dateFr(i.date)}</td><td>{i.label}</td><td>{dateFr(i.due)}</td><td className="text-right tabular-nums">{fcfa(i.amount)}</td></tr>)}</tbody>
      </table>
      <p className="mt-4 text-right text-base font-bold" data-montant>Montant réclamé : {fcfa(Number(l.amount))}</p>
      {items.reduce((s, i) => s + i.amount, 0) > Number(l.amount) && <p className="text-right text-xs text-muted">Après déduction des règlements déjà reçus.</p>}
      <p className="mt-6">Si votre règlement a été effectué entre-temps, nous vous prions de ne pas tenir compte de la présente. Veuillez agréer, Madame, Monsieur, l&apos;expression de nos salutations distinguées.</p>
      <p className="mt-10 text-right">Le service de la comptabilité</p>
    </div>
  );
}
