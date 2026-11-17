import Link from "next/link";
import { Badge, Card, LinkButton, Notice, PageHeader, Stat, Table, Td } from "@/components/ui";
import { can, getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { fcfa, fullName, timeFr, todayISO } from "@/lib/format";
import { APPT_STATUS, OPD_STATUS } from "@/lib/labels";
import { BILLING, FRONT, LAB_ROLES } from "@/lib/types";

// Raccourcis de la page d'accueil, par rôle : chacun arrive directement sur ses espaces de travail.
const SHORTCUTS: Record<string, [string, string, string][]> = {
  direction: [["/pilotage", "Pilotage", "Indicateurs du mois et points d'attention"], ["/pilotage/rapport", "Rapport mensuel", "Rapport consolidé à signer et archiver"], ["/qualite", "Qualité et risques", "Événements indésirables et plan d'actions"], ["/comptabilite", "Comptabilité", "Résultat, trésorerie, balance"]],
  comptable: [["/comptabilite", "Comptabilité", "Écritures à comptabiliser et trésorerie"], ["/comptabilite/depenses", "Dépenses", "Factures fournisseurs et règlements"], ["/comptabilite/resultat", "Compte de résultat", "Par service et par période"], ["/tiers-payant", "Tiers payant", "Créances des organismes"]],
  rh: [["/rh", "Ressources humaines", "Effectifs, contrats et alertes"], ["/rh/paie", "Paie", "Préparer, valider et payer la paie du mois"], ["/rh/conges", "Congés", "Demandes à traiter"], ["/rh/personnel", "Personnel", "Dossiers des agents"]],
  achats: [["/achats", "Achats", "Demandes, commandes et réceptions"], ["/achats/demandes", "Demandes d'achat", "Demandes des services à traiter"], ["/achats/commandes", "Bons de commande", "Suivi fournisseurs et livraisons"]],
  qualite: [["/qualite", "Qualité et risques", "Indicateurs du mois"], ["/qualite/evenements", "Événements indésirables", "Déclarations à analyser"], ["/qualite/plan-actions", "Plan d'actions", "Actions correctives et échéances"]],
  technique: [["/maintenance", "Maintenance", "Ordres de travail et équipements en panne"]],
  pharmacie: [["/pharmacie", "Pharmacie", "Stocks, ruptures et péremptions"], ["/achats/commandes", "Commandes", "Réceptions à enregistrer"]],
  imagerie: [["/imagerie", "Imagerie", "Demandes et comptes rendus"]],
  infirmier: [["/soins", "Soins", "Plan de soins des patients hospitalisés"], ["/lits", "Lits", "Occupation des unités"], ["/qualite/declarer", "Déclarer un événement", "Signalement, anonyme si besoin"]],
  admin: [["/parametres", "Paramètres", "Établissement, services, catalogues"], ["/parametres/personnel", "Comptes du personnel", "Créer et gérer les accès"], ["/securite", "Sécurité", "Journal d'audit et accès"]],
};
const greetingName = (full: string) => full.split(" ").find((w) => !/^(Dr|Pr|Mme|M\.)$/i.test(w)) ?? full;

export default async function Dashboard({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const staff = await getStaff();
  const supabase = await createClient();
  const today = todayISO();
  const from = `${today}T00:00:00Z`;
  const to = `${today}T23:59:59Z`;

  const [appts, queue, labs, pays, unpaid] = await Promise.all([
    can(staff, FRONT)
      ? supabase.from("appointments").select("id, start_at, status, reason, patient:patients(id, first_name, last_name), doctor:profiles(full_name)")
          .gte("start_at", from).lte("start_at", to).order("start_at")
      : Promise.resolve({ data: [] as never[] }),
    can(staff, FRONT)
      ? supabase.from("opd_visits").select("id, status").eq("visit_date", today)
      : Promise.resolve({ data: [] as never[] }),
    can(staff, LAB_ROLES)
      ? supabase.from("lab_orders").select("id", { count: "exact", head: true }).in("status", ["demandee", "prelevee", "resultats"])
      : Promise.resolve({ count: 0 }),
    can(staff, BILLING)
      ? supabase.from("payments").select("amount").gte("paid_at", from).lte("paid_at", to)
      : Promise.resolve({ data: [] as never[] }),
    can(staff, BILLING)
      ? supabase.from("invoices").select("id", { count: "exact", head: true }).in("status", ["impayee", "partielle"])
      : Promise.resolve({ count: 0 }),
  ]);

  type Appt = { id: string; start_at: string; status: string; reason: string | null; patient: { id: string; first_name: string; last_name: string } | null; doctor: { full_name: string } | null };
  const apptList = (appts.data ?? []) as unknown as Appt[];
  const q = (queue.data ?? []) as { status: string }[];
  const waiting = q.filter((v) => v.status === "attente").length;
  const seen = q.filter((v) => v.status === "terminee").length;
  const cash = ((pays.data ?? []) as { amount: number }[]).reduce((s, p) => s + p.amount, 0);

  const lastBackup = staff.role === "admin"
    ? (await supabase.from("backup_runs").select("created_at").eq("kind", "sauvegarde").eq("ok", true).order("created_at", { ascending: false }).limit(1).maybeSingle()).data
    : undefined;
  const backupLate = staff.role === "admin" && (!lastBackup || Date.now() - new Date(lastBackup.created_at).getTime() > 7 * 86_400_000);

  return (
    <>
      <PageHeader
        title={`Bonjour, ${greetingName(staff.full_name)}`}
        subtitle={new Intl.DateTimeFormat("fr-FR", { dateStyle: "full", timeZone: "Africa/Dakar" }).format(new Date())}
        actions={can(staff, FRONT) && (
          <>
            <LinkButton href="/patients/nouveau">+ Nouveau patient</LinkButton>
            <LinkButton href="/rendez-vous?nouveau=1" variant="secondary">+ Rendez-vous</LinkButton>
          </>
        )}
      />
      {sp.erreur === "acces-refuse" && <Notice tone="danger">Votre rôle ne donne pas accès à cette page.</Notice>}
      {backupLate && <Notice tone="warn">{lastBackup ? "Aucune sauvegarde depuis plus de 7 jours." : "Aucune sauvegarde n'a encore été faite."} <Link className="font-semibold text-primary" href="/parametres/sauvegardes">Sauvegarder maintenant</Link></Notice>}

      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        {can(staff, FRONT) && <Stat label="RDV aujourd'hui" value={apptList.length} />}
        {can(staff, FRONT) && <Stat label="En salle d'attente" value={waiting} hint={`${seen} patient(s) déjà vu(s)`} />}
        {can(staff, LAB_ROLES) && <Stat label="Examens en cours" value={labs.count ?? 0} />}
        {can(staff, BILLING) && <Stat label="Encaissé aujourd'hui" value={fcfa(cash)} hint={`${unpaid.count ?? 0} facture(s) à solder`} />}
      </div>

      {can(staff, FRONT) && (
        <Card title="Rendez-vous du jour" actions={<Link href="/rendez-vous" className="text-sm font-semibold text-primary">Voir l&apos;agenda →</Link>}>
          <Table head={["Heure", "Patient", "Médecin", "Motif", "Statut"]} empty="Aucun rendez-vous aujourd'hui.">
            {apptList.map((a) => (
              <tr key={a.id}>
                <Td className="tabular-nums">{timeFr(a.start_at)}</Td>
                <Td>{a.patient ? <Link className="font-medium text-primary" href={`/patients/${a.patient.id}`}>{fullName(a.patient)}</Link> : "—"}</Td>
                <Td>{a.doctor?.full_name ?? "—"}</Td>
                <Td className="text-muted">{a.reason ?? "—"}</Td>
                <Td><Badge tone={APPT_STATUS[a.status]?.tone}>{APPT_STATUS[a.status]?.label}</Badge></Td>
              </tr>
            ))}
          </Table>
        </Card>
      )}
      {!can(staff, FRONT) && can(staff, LAB_ROLES) && (
        <Card title="Laboratoire"><LinkButton href="/labo">Ouvrir les demandes d&apos;examens</LinkButton></Card>
      )}
      {SHORTCUTS[staff.role] && (
        <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {SHORTCUTS[staff.role].map(([href, label, hint]) => (
            <Link key={href} href={href} className="rounded-xl border border-line bg-surface p-4 transition hover:border-primary">
              <div className="font-semibold text-primary">{label}</div>
              <div className="mt-1 text-sm text-muted">{hint}</div>
            </Link>
          ))}
        </div>
      )}
      {staff.role === "caisse" && (
        <Card title="Caisse"><LinkButton href="/factures?statut=a-solder">Factures à solder</LinkButton></Card>
      )}
      {q.length > 0 && <p className="mt-4 text-xs text-muted">File d&apos;attente : {Object.entries(OPD_STATUS).map(([k, v]) => `${v.label} ${q.filter((x) => x.status === k).length}`).join(" · ")}</p>}
    </>
  );
}
