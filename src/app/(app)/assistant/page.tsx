import { Badge, Card, Field, Input, Notice, PageHeader, Stat, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { ENGINE } from "@/lib/coding-assistant";

export const metadata = { title: "Assistant clinique" };
export const dynamic = "force-dynamic";
const DEC: Record<string, { label: string; tone: "ok" | "danger" | "neutral" | "warn" }> = {
  acceptee: { label: "Retenue", tone: "ok" }, refusee: { label: "Écartée", tone: "neutral" }, utile: { label: "Utile", tone: "ok" }, inexacte: { label: "Inexacte", tone: "danger" },
};

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "direction", "medecin", "infirmier", "qualite"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const to = sp.au || new Date().toISOString().slice(0, 10);
  const from = sp.du || new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
  const pilot = can(staff, ["admin", "direction", "qualite"]);
  const [{ data: journal }, { data: stats }] = await Promise.all([
    supabase.from("ai_suggestions").select("id, kind, engine, suggestion, evidence, score, decision, comment, decided_at, who:profiles!ai_suggestions_decided_by_fkey(full_name)")
      .gte("decided_at", from).lte("decided_at", `${to}T23:59:59`).order("decided_at", { ascending: false }).limit(100),
    pilot ? supabase.rpc("suggestion_stats", { p_from: from, p_to: to }) : Promise.resolve({ data: null }),
  ]);
  const rows = journal ?? [];
  const cod = rows.filter((r) => r.kind === "codage");
  const res = rows.filter((r) => r.kind === "resume");
  const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)} %` : "—");
  type St = { kind: string; engine: string; suggestion: string; total: number; acceptees: number; refusees: number };
  const weak = ((stats ?? []) as St[]).filter((s) => s.kind === "codage" && s.total >= 3 && s.refusees / s.total >= 0.5);

  return (
    <>
      <PageHeader title="Assistant clinique" subtitle="Synthèse du dossier et aide au codage CIM-10, calculées dans l'établissement. Aucune donnée patient n'est envoyée à un service extérieur." />
      <Notice tone="info">L&apos;assistant propose, le soignant décide. Chaque proposition retenue ou écartée et chaque avis sur une synthèse sont inscrits dans ce journal{pilot ? "" : " (vous voyez vos propres décisions)"}. Moteur actuel : {ENGINE}.</Notice>
      <form className="mb-4 flex flex-wrap items-end gap-3">
        <Field label="Du"><Input type="date" name="du" defaultValue={from} /></Field>
        <Field label="Au"><Input type="date" name="au" defaultValue={to} /></Field>
        <Submit variant="secondary" pendingText="…">Afficher</Submit>
      </form>
      <div className="mb-6 grid gap-4 sm:grid-cols-4" data-stats>
        <Stat label="Codes proposés et tranchés" value={cod.length} />
        <Stat label="Taux de codes retenus" value={pct(cod.filter((r) => r.decision === "acceptee").length, cod.length)} />
        <Stat label="Avis sur les synthèses" value={res.length} />
        <Stat label="Synthèses jugées inexactes" value={res.filter((r) => r.decision === "inexacte").length} />
      </div>
      {pilot && weak.length > 0 && (
        <Card title="Suggestions souvent écartées">
          <p className="mb-2 text-sm text-muted">Au moins trois décisions et une sur deux écartée : le dictionnaire des termes mérite d&apos;être revu pour ces codes.</p>
          <ul className="list-disc pl-5 text-sm" data-weak>{weak.map((w) => <li key={w.suggestion}>{w.suggestion} — écartée {w.refusees} fois sur {w.total}</li>)}</ul>
        </Card>
      )}
      <div className="mt-6">
        <Card title="Journal des décisions">
          {rows.length === 0 ? <p className="text-sm text-muted">Aucune décision sur la période.</p> : (
            <Table head={["Date", "Type", "Proposition", "Repéré", "Décision", "Par"]}>
              {rows.map((r) => (
                <tr key={r.id} data-journal={r.decision}>
                  <Td>{new Date(r.decided_at).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}</Td>
                  <Td>{r.kind === "codage" ? "Codage" : "Synthèse"}</Td>
                  <Td>{r.suggestion}{r.comment && <div className="text-xs text-muted">« {r.comment} »</div>}</Td>
                  <Td className="text-xs text-muted">{r.evidence ?? "—"}</Td>
                  <Td><Badge tone={DEC[r.decision]?.tone}>{DEC[r.decision]?.label}</Badge></Td>
                  <Td>{(r.who as unknown as { full_name: string } | null)?.full_name ?? "—"}</Td>
                </tr>
              ))}
            </Table>
          )}
        </Card>
      </div>
    </>
  );
}
