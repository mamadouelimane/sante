import { myPendingApprovals } from "@/lib/approvals";
import Link from "next/link";
import { Badge, Card, LinkButton, Notice, PageHeader, Stat, Table, Td } from "@/components/ui";
import { can, getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { fcfa, fullName, timeFr, todayISO } from "@/lib/format";
import { APPT_STATUS, OPD_STATUS } from "@/lib/labels";
import { BILLING, CLINICAL, FRONT, LAB_ROLES, type Role } from "@/lib/types";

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
  secretariat: [["/secretariat", "Secrétariat du service", "Agenda, comptes rendus, relances"], ["/rendez-vous", "Rendez-vous", "Agenda de l'établissement"], ["/patients", "Patients", "Rechercher un dossier"], ["/salle-attente", "Salle d'attente", "Arrivées du jour"]],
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

  // « À faire » : ce qui attend l'agent, selon son rôle ; chaque carte mène directement au travail
  const cnt = async (on: boolean, q: () => PromiseLike<{ count: number | null }>) => (on ? (await q()).count ?? 0 : null);
  const [crit, drafts, threads, toValidate, toDispense, support] = await Promise.all([
    cnt(true, () => supabase.from("notifications").select("id", { count: "exact", head: true }).eq("level", "critical").is("acknowledged_at", null)),
    cnt(can(staff, [...CLINICAL, "imagerie"] as Role[]), () => supabase.from("clinical_reports").select("id", { count: "exact", head: true }).eq("status", "brouillon").eq("author_id", staff.id)),
    cnt(can(staff, ["admin", "medecin", "infirmier", "accueil"]), () => supabase.from("message_threads").select("id", { count: "exact", head: true }).eq("status", "ouvert").eq("staff_unread", true)),
    cnt(staff.role === "labo" || !!staff.extra_roles?.includes("labo"), () => supabase.from("lab_orders").select("id", { count: "exact", head: true }).eq("status", "resultats")),
    cnt(can(staff, ["pharmacie"]), () => supabase.from("prescriptions").select("id", { count: "exact", head: true }).in("status", ["a_dispenser", "partielle"])),
    cnt(staff.role === "admin", () => supabase.from("support_tickets").select("id", { count: "exact", head: true }).eq("status", "attente_client")),
  ]);
  const secDepts = staff.role === "secretariat" ? (((await supabase.rpc("my_secretariat_departments")).data ?? []) as unknown as string[]) : [];
  const [secForm, secSend] = secDepts.length ? await Promise.all([
    cnt(true, () => supabase.from("clinical_reports").select("id", { count: "exact", head: true }).in("department_id", secDepts).eq("workflow", "a_mettre_en_forme")),
    cnt(true, () => supabase.from("clinical_reports").select("id", { count: "exact", head: true }).in("department_id", secDepts).eq("workflow", "a_envoyer")),
  ]) : [null, null];
  const toApprove = (await myPendingApprovals(supabase, staff)).length;
  const toRead = ((await supabase.rpc("my_unread_qdocs")).data ?? []).length;
  const trainingDue = ((await supabase.rpc("my_training_due")).data ?? []) as { online: boolean }[];
  const [{ data: chatUnread }, { data: notesUnread }, { count: mailMine }] = await Promise.all([
    supabase.rpc("chat_unread"), supabase.rpc("my_unread_notes"),
    supabase.from("mail_items").select("id", { count: "exact", head: true }).eq("assignee_id", staff.id).in("status", ["impute", "en_traitement"]),
  ]);
  const toPrepare = can(staff, ["admin", "achats"]) ? (await supabase.from("requisitions").select("id", { count: "exact", head: true }).eq("status", "validee")).count ?? 0 : null;
  const todo: { n: number; label: string; hint: string; href: string; urgent?: boolean }[] = [
    ...(crit ? [{ n: crit, label: crit > 1 ? "Alertes critiques" : "Alerte critique", hint: "Résultats et événements à prendre en compte", href: "/notifications", urgent: true }] : []),
    ...(toValidate !== null ? [{ n: toValidate, label: "Résultats à valider", hint: "Validation biologique", href: "/labo" }] : []),
    ...(toDispense !== null ? [{ n: toDispense, label: "Ordonnances à délivrer", hint: "Pharmacie", href: "/pharmacie" }] : []),
    ...(toApprove ? [{ n: toApprove, label: "Validations en attente", hint: "Demandes, commandes et documents à valider", href: "/validations" }] : []),
    ...(trainingDue.length ? [{ n: trainingDue.length, label: "Formations obligatoires à faire", hint: trainingDue.some((t) => t.online) ? "Certaines se suivent en ligne" : "Inscrivez-vous à une session", href: "/formation-continue?vue=mes-formations" }] : []),
    ...((notesUnread ?? []).length ? [{ n: (notesUnread ?? []).length, label: "Notes de service à lire", hint: "Notes et informations qui vous sont adressées", href: "/communication/notes" }] : []),
    ...(Number(chatUnread ?? 0) ? [{ n: Number(chatUnread), label: "Conversations non lues", hint: "Messagerie interne", href: "/communication/messages" }] : []),
    ...(mailMine ? [{ n: mailMine, label: "Courriers à traiter", hint: "Imputés à vous", href: "/communication/courrier?vue=moi" }] : []),
    ...(toRead ? [{ n: toRead, label: "Procédures à lire", hint: "Nouveaux documents qualité qui vous concernent", href: "/process/documents?vue=a-lire" }] : []),
    ...(toPrepare !== null ? [{ n: toPrepare, label: "Demandes des services à préparer", hint: "Magasin central", href: "/logistique" }] : []),
    ...(secForm !== null ? [{ n: secForm, label: "Comptes rendus à mettre en forme", hint: "Dictées et brouillons confiés par les médecins", href: "/secretariat?vue=comptes-rendus" }] : []),
    ...(secSend !== null ? [{ n: secSend, label: "Comptes rendus à envoyer", hint: "Signés par le médecin", href: "/secretariat?vue=comptes-rendus" }] : []),
    ...(drafts !== null ? [{ n: drafts, label: "Comptes rendus à signer", hint: "Vos brouillons", href: "/comptes-rendus" }] : []),
    ...(threads !== null ? [{ n: threads, label: "Messages de patients", hint: "Portail, SMS et WhatsApp", href: "/messagerie?vue=a-traiter" }] : []),
    ...(support ? [{ n: support, label: "Réponses du support", hint: "Demandes qui attendent votre retour", href: "/support" }] : []),
  ];

  const lastBackup = staff.role === "admin"
    ? (await supabase.from("backup_runs").select("created_at").eq("kind", "sauvegarde").eq("ok", true).order("created_at", { ascending: false }).limit(1).maybeSingle()).data
    : undefined;
  const backupLate = staff.role === "admin" && (!lastBackup || Date.now() - new Date(lastBackup.created_at).getTime() > 7 * 86_400_000);

  return (
    <>
      <PageHeader
        title={`Bonjour, ${greetingName(staff.full_name)}`}
        subtitle={`Ma journée · ${new Intl.DateTimeFormat("fr-FR", { dateStyle: "full", timeZone: "Africa/Dakar" }).format(new Date())}`}
        actions={can(staff, FRONT) && (
          <>
            <LinkButton href="/patients/nouveau">+ Nouveau patient</LinkButton>
            <LinkButton href="/rendez-vous?nouveau=1" variant="secondary">+ Rendez-vous</LinkButton>
          </>
        )}
      />
      {sp.erreur === "acces-refuse" && <Notice tone="danger">Votre rôle ne donne pas accès à cette page.</Notice>}
      {backupLate && <Notice tone="warn">{lastBackup ? "Aucune sauvegarde depuis plus de 7 jours." : "Aucune sauvegarde n'a encore été faite."} <Link className="font-semibold text-primary" href="/parametres/sauvegardes">Sauvegarder maintenant</Link></Notice>}

      {todo.length > 0 && (
        <section aria-label="À faire" className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4" data-todo>
          {todo.map((t) => (
            <Link key={t.label} href={t.href} data-todo-item={t.label}
              className={`group flex flex-col gap-1 rounded-[var(--radius-card)] border bg-surface p-4 transition hover:shadow-[0_6px_20px_rgba(10,25,20,.08)] ${t.urgent ? "border-danger/40" : "border-line hover:border-primary/40"}`}>
              <span className={`font-[family-name:var(--font-display)] text-[28px] font-bold leading-none tabular-nums ${t.urgent ? "text-danger" : t.n ? "text-ink" : "text-muted"}`}>{t.n}</span>
              <span className="mt-1 font-semibold">{t.label}</span>
              <span className="text-xs text-muted">{t.hint}</span>
            </Link>
          ))}
        </section>
      )}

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
