import Link from "next/link";
import { Badge, Card, Field, Notice, PageHeader, Table, Td, cx } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr, fullName } from "@/lib/format";
import { SEROLOGY } from "@/lib/echo-blood-eye";
import { qualifyUnit } from "../qualite-actions";

export const metadata = { title: "Qualification biologique des dons" };
export const dynamic = "force-dynamic";
const OK: Record<string, string> = { qualifiee: "Poche qualifiée : elle peut être délivrée.", non_conforme: "Poche non conforme : détruite, donneur écarté en attendant l'avis médical, médecins prévenus." };
const TESTS: [string, string][] = [["hiv", "VIH"], ["hbs", "Hépatite B (AgHBs)"], ["hcv", "Hépatite C"], ["syphilis", "Syphilis"]];

type Q = { unit_id: string; status: string; hiv: string | null; hbs: string | null; hcv: string | null; syphilis: string | null; abo_confirmed: boolean | null; tested_at: string | null; created_at: string;
  unit: { unit_number: string; product: string; abo: string; rh: string; collected_on: string; expiry: string; status: string } | null; donation: { donated_on: string; donor: { first_name: string; last_name: string } | null } | null };

/** Une poche issue d'un don local reste en quarantaine tant que les dépistages ne sont pas tous négatifs. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "labo", "medecin"]);
  const sp = await searchParams;
  const vue = ["non_conformes", "qualifiees"].includes(sp.vue) ? sp.vue : "attente";
  const supabase = await createClient();
  const { data } = await supabase.from("blood_unit_qualifications")
    .select("unit_id, status, hiv, hbs, hcv, syphilis, abo_confirmed, tested_at, created_at, unit:blood_units(unit_number, product, abo, rh, collected_on, expiry, status), donation:blood_donations(donated_on, donor:blood_donors(first_name, last_name))")
    .eq("status", vue === "attente" ? "en_attente" : vue === "non_conformes" ? "non_conforme" : "qualifiee").order("created_at", { ascending: vue === "attente" }).limit(100);
  const rows = (data ?? []) as unknown as Q[];
  const look = vue === "non_conformes" ? await Promise.all(rows.map(async (r) => (await supabase.rpc("blood_lookback", { p_unit: r.unit_id })).data ?? [])) : [];
  const lab = can(staff, ["admin", "labo"]);
  const sel = "rounded-lg border border-line px-2 py-1 text-sm";
  return (
    <>
      <PageHeader title="Qualification biologique des dons" subtitle="VIH, hépatites B et C, syphilis et contrôle du groupe : une poche n'est délivrable qu'une fois qualifiée"
        actions={<Link className="text-sm font-semibold text-primary" href="/banque-de-sang/donneurs">Donneurs et collectes</Link>} />
      {sp.ok && OK[sp.ok] && <Notice tone={sp.ok === "qualifiee" ? "ok" : "warn"}>{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <nav aria-label="Étapes de qualification du sang" className="mb-4 flex min-w-0 max-w-full gap-1 overflow-x-auto overscroll-x-contain border-b border-line">
        {[["attente", "En quarantaine"], ["non_conformes", "Non conformes"], ["qualifiees", "Qualifiées"]].map(([k, l]) => (
          <Link key={k} href={`?vue=${k}`} aria-current={vue === k ? "page" : undefined} className={cx("whitespace-nowrap border-b-2 px-4 py-2 text-sm font-semibold", vue === k ? "border-primary text-primary" : "border-transparent text-muted hover:text-ink")}>{l}</Link>
        ))}
      </nav>
      {rows.length === 0 && <Card><p className="text-sm text-muted">{vue === "attente" ? "Aucune poche en quarantaine." : "Aucune poche dans cette liste."}</p></Card>}
      {vue === "attente" ? (
        <div className="grid gap-4 lg:grid-cols-2">
          {rows.map((r) => (
            <Card key={r.unit_id} title={`Poche ${r.unit?.unit_number} · ${r.unit?.product} ${r.unit?.abo}${r.unit?.rh}`}>
              <p className="mb-3 text-sm text-muted">Don du {dateFr(r.donation?.donated_on)} · péremption {dateFr(r.unit?.expiry)} · en quarantaine depuis le {dateTimeFr(r.created_at)}</p>
              {lab ? (
                <form action={qualifyUnit.bind(null, r.unit_id)} className="flex flex-col gap-2" data-qualifier={r.unit?.unit_number}>
                  <div className="grid grid-cols-2 gap-2">
                    {TESTS.map(([k, l]) => (
                      <Field key={k} label={l}><select name={k} className={sel} defaultValue=""><option value="">—</option>{Object.entries(SEROLOGY).map(([v, s]) => <option key={v} value={v}>{s.label}</option>)}</select></Field>
                    ))}
                    <Field label="Groupe du donneur confirmé"><select name="abo_ok" className={sel} defaultValue=""><option value="">—</option><option value="1">Oui, concordant</option><option value="0">Non, discordant</option></select></Field>
                  </div>
                  <div><Submit>Rendre la qualification</Submit></div>
                </form>
              ) : <p className="text-sm">En attente des résultats du laboratoire.</p>}
            </Card>
          ))}
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {rows.map((r, i) => (
            <Card key={r.unit_id} title={`Poche ${r.unit?.unit_number} · ${r.unit?.product} ${r.unit?.abo}${r.unit?.rh}`}>
              <div className="flex flex-wrap gap-2 text-sm" data-qualif={r.status}>
                {TESTS.map(([k, l]) => { const v = r[k as "hiv"]; return v ? <Badge key={k} tone={SEROLOGY[v].tone}>{l} : {SEROLOGY[v].label}</Badge> : null; })}
                <Badge tone={r.abo_confirmed ? "ok" : "danger"}>Groupe {r.abo_confirmed ? "confirmé" : "discordant"}</Badge>
                <span className="text-xs text-muted">{dateTimeFr(r.tested_at)} · poche {r.unit?.status === "detruit" ? "détruite" : r.unit?.status}</span>
              </div>
              {vue === "non_conformes" && (
                <div className="mt-3" data-lookback>
                  <p className="mb-1 text-sm font-semibold">Dons antérieurs du même donneur (rappel des receveurs)</p>
                  <Table head={["Poche", "Produit", "Don", "Devenir", "Receveur"]} empty="Aucun don antérieur : pas de receveur à rappeler.">
                    {(look[i] as { unit_number: string; product: string; donated_on: string; unit_status: string; patient_id: string | null; patient_name: string | null; transfused_at: string | null }[]).map((l) => (
                      <tr key={l.unit_number}><Td>{l.unit_number}</Td><Td>{l.product}</Td><Td>{dateFr(l.donated_on)}</Td><Td>{l.unit_status}</Td>
                        <Td>{l.patient_id ? <Link className="text-primary" href={`/patients/${l.patient_id}`}>{l.patient_name}</Link> : "—"}{l.transfused_at ? ` · transfusé le ${dateFr(l.transfused_at)}` : ""}</Td></tr>
                    ))}
                  </Table>
                  <p className="mt-2 text-xs text-muted">Une poche antérieure encore en stock doit être bloquée ; un receveur déjà transfusé est informé et dépisté par son médecin. Le donneur ({fullName(r.donation?.donor)}) est convoqué pour l&apos;annonce du résultat par un médecin.</p>
                </div>
              )}
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
