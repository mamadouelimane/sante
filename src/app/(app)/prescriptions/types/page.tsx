import { Badge, Card, Notice, PageHeader, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr } from "@/lib/format";
import { AWARE, aware } from "@/lib/antibiotics";
import { deleteTemplate, toggleTemplateShare } from "../actions";

export const metadata = { title: "Ordonnances types" };
const OK: Record<string, string> = { supprime: "Modèle supprimé.", partage: "Partage mis à jour." };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "medecin"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: tpls }, { data: drugs }] = await Promise.all([
    supabase.from("prescription_templates").select("id, name, description, lines, shared, created_by, created_at, author:profiles!prescription_templates_created_by_fkey(full_name)").order("name"),
    supabase.from("drugs").select("id, dci, strength, form, atc, active"),
  ]);
  const byId = new Map((drugs ?? []).map((d) => [d.id, d]));
  type T = { id: string; name: string; description: string | null; lines: { drugId: string; dose: string; frequency: string; duration: number }[]; shared: boolean; created_by: string | null; created_at: string; author: { full_name: string } | null };
  const rows = (tpls ?? []) as unknown as T[];
  return (
    <>
      <PageHeader title="Ordonnances types" subtitle="Modèles réutilisables : on les choisit en haut d'une nouvelle ordonnance, puis on ajuste les doses au patient" />
      {sp.ok && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <Card>
        <Table head={["Modèle", "Médicaments", "Auteur", "Partage", ""]} empty={<span>Aucun modèle. Créez-en un en cochant « Enregistrer aussi comme ordonnance type » au bas d&apos;une ordonnance.</span>}>
          {rows.map((t) => {
            const mine = t.created_by === staff.id || can(staff, ["admin"]);
            return (
              <tr key={t.id} data-template={t.name}>
                <Td><b>{t.name}</b>{t.description && <div className="text-xs text-muted">{t.description}</div>}</Td>
                <Td>
                  <ul className="space-y-0.5 text-sm">
                    {t.lines.map((l, k) => {
                      const d = byId.get(l.drugId);
                      const aw = aware(d?.atc);
                      return <li key={k}>{d ? <><b>{d.dci}</b> {d.strength} · {l.dose}, {l.frequency}, {l.duration} j {aw && <Badge tone={AWARE[aw].tone}>{AWARE[aw].label}</Badge>}{!d.active && <Badge tone="danger">retiré du catalogue</Badge>}</> : <span className="text-danger">médicament supprimé</span>}</li>;
                    })}
                  </ul>
                </Td>
                <Td className="text-sm">{t.author?.full_name ?? "—"}<div className="text-xs text-muted">{dateFr(t.created_at)}</div></Td>
                <Td>{t.shared ? <Badge tone="ok">Établissement</Badge> : <Badge>Personnel</Badge>}</Td>
                <Td className="text-right">
                  {mine && (
                    <div className="flex justify-end gap-2">
                      <form action={toggleTemplateShare.bind(null, t.id, !t.shared)}><Submit variant="ghost" className="px-2 py-1 text-xs">{t.shared ? "Rendre personnel" : "Partager"}</Submit></form>
                      <form action={deleteTemplate.bind(null, t.id)}><Submit variant="ghost" className="px-2 py-1 text-xs text-danger">Supprimer</Submit></form>
                    </div>
                  )}
                </Td>
              </tr>
            );
          })}
        </Table>
      </Card>
    </>
  );
}
