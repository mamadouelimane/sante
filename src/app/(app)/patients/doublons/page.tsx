import Link from "next/link";
import { Badge, LinkButton, Notice, PageHeader, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fullName } from "@/lib/format";
import { dismissPair } from "../duplicates";

export const metadata = { title: "Doublons" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "accueil", "direction"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: pairs }, { data: dismissed }] = await Promise.all([
    supabase.rpc("duplicate_pairs", { p_min: 70 }),
    supabase.from("duplicate_dismissals").select("a, b"),
  ]);
  const skip = new Set((dismissed ?? []).map((d) => `${d.a}|${d.b}`));
  const list = ((pairs ?? []) as { a: string; b: string; score: number }[]).filter((p) => !skip.has(p.a < p.b ? `${p.a}|${p.b}` : `${p.b}|${p.a}`));
  const ids = [...new Set(list.flatMap((p) => [p.a, p.b]))];
  const { data: pats } = ids.length ? await supabase.from("patients").select("id, file_number, first_name, last_name, birth_date, phone, created_at").in("id", ids) : { data: [] };
  const byId = new Map((pats ?? []).map((p) => [p.id, p]));
  type P = { id: string; file_number: string; first_name: string; last_name: string; birth_date: string | null; phone: string | null; created_at: string };
  const cell = (p?: P) => p ? (<><Link className="font-semibold text-primary" href={`/patients/${p.id}`}>{fullName(p)}</Link><div className="text-xs text-muted">{p.file_number} · {p.birth_date ? dateFr(p.birth_date) : "naissance ?"} · {p.phone ?? "tél. ?"}</div></>) : "—";

  return (
    <>
      <PageHeader title="Doublons de dossiers" subtitle="Dossiers qui semblent concerner la même personne (nom proche à l'oreille, même date de naissance, même téléphone ou même NIN)"
        actions={<LinkButton variant="secondary" href="/patients">← Patients</LinkButton>} />
      {sp.ok === "ecarte" && <Notice tone="ok">Paire écartée : elle ne sera plus proposée.</Notice>}
      <Table head={["Dossier A", "Dossier B", "Ressemblance", ""]} empty="Aucun doublon probable.">
        {list.map((p) => (
          <tr key={`${p.a}${p.b}`} data-pair>
            <Td>{cell(byId.get(p.a) as P | undefined)}</Td>
            <Td>{cell(byId.get(p.b) as P | undefined)}</Td>
            <Td><Badge tone={p.score >= 85 ? "danger" : "warn"}>{p.score} %</Badge></Td>
            <Td>
              <div className="flex flex-wrap gap-2">
                {can(staff, ["admin"]) && <LinkButton variant="secondary" href={`/patients/doublons/fusion?a=${p.a}&b=${p.b}`}>Comparer et fusionner</LinkButton>}
                {can(staff, ["admin", "accueil"]) && <form action={dismissPair.bind(null, p.a, p.b)}><Submit variant="ghost">Personnes différentes</Submit></form>}
              </div>
            </Td>
          </tr>
        ))}
      </Table>
    </>
  );
}
