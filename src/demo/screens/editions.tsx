"use client";
import { useState, type ReactNode } from "react";
import { DRUGS, LAB_TESTS, SERVICES, fullName, type Patient } from "../data";
import { ModuleHead } from "../shell";
import { useDemo } from "../store";
import { Badge, Btn, Input, cx } from "../ui";
import { ResultTable } from "./clinical";
import { DbRapport } from "./deep10";
import { DocSheet, InvoiceDoc, QR, ReceiptDoc, dateOf, printDoc } from "./finance";
import { SesameCard } from "./sesame";

/* ------------------------------------------------------------ en-tête commun */
function Sheet({ title, sub, right, children, footer }: { title: string; sub?: string; right?: ReactNode; children: ReactNode; footer?: string }) {
  return (
    <div className="demo-doc rounded-xl border border-line bg-white p-7 text-[13px] leading-relaxed text-ink shadow-sm">
      <div className="flex items-start justify-between gap-4 border-b-2 border-primary pb-3">
        <div><div className="text-base font-black text-primary">Centre hospitalier de démonstration</div><div className="text-[11px] text-muted">Établissement public de santé · Dakar · Tél. 33 800 00 00</div></div>
        <div className="text-right"><div className="text-lg font-black uppercase">{title}</div>{sub && <div className="text-xs text-muted">{sub}</div>}{right}</div>
      </div>
      <div className="pt-4">{children}</div>
      <div className="mt-6 border-t border-line pt-2 text-[10px] text-muted">{footer ?? "Document généré par Gravity Santé — démonstration, données fictives."}</div>
    </div>
  );
}
const PatientLine = ({ p }: { p: Patient }) => <div className="mb-3"><b>{fullName(p)}</b> · {p.sex === "F" ? "Femme" : "Homme"}, {p.age} ans · IPP {p.ipp} · {p.payer}</div>;

/* ------------------------------------------------------------ documents */
function Ordonnance({ p }: { p: Patient }) {
  const lines = [{ d: "ACT", q: "4 comprimés matin et soir pendant 3 jours" }, { d: "PARA", q: "2 comprimés 3 fois par jour si fièvre, 3 jours" }, { d: "FER", q: "1 comprimé par jour pendant 30 jours" }];
  return <Sheet title="Ordonnance" sub="N° RX-1182 · 16/11/2026" right={<div className="mt-1 flex justify-end"><QR seed="RX-1182" /></div>}><PatientLine p={p} />{p.allergies.length > 0 && <div className="mb-3 rounded bg-danger-soft px-2 py-1 text-xs font-bold text-danger">Allergie : {p.allergies.join(", ")}</div>}<ol className="ml-5 list-decimal">{lines.map((l) => <li key={l.d} className="mb-2"><b>{DRUGS.find((x) => x.code === l.d)?.name}</b><br />{l.q}</li>)}</ol><div className="mt-6 text-right"><b>Dr Cheikh FALL</b><br /><span className="text-xs text-muted">Signature électronique · code pharmacie 4821-77</span></div></Sheet>;
}
function ResultatsLabo({ p }: { p: Patient }) {
  const r = { NFS: { Hémoglobine: 8.4, "Globules blancs": 11.2, Plaquettes: 410 }, CREA: { Créatinine: 9.1 } };
  return <Sheet title="Compte rendu de biologie" sub="Demande L2390 · prélevé le 04/11/2026"><PatientLine p={p} /><ResultTable results={r} /><p className="mt-3 text-xs">Examens : {["NFS", "CREA"].map((c) => LAB_TESTS.find((t) => t.code === c)?.name).join(", ")}.</p><div className="mt-5 text-right"><b>Dr Awa SECK</b>, biologiste<br /><span className="text-xs text-muted">Validation biologique électronique</span></div></Sheet>;
}
function CertificatMedical({ p }: { p: Patient }) {
  return <Sheet title="Certificat médical" sub="16/11/2026"><p>Je soussigné, Dr Cheikh FALL, certifie avoir examiné ce jour {p.sex === "F" ? "Mme" : "M."} <b>{fullName(p)}</b>, né(e) le {p.birth.split("-").reverse().join("/")}, et que son état de santé nécessite un arrêt de travail de <b>5 jours</b>, du 16/11/2026 au 20/11/2026 inclus.</p><p className="mt-3">Certificat établi à la demande de l&apos;intéressé(e) pour servir et valoir ce que de droit.</p><div className="mt-6 text-right"><b>Dr Cheikh FALL</b></div></Sheet>;
}
function CRHospit({ p }: { p: Patient }) {
  return <Sheet title="Compte rendu d'hospitalisation" sub="Médecine interne · du 11/11 au 16/11/2026"><PatientLine p={p} /><p><b>Motif :</b> fièvre et douleurs osseuses.</p><p><b>Diagnostic :</b> paludisme à P. falciparum (CIM-11 1F40) chez une patiente drépanocytaire.</p><p><b>Évolution :</b> apyrexie en 48 h sous traitement, hémoglobine stable.</p><p><b>Traitement de sortie :</b> fer et acide folique, paracétamol si douleur.</p><p><b>Suivi :</b> consultation de contrôle dans 15 jours ; contre-référence au centre de santé de Pikine.</p><div className="mt-5 text-right"><b>Dr Cheikh FALL</b></div></Sheet>;
}
function CRImagerie({ p }: { p: Patient }) {
  return <Sheet title="Compte rendu d'imagerie" sub="Radiographie thoracique · IM-2611"><PatientLine p={p} /><p><b>Indication :</b> fièvre et toux.</p><p><b>Résultat :</b> pas de foyer de condensation, pas d&apos;épanchement pleural, index cardio-thoracique normal.</p><p><b>Conclusion :</b> radiographie thoracique normale.</p><div className="mt-5 text-right"><b>Dr Mbaye SARR</b>, radiologue</div></Sheet>;
}
function CertificatDeces() {
  return <Sheet title="Certificat de décès" sub="DC-0413 · volet administratif"><p>Défunt : <b>Homme, 58 ans</b> · décédé le 15/11/2026 à 06:10 au Centre hospitalier de démonstration.</p><p className="mt-2">Le médecin certifie que le décès est réel et constant et qu&apos;il ne pose pas de problème médico-légal.</p><p className="mt-2 text-xs text-muted">Le volet médical (causes du décès) est confidentiel et transmis séparément.</p><div className="mt-5 text-right"><b>Dr Ibrahima KANE</b></div></Sheet>;
}
function DeclarationNaissance() {
  return <Sheet title="Déclaration de naissance" sub="Transmise à l'état civil · 15/11/2026"><p>Le 15/11/2026 à 05:20 est née au Centre hospitalier de démonstration une enfant de sexe <b>féminin</b>, de <b>Awa FALL</b>, 31 ans.</p><p className="mt-2">Poids de naissance : 3,10 kg · Apgar 9/10.</p><div className="mt-5 text-right"><b>Mariama BA</b>, sage-femme</div></Sheet>;
}
function Bulletin() {
  const L: [string, number][] = [["Salaire de base", 420000], ["Indemnité de logement", 84000], ["Indemnité de sujétion", 63000], ["Primes de garde (6 gardes)", 90000], ["Prime de motivation", 25000]];
  const brut = L.reduce((a, [, v]) => a + v, 0);
  const R: [string, number][] = [["Retenue retraite (FNR)", 50400], ["Impôt sur le revenu", 58000], ["TRIMF", 3000]];
  const net = brut - R.reduce((a, [, v]) => a + v, 0);
  return <Sheet title="Bulletin de paie" sub="Novembre 2026" footer="Taux et barèmes illustratifs pour la démonstration."><div className="mb-3"><b>Khady DIOUF</b> · Infirmière d&apos;État, échelon 4 · Médecine interne · matricule S004</div><table className="w-full"><tbody className="divide-y divide-line">{L.map(([l, v]) => <tr key={l}><td className="py-1">{l}</td><td className="text-right tabular-nums">{v.toLocaleString("fr-FR")} FCFA</td></tr>)}<tr className="font-bold"><td className="py-1">Salaire brut</td><td className="text-right">{brut.toLocaleString("fr-FR")} FCFA</td></tr>{R.map(([l, v]) => <tr key={l} className="text-danger"><td className="py-1">{l}</td><td className="text-right">− {v.toLocaleString("fr-FR")} FCFA</td></tr>)}</tbody></table><div className="mt-3 flex justify-between rounded bg-primary-soft px-3 py-2 text-base"><b>Net à payer</b><b className="text-primary">{net.toLocaleString("fr-FR")} FCFA</b></div></Sheet>;
}
function BonCommande() {
  return <Sheet title="Bon de commande" sub="BC-1183 · 15/11/2026"><p>Fournisseur : <b>Laborex Sénégal</b> · Ligne budgétaire : Titre 2 — médicaments, réactifs et consommables</p><table className="mt-3 w-full"><thead className="text-[11px] uppercase text-muted"><tr><th className="text-left">Article</th><th className="text-right">Qté</th><th className="text-right">Montant</th></tr></thead><tbody className="divide-y divide-line">{[["Réactif glucose (coffret)", 40, 3200000], ["Réactif créatinine (coffret)", 30, 2700000], ["Contrôles de qualité", 12, 1100000], ["Cuvettes de lecture", 200, 4400000]].map(([a, q, m]) => <tr key={a as string}><td className="py-1">{a}</td><td className="text-right">{q}</td><td className="text-right tabular-nums">{(m as number).toLocaleString("fr-FR")} FCFA</td></tr>)}</tbody></table><div className="mt-3 text-right text-base"><b>Total : 11 400 000 FCFA</b></div><p className="mt-3 text-xs text-muted">Crédits disponibles vérifiés · engagement n° ENG-2026-0913</p><div className="mt-4 text-right"><b>Le Directeur</b></div></Sheet>;
}
function Bordereau() {
  return <Sheet title="Bordereau de tiers payant" sub="BD-0413 · 16/11/2026"><p>Organisme : <b>SEN-CSU — Mutuelle de santé de Pikine</b></p><table className="mt-3 w-full"><thead className="text-[11px] uppercase text-muted"><tr><th className="text-left">Facture</th><th className="text-left">Bénéficiaire</th><th className="text-right">Part mutuelle</th></tr></thead><tbody className="divide-y divide-line">{[["26104", "Aminata DIOP", 21600], ["26118", "Moussa NDIAYE", 8000], ["26133", "Fatou SECK", 48000], ["26141", "Ibou FALL", 12000]].map(([f, b, m]) => <tr key={f as string}><td className="py-1">{f}</td><td>{b}</td><td className="text-right tabular-nums">{(m as number).toLocaleString("fr-FR")} FCFA</td></tr>)}</tbody></table><div className="mt-3 text-right text-base"><b>Total : 89 600 FCFA · 4 demandes</b></div><p className="mt-2 text-xs text-muted">Transmis électroniquement ; pièces justificatives jointes à chaque demande.</p></Sheet>;
}
function Ticket() {
  return <div className="demo-doc mx-auto max-w-xs rounded-xl border border-dashed border-line bg-white p-5 text-center font-mono"><div className="text-xs">CENTRE HOSPITALIER DE DÉMONSTRATION</div><div className="my-2 text-5xl font-black">C049</div><div className="text-sm">Caisse</div><div className="mt-2 text-xs">3 personne(s) avant vous<br />Attente estimée : 18 min</div><div className="mt-3 flex justify-center"><QR seed="C049" /></div></div>;
}
function AttestationSejour({ p }: { p: Patient }) {
  return <Sheet title="Attestation d'hospitalisation" sub="16/11/2026"><p>Le Directeur du Centre hospitalier de démonstration atteste que {p.sex === "F" ? "Mme" : "M."} <b>{fullName(p)}</b>, IPP {p.ipp}, a été hospitalisé(e) dans le service de {SERVICES[1].name.toLowerCase()} du 11/11/2026 au 16/11/2026.</p><p className="mt-2">Attestation délivrée pour servir et valoir ce que de droit (employeur, assurance).</p><div className="mt-6 text-right"><b>Le Directeur</b></div></Sheet>;
}
function EtatCsu() {
  return <Sheet title="État récapitulatif des gratuités" sub="Trimestre 4 — 2026 · pour l'Agence de la CSU"><table className="w-full"><thead className="text-[11px] uppercase text-muted"><tr><th className="text-left">Politique</th><th className="text-right">Bénéficiaires</th><th className="text-right">Montant</th></tr></thead><tbody className="divide-y divide-line">{[["Enfants de moins de 5 ans", 2214, "18,4 M"], ["Plan Sésame", 1306, "11,2 M"], ["Césarienne", 214, "9,7 M"], ["Dialyse", 96, "14,1 M"], ["Indigents", 512, "6,3 M"]].map(([a, b, c]) => <tr key={a as string}><td className="py-1">{a}</td><td className="text-right">{(b as number).toLocaleString("fr-FR")}</td><td className="text-right">{c} FCFA</td></tr>)}</tbody></table><div className="mt-3 text-right text-base"><b>Total : 59,7 M FCFA</b></div><div className="mt-5 text-right"><b>L&apos;Agent comptable</b> · <b>Le Directeur</b></div></Sheet>;
}

/* ------------------------------------------------------------ catalogue */
type Ed = { id: string; cat: string; name: string; who: string; render: (p: Patient, d: ReturnType<typeof useDemo>) => ReactNode };
const EDS: Ed[] = [
  { id: "bracelet", cat: "Accueil et admission", name: "Bracelet d'identification et étiquettes", who: "Accueil", render: (p) => <div className="demo-doc flex flex-col gap-3"><div className="flex items-center gap-4 rounded-full border-2 border-line bg-white px-6 py-3"><div className="flex-1"><b>{p.lastName.toUpperCase()} {p.firstName}</b><div className="text-xs">né(e) le {p.birth.split("-").reverse().join("/")} · IPP {p.ipp}</div></div>{p.allergies.length > 0 && <span className="rounded-full bg-danger px-3 py-1 text-xs font-bold text-white">ALLERGIE : {p.allergies.join(", ")}</span>}</div><div className="grid grid-cols-3 gap-2">{[1, 2, 3, 4, 5, 6].map((k) => <div key={k} className="rounded border border-dashed border-line bg-white p-2 font-mono text-[10px]"><b>{p.lastName.toUpperCase()} {p.firstName}</b><br />{p.ipp}</div>)}</div></div> },
  { id: "ticket", cat: "Accueil et admission", name: "Ticket de file d'attente", who: "Borne d'accueil", render: () => <Ticket /> },
  { id: "sesame", cat: "Accueil et admission", name: "Carte Plan Sésame", who: "Accueil", render: (p) => <SesameCard p={p} /> },
  { id: "attestation", cat: "Accueil et admission", name: "Attestation d'hospitalisation", who: "Admissions", render: (p) => <AttestationSejour p={p} /> },
  { id: "ordonnance", cat: "Soins", name: "Ordonnance", who: "Médecin", render: (p) => <Ordonnance p={p} /> },
  { id: "certificat", cat: "Soins", name: "Certificat médical / arrêt de travail", who: "Médecin", render: (p) => <CertificatMedical p={p} /> },
  { id: "crh", cat: "Soins", name: "Compte rendu d'hospitalisation", who: "Médecin", render: (p) => <CRHospit p={p} /> },
  { id: "naissance", cat: "Soins", name: "Déclaration de naissance", who: "Maternité", render: () => <DeclarationNaissance /> },
  { id: "deces", cat: "Soins", name: "Certificat de décès (volet administratif)", who: "Médecin", render: () => <CertificatDeces /> },
  { id: "labo", cat: "Médico-technique", name: "Compte rendu de biologie", who: "Laboratoire", render: (p) => <ResultatsLabo p={p} /> },
  { id: "imagerie", cat: "Médico-technique", name: "Compte rendu d'imagerie", who: "Radiologie", render: (p) => <CRImagerie p={p} /> },
  { id: "facture", cat: "Finances", name: "Facture", who: "Facturation", render: (p, d) => { const inv = d.invoices.find((i) => i.patientId === p.id) ?? d.invoices[0]; return <InvoiceDoc inv={inv} />; } },
  { id: "recu", cat: "Finances", name: "Reçu de paiement", who: "Caisse", render: (_, d) => <ReceiptDoc pay={d.payments[0]} /> },
  { id: "devis", cat: "Finances", name: "Devis", who: "Facturation", render: (p) => <DocSheet title="Devis" number="7001" date="13/11/2026" p={p} lines={[{ label: "Appendicectomie", qty: 1, price: 200000 }, { label: "Journée d'hospitalisation (salle commune)", qty: 3, price: 10000 }]} total={230000} covered={Math.round(230000 * p.coverageRate / 100)} due={230000 - Math.round(230000 * p.coverageRate / 100)} payer={p.payer} footer="Devis valable 30 jours." /> },
  { id: "avoir", cat: "Finances", name: "Avoir", who: "Facturation", render: (p) => <DocSheet title="Avoir" number="AV-9001" date="14/11/2026" p={p} lines={[{ label: "Annulation : acte facturé en double", qty: 1, price: 5000 }]} total={5000} covered={0} due={5000} payer={p.payer} footer="Avoir sur la facture 26030, remboursable en caisse ou imputable sur une prochaine facture." /> },
  { id: "bordereau", cat: "Finances", name: "Bordereau de tiers payant", who: "Facturation", render: () => <Bordereau /> },
  { id: "etatcsu", cat: "Finances", name: "État récapitulatif des gratuités (CSU)", who: "Agence comptable", render: () => <EtatCsu /> },
  { id: "bc", cat: "Achats et RH", name: "Bon de commande", who: "Achats", render: () => <BonCommande /> },
  { id: "paie", cat: "Achats et RH", name: "Bulletin de paie", who: "Ressources humaines", render: () => <Bulletin /> },
  { id: "rapport", cat: "Pilotage", name: "Rapport mensuel de la direction", who: "Direction", render: () => <DbRapport /> },
];
export function Editions() {
  const d = useDemo();
  const [sel, setSel] = useState("ordonnance");
  const [q, setQ] = useState("");
  const p = d.patient("p1")!;
  const e = EDS.find((x) => x.id === sel)!;
  const cats = Array.from(new Set(EDS.map((x) => x.cat)));
  const shown = EDS.filter((x) => !q || x.name.toLowerCase().includes(q.toLowerCase()));
  return (
    <>
      <ModuleHead id="editions" />
      <div className="grid gap-6 xl:grid-cols-[320px_1fr]">
        <div className="flex flex-col gap-3">
          <Input value={q} onChange={(ev) => setQ(ev.target.value)} placeholder="Rechercher un document…" />
          <div className="rounded-2xl border border-line bg-surface p-2">{cats.map((c) => { const list = shown.filter((x) => x.cat === c); return list.length ? <div key={c} className="mb-2"><div className="px-2 pb-1 pt-2 text-[11px] font-bold uppercase tracking-wider text-muted">{c}</div>{list.map((x) => <button key={x.id} onClick={() => setSel(x.id)} className={cx("flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm", sel === x.id ? "bg-primary text-white" : "hover:bg-bg")}><span>{x.name}</span><span className={cx("text-[10px]", sel === x.id ? "text-white/70" : "text-muted")}>{x.who}</span></button>)}</div> : null; })}</div>
          <p className="px-1 text-xs text-muted">{EDS.length} modèles de documents. Chaque document porte un code de vérification et peut être envoyé sur le portail du patient.</p>
        </div>
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2"><div><b className="text-lg">{e.name}</b> <Badge>{e.who}</Badge></div><div className="flex gap-2"><Btn onClick={printDoc}>🖨 Imprimer</Btn><Btn v="secondary" onClick={() => d.toast("Document exporté en PDF et envoyé sur le portail du patient")}>PDF et portail</Btn></div></div>
          <div className="rounded-2xl bg-bg p-4 lg:p-8">{e.render(p, d)}</div>
        </div>
      </div>
    </>
  );
}
export const _ed = [dateOf];
