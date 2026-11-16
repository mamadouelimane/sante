import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, Field, Input, LinkButton, Notice, PageHeader, Select, Table, Td, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { logAccess } from "@/lib/refs";
import { dateTimeFr, days, fullName, timeFr } from "@/lib/format";
import { NEWS_LABEL, news2 } from "@/lib/news2";
import { addNote, addVitals, administer } from "./actions";

export const metadata = { title: "Dossier de soins" };
const TABS = [["constantes", "Constantes et score"], ["administrations", "Administrations"], ["transmissions", "Transmissions"]] as const;
const ADM: Record<string, { label: string; tone: "ok" | "warn" | "danger" | "neutral" }> = {
  donne: { label: "Donné", tone: "ok" }, refuse: { label: "Refusé", tone: "danger" }, non_donne: { label: "Non donné", tone: "warn" }, reporte: { label: "Reporté", tone: "neutral" },
};

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const { id } = await params;
  const sp = await searchParams;
  await requireRole(["admin", "medecin", "infirmier"]);
  const vue = TABS.some(([k]) => k === sp.vue) ? sp.vue : "constantes";
  const supabase = await createClient();
  const { data: a } = await supabase.from("admissions").select("id, status, admitted_at, diagnosis, ward:wards(name), bed:beds(number), patient:patients(id, first_name, last_name, file_number, allergies, birth_date)").eq("id", id).maybeSingle();
  if (!a) notFound();
  const p = a.patient as unknown as { id: string; first_name: string; last_name: string; file_number: string; allergies: string[] };
  await logAccess(p.id, "soins", id);
  const [{ data: vitals }, { data: items }, { data: admins }, { data: notes }] = await Promise.all([
    supabase.from("vitals").select("*, by:profiles(full_name)").eq("admission_id", id).order("taken_at", { ascending: false }).limit(50),
    supabase.from("prescription_items").select("id, dose, route, frequency, duration_days, drug:drugs(dci, strength, high_risk), prescription:prescriptions!inner(admission_id, status, number)").eq("prescription.admission_id", id).neq("prescription.status", "annulee"),
    supabase.from("med_admins").select("id, status, dose, scanned, note, at, prescription_item_id, by:profiles(full_name)").eq("admission_id", id).order("at", { ascending: false }).limit(100),
    supabase.from("nursing_notes").select("*, author:profiles(full_name)").eq("admission_id", id).order("at", { ascending: false }).limit(50),
  ]);
  type It = { id: string; dose: string; route: string; frequency: string; duration_days: number; drug: { dci: string; strength: string | null; high_risk: boolean } };
  const its = (items ?? []) as unknown as It[];
  const last = vitals?.[0];
  const score = last ? news2(last) : null;
  const open = a.status === "en_cours";

  return (
    <>
      <PageHeader title={`Soins — ${fullName(p)}`} subtitle={`${(a.ward as unknown as { name: string }).name} · lit ${(a.bed as unknown as { number: string } | null)?.number ?? "—"} · J${days(a.admitted_at)} · ${p.file_number}`}
        actions={<><LinkButton variant="secondary" href={`/admissions/${id}`}>Séjour</LinkButton><LinkButton variant="secondary" href="/soins">Tous les patients</LinkButton></>} />
      {sp.ok && <Notice tone="ok">Enregistré.</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      {(p.allergies ?? []).length > 0 && <Notice tone="danger"><b>Allergies :</b> {p.allergies.join(", ")}</Notice>}
      {score && <div className="mb-4 flex flex-wrap items-center gap-2 text-sm"><Badge tone={NEWS_LABEL[score.risk].tone}>NEWS2 {score.score} · {NEWS_LABEL[score.risk].label}{score.partial ? " (partiel)" : ""}</Badge><span className="text-muted">{NEWS_LABEL[score.risk].action} · dernière prise {timeFr(last!.taken_at)}</span></div>}
      <nav className="mb-6 flex flex-wrap gap-1 border-b border-line">
        {TABS.map(([k, l]) => <Link key={k} href={`/admissions/${id}/soins?vue=${k}`} className={`-mb-px border-b-2 px-3 py-2 text-sm ${vue === k ? "border-primary font-semibold text-primary" : "border-transparent text-muted"}`}>{l}</Link>)}
      </nav>

      {vue === "constantes" && (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <Table head={["Heure", "TA", "FC", "FR", "SpO₂", "T°", "Conscience", "Douleur", "NEWS2", "Par"]} empty="Aucune constante.">
              {(vitals ?? []).map((v) => {
                const s = news2(v);
                return (
                  <tr key={v.id}>
                    <Td className="tabular-nums">{dateTimeFr(v.taken_at)}</Td><Td className="tabular-nums">{v.sys ?? "—"}/{v.dia ?? "—"}</Td><Td>{v.hr ?? "—"}</Td><Td>{v.rr ?? "—"}</Td>
                    <Td>{v.spo2 ?? "—"}{v.o2 ? " (O₂)" : ""}</Td><Td>{v.temp ?? "—"}</Td><Td>{v.consciousness}</Td><Td>{v.pain ?? "—"}</Td>
                    <Td><Badge tone={NEWS_LABEL[s.risk].tone}>{s.score}</Badge></Td><Td className="text-xs text-muted">{(v.by as { full_name: string } | null)?.full_name}</Td>
                  </tr>
                );
              })}
            </Table>
          </div>
          {open && (
            <Card title="Nouvelle prise de constantes" className="h-fit">
              <form action={addVitals.bind(null, id, p.id)} className="grid grid-cols-2 gap-3">
                <Field label="TA systolique"><Input name="sys" inputMode="numeric" /></Field>
                <Field label="TA diastolique"><Input name="dia" inputMode="numeric" /></Field>
                <Field label="Fréquence cardiaque"><Input name="hr" inputMode="numeric" /></Field>
                <Field label="Fréquence respiratoire"><Input name="rr" inputMode="numeric" /></Field>
                <Field label="SpO₂ (%)"><Input name="spo2" inputMode="numeric" /></Field>
                <Field label="Température (°C)"><Input name="temp" inputMode="decimal" /></Field>
                <Field label="Conscience"><Select name="consciousness" defaultValue="A"><option value="A">Alerte</option><option value="C">Confusion récente</option><option value="V">Répond à la voix</option><option value="P">Répond à la douleur</option><option value="U">Aucune réponse</option></Select></Field>
                <Field label="Douleur (0-10)"><Input name="pain" type="number" min={0} max={10} /></Field>
                <Field label="Glycémie (g/l)"><Input name="glucose" inputMode="decimal" /></Field>
                <Field label="Poids (kg)"><Input name="weight" inputMode="decimal" /></Field>
                <label className="col-span-2 flex items-center gap-2 text-sm"><input type="checkbox" name="o2" value="1" /> Sous oxygène</label>
                <Field label="Remarque" className="col-span-2"><Input name="notes" /></Field>
                <div className="col-span-2"><Submit>Enregistrer</Submit></div>
              </form>
            </Card>
          )}
        </div>
      )}

      {vue === "administrations" && (
        <div className="flex flex-col gap-6">
          {its.length === 0 && <Notice tone="info">Aucun médicament prescrit pour ce séjour.</Notice>}
          {its.map((i) => {
            const hist = (admins ?? []).filter((x) => x.prescription_item_id === i.id);
            return (
              <Card key={i.id} title={`${i.drug.dci} ${i.drug.strength ?? ""} — ${i.dose}, ${i.route}, ${i.frequency}`}>
                {i.drug.high_risk && <Notice tone="warn">Médicament à haut risque : double vérification de la dose avant administration.</Notice>}
                {open && (
                  <form action={administer.bind(null, id, p.file_number)} className="mb-4 grid gap-3 sm:grid-cols-5" data-admin={i.drug.dci}>
                    <input type="hidden" name="item_id" value={i.id} />
                    <Field label="Scan du bracelet"><Input name="scan" placeholder={`ex. ${p.file_number}`} autoComplete="off" /></Field>
                    <Field label="Statut"><Select name="status" defaultValue="donne">{Object.entries(ADM).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select></Field>
                    <Field label="Dose donnée"><Input name="dose" defaultValue={i.dose} /></Field>
                    <Field label="Motif / remarque"><Input name="note" /></Field>
                    <div className="flex items-end"><Submit className="w-full">Enregistrer</Submit></div>
                  </form>
                )}
                <ul className="flex flex-col gap-1 text-sm">
                  {hist.length === 0 && <li className="text-muted">Aucune administration enregistrée.</li>}
                  {hist.map((h) => (
                    <li key={h.id}>{dateTimeFr(h.at)} · <Badge tone={ADM[h.status].tone}>{ADM[h.status].label}</Badge> {h.dose} · {(h.by as unknown as { full_name: string } | null)?.full_name} {h.scanned ? <Badge tone="ok">bracelet vérifié</Badge> : <Badge tone="warn">sans scan</Badge>}{h.note ? ` · ${h.note}` : ""}</li>
                  ))}
                </ul>
              </Card>
            );
          })}
        </div>
      )}

      {vue === "transmissions" && (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="flex flex-col gap-3 lg:col-span-2">
            {(notes ?? []).length === 0 && <p className="text-sm text-muted">Aucune transmission.</p>}
            {(notes ?? []).map((t) => (
              <div key={t.id} className="rounded-lg border border-line bg-surface p-4 text-sm">
                <div className="mb-1 flex justify-between"><b>Cible : {t.target}</b><span className="text-xs text-muted">{dateTimeFr(t.at)} · {(t.author as { full_name: string } | null)?.full_name}</span></div>
                {t.data && <p><b>D</b> · {t.data}</p>}{t.actions && <p><b>A</b> · {t.actions}</p>}{t.results && <p><b>R</b> · {t.results}</p>}
              </div>
            ))}
          </div>
          {open && (
            <Card title="Transmission ciblée" className="h-fit">
              <form action={addNote.bind(null, id)} className="flex flex-col gap-3">
                <Field label="Cible"><Input name="target" required placeholder="Douleur, risque de chute…" /></Field>
                <Field label="Données"><Textarea name="data" className="min-h-16" /></Field>
                <Field label="Actions"><Textarea name="actions" className="min-h-16" /></Field>
                <Field label="Résultats"><Textarea name="results" className="min-h-16" /></Field>
                <Submit>Enregistrer</Submit>
              </form>
            </Card>
          )}
        </div>
      )}
    </>
  );
}
