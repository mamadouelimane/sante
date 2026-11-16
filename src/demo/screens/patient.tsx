"use client";
import { Bracelet, DemandesLits, Nettoyage, PreAdmissions, PrevisionsLits } from "./deep7";
import { IdDoublons, IdQualite, RdvSemaine, RdvStats } from "./deep6";
import Link from "next/link";
import { useMemo, useState } from "react";
import { QUARTIERS, REGIONS, SERVICES, fullName, type Coverage, type Patient, type ServiceId } from "../data";
import { ModuleHead } from "../shell";
import { useDemo, type Bed } from "../store";
import { Avatar, Badge, Btn, Drawer, Field, Input, KV, Kpi, Modal, Panel, Select, Status, Table, Tabs, cx } from "../ui";
import { PatientBanner, PatientPicker } from "./common";
import { AttenteStats, Borne } from "./deep4";

/* ================================================================ Identité */
function IdentiteMain() {
  const { patients, addPatient, toast } = useDemo();
  const [open, setOpen] = useState(false);
  const [sel, setSel] = useState<Patient | null>(null);
  const [f, setF] = useState({ firstName: "", lastName: "", sex: "F", birth: "", phone: "", quartier: "Médina", coverage: "CSU" as Coverage, nin: "" });
  const dups = useMemo(() => f.lastName.length > 1 && f.firstName.length > 1 ? patients.filter((p) => p.lastName.toLowerCase() === f.lastName.toLowerCase() && p.firstName.toLowerCase().startsWith(f.firstName.toLowerCase().slice(0, 3))).slice(0, 3) : [], [f, patients]);
  const create = () => {
    const age = f.birth ? 2026 - Number(f.birth.slice(0, 4)) : 30;
    const rate = f.coverage === "CSU" || f.coverage === "IPM" ? 80 : f.coverage === "Assurance privée" ? 90 : f.coverage === "Sans couverture" ? 0 : 100;
    const p = addPatient({ firstName: f.firstName, lastName: f.lastName, sex: f.sex as "F" | "M", birth: f.birth || "1996-01-01", age, phone: f.phone, quartier: f.quartier, region: "Dakar", coverage: f.coverage, payer: f.coverage === "CSU" ? "Mutuelle de Grand Yoff" : f.coverage === "IPM" ? "IPM Transports Dakar" : f.coverage === "Sans couverture" ? "Patient" : "Assureur Atlantique Santé", coverageRate: rate, allergies: [], conditions: [], blood: "O+", nin: f.nin || undefined });
    toast(`Patient créé : ${p.ipp}. Identité transmise au DPI national.`);
    setOpen(false); setSel(p);
    setF({ firstName: "", lastName: "", sex: "F", birth: "", phone: "", quartier: "Médina", coverage: "CSU", nin: "" });
  };
  const withNin = patients.filter((p) => p.nin).length;
  return (
    <>
      <div className="mb-4 flex justify-end"><Btn onClick={() => setOpen(true)}>+ Nouveau patient</Btn></div>
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi label="Patients enregistrés" value={patients.length.toLocaleString("fr-FR")} hint="dans cet établissement" />
        <Kpi label="Rattachés au NIN" value={`${Math.round((withNin / patients.length) * 100)} %`} hint="numéro d'identification national" tone="ok" />
        <Kpi label="Doublons évités" value="37" hint="ce mois-ci" tone="ok" />
        <Kpi label="Couverts (CSU, IPM, assurance)" value={`${Math.round((patients.filter((p) => p.coverage !== "Sans couverture").length / patients.length) * 100)} %`} />
      </div>
      <Panel pad={false}>
        <Table rows={patients} onRow={setSel} search={(p) => `${p.firstName} ${p.lastName} ${p.phone} ${p.ipp} ${p.nin ?? ""}`}
          filters={[{ label: "Couverture", options: ["CSU", "IPM", "Assurance privée", "Plan Sésame", "Gratuité < 5 ans", "Sans couverture"], get: (p) => p.coverage }, { label: "Sexe", options: ["F", "M"], get: (p) => p.sex }]}
          cols={[
            { key: "ipp", label: "IPP", render: (p) => <span className="font-mono text-xs">{p.ipp}</span>, value: (p) => p.ipp },
            { key: "name", label: "Patient", render: (p) => <span className="flex items-center gap-2"><Avatar name={`${p.firstName} ${p.lastName}`} sex={p.sex} /><b>{fullName(p)}</b></span>, value: (p) => p.lastName },
            { key: "age", label: "Âge", render: (p) => `${p.age} ans`, value: (p) => p.age, align: "right" },
            { key: "phone", label: "Téléphone" },
            { key: "quartier", label: "Quartier" },
            { key: "nin", label: "NIN", render: (p) => p.nin ? <Badge tone="ok">✓ rattaché</Badge> : <Badge tone="neutral">à compléter</Badge> },
            { key: "coverage", label: "Couverture", render: (p) => <Badge tone={p.coverage === "Sans couverture" ? "warn" : "ok"}>{p.coverage}</Badge> },
          ]} />
      </Panel>

      <Drawer open={open} onClose={() => setOpen(false)} title="Nouveau patient" footer={<><Btn v="secondary" onClick={() => setOpen(false)}>Annuler</Btn><Btn disabled={!f.firstName || !f.lastName} onClick={create}>Créer l&apos;identité</Btn></>}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Prénom"><Input value={f.firstName} onChange={(e) => setF({ ...f, firstName: e.target.value })} placeholder="Aminata" /></Field>
          <Field label="Nom"><Input value={f.lastName} onChange={(e) => setF({ ...f, lastName: e.target.value })} placeholder="Diop" /></Field>
          <Field label="Sexe"><Select value={f.sex} onChange={(e) => setF({ ...f, sex: e.target.value })}><option value="F">Femme</option><option value="M">Homme</option></Select></Field>
          <Field label="Date de naissance"><Input type="date" value={f.birth} onChange={(e) => setF({ ...f, birth: e.target.value })} /></Field>
          <Field label="Téléphone"><Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} placeholder="77 000 00 00" /></Field>
          <Field label="Quartier"><Select value={f.quartier} onChange={(e) => setF({ ...f, quartier: e.target.value })}>{QUARTIERS.map((q) => <option key={q}>{q}</option>)}</Select></Field>
          <Field label="Numéro national (NIN)" hint="Lu sur la carte d'identité CEDEAO"><Input value={f.nin} onChange={(e) => setF({ ...f, nin: e.target.value })} placeholder="1 234 1990 12345" /></Field>
          <Field label="Couverture"><Select value={f.coverage} onChange={(e) => setF({ ...f, coverage: e.target.value as Coverage })}>{["CSU", "IPM", "Assurance privée", "Plan Sésame", "Gratuité < 5 ans", "Sans couverture"].map((c) => <option key={c}>{c}</option>)}</Select></Field>
        </div>
        {dups.length > 0 && (
          <div className="mt-5 rounded-xl border border-warn/40 bg-warn-soft p-4">
            <div className="mb-2 text-sm font-bold text-warn">⚠ Doublon possible : {dups.length} patient(s) au nom proche</div>
            {dups.map((p) => <div key={p.id} className="flex items-center justify-between gap-2 border-t border-warn/20 py-2 text-sm"><span><b>{fullName(p)}</b> · {p.age} ans · {p.phone}</span><Link href={`/demo/dossier?p=${p.id}`} className="font-semibold text-primary">Ouvrir ce dossier</Link></div>)}
            <p className="mt-2 text-xs text-warn">Vérifiez avant de créer : un patient ne doit avoir qu&apos;un seul dossier.</p>
          </div>
        )}
      </Drawer>

      <Drawer open={!!sel} onClose={() => setSel(null)} title="Identité du patient" footer={sel && <Link href={`/demo/dossier?p=${sel.id}`} className="rounded-lg bg-primary px-3.5 py-2 text-sm font-semibold text-white">Ouvrir le dossier médical</Link>}>
        {sel && <>
          <PatientBanner p={sel} link={false} />
          <div className="mt-5"><KV items={[["IPP", sel.ipp], ["NIN", sel.nin ?? "non renseigné"], ["Date de naissance", sel.birth.split("-").reverse().join("/")], ["Téléphone", sel.phone], ["Adresse", `${sel.quartier}, ${sel.region}`], ["Payeur", sel.payer], ["Groupe sanguin", sel.blood]]} /></div>
          <div className="mt-5 rounded-xl bg-bg p-4 text-xs text-muted">Identité synchronisée avec le DPI national (profil FHIR Patient). Toute modification est journalisée.</div>
        </>}
      </Drawer>
    </>
  );
}

/* ================================================================ Admission */
function AdmissionMain() {
  const { checkRights, admit, beds, patient, toast, visits } = useDemo();
  const [pid, setPid] = useState("p1");
  const [rights, setRights] = useState<{ ok: boolean; text: string } | null>(null);
  const [service, setService] = useState<ServiceId>("med");
  const [done, setDone] = useState<Bed | null>(null);
  const p = patient(pid);
  const free = beds.filter((b) => b.service === service && b.status === "Libre").length;
  const recent = visits.filter((v) => v.type === "Hospitalisation" && v.ago < 60 * 24).slice(0, 8);
  return (
    <>
      
      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <div className="flex flex-col gap-5">
          <Panel title="1. Identifier le patient"><PatientPicker onPick={(x) => { setPid(x.id); setRights(null); setDone(null); }} />{p && <div className="mt-4"><PatientBanner p={p} /></div>}</Panel>
          <Panel title="2. Vérifier les droits" sub="Interrogation en temps réel de la SEN-CSU, des IPM ou de l'assureur">
            <div className="flex flex-wrap items-center gap-3">
              <Btn onClick={() => { const r = checkRights(pid); setRights(r); }}>Vérifier les droits</Btn>
              {rights && <div className={cx("flex-1 rounded-xl border px-4 py-3 text-sm", rights.ok ? "border-ok/30 bg-ok-soft text-ok" : "border-warn/40 bg-warn-soft text-warn")}><b>{rights.ok ? "✓ " : "⚠ "}</b>{rights.text}</div>}
            </div>
            {rights?.ok && p && (
              <div className="mt-4 grid gap-3 sm:grid-cols-3">
                <div className="rounded-xl bg-bg p-3"><div className="text-xs text-muted">Payeur</div><div className="font-semibold">{p.payer}</div></div>
                <div className="rounded-xl bg-bg p-3"><div className="text-xs text-muted">Prise en charge</div><div className="font-semibold">{p.coverageRate} %</div></div>
                <div className="rounded-xl bg-bg p-3"><div className="text-xs text-muted">Validité</div><div className="font-semibold">jusqu&apos;au 31/12/2026</div></div>
              </div>
            )}
          </Panel>
          <Panel title="3. Admettre dans un service">
            <div className="flex flex-wrap items-end gap-3">
              <Field label="Service" className="min-w-60"><Select value={service} onChange={(e) => setService(e.target.value as ServiceId)}>{SERVICES.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
              <Badge tone={free ? "ok" : "danger"}>{free} lit(s) libre(s)</Badge>
              <Btn disabled={!free || !p} onClick={() => { const b = admit(pid, service); if (b) { setDone(b); toast(`Admis en ${SERVICES.find((s) => s.id === service)?.name}, lit ${b.number}. Le DPI national est informé.`); } }}>Admettre</Btn>
            </div>
            {done && p && (
              <div className="mt-4 rounded-xl border border-ok/30 bg-ok-soft p-4 text-sm">
                <b className="text-ok">✓ {fullName(p)} est admis(e)</b> — {SERVICES.find((s) => s.id === done.service)?.name}, {done.room}, lit {done.number}.
                <div className="mt-2 flex flex-wrap gap-3"><Link className="font-semibold text-primary" href={`/demo/dossier?p=${p.id}`}>Dossier →</Link><Link className="font-semibold text-primary" href="/demo/lits">Plan des lits →</Link><Link className="font-semibold text-primary" href={`/demo/facturation?p=${p.id}`}>Facturer →</Link></div>
              </div>
            )}
          </Panel>
        </div>
        <Panel title="Admissions des dernières 24 h">
          <ul className="flex flex-col divide-y divide-line">
            {recent.length === 0 && <li className="py-3 text-sm text-muted">Aucune admission pour l&apos;instant.</li>}
            {recent.map((v) => { const x = patient(v.patientId); return x && <li key={v.id} className="flex items-center gap-3 py-2.5"><Avatar name={`${x.firstName} ${x.lastName}`} sex={x.sex} /><span className="flex-1 text-sm"><b>{fullName(x)}</b><br /><span className="text-xs text-muted">{SERVICES.find((s) => s.id === v.service)?.name}</span></span><Status s={v.status} /></li>; })}
          </ul>
        </Panel>
      </div>
    </>
  );
}

/* ================================================================ Rendez-vous */
function RendezVousMain() {
  const { appointments, patient, arriveAppointment, toast } = useDemo();
  const [svc, setSvc] = useState("");
  const [nouveau, setNouveau] = useState(false);
  const list = appointments.filter((a) => !svc || a.service === svc).sort((a, b) => a.time.localeCompare(b.time));
  const absent = appointments.filter((a) => a.status === "Absent").length;
  return (
    <>
      <div className="mb-4 flex justify-end"><Btn onClick={() => setNouveau(true)}>+ Rendez-vous</Btn></div>
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi label="Rendez-vous du jour" value={appointments.length} />
        <Kpi label="Patients arrivés" value={appointments.filter((a) => a.status === "Arrivé").length} />
        <Kpi label="Taux d'absence" value={`${Math.round((absent / appointments.length) * 100)} %`} delta="−9 points depuis les rappels SMS" tone="ok" />
        <Kpi label="Pris en ligne ou WhatsApp" value={`${Math.round((appointments.filter((a) => a.channel === "En ligne" || a.channel === "WhatsApp").length / appointments.length) * 100)} %`} />
      </div>
      <Panel title="Agenda du jour" actions={<Select value={svc} onChange={(e) => setSvc(e.target.value)} className="w-auto"><option value="">Tous les services</option>{SERVICES.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>} pad={false}>
        <ul className="divide-y divide-line">
          {list.map((a) => { const p = patient(a.patientId); return p && (
            <li key={a.id} className={cx("flex flex-wrap items-center gap-4 px-5 py-3", a.patientId === "p1" && "bg-primary-soft/40")}>
              <span className="w-14 font-mono text-sm font-bold">{a.time}</span>
              <Avatar name={`${p.firstName} ${p.lastName}`} sex={p.sex} />
              <span className="min-w-48 flex-1 text-sm"><Link href={`/demo/dossier?p=${p.id}`} className="font-semibold hover:text-primary">{fullName(p)}</Link><br /><span className="text-xs text-muted">{a.reason} · {a.doctor} · {SERVICES.find((s) => s.id === a.service)?.name}</span></span>
              <Badge tone="neutral">{a.channel}</Badge>
              <Status s={a.status} />
              <span className="flex gap-2">
                {a.status === "Prévu" && <><Btn sm v="soft" onClick={() => toast(`Rappel SMS envoyé à ${p.phone} en wolof et en français`)}>Rappel SMS</Btn><Btn sm onClick={() => arriveAppointment(a.id)}>Arrivé</Btn></>}
                {a.status === "Arrivé" && <Link href={`/demo/consultations?p=${p.id}`} className="rounded-lg bg-primary px-2.5 py-1 text-xs font-semibold text-white">Consulter</Link>}
              </span>
            </li>); })}
        </ul>
      </Panel>
      <Modal open={nouveau} onClose={() => setNouveau(false)} title="Nouveau rendez-vous" footer={<Btn onClick={() => { setNouveau(false); toast("Rendez-vous créé. Confirmation envoyée par SMS et WhatsApp."); }}>Enregistrer</Btn>}>
        <div className="grid gap-3">
          <Field label="Patient"><PatientPicker onPick={() => undefined} /></Field>
          <div className="grid grid-cols-2 gap-3"><Field label="Service"><Select>{SERVICES.map((s) => <option key={s.id}>{s.name}</option>)}</Select></Field><Field label="Créneau"><Select><option>Demain 09:00</option><option>Demain 09:20</option><option>Mercredi 10:40</option></Select></Field></div>
          <Field label="Rappel"><Select><option>SMS en français et en wolof, la veille</option><option>WhatsApp, la veille</option><option>Aucun</option></Select></Field>
        </div>
      </Modal>
    </>
  );
}

/* ================================================================ File d'attente */
export function FileAttente() {
  const [tab, setTab] = useState("appel");
  return (
    <>
      <ModuleHead id="file-attente" />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "appel", label: "Appel des patients" }, { id: "borne", label: "Borne de tickets" }, { id: "stats", label: "Temps d'attente" }]} />
      <div className="mt-5">{tab === "appel" ? <FileAppel /> : tab === "borne" ? <Borne /> : <AttenteStats />}</div>
    </>
  );
}
function FileAppel() {
  const [current, setCurrent] = useState<Record<string, number>>({ "Accueil — guichet 1": 47, "Accueil — guichet 2": 46, "Caisse": 112, "Consultation médecine": 23, "Prélèvements": 61 });
  const [waiting, setWaiting] = useState<Record<string, number>>({ "Accueil — guichet 1": 6, "Accueil — guichet 2": 5, "Caisse": 3, "Consultation médecine": 9, "Prélèvements": 4 });
  const [last, setLast] = useState("Accueil — guichet 1");
  const call = (k: string) => { if (!waiting[k]) return; setCurrent({ ...current, [k]: current[k] + 1 }); setWaiting({ ...waiting, [k]: waiting[k] - 1 }); setLast(k); };
  return (
    <>
      
      <div className="grid gap-6 xl:grid-cols-[1fr_420px]">
        <Panel title="Postes d'appel" pad={false}>
          <ul className="divide-y divide-line">
            {Object.keys(current).map((k) => (
              <li key={k} className="flex flex-wrap items-center gap-4 px-5 py-4">
                <span className="min-w-52 flex-1"><b>{k}</b><br /><span className="text-xs text-muted">{waiting[k]} en attente · attente estimée {waiting[k] * 6} min</span></span>
                <span className="font-mono text-2xl font-black text-primary">{k[0]}{String(current[k]).padStart(3, "0")}</span>
                <Btn disabled={!waiting[k]} onClick={() => call(k)}>Appeler le suivant</Btn>
              </li>
            ))}
          </ul>
        </Panel>
        <div className="overflow-hidden rounded-2xl bg-[#0a3f33] text-white shadow-lg">
          <div className="flex items-center justify-between px-5 py-3 text-sm text-white/70"><span>Écran de la salle d&apos;attente</span><span>Gravity Santé</span></div>
          <div className="bg-white/5 px-5 py-8 text-center">
            <div className="text-sm uppercase tracking-widest text-white/60">Ticket appelé</div>
            <div className="my-2 font-mono text-6xl font-black">{last[0]}{String(current[last]).padStart(3, "0")}</div>
            <div className="text-lg font-semibold">{last}</div>
          </div>
          <ul className="grid grid-cols-2 gap-px bg-white/10">
            {Object.keys(current).filter((k) => k !== last).map((k) => <li key={k} className="bg-[#0a3f33] px-4 py-3"><div className="text-xs text-white/60">{k}</div><div className="font-mono text-xl font-bold">{k[0]}{String(current[k]).padStart(3, "0")}</div></li>)}
          </ul>
          <div className="px-5 py-3 text-center text-xs text-white/60">Annonce vocale en français et en wolof</div>
        </div>
      </div>
    </>
  );
}

/* ================================================================ Lits */
function LitsMain() {
  const { beds, patient, discharge, setBed, toast } = useDemo();
  const [svc, setSvc] = useState<string>("");
  const [sel, setSel] = useState<Bed | null>(null);
  const shown = SERVICES.filter((s) => !svc || s.id === svc);
  const count = (st: Bed["status"]) => beds.filter((b) => b.status === st).length;
  const color: Record<Bed["status"], string> = { Libre: "bg-ok-soft border-ok/40 text-ok", Occupé: "bg-info-soft border-info/30 text-info", Nettoyage: "bg-warn-soft border-warn/40 text-warn", Bloqué: "bg-danger-soft border-danger/30 text-danger" };
  const s = sel ? beds.find((b) => b.id === sel.id) ?? sel : null;
  const p = s?.patientId ? patient(s.patientId) : undefined;
  return (
    <>
      
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-5">
        <Kpi label="Occupés" value={count("Occupé")} hint={`${Math.round((count("Occupé") / beds.length) * 100)} % des lits`} />
        <Kpi label="Libres" value={count("Libre")} tone="ok" />
        <Kpi label="En nettoyage" value={count("Nettoyage")} tone="warn" />
        <Kpi label="Bloqués" value={count("Bloqué")} tone="danger" />
        <Kpi label="Sorties prévues aujourd'hui" value={beds.filter((b) => b.dischargeToday).length} />
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Select value={svc} onChange={(e) => setSvc(e.target.value)} className="w-auto"><option value="">Tous les services</option>{SERVICES.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select>
        {(["Libre", "Occupé", "Nettoyage", "Bloqué"] as const).map((st) => <span key={st} className={cx("rounded-md border px-2 py-0.5 text-xs font-semibold", color[st])}>{st}</span>)}
        <span className="text-xs text-muted">★ = sortie prévue aujourd&apos;hui</span>
      </div>
      <div className="flex flex-col gap-5">
        {shown.map((sv) => {
          const list = beds.filter((b) => b.service === sv.id);
          const occ = list.filter((b) => b.status === "Occupé").length;
          return (
            <Panel key={sv.id} title={sv.name} sub={`${occ} / ${list.length} occupés · ${list.filter((b) => b.status === "Libre").length} libre(s)`}>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(92px,1fr))] gap-2">
                {list.map((b) => { const x = b.patientId ? patient(b.patientId) : undefined; return (
                  <button key={b.id} onClick={() => setSel(b)} className={cx("rounded-lg border px-2 py-2 text-left text-xs transition hover:shadow-md", color[b.status])}>
                    <div className="flex justify-between font-bold"><span>Lit {b.number}</span>{b.dischargeToday && <span>★</span>}</div>
                    <div className="truncate text-[11px] opacity-90">{x ? `${x.firstName[0]}. ${x.lastName}` : b.status}</div>
                    {b.days !== undefined && <div className="text-[10px] opacity-70">J{b.days}</div>}
                  </button>); })}
              </div>
            </Panel>
          );
        })}
      </div>
      <Drawer open={!!s} onClose={() => setSel(null)} title={s ? `${SERVICES.find((x) => x.id === s.service)?.name} — lit ${s.number}` : ""}>
        {s && <>
          <div className="mb-4"><Status s={s.status} /></div>
          {p ? <><PatientBanner p={p} compact /><p className="mt-3 text-sm text-muted">Hospitalisé(e) depuis {s.days} jour(s).</p>
            <div className="mt-4 flex flex-wrap gap-2"><Link href={`/demo/dossier?p=${p.id}`} className="rounded-lg bg-primary px-3.5 py-2 text-sm font-semibold text-white">Dossier</Link><Btn v="secondary" onClick={() => { discharge(s.id); toast("Sortie enregistrée : compte rendu envoyé au DPI national, lit passé en nettoyage."); setSel(null); }}>Enregistrer la sortie</Btn></div></>
            : <div className="flex flex-wrap gap-2">
              {s.status !== "Libre" && <Btn onClick={() => { setBed(s.id, "Libre"); toast("Lit disponible"); setSel(null); }}>Marquer libre</Btn>}
              {s.status !== "Bloqué" && <Btn v="secondary" onClick={() => { setBed(s.id, "Bloqué"); setSel(null); }}>Bloquer (travaux, panne)</Btn>}
              {s.status === "Libre" && <Link href="/demo/admission" className="rounded-lg bg-primary px-3.5 py-2 text-sm font-semibold text-white">Admettre un patient</Link>}
            </div>}
        </>}
      </Drawer>
    </>
  );
}

export const _unused = REGIONS;

export function RendezVous() {
  const [tab, setTab] = useState("main");
  return (
    <>
      <ModuleHead id="rendez-vous" />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "main", label: "Agenda du jour" }, { id: "semaine", label: "Semaine par médecin" }, { id: "stats", label: "Statistiques" }]} />
      <div className="mt-5">{tab === "semaine" ? <RdvSemaine /> : tab === "stats" ? <RdvStats /> : <RendezVousMain />}</div>
    </>
  );
}

export function Identite() {
  const [tab, setTab] = useState("main");
  return (
    <>
      <ModuleHead id="identite" />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "main", label: "Patients" }, { id: "doublons", label: "Doublons à traiter" }, { id: "qualite", label: "Qualité des identités" }]} />
      <div className="mt-5">{tab === "doublons" ? <IdDoublons /> : tab === "qualite" ? <IdQualite /> : <IdentiteMain />}</div>
    </>
  );
}

export function Admission() {
  const [tab, setTab] = useState("main");
  return (
    <>
      <ModuleHead id="admission" />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "main", label: "Admission" }, { id: "pre", label: "Pré-admissions" }, { id: "bracelet", label: "Bracelet et étiquettes" }]} />
      <div className="mt-5">{tab === "pre" ? <PreAdmissions /> : tab === "bracelet" ? <Bracelet /> : <AdmissionMain />}</div>
    </>
  );
}

export function Lits() {
  const [tab, setTab] = useState("main");
  return (
    <>
      <ModuleHead id="lits" />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "main", label: "Plan des lits" }, { id: "demandes", label: "Demandes de lit" }, { id: "nettoyage", label: "Nettoyage" }, { id: "prev", label: "Prévisions" }]} />
      <div className="mt-5">{tab === "demandes" ? <DemandesLits /> : tab === "nettoyage" ? <Nettoyage /> : tab === "prev" ? <PrevisionsLits /> : <LitsMain />}</div>
    </>
  );
}
