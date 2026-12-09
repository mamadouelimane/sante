import Link from "next/link";
import { Badge, Button, Card, Field, Input, Notice, PageHeader, Select, Stat, Table, Td } from "@/components/ui";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr, todayISO } from "@/lib/format";
import { recordRemoval, recordWaste, saveWasteSettings } from "../dechets-actions";

export const metadata = { title: "Déchets d'activités de soins" };
const STREAM_LABEL: Record<string, string> = { dasri: "DASRI (infectieux)", piquants: "Objets piquants et coupants", anatomiques: "Pièces anatomiques", chimiques: "Déchets chimiques", medicaments: "Médicaments non utilisés", daom: "Déchets assimilés ménagers" };
const OK: Record<string, string> = { production: "Production enregistrée.", enlevement: "Enlèvement enregistré avec son bordereau.", parametres: "Paramètres enregistrés." };
const TREAT: Record<string, string> = { incineration: "Incinération", banalisation: "Banalisation", enfouissement: "Enfouissement", autre: "Autre" };
const fmt = (v: number) => (Math.round(v * 10) / 10).toLocaleString("fr-FR");

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "technique", "qualite", "direction", "infirmier", "pharmacie"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const since = new Date(Date.now() - 30 * 864e5);
  const [{ data: deps }, { data: prods }, { data: rems }, { data: s }, { data: pd }, { count: beds }] = await Promise.all([
    supabase.from("departments").select("id, name").eq("active", true).order("sort").order("name"),
    supabase.from("waste_productions").select("id, stream, weight_kg, containers, recorded_at, removal_id, department_id, department:departments(name)").or(`recorded_at.gte.${since.toISOString()},removal_id.is.null`).order("recorded_at", { ascending: false }).limit(5000),
    supabase.from("waste_removals").select("*").gte("removed_at", since.toISOString()).order("removed_at", { ascending: false }),
    supabase.from("waste_settings").select("*").maybeSingle(),
    supabase.rpc("patient_days", { p_from: since.toISOString().slice(0, 10), p_to: todayISO() }),
    supabase.from("beds").select("id", { count: "exact", head: true }),
  ]);
  type P = { id: string; stream: string; weight_kg: number; containers: number | null; recorded_at: string; removal_id: string | null; department_id: string; department: { name: string } };
  const ps = (prods ?? []) as unknown as P[];
  const month = ps.filter((p) => Date.parse(p.recorded_at) >= since.getTime());
  const pending = ps.filter((p) => !p.removal_id && p.stream !== "daom");
  const oldest = pending.length ? Math.max(...pending.map((p) => (Date.now() - Date.parse(p.recorded_at)) / 3.6e6)) : 0;
  const tooOld = s?.max_storage_hours ? pending.filter((p) => (Date.now() - Date.parse(p.recorded_at)) / 3.6e6 > s.max_storage_hours!) : [];
  const dasriKg = month.filter((p) => ["dasri", "piquants", "anatomiques"].includes(p.stream)).reduce((t, p) => t + Number(p.weight_kg), 0);
  const days = Number(pd ?? 0);
  const byStream = Object.keys(STREAM_LABEL).map((k) => ({ k, kg: month.filter((p) => p.stream === k).reduce((t, p) => t + Number(p.weight_kg), 0), pend: pending.filter((p) => p.stream === k).reduce((t, p) => t + Number(p.weight_kg), 0) }));
  const byDept = new Map<string, { name: string; kg: number }>();
  for (const p of month.filter((x) => x.stream !== "daom")) { const x = byDept.get(p.department_id) ?? { name: p.department.name, kg: 0 }; x.kg += Number(p.weight_kg); byDept.set(p.department_id, x); }
  const pro = can(staff, ["admin", "technique", "qualite"]);
  return (
    <>
      <PageHeader title="Déchets d'activités de soins" subtitle="Production par service et par filière, entreposage, enlèvements et bordereaux de suivi — 30 derniers jours" actions={<div className="flex gap-3"><Link className="text-sm text-primary" href="/hygiene">← Hygiène</Link>{can(staff, ["admin", "qualite", "technique", "direction"]) && <Link className="text-sm text-primary" href="/hygiene/dechets/traitements">Traitements et incinérateurs</Link>}</div>} />
      {sp.ok && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      {tooOld.length > 0 && <Notice tone="danger"><span data-alerte-entreposage>{tooOld.length} lot(s) de déchets à risque entreposé(s) depuis plus de {s!.max_storage_hours} h : organisez l&apos;enlèvement.</span></Notice>}
      <div className="mb-6 grid gap-4 sm:grid-cols-4" data-dechets-stats>
        <Stat label="Déchets à risque produits" value={`${fmt(dasriKg)} kg`} hint="DASRI, piquants, anatomiques" />
        <Stat label="Par journée d'hospitalisation" value={days ? `${fmt(dasriKg / days)} kg` : "—"} hint={beds ? `${fmt(dasriKg / 30 / beds)} kg par lit et par jour` : undefined} />
        <Stat label="En attente d'enlèvement" value={`${fmt(pending.reduce((t, p) => t + Number(p.weight_kg), 0))} kg`} hint={pending.length ? `le plus ancien : ${Math.round(oldest)} h` : undefined} />
        <Stat label="Enlèvements (30 j)" value={String((rems ?? []).length)} hint={`${fmt((rems ?? []).reduce((t, r) => t + Number(r.total_kg), 0))} kg`} />
      </div>
      <div className="grid gap-6 xl:grid-cols-2">
        <Card title="Déclarer une production">
          <form action={recordWaste} className="grid gap-2 sm:grid-cols-4" data-form-dechet>
            <Field label="Service"><Select name="department_id" required defaultValue=""><option value="">Choisir…</option>{(deps ?? []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select></Field>
            <Field label="Filière"><Select name="stream" defaultValue="dasri">{Object.entries(STREAM_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            <Field label="Poids (kg)"><Input name="weight_kg" inputMode="decimal" required /></Field>
            <Field label="Contenants"><Input name="containers" inputMode="numeric" /></Field>
            <div><Button>Enregistrer</Button></div>
          </form>
        </Card>
        {pro && (
          <Card title="Enlèvement par le prestataire">
            <form action={recordRemoval} className="grid gap-2 sm:grid-cols-3" data-form-enlevement>
              <Field label="Prestataire"><Input name="provider" required /></Field>
              <Field label="N° de bordereau de suivi"><Input name="manifest_no" required /></Field>
              <Field label="Traitement"><Select name="treatment" defaultValue="incineration">{Object.entries(TREAT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
              <div className="flex flex-wrap gap-3 text-sm sm:col-span-3">{Object.entries(STREAM_LABEL).map(([k, v]) => <label key={k} className="flex items-center gap-1"><input type="checkbox" name={`s_${k}`} defaultChecked={k === "dasri" || k === "piquants"} /> {v}</label>)}</div>
              <div><Button variant="secondary">Enregistrer l&apos;enlèvement</Button></div>
            </form>
          </Card>)}
      </div>
      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <Card title="Par filière (30 jours)"><Table head={["Filière", "Produit", "En attente"]}>{byStream.map((x) => <tr key={x.k} data-filiere={x.k}><Td>{STREAM_LABEL[x.k]}</Td><Td>{fmt(x.kg)} kg</Td><Td>{x.pend ? `${fmt(x.pend)} kg` : ""}</Td></tr>)}</Table></Card>
        <Card title="Déchets à risque par service (30 jours)"><Table head={["Service", "Poids"]}>{[...byDept.values()].sort((a, b) => b.kg - a.kg).map((d) => <tr key={d.name}><Td>{d.name}</Td><Td>{fmt(d.kg)} kg</Td></tr>)}</Table></Card>
      </div>
      <h2 className="mb-2 mt-6 text-base font-semibold">Enlèvements</h2>
      <Table head={["Date", "Prestataire", "Bordereau", "Filières", "Poids", "Traitement"]} empty="Aucun enlèvement sur la période.">
        {((rems ?? []) as { id: string; removed_at: string; provider: string; manifest_no: string; streams: string[]; total_kg: number; treatment: string }[]).map((r) => <tr key={r.id} data-enlevement={r.manifest_no}><Td>{dateTimeFr(r.removed_at)}</Td><Td>{r.provider}</Td><Td className="font-mono text-xs">{r.manifest_no}</Td><Td className="text-xs">{r.streams.map((x) => STREAM_LABEL[x]).join(", ")}</Td><Td>{fmt(Number(r.total_kg))} kg</Td><Td>{TREAT[r.treatment]}</Td></tr>)}
      </Table>
      {can(staff, ["admin", "qualite"]) && (
        <Card title="Paramètres" className="mt-6">
          <form action={saveWasteSettings} className="flex flex-wrap items-end gap-2" data-form-dechets-parametres>
            <input type="hidden" name="back" value="/hygiene/dechets" /><input type="hidden" name="sha_target_l_per_1000" value={s?.sha_target_l_per_1000 ?? ""} />
            <Field label="Délai maximal d'entreposage des déchets à risque (heures)"><Input name="max_storage_hours" inputMode="numeric" defaultValue={s?.max_storage_hours ?? ""} className="w-28" /></Field>
            <Button variant="secondary">Enregistrer</Button>
          </form>
          <p className="mt-2 text-xs text-muted">Délai fixé par l&apos;établissement selon la réglementation applicable et les quantités produites ; au-delà, une alerte s&apos;affiche.</p>
          {!s?.max_storage_hours && <Badge tone="warn">Délai non saisi : pas d&apos;alerte d&apos;entreposage</Badge>}
        </Card>)}
    </>
  );
}
