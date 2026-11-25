import { createClient } from "@/lib/supabase/server";
import { dateFr, unitFr } from "@/lib/format";
import { DOC_KIND } from "@/lib/documents";
import { verifyEsig } from "@/lib/esig-verify";

export const dynamic = "force-dynamic";
export const metadata = { title: "Vérification d'un document ou d'une ordonnance" };

type R = { kind: string; title: string; number: number; issued_at: string; clinic: string; author: string | null; patient_initials: string; start_date: string | null; end_date: string | null; valid: boolean; cancelled_at: string | null };

/** Page publique : authentifie un document médical à partir du code imprimé (sans donnée médicale). */
export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const supabase = await createClient();
  const { data } = await supabase.rpc("verify_document", { p_code: code });
  const d = ((data ?? []) as R[])[0];
  if (!d) {
    // même adresse de vérification pour les ordonnances
    const { data: rx } = await supabase.rpc("verify_prescription", { p_code: code });
    if (rx) return <Prescription rx={rx as Rx} />;
    const { data: cr } = await supabase.rpc("verify_report", { p_code: code });
    if (cr) { const c = cr as Cr; return <Report r={c} esigOk={c.esig ? await verifyEsig(c.esig.public_jwk, c.esig.payload, c.esig.signature) : null} />; }
    const { data: cd } = await supabase.rpc("verify_civil_declaration", { p_code: code });
    if (cd) return <Civil d={cd as Cd} />;
    const { data: dc } = await supabase.rpc("verify_death", { p_code: code });
    if (dc) return <Death d={dc as Dc} />;
    const { data: iv } = await supabase.rpc("verify_invoice", { p_code: code });
    if (iv) return <Invoice i={iv as Iv} />;
    if (/^F[CL]-/i.test(code)) {
      const { data: fc } = await supabase.rpc("verify_training_certificate", { p_code: code });
      if (fc) return <Training t={fc as Fc} />;
    }
  }
  return (
    <main className="mx-auto max-w-lg px-4 py-16">
      <div className="text-xs uppercase tracking-widest text-muted">Gravity Santé · vérification</div>
      {!d ? (
        <div className="mt-4 rounded-xl border-2 border-danger bg-white p-6" data-verify="inconnu">
          <h1 className="text-xl font-bold text-danger">Document inconnu</h1>
          <p className="mt-2 text-sm">Aucun document ne correspond au code {code.toUpperCase()}. Ce document n&apos;a pas été délivré par un établissement utilisant Gravity Santé, ou le code est mal recopié.</p>
        </div>
      ) : (
        <div className={`mt-4 rounded-xl border-2 bg-white p-6 ${d.valid ? "border-ok" : "border-danger"}`} data-verify={d.valid ? "valide" : "annule"}>
          <h1 className={`text-xl font-bold ${d.valid ? "text-ok" : "text-danger"}`}>{d.valid ? "Document authentique" : "Document annulé"}</h1>
          <dl className="mt-4 space-y-1 text-sm">
            <div><dt className="inline text-muted">Document : </dt><dd className="inline">{DOC_KIND[d.kind] ?? d.title} n° {d.number}</dd></div>
            <div><dt className="inline text-muted">Délivré le : </dt><dd className="inline">{dateFr(d.issued_at)}</dd></div>
            <div><dt className="inline text-muted">Par : </dt><dd className="inline">{d.author ?? "—"}, {d.clinic}</dd></div>
            <div><dt className="inline text-muted">Patient : </dt><dd className="inline">{d.patient_initials}</dd></div>
            {d.start_date && <div><dt className="inline text-muted">Période : </dt><dd className="inline">du {dateFr(d.start_date)} au {dateFr(d.end_date)}</dd></div>}
            {!d.valid && <div className="font-semibold text-danger">Annulé le {dateFr(d.cancelled_at)}</div>}
          </dl>
          <p className="mt-4 text-xs text-muted">Pour des raisons de confidentialité, seules les initiales du patient sont affichées. Comparez avec le document présenté.</p>
        </div>
      )}
    </main>
  );
}

type Rx = { number: number; issued_at: string; clinic: string; prescriber: string | null; patient_initials: string; birth_year: number | null; status: string; expires_on: string;
  items: { dci: string; strength: string | null; form: string; unit: string; quantity: number; dispensed: number; posology: string }[] };

function Prescription({ rx }: { rx: Rx }) {
  const expired = new Date(rx.expires_on + "T23:59:59") < new Date();
  const state = rx.status === "annulee" ? "annulee" : expired ? "expiree" : rx.status === "dispensee" ? "delivree" : "valide";
  const head = { valide: ["Ordonnance authentique", "text-ok", "border-ok"], delivree: ["Ordonnance authentique · déjà délivrée en totalité", "text-warn", "border-warn"],
    annulee: ["Ordonnance annulée par le prescripteur", "text-danger", "border-danger"], expiree: ["Ordonnance expirée", "text-danger", "border-danger"] }[state];
  return (
    <main className="mx-auto max-w-lg px-4 py-16">
      <div className="text-xs uppercase tracking-widest text-muted">Gravity Santé · vérification</div>
      <div className={`mt-4 rounded-xl border-2 bg-white p-6 ${head[2]}`} data-verify={`ordonnance-${state}`}>
        <h1 className={`text-xl font-bold ${head[1]}`}>{head[0]}</h1>
        <dl className="mt-4 space-y-1 text-sm">
          <div><dt className="inline text-muted">Ordonnance : </dt><dd className="inline">n° {rx.number} du {dateFr(rx.issued_at)}</dd></div>
          <div><dt className="inline text-muted">Prescripteur : </dt><dd className="inline">{rx.prescriber ?? "—"}, {rx.clinic}</dd></div>
          <div><dt className="inline text-muted">Patient : </dt><dd className="inline">{rx.patient_initials}{rx.birth_year ? `, né(e) en ${rx.birth_year}` : ""}</dd></div>
          <div><dt className="inline text-muted">Valable jusqu&apos;au : </dt><dd className="inline">{dateFr(rx.expires_on)}</dd></div>
        </dl>
        <table className="mt-4 w-full text-left text-sm">
          <thead><tr className="border-b border-line text-xs text-muted"><th className="py-1">Médicament</th><th>Prescrit</th><th>Déjà délivré</th></tr></thead>
          <tbody>
            {rx.items.map((i, k) => (
              <tr key={k} className="border-b border-line align-top" data-ligne={i.dci}>
                <td className="py-1.5"><b>{i.dci}</b> {i.strength} <span className="text-muted">({i.form})</span><div className="text-xs text-muted">{i.posology}</div></td>
                <td>{i.quantity} {unitFr(i.unit, i.quantity)}</td>
                <td className={i.dispensed >= i.quantity ? "font-semibold text-warn" : ""}>{i.dispensed}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-4 text-xs text-muted">Comparez cette liste avec l&apos;ordonnance présentée : tout médicament ajouté ou toute quantité modifiée signale une falsification. Les quantités déjà délivrées l&apos;ont été par la pharmacie de l&apos;établissement.</p>
      </div>
    </main>
  );
}

type Cr = { number: number; title: string; kind: string; clinic: string; signer: string | null; signed_at: string | null; patient_initials: string; status: string; hash: string | null; intact: boolean; amended: boolean;
  esig: { signature: string; at: string; fingerprint: string; public_jwk: JsonWebKey; algorithm: string; revoked_at: string | null; payload: string } | null };

function Report({ r, esigOk }: { r: Cr; esigOk: boolean | null }) {
  const state = r.status !== "signe" ? "non-signe" : r.intact ? "intact" : "altere";
  const head = { intact: ["Compte rendu authentique et intact", "text-ok", "border-ok"], altere: ["Compte rendu ALTÉRÉ : son contenu ne correspond plus à la signature", "text-danger", "border-danger"],
    "non-signe": ["Compte rendu non signé", "text-danger", "border-danger"] }[state];
  return (
    <main className="mx-auto max-w-lg px-4 py-16">
      <div className="text-xs uppercase tracking-widest text-muted">Gravity Santé · vérification</div>
      <div className={`mt-4 rounded-xl border-2 bg-white p-6 ${head[2]}`} data-verify={`cr-${state}`}>
        <h1 className={`text-xl font-bold ${head[1]}`}>{head[0]}</h1>
        <dl className="mt-4 space-y-1 text-sm">
          <div><dt className="inline text-muted">Compte rendu : </dt><dd className="inline">n° {r.number} · {r.title}</dd></div>
          <div><dt className="inline text-muted">Signé par : </dt><dd className="inline">{r.signer ?? "—"}, {r.clinic}{r.signed_at ? `, le ${dateFr(r.signed_at)}` : ""}</dd></div>
          <div><dt className="inline text-muted">Patient : </dt><dd className="inline">{r.patient_initials}</dd></div>
          {r.amended && <div className="font-semibold text-warn">Un addendum signé complète ce compte rendu : demandez-le à l&apos;établissement.</div>}
        </dl>
        {r.esig && (
          <div className={`mt-4 rounded-lg border p-3 text-sm ${esigOk && r.intact ? "border-ok" : "border-danger"}`} data-esig-verify={esigOk && r.intact ? "valide" : "invalide"}>
            <b className={esigOk && r.intact ? "text-ok" : "text-danger"}>{esigOk && r.intact ? "Signature électronique avancée valide" : "Signature électronique avancée INVALIDE"}</b>
            <div className="mt-1 text-xs text-muted">ECDSA P-256 / SHA-256 · apposée le {dateFr(r.esig.at)} · clé <span className="font-mono">{r.esig.fingerprint.slice(0, 16)}…</span>{r.esig.revoked_at ? ` · clé révoquée depuis le ${dateFr(r.esig.revoked_at)} (signature antérieure)` : ""}</div>
          </div>)}
        {r.hash && <p className="mt-4 break-all text-xs text-muted">Empreinte SHA-256 : <span className="font-mono">{r.hash}</span></p>}
        <p className="mt-2 text-xs text-muted">Le contenu médical n&apos;est pas affiché : comparez l&apos;empreinte avec celle imprimée sur le document.</p>
      </div>
    </main>
  );
}

type Cd = { kind: string; number: string; clinic: string; status: string; reference: string | null; created_at: string; initials: string; date: string | null };
function Civil({ d }: { d: Cd }) {
  const ST: Record<string, string> = { a_transmettre: "préparée, pas encore transmise", transmise: "transmise au centre d'état civil", enregistree: "enregistrée par l'état civil", rejetee: "rejetée par l'état civil" };
  return (
    <main className="mx-auto max-w-lg px-4 py-16">
      <div className="text-xs uppercase tracking-widest text-muted">Gravity Santé · vérification</div>
      <div className="mt-4 rounded-xl border-2 border-ok bg-white p-6" data-verify={`etat-civil-${d.status}`}>
        <h1 className="text-xl font-bold text-ok">Déclaration de {d.kind === "naissance" ? "naissance" : "décès"} authentique</h1>
        <dl className="mt-4 space-y-1 text-sm">
          <div><dt className="inline text-muted">Déclaration : </dt><dd className="inline">n° {d.number}, {d.clinic}</dd></div>
          <div><dt className="inline text-muted">{d.kind === "naissance" ? "Enfant" : "Personne décédée"} : </dt><dd className="inline">{d.initials}{d.date ? `, ${d.kind === "naissance" ? "né(e)" : "décédé(e)"} le ${dateFr(d.date)}` : ""}</dd></div>
          <div><dt className="inline text-muted">État : </dt><dd className="inline">{ST[d.status]}{d.reference ? ` (référence ${d.reference})` : ""}</dd></div>
        </dl>
      </div>
    </main>
  );
}

type Dc = { number: number; clinic: string; died_at: string; certifier: string | null; certified_at: string | null; deceased: string; birth_year: number | null; sex: string | null; status: string; obstacle: boolean };

function Death({ d }: { d: Dc }) {
  const ok = d.status === "certifie";
  return (
    <main className="mx-auto max-w-lg px-4 py-16">
      <div className="text-xs uppercase tracking-widest text-muted">Gravity Santé · vérification</div>
      <div className={`mt-4 rounded-xl border-2 bg-white p-6 ${ok ? "border-ok" : "border-danger"}`} data-verify={ok ? "deces-authentique" : "deces-non-signe"}>
        <h1 className={`text-xl font-bold ${ok ? "text-ok" : "text-danger"}`}>{ok ? "Certificat de décès authentique" : "Certificat de décès non signé"}</h1>
        <dl className="mt-4 space-y-1 text-sm">
          <div><dt className="inline text-muted">Certificat : </dt><dd className="inline">n° {d.number}, {d.clinic}</dd></div>
          <div><dt className="inline text-muted">Défunt : </dt><dd className="inline">{d.deceased}{d.birth_year ? `, né(e) en ${d.birth_year}` : ""}</dd></div>
          <div><dt className="inline text-muted">Décès le : </dt><dd className="inline">{dateFr(d.died_at)}</dd></div>
          {ok && <div><dt className="inline text-muted">Signé par : </dt><dd className="inline">{d.certifier}, le {dateFr(d.certified_at)}</dd></div>}
          <div className={d.obstacle ? "font-semibold text-danger" : ""}><dt className="inline text-muted">Obstacle médico-légal : </dt><dd className="inline">{d.obstacle ? "OUI" : "non"}</dd></div>
        </dl>
        <p className="mt-4 text-xs text-muted">Les causes médicales du décès ne sont jamais affichées.</p>
      </div>
    </main>
  );
}

type Iv = { number: number; clinic: string; issued_at: string; total: number; payer_amount: number; patient_amount: number; paid: number; status: string; patient_initials: string; payments: { at: string; amount: number; method: string }[] };
const F = (n: number) => `${new Intl.NumberFormat("fr-FR").format(n)} F CFA`;

function Invoice({ i }: { i: Iv }) {
  const cancelled = i.status === "annulee";
  return (
    <main className="mx-auto max-w-lg px-4 py-16">
      <div className="text-xs uppercase tracking-widest text-muted">Gravity Santé · vérification</div>
      <div className={`mt-4 rounded-xl border-2 bg-white p-6 ${cancelled ? "border-danger" : "border-ok"}`} data-verify={cancelled ? "facture-annulee" : `facture-${i.status}`}>
        <h1 className={`text-xl font-bold ${cancelled ? "text-danger" : "text-ok"}`}>{cancelled ? "Facture ANNULÉE" : i.status === "payee" ? "Reçu authentique : facture réglée" : "Facture authentique"}</h1>
        <dl className="mt-4 space-y-1 text-sm">
          <div><dt className="inline text-muted">Facture : </dt><dd className="inline">n° {String(i.number).padStart(5, "0")}, {i.clinic}, du {dateFr(i.issued_at)}</dd></div>
          <div><dt className="inline text-muted">Patient : </dt><dd className="inline">{i.patient_initials}</dd></div>
          <div><dt className="inline text-muted">Total : </dt><dd className="inline" data-total={i.total}>{F(i.total)}{i.payer_amount ? ` (organisme ${F(i.payer_amount)}, patient ${F(i.patient_amount)})` : ""}</dd></div>
          <div><dt className="inline text-muted">Payé par le patient : </dt><dd className="inline">{F(i.paid)}</dd></div>
        </dl>
        {i.payments.length > 0 && <ul className="mt-3 text-sm">{i.payments.map((p, k) => <li key={k}>{dateFr(p.at)} · {F(p.amount)} ({p.method})</li>)}</ul>}
        <p className="mt-4 text-xs text-muted">Comparez ces montants avec le document présenté : toute différence signale une falsification.</p>
      </div>
    </main>
  );
}

type Fc = { agent: string; formation: string; heures: number; date: string; etablissement: string; valable_jusqu_au: string | null };
function Training({ t }: { t: Fc }) {
  const valid = !t.valable_jusqu_au || t.valable_jusqu_au >= new Date().toISOString().slice(0, 10);
  return (
    <main className="mx-auto max-w-lg px-4 py-16">
      <div className="text-xs uppercase tracking-widest text-muted">Gravity Santé · vérification</div>
      <div className={`mt-4 rounded-xl border-2 bg-white p-6 ${valid ? "border-ok" : "border-warn"}`} data-verify={valid ? "formation" : "formation-expiree"}>
        <h1 className={`text-xl font-bold ${valid ? "text-ok" : "text-warn"}`}>{valid ? "Attestation de formation authentique" : "Attestation authentique, validité dépassée"}</h1>
        <dl className="mt-4 space-y-1 text-sm">
          <div><dt className="inline text-muted">Agent : </dt><dd className="inline font-semibold">{t.agent}</dd></div>
          <div><dt className="inline text-muted">Formation : </dt><dd className="inline">{t.formation} ({t.heures} h)</dd></div>
          <div><dt className="inline text-muted">Suivie le : </dt><dd className="inline">{dateFr(t.date)}</dd></div>
          {t.valable_jusqu_au && <div><dt className="inline text-muted">Valable jusqu&apos;au : </dt><dd className="inline">{dateFr(t.valable_jusqu_au)}</dd></div>}
          <div><dt className="inline text-muted">Établissement : </dt><dd className="inline">{t.etablissement}</dd></div>
        </dl>
      </div>
    </main>
  );
}
