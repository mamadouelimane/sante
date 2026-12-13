import Link from "next/link";
import { Badge, Card, Field, Input, LinkButton, Notice, PageHeader, Textarea, cx } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { MODALITY } from "@/lib/labels";
import { PROTO_CONTRAST, seqMinutes, type Seq } from "@/lib/imaging-more";
import { saveImagingProtocol, saveReportTemplate, toggleImagingProtocol, toggleReportTemplate } from "../more-actions";

export const metadata = { title: "Protocoles et modèles d'imagerie" };
export const dynamic = "force-dynamic";
const OK: Record<string, string> = { protocole: "Protocole ajouté à la bibliothèque.", modele: "Modèle de compte rendu ajouté.", active: "Réactivé.", retire: "Retiré de la liste." };
const sel = "rounded-lg border border-line px-3 py-2 text-sm";

/** Bibliothèque des protocoles d'IRM et de scanner, et modèles de comptes rendus structurés. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "medecin", "imagerie"]);
  const sp = await searchParams;
  const vue = sp.vue === "modeles" ? "modeles" : "protocoles";
  const edit = can(staff, ["admin", "medecin"]);
  const supabase = await createClient();
  const [{ data: protos }, { data: tpls }] = await Promise.all([
    supabase.from("imaging_protocols").select("*").order("modality").order("name"),
    supabase.from("imaging_report_templates").select("*").order("modality").order("name"),
  ]);
  return (
    <>
      <PageHeader title="Protocoles et modèles" subtitle="Ce que le radiologue applique en un clic : séquences d'IRM et de scanner, comptes rendus structurés"
        actions={<><LinkButton variant="secondary" href="/imagerie/irm">Sécurité IRM</LinkButton><LinkButton variant="secondary" href="/imagerie">Examens</LinkButton></>} />
      {sp.ok && OK[sp.ok] && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <nav aria-label="Vues des protocoles d’imagerie" className="mb-4 flex min-w-0 max-w-full gap-1 overflow-x-auto overscroll-x-contain border-b border-line">
        {[["protocoles", `Protocoles (${(protos ?? []).length})`], ["modeles", `Modèles de comptes rendus (${(tpls ?? []).length})`]].map(([k, l]) => (
          <Link key={k} href={`?vue=${k}`} aria-current={vue === k ? "page" : undefined} className={cx("whitespace-nowrap border-b-2 px-4 py-2 text-sm font-semibold", vue === k ? "border-primary text-primary" : "border-transparent text-muted hover:text-ink")}>{l}</Link>
        ))}
      </nav>
      {vue === "protocoles" ? (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="grid gap-4 lg:col-span-2 md:grid-cols-2">
            {(protos ?? []).length === 0 && <p className="text-sm text-muted">Aucun protocole : ajoutez le premier.</p>}
            {(protos ?? []).map((p) => { const s = p.sequences as Seq[]; return (
              <div key={p.id} className={cx("rounded-[var(--radius-card)] border border-line bg-surface p-4 text-sm")} data-protocole={p.name}>
                <div className="flex flex-wrap items-center gap-2"><Badge tone="info">{MODALITY[p.modality]}</Badge>{p.field && <Badge>{p.field}</Badge>}<Badge tone={p.contrast === "aucun" ? "neutral" : "warn"}>{PROTO_CONTRAST[p.contrast]}</Badge>{!p.active && <Badge>Retiré</Badge>}</div>
                <p className="mt-2 font-semibold">{p.name}</p>
                {p.indication && <p className="text-xs text-muted">{p.indication}</p>}
                <ol className="mt-2 list-decimal pl-5">{s.map((x, i) => <li key={i}>{x.name}{x.min ? <span className="text-muted"> · {x.min} min</span> : null}</li>)}</ol>
                {seqMinutes(s) > 0 && <p className="mt-1 text-xs">Acquisition : {seqMinutes(s)} min (créneau de {seqMinutes(s) + 10} min avec l&apos;installation)</p>}
                {p.notes && <p className="mt-1 text-xs text-muted">{p.notes}</p>}
                {edit && <form action={toggleImagingProtocol.bind(null, p.id, !p.active)} className="mt-2"><Submit variant="ghost" pendingText="…">{p.active ? "Retirer" : "Réactiver"}</Submit></form>}
              </div>
            ); })}
          </div>
          {edit && (
            <Card title="Nouveau protocole">
              <form action={saveImagingProtocol} className="flex flex-col gap-2" data-protocole-form>
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Modalité"><select name="modality" className={sel}><option value="irm">IRM</option><option value="scanner">Scanner</option></select></Field>
                  <Field label="Champ (IRM)"><select name="field" className={sel}><option value="">—</option><option value="tous">1,5 et 3 T</option><option value="1,5 T">1,5 T</option><option value="3 T">3 T</option></select></Field>
                </div>
                <Field label="Nom *"><Input name="name" required placeholder="Épaule" /></Field>
                <Field label="Région"><Input name="region" /></Field>
                <Field label="Indications"><Input name="indication" placeholder="Conflit, rupture de coiffe" /></Field>
                <Field label="Séquences * (une par ligne : nom | minutes)"><Textarea name="sequences" rows={5} placeholder={"DP fat-sat coronal | 4\nT2 sagittal | 4\nT1 coronal | 3"} /></Field>
                <Field label="Injection"><select name="contrast" className={sel}>{Object.entries(PROTO_CONTRAST).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
                <Field label="Remarques"><Input name="notes" /></Field>
                <Submit>Ajouter</Submit>
              </form>
            </Card>
          )}
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="flex flex-col gap-4 lg:col-span-2">
            {(tpls ?? []).map((t) => (
              <details key={t.id} className={cx("rounded-[var(--radius-card)] border border-line bg-surface p-4 text-sm")} data-modele={t.name}>
                <summary className="cursor-pointer"><Badge tone="info">{MODALITY[t.modality]}</Badge> <b>{t.name}</b>{!t.active && <> <Badge>Retiré</Badge></>}</summary>
                {t.technique && <p className="mt-2"><span className="text-muted">Technique : </span>{t.technique}</p>}
                <p className="mt-2 whitespace-pre-wrap">{t.findings}</p>
                <p className="mt-2 font-semibold">{t.conclusion}</p>
                {edit && <form action={toggleReportTemplate.bind(null, t.id, !t.active)} className="mt-2"><Submit variant="ghost" pendingText="…">{t.active ? "Retirer" : "Réactiver"}</Submit></form>}
              </details>
            ))}
            {(tpls ?? []).length === 0 && <p className="text-sm text-muted">Aucun modèle : ajoutez le premier.</p>}
          </div>
          {edit && (
            <Card title="Nouveau modèle">
              <form action={saveReportTemplate} className="flex flex-col gap-2" data-modele-form>
                <Field label="Modalité"><select name="modality" className={sel}>{["radiographie", "scanner", "irm", "echographie", "mammographie"].map((m) => <option key={m} value={m}>{MODALITY[m]}</option>)}</select></Field>
                <Field label="Nom *"><Input name="name" required placeholder="Bassin de face normal" /></Field>
                <Field label="Technique"><Input name="technique" /></Field>
                <Field label="Résultats *"><Textarea name="findings" rows={5} required /></Field>
                <Field label="Conclusion *"><Textarea name="conclusion" rows={2} required /></Field>
                <Submit>Ajouter</Submit>
              </form>
              <p className="mt-2 text-xs text-muted">Le modèle pré-remplit le compte rendu ; le radiologue l&apos;adapte avant de signer.</p>
            </Card>
          )}
        </div>
      )}
    </>
  );
}
