import Link from "next/link";
import { Badge, Button, Card, Field, Input, Notice, PageHeader, Select, Stat, Table, Td } from "@/components/ui";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, todayISO } from "@/lib/format";
import { CRED_KIND, credState } from "@/lib/credentials";
import { HrNav } from "../nav";
import { addCredential, removeCredential } from "./actions";

export const metadata = { title: "Diplômes et habilitations" };
type C = { id: string; kind: string; label: string; issuer: string | null; reference: string | null; obtained_on: string | null; expires_on: string | null; verified_at: string | null; employee: { id: string; first_name: string; last_name: string; job_title: string; department: { name: string } | null } };
const STATE: Record<string, [string, "danger" | "warn" | "ok" | "neutral"]> = { expire: ["Expiré", "danger"], bientot: ["Expire bientôt", "warn"], valide: ["Valide", "ok"], permanent: ["Sans échéance", "neutral"] };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "rh", "direction", "qualite"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const today = todayISO(), soon = new Date(Date.now() + 60 * 864e5).toISOString().slice(0, 10);
  const [{ data }, { data: emps }] = await Promise.all([
    supabase.from("employee_credentials").select("id, kind, label, issuer, reference, obtained_on, expires_on, verified_at, employee:employees!inner(id, first_name, last_name, job_title, department:departments(name))").order("expires_on", { ascending: true, nullsFirst: false }).limit(3000),
    supabase.from("employees").select("id, first_name, last_name, matricule").eq("status", "actif").order("last_name"),
  ]);
  const q = (sp.q ?? "").toLowerCase().trim();
  const all = ((data ?? []) as unknown as C[]).filter((c) => (!sp.type || c.kind === sp.type) && (!q || `${c.label} ${c.employee.first_name} ${c.employee.last_name} ${c.employee.department?.name ?? ""}`.toLowerCase().includes(q)));
  const st = (c: C) => credState(c.expires_on, today, soon);
  const shown = sp.etat ? all.filter((c) => st(c) === sp.etat) : all;
  return (
    <>
      <PageHeader title="Diplômes, habilitations et compétences" subtitle="Échéances et alertes avant expiration ; recherche des agents habilités (l'inscription à l'Ordre est suivie dans le registre des professionnels)" actions={<Link className="text-sm text-primary" href="/rh/registre">Registre des professionnels</Link>} />
      <HrNav current="/rh/habilitations" />
      {sp.ok && <Notice tone="ok">{sp.ok === "supprime" ? "Ligne supprimée." : "Enregistré."}</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <div className="mb-4 grid gap-4 sm:grid-cols-4" data-habilitations-stats>
        <Stat label="Expirés" value={String(all.filter((c) => st(c) === "expire").length)} /><Stat label="Expirent sous 60 jours" value={String(all.filter((c) => st(c) === "bientot").length)} />
        <Stat label="Non vérifiés" value={String(all.filter((c) => !c.verified_at).length)} /><Stat label="Lignes suivies" value={String(all.length)} />
      </div>
      <form className="mb-4 flex flex-wrap items-end gap-2 text-sm">
        <input name="q" defaultValue={sp.q ?? ""} placeholder="Agent, service ou habilitation (ex. réanimation)" className="w-80 rounded-lg border border-line px-3 py-2" />
        <select name="type" defaultValue={sp.type ?? ""} className="rounded-lg border border-line px-3 py-2"><option value="">Tous les types</option>{Object.entries(CRED_KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <select name="etat" defaultValue={sp.etat ?? ""} className="rounded-lg border border-line px-3 py-2"><option value="">Tous les états</option>{Object.entries(STATE).map(([k, [v]]) => <option key={k} value={k}>{v}</option>)}</select>
        <button className="rounded-lg bg-primary px-4 py-2 font-semibold text-white">Filtrer</button>
      </form>
      <Table head={["Agent", "Service", "Type", "Intitulé", "Obtenu", "Échéance", "État", ""]} empty="Aucune ligne.">
        {shown.slice(0, 400).map((c) => (
          <tr key={c.id} data-habilitation={c.label} data-etat={st(c)}>
            <Td><Link className="text-primary" href={`/rh/personnel/${c.employee.id}`}>{c.employee.last_name.toUpperCase()} {c.employee.first_name}</Link><div className="text-xs text-muted">{c.employee.job_title}</div></Td>
            <Td className="text-sm">{c.employee.department?.name ?? "—"}</Td><Td className="text-sm">{CRED_KIND[c.kind]}</Td>
            <Td>{c.label}<div className="text-xs text-muted">{[c.issuer, c.reference].filter(Boolean).join(" · ")}{c.verified_at ? "" : " · non vérifié"}</div></Td>
            <Td>{c.obtained_on ? dateFr(c.obtained_on) : "—"}</Td><Td>{c.expires_on ? dateFr(c.expires_on) : "—"}</Td>
            <Td><Badge tone={STATE[st(c)][1]}>{STATE[st(c)][0]}</Badge></Td>
            <Td>{can(staff, ["admin", "rh"]) && <form action={removeCredential.bind(null, c.id)}><button className="text-xs text-muted underline">Supprimer</button></form>}</Td>
          </tr>))}
      </Table>
      {can(staff, ["admin", "rh"]) && (
        <Card title="Ajouter un diplôme, une habilitation ou une compétence" className="mt-6">
          <form action={addCredential} className="grid gap-2 sm:grid-cols-4" data-form-habilitation>
            <Field label="Agent"><Select name="employee_id" required defaultValue=""><option value="">Choisir…</option>{(emps ?? []).map((e) => <option key={e.id} value={e.id}>{e.last_name.toUpperCase()} {e.first_name} ({e.matricule})</option>)}</Select></Field>
            <Field label="Type"><Select name="kind" defaultValue="habilitation">{Object.entries(CRED_KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            <Field label="Intitulé" className="sm:col-span-2"><Input name="label" required /></Field>
            <Field label="Délivré par"><Input name="issuer" /></Field><Field label="Référence"><Input name="reference" /></Field>
            <Field label="Obtenu le"><Input name="obtained_on" type="date" /></Field><Field label="Expire le"><Input name="expires_on" type="date" /></Field>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="verified" /> Justificatif vérifié</label>
            <div><Button>Ajouter</Button></div>
          </form>
        </Card>)}
    </>
  );
}
