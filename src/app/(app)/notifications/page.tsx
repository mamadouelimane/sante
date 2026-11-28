import Link from "next/link";
import { Badge, Notice, PageHeader, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr } from "@/lib/format";
import { acknowledge, readAll } from "./actions";

export const metadata = { title: "Alertes" };

const LEVEL: Record<string, { label: string; tone: "danger" | "warn" | "info"; rule: string }> = {
  critical: { label: "Critique", tone: "danger", rule: "interrompt l'écran jusqu'à la prise en charge quand elle concerne un patient" },
  warn: { label: "Attention", tone: "warn", rule: "comptée dans la cloche" },
  info: { label: "Information", tone: "info", rule: "listée ici, sans vous solliciter" },
};

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await getStaff();
  const sp = await searchParams;
  const supabase = await createClient();
  const niveau = ["critical", "warn", "info"].includes(sp.niveau) ? sp.niveau : null;
  let query = supabase.from("notifications").select("*").order("created_at", { ascending: false }).limit(100);
  if (niveau) query = query.eq("level", niveau);
  const { data } = await query;
  return (
    <>
      <PageHeader title="Mes alertes" subtitle="Trois niveaux : seule une alerte critique interrompt votre travail ; elle reste en attente jusqu'à ce que vous la preniez en charge." actions={<form action={readAll}><Submit variant="secondary">Tout marquer comme lu</Submit></form>} />
      {sp.ok && <Notice tone="ok">Réception confirmée.</Notice>}
      <nav className="mb-4 flex flex-wrap items-center gap-2 text-sm" aria-label="Niveaux d'alerte" data-levels>
        <Link href="/notifications" className={`rounded-full border px-3 py-1 ${!niveau ? "border-primary bg-primary-soft font-semibold text-primary" : "border-line"}`}>Toutes</Link>
        {Object.entries(LEVEL).map(([k, v]) => <Link key={k} href={`/notifications?niveau=${k}`} title={v.rule} className={`rounded-full border px-3 py-1 ${niveau === k ? "border-primary bg-primary-soft font-semibold text-primary" : "border-line"}`}>{v.label}</Link>)}
        <span className="text-xs text-muted">Critique : {LEVEL.critical.rule} · Attention : {LEVEL.warn.rule} · Information : {LEVEL.info.rule}.</span>
      </nav>
      <Table head={["Date", "Niveau", "Alerte", "Détail", ""]} empty="Aucune alerte.">
        {(data ?? []).map((n) => (
          <tr key={n.id} className={n.level === "critical" && !n.acknowledged_at ? "bg-danger-soft/50" : n.read_at ? "opacity-60" : ""}>
            <Td className="tabular-nums">{dateTimeFr(n.created_at)}</Td>
            <Td><Badge tone={LEVEL[n.level]?.tone ?? "info"}>{LEVEL[n.level]?.label ?? n.level}</Badge></Td>
            <Td className="font-medium">{n.title}</Td>
            <Td>{n.body}{n.link && <> · <Link className="text-primary" href={n.link}>Ouvrir</Link></>}</Td>
            <Td>{n.acknowledged_at ? <span className="text-xs text-muted">Pris en compte {dateTimeFr(n.acknowledged_at)}</span> : <form action={acknowledge.bind(null, n.id)}><Submit className="px-3 py-1" pendingText="…">Pris en compte</Submit></form>}</Td>
          </tr>
        ))}
      </Table>
    </>
  );
}
