import Link from "next/link";
import { Input, Notice, PageHeader, Select } from "@/components/ui";
import { Submit } from "@/components/submit";
import { PrintButton } from "@/components/print-button";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fullName } from "@/lib/format";
import { TRACE_OUTCOME, TRACE_SOURCE } from "@/lib/tracing";
import { completeVisit } from "../actions";
import { assignVisit } from "../agents/actions";

export const metadata = { title: "Visites à domicile" };

// Feuille de route des visites à domicile : imprimable pour l'agent ou le relais communautaire.
// Le motif médical n'y figure pas (confidentialité dans le quartier) : seulement « suivi ».
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "medecin", "infirmier", "accueil", "direction"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase.from("tracing_actions").select("id, planned_on, source, notes, patient_id, agent_id, patient:patients(first_name, last_name, file_number, phone, address, emergency_contact)").eq("status", "planifiee").order("planned_on").limit(200);
  type V = { id: string; agent_id: string | null; planned_on: string; source: string; notes: string | null; patient_id: string; patient: { first_name: string; last_name: string; file_number: string; phone: string | null; address: string | null; emergency_contact: string | null } | null };
  const list = (data ?? []) as unknown as V[];
  const write = can(staff, ["admin", "medecin", "infirmier", "accueil"]);
  const { data: agents } = await supabase.from("community_agents").select("id, name, zone").eq("active", true).order("name");
  return (
    <>
      <div className="no-print"><PageHeader title="Visites à domicile" subtitle="Feuille de route des agents et relais communautaires" actions={<><PrintButton label="Imprimer la feuille de route" /><Link className="text-sm text-primary" href="/suivi-communautaire/agents">Agents communautaires</Link><Link className="text-sm text-primary" href="/suivi-communautaire">Perdus de vue</Link></>} /></div>
      {sp.ok && <Notice tone="ok">{sp.ok === "confiee" ? "Visite confiée : elle apparaîtra sur le téléphone de l'agent à sa prochaine synchronisation." : "Compte rendu de visite enregistré."}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="print-area">
        <h2 className="mb-1 hidden text-lg font-bold print:block">{staff.clinic.name} — visites à domicile</h2>
        <p className="mb-3 hidden text-xs print:block">Document confidentiel : ne pas laisser au domicile. Motif à n&apos;évoquer qu&apos;avec le patient lui-même.</p>
        {list.length === 0 ? <p className="text-sm text-muted">Aucune visite planifiée.</p> : (
          <table className="w-full border-collapse text-sm">
            <thead><tr className="border-b border-line text-left text-xs uppercase text-muted"><th className="py-2">Date</th><th>Patient</th><th>Adresse / repères</th><th>Téléphone</th><th className="no-print">Agent</th><th className="no-print">Compte rendu</th><th className="hidden print:table-cell">Résultat</th></tr></thead>
            <tbody className="divide-y divide-line">
              {list.map((v) => (
                <tr key={v.id} data-visite={v.patient?.file_number} className="align-top">
                  <td className="py-2 pr-2">{dateFr(v.planned_on)}</td>
                  <td className="pr-2"><Link className="font-medium text-primary print:text-ink" href={`/patients/${v.patient_id}`}>{v.patient ? fullName(v.patient) : "—"}</Link><span className="block text-xs text-muted">{v.patient?.file_number} · suivi {v.source === "programme" ? "" : `(${TRACE_SOURCE[v.source].toLowerCase()})`}</span></td>
                  <td className="pr-2">{v.patient?.address ?? "—"}{v.notes ? <span className="block text-xs text-muted">{v.notes}</span> : null}</td>
                  <td className="pr-2">{v.patient?.phone ?? "—"}{v.patient?.emergency_contact ? <span className="block text-xs text-muted">{v.patient.emergency_contact}</span> : null}</td>
                  <td className="no-print">{write && (agents ?? []).length > 0 ? (
                    <form action={assignVisit.bind(null, v.id)} className="flex gap-1" data-confier>
                      <Select name="agent_id" defaultValue={v.agent_id ?? ""} className="w-40" aria-label="Agent"><option value="">Non confiée</option>{(agents ?? []).map((a) => <option key={a.id} value={a.id}>{a.name} ({a.zone})</option>)}</Select>
                      <Submit className="px-2 py-1" variant="secondary">Confier</Submit>
                    </form>
                  ) : "—"}</td>
                  <td className="no-print">{write && (
                    <form action={completeVisit.bind(null, v.id)} className="flex flex-wrap gap-2">
                      <Select name="outcome" defaultValue="" className="w-48"><option value="">Résultat…</option>{Object.entries(TRACE_OUTCOME).map(([k, o]) => <option key={k} value={k}>{o.label}</option>)}</Select>
                      <Input name="agent_name" placeholder="Agent" className="w-32" />
                      <Input name="notes" placeholder="Notes" className="w-40" />
                      <Submit className="px-3 py-1">OK</Submit>
                    </form>
                  )}</td>
                  <td className="hidden print:table-cell">☐ vu · ☐ absent · ☐ refus · ☐ déménagé</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
