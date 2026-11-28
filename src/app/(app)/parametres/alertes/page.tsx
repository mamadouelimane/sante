import { Badge, Card, Notice, PageHeader, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { saveAlertRule } from "./actions";

export const metadata = { title: "Niveaux d'alerte" };

const LEVEL: Record<string, { label: string; tone: "danger" | "warn" | "info" | "neutral" }> = {
  critical: { label: "Critique", tone: "danger" }, warn: { label: "Attention", tone: "warn" }, info: { label: "Information", tone: "info" }, off: { label: "Coupée", tone: "neutral" },
};
type Vol = { kind: string; level: string; total: number; recipients: number; per_patient: number; acked_pct: number };
type Rule = { title_prefix: string; level: string; note: string | null; clinic_id: string | null };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: vol, error }, { data: rules }] = await Promise.all([
    supabase.rpc("alert_volume", { p_days: 30 }),
    supabase.from("alert_rules").select("title_prefix, level, note, clinic_id").order("title_prefix"),
  ]);
  const rs = (rules ?? []) as Rule[];
  const ruleFor = (kind: string) => rs.filter((r) => kind.startsWith(r.title_prefix)).sort((a, b) => Number(!!b.clinic_id) - Number(!!a.clinic_id) || b.title_prefix.length - a.title_prefix.length)[0];
  const levelForm = (prefix: string, current: string, own: boolean) => (
    <form action={saveAlertRule} className="flex flex-wrap items-center gap-1" data-rule-form={prefix}>
      <input type="hidden" name="prefix" value={prefix} />
      <select name="level" defaultValue={own ? current : "defaut"} aria-label={`Niveau : ${prefix}`} className="rounded-md border border-line-strong px-1.5 py-1 text-xs">
        <option value="defaut">Par défaut</option><option value="critical">Critique</option><option value="warn">Attention</option><option value="info">Information</option><option value="off">Couper</option>
      </select>
      <Submit variant="secondary" className="px-2 py-1 text-xs" pendingText="…">Appliquer</Submit>
    </form>
  );
  return (
    <div>
      <PageHeader title="Niveaux d'alerte" subtitle="Trop d'alertes font manquer celles qui comptent. Réglez le niveau de chaque type d'alerte d'après son volume réel et la part qui est suivie d'effet." />
      {sp.ok && <Notice tone="ok">Réglage enregistré : il s&apos;applique aux prochaines alertes.</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      {error && <Notice tone="danger">{error.message}</Notice>}
      <Card className="mb-6">
        <ul className="space-y-1.5 text-sm text-ink-2">
          <li><Badge tone="danger">Critique</Badge> : interrompt l&apos;écran quand l&apos;alerte concerne un patient, jusqu&apos;à la prise en charge. À réserver aux situations où chaque minute compte.</li>
          <li><Badge tone="warn">Attention</Badge> : comptée dans la cloche, à traiter dans la journée.</li>
          <li><Badge tone="info">Information</Badge> : listée dans les alertes, sans solliciter l&apos;agent.</li>
          <li>Dans tous les cas : l&apos;auteur d&apos;un geste n&apos;en est pas alerté ; une alerte sur un patient va d&apos;abord aux soignants dont il relève ; une alerte identique encore en attente n&apos;est pas renvoyée avant 30 minutes.</li>
        </ul>
      </Card>
      <Card title="Volume des 30 derniers jours">
        <Table head={["Type d'alerte", "Niveau émis", "Alertes", "Agents touchés", "Par patient", "Lues ou prises en charge", "Réglage"]} empty="Aucune alerte sur la période.">
          {((vol ?? []) as Vol[]).map((v) => {
            const r = ruleFor(v.kind);
            return (
              <tr key={v.kind + v.level} data-alert-kind={v.kind}>
                <Td className="font-medium">{v.kind}{r && <div className="text-xs font-normal text-muted">Réglé : {LEVEL[r.level]?.label}{r.clinic_id ? "" : " (par défaut)"}{r.note ? ` — ${r.note}` : ""}</div>}</Td>
                <Td><Badge tone={LEVEL[v.level]?.tone ?? "neutral"}>{LEVEL[v.level]?.label ?? v.level}</Badge></Td>
                <Td className="tabular-nums">{v.total}</Td>
                <Td className="tabular-nums">{v.recipients}</Td>
                <Td className="tabular-nums">{String(v.per_patient).replace(".", ",")}</Td>
                <Td className={`tabular-nums ${v.acked_pct < 50 ? "font-semibold text-danger" : ""}`}>{v.acked_pct} %</Td>
                <Td>{levelForm(r?.title_prefix ?? v.kind, r?.level ?? v.level, !!r?.clinic_id)}</Td>
              </tr>);
          })}
        </Table>
        <p className="mt-3 text-xs text-muted">Une alerte rarement lue, ou envoyée à beaucoup d&apos;agents pour un même patient, est un bon candidat pour baisser d&apos;un niveau. Les réglages proposés par défaut sont modifiables.</p>
      </Card>
    </div>
  );
}
