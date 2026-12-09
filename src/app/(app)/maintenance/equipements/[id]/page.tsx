import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, Field, Input, LinkButton, Notice, PageHeader, Select, Stat, Table, Td, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr, fcfa, todayISO } from "@/lib/format";
import { CRITICALITY, EQ_CATEGORY, EQ_STATUS, PLAN_KIND, WO_KIND, WO_STATUS } from "@/lib/labels";
import { addPlan, saveEquipment, setEquipmentStatus, togglePlan } from "../../actions";
import { EquipmentFields } from "../equipment-form";

export const metadata = { title: "Fiche équipement" };
const OK: Record<string, string> = { cree: "Équipement ajouté à l'inventaire.", modifie: "Fiche mise à jour.", plan: "Plan de maintenance mis à jour.", statut: "État de l'équipement mis à jour." };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "technique", "direction"]);
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: e } = await supabase.from("equipment").select("*, ward:wards(name), contract:maintenance_contracts(provider, ends_on, response_hours, contact)").eq("id", id).maybeSingle();
  if (!e) notFound();
  const year = new Date(Date.now() - 365 * 86_400_000).toISOString();
  const [{ data: plans }, { data: orders }, { data: avail }, { data: wards }, { data: departments }, { data: contracts }] = await Promise.all([
    supabase.from("maintenance_plans").select("*").eq("equipment_id", id).order("next_due_on"),
    supabase.from("work_orders").select("id, number, kind, title, status, reported_at, finished_at, parts_cost, external_cost").eq("equipment_id", id).order("reported_at", { ascending: false }).limit(50),
    supabase.rpc("equipment_availability", { p_equipment: id, p_from: year, p_to: new Date().toISOString() }),
    supabase.from("wards").select("id, name").order("name"),
    supabase.from("departments").select("id, name").eq("active", true).order("name"),
    supabase.from("maintenance_contracts").select("id, provider, ends_on").order("ends_on", { ascending: false }),
  ]);
  const wos = orders ?? [];
  const failures = wos.filter((w) => w.kind === "corrective").length;
  const cost = wos.reduce((s, w) => s + (w.parts_cost ?? 0) + (w.external_cost ?? 0), 0);
  const tech = can(staff, ["admin", "technique"]);
  const contract = e.contract as { provider: string; ends_on: string; response_hours: number | null; contact: string | null } | null;
  const ageYears = e.acquired_on ? (Date.now() - new Date(e.acquired_on).getTime()) / (365.25 * 86_400_000) : null;
  const endOfLife = ageYears !== null && e.lifetime_years && ageYears >= e.lifetime_years;

  return (
    <>
      {can(staff, ["admin", "technique", "direction", "qualite"]) &&
        <LinkButton variant="secondary" href={`/maintenance/atelier?equipement=${id}`}>Documentation et mesures</LinkButton>}
      <LinkButton variant="secondary" href={`/patrimoine/matieres?equipement=${id}`}>Registre matière</LinkButton>
      <PageHeader title={e.name} subtitle={`${e.inventory_number} · ${EQ_CATEGORY[e.category]} · criticité ${CRITICALITY[e.criticality].toLowerCase()}`}
        actions={<>
          <LinkButton variant="secondary" href={`/maintenance/equipements/${id}/etiquette`}>Étiquette QR</LinkButton>
          <LinkButton href={`/maintenance/signaler?eq=${id}`}>Signaler une panne</LinkButton>
        </>} />
      {sp.ok && OK[sp.ok] && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      {endOfLife && <Notice tone="warn">Durée de vie prévue atteinte ({e.lifetime_years} ans) : à inscrire au plan de renouvellement.</Notice>}
      <div className="mb-6 grid gap-4 sm:grid-cols-4" data-eq-stats>
        <Stat label="État" value={EQ_STATUS[e.status]?.label} hint={`depuis le ${dateFr(e.status_since)}`} />
        <Stat label="Disponibilité sur 12 mois" value={`${avail ?? 100} %`} />
        <Stat label="Pannes" value={failures} hint="historique" />
        <Stat label="Coût de maintenance" value={fcfa(cost)} hint="pièces et prestataires" />
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="flex flex-col gap-6 lg:col-span-2">
          <Card title="Plans de maintenance préventive et contrôles">
            <Table head={["Intervention", "Fréquence", "Dernière", "Prochaine", ""]} empty="Aucun plan : ajoutez-en un ci-dessous.">
              {(plans ?? []).map((p) => (
                <tr key={p.id} data-plan>
                  <Td>{p.label}<div className="text-xs text-muted">{PLAN_KIND[p.kind]}{p.checklist?.length ? ` · ${p.checklist.length} point(s) de contrôle` : ""}</div></Td>
                  <Td>tous les {p.frequency_days} j</Td>
                  <Td>{p.last_done_on ? dateFr(p.last_done_on) : "—"}</Td>
                  <Td className={p.active && p.next_due_on < todayISO() ? "font-semibold text-danger" : ""}>{p.active ? dateFr(p.next_due_on) : "suspendu"}</Td>
                  <Td>{tech && <form action={togglePlan.bind(null, id, p.id, !p.active)}><Submit variant="ghost">{p.active ? "Suspendre" : "Réactiver"}</Submit></form>}</Td>
                </tr>
              ))}
            </Table>
            {tech && (
              <form action={addPlan.bind(null, id)} className="mt-4 grid gap-3 border-t border-line pt-4 sm:grid-cols-2">
                <Field label="Intervention"><Input name="label" required placeholder="Ex. : Révision semestrielle constructeur" /></Field>
                <Field label="Type"><Select name="kind">{Object.entries(PLAN_KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
                <Field label="Fréquence (jours)"><Select name="frequency_days" defaultValue="180"><option value="30">Mensuelle (30 j)</option><option value="90">Trimestrielle (90 j)</option><option value="180">Semestrielle (180 j)</option><option value="365">Annuelle (365 j)</option></Select></Field>
                <Field label="Première échéance"><Input name="next_due_on" type="date" required defaultValue={todayISO()} /></Field>
                <Field label="Points de contrôle (un par ligne)" className="sm:col-span-2"><Textarea name="checklist" rows={3} placeholder={"Nettoyage des filtres\nTest des alarmes\nContrôle de sécurité électrique"} /></Field>
                <div><Submit variant="secondary">Ajouter le plan</Submit></div>
              </form>
            )}
          </Card>
          <Card title="Historique des interventions">
            <Table head={["N°", "Type", "Intervention", "Signalé", "Terminé", "Statut"]} empty="Aucune intervention.">
              {wos.map((w) => (
                <tr key={w.id}>
                  <Td><Link className="text-primary" href={`/maintenance/ot/${w.id}`}>{w.number}</Link></Td>
                  <Td>{WO_KIND[w.kind]}</Td><Td>{w.title}</Td><Td>{dateTimeFr(w.reported_at)}</Td><Td>{w.finished_at ? dateTimeFr(w.finished_at) : "—"}</Td>
                  <Td><Badge tone={WO_STATUS[w.status]?.tone}>{WO_STATUS[w.status]?.label}</Badge></Td>
                </tr>
              ))}
            </Table>
          </Card>
          {tech && (
            <Card title="Modifier la fiche">
              <form action={saveEquipment} className="flex flex-col gap-4">
                <input type="hidden" name="id" value={id} />
                <EquipmentFields e={e} wards={wards ?? []} contracts={contracts ?? []} departments={departments ?? []} />
                <div><Submit variant="secondary">Enregistrer</Submit></div>
              </form>
            </Card>
          )}
        </div>
        <div className="flex flex-col gap-6">
          <Card title="Identification">
            <dl className="flex flex-col gap-2 text-sm">
              <div><dt className="text-muted">Marque / modèle</dt><dd>{[e.brand, e.model].filter(Boolean).join(" ") || "—"}</dd></div>
              <div><dt className="text-muted">N° de série</dt><dd>{e.serial_number ?? "—"}</dd></div>
              <div><dt className="text-muted">Emplacement</dt><dd>{[(e.ward as { name: string } | null)?.name, e.location].filter(Boolean).join(" · ") || "—"}</dd></div>
              <div><dt className="text-muted">Mise en service</dt><dd>{e.acquired_on ? dateFr(e.acquired_on) : "—"}{ageYears !== null ? ` (${ageYears.toFixed(1)} ans)` : ""}</dd></div>
              <div><dt className="text-muted">Prix d&apos;achat</dt><dd>{e.purchase_price ? fcfa(e.purchase_price) : "—"}</dd></div>
              <div><dt className="text-muted">Garantie</dt><dd>{e.warranty_until ? `${e.warranty_until >= todayISO() ? "jusqu'au" : "terminée le"} ${dateFr(e.warranty_until)}` : "—"}</dd></div>
              <div><dt className="text-muted">Contrat</dt><dd>{contract ? `${contract.provider}, jusqu'au ${dateFr(contract.ends_on)}${contract.response_hours ? ` · intervention sous ${contract.response_hours} h` : ""}${contract.contact ? ` · ${contract.contact}` : ""}` : "Aucun"}</dd></div>
              {e.notes && <div><dt className="text-muted">Remarques</dt><dd className="whitespace-pre-wrap">{e.notes}</dd></div>}
            </dl>
          </Card>
          {tech && (
            <Card title="Changer l'état">
              <form action={setEquipmentStatus.bind(null, id)} className="flex flex-col gap-3">
                <Field label="Nouvel état"><Select name="status" defaultValue={e.status}>{Object.entries(EQ_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select></Field>
                <Field label="Motif (obligatoire pour une réforme)"><Input name="retired_reason" defaultValue={e.retired_reason ?? ""} /></Field>
                <Submit variant="secondary">Mettre à jour</Submit>
              </form>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
