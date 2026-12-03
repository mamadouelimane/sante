import type { SupabaseClient } from "@supabase/supabase-js";
import type { Staff } from "@/lib/types";
import type { WorkspaceKey } from "@/lib/workspaces";

export type Tone = "danger" | "warn" | "ok" | "info" | "neutral";
export type Row = { href: string; primary: string; secondary?: string; meta?: string; badge?: string; tone?: Tone };
export type Panel = { key: string; title: string; href?: string; rows: Row[]; empty: string };
export type Stat = { label: string; value: number | string; href?: string; tone?: Tone };
export type Queue = { stats: Stat[]; panels: Panel[]; actions: { label: string; href: string }[] };

type P = { first_name: string; last_name: string; file_number?: string } | null;
const nm = (p: P) => (p ? `${p.last_name.toUpperCase()} ${p.first_name}` : "Patient");
const hm = (d: string | null | undefined) => (d ? new Date(d).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Dakar" }) : "");
const since = (d: string) => { const m = Math.max(0, Math.round((Date.now() - new Date(d).getTime()) / 60000)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`; };
const today = () => new Date().toISOString().slice(0, 10);
const dayStart = () => `${today()}T00:00:00Z`;
const TRIAGE: Record<number, { label: string; tone: Tone }> = { 1: { label: "Tri 1 · vital", tone: "danger" }, 2: { label: "Tri 2 · très urgent", tone: "danger" }, 3: { label: "Tri 3 · urgent", tone: "warn" }, 4: { label: "Tri 4", tone: "info" }, 5: { label: "Tri 5", tone: "neutral" } };
const cnt = (r: { count: number | null }) => r.count ?? 0;

/** File de travail d'un espace : compteurs, listes à traiter, actions rapides (le périmètre est garanti par la base). */
export async function loadQueue(db: SupabaseClient, staff: Staff, key: WorkspaceKey): Promise<Queue> {
  const t = today();
  switch (key) {
    case "accueil": {
      const [rdv, wait, adm, beds] = await Promise.all([
        db.from("appointments").select("id, start_at, status, reason, patient:patients(id, first_name, last_name), doctor:profiles!appointments_doctor_id_fkey(full_name)").gte("start_at", dayStart()).lt("start_at", `${t}T23:59:59Z`).neq("status", "annule").order("start_at").limit(12),
        db.from("opd_visits").select("id, queue_number, created_at, patient:patients(id, first_name, last_name)", { count: "exact" }).eq("visit_date", t).eq("status", "attente").order("queue_number").limit(12),
        db.from("admissions").select("id", { count: "exact", head: true }).gte("admitted_at", dayStart()),
        db.from("beds").select("id", { count: "exact", head: true }).eq("status", "libre"),
      ]);
      return {
        stats: [{ label: "Rendez-vous du jour", value: rdv.data?.length ?? 0, href: "/rendez-vous" }, { label: "En salle d'attente", value: cnt(wait), href: "/salle-attente", tone: cnt(wait) > 10 ? "warn" : undefined }, { label: "Admissions du jour", value: cnt(adm), href: "/admissions" }, { label: "Lits libres", value: cnt(beds), href: "/lits" }],
        panels: [
          { key: "rdv", title: "Rendez-vous du jour", href: "/rendez-vous", empty: "Aucun rendez-vous aujourd'hui.", rows: (rdv.data ?? []).map((r) => { const p = r.patient as unknown as P & { id: string }; return { href: `/patients/${p?.id}`, primary: nm(p), secondary: `${(r.doctor as unknown as { full_name: string } | null)?.full_name ?? ""}${r.reason ? ` · ${r.reason}` : ""}`, meta: hm(r.start_at), badge: r.status }; }) },
          { key: "file", title: "File d'attente", href: "/salle-attente", empty: "Personne en attente.", rows: (wait.data ?? []).map((v) => { const p = v.patient as unknown as P & { id: string }; return { href: `/patients/${p?.id}`, primary: nm(p), secondary: `n° ${v.queue_number}`, meta: `attend depuis ${since(v.created_at)}` }; }) },
        ],
        actions: [{ label: "Nouveau patient", href: "/patients/nouveau" }, { label: "Prendre un rendez-vous", href: "/rendez-vous?nouveau=1" }, { label: "Admettre un patient", href: "/admissions/nouvelle" }],
      };
    }
    case "urgences": {
      const er = await db.from("er_visits").select("id, triage, complaint, status, arrived_at, box, patient:patients(id, first_name, last_name)").neq("status", "sorti").order("triage", { ascending: true, nullsFirst: true }).order("arrived_at").limit(30);
      const rows = er.data ?? [];
      return {
        stats: [{ label: "Présents", value: rows.length }, { label: "En attente", value: rows.filter((r) => r.status === "attente").length, tone: "warn" }, { label: "Tri 1 et 2", value: rows.filter((r) => (r.triage ?? 9) <= 2).length, tone: "danger" }, { label: "Non triés", value: rows.filter((r) => !r.triage).length }],
        panels: [{ key: "er", title: "Patients présents, par priorité", href: "/urgences", empty: "Aucun patient aux urgences.", rows: rows.map((r) => ({ href: `/urgences/${r.id}`, primary: nm(r.patient as unknown as P), secondary: `${r.complaint ?? "Motif non renseigné"}${r.box ? ` · box ${r.box}` : ""}`, meta: `depuis ${since(r.arrived_at)}`, badge: r.triage ? TRIAGE[r.triage].label : "À trier", tone: r.triage ? TRIAGE[r.triage].tone : "warn" })) }],
        actions: [{ label: "Enregistrer une arrivée", href: "/urgences?nouveau=1" }, { label: "Écran mural", href: "/urgences/tableau" }],
      };
    }
    case "consultation": {
      const mine = db.from("opd_visits").select("id, status, queue_number, visit_type, created_at, started_at, patient:patients(id, first_name, last_name)").eq("visit_date", t).in("status", ["attente", "en_cours"]).order("queue_number");
      const [visits, results, rdv] = await Promise.all([
        staff.role === "medecin" ? mine.eq("doctor_id", staff.id) : staff.department_id ? mine.eq("department_id", staff.department_id) : mine,
        db.from("lab_orders").select("id, updated_at, patient:patients(id, first_name, last_name)").eq("status", "validee").eq("doctor_id", staff.id).gte("updated_at", new Date(Date.now() - 48 * 3600e3).toISOString()).order("updated_at", { ascending: false }).limit(10),
        db.from("appointments").select("id", { count: "exact", head: true }).eq("doctor_id", staff.id).gte("start_at", new Date().toISOString()).lt("start_at", `${t}T23:59:59Z`),
      ]);
      const v = visits.data ?? [];
      return {
        stats: [{ label: "En attente", value: v.filter((x) => x.status === "attente").length, href: "/opd" }, { label: "En consultation", value: v.filter((x) => x.status === "en_cours").length }, { label: "Résultats nouveaux (48 h)", value: results.data?.length ?? 0, tone: (results.data?.length ?? 0) ? "info" : undefined }, { label: "Rendez-vous restants", value: cnt(rdv), href: "/rendez-vous" }],
        panels: [
          { key: "patients", title: "Mes patients du jour", href: "/opd", empty: "Aucun patient en attente.", rows: v.map((x) => { const p = x.patient as unknown as P & { id: string }; return { href: `/opd/${x.id}`, primary: nm(p), secondary: `n° ${x.queue_number}`, meta: x.status === "en_cours" ? "en consultation" : `attend depuis ${since(x.created_at)}`, badge: x.status === "en_cours" ? "En cours" : undefined, tone: x.status === "en_cours" ? "ok" : undefined }; }) },
          { key: "resultats", title: "Résultats à prendre en compte", href: "/labo", empty: "Aucun résultat nouveau.", rows: (results.data ?? []).map((r) => { const p = r.patient as unknown as P & { id: string }; return { href: `/labo/${r.id}`, primary: nm(p), secondary: "Résultats validés", meta: hm(r.updated_at) }; }) },
        ],
        actions: [{ label: "Appeler le patient suivant", href: "/opd" }, { label: "Rechercher un dossier", href: "/patients" }],
      };
    }
    case "hospitalisation": {
      const { data: scope } = await db.rpc("policy_scope_wards", { p_user: staff.id });
      const wards = (scope ?? []) as string[];
      let q = db.from("admissions").select("id, admitted_at, expected_discharge, ward:wards(name), bed:beds(number), patient:patients(id, first_name, last_name), doctor:profiles!admissions_doctor_id_fkey(full_name)").eq("status", "en_cours").order("admitted_at");
      if (wards.length) q = q.in("ward_id", wards);
      let b = db.from("beds").select("id", { count: "exact", head: true }).eq("status", "libre");
      if (wards.length) b = b.in("ward_id", wards);
      const [adm, free] = await Promise.all([q.limit(200), b]);
      const rows = adm.data ?? [];
      return {
        stats: [{ label: wards.length ? "Patients de mes unités" : "Patients hospitalisés", value: rows.length, href: "/admissions" }, { label: "Sorties prévues aujourd'hui", value: rows.filter((r) => r.expected_discharge === t).length, tone: "info" }, { label: "Lits libres", value: cnt(free), href: "/lits" }, { label: "Séjours de plus de 10 jours", value: rows.filter((r) => Date.now() - new Date(r.admitted_at).getTime() > 10 * 864e5).length, tone: "warn" }],
        panels: [{ key: "lits", title: wards.length ? "Mes patients, par lit" : "Patients hospitalisés", href: "/lits", empty: "Aucun patient hospitalisé.", rows: rows.map((r) => ({ href: `/admissions/${r.id}`, primary: nm(r.patient as unknown as P), secondary: `${(r.ward as unknown as { name: string } | null)?.name ?? ""} · lit ${(r.bed as unknown as { number: string } | null)?.number ?? "—"}${(r.doctor as unknown as { full_name: string } | null) ? ` · ${(r.doctor as unknown as { full_name: string }).full_name}` : ""}`, meta: `J${Math.max(1, Math.ceil((Date.now() - new Date(r.admitted_at).getTime()) / 864e5))}`, badge: r.expected_discharge === t ? "Sortie prévue" : undefined, tone: r.expected_discharge === t ? "info" : undefined })) }],
        actions: [{ label: "Soins à faire", href: "/soins" }, { label: "Admettre un patient", href: "/admissions/nouvelle" }],
      };
    }
    case "bloc": {
      const s = await db.from("surgeries").select("id, procedure, status, scheduled_at, urgency, theatre:theatres(name), patient:patients(id, first_name, last_name), surgeon:profiles!surgeries_surgeon_id_fkey(full_name)").gte("scheduled_at", dayStart()).lt("scheduled_at", `${t}T23:59:59Z`).neq("status", "annulee").order("scheduled_at");
      const rows = s.data ?? [];
      return {
        stats: [{ label: "Interventions du jour", value: rows.length }, { label: "En cours", value: rows.filter((r) => r.status === "en_cours").length, tone: "info" }, { label: "Terminées", value: rows.filter((r) => r.status === "terminee").length, tone: "ok" }, { label: "Urgences", value: rows.filter((r) => r.urgency && r.urgency !== "programmee").length, tone: "danger" }],
        panels: [{ key: "programme", title: "Programme du jour", href: "/bloc", empty: "Aucune intervention aujourd'hui.", rows: rows.map((r) => ({ href: `/bloc/${r.id}`, primary: nm(r.patient as unknown as P), secondary: `${r.procedure} · ${(r.theatre as unknown as { name: string } | null)?.name ?? "salle à fixer"}`, meta: hm(r.scheduled_at), badge: r.status === "en_cours" ? "En cours" : r.status === "terminee" ? "Terminée" : undefined, tone: r.status === "en_cours" ? "info" : r.status === "terminee" ? "ok" : undefined })) }],
        actions: [{ label: "Programmer une intervention", href: "/bloc?nouveau=1" }, { label: "Liste d'attente", href: "/bloc/attente" }],
      };
    }
    case "laboratoire": {
      const o = await db.from("lab_orders").select("id, status, urgency, created_at, patient:patients(id, first_name, last_name)").in("status", ["demandee", "prelevee", "resultats"]).order("created_at").limit(60);
      const rows = (o.data ?? []).sort((a, b) => Number(b.urgency === "urgent") - Number(a.urgency === "urgent"));
      const lbl: Record<string, string> = { demandee: "À prélever", prelevee: "À analyser", resultats: "À valider" };
      return {
        stats: [{ label: "À prélever", value: rows.filter((r) => r.status === "demandee").length }, { label: "À analyser", value: rows.filter((r) => r.status === "prelevee").length }, { label: "À valider", value: rows.filter((r) => r.status === "resultats").length, tone: "warn" }, { label: "Urgentes", value: rows.filter((r) => r.urgency === "urgent").length, tone: "danger" }],
        panels: [{ key: "demandes", title: "Demandes à traiter (urgentes d'abord)", href: "/labo", empty: "Aucune demande en cours.", rows: rows.map((r) => ({ href: `/labo/${r.id}`, primary: nm(r.patient as unknown as P), secondary: lbl[r.status], meta: `depuis ${since(r.created_at)}`, badge: r.urgency === "urgent" ? "Urgent" : undefined, tone: r.urgency === "urgent" ? "danger" : undefined })) }],
        actions: [{ label: "Réception des prélèvements", href: "/labo/reception" }],
      };
    }
    case "imagerie": {
      const o = await db.from("imaging_orders").select("id, status, urgency, exam_name, created_at, scheduled_at, patient:patients(id, first_name, last_name)").in("status", ["demandee", "planifiee", "realisee"]).order("created_at").limit(60);
      const rows = o.data ?? [];
      const lbl: Record<string, string> = { demandee: "À planifier", planifiee: "À réaliser", realisee: "À interpréter" };
      return {
        stats: [{ label: "À planifier", value: rows.filter((r) => r.status === "demandee").length }, { label: "À réaliser", value: rows.filter((r) => r.status === "planifiee").length }, { label: "À interpréter", value: rows.filter((r) => r.status === "realisee").length, tone: "warn" }, { label: "Urgents", value: rows.filter((r) => r.urgency === "urgente").length, tone: "danger" }],
        panels: [{ key: "examens", title: "Examens à traiter", href: "/imagerie", empty: "Aucun examen en cours.", rows: rows.map((r) => ({ href: `/imagerie/${r.id}`, primary: nm(r.patient as unknown as P), secondary: `${r.exam_name} · ${lbl[r.status]}`, meta: r.scheduled_at ? hm(r.scheduled_at) : `depuis ${since(r.created_at)}`, badge: r.urgency === "urgente" ? "Urgent" : undefined, tone: r.urgency === "urgente" ? "danger" : undefined })) }],
        actions: [{ label: "Planning", href: "/imagerie/planning" }],
      };
    }
    case "pharmacie": {
      const soon = new Date(Date.now() + 60 * 864e5).toISOString().slice(0, 10);
      const [rx, analyse, lots] = await Promise.all([
        db.from("prescriptions").select("id, number, status, created_at, patient:patients(id, first_name, last_name)").in("status", ["a_dispenser", "partielle"]).order("created_at").limit(40),
        db.from("prescriptions").select("id", { count: "exact", head: true }).eq("pharma_status", "a_analyser").neq("status", "annulee"),
        db.from("stock_lots").select("id, lot_number, expiry, quantity, drug:drugs(dci, form, strength)").gt("quantity", 0).lte("expiry", soon).order("expiry").limit(10),
      ]);
      return {
        stats: [{ label: "Ordonnances à servir", value: rx.data?.length ?? 0, href: "/pharmacie" }, { label: "À analyser", value: cnt(analyse), href: "/pharmacie/validation", tone: "warn" }, { label: "Lots périmant sous 60 jours", value: lots.data?.length ?? 0, tone: (lots.data?.length ?? 0) ? "danger" : undefined }],
        panels: [
          { key: "ordonnances", title: "Ordonnances à servir", href: "/pharmacie", empty: "Aucune ordonnance en attente.", rows: (rx.data ?? []).map((r) => ({ href: `/prescriptions/${r.id}`, primary: nm(r.patient as unknown as P), secondary: `Ordonnance n° ${r.number}`, meta: `depuis ${since(r.created_at)}`, badge: r.status === "partielle" ? "Partielle" : undefined, tone: r.status === "partielle" ? "warn" : undefined })) },
          { key: "peremptions", title: "Péremptions proches", href: "/pharmacie/inventaire", empty: "Aucune péremption dans les 60 jours.", rows: (lots.data ?? []).map((l) => { const d = l.drug as unknown as { dci: string; form: string; strength: string | null } | null; return { href: "/pharmacie/inventaire", primary: `${d?.dci ?? ""} ${d?.strength ?? ""}`.trim(), secondary: `Lot ${l.lot_number} · ${l.quantity} unités`, meta: new Date(l.expiry).toLocaleDateString("fr-FR"), tone: "danger" as Tone }; }) },
        ],
        actions: [{ label: "Dispensation journalière", href: "/pharmacie/journaliere" }, { label: "Comptoir", href: "/pharmacie/comptoir" }, { label: "Validation pharmaceutique", href: "/pharmacie/validation" }],
      };
    }
    case "caisse": {
      const [pending, unpaid, session] = await Promise.all([
        db.rpc("unbilled_patients", { p_days: 7 }), // la file ne recalcule que les 7 derniers jours ; la liste complète est sur « À facturer »
        db.from("invoices").select("id, number, patient_amount, paid, issued_at, patient:patients(id, first_name, last_name)").in("status", ["impayee", "partielle"]).gte("issued_at", new Date(Date.now() - 7 * 864e5).toISOString()).order("issued_at", { ascending: false }).limit(15),
        db.from("cash_sessions").select("id, opened_at").eq("cashier_id", staff.id).is("closed_at", null).maybeSingle(),
      ]);
      const p = (pending.data ?? []) as { patient_id: string; full_name: string; file_number: string; items: number; amount: number }[];
      return {
        stats: [{ label: "Patients à facturer (7 j)", value: p.length, href: "/factures/a-facturer?jours=7", tone: p.length ? "warn" : undefined }, { label: "Factures à encaisser (7 j)", value: unpaid.data?.length ?? 0, href: "/factures" }, { label: "Ma caisse", value: session.data ? `ouverte à ${hm(session.data.opened_at)}` : "fermée", href: "/caisse", tone: session.data ? "ok" : "warn" }],
        panels: [
          { key: "afacturer", title: "À facturer (7 derniers jours)", href: "/factures/a-facturer?jours=7", empty: "Rien à facturer sur les 7 derniers jours.", rows: p.slice(0, 12).map((x) => ({ href: `/factures/nouvelle?patient=${x.patient_id}`, primary: x.full_name, secondary: `${x.file_number} · ${x.items} élément(s)`, meta: `${new Intl.NumberFormat("fr-FR").format(Number(x.amount))} FCFA` })) },
          { key: "aencaisser", title: "À encaisser", href: "/factures", empty: "Aucune facture en attente.", rows: (unpaid.data ?? []).map((i) => ({ href: `/factures/${i.id}`, primary: nm(i.patient as unknown as P), secondary: `Facture ${String(i.number).padStart(5, "0")}`, meta: `${new Intl.NumberFormat("fr-FR").format(i.patient_amount - i.paid)} FCFA` })) },
        ],
        actions: [{ label: "Ouvrir la caisse", href: "/caisse" }, { label: "Nouvelle facture", href: "/factures/nouvelle" }],
      };
    }
    case "finances": {
      const [drafts, bank, alerts, recv] = await Promise.all([
        db.from("journal_entries").select("id", { count: "exact", head: true }).eq("status", "brouillon"),
        db.from("bank_lines").select("id", { count: "exact", head: true }).is("matched_at", null),
        db.from("control_alerts").select("id", { count: "exact", head: true }).eq("status", "ouverte"),
        db.from("invoices").select("id, number, payer_amount, issued_at, payer:payers(name)").gt("payer_amount", 0).in("payer_status", ["a_envoyer", "envoyee"]).lt("issued_at", new Date(Date.now() - 60 * 864e5).toISOString()).order("issued_at").limit(10),
      ]);
      return {
        stats: [{ label: "Écritures en brouillon", value: cnt(drafts), href: "/comptabilite/ecritures", tone: cnt(drafts) ? "warn" : undefined }, { label: "Lignes bancaires à rapprocher", value: cnt(bank), href: "/comptabilite/rapprochement" }, { label: "Alertes de contrôle interne", value: cnt(alerts), href: "/controle-interne", tone: cnt(alerts) ? "danger" : undefined }, { label: "Créances organismes > 60 j", value: recv.data?.length ?? 0, href: "/tiers-payant" }],
        panels: [{ key: "creances", title: "Créances des organismes de plus de 60 jours", href: "/tiers-payant", empty: "Aucune créance ancienne.", rows: (recv.data ?? []).map((i) => ({ href: `/factures/${i.id}`, primary: (i.payer as unknown as { name: string } | null)?.name ?? "Organisme", secondary: `Facture ${String(i.number).padStart(5, "0")}`, meta: `${new Intl.NumberFormat("fr-FR").format(i.payer_amount)} FCFA`, tone: "warn" as Tone })) }],
        actions: [{ label: "Saisir une écriture", href: "/comptabilite/ecritures" }, { label: "Prévision de trésorerie", href: "/comptabilite/previsions" }],
      };
    }
    case "rh": {
      const in30 = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
      const [leaves, ends] = await Promise.all([
        db.from("leaves").select("id, kind, start_date, end_date, days, employee:employees(first_name, last_name)").eq("status", "demande").order("start_date").limit(12),
        db.from("employees").select("id, first_name, last_name, contract_end, job_title").eq("status", "actif").not("contract_end", "is", null).lte("contract_end", in30).order("contract_end").limit(12),
      ]);
      return {
        stats: [{ label: "Congés à décider", value: leaves.data?.length ?? 0, href: "/rh/conges", tone: (leaves.data?.length ?? 0) ? "warn" : undefined }, { label: "Contrats échus sous 30 jours", value: ends.data?.length ?? 0, href: "/rh", tone: (ends.data?.length ?? 0) ? "danger" : undefined }],
        panels: [
          { key: "conges", title: "Demandes de congé", href: "/rh/conges", empty: "Aucune demande en attente.", rows: (leaves.data ?? []).map((l) => { const e = l.employee as unknown as P; return { href: "/rh/conges", primary: nm(e), secondary: `${l.kind} · ${l.days} jour(s)`, meta: new Date(l.start_date).toLocaleDateString("fr-FR") }; }) },
          { key: "contrats", title: "Contrats arrivant à échéance", href: "/rh", empty: "Aucune échéance proche.", rows: (ends.data ?? []).map((e) => ({ href: `/rh/${e.id}`, primary: nm(e as unknown as P), secondary: e.job_title ?? "", meta: new Date(e.contract_end!).toLocaleDateString("fr-FR"), tone: "warn" as Tone })) },
        ],
        actions: [{ label: "Planning", href: "/rh/planning" }, { label: "Paie", href: "/rh/paie" }],
      };
    }
    case "direction": {
      const [beds, occ, er, alerts, late] = await Promise.all([
        db.from("beds").select("id", { count: "exact", head: true }),
        db.from("beds").select("id", { count: "exact", head: true }).eq("status", "occupe"),
        db.from("er_visits").select("id", { count: "exact", head: true }).eq("status", "attente"),
        db.from("control_alerts").select("id, detail, detected_at").eq("status", "ouverte").order("detected_at", { ascending: false }).limit(8),
        db.from("complaints").select("id, number, category, due_at").in("status", ["recue", "en_cours"]).lt("due_at", new Date().toISOString()).limit(8),
      ]);
      const total = cnt(beds), used = cnt(occ);
      return {
        stats: [{ label: "Taux d'occupation", value: total ? `${Math.round((100 * used) / total)} %` : "—", href: "/lits" }, { label: "Attente aux urgences", value: cnt(er), href: "/urgences", tone: cnt(er) > 10 ? "danger" : undefined }, { label: "Alertes de contrôle interne", value: alerts.data?.length ?? 0, href: "/controle-interne", tone: (alerts.data?.length ?? 0) ? "warn" : undefined }, { label: "Réclamations hors délai", value: late.data?.length ?? 0, href: "/qualite/reclamations", tone: (late.data?.length ?? 0) ? "danger" : undefined }],
        panels: [
          { key: "alertes", title: "Alertes à examiner", href: "/controle-interne", empty: "Aucune alerte ouverte.", rows: (alerts.data ?? []).map((a) => ({ href: "/controle-interne", primary: a.detail, meta: new Date(a.detected_at).toLocaleDateString("fr-FR"), tone: "warn" as Tone })) },
          { key: "reclamations", title: "Réclamations hors délai", href: "/qualite/reclamations", empty: "Aucune réclamation en retard.", rows: (late.data ?? []).map((c) => ({ href: `/qualite/reclamations/${c.id}`, primary: `Réclamation n° ${c.number}`, secondary: c.category, meta: new Date(c.due_at).toLocaleDateString("fr-FR"), tone: "danger" as Tone })) },
        ],
        actions: [{ label: "Tableaux de bord", href: "/tableaux-de-bord" }, { label: "Validations", href: "/validations" }],
      };
    }
    case "administration": {
      const { data: rep } = await db.rpc("scope_report", { p_days: 14 });
      const r = (rep ?? []) as { full_name: string; wards: number; out_of_scope: number; department: string | null }[];
      return {
        stats: [{ label: "Soignants sans rattachement", value: r.filter((x) => !x.wards && !x.department).length, href: "/parametres/cloisonnement", tone: "warn" }, { label: "Accès hors périmètre (14 j)", value: r.reduce((s, x) => s + Number(x.out_of_scope), 0), href: "/parametres/cloisonnement", tone: "danger" }],
        panels: [{ key: "hors", title: "Accès hors périmètre par agent (14 jours)", href: "/parametres/cloisonnement", empty: "Aucun accès hors périmètre.", rows: r.filter((x) => Number(x.out_of_scope) > 0).slice(0, 10).map((x) => ({ href: "/parametres/cloisonnement", primary: x.full_name, secondary: x.department ?? "sans service", meta: `${x.out_of_scope} accès`, tone: "warn" as Tone })) }],
        actions: [{ label: "Cloisonnement", href: "/parametres/cloisonnement" }, { label: "Utilisateurs", href: "/parametres/utilisateurs" }],
      };
    }
    default: {
      const n = await db.from("notifications").select("id, title, created_at, link").is("read_at", null).order("created_at", { ascending: false }).limit(10);
      return { stats: [{ label: "Notifications non lues", value: n.data?.length ?? 0, href: "/notifications" }], panels: [{ key: "notifs", title: "À traiter", href: "/notifications", empty: "Rien de nouveau.", rows: (n.data ?? []).map((x) => ({ href: x.link ?? "/notifications", primary: x.title, meta: hm(x.created_at) })) }], actions: [{ label: "Écrire à un collègue", href: "/communication/messages" }] };
    }
  }
}
