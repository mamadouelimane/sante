import { Badge, Card, PageHeader, Stat, Table, Td } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr } from "@/lib/format";
import { ORDERED, PROFESSION } from "@/lib/professions";
import { HrNav } from "../nav";

export const metadata = { title: "Registre des professionnels" };

export default async function Page() {
  await requireRole(["admin", "rh", "direction"]);
  const supabase = await createClient();
  const { data } = await supabase.from("profiles").select("id, full_name, role, profession, specialty, order_body, order_number, license_until, order_verified_at, active").eq("active", true).order("full_name");
  type P = { id: string; full_name: string; role: string; profession: string | null; specialty: string | null; order_body: string | null; order_number: string | null; license_until: string | null; order_verified_at: string | null };
  const rows = (data ?? []) as P[];
  const today = new Date().toISOString().slice(0, 10), soon = new Date(Date.now() + 60 * 86_400_000).toISOString().slice(0, 10);
  const clinical = rows.filter((r) => (r.profession && ORDERED.includes(r.profession)) || ["medecin", "infirmier", "pharmacie"].includes(r.role));
  const issue = (r: P) => !r.order_number ? "missing" : !r.order_verified_at ? "unverified" : r.license_until && r.license_until < today ? "expired" : r.license_until && r.license_until < soon ? "soon" : "ok";
  const count = (k: string) => clinical.filter((r) => issue(r) === k).length;
  return (
    <>
      <PageHeader title="Ressources humaines" subtitle="Registre des professionnels de santé : inscriptions aux Ordres et autorisations d'exercer" />
      <HrNav current="/rh/registre" />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4" data-registre>
        <Stat label="Professionnels soignants" value={clinical.length} />
        <Stat label="Sans numéro d'Ordre" value={<span data-sans-numero={count("missing")}>{count("missing")}</span>} />
        <Stat label="À vérifier" value={count("unverified")} />
        <Stat label="Autorisation expirée ou à renouveler" value={<span data-expiree={count("expired") + count("soon")}>{count("expired") + count("soon")}</span>} hint="dans les 60 jours" />
      </div>
      <Card>
        <Table head={["Professionnel", "Profession", "Ordre", "N° d'inscription", "Autorisation", "État"]}>
          {clinical.map((r) => {
            const s = issue(r);
            return (
              <tr key={r.id} data-pro={r.full_name}>
                <Td className="font-semibold">{r.full_name}{r.specialty && <div className="text-xs font-normal text-muted">{r.specialty}</div>}</Td>
                <Td className="text-sm">{r.profession ? PROFESSION[r.profession]?.label : <span className="text-muted">non renseignée</span>}</Td>
                <Td className="text-xs">{r.order_body ?? "—"}</Td>
                <Td className="font-mono text-sm">{r.order_number ?? "—"}</Td>
                <Td className="text-sm">{r.license_until ? dateFr(r.license_until) : "—"}</Td>
                <Td>{s === "ok" ? <Badge tone="ok">Vérifié</Badge> : s === "missing" ? <Badge tone="danger">Numéro manquant</Badge> : s === "unverified" ? <Badge tone="warn">À vérifier</Badge> : s === "expired" ? <Badge tone="danger">Autorisation expirée</Badge> : <Badge tone="warn">À renouveler</Badge>}</Td>
              </tr>
            );
          })}
        </Table>
        <p className="mt-3 text-xs text-muted">Le numéro d&apos;inscription s&apos;imprime sous la signature des ordonnances, comptes rendus et certificats. Saisie et vérification : Paramètres › Personnel.</p>
      </Card>
    </>
  );
}
