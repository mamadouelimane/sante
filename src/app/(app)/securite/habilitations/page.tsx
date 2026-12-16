import Link from "next/link";
import { Badge, Card, Field, Input, Notice, PageHeader, Stat } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr } from "@/lib/format";
import { DECISION, REVIEW_FLAG } from "@/lib/data-protection";
import { closeReview, decideReview, openReview } from "../../protection-donnees/actions";

export const metadata = { title: "Revue des habilitations" };
export const dynamic = "force-dynamic";
const OK: Record<string, string> = { ouverte: "Revue ouverte : chaque compte actif est à examiner.", decision: "Décision enregistrée.", close: "Revue close." };
type Item = { profile_id: string; role: string; department: string | null; last_sign_in: string | null; mfa: boolean; flags: string[]; decision: string | null; note: string | null; decided_at: string | null; profile: { full_name: string; email: string } | null };

/** Revue périodique : chaque compte actif est maintenu, à modifier ou désactivé, avec son motif. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "direction"]);
  const sp = await searchParams;
  const admin = can(staff, ["admin"]);
  const supabase = await createClient();
  const { data: reviews } = await supabase.from("access_reviews").select("id, opened_at, closed_at, note").order("opened_at", { ascending: false }).limit(10);
  const cur = (reviews ?? []).find((r) => !r.closed_at) ?? (reviews ?? [])[0];
  const { data } = cur ? await supabase.from("access_review_items").select("profile_id, role, department, last_sign_in, mfa, flags, decision, note, decided_at, profile:profiles!access_review_items_profile_id_fkey(full_name, email)").eq("review_id", cur.id) : { data: [] };
  const items = ((data ?? []) as unknown as Item[]).sort((a, b) => Number(!!a.decision) - Number(!!b.decision) || b.flags.length - a.flags.length || (a.profile?.full_name ?? "").localeCompare(b.profile?.full_name ?? ""));
  const open = cur && !cur.closed_at;
  const todo = items.filter((i) => !i.decision).length;
  return (
    <>
      <PageHeader title="Revue des habilitations" subtitle="Qui a accès à quoi, et faut-il le maintenir ? Une revue complète à intervalle régulier"
        actions={<Link className="text-sm text-primary" href="/protection-donnees">← Protection des données</Link>} />
      {sp.ok && OK[sp.ok] && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      {!open && admin && <form action={openReview} className="mb-4"><Submit>Ouvrir une nouvelle revue</Submit></form>}
      {cur ? (
        <>
          <div className="mb-4 grid gap-4 sm:grid-cols-4" data-revue={`${items.length}|${todo}`}>
            <Stat label="Comptes examinés" value={items.length} hint={`Revue ouverte le ${dateFr(cur.opened_at)}${cur.closed_at ? `, close le ${dateFr(cur.closed_at)}` : ""}`} />
            <Stat label="Reste à décider" value={todo} />
            <Stat label="Signalés" value={items.filter((i) => i.flags.length).length} hint="Inactifs, sans double authentification…" />
            <Stat label="Désactivés" value={items.filter((i) => i.decision === "desactive").length} />
          </div>
          <div className="flex flex-col gap-2">
            {items.map((i) => (
              <div key={i.profile_id} className="rounded-[var(--radius-card)] border border-line bg-surface p-3 text-sm" data-compte={i.profile?.email} data-decision={i.decision ?? ""}>
                <div className="flex flex-wrap items-center gap-2">
                  <b>{i.profile?.full_name}</b><span className="text-xs text-muted">{i.profile?.email} · {i.role}{i.department ? ` · ${i.department}` : ""}</span>
                  {i.flags.map((f) => <Badge key={f} tone={REVIEW_FLAG[f]?.tone ?? "warn"}>{REVIEW_FLAG[f]?.label ?? f}</Badge>)}
                  {i.decision && <Badge tone={DECISION[i.decision].tone}>{DECISION[i.decision].label}</Badge>}
                </div>
                <p className="text-xs text-muted">Dernière connexion : {i.last_sign_in ? dateTimeFr(i.last_sign_in) : "jamais"} · double authentification : {i.mfa ? "oui" : "non"}{i.note ? ` · ${i.note}` : ""}</p>
                {open && admin && !i.decision && (
                  <div className="mt-2 flex flex-wrap items-end gap-2">
                    <form action={decideReview.bind(null, cur.id, i.profile_id, "maintenu")}><Submit variant="secondary">Maintenir</Submit></form>
                    <form action={decideReview.bind(null, cur.id, i.profile_id, "a_modifier")} className="flex items-end gap-1"><Input name="note" placeholder="Droits à changer…" aria-label="Motif" className="w-48" /><Submit variant="secondary">À modifier</Submit></form>
                    <form action={decideReview.bind(null, cur.id, i.profile_id, "desactive")} className="flex items-end gap-1"><Input name="note" placeholder="Départ, inactivité…" aria-label="Motif de désactivation" className="w-48" /><Submit variant="ghost">Désactiver</Submit></form>
                  </div>
                )}
              </div>
            ))}
          </div>
          {open && admin && (
            <Card title="Clore la revue" className="mt-6">
              <form action={closeReview.bind(null, cur.id)} className="flex flex-wrap items-end gap-2"><Field label="Conclusion"><Input name="note" className="w-96" /></Field><Submit>Clore la revue</Submit></form>
              <p className="mt-2 text-xs text-muted">La revue se clôt quand chaque compte a reçu une décision. La date de revue est reportée sur chaque compte.</p>
            </Card>
          )}
        </>
      ) : <Card><p className="text-sm text-muted">Aucune revue pour l&apos;instant.</p></Card>}
    </>
  );
}
