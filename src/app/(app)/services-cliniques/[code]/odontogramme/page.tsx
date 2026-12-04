import Link from "next/link";
import { notFound } from "next/navigation";
import { Button, Card, Field, Input, Notice, PageHeader, Select } from "@/components/ui";
import { PrintButton } from "@/components/print-button";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { age, dateFr, fullName } from "@/lib/format";
import { ADULT, CHILD, TOOTH_STATUS } from "@/lib/dental";
import { recordTooth } from "./actions";

export const metadata = { title: "Schéma dentaire" };

export default async function Page({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "medecin", "infirmier"]);
  const { code } = await params;
  if (!["ODO", "SMF"].includes(code)) notFound();
  const sp = await searchParams;
  const supabase = await createClient();
  const file = (sp.dossier ?? "").trim();
  const { data: p } = file ? await supabase.from("patients").select("id, first_name, last_name, file_number, birth_date").eq("file_number", file).maybeSingle() : { data: null };
  const { data: fs } = p ? await supabase.from("dental_findings").select("tooth, status, note, recorded_at, by:profiles(full_name)").eq("patient_id", p.id).order("recorded_at", { ascending: false }).limit(500) : { data: [] };
  type F = { tooth: number; status: string; note: string | null; recorded_at: string; by: { full_name: string } | null };
  const list = (fs ?? []) as unknown as F[];
  const cur = new Map<number, F>();
  for (const f of list) if (!cur.has(f.tooth)) cur.set(f.tooth, f);
  const tooth = (t: number) => {
    const s = cur.get(t)?.status;
    return (
      <div key={t} className="flex w-9 flex-col items-center" data-dent={t} data-etat={s ?? ""} title={s ? `${t} : ${TOOTH_STATUS[s].label}${cur.get(t)?.note ? ` — ${cur.get(t)?.note}` : ""}` : String(t)}>
        <div className="h-9 w-7 rounded-md border-2 border-ink/40" style={{ background: s ? TOOTH_STATUS[s].color : "transparent" }} />
        <span className="text-[10px] tabular-nums">{t}</span>
      </div>);
  };
  const arch = (rows: number[][]) => rows.map((r, i) => <div key={i} className="flex justify-center gap-0.5">{r.slice(0, r.length / 2).map(tooth)}<div className="w-3" />{r.slice(r.length / 2).map(tooth)}</div>);
  return (
    <>
      <PageHeader title="Schéma dentaire" subtitle="Odontogramme (numérotation internationale FDI) : état actuel de chaque dent et historique des constats" actions={<><PrintButton /><Link className="text-sm text-primary print:hidden" href={`/services-cliniques/${code}`}>← Retour au service</Link></>} />
      <form className="mb-4 flex items-end gap-2 print:hidden"><Field label="N° de dossier du patient"><Input name="dossier" defaultValue={file} placeholder="P26-00123" /></Field><Button variant="secondary">Ouvrir</Button></form>
      {file && !p && <Notice tone="warn">Aucun dossier ne porte ce numéro.</Notice>}
      {sp.ok && <Notice tone="ok">{sp.ok} constat(s) enregistré(s).</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      {p && (
        <>
          <p className="mb-3 text-sm"><b>{fullName(p)}</b>{p.birth_date ? `, ${age(p.birth_date)}` : ""} · dossier {p.file_number}</p>
          <Card title="Denture permanente" className="mb-4"><div className="space-y-3" data-arcade="adulte">{arch(ADULT)}</div></Card>
          <Card title="Dents de lait" className="mb-4"><div className="space-y-3">{arch(CHILD)}</div></Card>
          <div className="mb-4 flex flex-wrap gap-3 text-xs">{Object.entries(TOOTH_STATUS).map(([k, v]) => <span key={k} className="flex items-center gap-1"><span className="inline-block h-3 w-3 rounded-sm border border-ink/40" style={{ background: v.color }} />{v.label}</span>)}</div>
          {can(staff, ["admin", "medecin"]) && (
            <Card title="Enregistrer un constat" className="mb-4 print:hidden">
              <form action={recordTooth.bind(null, code, p.file_number)} className="grid gap-3 sm:grid-cols-[1fr_1fr_2fr_auto] sm:items-end" data-form-dent>
                <Field label="Dent(s)" hint="ex. 16, 26, 36"><Input name="teeth" required /></Field>
                <Field label="État"><Select name="status" defaultValue="carie">{Object.entries(TOOTH_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select></Field>
                <Field label="Remarque"><Input name="note" placeholder="ex. carie occlusale" /></Field>
                <Button>Enregistrer</Button>
              </form>
            </Card>)}
          <Card title="Historique des constats">
            {list.length === 0 ? <p className="text-sm text-muted">Aucun constat.</p> : <ul className="text-sm" data-historique>{list.slice(0, 100).map((f, i) => <li key={i}>{dateFr(f.recorded_at)} · dent {f.tooth} : {TOOTH_STATUS[f.status]?.label}{f.note ? ` — ${f.note}` : ""} <span className="text-muted">({f.by?.full_name})</span></li>)}</ul>}
          </Card>
        </>)}
    </>
  );
}
