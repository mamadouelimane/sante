import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, Field, Input, LinkButton, Notice, PageHeader, Select, Stat, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr, fcfa, fullName } from "@/lib/format";
import { EQ_STATUS, OPD_STATUS, ROLE_LABEL } from "@/lib/labels";
import { DEPT_KIND, monthRange, type Act, type Fin } from "@/lib/departments";
import type { Role } from "@/lib/types";
import { addAct, addBeds, assignStaff, createWard, detachStaff, setWardRate, updateAct, updateDepartment } from "../actions";

export const metadata = { title: "Service" };
const OK: Record<string, string> = { maj: "Service mis à jour.", acte: "Catalogue des actes mis à jour.", unite: "Unité d'hospitalisation créée avec ses lits.", lits: "Lits ajoutés.", tarif: "Prix de journée mis à jour.", equipe: "Agent rattaché au service.", retire: "Agent retiré du service." };
const WARD_KIND: Record<string, string> = { medecine: "Médecine", chirurgie: "Chirurgie", maternite: "Maternité", pediatrie: "Pédiatrie", reanimation: "Réanimation", urgences: "Urgences", autre: "Autre" };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "direction", "medecin", "infirmier", "accueil", "caisse", "technique"]);
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: d } = await supabase.from("departments").select("*, head:profiles!departments_head_id_fkey(id, full_name), major:profiles!departments_nurse_manager_id_fkey(id, full_name)").eq("id", id).maybeSingle();
  if (!d) notFound();
  const m = monthRange();
  const yearFrom = `${new Date().getUTCFullYear()}-01-01`;
  const isHead = (d.head as { id: string } | null)?.id === staff.id;
  const seeMoney = can(staff, ["admin", "direction", "caisse"]) || isHead;
  const admin = can(staff, ["admin"]);
  // paramétrage par ceux qui dirigent le service : unités par le chef de service et les médecins du service, équipe par le chef de service
  const manage = admin || isHead || (staff.role === "medecin" && staff.department_id === id);
  const [{ data: wards }, { data: team }, { data: acts }, { data: act }, { data: finM }, { data: finY }, { data: visits }, { data: eqs }, { data: people }] = await Promise.all([
    supabase.from("wards").select("id, name, daily_rate, active, beds(status)").eq("department_id", id).order("name"),
    supabase.from("profiles").select("id, full_name, role, active").eq("department_id", id).order("role").order("full_name"),
    supabase.from("services").select("id, name, price, active").eq("department_id", id).order("name"),
    supabase.rpc("department_activity", { p_from: m.du, p_to: m.au }),
    seeMoney ? supabase.rpc("department_finance", { p_from: m.du, p_to: m.au }) : Promise.resolve({ data: [] }),
    seeMoney ? supabase.rpc("department_finance", { p_from: yearFrom, p_to: m.au }) : Promise.resolve({ data: [] }),
    can(staff, ["admin", "medecin", "infirmier", "accueil"]) ? supabase.from("opd_visits").select("id, status, created_at, patient:patients(first_name, last_name), doctor:profiles(full_name)").eq("department_id", id).order("created_at", { ascending: false }).limit(10) : Promise.resolve({ data: [] }),
    supabase.from("equipment").select("id, name, inventory_number, status").eq("department_id", id).neq("status", "reforme").order("name"),
    admin || isHead ? supabase.from("profiles").select("id, full_name, role, department_id").eq("active", true).order("full_name") : Promise.resolve({ data: [] }),
  ]);
  const a = ((act ?? []) as Act[]).find((x) => x.department_id === id);
  const fm = ((finM ?? []) as Fin[]).find((x) => x.department_id === id);
  const fy = ((finY ?? []) as Fin[]).find((x) => x.department_id === id);
  const ytdTarget = d.revenue_target ? Math.round((d.revenue_target * (new Date().getUTCMonth() + 1)) / 12) : 0;
  type W = { id: string; name: string; daily_rate: number; active: boolean; beds: { status: string }[] };

  return (
    <>
      <PageHeader title={d.name} subtitle={`${d.code ?? ""} · ${d.pole ?? ""} · ${DEPT_KIND[d.kind]} · centre analytique ${d.cost_center ?? "—"}${d.active ? "" : " · inactif"}`}
        actions={<Link className="text-sm text-primary" href="/services">← Tous les services</Link>} />
      {sp.ok && OK[sp.ok] && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-5" data-dept-kpis>
        <Stat label="Consultations ce mois" value={a?.consultations ?? 0} />
        <Stat label="Entrées en hospitalisation" value={a?.admissions ?? 0} hint="ce mois" />
        <Stat label="Lits occupés" value={a && Number(a.beds) ? `${a.occupied} / ${a.beds}` : "—"} hint={a && Number(a.beds) ? `${Math.round((100 * Number(a.occupied)) / Number(a.beds))} %` : "pas de lits"} />
        {seeMoney && <Stat label="Facturé ce mois" value={fcfa(Number(fm?.billed ?? 0))} hint={`encaissé ${fcfa(Number(fm?.collected ?? 0))}`} />}
        {seeMoney && <Stat label="Recettes depuis janvier" value={fcfa(Number(fy?.billed ?? 0))} hint={d.revenue_target ? `objectif à date ${fcfa(ytdTarget)} (${ytdTarget ? Math.round((100 * Number(fy?.billed ?? 0)) / ytdTarget) : 0} %)` : "pas d'objectif fixé"} />}
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="flex flex-col gap-6 lg:col-span-2">
          {seeMoney && (
            <Card title="Finances du service (rattachées à la caisse centrale)">
              <div className="grid gap-3 text-sm sm:grid-cols-4" data-dept-finance>
                <div><div className="text-muted">Part des organismes</div><b>{fcfa(Number(fm?.payer_part ?? 0))}</b></div>
                <div><div className="text-muted">Part des patients</div><b>{fcfa(Number(fm?.patient_part ?? 0))}</b></div>
                <div><div className="text-muted">Encaissé</div><b>{fcfa(Number(fm?.collected ?? 0))}</b></div>
                <div><div className="text-muted">Maintenance (coût)</div><b>{fcfa(Number(fm?.maintenance_cost ?? 0))}</b></div>
              </div>
              <p className="mt-3 text-xs text-muted">Les paiements sont encaissés par la caisse centrale ; chaque ligne de facture est affectée automatiquement au service qui a produit l&apos;acte. Budget annuel de dépenses : {fcfa(d.annual_budget)}.</p>
            </Card>
          )}
          <Card title="Unités d'hospitalisation">
            <span id="unites" />
            {((wards ?? []) as unknown as W[]).length === 0 ? <p className="text-sm text-muted">Service sans lits (consultations, actes ou plateau technique).</p> : (
              <Table head={["Unité", "Lits", "Occupés", "Prix de la journée", ...(manage ? [""] : [])]}>
                {((wards ?? []) as unknown as W[]).map((w) => (
                  <tr key={w.id} data-unite={w.name}><Td><Link className="text-primary" href="/lits">{w.name}</Link></Td><Td>{w.beds.length}</Td><Td>{w.beds.filter((b) => b.status === "occupe").length}</Td>
                    <Td>{admin ? <form action={setWardRate.bind(null, id, w.id)} className="flex items-center gap-1"><Input name="daily_rate" type="number" min={0} defaultValue={w.daily_rate} className="w-28" aria-label="Prix de la journée" /><Submit variant="ghost">OK</Submit></form> : w.daily_rate ? fcfa(w.daily_rate) : <Badge tone="warn">À fixer par l&apos;administrateur</Badge>}</Td>
                    {manage && <Td><form action={addBeds.bind(null, id, w.id)} className="flex items-center gap-1"><Input name="count" type="number" min={1} max={40} defaultValue={1} className="w-16" aria-label="Lits à ajouter" /><Submit variant="ghost">+ lits</Submit></form></Td>}</tr>
                ))}
              </Table>
            )}
            {manage && (
              <form action={createWard.bind(null, id)} className="mt-4 grid gap-2 border-t border-line pt-3 sm:grid-cols-[2fr_1fr_6rem_6rem_8rem_auto] sm:items-end" data-form-unite>
                <Field label="Nouvelle unité"><Input name="name" required placeholder="ex. Hospitalisation d'ophtalmologie" /></Field>
                <Field label="Type"><Select name="kind" defaultValue="medecine">{Object.entries(WARD_KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
                <Field label="Lits"><Input name="beds" type="number" min={1} max={80} defaultValue={4} /></Field>
                <Field label="Préfixe"><Input name="room" placeholder={d.code ?? ""} maxLength={4} /></Field>
                {admin ? <Field label="Prix de journée"><Input name="daily_rate" type="number" min={0} defaultValue={0} /></Field> : <span className="text-xs text-muted">Prix de journée fixé ensuite par l&apos;administrateur</span>}
                <Submit variant="secondary">Créer</Submit>
              </form>)}
          </Card>
          <Card title="Actes et tarifs du service">
            <Table head={["Acte", "Tarif", ...(admin ? [""] : [])]} empty="Aucun acte au catalogue.">
              {(acts ?? []).map((s) => (
                <tr key={s.id} data-act>
                  <Td>{s.name}{!s.active && <> <Badge>Retiré</Badge></>}</Td>
                  <Td className="tabular-nums">{fcfa(s.price)}</Td>
                  {admin && <Td>
                    <form action={updateAct.bind(null, id, s.id)} className="flex items-center gap-1">
                      <Input name="price" type="number" min={0} defaultValue={s.price} className="w-28" />
                      <Select name="active" defaultValue={s.active ? "1" : "0"} className="w-auto"><option value="1">Actif</option><option value="0">Retiré</option></Select>
                      <Submit variant="ghost">OK</Submit>
                    </form>
                  </Td>}
                </tr>
              ))}
            </Table>
            {admin && (
              <form action={addAct.bind(null, id)} className="mt-3 flex flex-wrap items-end gap-2">
                <Field label="Nouvel acte"><Input name="name" required /></Field>
                <Field label="Tarif (FCFA)"><Input name="price" type="number" min={0} defaultValue={0} className="w-32" /></Field>
                <Submit variant="secondary">Ajouter</Submit>
              </form>
            )}
            <p className="mt-2 text-xs text-muted">Tarifs indicatifs de départ, à ajuster selon la grille de l&apos;établissement.</p>
          </Card>
          {(visits ?? []).length > 0 && (
            <Card title="Dernières consultations">
              <Table head={["Arrivée", "Patient", "Médecin", "Statut"]}>
                {((visits ?? []) as unknown as { id: string; status: string; created_at: string; patient: { first_name: string; last_name: string } | null; doctor: { full_name: string } | null }[]).map((v) => (
                  <tr key={v.id}><Td><Link className="text-primary" href={`/opd/${v.id}`}>{dateTimeFr(v.created_at)}</Link></Td><Td>{fullName(v.patient)}</Td><Td>{v.doctor?.full_name ?? "—"}</Td><Td><Badge tone={OPD_STATUS[v.status]?.tone}>{OPD_STATUS[v.status]?.label}</Badge></Td></tr>
                ))}
              </Table>
            </Card>
          )}
        </div>
        <div className="flex flex-col gap-6">
          <Card title="Encadrement">
            <dl className="flex flex-col gap-2 text-sm">
              <div><dt className="text-muted">Chef de service</dt><dd>{(d.head as { full_name: string } | null)?.full_name ?? "À désigner"}</dd></div>
              <div><dt className="text-muted">Major / surveillant(e)</dt><dd>{(d.major as { full_name: string } | null)?.full_name ?? "À désigner"}</dd></div>
              <div><dt className="text-muted">Localisation</dt><dd>{d.location ?? "—"}</dd></div>
              <div><dt className="text-muted">Téléphone</dt><dd>{d.phone ?? "—"}</dd></div>
              <div><dt className="text-muted">Consultation de référence</dt><dd>{d.consultation_price ? fcfa(d.consultation_price) : "—"}</dd></div>
            </dl>
          </Card>
          <Card title={`Équipe (${(team ?? []).length})`}>
            <span id="equipe" />
            {(team ?? []).length === 0 ? <p className="text-sm text-muted">Aucun agent rattaché.</p> : (
              <ul className="flex flex-col gap-1 text-sm" data-equipe>{(team ?? []).map((p) => <li key={p.id} className="flex items-center justify-between gap-2"><span>{p.full_name}</span><span className="flex items-center gap-2 text-muted">{ROLE_LABEL[p.role as Role]}{(admin || isHead) && <form action={detachStaff.bind(null, id, p.id)}><button className="text-xs text-danger underline">Retirer</button></form>}</span></li>)}</ul>
            )}
            {(admin || isHead) && (
              <form action={assignStaff.bind(null, id)} className="mt-3 flex flex-wrap items-end gap-2 border-t border-line pt-3" data-form-equipe>
                <Field label={admin ? "Rattacher un agent" : "Rattacher un agent sans service"}>
                  <Select name="profile_id" defaultValue=""><option value="">Choisir…</option>
                    {((people ?? []) as { id: string; full_name: string; role: string; department_id: string | null }[]).filter((p) => p.department_id !== id && (admin || !p.department_id)).map((p) => <option key={p.id} value={p.id}>{p.full_name} — {ROLE_LABEL[p.role as Role]}{p.department_id ? " (déjà dans un autre service)" : ""}</option>)}
                  </Select></Field>
                <Submit variant="secondary">Rattacher</Submit>
              </form>)}
          </Card>
          <Card title="Équipements">
            {(eqs ?? []).length === 0 ? <p className="text-sm text-muted">Aucun équipement rattaché.</p> : (
              <ul className="flex flex-col gap-1 text-sm">{(eqs ?? []).map((e) => <li key={e.id} className="flex justify-between gap-2"><Link className="text-primary" href={`/maintenance/equipements/${e.id}`}>{e.name}</Link><Badge tone={EQ_STATUS[e.status]?.tone}>{EQ_STATUS[e.status]?.label}</Badge></li>)}</ul>
            )}
            <LinkButton variant="ghost" href="/maintenance/signaler" className="mt-2">Signaler une panne</LinkButton>
          </Card>
          {admin && (
            <Card title="Gestion du service">
              <form action={updateDepartment.bind(null, id)} className="flex flex-col gap-3">
                <Field label="Chef de service"><Select name="head_id" defaultValue={(d.head as { id: string } | null)?.id ?? ""}><option value="">À désigner</option>{(people ?? []).filter((p) => p.role === "medecin" || p.role === "admin").map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}</Select></Field>
                <Field label="Major / surveillant(e)"><Select name="nurse_manager_id" defaultValue={(d.major as { id: string } | null)?.id ?? ""}><option value="">À désigner</option>{(people ?? []).map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}</Select></Field>
                <Field label="Localisation"><Input name="location" defaultValue={d.location ?? ""} /></Field>
                <Field label="Téléphone"><Input name="phone" defaultValue={d.phone ?? ""} /></Field>
                <Field label="Consultation de référence (FCFA)"><Input name="consultation_price" type="number" min={0} defaultValue={d.consultation_price} /></Field>
                <Field label="Objectif de recettes annuel (FCFA)"><Input name="revenue_target" type="number" min={0} defaultValue={d.revenue_target} /></Field>
                <Field label="Budget de dépenses annuel (FCFA)"><Input name="annual_budget" type="number" min={0} defaultValue={d.annual_budget} /></Field>
                <Field label="Code analytique"><Input name="cost_center" defaultValue={d.cost_center ?? ""} /></Field>
                <Field label="État"><Select name="active" defaultValue={d.active ? "1" : "0"}><option value="1">Actif</option><option value="0">Inactif (non ouvert dans l&apos;établissement)</option></Select></Field>
                <Submit>Enregistrer</Submit>
              </form>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
