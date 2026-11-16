import Link from "next/link";
import { Input, LinkButton, Notice, PageHeader, Table, Td } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fullName } from "@/lib/format";
import { period } from "@/lib/reports";

export const metadata = { title: "Surveillance épidémiologique" };

function lastWeek() {
  const d = new Date();
  const au = d.toISOString().slice(0, 10);
  d.setDate(d.getDate() - 6);
  return { du: d.toISOString().slice(0, 10), au };
}

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "direction", "medecin"]);
  const sp = await searchParams;
  const p = sp.du ? period(sp) : lastWeek();
  const supabase = await createClient();
  const { data } = await supabase.from("diagnoses")
    .select("id, code, label, certainty, onset_date, created_at, icd:icd10!inner(notifiable), patient:patients(id, first_name, last_name, file_number, sex, birth_date, address, phone), author:profiles(full_name)")
    .eq("icd.notifiable", true).neq("status", "errone").gte("onset_date", p.du).lte("onset_date", p.au).order("onset_date", { ascending: false }).limit(1000);
  type R = { id: string; code: string; label: string; certainty: string; onset_date: string; patient: { id: string; first_name: string; last_name: string; file_number: string; sex: string | null; birth_date: string | null; address: string | null; phone: string | null } | null; author: { full_name: string } | null };
  const list = (data ?? []) as unknown as R[];
  const by = new Map<string, number>();
  list.forEach((r) => by.set(`${r.code} ${r.label}`, (by.get(`${r.code} ${r.label}`) ?? 0) + 1));

  return (
    <>
      <PageHeader title="Maladies à déclaration obligatoire" subtitle={`Surveillance intégrée de la maladie et riposte · du ${dateFr(p.du)} au ${dateFr(p.au)}`}
        actions={<LinkButton variant="secondary" href={`/rapports/morbidite/export?mdo=1&du=${p.du}&au=${p.au}`}>Export CSV pour le district</LinkButton>} />
      <Notice tone="info">Chaque cas est signalé aux administrateurs et à la direction dès sa saisie. Les cas suspects de choléra, méningite, rougeole, fièvre jaune, paralysie flasque aiguë, fièvres hémorragiques ou mpox se notifient immédiatement au district sanitaire.</Notice>
      <form className="my-6 flex flex-wrap items-end gap-2">
        <label className="text-sm">Du <Input type="date" name="du" defaultValue={p.du} /></label>
        <label className="text-sm">Au <Input type="date" name="au" defaultValue={p.au} /></label>
        <button className="rounded-lg border border-line bg-white px-3 py-2 text-sm font-semibold">Afficher</button>
      </form>
      {by.size > 0 && <div className="mb-4 flex flex-wrap gap-3 text-sm">{[...by.entries()].map(([k, n]) => <span key={k} className="rounded-lg bg-danger-soft px-3 py-1 text-danger"><b>{n}</b> × {k}</span>)}</div>}
      <Table head={["Date", "Maladie", "Patient", "Sexe / âge", "Adresse", "Téléphone", "Statut", "Déclaré par"]} empty="Aucun cas sur la période.">
        {list.map((r) => (
          <tr key={r.id} data-mdo={r.code}>
            <Td>{dateFr(r.onset_date)}</Td>
            <Td><span className="font-mono">{r.code}</span> {r.label}</Td>
            <Td>{r.patient && <Link className="text-primary" href={`/patients/${r.patient.id}`}>{fullName(r.patient)}</Link>}<div className="text-xs text-muted">{r.patient?.file_number}</div></Td>
            <Td>{r.patient?.sex ?? "—"} · {r.patient?.birth_date ? dateFr(r.patient.birth_date) : "—"}</Td>
            <Td>{r.patient?.address ?? "—"}</Td>
            <Td>{r.patient?.phone ?? "—"}</Td>
            <Td>{r.certainty === "presume" ? "Suspect" : "Confirmé"}</Td>
            <Td className="text-muted">{r.author?.full_name ?? "—"}</Td>
          </tr>
        ))}
      </Table>
    </>
  );
}
