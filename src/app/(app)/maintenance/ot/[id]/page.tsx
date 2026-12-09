import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, Field, Input, LinkButton, Notice, PageHeader, Select, Table, Td, Textarea } from "@/components/ui";
import { acceptOrder } from "../../planning-actions";
import { Submit } from "@/components/submit";
import { can, getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr, fcfa } from "@/lib/format";
import { CRITICALITY, EQ_STATUS, WO_KIND, WO_PRIORITY, WO_STATUS } from "@/lib/labels";
import { addPartToOrder, reserveOrderPart, reviewMaintenanceRelease, saveRepairStep, updateWorkOrder } from "../../actions";

export const metadata = { title: "Ordre de travail" };
const OK: Record<string, string> = { recu: "Réception enregistrée : travaux acceptés.", reprise: "Réception enregistrée avec réserves : un ordre de reprise a été ouvert.",
  signale: "Panne signalée : l'équipe technique est prévenue.", pris_en_charge: "Intervention prise en charge.", attente_piece: "En attente de pièce.",
  termine: "Intervention terminée.", cloture: "Ordre de travail clôturé.", annule: "Ordre de travail annulé.", piece: "Pièce sortie du stock.",
};

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await getStaff();
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: w } = await supabase.from("work_orders")
    .select("*, equipment:equipment(id, name, inventory_number, location, criticality, status, brand, model), reporter:profiles!work_orders_reported_by_fkey(full_name), assignee:profiles!work_orders_assigned_to_fkey(full_name), closer:profiles!work_orders_closed_by_fkey(full_name)")
    .eq("id", id).maybeSingle();
  if (!w) notFound();
  const tech = can(staff, ["admin", "technique"]);
  const [{ data: used }, { data: parts }, { data: techs }, { data: receipts }] = tech ? await Promise.all([
    supabase.from("work_order_parts").select("id, quantity, unit_cost, created_at, part:spare_parts(name, reference), receipt:goods_receipt_items(lot_number, goods_receipts(number))").eq("work_order_id", id).order("created_at"),
    supabase.from("spare_parts").select("id, name, reference, quantity").order("name"),
    supabase.from("profiles").select("id, full_name").in("role", ["technique", "admin"]).eq("active", true).order("full_name"),
    supabase.rpc("maintenance_part_receipts"),
  ]) : [{ data: [] }, { data: [] }, { data: [] }, { data: [] }];
  const stockParts = (parts ?? []).filter((part) => part.quantity > 0);
  const [history, requests] = await Promise.all([
    supabase.from("maintenance_repair_events").select("id, stage, detail, recorded_at").eq("work_order_id", id).order("id", { ascending: false }).limit(50),
    tech ? supabase.from("purchase_requests").select("id, number, status").eq("maintenance_order_id", id).order("created_at", { ascending: false })
      : { data: [], error: null },
  ]);
  const e = w.equipment as { id: string; name: string; inventory_number: string; location: string | null; criticality: number; status: string; brand: string | null; model: string | null } | null;
  const who = (x: unknown) => (x as { full_name: string } | null)?.full_name ?? "—";
  const open = ["ouvert", "pris_en_charge", "attente_piece"].includes(w.status);
  const reservations = tech && open ? await supabase.from("maintenance_part_reservations")
    .select("part_id, quantity, spare_parts(name)").eq("work_order_id", id).gt("quantity", 0) : { data: [], error: null };
  const release = tech && e?.criticality === 1 ? await supabase.from("maintenance_release_reviews")
    .select("evidence, submitted_by, approved_at, parts_snapshot").eq("work_order_id", id).maybeSingle() : { data: null, error: null };
  const currentParts = (used ?? []).map((part) => part.id).sort();
  const inspectionCurrent = release.data && JSON.stringify(release.data.parts_snapshot) === JSON.stringify(currentParts);
  const { data: accRow } = await supabase.from("work_order_acceptances").select("signer_name, satisfied, comment, accepted_at, rework:work_orders!work_order_acceptances_rework_order_id_fkey(id, number)").eq("work_order_id", id).maybeSingle();
  const acceptance = accRow as unknown as { signer_name: string; satisfied: boolean; comment: string | null; accepted_at: string; rework: { id: string; number: string } | null } | null;
  const act = updateWorkOrder.bind(null, id);
  const hours = w.finished_at ? (new Date(w.finished_at).getTime() - new Date(w.reported_at).getTime()) / 3_600_000 : null;

  return (
    <>
      <PageHeader title={`${w.number} · ${w.title}`} subtitle={`${WO_KIND[w.kind]} · signalé par ${who(w.reporter)} le ${dateTimeFr(w.reported_at)}`}
        actions={<><LinkButton variant="secondary" href={`/maintenance/ot/${id}/bon`}>Bon de travail</LinkButton><Link className="text-sm text-primary" href="/maintenance">← Maintenance</Link></>} />
      {sp.ok === "etape" && <Notice tone="ok">Étape enregistrée.</Notice>}
      {sp.ok === "visa" && <Notice tone="ok">Contrôle de remise en service enregistré.</Notice>}
      {sp.ok === "reservation" && <Notice tone="ok">Réservation mise à jour.</Notice>}
      {sp.ok && OK[sp.ok] && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="flex flex-col gap-6 lg:col-span-2">
          <Card title="Ordre de travail">
            <dl className="grid gap-3 text-sm sm:grid-cols-2" data-wo-status={w.status}>
              <div><dt className="text-muted">Statut</dt><dd className="flex flex-wrap gap-1"><Badge tone={WO_STATUS[w.status]?.tone}>{WO_STATUS[w.status]?.label}</Badge><Badge tone={WO_PRIORITY[w.priority]?.tone}>{WO_PRIORITY[w.priority]?.label}</Badge>{w.equipment_down && <Badge tone="danger">Équipement arrêté</Badge>}</dd></div>
              <div><dt className="text-muted">Équipement</dt><dd>{e ? <><Link className="text-primary" href={`/maintenance/equipements/${e.id}`}>{e.name}</Link> · {e.inventory_number}{e.criticality === 1 ? " · vital" : ""}<div className="text-xs text-muted">{[e.brand, e.model, e.location].filter(Boolean).join(" · ")}</div></> : "Bâtiment / autre"}</dd></div>
              {w.location && <div><dt className="text-muted">Lieu</dt><dd>{w.location}</dd></div>}
              {w.due_on && <div><dt className="text-muted">Échéance</dt><dd>{dateFr(w.due_on)}</dd></div>}
              {w.description && <div className="sm:col-span-2"><dt className="text-muted">Détails</dt><dd className="whitespace-pre-wrap">{w.description}</dd></div>}
              <div><dt className="text-muted">Technicien</dt><dd>{who(w.assignee)}{w.started_at ? ` · depuis le ${dateTimeFr(w.started_at)}` : ""}</dd></div>
              {w.finished_at && <div><dt className="text-muted">Terminé</dt><dd>{dateTimeFr(w.finished_at)}{hours !== null ? ` · ${hours < 48 ? `${hours.toFixed(1)} h` : `${(hours / 24).toFixed(1)} j`} après le signalement` : ""}</dd></div>}
              {w.diagnosis && <div className="sm:col-span-2"><dt className="text-muted">Diagnostic</dt><dd className="whitespace-pre-wrap">{w.diagnosis}</dd></div>}
              {w.action_taken && <div className="sm:col-span-2"><dt className="text-muted">Intervention réalisée</dt><dd className="whitespace-pre-wrap">{w.action_taken}</dd></div>}
              {w.equipment_outcome && <div><dt className="text-muted">Équipement après intervention</dt><dd><Badge tone={EQ_STATUS[w.equipment_outcome]?.tone}>{EQ_STATUS[w.equipment_outcome]?.label}</Badge></dd></div>}
              {(w.status === "termine" || w.status === "cloture") && <div><dt className="text-muted">Coûts</dt><dd>{w.labor_hours ?? 0} h de main-d&apos;œuvre · pièces {fcfa(w.parts_cost)} · prestataire {fcfa(w.external_cost)}{w.external_provider ? ` (${w.external_provider})` : ""}</dd></div>}
              {w.closed_at && <div><dt className="text-muted">Clôturé</dt><dd>{dateTimeFr(w.closed_at)} par {who(w.closer)}</dd></div>}
              {w.cancel_reason && <div className="sm:col-span-2"><dt className="text-muted">Motif d&apos;annulation</dt><dd>{w.cancel_reason}</dd></div>}
            </dl>
          </Card>
          {w.kind === "corrective" && <Card title="Journal du dépannage">
            {history.error ? <Notice tone="danger">Historique indisponible.</Notice> :
              <Table head={["Étape", "Date", "Détail"]} empty="Aucun événement enregistré.">
                {(history.data ?? []).map((event) => <tr key={event.id}>
                  <Td>{WO_STATUS[event.stage]?.label ?? ({ achat: "Demande d’achat", piece_posee: "Pièce sortie pour l’intervention", essai: "Essai consigné" } as Record<string, string>)[event.stage] ?? event.stage}</Td>
                  <Td>{dateTimeFr(event.recorded_at)}</Td><Td>{event.detail ?? "—"}</Td>
                </tr>)}
              </Table>}
            {requests.error && <Notice tone="danger">Demandes d’achat indisponibles.</Notice>}
            {(requests.data ?? []).map((request) => <p key={request.id} className="mt-2 text-sm">
              <Link className="text-primary underline" href={`/achats/demandes/${request.id}`}>{request.number ?? "Demande d’achat"}</Link> · {request.status}
            </p>)}
            {tech && w.status === "pris_en_charge" && <form action={saveRepairStep.bind(null, id, "test")} className="mt-3 grid gap-2">
              <Field label="Essai de dépannage et résultat"><Textarea name="detail" required minLength={5} maxLength={1500} /></Field>
              <div><Submit variant="secondary">Consigner l’essai</Submit></div>
            </form>}
            {tech && ["pris_en_charge", "attente_piece"].includes(w.status) && !!parts?.length &&
              <form action={saveRepairStep.bind(null, id, "purchase")} className="mt-4 flex flex-wrap items-end gap-2">
                <Field label="Pièce à acheter"><Select name="part_id">{parts.map((part) => <option key={part.id} value={part.id}>{part.name} · {part.quantity} en stock</option>)}</Select></Field>
                <Field label="Quantité"><Input name="quantity" type="number" min={1} required /></Field>
                <Field label="Motif d’achat"><Input name="detail" required minLength={5} maxLength={1000} /></Field>
                <Submit variant="secondary">Soumettre aux achats</Submit>
              </form>}
          </Card>}
          {tech && e?.criticality === 1 && <Card title="Contrôle de remise en service">
            {release.error && <Notice tone="danger">Contrôle indisponible.</Notice>}
            {release.data && <div className="mb-3 text-sm">
              <p className="whitespace-pre-wrap">{release.data.evidence}</p>
              <p>{!inspectionCurrent ? "Pièces modifiées depuis le contrôle." : release.data.approved_at ? `Visé le ${dateTimeFr(release.data.approved_at)}` : "Visa attendu."}</p>
            </div>}
            {open && !release.error && <>
              <form action={reviewMaintenanceRelease.bind(null, id, false)} className="grid gap-2">
                <Field label="Résultats des essais et référence du justificatif"><Textarea name="evidence" required minLength={5} maxLength={2000} /></Field>
                <div><Submit variant="secondary">Consigner le contrôle</Submit></div>
              </form>
              {release.data && inspectionCurrent && !release.data.approved_at && release.data.submitted_by !== staff.id &&
                <form action={reviewMaintenanceRelease.bind(null, id, true)} className="mt-2"><Submit>Viser la remise en service</Submit></form>}
            </>}
          </Card>}
          {tech && (
            <Card title="Pièces utilisées">
              <Table head={["Pièce", "Réception et lot", "Quantité", "Coût"]} empty="Aucune pièce.">
                {((used ?? []) as unknown as { id: string; quantity: number; unit_cost: number; part: { name: string; reference: string | null }; receipt: { lot_number: string | null; goods_receipts: { number: string | null } | null } | null }[]).map((u) => (
                  <tr key={u.id}><Td>{u.part.name}{u.part.reference ? ` · ${u.part.reference}` : ""}</Td><Td>{[u.receipt?.goods_receipts?.number, u.receipt?.lot_number].filter(Boolean).join(" · ") || "—"}</Td><Td>{u.quantity}</Td><Td>{fcfa(u.quantity * u.unit_cost)}</Td></tr>
                ))}
              </Table>
              {open && <details className="mt-3">
                <summary className="cursor-pointer text-primary">Réservations de pièces</summary>
                {reservations.error && <Notice tone="danger">Liste des réservations indisponible.</Notice>}
                <ul className="mt-2 space-y-2 text-sm">
                  {((reservations.data ?? []) as unknown as { part_id: string; quantity: number; spare_parts: { name: string } | null }[]).map((row) =>
                    <li key={row.part_id} className="flex flex-wrap items-center gap-3">
                      <span>{row.spare_parts?.name} · {row.quantity} réservée(s)</span>
                      <form action={reserveOrderPart.bind(null, id)}>
                        <input type="hidden" name="part_id" value={row.part_id} />
                        <input type="hidden" name="quantity" value={0} />
                        <Submit variant="secondary">Libérer</Submit>
                      </form>
                    </li>)}
                </ul>
                {stockParts.length > 0 && <form action={reserveOrderPart.bind(null, id)} className="mt-3 flex flex-wrap items-end gap-2">
                  <Field label="Pièce"><Select name="part_id">{stockParts.map((part) => <option key={part.id} value={part.id}>{part.name}</option>)}</Select></Field>
                  <Field label="Quantité totale à réserver"><Input name="quantity" type="number" min={1} required /></Field>
                  <Submit variant="secondary">Réserver</Submit>
                </form>}
              </details>}
              {open && stockParts.length > 0 && (
                <form action={addPartToOrder.bind(null, id)} className="mt-3 flex flex-wrap items-end gap-2">
                  <Field label="Pièce"><Select name="part_id">{stockParts.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.quantity} en stock)</option>)}</Select></Field>
                  <Field label="Origine de la pièce"><Select name="receipt_item_id"><option value="">Stock sans réception associée</option>
                    {((receipts ?? []) as { id: string; part_name: string; receipt_number: string | null; lot: string | null; remaining: number }[]).map((receipt) =>
                      <option key={receipt.id} value={receipt.id}>{receipt.part_name} · {receipt.receipt_number ?? "Réception"} · {receipt.lot ?? "Lot non renseigné"} · {receipt.remaining} restant(s)</option>)}
                  </Select></Field>
                  <Field label="Quantité"><Input name="quantity" type="number" min={1} defaultValue={1} className="w-20" /></Field>
                  <Submit variant="secondary">Sortir du stock</Submit>
                </form>
              )}
            </Card>
          )}
        </div>
        {tech && open && (
          <div className="flex flex-col gap-6">
            {w.status !== "pris_en_charge" && (
              <Card title="Prendre en charge">
                <form action={act} className="flex flex-col gap-3">
                  <input type="hidden" name="status" value="pris_en_charge" />
                  <Field label="Technicien"><Select name="assigned_to" defaultValue={staff.id}>{(techs ?? []).map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}</Select></Field>
                  <Submit variant="secondary">Prendre en charge</Submit>
                </form>
              </Card>
            )}
            {w.status !== "attente_piece" && (!w.guided_repair || w.status === "pris_en_charge") && (
              <Card title="Attente de pièce">
                <form action={act} className="flex flex-col gap-3">
                  <input type="hidden" name="status" value="attente_piece" />
                  <Field label="Diagnostic et pièce attendue"><Textarea name="diagnosis" rows={2} defaultValue={w.diagnosis ?? ""} /></Field>
                  <Submit variant="secondary">Mettre en attente</Submit>
                </form>
              </Card>
            )}
            {(!w.guided_repair || w.status === "pris_en_charge") && <Card title="Terminer l'intervention">
              <form action={act} className="flex flex-col gap-3">
                <input type="hidden" name="status" value="termine" />
                <Field label="Diagnostic"><Textarea name="diagnosis" rows={2} defaultValue={w.diagnosis ?? ""} /></Field>
                <Field label="Intervention réalisée *"><Textarea name="action_taken" rows={3} required /></Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Heures"><Input name="labor_hours" inputMode="decimal" placeholder="1,5" /></Field>
                  <Field label="Prestataire (FCFA)"><Input name="external_cost" type="number" min={0} defaultValue={0} /></Field>
                </div>
                <Field label="Prestataire externe"><Input name="external_provider" /></Field>
                {e && (
                  <Field label="Équipement après intervention *">
                    <Select name="equipment_outcome" required defaultValue=""><option value="" disabled>Choisir…</option><option value="en_service">Remis en service</option><option value="hors_service">Hors service (irréparable ou en attente de décision)</option></Select>
                  </Field>
                )}
                <Submit>Intervention terminée</Submit>
              </form>
            </Card>}
            <Card title="Annuler">
              <form action={act} className="flex flex-col gap-3">
                <input type="hidden" name="status" value="annule" />
                <Field label="Motif *"><Input name="cancel_reason" required /></Field>
                <Submit variant="ghost">Annuler l&apos;ordre de travail</Submit>
              </form>
            </Card>
          </div>
        )}
        {tech && w.status === "termine" && (!w.guided_repair || acceptance) && (
          <Card title="Clôture">
            <p className="mb-3 text-sm text-muted">Clôturez après vérification avec le service utilisateur. Un ordre clôturé n&apos;est plus modifiable.</p>
            <form action={act}><input type="hidden" name="status" value="cloture" /><Submit>Clôturer</Submit></form>
          </Card>
        )}
        {(w.status === "termine" || w.status === "cloture") && (
          acceptance ? (
            <Card title="Réception par le service"><p className="text-sm" data-reception>{acceptance.signer_name} le {dateTimeFr(acceptance.accepted_at)} : {acceptance.satisfied ? "travaux acceptés." : `réserves — ${acceptance.comment}`}{acceptance.rework && <> · reprise <Link className="text-primary underline" href={`/maintenance/ot/${acceptance.rework.id}`}>{acceptance.rework.number}</Link></>}</p></Card>
          ) : (tech || w.reported_by === staff.id) ? (
            <Card title="Réception par le service">
              <form action={acceptOrder.bind(null, id)} className="flex flex-col gap-2" data-form-reception>
                <Field label="Nom de la personne qui réceptionne"><Input name="signer_name" defaultValue={w.reported_by === staff.id ? staff.full_name : ""} required /></Field>
                <Field label="Travaux"><Select name="satisfied" defaultValue="oui"><option value="oui">Acceptés</option><option value="non">Non satisfaisants</option></Select></Field>
                <Field label="Commentaire (obligatoire si non satisfaisants)"><Input name="comment" /></Field>
                <Submit variant="secondary">Enregistrer la réception</Submit>
              </form>
            </Card>) : null)}
        {e && <p className="text-xs text-muted lg:col-span-3">Criticité de l&apos;équipement : {CRITICALITY[e.criticality]} · état actuel : {EQ_STATUS[e.status]?.label}</p>}
      </div>
    </>
  );
}
