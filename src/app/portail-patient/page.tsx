"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { DRUGS, LAB_TESTS, SERVICES, doctorsOf, type ServiceId } from "@/demo/data";
import { ago, fcfa, useDemo } from "@/demo/store";
import { Badge, Btn, Field, Input, Modal, Select, cx } from "@/demo/ui";
import { ResultTable } from "@/demo/screens/clinical";
import { QR, dateOf } from "@/demo/screens/finance";

type Sec = "accueil" | "rdv" | "resultats" | "ordonnances" | "factures" | "dossier" | "famille" | "messages" | "assurance";
const NAV: [Sec, string, string][] = [["accueil", "🏠", "Accueil"], ["rdv", "📅", "Rendez-vous"], ["resultats", "🧪", "Résultats"], ["ordonnances", "💊", "Ordonnances"], ["factures", "💳", "Factures"], ["dossier", "📁", "Mon dossier"], ["famille", "👨‍👩‍👧", "Ma famille"], ["messages", "💬", "Messages"], ["assurance", "🛡", "Ma couverture"]];
const FAMILY = [{ id: "p1", label: "Moi", rel: "" }, { id: "kid", label: "Moussa DIOP", rel: "mon fils, 6 ans" }, { id: "mom", label: "Fatou DIOP", rel: "ma mère, 72 ans" }];

function Card({ title, children, action, className }: { title?: string; children: React.ReactNode; action?: React.ReactNode; className?: string }) {
  return <section className={cx("rounded-3xl bg-white p-5 shadow-sm ring-1 ring-black/5", className)}>{(title || action) && <div className="mb-3 flex items-center justify-between gap-2"><h3 className="font-bold">{title}</h3>{action}</div>}{children}</section>;
}

export default function PortailPatient() {
  const d = useDemo();
  const { patient, labs, rx, invoices, appointments, payAmount, toast } = d;
  const me = patient("p1")!;
  const [step, setStep] = useState<"phone" | "code" | "in">("phone");
  const [phone, setPhone] = useState(me.phone);
  const [code, setCode] = useState("");
  const [sec, setSec] = useState<Sec>("accueil");
  const [who, setWho] = useState("p1");
  const [booked, setBooked] = useState<{ svc: string; doc: string; day: string; slot: string }[]>([]);
  const [wiz, setWiz] = useState<null | { n: number; svc: ServiceId; doc: string; day: string; slot: string; motif: string }>(null);
  const [payInv, setPayInv] = useState<string | null>(null);
  const [payStep, setPayStep] = useState(0);
  const [method, setMethod] = useState("Wave");
  const [openLab, setOpenLab] = useState<string | null>(null);
  const [share, setShare] = useState(true);
  const [msgs, setMsgs] = useState([{ me: true, t: "Bonjour docteur, la fièvre est revenue cette nuit.", h: "Hier 07:12" }, { me: false, t: "Bonjour Madame Diop. Prenez votre température et venez demain à 10 h, je vous verrai entre deux consultations.", h: "Hier 07:40" }]);
  const [m, setM] = useState("");
  useEffect(() => { if (step === "code") { const k = setTimeout(() => setCode("482177"), 900); return () => clearTimeout(k); } }, [step]);

  const myLabs = labs.filter((l) => l.patientId === "p1");
  const myRx = rx.filter((r) => r.patientId === "p1");
  const myInv = invoices.filter((i) => i.patientId === "p1");
  const unpaid = myInv.filter((i) => i.due - i.paid > 0 && i.status !== "Annulée");
  const myAppt = appointments.filter((a) => a.patientId === "p1");
  const profile = FAMILY.find((f) => f.id === who)!;
  const pi = myInv.find((i) => i.id === payInv);
  const lab = myLabs.find((l) => l.id === openLab);
  const days = useMemo(() => ["Mar 18/11", "Mer 19/11", "Jeu 20/11", "Ven 21/11"], []);

  if (step !== "in") return (
    <div className="grid min-h-screen place-items-center bg-gradient-to-br from-[#0a3f33] via-[#0b6b55] to-[#13866b] p-4">
      <div className="w-full max-w-md rounded-3xl bg-white p-8 shadow-2xl">
        <div className="mb-6 flex items-center gap-3"><span className="grid h-11 w-11 place-items-center rounded-2xl bg-primary text-xl font-black text-white">G</span><div><div className="text-lg font-black">Mon espace santé</div><div className="text-xs text-muted">Gravity Santé · Centre hospitalier de démonstration</div></div></div>
        {step === "phone" ? <>
          <h1 className="text-2xl font-bold">Connexion</h1><p className="mt-1 text-sm text-muted">Entrez votre numéro de téléphone : vous recevrez un code par SMS. Pas de mot de passe à retenir.</p>
          <Field label="Numéro de téléphone" className="mt-5"><Input value={phone} onChange={(e) => setPhone(e.target.value)} className="text-lg" /></Field>
          <Btn className="mt-4 w-full py-3" onClick={() => setStep("code")}>Recevoir le code</Btn>
          <p className="mt-4 text-center text-xs text-muted">Pas de smartphone ? Composez le <b>#222#</b> depuis n&apos;importe quel téléphone.</p>
        </> : <>
          <h1 className="text-2xl font-bold">Code reçu par SMS</h1><p className="mt-1 text-sm text-muted">Envoyé au {phone}. (Démonstration : le code se remplit tout seul.)</p>
          <div className="mt-5 flex justify-between gap-2">{[0, 1, 2, 3, 4, 5].map((k) => <div key={k} className="grid h-14 w-12 place-items-center rounded-xl border-2 border-line text-2xl font-bold">{code[k] ?? ""}</div>)}</div>
          <Btn className="mt-5 w-full py-3" disabled={code.length < 6} onClick={() => setStep("in")}>Se connecter</Btn>
          <button onClick={() => setStep("phone")} className="mt-3 w-full text-sm text-muted">Changer de numéro</button>
        </>}
        <p className="mt-6 text-center text-[11px] text-muted">Démonstration — données fictives · <Link href="/demo" className="underline">retour à la démo de l&apos;hôpital</Link></p>
      </div>
    </div>
  );

  const body = (() => {
    switch (sec) {
      case "accueil": return <div className="grid gap-5 lg:grid-cols-2">
        <Card className="lg:col-span-2 bg-gradient-to-r from-primary to-[#13866b] text-white ring-0"><div className="text-sm opacity-80">Bonjour · Na nga def</div><div className="text-2xl font-black">{profile.id === "p1" ? `${me.firstName} ${me.lastName}` : profile.label}</div><div className="mt-1 text-sm opacity-90">{profile.id === "p1" ? `${me.payer} · prise en charge ${me.coverageRate} %` : profile.rel}</div></Card>
        <Card title="Prochain rendez-vous" action={<button onClick={() => setSec("rdv")} className="text-sm font-semibold text-primary">Tous →</button>}>{booked[0] ? <><b>{booked[0].day} à {booked[0].slot}</b><br />{booked[0].svc} · {booked[0].doc}</> : <><b>Aujourd&apos;hui à {myAppt[0]?.time ?? "10:20"}</b><br />{SERVICES.find((s) => s.id === (myAppt[0]?.service ?? "med"))?.name} · {myAppt[0]?.doctor ?? "Dr Cheikh Fall"}</>}<div className="mt-3 flex gap-2"><Btn sm v="secondary" onClick={() => toast("Ajouté à votre calendrier")}>Ajouter au calendrier</Btn><Btn sm v="ghost" onClick={() => toast("Itinéraire ouvert : Centre hospitalier de démonstration")}>Itinéraire</Btn></div></Card>
        <Card title="Reste à payer" action={<button onClick={() => setSec("factures")} className="text-sm font-semibold text-primary">Factures →</button>}><div className="text-3xl font-black text-primary">{fcfa(unpaid.reduce((a, i) => a + i.due - i.paid, 0))}</div><p className="text-sm text-muted">{unpaid.length} facture(s) en attente</p>{unpaid[0] && <Btn className="mt-3" onClick={() => { setPayInv(unpaid[0].id); setPayStep(0); }}>Payer maintenant</Btn>}</Card>
        <Card title="Derniers résultats" action={<button onClick={() => setSec("resultats")} className="text-sm font-semibold text-primary">Tous →</button>}>{myLabs.slice(0, 2).map((l) => <button key={l.id} onClick={() => { setSec("resultats"); setOpenLab(l.id); }} className="flex w-full items-center justify-between border-b border-line py-2 text-left text-sm last:border-0"><span>{l.tests.map((t) => LAB_TESTS.find((x) => x.code === t)?.name).join(", ")}<br /><span className="text-xs text-muted">{ago(l.ago)}</span></span>{l.status === "Validé" ? <Badge tone="ok">disponible</Badge> : <Badge>en cours</Badge>}</button>)}</Card>
        <Card title="Rappels"><ul className="flex flex-col gap-2 text-sm"><li className="rounded-xl bg-info-soft px-3 py-2 text-info">💉 Moussa : rappel de vaccin rougeole-rubéole à faire</li><li className="rounded-xl bg-warn-soft px-3 py-2 text-warn">💊 Renouveler votre traitement avant le 30/11</li><li className="rounded-xl bg-ok-soft px-3 py-2 text-ok">🛡 Votre mutuelle est à jour jusqu&apos;au 31/12/2026</li></ul></Card>
      </div>;
      case "rdv": return <div className="flex flex-col gap-5">
        <div className="flex justify-end"><Btn onClick={() => setWiz({ n: 0, svc: "med", doc: "", day: "", slot: "", motif: "" })}>+ Prendre rendez-vous</Btn></div>
        <Card title="À venir">{[...booked.map((b, k) => ({ k: `b${k}`, t: `${b.day} à ${b.slot}`, s: `${b.svc} · ${b.doc}` })), ...myAppt.map((a) => ({ k: a.id, t: `Aujourd'hui à ${a.time}`, s: `${SERVICES.find((x) => x.id === a.service)?.name} · ${a.doctor}` }))].map((r) => <div key={r.k} className="flex items-center justify-between border-b border-line py-3 last:border-0"><span><b>{r.t}</b><br /><span className="text-sm text-muted">{r.s}</span></span><span className="flex gap-2"><Btn sm v="secondary" onClick={() => toast("Rendez-vous déplacé : choisissez un nouveau créneau")}>Déplacer</Btn><Btn sm v="ghost" onClick={() => toast("Rendez-vous annulé, le créneau est libéré pour un autre patient")}>Annuler</Btn></span></div>)}</Card>
        <Card title="Passés"><ul className="text-sm">{[["03/11/2026", "Médecine interne · Dr Cheikh Fall"], ["14/09/2026", "Hématologie · Dr Fatou Diagne"], ["02/06/2026", "Médecine interne · Dr Cheikh Fall"]].map(([a, b]) => <li key={a} className="flex justify-between border-b border-line py-2 last:border-0"><span>{a}</span><span className="text-muted">{b}</span></li>)}</ul></Card>
      </div>;
      case "resultats": return <div className="grid gap-5 lg:grid-cols-[1fr_1.2fr]">
        <Card title="Mes résultats">{myLabs.map((l) => <button key={l.id} onClick={() => setOpenLab(l.id)} className={cx("mb-2 flex w-full items-center justify-between rounded-2xl border p-3 text-left text-sm", openLab === l.id ? "border-primary bg-primary-soft" : "border-line")}><span><b>{l.tests.map((t) => LAB_TESTS.find((x) => x.code === t)?.name).join(", ")}</b><br /><span className="text-xs text-muted">{ago(l.ago)} · {l.by}</span></span>{l.status === "Validé" ? <Badge tone="ok">disponible</Badge> : <Badge>en cours</Badge>}</button>)}</Card>
        <Card title={lab ? "Détail" : "Sélectionnez un résultat"}>{lab ? lab.status === "Validé" ? <><ResultTable results={lab.results} /><div className="mt-4 rounded-2xl bg-info-soft p-3 text-sm text-info"><b>Commentaire de votre médecin :</b> hémoglobine basse mais stable, comme d&apos;habitude avec votre drépanocytose. Continuez le traitement ; on en parle au prochain rendez-vous.</div><Btn sm v="secondary" className="mt-3" onClick={() => toast("Compte rendu téléchargé en PDF")}>Télécharger le PDF</Btn></> : <p className="text-sm text-muted">Le laboratoire travaille encore sur cet examen. Vous recevrez un SMS dès qu&apos;il sera prêt.</p> : <p className="text-sm text-muted">Les résultats apparaissent ici dès que le biologiste les valide.</p>}</Card>
      </div>;
      case "ordonnances": return <div className="grid gap-5 lg:grid-cols-2">{myRx.map((r) => <Card key={r.id} title={`Ordonnance ${r.id}`} action={<Badge tone={r.status === "Dispensée" ? "ok" : "warn"}>{r.status}</Badge>}><div className="text-xs text-muted">{r.by} · {ago(r.ago)}</div><ul className="mt-2 text-sm">{r.lines.map((l, i) => <li key={i} className="border-b border-line py-1.5 last:border-0"><b>{DRUGS.find((x) => x.code === l.drug)?.name}</b><br />{l.dose} · {l.freq} · {l.days} jours</li>)}</ul><div className="mt-3 flex items-center gap-3 rounded-2xl bg-bg p-3"><QR seed={r.id} /><div className="text-sm">Présentez ce code à la pharmacie.<br /><span className="font-mono">Code : 4821-77</span></div></div><Btn sm v="secondary" className="mt-3" onClick={() => toast("3 pharmacies proches ont ces médicaments en stock : Médina, Plateau, Grand Dakar")}>Où trouver ces médicaments ?</Btn></Card>)}</div>;
      case "factures": return <Card title="Mes factures">{myInv.map((i) => { const rest = Math.max(0, i.due - i.paid); return <div key={i.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-line py-3 last:border-0"><span><b>Facture {i.number}</b> · {dateOf(i.ago)}<br /><span className="text-sm text-muted">Total {fcfa(i.total)} · pris en charge {fcfa(i.covered)} · votre part {fcfa(i.due)}</span></span>{rest > 0 && i.status !== "Annulée" ? <Btn onClick={() => { setPayInv(i.id); setPayStep(0); }}>Payer {fcfa(rest)}</Btn> : <Badge tone="ok">{i.status === "Prise en charge totale" ? "pris en charge" : "payée"}</Badge>}</div>; })}{myInv.length === 0 && <p className="text-sm text-muted">Aucune facture.</p>}</Card>;
      case "dossier": return <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Résumé"><dl className="grid grid-cols-2 gap-y-2 text-sm"><dt className="text-muted">Groupe sanguin</dt><dd className="font-semibold">{me.blood}</dd><dt className="text-muted">Allergies</dt><dd className="font-semibold text-danger">{me.allergies.join(", ") || "aucune"}</dd><dt className="text-muted">Suivi</dt><dd className="font-semibold">{me.conditions.join(", ") || "—"}</dd><dt className="text-muted">Médecin référent</dt><dd className="font-semibold">Dr Cheikh Fall</dd></dl></Card>
        <Card title="Mes documents">{["Compte rendu d'hospitalisation (novembre 2026)", "Compte rendu de biologie (04/11)", "Certificat médical (16/11)", "Carnet de vaccination"].map((x) => <button key={x} onClick={() => toast(`« ${x} » téléchargé en PDF`)} className="flex w-full items-center justify-between border-b border-line py-2 text-left text-sm last:border-0"><span>📄 {x}</span><span className="text-primary">PDF ↓</span></button>)}</Card>
        <Card title="Qui a consulté mon dossier"><ul className="text-sm">{[["Dr Cheikh Fall, médecin", "aujourd'hui 10:24"], ["Khady Diouf, infirmière", "aujourd'hui 10:21"], ["Dr Awa Seck, biologiste", "il y a 12 jours"]].map(([a, b]) => <li key={a} className="flex justify-between border-b border-line py-2 last:border-0"><span>{a}</span><span className="text-muted">{b}</span></li>)}</ul></Card>
        <Card title="Partage de mon dossier"><label className="flex items-center justify-between gap-3 text-sm"><span>Autoriser les médecins des autres hôpitaux publics à voir mon dossier en cas de besoin</span><input type="checkbox" checked={share} onChange={(e) => { setShare(e.target.checked); toast(e.target.checked ? "Partage activé" : "Partage désactivé : seul cet hôpital voit votre dossier (sauf urgence vitale)"); }} className="h-5 w-5" /></label><p className="mt-2 text-xs text-muted">Vous pouvez changer d&apos;avis à tout moment. Chaque accès est enregistré.</p></Card>
      </div>;
      case "famille": return <div className="grid gap-5 lg:grid-cols-3">{FAMILY.map((f) => <Card key={f.id} className={cx(who === f.id && "ring-2 ring-primary")}><div className="text-lg font-bold">{f.id === "p1" ? `${me.firstName} ${me.lastName}` : f.label}</div><div className="text-sm text-muted">{f.id === "p1" ? "titulaire du compte" : f.rel}</div><div className="mt-2 text-sm">{f.id === "kid" ? "Gratuité des soins jusqu'à 5 ans terminée · mutuelle familiale" : f.id === "mom" ? "Plan Sésame (60 ans et plus) : soins pris en charge" : me.payer}</div><Btn sm className="mt-3" v={who === f.id ? "primary" : "secondary"} onClick={() => { setWho(f.id); setSec("accueil"); toast(`Vous gérez maintenant le dossier de ${f.id === "p1" ? "vous-même" : f.label}`); }}>{who === f.id ? "Profil affiché" : "Afficher ce profil"}</Btn></Card>)}<Card title="Ajouter un proche" className="lg:col-span-3"><p className="text-sm text-muted">Un parent peut gérer le dossier de ses enfants mineurs et, avec leur accord, celui de ses proches âgés.</p><Btn sm v="secondary" className="mt-3" onClick={() => toast("Demande envoyée : l'accueil de l'hôpital vérifiera le lien de parenté")}>Ajouter un proche</Btn></Card></div>;
      case "messages": return <Card title="Dr Cheikh Fall · Médecine interne"><div className="flex flex-col gap-2">{msgs.map((x, i) => <div key={i} className={cx("max-w-[80%] rounded-2xl px-4 py-2 text-sm", x.me ? "self-end bg-primary text-white" : "self-start bg-bg")}><div className="text-[10px] opacity-70">{x.h}</div>{x.t}</div>)}</div><div className="mt-4 flex gap-2"><Input value={m} onChange={(e) => setM(e.target.value)} placeholder="Écrire à mon médecin…" /><Btn disabled={!m} onClick={() => { setMsgs([...msgs, { me: true, t: m, h: "maintenant" }]); setM(""); setTimeout(() => setMsgs((x) => [...x, { me: false, t: "Message bien reçu, je vous réponds après mes consultations.", h: "maintenant" }]), 1500); }}>Envoyer</Btn></div><p className="mt-3 rounded-xl bg-warn-soft px-3 py-2 text-xs text-warn">En cas d&apos;urgence, n&apos;écrivez pas : appelez le 1515 ou rendez-vous aux urgences.</p></Card>;
      case "assurance": return <div className="grid gap-5 lg:grid-cols-2"><div className="rounded-3xl bg-gradient-to-br from-[#0b6b55] to-[#c9822b] p-6 text-white shadow-lg"><div className="text-xs uppercase tracking-widest opacity-80">Couverture sanitaire universelle</div><div className="mt-2 text-xl font-black">{who === "mom" ? "Plan Sésame (60 ans et plus)" : me.payer}</div><div className="mt-4 text-lg font-bold">{who === "p1" ? `${me.firstName} ${me.lastName}` : profile.label}</div><div className="font-mono text-sm">{who === "mom" ? "Carte Sésame n° SES-48211" : who === "kid" ? `Ayant droit de ${me.firstName} ${me.lastName}` : `Adhérent n° CSU-PK-${me.ipp.slice(-5)}`}</div><div className="mt-4 flex justify-between text-sm"><span>Prise en charge {who === "mom" ? 100 : me.coverageRate} %</span><span>Valide jusqu&apos;au 31/12/2026</span></div></div><Card title="Mes droits"><dl className="grid grid-cols-2 gap-y-2 text-sm"><dt className="text-muted">Statut</dt><dd className="font-semibold text-ok">Droits ouverts</dd><dt className="text-muted">Cotisation</dt><dd className="font-semibold">à jour (payée par Wave)</dd><dt className="text-muted">Consultations</dt><dd className="font-semibold">80 % pris en charge</dd><dt className="text-muted">Hospitalisation</dt><dd className="font-semibold">80 % pris en charge</dd><dt className="text-muted">Médicaments essentiels</dt><dd className="font-semibold">80 % pris en charge</dd></dl><Btn sm v="secondary" className="mt-3" onClick={() => toast("Paiement de la cotisation 2027 par Wave : 7 000 FCFA")}>Payer ma cotisation 2027</Btn></Card></div>;
    }
  })();

  return (
    <div className="min-h-screen bg-[#f3f6f4] pb-20 lg:pb-0">
      <header className="sticky top-0 z-30 border-b border-black/5 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-primary font-black text-white">G</span>
          <div className="mr-auto"><div className="text-sm font-black leading-tight">Mon espace santé</div><div className="text-[11px] text-muted">Centre hospitalier de démonstration</div></div>
          <select value={who} onChange={(e) => setWho(e.target.value)} className="rounded-xl border border-line bg-white px-2 py-1.5 text-sm" aria-label="Profil">{FAMILY.map((f) => <option key={f.id} value={f.id}>{f.id === "p1" ? `${me.firstName} (moi)` : f.label}</option>)}</select>
          <button onClick={() => { setStep("phone"); setCode(""); }} className="hidden rounded-xl px-3 py-1.5 text-sm text-muted hover:bg-bg sm:block">Déconnexion</button>
        </div>
      </header>
      <div className="mx-auto flex max-w-6xl gap-6 px-4 py-6">
        <nav className="hidden w-56 shrink-0 lg:block"><ul className="sticky top-20 flex flex-col gap-1">{NAV.map(([k, i, l]) => <li key={k}><button onClick={() => setSec(k)} className={cx("flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-semibold", sec === k ? "bg-primary text-white" : "text-ink hover:bg-white")}><span>{i}</span>{l}{k === "factures" && unpaid.length > 0 && <span className="ml-auto rounded-full bg-danger px-1.5 text-[10px] text-white">{unpaid.length}</span>}</button></li>)}<li className="mt-4 px-3 text-[11px] text-muted"><Link href="/demo" className="underline">← Démo de l&apos;hôpital</Link></li></ul></nav>
        <main className="min-w-0 flex-1"><h1 className="mb-4 text-2xl font-black">{NAV.find((n) => n[0] === sec)?.[2]}</h1>{body}</main>
      </div>
      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-black/5 bg-white lg:hidden">{NAV.slice(0, 5).map(([k, i, l]) => <button key={k} onClick={() => setSec(k)} className={cx("flex flex-col items-center py-2 text-[10px] font-semibold", sec === k ? "text-primary" : "text-muted")}><span className="text-lg">{i}</span>{l}</button>)}</nav>

      <Modal open={!!wiz} onClose={() => setWiz(null)} title="Prendre rendez-vous">
        {wiz && <div className="flex flex-col gap-3">
          <div className="text-xs text-muted">Étape {wiz.n + 1} sur 4</div>
          {wiz.n === 0 && <><Field label="Service"><Select value={wiz.svc} onChange={(e) => setWiz({ ...wiz, svc: e.target.value as ServiceId })}>{SERVICES.filter((s) => doctorsOf(s.id).length).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field><Btn onClick={() => setWiz({ ...wiz, n: 1 })}>Continuer</Btn></>}
          {wiz.n === 1 && <><div className="grid gap-2">{doctorsOf(wiz.svc).slice(0, 4).map((x) => <button key={x.id} onClick={() => setWiz({ ...wiz, doc: x.name, n: 2 })} className="rounded-xl border border-line p-3 text-left text-sm hover:border-primary"><b>{x.name}</b><br /><span className="text-xs text-muted">Prochain créneau : mardi</span></button>)}</div></>}
          {wiz.n === 2 && <><div className="grid grid-cols-2 gap-2">{days.map((dd) => <div key={dd} className="rounded-xl border border-line p-2"><div className="mb-1 text-xs font-bold">{dd}</div><div className="flex flex-wrap gap-1">{["09:00", "09:20", "10:40", "15:00"].map((s) => <button key={s} onClick={() => setWiz({ ...wiz, day: dd, slot: s, n: 3 })} className="rounded-lg bg-primary-soft px-2 py-1 text-xs font-semibold text-primary hover:bg-primary hover:text-white">{s}</button>)}</div></div>)}</div></>}
          {wiz.n === 3 && <><div className="rounded-xl bg-bg p-3 text-sm"><b>{SERVICES.find((s) => s.id === wiz.svc)?.name}</b><br />{wiz.doc}<br />{wiz.day} à {wiz.slot}</div><Field label="Motif (facultatif)"><Input value={wiz.motif} onChange={(e) => setWiz({ ...wiz, motif: e.target.value })} placeholder="Ex. : contrôle, résultats…" /></Field><p className="text-xs text-muted">Votre part estimée : {fcfa(Math.round(10000 * (100 - me.coverageRate) / 100))} (consultation spécialisée, après prise en charge).</p><Btn onClick={() => { setBooked([{ svc: SERVICES.find((s) => s.id === wiz.svc)!.name, doc: wiz.doc, day: wiz.day, slot: wiz.slot }, ...booked]); setWiz(null); toast("Rendez-vous confirmé : rappel par SMS la veille"); }}>Confirmer le rendez-vous</Btn></>}
          {wiz.n > 0 && <button onClick={() => setWiz({ ...wiz, n: wiz.n - 1 })} className="text-sm text-muted">← Retour</button>}
        </div>}
      </Modal>
      <Modal open={!!pi} onClose={() => setPayInv(null)} title={pi ? `Payer la facture ${pi.number}` : ""}>
        {pi && (payStep === 0 ? <><div className="text-sm">Montant : <b className="text-lg text-primary">{fcfa(pi.due - pi.paid)}</b></div><div className="mt-3 grid grid-cols-2 gap-2">{["Wave", "Orange Money"].map((x) => <button key={x} onClick={() => setMethod(x)} className={cx("rounded-xl border-2 py-3 font-semibold", method === x ? "border-primary bg-primary-soft" : "border-line")}>{x}</button>)}</div><Btn className="mt-4 w-full" onClick={() => { setPayStep(1); setTimeout(() => { payAmount(pi.id, pi.due - pi.paid, method); setPayStep(2); }, 1500); }}>Payer</Btn></> : payStep === 1 ? <div className="py-6 text-center text-sm"><div className="mx-auto mb-3 h-10 w-10 animate-spin rounded-full border-4 border-primary border-t-transparent" />Validez le paiement dans votre application {method}…</div> : <div className="py-4 text-center"><div className="text-4xl">✓</div><b className="text-ok">Paiement reçu</b><p className="text-sm text-muted">Reçu envoyé par SMS. Merci.</p><Btn className="mt-3" onClick={() => setPayInv(null)}>Fermer</Btn></div>)}
      </Modal>
    </div>
  );
}
