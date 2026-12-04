import Link from "next/link";
import { Badge, Button, Card, Field, Input, Notice, PageHeader, Select, Stat, Table, Td } from "@/components/ui";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, todayISO } from "@/lib/format";
import { RATING, TRAINEE } from "@/lib/hr-more";
import { HrNav } from "../nav";
import { addTrainee } from "../hr-more-actions";

export const metadata = { title: "Internes, étudiants et stagiaires" };
type T = { id: string; full_name: string; kind: string; school: string | null; level: string | null; starts_on: string; ends_on: string; final_rating: string | null; department: { name: string } | null; supervisor: { full_name: string } | null };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "rh", "direction", "medecin", "infirmier"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const today = todayISO();
  const [{ data }, { data: deps }, { data: docs }, { data: duties }] = await Promise.all([
    supabase.from("trainees").select("id, full_name, kind, school, level, starts_on, ends_on, final_rating, department:departments(name), supervisor:profiles(full_name)").order("ends_on", { ascending: false }),
    supabase.from("departments").select("id, name").eq("active", true).order("sort").order("name"),
    supabase.from("profiles").select("id, full_name").in("role", ["medecin", "infirmier"]).eq("active", true).order("full_name"),
    supabase.from("trainee_duties").select("trainee_id, duty_date, kind, trainee:trainees(full_name), department:departments(name)").gte("duty_date", today).lte("duty_date", new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10)).order("duty_date"),
  ]);
  const ts = (data ?? []) as unknown as T[];
  const current = ts.filter((t) => t.starts_on <= today && t.ends_on >= today);
  return (
    <>
      <PageHeader title="Internes, étudiants et stagiaires" subtitle="Affectations par service, encadrants, gardes, évaluation de fin de stage et attestation" />
      {can(staff, ["admin", "rh", "direction"]) && <HrNav current="/rh/stagiaires" />}
      {sp.ok && <Notice tone="ok">Enregistré.</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <div className="mb-4 grid gap-4 sm:grid-cols-4" data-stagiaires-stats>
        <Stat label="En stage aujourd'hui" value={String(current.length)} /><Stat label="Internes et résidents" value={String(current.filter((t) => ["interne", "resident"].includes(t.kind)).length)} />
        <Stat label="Fin de stage sous 15 jours" value={String(current.filter((t) => t.ends_on <= new Date(Date.now() + 15 * 864e5).toISOString().slice(0, 10)).length)} />
        <Stat label="Stages terminés à évaluer" value={String(ts.filter((t) => t.ends_on < today && !t.final_rating).length)} />
      </div>
      <h2 className="mb-2 text-base font-semibold">Gardes des 7 prochains jours</h2>
      <ul className="mb-6 grid gap-1 text-sm sm:grid-cols-2" data-gardes>{((duties ?? []) as unknown as { trainee_id: string; duty_date: string; kind: string; trainee: { full_name: string }; department: { name: string } | null }[]).map((d) => <li key={d.trainee_id + d.duty_date}>{dateFr(d.duty_date)} · {d.trainee.full_name} · {d.kind} {d.department ? `(${d.department.name})` : ""}</li>)}</ul>
      <Table head={["Nom", "Statut", "Service", "Encadrant", "Période", "Évaluation"]} empty="Aucun stagiaire.">
        {ts.map((t) => <tr key={t.id} data-stagiaire={t.full_name}><Td><Link className="font-semibold text-primary" href={`/rh/stagiaires/${t.id}`}>{t.full_name}</Link><div className="text-xs text-muted">{[t.school, t.level].filter(Boolean).join(" · ")}</div></Td><Td className="text-sm">{TRAINEE[t.kind]}</Td>
          <Td className="text-sm">{t.department?.name ?? "—"}</Td><Td className="text-sm">{t.supervisor?.full_name ?? "—"}</Td><Td className="text-sm">{dateFr(t.starts_on)} → {dateFr(t.ends_on)}</Td>
          <Td>{t.final_rating ? <Badge tone="ok">{RATING[t.final_rating]}</Badge> : t.ends_on < today ? <Badge tone="warn">À évaluer</Badge> : ""}</Td></tr>)}
      </Table>
      {can(staff, ["admin", "rh"]) && (
        <Card title="Accueillir un stagiaire" className="mt-6">
          <form action={addTrainee} className="grid gap-2 sm:grid-cols-3" data-form-stagiaire>
            <Field label="Nom complet"><Input name="full_name" required /></Field>
            <Field label="Statut"><Select name="kind" defaultValue="interne">{Object.entries(TRAINEE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            <Field label="École ou faculté"><Input name="school" /></Field><Field label="Niveau"><Input name="level" /></Field>
            <Field label="Service d'affectation"><Select name="department_id" defaultValue=""><option value="">—</option>{(deps ?? []).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select></Field>
            <Field label="Encadrant"><Select name="supervisor_id" defaultValue=""><option value="">—</option>{(docs ?? []).map((x) => <option key={x.id} value={x.id}>{x.full_name}</option>)}</Select></Field>
            <Field label="Début"><Input name="starts_on" type="date" required /></Field><Field label="Fin"><Input name="ends_on" type="date" required /></Field><Field label="Téléphone"><Input name="phone" /></Field>
            <div><Button>Enregistrer</Button></div>
          </form>
        </Card>)}
    </>
  );
}
