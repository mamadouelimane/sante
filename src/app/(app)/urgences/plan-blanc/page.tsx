import Link from "next/link";
import { Badge, Card, Field, Input, Notice, PageHeader, Select, Stat, Table, Td, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { AutoRefresh } from "@/components/auto-refresh";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr, fullName } from "@/lib/format";
import { MCI_KIND, START } from "@/lib/mci";
import { declare, endPlan, recall, registerVictim, retriage, saveTemporaryZone } from "./actions";
import { PrepareCrisisOffline } from "./prepare-offline";

export const metadata = { title: "Plan blanc" };
const OK: Record<string, string> = { zone: "Capacité de la zone enregistrée.", declenche: "Plan blanc déclenché : tout le personnel connecté en est informé.", victime: "Victime enregistrée et inscrite aux urgences.", retri: "Catégorie mise à jour.", rappel: "Rappel du personnel mis à jour.", leve: "Plan blanc levé." };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "direction", "medecin", "infirmier", "accueil"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: ev } = await supabase.from("mci_events").select("*").is("ended_at", null).maybeSingle();
  const canLead = can(staff, ["admin", "direction", "medecin"]);
  const canTriage = can(staff, ["admin", "medecin", "infirmier"]);

  if (!ev) {
    const { data: past } = await supabase.from("mci_events").select("id, code, title, declared_at, ended_at, summary").order("declared_at", { ascending: false }).limit(10);
    return (
      <>
        <PageHeader title="Plan blanc" subtitle="Afflux massif de victimes" actions={<><Link className="text-sm text-primary" href="/urgences/crise">Gestion de crise</Link>{(canLead || canTriage) && <Link className="text-sm text-primary" href="/urgences/plan-blanc/secours">Fiche de secours</Link>}<Link className="text-sm text-primary" href="/urgences">Urgences</Link></>} />
        {sp.ok && <Notice tone="ok">{OK[sp.ok]}</Notice>}
        {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
        {canLead ? (
          <Card title="Déclencher le plan blanc" className="mb-6">
            <form action={declare} className="grid gap-3 sm:grid-cols-4">
              <Field label="Événement" className="sm:col-span-2"><Input name="title" required placeholder="Accident de car sur la RN2 à Diamniadio" /></Field>
              <Field label="Nature"><Select name="kind">{Object.entries(MCI_KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
              <Field label="Victimes annoncées"><Input name="expected" type="number" min={1} /></Field>
              <Field label="Lieu" className="sm:col-span-3"><Input name="location" /></Field>
              <div className="flex items-end"><Submit>Déclencher</Submit></div>
            </form>
          </Card>
        ) : <p className="mb-6 text-sm text-muted">Aucun plan blanc en cours. Le déclenchement relève de la direction, de l&apos;administrateur ou du médecin d&apos;astreinte.</p>}
        {(past ?? []).length > 0 && (
          <Card title="Plans blancs précédents">
            <ul className="flex flex-col gap-2 text-sm">{(past ?? []).map((p) => <li key={p.id}><b>{p.code}</b> — {p.title} · du {dateTimeFr(p.declared_at)} au {p.ended_at ? dateTimeFr(p.ended_at) : "…"}{p.summary ? <span className="block text-muted">{p.summary}</span> : null}</li>)}</ul>
          </Card>
        )}
      </>
    );
  }

  const [{ data: victims }, { data: mgmt }, { data: freeBeds }, { data: recalls }, { data: team }] = await Promise.all([
    supabase.from("mci_victims").select("id, tag, category, description, registered_at, patient:patients(id, first_name, last_name, sex, birth_date), er:er_visits(status, box, orientation)").eq("event_id", ev.id).order("registered_at"),
    supabase.rpc("bed_management"),
    supabase.from("beds").select("id, ward:wards(name)").eq("status", "libre"),
    supabase.from("mci_staff_recall").select("profile_id, called_at, arrived_at").eq("event_id", ev.id),
    can(staff, ["admin", "direction", "medecin", "infirmier"]) ? supabase.from("profiles").select("id, full_name, role, phone").eq("active", true).in("role", ["medecin", "infirmier", "labo", "imagerie", "pharmacie", "technique"]).order("role").order("full_name") : Promise.resolve({ data: [] }),
  ]);
  type V = { id: string; tag: string; category: string; description: string | null; registered_at: string; patient: { id: string; first_name: string; last_name: string; sex: string | null; birth_date: string | null } | null; er: { status: string; box: string | null; orientation: string | null } | null };
  const list = (victims ?? []) as unknown as V[];
  const count = (k: string) => list.filter((v) => v.category === k).length;
  const byWard = new Map<string, number>();
  for (const b of (freeBeds ?? []) as unknown as { ward: { name: string } | null }[]) byWard.set(b.ward?.name ?? "—", (byWard.get(b.ward?.name ?? "—") ?? 0) + 1);
  const rc = new Map((recalls ?? []).map((r) => [r.profile_id, r]));
  const m = (mgmt ?? {}) as { sorties_aujourdhui?: number; demandes?: number };
  const zones = await supabase.from("mci_temporary_zones").select("id, name, capacity, occupied, reinforcements, updated_at")
    .eq("event_id", ev.id).order("name");

  return (
    <>
      <AutoRefresh seconds={20} />
      <div className="mb-4 rounded-lg bg-red-600 p-4 text-white" data-plan-blanc>
        <p className="text-lg font-bold">PLAN BLANC EN COURS — {ev.code}</p>
        <p>{ev.title}{ev.location ? ` · ${ev.location}` : ""} · déclenché le {dateTimeFr(ev.declared_at)}{ev.expected_victims ? ` · ${ev.expected_victims} victimes annoncées` : ""}</p>
      </div>
      {(canLead || canTriage) && <Link className="mb-4 inline-block text-primary underline" href="/urgences/plan-blanc/secours">Fiche de secours et reprise papier</Link>}
      {(canLead || canTriage) && <PrepareCrisisOffline context={{ eventId: ev.id, eventCode: ev.code, clinicId: staff.clinic_id, authorId: staff.id }} />}
      {sp.ok && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="mb-6 grid gap-3 sm:grid-cols-5" data-compteurs>
        {Object.entries(START).map(([k, s]) => <div key={k} className={`rounded-lg p-3 ${s.cls}`}><p className="text-xs">{s.label}</p><p className="text-3xl font-bold" data-categorie={k}>{count(k)}</p></div>)}
        <Stat label="Lits libres" value={(freeBeds ?? []).length} hint={`${m.sorties_aujourdhui ?? 0} sortie(s) prévue(s) aujourd'hui · ${m.demandes ?? 0} demande(s) de lit`} />
      </div>

      <section id="zones"><Card title="Zones temporaires et renforts" className="mb-6">
        {zones.error && <Notice tone="danger">Les capacités déclarées sont indisponibles.</Notice>}
        <ul className="divide-y divide-line">
          {(zones.data ?? []).map((zone) => <li key={zone.id} className="space-y-2 py-2 text-sm">
            <p><strong>{zone.name}</strong> · {zone.occupied}/{zone.capacity} places occupées · {zone.reinforcements} renfort(s) présent(s)</p>
            <Badge tone={zone.occupied > zone.capacity ? "danger" : "neutral"}>
              {zone.occupied > zone.capacity ? `Dépassement de ${zone.occupied - zone.capacity}` : `${zone.capacity - zone.occupied} place(s) disponible(s)`}
            </Badge>
            <p className="text-xs text-muted">Relevé déclaré le {dateTimeFr(zone.updated_at)}</p>
            {(canLead || canTriage) && <form action={saveTemporaryZone.bind(null, ev.id, zone.id, zone.updated_at)} className="flex flex-wrap items-end gap-2">
              <Field label="Capacité"><Input name="capacity" type="number" min={0} max={5000} defaultValue={zone.capacity} required /></Field>
              <Field label="Places occupées"><Input name="occupied" type="number" min={0} max={9999} defaultValue={zone.occupied} required /></Field>
              <Field label="Renforts présents"><Input name="reinforcements" type="number" min={0} max={5000} defaultValue={zone.reinforcements} required /></Field>
              <Submit variant="secondary">Actualiser</Submit>
            </form>}
          </li>)}
        </ul>
        {(canLead || canTriage) && !zones.error && <form action={saveTemporaryZone.bind(null, ev.id, null, null)} className="mt-3 flex flex-wrap items-end gap-2">
          <Field label="Nom de la zone"><Input name="name" minLength={2} maxLength={100} required /></Field>
          <Field label="Capacité"><Input name="capacity" type="number" min={0} max={5000} required /></Field>
          <Field label="Places occupées"><Input name="occupied" type="number" min={0} max={9999} defaultValue={0} required /></Field>
          <Field label="Renforts présents"><Input name="reinforcements" type="number" min={0} max={5000} defaultValue={0} required /></Field>
          <Submit>Ajouter la zone</Submit>
        </form>}
      </Card></section>
      <Card title="Enregistrer une victime (identité provisoire)" className="mb-6">
        <form action={registerVictim.bind(null, ev.id)} className="grid gap-3 sm:grid-cols-6">
          <fieldset className="flex flex-wrap gap-2 sm:col-span-6">
            {Object.entries(START).map(([k, s]) => (
              <label key={k} className={`flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold ${s.cls}`}>
                <input type="radio" name="category" value={k} required /> {s.label}
              </label>
            ))}
          </fieldset>
          <Field label="Sexe"><Select name="sex" defaultValue=""><option value="">?</option><option value="F">F</option><option value="M">M</option></Select></Field>
          <Field label="Âge estimé"><Input name="age" type="number" min={0} max={120} /></Field>
          <Field label="Lésions, signes distinctifs" className="sm:col-span-3"><Input name="description" placeholder="Fracture ouverte jambe droite, boubou bleu…" /></Field>
          <div className="flex items-end"><Submit>Enregistrer</Submit></div>
        </form>
        <p className="mt-2 text-xs text-muted">Chaque victime reçoit un n° de fiche ({ev.code}-001…) et un dossier provisoire « INCONNU » ; les rouges, jaunes et verts sont inscrits aux urgences (N1, N3, N4). L&apos;identité se complète ensuite dans le dossier.</p>
      </Card>

      <Table head={["Fiche", "Catégorie", "Victime", "Lésions", "Urgences", "Re-trier"]} empty="Aucune victime enregistrée.">
        {list.map((v) => (
          <tr key={v.id} data-victime={v.tag}>
            <Td className="font-mono text-xs">{v.tag}<span className="block text-muted">{dateTimeFr(v.registered_at)}</span></Td>
            <Td><span className={`rounded px-2 py-1 text-xs font-bold ${START[v.category].cls}`}>{v.category.toUpperCase()}</span></Td>
            <Td>{v.patient ? <Link className="text-primary" href={`/patients/${v.patient.id}`}>{fullName(v.patient)}</Link> : "—"}<span className="block text-xs text-muted">{v.patient?.sex ?? "?"}{v.patient?.birth_date ? ` · ~${new Date().getFullYear() - Number(v.patient.birth_date.slice(0, 4))} ans` : ""}</span></Td>
            <Td className="text-sm">{v.description ?? "—"}</Td>
            <Td>{v.er ? <Badge tone={v.er.status === "sorti" ? "neutral" : "info"}>{v.er.status}{v.er.box ? ` · ${v.er.box}` : ""}</Badge> : "—"}</Td>
            <Td>{canTriage && <div className="flex gap-1">{Object.keys(START).filter((k) => k !== v.category).map((k) => <form key={k} action={retriage.bind(null, v.id, k)}><button className={`rounded px-2 py-1 text-xs ${START[k].cls}`} title={START[k].label}>{k}</button></form>)}</div>}</Td>
          </tr>
        ))}
      </Table>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card title="Lits libres par unité">
          <ul className="text-sm">{[...byWard.entries()].map(([w, n]) => <li key={w} className="flex justify-between"><span>{w}</span><b>{n}</b></li>)}</ul>
          <Link className="mt-2 inline-block text-sm text-primary" href="/lits">Tableau des lits</Link>
        </Card>
        {(team ?? []).length > 0 && (
          <Card title={`Rappel du personnel — ${[...rc.values()].filter((r) => r.arrived_at).length} arrivé(s) / ${rc.size} rappelé(s)`}>
            <ul className="flex max-h-80 flex-col divide-y divide-line overflow-y-auto text-sm" data-rappel>
              {(team ?? []).map((t) => {
                const r = rc.get(t.id);
                return (
                  <li key={t.id} className="flex items-center justify-between gap-2 py-1">
                    <span>{t.full_name} <span className="text-xs text-muted">{t.role}{t.phone ? ` · ${t.phone}` : ""}</span></span>
                    {r?.arrived_at ? <Badge tone="ok">Arrivé</Badge> : (
                      <span className="flex gap-1">
                        {!r && <form action={recall.bind(null, ev.id, t.id, false)}><Submit variant="secondary" className="px-2 py-1 text-xs">Rappeler</Submit></form>}
                        <form action={recall.bind(null, ev.id, t.id, true)}><Submit className="px-2 py-1 text-xs">Arrivé</Submit></form>
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          </Card>
        )}
      </div>

      {canLead && (
        <Card title="Lever le plan blanc" className="mt-6">
          <form action={endPlan.bind(null, ev.id)} className="flex flex-col gap-2">
            <Textarea name="summary" rows={3} required minLength={10} placeholder={`Bilan : ${list.length} victime(s) (${count("rouge")} rouges, ${count("jaune")} jaunes, ${count("vert")} verts, ${count("noir")} décès), transferts, difficultés…`} />
            <div><Submit variant="secondary">Lever le plan blanc</Submit></div>
          </form>
        </Card>
      )}
    </>
  );
}
