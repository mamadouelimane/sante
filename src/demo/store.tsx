"use client";
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import { ACTS, DRUGS, LAB_TESTS, SERVICES, STAFF, doctorsOf, fullName, int, makePatient, pick, rng, type Drug, type Patient, type ServiceId } from "./data";

/* ---------------------------------------------------------------- types */
export type Role = "direction" | "medecin" | "infirmier" | "accueil" | "labo" | "pharmacie" | "caisse" | "ministere";
export const ROLES: { id: Role; label: string; who: string }[] = [
  { id: "direction", label: "Direction", who: "Mme Aïssatou SOW, directrice" },
  { id: "medecin", label: "Médecin", who: "Dr Cheikh FALL, médecine interne" },
  { id: "infirmier", label: "Infirmier·ère", who: "Khady DIOUF, infirmière major" },
  { id: "accueil", label: "Accueil", who: "Moussa NDIAYE, bureau des entrées" },
  { id: "labo", label: "Laboratoire", who: "Dr Awa SECK, biologiste" },
  { id: "pharmacie", label: "Pharmacie", who: "Dr Lamine CISSÉ, pharmacien" },
  { id: "caisse", label: "Caisse", who: "Fatou BA, caissière" },
  { id: "ministere", label: "Ministère", who: "Direction des établissements de santé" },
];

export type Visit = { id: string; patientId: string; service: ServiceId; doctor: string; ago: number; type: "Consultation" | "Urgence" | "Hospitalisation"; status: "En attente" | "En cours" | "Terminée"; reason: string; diagnosis?: string; icd?: string; notes?: string; vitals?: Record<string, string> };
export type ErCase = { id: string; patientId: string; ago: number; triage: 1 | 2 | 3 | 4 | 5; complaint: string; status: "Attente" | "En soins" | "Observation" | "Orienté"; box?: string; orientation?: string };
export type Bed = { id: string; service: ServiceId; room: string; number: number; status: "Libre" | "Occupé" | "Nettoyage" | "Bloqué"; patientId?: string; days?: number; dischargeToday?: boolean };
export type Appointment = { id: string; patientId: string; time: string; service: ServiceId; doctor: string; status: "Prévu" | "Arrivé" | "Vu" | "Absent"; reason: string; channel: "Téléphone" | "En ligne" | "Guichet" | "WhatsApp" };
export type LabOrder = { id: string; patientId: string; tests: string[]; status: "Demandé" | "Prélevé" | "En analyse" | "Validé"; ago: number; by: string; urgent: boolean; results: Record<string, Record<string, number>>; critical?: string };
export type RxLine = { drug: string; dose: string; freq: string; days: number; qty: number };
export type Prescription = { id: string; patientId: string; lines: RxLine[]; status: "À dispenser" | "Dispensée" | "Partielle"; by: string; ago: number; service: ServiceId };
export type InvLine = { label: string; qty: number; price: number };
export type Invoice = { id: string; number: number; patientId: string; lines: InvLine[]; total: number; covered: number; due: number; paid: number; status: "À payer" | "Payée" | "Partielle" | "Prise en charge totale"; method?: string; payer: string; ago: number };
export type Claim = { id: string; invoiceId: string; patientId: string; payer: string; amount: number; status: "À envoyer" | "Envoyée" | "Acceptée" | "Rejetée" | "Payée"; reason?: string; ago: number };
export type Surgery = { id: string; room: string; start: number; duration: number; patientId: string; procedure: string; surgeon: string; status: "Programmée" | "En cours" | "Terminée"; checklist: boolean[] };
export type Labour = { id: string; patientId: string; weeks: number; parity: string; admitted: number; status: "Travail" | "Accouchée" | "Césarienne"; dilation: number[]; fhr: number[]; baby?: string };
export type Msg = { id: string; ago: number; system: string; resource: string; summary: string; status: "Envoyé" | "En attente" | "Reçu"; dir: "out" | "in" };
export type Toast = { id: number; text: string; tone: "ok" | "warn" | "danger" };

type State = {
  role: Role; online: boolean; seq: number;
  patients: Patient[]; visits: Visit[]; er: ErCase[]; beds: Bed[]; appointments: Appointment[];
  labs: LabOrder[]; rx: Prescription[]; invoices: Invoice[]; claims: Claim[]; surgeries: Surgery[];
  labour: Labour[]; stock: Drug[]; messages: Msg[]; toasts: Toast[];
};

/* ---------------------------------------------------------------- seed */
const COMPLAINTS = ["Fièvre et frissons depuis 3 jours", "Douleur thoracique", "Détresse respiratoire", "Traumatisme (accident de moto)", "Douleur abdominale aiguë", "Crise convulsive", "Vomissements et diarrhée", "Céphalées intenses", "Malaise et vertiges", "Plaie de la main", "Brûlure du bras", "Hypertension sévère"];
const REASONS = ["Suivi hypertension", "Contrôle diabète", "Fièvre", "Toux persistante", "Douleurs articulaires", "Consultation prénatale", "Suivi post-opératoire", "Bilan de santé", "Résultats d'analyses", "Douleurs abdominales"];
const DIAGS: [string, string][] = [["Paludisme simple", "1F40"], ["Hypertension essentielle", "BA00"], ["Diabète de type 2", "5A11"], ["Pneumopathie", "CA40"], ["Gastro-entérite", "1A40"], ["Infection urinaire", "GC08"], ["Anémie", "3A9Z"], ["Drépanocytose — crise", "3A51"]];
const PROCS = ["Appendicectomie", "Césarienne", "Cure de hernie inguinale", "Cholécystectomie", "Ostéosynthèse du fémur", "Thyroïdectomie", "Prostatectomie", "Laparotomie exploratrice"];

function seed(): State {
  const r = rng(42);
  const patients = Array.from({ length: 220 }, (_, i) => makePatient(i + 1, r));
  // une patiente « fil rouge » pour la visite guidée
  patients[0] = { ...patients[0], firstName: "Aminata", lastName: "Diop", sex: "F", age: 34, birth: "1992-03-14", coverage: "CSU", payer: "Mutuelle de santé de Pikine", coverageRate: 80, allergies: ["Pénicilline"], conditions: ["Drépanocytose"], quartier: "Pikine", region: "Dakar", blood: "O+", nin: "2 145 1992 04512", phone: "77 512 34 18" };
  const adults = patients.filter((p) => p.age >= 15);

  const beds: Bed[] = [];
  let pi = 1;
  for (const s of SERVICES) {
    for (let b = 1; b <= s.beds; b++) {
      const x = r();
      const status: Bed["status"] = x < 0.78 ? "Occupé" : x < 0.86 ? "Nettoyage" : x < 0.9 ? "Bloqué" : "Libre";
      const occupied = status === "Occupé";
      beds.push({ id: `${s.id}-${b}`, service: s.id, room: `${s.id === "rea" ? "R" : "Ch."} ${Math.ceil(b / (s.id === "rea" ? 1 : 4))}`, number: b, status, patientId: occupied ? patients[(pi++ % 200) + 10].id : undefined, days: occupied ? int(1, 14, r) : undefined, dischargeToday: occupied && r() < 0.12 });
    }
  }

  const er: ErCase[] = Array.from({ length: 16 }, (_, i) => ({
    id: `er${i}`, patientId: patients[i + 2].id, ago: int(5, 240, r), triage: pick([1, 2, 2, 3, 3, 3, 4, 4, 5] as const, r),
    complaint: pick(COMPLAINTS, r), status: pick(["Attente", "Attente", "En soins", "En soins", "Observation", "Orienté"] as const, r), box: `Box ${int(1, 12, r)}`,
  }));

  const visits: Visit[] = Array.from({ length: 60 }, (_, i) => {
    const s = pick(SERVICES, r).id;
    const [diagnosis, icd] = pick(DIAGS, r);
    const done = r() < 0.6;
    return { id: `v${i}`, patientId: pick(adults, r).id, service: s, doctor: (pick(doctorsOf(s), r) ?? STAFF[0]).name, ago: int(10, 60 * 24 * 90, r), type: pick(["Consultation", "Consultation", "Hospitalisation", "Urgence"] as const, r), status: done ? "Terminée" : pick(["En attente", "En cours"] as const, r), reason: pick(REASONS, r), diagnosis: done ? diagnosis : undefined, icd: done ? icd : undefined, vitals: { TA: `${int(110, 165, r)}/${int(65, 100, r)}`, "T°": `${(36.4 + r() * 3).toFixed(1)}`, Pouls: `${int(62, 118, r)}`, SpO2: `${int(91, 99, r)}` } };
  });
  // historique de la patiente fil rouge
  visits.unshift(
    { id: "vA1", patientId: "p1", service: "med", doctor: "Dr Cheikh Fall", ago: 60 * 24 * 41, type: "Consultation", status: "Terminée", reason: "Douleurs osseuses", diagnosis: "Drépanocytose — crise vaso-occlusive", icd: "3A51", vitals: { TA: "118/72", "T°": "37.9", Pouls: "96", SpO2: "96" } },
    { id: "vA2", patientId: "p1", service: "med", doctor: "Dr Cheikh Fall", ago: 60 * 24 * 12, type: "Consultation", status: "Terminée", reason: "Contrôle", diagnosis: "Drépanocytose — suivi", icd: "3A51", vitals: { TA: "116/70", "T°": "36.8", Pouls: "82", SpO2: "98" } },
  );

  const times = ["08:00", "08:20", "08:40", "09:00", "09:20", "09:40", "10:00", "10:20", "10:40", "11:00", "11:20", "11:40", "14:00", "14:20", "14:40", "15:00", "15:20", "15:40"];
  const appointments: Appointment[] = times.flatMap((t, i) => [0, 1].map((k) => {
    const s = (k === 0 ? "med" : pick(["card", "ped", "gyn"] as const, r)) as ServiceId;
    return { id: `a${i}-${k}`, patientId: pick(patients, r).id, time: t, service: s, doctor: (doctorsOf(s)[0] ?? STAFF[0]).name, status: i < 6 ? pick(["Vu", "Vu", "Absent"] as const, r) : i < 9 ? pick(["Arrivé", "Vu"] as const, r) : "Prévu", reason: pick(REASONS, r), channel: pick(["Téléphone", "En ligne", "Guichet", "WhatsApp"] as const, r) };
  }));
  appointments[18] = { ...appointments[18], patientId: "p1", time: "10:20", service: "med", doctor: "Dr Cheikh Fall", status: "Arrivé", reason: "Fièvre et douleurs depuis 2 jours", channel: "WhatsApp" };

  const labs: LabOrder[] = Array.from({ length: 22 }, (_, i) => {
    const tests = [pick(LAB_TESTS, r).code, ...(r() < 0.5 ? [pick(LAB_TESTS, r).code] : [])].filter((v, j, a) => a.indexOf(v) === j);
    const status = pick(["Demandé", "Prélevé", "En analyse", "Validé", "Validé"] as const, r);
    const results: LabOrder["results"] = {};
    if (status === "Validé") for (const c of tests) { const t = LAB_TESTS.find((x) => x.code === c)!; results[c] = Object.fromEntries(t.params.map((p) => [p.name, +(((p.min ?? 0) + ((p.max ?? 10) - (p.min ?? 0)) * (0.3 + r() * 1.1))).toFixed(1)])); }
    return { id: `L${2400 + i}`, patientId: pick(patients, r).id, tests, status, ago: int(10, 600, r), by: pick(STAFF.filter((s) => s.role === "Médecin"), r).name, urgent: r() < 0.25, results };
  });
  labs.push({ id: "L2390", patientId: "p1", tests: ["NFS", "CREA"], status: "Validé", ago: 60 * 24 * 12, by: "Dr Cheikh Fall", urgent: false, results: { NFS: { Hémoglobine: 8.4, "Globules blancs": 11.2, Plaquettes: 410 }, CREA: { Créatinine: 9.1 } } });
  labs[2] = { ...labs[2], status: "Validé", tests: ["K"], results: { K: { Potassium: 6.8 } }, critical: "Potassium 6,8 mmol/L", urgent: true };

  const rx: Prescription[] = Array.from({ length: 14 }, (_, i) => ({
    id: `RX${700 + i}`, patientId: pick(patients, r).id, by: pick(STAFF.filter((s) => s.role === "Médecin"), r).name, ago: int(5, 300, r), service: pick(SERVICES, r).id,
    status: pick(["À dispenser", "À dispenser", "Dispensée", "Partielle"] as const, r),
    lines: [pick(DRUGS, r), pick(DRUGS, r)].map((d) => ({ drug: d.code, dose: "1", freq: pick(["matin et soir", "3 fois par jour", "le matin"], r), days: pick([3, 5, 7, 30], r), qty: int(6, 60, r) })),
  }));
  rx.push({ id: "RX690", patientId: "p1", by: "Dr Cheikh Fall", ago: 60 * 24 * 12, service: "med", status: "Dispensée", lines: [{ drug: "PARA", dose: "1", freq: "si douleur", days: 30, qty: 30 }] });

  const invoices: Invoice[] = [];
  const claims: Claim[] = [];
  for (let i = 0; i < 40; i++) {
    const p = pick(patients, r);
    const lines = [pick(ACTS, r), ...(r() < 0.5 ? [pick(ACTS, r)] : [])].map((a) => ({ label: a.label, qty: 1, price: a.price }));
    const total = lines.reduce((s, l) => s + l.qty * l.price, 0);
    const covered = Math.round((total * p.coverageRate) / 100);
    const due = total - covered;
    const paid = due === 0 ? 0 : r() < 0.75 ? due : r() < 0.5 ? Math.round(due / 2) : 0;
    const inv: Invoice = { id: `F${i}`, number: 26000 + i, patientId: p.id, lines, total, covered, due, paid, payer: p.payer, ago: int(10, 60 * 24 * 20, r), method: paid ? pick(["Espèces", "Wave", "Orange Money", "Wave", "Carte bancaire"], r) : undefined, status: due === 0 ? "Prise en charge totale" : paid >= due ? "Payée" : paid > 0 ? "Partielle" : "À payer" };
    invoices.push(inv);
    if (covered > 0) claims.push({ id: `C${i}`, invoiceId: inv.id, patientId: p.id, payer: p.payer, amount: covered, ago: inv.ago, status: pick(["À envoyer", "Envoyée", "Envoyée", "Acceptée", "Payée", "Rejetée"] as const, r), reason: undefined });
  }
  claims.forEach((c) => { if (c.status === "Rejetée") c.reason = pick(["Droits expirés à la date des soins", "Acte non couvert par le contrat", "Ordonnance manquante", "Doublon de facturation"], r); });

  const surgeries: Surgery[] = Array.from({ length: 11 }, (_, i) => ({
    id: `B${i}`, room: `Salle ${(i % 4) + 1}`, start: 8 + (i < 4 ? 0 : i < 8 ? 3 : 6) + (i % 2) * 0.5, duration: pick([1, 1.5, 2, 2.5], r), patientId: pick(adults, r).id,
    procedure: pick(PROCS, r), surgeon: pick(doctorsOf("chir").concat(doctorsOf("gyn")), r).name, status: i < 4 ? "Terminée" : i < 7 ? "En cours" : "Programmée", checklist: i < 4 ? [true, true, true] : i < 7 ? [true, true, false] : [false, false, false],
  }));

  const women = patients.filter((p) => p.sex === "F" && p.age >= 18 && p.age <= 40);
  const labour: Labour[] = Array.from({ length: 6 }, (_, i) => ({ id: `T${i}`, patientId: women[i + 3].id, weeks: int(37, 41, r), parity: pick(["G1P0", "G2P1", "G3P2", "G5P4"], r), admitted: int(1, 9, r), status: i < 4 ? "Travail" : i === 4 ? "Accouchée" : "Césarienne", dilation: Array.from({ length: int(3, 7, r) }, (_, k) => Math.min(10, 4 + k * pick([1, 1, 1.5, 0.5], r))), fhr: Array.from({ length: 7 }, () => int(118, 156, r)), baby: i >= 4 ? `${pick(["Fille", "Garçon"], r)}, ${(2.6 + r()).toFixed(2)} kg, Apgar 9/10` : undefined }));
  labour[1].dilation = [4, 4.5, 5, 5, 5.5, 5.5]; // dystocie : la courbe passe sous la ligne d'alerte

  const SYSTEMS = ["DPI national", "DHIS2", "SEN-CSU", "IPM", "SEN-PNA", "Wave", "Orange Money"];
  const messages: Msg[] = Array.from({ length: 24 }, (_, i) => {
    const system = pick(SYSTEMS, r);
    const map: Record<string, [string, string]> = { "DPI national": ["Encounter", "Résumé de passage envoyé"], DHIS2: ["dataValueSet", "Indicateurs hebdomadaires transmis"], "SEN-CSU": ["Claim", "Facture tiers payant transmise"], IPM: ["CoverageEligibilityRequest", "Vérification des droits"], "SEN-PNA": ["SupplyRequest", "Commande de réapprovisionnement"], Wave: ["PaymentNotice", "Paiement reçu"], "Orange Money": ["PaymentNotice", "Paiement reçu"] };
    return { id: `m${i}`, ago: i * 7 + int(1, 6, r), system, resource: map[system][0], summary: map[system][1], status: "Envoyé", dir: system === "Wave" || system === "Orange Money" ? "in" : "out" };
  });

  return { role: "direction", online: true, seq: 1000, patients, visits, er, beds, appointments, labs, rx, invoices, claims, surgeries, labour, stock: DRUGS.map((d) => ({ ...d })), messages, toasts: [] };
}

/* ---------------------------------------------------------------- contexte */
type Ctx = State & {
  patient: (id: string) => Patient | undefined;
  setRole: (r: Role) => void;
  toast: (text: string, tone?: Toast["tone"]) => void;
  dismiss: (id: number) => void;
  setOnline: (v: boolean) => void;
  reset: () => void;
  addPatient: (p: Omit<Patient, "id" | "ipp">) => Patient;
  checkRights: (id: string) => { ok: boolean; text: string };
  arriveAppointment: (id: string) => void;
  admit: (patientId: string, service: ServiceId) => Bed | undefined;
  discharge: (bedId: string) => void;
  setBed: (bedId: string, status: Bed["status"]) => void;
  erAdd: (patientId: string, triage: ErCase["triage"], complaint: string) => void;
  erMove: (id: string, status: ErCase["status"], orientation?: string) => void;
  saveConsult: (v: Omit<Visit, "id" | "ago">) => Visit;
  prescribe: (patientId: string, lines: RxLine[], service: ServiceId) => Prescription;
  orderLab: (patientId: string, tests: string[], urgent: boolean) => LabOrder;
  labAdvance: (id: string) => void;
  labValidate: (id: string, results: LabOrder["results"]) => void;
  dispense: (id: string) => void;
  createInvoice: (patientId: string, lines: InvLine[]) => Invoice;
  pay: (invoiceId: string, method: string) => void;
  claimSend: (id: string) => void;
  claimFix: (id: string) => void;
  surgeryCheck: (id: string, idx: number) => void;
  surgeryStatus: (id: string, status: Surgery["status"]) => void;
  partoAdd: (id: string, dilation: number, fhr: number) => void;
  partoDeliver: (id: string, baby: string, cesarean: boolean) => void;
  restock: (code: string, qty: number) => void;
  dhis2Send: () => void;
  sync: () => void;
};

const DemoCtx = createContext<Ctx | null>(null);
export const useDemo = () => {
  const c = useContext(DemoCtx);
  if (!c) throw new Error("useDemo hors du DemoProvider");
  return c;
};

export function DemoProvider({ children }: { children: ReactNode }) {
  const [s, setS] = useState<State>(seed);
  const ref = useRef(s);
  ref.current = s;
  const cur = useCallback(() => ref.current, []);

  const up = useCallback((f: (d: State) => Partial<State>) => setS((d) => ({ ...d, ...f(d) })), []);
  const msg = useCallback((d: State, system: string, resource: string, summary: string, dir: Msg["dir"] = "out"): Msg[] =>
    [{ id: `m${d.seq}-${d.messages.length}`, ago: 0, system, resource, summary, dir, status: d.online ? (dir === "in" ? "Reçu" : "Envoyé") : "En attente" }, ...d.messages], []);
  const toast = useCallback((text: string, tone: Toast["tone"] = "ok") => {
    const id = Math.floor(Math.random() * 1e9);
    setS((d) => ({ ...d, toasts: [...d.toasts, { id, text, tone }] }));
    setTimeout(() => setS((d) => ({ ...d, toasts: d.toasts.filter((t) => t.id !== id) })), 4200);
  }, []);

  const api = useMemo<Omit<Ctx, keyof State>>(() => ({
    patient: () => undefined,
    setRole: (role) => up(() => ({ role })),
    toast,
    dismiss: (id) => up((d) => ({ toasts: d.toasts.filter((t) => t.id !== id) })),
    setOnline: (online) => { up(() => ({ online })); toast(online ? "Connexion rétablie : synchronisation en cours" : "Mode hors ligne : le service continue, les envois sont mis en file d'attente", online ? "ok" : "warn"); if (online) setTimeout(() => up((d) => ({ messages: d.messages.map((m) => (m.status === "En attente" ? { ...m, status: "Envoyé" } : m)) })), 1200); },
    reset: () => { setS(seed()); toast("Démonstration réinitialisée"); },
    sync: () => up((d) => ({ messages: d.messages.map((m) => (m.status === "En attente" ? { ...m, status: "Envoyé" } : m)) })),
    addPatient: (p) => {
      const d = cur();
      const n = d.seq + 1;
      const created = { ...p, id: `p${n}`, ipp: `P26-${String(30000 + n).padStart(5, "0")}` } as Patient;
      up((x) => ({ seq: Math.max(x.seq, n), patients: [created, ...x.patients], messages: msg(x, "DPI national", "Patient", `Création de l'identité ${created.ipp}`) }));
      return created;
    },
    checkRights: (id) => {
      const p = cur().patients.find((x) => x.id === id);
      if (!p) return { ok: false, text: "Patient introuvable" };
      const ok = p.coverage !== "Sans couverture";
      const sys = p.coverage === "IPM" ? "IPM" : p.coverage === "Assurance privée" ? "Assureur" : "SEN-CSU";
      up((x) => ({ messages: msg(x, sys, "CoverageEligibilityRequest", `Vérification des droits de ${fullName(p)}`) }));
      return { ok, text: ok ? `Droits ouverts — ${p.payer}, prise en charge ${p.coverageRate} %` : "Aucune couverture trouvée : proposer l'adhésion à une mutuelle CSU" };
    },
    arriveAppointment: (id) => up((d) => ({ appointments: d.appointments.map((a) => (a.id === id ? { ...a, status: "Arrivé" } : a)) })),
    admit: (patientId, service) => {
      const d = cur();
      const free = d.beds.find((b) => b.service === service && b.status === "Libre");
      const p = d.patients.find((x) => x.id === patientId);
      if (!free || !p) return undefined;
      const bed: Bed = { ...free, status: "Occupé", patientId, days: 0 };
      up((x) => ({ beds: x.beds.map((b) => (b.id === free.id ? bed : b)), visits: [{ id: `v${x.seq}`, patientId, service, doctor: doctorsOf(service)[0]?.name ?? "", ago: 0, type: "Hospitalisation", status: "En cours", reason: "Admission" }, ...x.visits], seq: x.seq + 1, messages: msg(x, "DPI national", "Encounter", `Admission de ${fullName(p)} — ${SERVICES.find((y) => y.id === service)?.name}`) }));
      return bed;
    },
    discharge: (bedId) => up((d) => ({ beds: d.beds.map((b) => (b.id === bedId ? { ...b, status: "Nettoyage", patientId: undefined, days: undefined, dischargeToday: false } : b)), messages: msg(d, "DPI national", "Encounter", "Sortie et compte rendu d'hospitalisation") })),
    setBed: (bedId, status) => up((d) => ({ beds: d.beds.map((b) => (b.id === bedId ? { ...b, status } : b)) })),
    erAdd: (patientId, triage, complaint) => up((d) => ({ er: [{ id: `er${d.seq}`, patientId, ago: 0, triage, complaint, status: "Attente", box: undefined }, ...d.er], seq: d.seq + 1 })),
    erMove: (id, status, orientation) => up((d) => ({ er: d.er.map((e) => (e.id === id ? { ...e, status, orientation: orientation ?? e.orientation, box: status === "En soins" && !e.box ? `Box ${(d.seq % 12) + 1}` : e.box } : e)), seq: d.seq + 1 })),
    saveConsult: (v) => {
      const d = cur();
      const created: Visit = { ...v, id: `v${d.seq}-${d.visits.length}`, ago: 0 };
      const p = d.patients.find((x) => x.id === v.patientId);
      up((x) => ({ seq: x.seq + 1, visits: [created, ...x.visits], appointments: x.appointments.map((a) => (a.patientId === v.patientId && a.status === "Arrivé" ? { ...a, status: "Vu" } : a)), messages: msg(x, "DPI national", "Encounter", `Consultation de ${p ? fullName(p) : ""} — ${v.diagnosis ?? ""}`) }));
      return created;
    },
    prescribe: (patientId, lines, service) => {
      const d = cur();
      const created: Prescription = { id: `RX${d.seq}`, patientId, lines, status: "À dispenser", by: "Dr Cheikh Fall", ago: 0, service };
      up((x) => ({ seq: x.seq + 1, rx: [created, ...x.rx], messages: msg(x, "DPI national", "MedicationRequest", `Ordonnance ${created.id} (${lines.length} ligne(s))`) }));
      return created;
    },
    orderLab: (patientId, tests, urgent) => {
      const d = cur();
      const created: LabOrder = { id: `L${d.seq}`, patientId, tests, status: "Demandé", ago: 0, by: "Dr Cheikh Fall", urgent, results: {} };
      up((x) => ({ seq: x.seq + 1, labs: [created, ...x.labs] }));
      return created;
    },
    labAdvance: (id) => up((d) => ({ labs: d.labs.map((l) => (l.id === id ? { ...l, status: l.status === "Demandé" ? "Prélevé" : l.status === "Prélevé" ? "En analyse" : l.status } : l)) })),
    labValidate: (id, results) => up((d) => {
      let critical: string | undefined;
      for (const [code, vals] of Object.entries(results)) {
        const t = LAB_TESTS.find((x) => x.code === code);
        for (const p of t?.params ?? []) { const v = vals[p.name]; if (v === undefined) continue; if ((p.max !== undefined && v > p.max * 1.4 && p.max > 0) || (p.min !== undefined && v < p.min * 0.7) || (p.max === 0 && v > 0)) critical = `${p.name} ${String(v).replace(".", ",")} ${p.unit}`; }
      }
      const l = d.labs.find((x) => x.id === id)!;
      const p = d.patients.find((x) => x.id === l.patientId);
      return { labs: d.labs.map((x) => (x.id === id ? { ...x, status: "Validé", results, critical } : x)), messages: msg(d, "DPI national", "DiagnosticReport", `Résultats ${l.tests.join(", ")} de ${p ? fullName(p) : ""}`) };
    }),
    dispense: (id) => up((d) => {
      const rx = d.rx.find((x) => x.id === id)!;
      const stock = d.stock.map((s) => { const line = rx.lines.find((l) => l.drug === s.code); return line ? { ...s, stock: Math.max(0, s.stock - line.qty) } : s; });
      return { rx: d.rx.map((x) => (x.id === id ? { ...x, status: "Dispensée" } : x)), stock, messages: msg(d, "DPI national", "MedicationDispense", `Dispensation de l'ordonnance ${id}`) };
    }),
    createInvoice: (patientId, lines) => {
      const d = cur();
      const p = d.patients.find((x) => x.id === patientId)!;
      const total = lines.reduce((t, l) => t + l.qty * l.price, 0);
      const covered = Math.round((total * p.coverageRate) / 100);
      const due = total - covered;
      const created: Invoice = { id: `F${d.seq}`, number: 26100 + d.seq, patientId, lines, total, covered, due, paid: 0, payer: p.payer, ago: 0, status: due === 0 ? "Prise en charge totale" : "À payer" };
      up((x) => ({ seq: x.seq + 1, invoices: [created, ...x.invoices], claims: covered > 0 ? [{ id: `C${x.seq}`, invoiceId: created.id, patientId, payer: p.payer, amount: covered, status: "À envoyer" as const, ago: 0 }, ...x.claims] : x.claims }));
      return created;
    },
    pay: (invoiceId, method) => up((d) => {
      const inv = d.invoices.find((x) => x.id === invoiceId)!;
      const system = method === "Wave" || method === "Orange Money" ? method : null;
      return { invoices: d.invoices.map((x) => (x.id === invoiceId ? { ...x, paid: x.due, status: "Payée", method } : x)), messages: system ? msg(d, system, "PaymentNotice", `Paiement de ${inv.due.toLocaleString("fr-FR")} FCFA — facture ${inv.number}`, "in") : d.messages };
    }),
    claimSend: (id) => up((d) => { const c = d.claims.find((x) => x.id === id)!; return { claims: d.claims.map((x) => (x.id === id ? { ...x, status: "Envoyée" } : x)), messages: msg(d, c.payer.startsWith("IPM") ? "IPM" : "SEN-CSU", "Claim", `Demande de remboursement de ${c.amount.toLocaleString("fr-FR")} FCFA`) }; }),
    claimFix: (id) => up((d) => ({ claims: d.claims.map((x) => (x.id === id ? { ...x, status: "Envoyée", reason: undefined } : x)), messages: msg(d, "SEN-CSU", "Claim", "Facture corrigée et renvoyée") })),
    surgeryCheck: (id, idx) => up((d) => ({ surgeries: d.surgeries.map((x) => (x.id === id ? { ...x, checklist: x.checklist.map((c, i) => (i === idx ? !c : c)) } : x)) })),
    surgeryStatus: (id, status) => up((d) => ({ surgeries: d.surgeries.map((x) => (x.id === id ? { ...x, status } : x)) })),
    partoAdd: (id, dilation, fhr) => up((d) => ({ labour: d.labour.map((x) => (x.id === id ? { ...x, dilation: [...x.dilation, dilation], fhr: [...x.fhr, fhr] } : x)) })),
    partoDeliver: (id, baby, cesarean) => up((d) => ({ labour: d.labour.map((x) => (x.id === id ? { ...x, status: cesarean ? "Césarienne" : "Accouchée", baby } : x)), messages: msg(d, "DHIS2", "dataValue", "Naissance déclarée (état civil et indicateurs SMNI)") })),
    restock: (code, qty) => up((d) => ({ stock: d.stock.map((x) => (x.code === code ? { ...x, stock: x.stock + qty } : x)), messages: msg(d, "SEN-PNA", "SupplyRequest", `Commande de ${qty} unités — ${d.stock.find((x) => x.code === code)?.name}`) })),
    dhis2Send: () => up((d) => ({ messages: msg(d, "DHIS2", "dataValueSet", "Rapport mensuel d'activité hospitalière (412 indicateurs)") })),
  }), [up, msg, toast, cur]);

  const value = useMemo<Ctx>(() => ({ ...s, ...api, patient: (id: string) => s.patients.find((p) => p.id === id) }), [s, api]);
  return <DemoCtx.Provider value={value}>{children}</DemoCtx.Provider>;
}

export const fcfa = (n: number) => `${Math.round(n).toLocaleString("fr-FR").replace(/ | /g, " ")} FCFA`;
export const ago = (min: number) => (min < 1 ? "à l'instant" : min < 60 ? `il y a ${min} min` : min < 60 * 24 ? `il y a ${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")}` : `il y a ${Math.floor(min / 1440)} j`);
export { fullName };
