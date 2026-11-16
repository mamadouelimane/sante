import Link from "next/link";
import { Button, Card, Input, Notice, PageHeader } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { fullName, todayISO } from "@/lib/format";
import { BILLING } from "@/lib/types";
import { createInvoice } from "../actions";
import { InvoiceForm, type CatalogItem } from "./invoice-form";

export const metadata = { title: "Nouvelle facture" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(BILLING);
  const sp = await searchParams;
  const supabase = await createClient();

  if (!sp.patient) {
    let matches: { id: string; first_name: string; last_name: string; file_number: string }[] = [];
    if (sp.q) {
      const safe = sp.q.replace(/[%,()]/g, " ");
      const { data } = await supabase.from("patients").select("id, first_name, last_name, file_number")
        .or(`last_name.ilike.%${safe}%,first_name.ilike.%${safe}%,phone.ilike.%${safe}%,file_number.ilike.%${safe}%`).limit(10);
      matches = data ?? [];
    }
    return (
      <>
        <PageHeader title="Nouvelle facture" subtitle="Choisissez d'abord le patient" />
        <Card>
          <form className="flex gap-2"><Input name="q" defaultValue={sp.q ?? ""} placeholder="Nom, téléphone ou n° de dossier" autoFocus /><Button variant="secondary" type="submit">Chercher</Button></form>
          {sp.q && (
            <ul className="mt-3 divide-y divide-line rounded-lg border border-line text-sm">
              {matches.length === 0 && <li className="px-3 py-3 text-muted">Aucun patient trouvé.</li>}
              {matches.map((m) => (
                <li key={m.id} className="flex justify-between px-3 py-2"><span><b>{fullName(m)}</b> · {m.file_number}</span><Link className="font-semibold text-primary" href={`?patient=${m.id}`}>Facturer</Link></li>
              ))}
            </ul>
          )}
        </Card>
      </>
    );
  }

  const [{ data: patient }, { data: services }, { data: packages }, { data: tests }, { data: doctors }, { data: visit }] = await Promise.all([
    supabase.from("patients").select("id, first_name, last_name, file_number, insurance, payer_id, coverage_rate, rights_until, payer:payers(name, active)").eq("id", sp.patient).single(),
    supabase.from("services").select("id, name, price").eq("active", true).order("name"),
    supabase.from("packages").select("id, name, price").eq("active", true).order("name"),
    supabase.from("lab_tests").select("id, name, price").eq("active", true).order("name"),
    supabase.from("profiles").select("id, full_name, consultation_fee").eq("role", "medecin").eq("active", true).order("full_name"),
    supabase.from("opd_visits").select("id, doctor_id").eq("patient_id", sp.patient).eq("visit_date", todayISO()).neq("status", "annulee").order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);

  const py = patient?.payer as unknown as { name: string; active: boolean } | null;
  const coverage = patient?.payer_id && py?.active && patient.coverage_rate > 0 && (!patient.rights_until || patient.rights_until >= todayISO())
    ? { name: py.name, rate: patient.coverage_rate } : null;
  const catalog: CatalogItem[] = [
    ...(doctors ?? []).map((d) => ({ kind: "consultation" as const, ref_id: d.id, label: `Consultation — ${d.full_name}`, price: d.consultation_fee })),
    ...(services ?? []).map((s) => ({ kind: "service" as const, ref_id: s.id, label: s.name, price: s.price })),
    ...(packages ?? []).map((p) => ({ kind: "forfait" as const, ref_id: p.id, label: `Forfait — ${p.name}`, price: p.price })),
    ...(tests ?? []).map((t) => ({ kind: "examen" as const, ref_id: t.id, label: t.name, price: t.price })),
  ];

  // pré-remplissage : examens d'une demande labo, ou consultation du jour
  const initial: { kind: string; ref_id: string | null; label: string; quantity: number; unit_price: number }[] = [];
  const { data: unbilled } = await supabase.rpc("imaging_unbilled", { p_patient: sp.patient });
  if (sp.imagerie) {
    const { data: img } = await supabase.rpc("imaging_billing", { p_order: sp.imagerie });
    ((img ?? []) as { exam_id: string | null; exam_name: string; price: number }[]).forEach((i) =>
      initial.push({ kind: "examen", ref_id: i.exam_id, label: `Imagerie — ${i.exam_name}`, quantity: 1, unit_price: i.price }));
  } else if (sp.labo) {
    const { data: items } = await supabase.from("lab_order_items").select("test_id, test_name, price").eq("order_id", sp.labo);
    (items ?? []).forEach((i) => initial.push({ kind: "examen", ref_id: i.test_id, label: i.test_name, quantity: 1, unit_price: i.price }));
  } else if (visit?.doctor_id) {
    const d = (doctors ?? []).find((x) => x.id === visit.doctor_id);
    if (d) initial.push({ kind: "consultation", ref_id: d.id, label: `Consultation — ${d.full_name}`, quantity: 1, unit_price: d.consultation_fee });
  }

  return (
    <>
      <PageHeader title="Nouvelle facture" subtitle={`${fullName(patient)} · ${patient?.file_number}${patient?.insurance ? ` · ${patient.insurance}` : ""}`} />
      {sp.erreur && <Notice tone="danger">{sp.erreur === "lignes" ? "Ajoutez au moins une ligne à la facture." : sp.erreur}</Notice>}
      {!sp.imagerie && ((unbilled ?? []) as { id: string; number: string; exam_name: string }[]).length > 0 && (
        <Notice tone="warn">
          Examens d&apos;imagerie non facturés :{" "}
          {((unbilled ?? []) as { id: string; number: string; exam_name: string }[]).map((u, i) => (
            <span key={u.id}>{i > 0 && " · "}<Link className="font-semibold text-primary" href={`?patient=${sp.patient}&imagerie=${u.id}`}>{u.exam_name} ({u.number})</Link></span>
          ))}
        </Notice>
      )}
      <Card>
        <form action={createInvoice} className="flex flex-col gap-6">
          <input type="hidden" name="patient_id" value={sp.patient} />
          {visit && <input type="hidden" name="visit_id" value={visit.id} />}
          {sp.labo && <input type="hidden" name="lab_order_id" value={sp.labo} />}
          {sp.imagerie && <input type="hidden" name="imaging_order_id" value={sp.imagerie} />}
          <InvoiceForm key={sp.imagerie ?? sp.labo ?? "nouvelle"} catalog={catalog} initial={initial} coverage={coverage} />
          <div><Submit>Créer la facture</Submit></div>
        </form>
      </Card>
    </>
  );
}
