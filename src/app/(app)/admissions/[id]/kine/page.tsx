import { Badge, Card, Field, Input, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { dateTimeFr } from "@/lib/format";
import { CareHeader, careContext } from "../care-header";
import { kineSession, prescribeKine, stopKine } from "../care-actions";

export const metadata = { title: "Kinésithérapie" };
export const dynamic = "force-dynamic";
const KIND: Record<string, string> = { respiratoire: "Respiratoire", motrice: "Motrice", post_operatoire: "Postopératoire", neurologique: "Neurologique", drainage: "Drainage lymphatique", autre: "Autre" };
const ST: Record<string, { l: string; t: "primary" | "ok" | "neutral" }> = { en_cours: { l: "En cours", t: "primary" }, terminee: { l: "Terminée", t: "ok" }, arretee: { l: "Arrêtée", t: "neutral" } };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const staff = await requireRole(["admin", "medecin", "infirmier", "direction", "qualite"]);
  const { supabase, a, p, open } = await careContext(id);
  const { data: rxs } = await supabase.from("kine_prescriptions").select("*, sessions:kine_sessions(id, session_at, duration_min, content, pain_before, pain_after, tolerance, act_id, who:profiles(full_name)), by:profiles!kine_prescriptions_prescribed_by_fkey(full_name)").eq("admission_id", id).order("created_at", { ascending: false });
  const care = can(staff, ["admin", "medecin", "infirmier"]);
  return (
    <>
      <CareHeader title="Kinésithérapie" id={id} p={p} ward={(a.ward as unknown as { name: string }).name} sp={sp} ok={{ prescrit: "Kinésithérapie prescrite.", seance: "Séance enregistrée ; l'acte est ajouté au reste à facturer.", arretee: "Prescription arrêtée." }} />
      {open && can(staff, ["admin", "medecin"]) && (
        <Card title="Prescrire la kinésithérapie">
          <form action={prescribeKine.bind(null, id, p.id)} className="grid gap-3 sm:grid-cols-5" data-prescrire>
            <Field label="Type"><Select name="kind" defaultValue="respiratoire">{Object.entries(KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
            <Field label="Indication" className="sm:col-span-2"><Input name="indication" required placeholder="Encombrement bronchique après chirurgie abdominale" /></Field>
            <Field label="Séances"><Input name="sessions" type="number" min={1} max={60} defaultValue={10} /></Field>
            <Field label="Rythme"><Input name="frequency" placeholder="2 par jour" /></Field>
            <div className="sm:col-span-5"><Submit>Prescrire</Submit></div>
          </form>
        </Card>
      )}
      {(rxs ?? []).length === 0 && <p className="mt-4 text-sm text-muted">Aucune prescription de kinésithérapie pour ce séjour.</p>}
      {(rxs ?? []).map((r) => {
        const s = (r.sessions ?? []) as { id: string; session_at: string; duration_min: number; content: string; pain_before: number | null; pain_after: number | null; tolerance: string | null; act_id: string | null; who: { full_name: string } | null }[];
        return (
          <Card key={r.id} title={`${KIND[r.kind]} — ${r.indication}`} className="mt-6">
            <div className="flex flex-col gap-3 text-sm" data-prescription={r.status}>
              <div className="flex flex-wrap gap-2"><Badge tone={ST[r.status].t}>{ST[r.status].l}</Badge><Badge data-avancement>{s.length} / {r.sessions_planned} séances</Badge>{r.frequency && <Badge>{r.frequency}</Badge>}<span className="text-xs text-muted">prescrit par {(r.by as { full_name: string } | null)?.full_name ?? "—"}</span></div>
              {r.status === "en_cours" && care && open && (
                <form action={kineSession.bind(null, id, r.id)} className="grid gap-2 sm:grid-cols-6" data-seance>
                  <Field label="Durée (min)"><Input name="duration" type="number" min={5} max={180} defaultValue={30} /></Field>
                  <Field label="Contenu de la séance" className="sm:col-span-2"><Input name="content" required placeholder="Désencombrement, exercices respiratoires" /></Field>
                  <Field label="Douleur avant (0-10)"><Input name="pain_before" type="number" min={0} max={10} /></Field>
                  <Field label="Douleur après"><Input name="pain_after" type="number" min={0} max={10} /></Field>
                  <Field label="Tolérance"><Select name="tolerance" defaultValue="bonne"><option value="bonne">Bonne</option><option value="moyenne">Moyenne</option><option value="mauvaise">Mauvaise</option></Select></Field>
                  <div className="sm:col-span-6"><Submit variant="secondary">Enregistrer la séance</Submit></div>
                </form>
              )}
              {s.length > 0 && (
                <Table head={["Date", "Durée", "Contenu", "Douleur", "Tolérance", "Par"]}>
                  {s.sort((x, y) => y.session_at.localeCompare(x.session_at)).map((x) => <tr key={x.id} data-seance-faite><Td>{dateTimeFr(x.session_at)}</Td><Td>{x.duration_min} min</Td><Td>{x.content}</Td><Td>{x.pain_before ?? "—"} → {x.pain_after ?? "—"}</Td><Td>{x.tolerance ?? "—"}</Td><Td className="text-xs">{x.who?.full_name ?? "—"}</Td></tr>)}
                </Table>
              )}
              {r.status === "en_cours" && care && (
                <form action={stopKine.bind(null, id, r.id)} className="flex flex-wrap items-end gap-2"><Field label="Arrêter (motif)"><Input name="note" /></Field><Submit variant="ghost" pendingText="…">Arrêter</Submit></form>
              )}
              {r.closing_note && <p className="text-xs text-muted">{r.closing_note}</p>}
            </div>
          </Card>
        );
      })}
    </>
  );
}
