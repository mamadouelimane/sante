import Link from "next/link";
import { Badge, Card, Field, Input, LinkButton, Notice, PageHeader, Select, Stat, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr, fullName } from "@/lib/format";
import { MDRO, PRECAUTION } from "@/lib/ipc";
import { endPrecaution, openPrecaution } from "../ipc-actions";

export const metadata = { title: "Précautions complémentaires et BMR" };
export const dynamic = "force-dynamic";
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)} %` : "—");

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "medecin", "infirmier", "qualite", "direction"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const from = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10), to = new Date().toISOString().slice(0, 10);
  const [{ data: open }, { data: ind }] = await Promise.all([
    supabase.from("isolation_precautions").select("*, patient:patients(id, first_name, last_name, file_number)").is("ended_at", null).order("started_at", { ascending: false }),
    supabase.rpc("ipc_indicators", { p_from: from, p_to: to }),
  ]);
  const i = (ind ?? {}) as Record<string, number> & { mdro_by?: Record<string, number> };
  const n = (k: string) => Number(i[k] ?? 0);
  const rate = (a: number, d: number) => (d ? String(Math.round((a / d) * 10000) / 10).replace(".", ",") : "—");
  return (
    <>
      <PageHeader title="Prévention des infections" subtitle="Porteurs de BMR et BHRe, précautions complémentaires, cas groupés, infections associées aux soins (30 derniers jours)"
        actions={<><LinkButton variant="secondary" href="/hygiene/infections">Infections associées aux soins</LinkButton><LinkButton variant="secondary" href="/hygiene">Bionettoyage</LinkButton></>} />
      {sp.ok && <Notice tone="ok">{sp.ok === "2" ? "Précautions levées." : "Précautions mises en place : le service est prévenu."}</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4" data-ipc-indicators>
        <Stat label="Patients en précautions" value={n("precautions_active")} hint={`${n("mdro_new")} nouveau(x) porteur(s) de BMR · ${Object.entries(i.mdro_by ?? {}).map(([k, v]) => `${k.toUpperCase()} ${v}`).join(" · ") || "aucun"}`} />
        <Stat label="Bactériémies / 1 000 j-cathéter central" value={rate(n("clabsi"), n("cvc_days"))} hint={`${n("clabsi")} cas · ${n("cvc_days")} jours`} />
        <Stat label="Infections urinaires / 1 000 j-sonde" value={rate(n("cauti"), n("urinary_days"))} hint={`${n("cauti")} cas · ${n("urinary_days")} jours`} />
        <Stat label="Pneumopathies / 1 000 j-ventilation" value={rate(n("vap"), n("vent_days"))} hint={`${n("vap")} cas · ${n("vent_days")} jours`} />
        <Stat label="Observance de l'hygiène des mains" value={pct(n("hh_ok"), n("hh_obs"))} hint={`${n("hh_obs")} opportunité(s) observée(s)`} />
        <Stat label="Cycles de stérilisation rejetés" value={pct(n("steril_rejected"), n("steril_cycles"))} hint={`${n("steril_recalled")} rappel(s)`} />
      </div>
      <Table head={["Depuis", "Patient", "Micro-organisme", "Précautions", "Origine", ""]} empty="Aucun patient en précautions complémentaires.">
        {(open ?? []).map((r) => (
          <tr key={r.id} data-precaution={r.mdro ?? "autre"}>
            <Td>{dateFr(r.started_at)}<div className="text-xs text-muted">{r.ward_kind ?? ""}</div></Td>
            <Td><Link className="font-semibold text-primary" href={`/patients/${(r.patient as unknown as { id: string }).id}`}>{fullName(r.patient as unknown as { first_name: string; last_name: string })}</Link></Td>
            <Td>{r.organism}{r.mdro && <div><Badge tone={["epc", "erv"].includes(r.mdro) ? "danger" : "warn"}>{MDRO[r.mdro]}</Badge></div>}</Td>
            <Td>{PRECAUTION[r.kind]}</Td><Td className="text-xs">{r.source === "laboratoire" ? "Antibiogramme" : "Signalement"} · {dateTimeFr(r.started_at)}</Td>
            <Td>{can(staff, ["admin", "medecin", "qualite"]) && <form action={endPrecaution.bind(null, r.id)} className="flex gap-1"><Input name="reason" placeholder="Motif de levée" className="h-8 w-40 text-xs" /><Submit variant="ghost" className="px-2 py-1 text-xs">Lever</Submit></form>}</Td>
          </tr>
        ))}
      </Table>
      {can(staff, ["admin", "medecin", "infirmier", "qualite"]) && (
        <Card title="Mettre en place des précautions" className="mt-6">
          <form action={openPrecaution} className="flex flex-wrap items-end gap-3" data-precaution-form>
            <Field label="N° de dossier"><Input name="file" required className="w-36" /></Field>
            <Field label="Micro-organisme ou maladie"><Input name="organism" placeholder="Tuberculose pulmonaire bacillifère" /></Field>
            <Field label="Catégorie"><Select name="mdro" defaultValue=""><option value="">—</option>{Object.entries(MDRO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            <Field label="Précautions"><Select name="kind">{Object.entries(PRECAUTION).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            <Submit>Mettre en place</Submit>
          </form>
        </Card>
      )}
    </>
  );
}
