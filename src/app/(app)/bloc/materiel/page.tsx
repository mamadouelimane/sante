import Link from "next/link";
import { Badge, Card, Input, Notice, PageHeader } from "@/components/ui";
import { Submit } from "@/components/submit";
import { PrintButton } from "@/components/print-button";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { fullName } from "@/lib/format";
import { assignBox, checkKit, generateKit, prepareLine } from "./actions";

export const dynamic = "force-dynamic";
type Line = { id: string; surgery_id: string; kind: string; label: string; quantity: number; prepared: boolean; set: { code: string; sterile_until: string | null } | null };
type S = { id: string; procedure: string; scheduled_at: string; status: string; theatre: { name: string } | null; surgeon: { full_name: string } | null; patient: { first_name: string; last_name: string } | null };
const KIND: Record<string, string> = { boite: "Boîtes", instrument: "Instruments", consommable: "Consommables", implant: "Implants" };
const hm = (d: string) => new Date(d).toISOString().slice(11, 16);

/**
 * Matériel du programme : kit de chaque intervention depuis la fiche de préférences, besoin en boîtes de la journée
 * face aux boîtes stériles disponibles, affectation des boîtes par code, préparation, vérification à l'ouverture en salle.
 */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "medecin", "infirmier", "technique"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  const day = /^\d{4}-\d{2}-\d{2}$/.test(sp.jour ?? "") ? sp.jour! : tomorrow;
  const next = new Date(+new Date(day) + 86_400_000).toISOString().slice(0, 10);
  const today = new Date().toISOString().slice(0, 10);
  const { data: raw } = await supabase.from("surgeries").select("id, procedure, scheduled_at, status, theatre:theatres(name), surgeon:profiles!surgeries_surgeon_id_fkey(full_name), patient:patients(first_name, last_name)")
    .gte("scheduled_at", day).lt("scheduled_at", next).in("status", ["programmee", "en_cours"]).order("scheduled_at");
  const list = (raw ?? []) as unknown as S[];
  const ids = list.map((s) => s.id);
  const [{ data: kits }, { data: lines }, { data: sets }] = await Promise.all([
    ids.length ? supabase.from("surgery_kits").select("surgery_id, checked_at").in("surgery_id", ids) : Promise.resolve({ data: [] }),
    ids.length ? supabase.from("surgery_kit_lines").select("id, surgery_id, kind, label, quantity, prepared, set:steril_sets(code, sterile_until)").in("surgery_id", ids).order("kind") : Promise.resolve({ data: [] }),
    supabase.from("steril_sets").select("id, code, name, status, sterile_until"),
  ]);
  const kitOf = new Map(((kits ?? []) as { surgery_id: string; checked_at: string | null }[]).map((k) => [k.surgery_id, k]));
  const L = (lines ?? []) as unknown as Line[];
  const byS = new Map<string, Line[]>();
  for (const l of L) byS.set(l.surgery_id, [...(byS.get(l.surgery_id) ?? []), l]);
  // besoin en boîtes de la journée face aux boîtes stériles pour ce jour (les boîtes déjà affectées comptent comme couvertes)
  const need = new Map<string, number>();
  for (const l of L) if (l.kind === "boite" && !l.set && !kitOf.get(l.surgery_id)?.checked_at) need.set(l.label, (need.get(l.label) ?? 0) + 1);
  const reserved = new Set(L.filter((l) => l.set).map((l) => l.set!.code));
  const avail = new Map<string, number>();
  for (const b of (sets ?? []) as { id: string; code: string; name: string; status: string; sterile_until: string | null }[])
    if (b.status === "sterile" && (b.sterile_until ?? "") >= day && !reserved.has(b.code)) avail.set(b.name, (avail.get(b.name) ?? 0) + 1);
  const shortage = [...need].filter(([n, q]) => (avail.get(n) ?? 0) < q);
  const noKit = list.filter((s) => !kitOf.has(s.id)).length;
  return (
    <>
      <PageHeader title="Matériel du programme" subtitle={`${list.length} intervention(s) le ${day.split("-").reverse().join("/")} · ${noKit} kit(s) à générer`} actions={<PrintButton label="Imprimer la feuille de préparation" />} />
      <form className="mb-3 flex items-end gap-2 print:hidden"><label className="text-sm">Journée <input type="date" name="jour" defaultValue={day} className="ml-1 rounded-lg border border-line px-2 py-1" /></label><button className="rounded-lg border border-line-strong px-3 py-1 text-sm">Afficher</button></form>
      {sp.ok && <Notice tone="ok">{({ kit: "Kit généré depuis la fiche de préférences.", boite: "Boîte affectée.", prepare: "Préparation mise à jour.", verifie: "Kit vérifié : boîtes enregistrées pour le patient." } as Record<string, string>)[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      {need.size > 0 && (
        <Card title="Boîtes à préparer pour la journée">
          <ul className="flex flex-wrap gap-2" data-box-need>{[...need].map(([n, q]) => {
            const a = avail.get(n) ?? 0;
            return <li key={n} data-need={n}><Badge tone={a >= q ? "ok" : "danger"}>{n} : {q} à affecter · {a} stérile(s) disponible(s){a < q ? ` · manque ${q - a}` : ""}</Badge></li>;
          })}</ul>
          {shortage.length > 0 && <p className="mt-2 text-sm text-danger" data-shortage>Manque de boîtes stériles : prévenez la stérilisation ({shortage.map(([n]) => n).join(", ")}).</p>}
        </Card>)}
      {!list.length ? <Notice tone="info">Aucune intervention programmée ce jour-là.</Notice> : list.map((s) => {
        const k = kitOf.get(s.id), ls = byS.get(s.id) ?? [];
        const ready = ls.length > 0 && ls.every((l) => l.prepared);
        return (
          <section key={s.id} id={`k-${s.id}`} className="scroll-mt-24" data-kit={s.id}>
            <Card title={`${hm(s.scheduled_at)} · ${s.theatre?.name ?? "Salle ?"} · ${s.procedure}`}
              actions={!k ? <Badge>pas de kit</Badge> : k.checked_at ? <Badge tone="ok">vérifié en salle</Badge> : ready ? <Badge tone="ok">prêt</Badge> : <Badge tone="warn">en préparation</Badge>}>
              <p className="text-sm text-ink-2">{s.patient ? fullName(s.patient) : ""}{s.surgeon ? ` · ${s.surgeon.full_name}` : ""}</p>
              {!k ? (
                <form action={generateKit.bind(null, day, s.id)} className="mt-2 print:hidden"><Submit variant="secondary" pendingText="…">Préparer le kit depuis la fiche de préférences</Submit>
                  <span className="ml-2 text-xs text-muted">Pas de fiche ? <Link className="text-primary" href="/bloc/preferences">Fiches de préférences</Link></span></form>
              ) : (
                <ul className="mt-2 divide-y divide-line">{ls.map((l) => (
                  <li key={l.id} className="flex flex-wrap items-center gap-3 py-1.5 text-sm" data-line={l.label}>
                    <span className="w-28 text-xs text-muted">{KIND[l.kind]}</span>
                    <span className="flex-1">{l.quantity > 1 ? `${l.quantity} × ` : ""}{l.label}</span>
                    {l.kind === "boite" ? (l.set ? <span className="font-mono" data-box={l.set.code}>{l.set.code}</span> : !k.checked_at && (
                      <form action={assignBox.bind(null, day, s.id, l.id)} className="flex gap-1 print:hidden"><Input name="code" placeholder="Code de la boîte" required aria-label={`Code de la boîte ${l.label}`} className="w-36" /><Submit variant="secondary" pendingText="…">Affecter</Submit></form>))
                      : !k.checked_at && <form action={prepareLine.bind(null, day, s.id, l.id, !l.prepared)} className="print:hidden"><Submit variant="ghost" pendingText="…">{l.prepared ? "Annuler" : "Préparé"}</Submit></form>}
                    {l.prepared ? <Badge tone="ok">prêt</Badge> : <Badge tone="warn">à préparer</Badge>}
                  </li>))}</ul>)}
              {k && !k.checked_at && day <= today && (
                <form action={checkKit.bind(null, day, s.id)} className="mt-3 border-t border-line pt-3 print:hidden"><Submit variant={ready ? "primary" : "secondary"} pendingText="…">Vérifier à l&apos;ouverture en salle</Submit>
                  <span className="ml-2 text-xs text-muted">Revérifie la stérilité de chaque boîte et l&apos;enregistre pour le patient.</span></form>)}
            </Card>
          </section>);
      })}
    </>
  );
}
