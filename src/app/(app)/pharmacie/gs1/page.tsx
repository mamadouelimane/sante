import Link from "next/link";
import { Badge, Card, Field, Input, Notice, PageHeader, Select, Stat, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { WristbandScanner } from "@/components/wristband-scanner";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr, fullName } from "@/lib/format";
import { VERDICT } from "@/lib/gs1";
import { addRecall, scanBox, setGtin } from "./actions";

export const metadata = { title: "Traçabilité GS1 des médicaments" };
const VUES = [["controle", "Scanner une boîte"], ["rappels", "Lots rappelés"], ["gtin", "Codes GTIN du catalogue"], ["journal", "Journal des contrôles"]] as const;
const MODES: Record<string, string> = { verification: "Vérifier une boîte", reception: "Réception (entrée en stock)", delivrance: "Délivrance au patient" };
type R = { verdict: string; message: string; drug: string | null; gtin: string | null; serial: string | null; lot: string | null; expiry: string | null; parse: string[] };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const me = await requireRole(["admin", "pharmacie", "qualite", "direction"]);
  const sp = await searchParams;
  const vue = VUES.some(([k]) => k === sp.vue) ? sp.vue : "controle";
  const mode = MODES[sp.mode] ? sp.mode : "verification";
  const act = can(me, ["admin", "pharmacie", "qualite"]);
  let r: R | null = null;
  try { if (sp.r) r = JSON.parse(Buffer.from(sp.r, "base64url").toString()); } catch { r = null; }
  const supabase = await createClient();
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const [{ data: stats }, { data: recalls }, { data: drugs }, { data: scans }] = await Promise.all([
    supabase.from("gs1_scans").select("verdict").gte("scanned_at", since),
    vue === "rappels" ? supabase.from("drug_recalls").select("id, gtin, lot, reason, source, created_at").order("created_at", { ascending: false }) : Promise.resolve({ data: [] }),
    vue === "gtin" ? supabase.from("drugs").select("id, dci, strength, form, gtin").eq("active", true).order("gtin", { nullsFirst: true }).order("dci").limit(300) : Promise.resolve({ data: [] }),
    vue === "journal" ? supabase.from("gs1_scans").select("id, action, gtin, serial, lot, verdict, message, scanned_at, by:profiles(full_name)").order("scanned_at", { ascending: false }).limit(200) : Promise.resolve({ data: [] }),
  ]);
  const st = stats ?? [];
  let impacted: { gtin: string; lot: string; patient: { first_name: string; last_name: string; file_number: string; phone: string | null } | null; dispensed_at: string }[] = [];
  if (vue === "rappels" && (recalls ?? []).length) {
    const { data } = await supabase.from("drug_packs").select("gtin, lot, dispensed_at, patient:patients(first_name, last_name, file_number, phone)").eq("status", "dispense").in("lot", (recalls ?? []).map((x) => x.lot));
    impacted = ((data ?? []) as unknown as typeof impacted).filter((p) => (recalls ?? []).some((x) => x.gtin === p.gtin && x.lot === p.lot));
  }

  return (
    <>
      <PageHeader title="Traçabilité GS1 des médicaments" subtitle="Lecture du code DataMatrix des boîtes : authenticité, péremption, lots rappelés, boîtes dupliquées"
        actions={<Link href="/pharmacie" className="text-sm text-primary">← Pharmacie</Link>} />
      {sp.ok === "rappel" && <Notice tone="warn">Rappel enregistré : {sp.retirees} boîte(s) retirée(s) du stock, {sp.patients} patient(s) ayant reçu ce lot à contacter.</Notice>}
      {sp.ok === "gtin" && <Notice tone="ok">GTIN enregistré.</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <div className="mb-6 grid gap-4 sm:grid-cols-4">
        <Stat label="Contrôles (30 j)" value={st.length} />
        <Stat label="Conformes" value={st.filter((x) => x.verdict === "ok").length} />
        <Stat label="Suspects ou doublons" value={st.filter((x) => x.verdict === "suspect" || x.verdict === "deja_recu").length} />
        <Stat label="Périmés ou rappelés" value={st.filter((x) => x.verdict === "perime" || x.verdict === "rappele").length} />
      </div>
      <nav className="mb-6 flex flex-wrap gap-1 border-b border-line">
        {VUES.map(([k, l]) => <Link key={k} href={`/pharmacie/gs1?vue=${k}`} className={`-mb-px border-b-2 px-3 py-2 text-sm ${vue === k ? "border-primary font-semibold text-primary" : "border-transparent text-muted"}`}>{l}</Link>)}
      </nav>

      {vue === "controle" && act && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card title="Scanner le code DataMatrix">
            <div className="mb-3 flex flex-wrap gap-2 text-sm">{Object.entries(MODES).map(([k, l]) => <Link key={k} href={`/pharmacie/gs1?mode=${k}`} className={`rounded-full border px-3 py-1 ${mode === k ? "border-ink font-semibold" : "border-line"}`}>{l}</Link>)}</div>
            <form action={scanBox} className="flex flex-col gap-3" data-scan-gs1>
              <input type="hidden" name="action" value={mode} />
              {mode === "delivrance" && <Field label="Dossier du patient (facultatif)"><Input name="file" defaultValue={sp.dossier ?? ""} placeholder="P26-00001" /></Field>}
              <WristbandScanner name="code" label="Code DataMatrix" placeholder="Scannez la boîte" />
              <p className="text-xs text-muted">Douchette 2D ou caméra du téléphone. Saisie manuelle possible : (01)GTIN(17)AAMMJJ(10)LOT(21)SÉRIE.</p>
            </form>
          </Card>
          {r && (
            <div className={`rounded-xl border-2 p-5 ${VERDICT[r.verdict].tone === "ok" ? "border-ok bg-ok-soft" : VERDICT[r.verdict].tone === "warn" ? "border-warn bg-warn-soft" : "border-danger bg-danger-soft"}`} data-verdict={r.verdict}>
              <Badge tone={VERDICT[r.verdict].tone}>{VERDICT[r.verdict].label}</Badge>
              <p className="mt-2 text-lg font-bold" data-message>{r.message}</p>
              <dl className="mt-3 grid grid-cols-2 gap-1 text-sm">
                <dt className="text-muted">Médicament</dt><dd>{r.drug ?? "—"}</dd>
                <dt className="text-muted">GTIN</dt><dd className="font-mono">{r.gtin ?? "—"}</dd>
                <dt className="text-muted">Lot</dt><dd className="font-mono">{r.lot ?? "—"}</dd>
                <dt className="text-muted">Péremption</dt><dd>{r.expiry ? dateFr(r.expiry) : "—"}</dd>
                <dt className="text-muted">N° de série</dt><dd className="font-mono">{r.serial ?? "—"}</dd>
              </dl>
              {r.parse?.length > 0 && <p className="mt-2 text-xs text-muted">Lecture : {r.parse.join(", ")}</p>}
            </div>
          )}
        </div>
      )}

      {vue === "rappels" && (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="flex flex-col gap-6 lg:col-span-2">
            <Table head={["GTIN", "Lot", "Motif", "Source", "Date"]} empty="Aucun lot rappelé.">
              {(recalls ?? []).map((x) => <tr key={x.id} data-rappel={x.lot}><Td className="font-mono">{x.gtin}</Td><Td className="font-mono font-semibold">{x.lot}</Td><Td className="text-sm">{x.reason}</Td><Td className="text-sm">{x.source ?? "—"}</Td><Td className="text-xs">{dateFr(x.created_at)}</Td></tr>)}
            </Table>
            {impacted.length > 0 && (
              <div data-patients-rappel>
                <h2 className="mb-2 font-semibold">Patients ayant reçu une boîte d&apos;un lot rappelé</h2>
                <Table head={["Patient", "Téléphone", "Lot", "Délivré le"]}>
                  {impacted.map((p, i) => <tr key={i}><Td>{fullName(p.patient)} <span className="text-xs text-muted">{p.patient?.file_number}</span></Td><Td>{p.patient?.phone ?? "—"}</Td><Td className="font-mono">{p.lot}</Td><Td className="text-sm">{dateTimeFr(p.dispensed_at)}</Td></tr>)}
                </Table>
              </div>
            )}
          </div>
          {act && (
            <Card title="Enregistrer un rappel de lot">
              <form action={addRecall} className="flex flex-col gap-3" data-rappeler>
                <Field label="GTIN (ou scan d'une boîte)"><Input name="gtin" required className="font-mono" /></Field>
                <Field label="Lot"><Input name="lot" required className="font-mono uppercase" /></Field>
                <Field label="Motif"><Input name="reason" required placeholder="Défaut de qualité, falsification…" /></Field>
                <Field label="Source"><Input name="source" placeholder="Direction de la pharmacie et du médicament, fabricant…" /></Field>
                <Submit variant="danger">Rappeler le lot</Submit>
              </form>
            </Card>
          )}
        </div>
      )}

      {vue === "gtin" && (
        <Table head={["Médicament", "GTIN", ""]} empty="Catalogue vide.">
          {(drugs ?? []).map((d) => (
            <tr key={d.id} data-gtin={d.dci}>
              <Td>{d.dci} {d.strength ?? ""} <span className="text-xs text-muted">{d.form ?? ""}</span></Td>
              <Td className="font-mono">{d.gtin ?? <Badge tone="warn">Non renseigné</Badge>}</Td>
              <Td>{can(me, ["admin", "pharmacie"]) && (
                <form action={setGtin.bind(null, d.id)} className="flex gap-1"><input name="gtin" defaultValue={d.gtin ?? ""} placeholder="Scanner une boîte" aria-label="GTIN" className="w-48 rounded-lg border border-line px-2 font-mono text-sm" /><Submit variant="secondary">OK</Submit></form>
              )}</Td>
            </tr>
          ))}
        </Table>
      )}

      {vue === "journal" && (
        <Table head={["Date", "Action", "GTIN / lot / série", "Verdict", "Par"]} empty="Aucun contrôle.">
          {((scans ?? []) as unknown as { id: string; action: string; gtin: string | null; serial: string | null; lot: string | null; verdict: string; message: string | null; scanned_at: string; by: { full_name: string } | null }[]).map((s) => (
            <tr key={s.id} data-journal={s.verdict}>
              <Td className="text-xs">{dateTimeFr(s.scanned_at)}</Td><Td className="text-sm">{MODES[s.action]}</Td>
              <Td className="font-mono text-xs">{s.gtin ?? "—"} / {s.lot ?? "—"} / {s.serial ?? "—"}</Td>
              <Td><Badge tone={VERDICT[s.verdict].tone}>{VERDICT[s.verdict].label}</Badge><div className="text-xs text-muted">{s.message}</div></Td>
              <Td className="text-xs">{s.by?.full_name}</Td>
            </tr>
          ))}
        </Table>
      )}
    </>
  );
}
