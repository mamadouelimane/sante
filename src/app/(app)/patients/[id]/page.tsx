import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, LinkButton, Notice, PageHeader, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { age, dateFr, dateTimeFr, fcfa, fullName } from "@/lib/format";
import { APPT_STATUS, INVOICE_STATUS, LAB_STATUS, OPD_STATUS } from "@/lib/labels";
import { BILLING, CLINICAL, FRONT, LAB_ROLES } from "@/lib/types";
import { updatePatient } from "../actions";
import { PatientFields } from "../patient-form";
import { addToQueue } from "../../opd/actions";

const OK: Record<string, string> = { cree: "Patient enregistré.", modifie: "Dossier mis à jour.", rdv: "Rendez-vous créé." };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const staff = await getStaff();
  const supabase = await createClient();
  const { data: p } = await supabase.from("patients").select("*").eq("id", id).maybeSingle();
  if (!p) notFound();

  const [appts, visits, labs, invoices] = await Promise.all([
    supabase.from("appointments").select("id, start_at, status, reason, doctor:profiles(full_name)").eq("patient_id", id).order("start_at", { ascending: false }).limit(20),
    supabase.from("opd_visits").select("id, visit_date, status, reason, doctor:profiles(full_name), notes:opd_notes(diagnosis)").eq("patient_id", id).order("created_at", { ascending: false }).limit(20),
    can(staff, LAB_ROLES) ? supabase.from("lab_orders").select("id, created_at, status, items:lab_order_items(test_name)").eq("patient_id", id).order("created_at", { ascending: false }).limit(20) : Promise.resolve({ data: [] }),
    supabase.from("invoices").select("id, number, issued_at, total, paid, status").eq("patient_id", id).order("issued_at", { ascending: false }).limit(20),
  ]);
  type Visit = { id: string; visit_date: string; status: string; reason: string | null; doctor: { full_name: string } | null; notes: { diagnosis: string | null } | null };
  type Appt = { id: string; start_at: string; status: string; reason: string | null; doctor: { full_name: string } | null };
  type Lab = { id: string; created_at: string; status: string; items: { test_name: string }[] };
  const a = age(p.birth_date);
  const update = updatePatient.bind(null, id);
  const queue = addToQueue.bind(null, id);

  return (
    <>
      <PageHeader
        title={fullName(p)}
        subtitle={`Dossier ${p.file_number} · ${p.sex === "F" ? "Femme" : p.sex === "M" ? "Homme" : "Sexe non renseigné"}${a !== null ? ` · ${a} ans` : ""}${p.phone ? ` · ${p.phone}` : ""}`}
        actions={
          <>
            {can(staff, FRONT) && <form action={queue}><Submit variant="secondary" pendingText="…">Mettre en salle d&apos;attente</Submit></form>}
            {can(staff, FRONT) && <LinkButton variant="secondary" href={`/rendez-vous?nouveau=1&patient=${id}`}>+ Rendez-vous</LinkButton>}
            {can(staff, BILLING) && <LinkButton href={`/factures/nouvelle?patient=${id}`}>+ Facture</LinkButton>}
          </>
        }
      />
      {sp.ok && <Notice tone="ok">{OK[sp.ok] ?? "Enregistré."}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="flex flex-col gap-6 lg:col-span-2">
          <Card title="Consultations">
            <Table head={["Date", "Médecin", "Motif", can(staff, CLINICAL) ? "Diagnostic" : "", "Statut"]} empty="Aucune consultation.">
              {((visits.data ?? []) as unknown as Visit[]).map((v) => (
                <tr key={v.id}>
                  <Td>{can(staff, CLINICAL) ? <Link className="text-primary" href={`/opd/${v.id}`}>{dateFr(v.visit_date)}</Link> : dateFr(v.visit_date)}</Td>
                  <Td>{v.doctor?.full_name ?? "—"}</Td>
                  <Td className="text-muted">{v.reason ?? "—"}</Td>
                  <Td>{can(staff, CLINICAL) ? v.notes?.diagnosis ?? "—" : ""}</Td>
                  <Td><Badge tone={OPD_STATUS[v.status]?.tone}>{OPD_STATUS[v.status]?.label}</Badge></Td>
                </tr>
              ))}
            </Table>
          </Card>
          {can(staff, LAB_ROLES) && (
            <Card title="Examens de laboratoire">
              <Table head={["Date", "Examens", "Statut"]} empty="Aucun examen.">
                {((labs.data ?? []) as Lab[]).map((l) => (
                  <tr key={l.id}>
                    <Td><Link className="text-primary" href={`/labo/${l.id}`}>{dateFr(l.created_at)}</Link></Td>
                    <Td>{l.items.map((i) => i.test_name).join(", ")}</Td>
                    <Td><Badge tone={LAB_STATUS[l.status]?.tone}>{LAB_STATUS[l.status]?.label}</Badge></Td>
                  </tr>
                ))}
              </Table>
            </Card>
          )}
          <Card title="Rendez-vous">
            <Table head={["Date", "Médecin", "Motif", "Statut"]} empty="Aucun rendez-vous.">
              {((appts.data ?? []) as unknown as Appt[]).map((r) => (
                <tr key={r.id}>
                  <Td>{dateTimeFr(r.start_at)}</Td>
                  <Td>{r.doctor?.full_name ?? "—"}</Td>
                  <Td className="text-muted">{r.reason ?? "—"}</Td>
                  <Td><Badge tone={APPT_STATUS[r.status]?.tone}>{APPT_STATUS[r.status]?.label}</Badge></Td>
                </tr>
              ))}
            </Table>
          </Card>
          <Card title="Factures">
            <Table head={["N°", "Date", "Total", "Payé", "Statut"]} empty="Aucune facture.">
              {(invoices.data ?? []).map((i) => (
                <tr key={i.id}>
                  <Td>{can(staff, BILLING) ? <Link className="text-primary" href={`/factures/${i.id}`}>{i.number}</Link> : i.number}</Td>
                  <Td>{dateFr(i.issued_at)}</Td>
                  <Td className="tabular-nums">{fcfa(i.total)}</Td>
                  <Td className="tabular-nums">{fcfa(i.paid)}</Td>
                  <Td><Badge tone={INVOICE_STATUS[i.status]?.tone}>{INVOICE_STATUS[i.status]?.label}</Badge></Td>
                </tr>
              ))}
            </Table>
          </Card>
        </div>
        <Card title="Informations" className="h-fit">
          {can(staff, FRONT) ? (
            <form action={update} className="flex flex-col gap-4">
              <PatientFields p={p} />
              <Submit variant="secondary">Mettre à jour</Submit>
            </form>
          ) : (
            <dl className="grid gap-2 text-sm">
              <div><dt className="text-muted">Téléphone</dt><dd>{p.phone ?? "—"}</dd></div>
              <div><dt className="text-muted">Adresse</dt><dd>{p.address ?? "—"}</dd></div>
              <div><dt className="text-muted">Assurance</dt><dd>{p.insurance ?? "—"}</dd></div>
            </dl>
          )}
          <p className="mt-4 text-xs text-muted">Créé le {dateFr(p.created_at)}</p>
        </Card>
      </div>
    </>
  );
}
