import Link from "next/link";
import { Badge, Button, Card, Input, Notice, PageHeader, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { fullName, timeFr, todayISO } from "@/lib/format";
import { OPD_STATUS } from "@/lib/labels";
import { CLINICAL, FRONT } from "@/lib/types";
import { addToQueue, callPatient, cancelVisit } from "./actions";
import { VISIT_TYPE } from "@/lib/tariffs";

export const metadata = { title: "Consultations" };
const OK: Record<string, string> = { ajoute: "Patient ajouté à la salle d'attente.", deja: "Ce patient est déjà dans la file aujourd'hui.", terminee: "Consultation terminée." };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(FRONT);
  const sp = await searchParams;
  const supabase = await createClient();
  const today = todayISO();
  const { data } = await supabase.from("opd_visits")
    .select("id, queue_number, status, reason, created_at, started_at, department_id, patient:patients(id, first_name, last_name, file_number), doctor:profiles(full_name), department:departments(name)")
    .eq("visit_date", today).neq("status", "annulee").order("queue_number");
  const { data: depts } = await supabase.from("departments").select("id, name").eq("active", true).not("kind", "in", "(soutien,administration,medico_technique)").order("name");
  type V = { id: string; queue_number: number; status: string; reason: string | null; created_at: string; started_at: string | null; patient: { id: string; first_name: string; last_name: string; file_number: string } | null; doctor: { full_name: string } | null; department_id: string | null; department: { name: string } | null };
  const visits = ((data ?? []) as unknown as V[]).filter((v) => !sp.service || v.department_id === sp.service);

  const q = (sp.q ?? "").trim();
  let matches: { id: string; first_name: string; last_name: string; file_number: string; phone: string | null }[] = [];
  if (q) {
    const safe = q.replace(/[%,()]/g, " ");
    const { data: m } = await supabase.from("patients").select("id, first_name, last_name, file_number, phone")
      .or(`last_name.ilike.%${safe}%,first_name.ilike.%${safe}%,phone.ilike.%${safe}%,file_number.ilike.%${safe}%`).limit(8);
    matches = m ?? [];
  }
  const { data: doctors } = await supabase.from("profiles").select("id, full_name").eq("role", "medecin").eq("active", true).order("full_name");
  const isClinical = can(staff, CLINICAL);

  return (
    <>
      <PageHeader title="Consultations du jour" subtitle={`${visits.filter((v) => v.status === "attente").length} en attente · ${visits.filter((v) => v.status === "terminee").length} terminée(s)`} actions={<Link className="rounded-lg border border-line bg-white px-3 py-2 text-sm font-semibold" href="/opd/indicateurs">Indicateurs</Link>} />
      {sp.ok && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}

      <Card title="Ajouter un patient sans rendez-vous" className="mb-6">
        <form className="flex gap-2">
          <Input name="q" defaultValue={q} placeholder="Rechercher : nom, téléphone, n° de dossier" />
          <Button variant="secondary" type="submit">Chercher</Button>
        </form>
        {q && (
          <ul className="mt-3 divide-y divide-line rounded-lg border border-line">
            {matches.length === 0 && <li className="px-3 py-3 text-sm text-muted">Aucun patient. <Link className="font-semibold text-primary" href="/patients/nouveau">Créer le dossier</Link></li>}
            {matches.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
                <span><b>{fullName(m)}</b> <span className="text-muted">· {m.file_number}{m.phone ? ` · ${m.phone}` : ""}</span></span>
                <form action={addToQueue.bind(null, m.id)} className="flex items-center gap-2">
                  <select name="department_id" aria-label="Service" className="rounded-lg border border-line px-2 py-1 text-sm" defaultValue={sp.service ?? ""}>
                    <option value="">Service : celui du médecin</option>
                    {(depts ?? []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </select>
                  <select name="doctor_id" aria-label="Médecin" className="rounded-lg border border-line px-2 py-1 text-sm">
                    <option value="">Médecin : au premier libre</option>
                    {(doctors ?? []).map((d) => <option key={d.id} value={d.id}>{d.full_name}</option>)}
                  </select>
                  <select name="visit_type" aria-label="Type de consultation" className="rounded-lg border border-line px-2 py-1 text-sm" defaultValue="premiere">
                    {Object.entries(VISIT_TYPE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                  <input name="reason" placeholder="Motif" className="w-32 rounded-lg border border-line px-2 py-1 text-sm" />
                  <Submit className="px-3 py-1" pendingText="…">Ajouter</Submit>
                </form>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <form className="mb-3 flex items-center gap-2 text-sm">
        <select name="service" aria-label="Service" defaultValue={sp.service ?? ""} className="rounded-lg border border-line bg-white px-2 py-1">
          <option value="">Tous les services</option>
          {(depts ?? []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
        <button className="rounded-lg border border-line bg-white px-3 py-1 font-semibold">Filtrer</button>
      </form>
      <Table head={["N°", "Patient", "Arrivée", "Motif", "Médecin", "Statut", ""]} empty="Personne en salle d'attente pour l'instant.">
        {visits.map((v) => (
          <tr key={v.id} data-terminee={v.status === "terminee" ? "" : undefined}>
            <Td className="text-lg font-bold tabular-nums">{v.queue_number}</Td>
            <Td>{v.patient ? <Link className="font-semibold text-primary" href={`/patients/${v.patient.id}`}>{fullName(v.patient)}</Link> : "—"}<div className="text-xs text-muted">{v.patient?.file_number}</div></Td>
            <Td className="tabular-nums">{timeFr(v.created_at)}</Td>
            <Td className="text-muted">{v.reason ?? "—"}</Td>
            <Td>{v.doctor?.full_name ?? "—"}{v.department && <div className="text-xs text-muted">{v.department.name}</div>}</Td>
            <Td><Badge tone={OPD_STATUS[v.status]?.tone}>{OPD_STATUS[v.status]?.label}</Badge></Td>
            <Td className="text-right">
              <div className="flex justify-end gap-2">
                {isClinical && v.status === "attente" && <form action={callPatient.bind(null, v.id)}><Submit className="px-3 py-1" pendingText="…">Appeler</Submit></form>}
                {isClinical && v.status !== "attente" && <Link className="text-sm font-semibold text-primary" href={`/opd/${v.id}`}>Ouvrir</Link>}
                {v.status === "attente" && <form action={cancelVisit.bind(null, v.id)}><Submit variant="ghost" className="px-2 py-1" pendingText="…">Retirer</Submit></form>}
              </div>
            </Td>
          </tr>
        ))}
      </Table>
    </>
  );
}
