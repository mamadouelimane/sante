import { Badge, PageHeader, Select, Table, Td } from "@/components/ui";
import { createClient } from "@/lib/supabase/server";
import { ACTION_LABEL } from "@/lib/platform";
import { dateTimeFr } from "@/lib/format";

export const metadata = { title: "Journal d'administration" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const supabase = await createClient();
  let q = supabase.from("admin_actions").select("id, at, actor_email, scope, action, target_type, target_label, details, clinic:clinics(name)").order("at", { ascending: false }).limit(300);
  if (sp.portee === "plateforme" || sp.portee === "etablissement") q = q.eq("scope", sp.portee);
  if (sp.action) q = q.eq("action", sp.action);
  const { data } = await q;
  return (
    <>
      <PageHeader title="Journal d'administration" subtitle="Qui a fait quoi, quand : comptes, droits, sécurité, établissements. Ce journal ne peut être ni modifié ni effacé depuis l'application." />
      <form className="mb-4 flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-sm font-medium">Portée<Select name="portee" defaultValue={sp.portee ?? ""}><option value="">Toutes</option><option value="plateforme">Plateforme</option><option value="etablissement">Établissements</option></Select></label>
        <label className="flex flex-col gap-1 text-sm font-medium">Action<Select name="action" defaultValue={sp.action ?? ""}><option value="">Toutes</option>{Object.entries(ACTION_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></label>
        <button className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white">Filtrer</button>
      </form>
      <Table head={["Date", "Par", "Action", "Cible", "Établissement", "Détails"]} empty="Aucune action enregistrée.">
        {(data ?? []).map((a) => (
          <tr key={a.id} data-action={a.action}>
            <Td className="whitespace-nowrap text-sm">{dateTimeFr(a.at)}</Td>
            <Td className="text-sm">{a.actor_email ?? "système"}</Td>
            <Td><Badge tone={/suspendu|retire|mfa/.test(a.action) ? "warn" : "neutral"}>{ACTION_LABEL[a.action] ?? a.action}</Badge></Td>
            <Td className="text-sm">{a.target_label}</Td>
            <Td className="text-sm">{(a.clinic as unknown as { name: string } | null)?.name ?? (a.scope === "plateforme" ? "Plateforme" : "—")}</Td>
            <Td className="max-w-sm text-xs text-muted">{describe(a.details as Record<string, unknown>)}</Td>
          </tr>
        ))}
      </Table>
    </>
  );
}

function describe(d: Record<string, unknown> | null) {
  if (!d || !Object.keys(d).length) return "";
  const parts: string[] = [];
  if (d.motif) parts.push(`Motif : ${d.motif}`);
  if (d.profil) parts.push(`Profil : ${d.profil}${d.service ? ` (${d.service})` : ""}`);
  const av = d.avant as Record<string, unknown> | undefined, ap = d.apres as Record<string, unknown> | undefined;
  if (av && ap) for (const k of Object.keys(ap)) if (JSON.stringify(av[k]) !== JSON.stringify(ap[k])) parts.push(`${k} : ${fmt(av[k])} → ${fmt(ap[k])}`);
  return parts.join(" · ");
}
const fmt = (v: unknown) => (Array.isArray(v) ? (v.length ? v.join(", ") : "aucun") : typeof v === "boolean" ? (v ? "oui" : "non") : String(v ?? "—"));
