import { Badge, LinkButton, Notice, PageHeader, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, timeFr, todayISO } from "@/lib/format";
import { APPT_STATUS } from "@/lib/labels";
import { setPreparation } from "./actions";

type Row = {
  id: string; start_at: string; end_at: string; status: string; doctor: string;
  department: string | null; patient: string; absent: boolean; preparation: string | null;
};

function shift(date: string, days: number) {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

export default async function Page({ searchParams }: { searchParams: Promise<Record<string,string>> }) {
  const staff = await requireRole(["admin","accueil","medecin","infirmier","secretariat"]);
  const sp = await searchParams;
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(sp.semaine ?? "") && Number.isFinite(Date.parse(sp.semaine));
  const date = valid ? sp.semaine : todayISO();
  const monday = shift(date, -((new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7));
  const db = await createClient();
  const { data, error } = await db.rpc("staff_weekly_agenda", { p_start: monday });
  const rows = (data ?? []) as Row[];
  const mayAssign = can(staff, ["admin","medecin","secretariat"]);
  const mayComplete = can(staff, ["admin","medecin","infirmier"]);

  return <>
    <PageHeader title="Agenda hebdomadaire" subtitle={`Du ${dateFr(monday)} au ${dateFr(shift(monday,6))}`}
      actions={<><LinkButton variant="secondary" href={`?semaine=${shift(monday,-7)}`}>Semaine précédente</LinkButton>
        <LinkButton variant="secondary" href="?">Cette semaine</LinkButton>
        <LinkButton variant="secondary" href={`?semaine=${shift(monday,7)}`}>Semaine suivante</LinkButton></>} />
    {sp.ok && <Notice tone="ok">Préparation mise à jour.</Notice>}
    {(sp.erreur || error) && <Notice tone="danger">Impossible de charger l’agenda ou de mettre à jour la préparation.</Notice>}
    <Table head={["Date et heure","Patient","Médecin et service","Rendez-vous","Préparation des soins"]} empty="Aucun rendez-vous dans votre périmètre cette semaine.">
      {rows.map((row) => {
        const active = row.status === "prevu" || row.status === "arrive";
        return <tr key={row.id}>
          <Td>{dateFr(row.start_at.slice(0,10))} · {timeFr(row.start_at)}–{timeFr(row.end_at)}</Td>
          <Td>{row.patient}</Td>
          <Td>{row.doctor}{row.department && <div className="text-sm text-muted">{row.department}</div>}</Td>
          <Td><Badge tone={APPT_STATUS[row.status]?.tone}>{APPT_STATUS[row.status]?.label}</Badge>
            {row.absent && row.status === "prevu" && <p className="mt-1 text-sm text-danger">Médecin absent · à reporter</p>}</Td>
          <Td>{row.preparation === "done" ? "Réalisée" : row.preparation === "pending" ? "À préparer" : "—"}
            {active && ((!row.preparation && mayAssign) || (row.preparation === "pending" && mayComplete)) &&
              <form className="mt-1" action={setPreparation.bind(null,row.id,monday,row.preparation === "pending")}>
                <Submit variant="secondary">{row.preparation === "pending" ? "Marquer réalisée" : "Ajouter une préparation"}</Submit>
              </form>}
          </Td>
        </tr>;
      })}
    </Table>
  </>;
}
