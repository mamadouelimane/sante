import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { Badge, Card, LinkButton, Notice, PageHeader } from "@/components/ui";
import { Submit } from "@/components/submit";
import { PrintButton } from "@/components/print-button";
import { PrintHeader } from "@/components/print-header";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr } from "@/lib/format";
import { qrSvg } from "@/lib/qr";
import { transmit } from "../actions";
import { CIVIL_STATUS as ST } from "@/lib/civil";

export const metadata = { title: "Déclaration d'état civil" };
const LABEL: Record<string, string> = {
  enfant_prenom: "Prénom de l'enfant", enfant_nom: "Nom de l'enfant", sexe: "Sexe", rang: "Rang de naissance", ne_le: "Né(e) le", lieu: "Lieu", adresse_lieu: "Adresse du lieu",
  region: "Région", district: "District", mere_prenom: "Prénom de la mère", mere_nom: "Nom de la mère", mere_naissance: "Mère née le", mere_nin: "NIN de la mère", mere_adresse: "Domicile de la mère",
  pere_prenom: "Prénom du père", pere_nom: "Nom du père", pere_nin: "NIN du père", defunt_prenom: "Prénom", defunt_nom: "Nom", nin: "NIN", adresse: "Domicile",
  decede_le: "Décédé(e) le", etablissement: "Établissement", obstacle_medico_legal: "Obstacle médico-légal", medecin_certificateur: "Médecin certificateur", declarant: "Déclarant",
};
const OK: Record<string, string> = { prepare: "Déclaration préparée : vérifiez-la, puis transmettez-la ou imprimez-la.", transmise: "Déclaration transmise au centre d'état civil.", enregistree: "Déclaration enregistrée par l'état civil." };
const val = (k: string, v: unknown) => (typeof v === "boolean" ? (v ? "oui" : "non") : k === "sexe" ? (v === "F" ? "Féminin" : v === "M" ? "Masculin" : String(v)) : /_le$|naissance$/.test(k) && typeof v === "string" ? (v.length > 10 ? dateTimeFr(v) : dateFr(v)) : String(v));

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "medecin", "infirmier", "accueil"]);
  const { id } = await params; const sp = await searchParams;
  const { data: d } = await (await createClient()).from("civil_declarations").select("*").eq("id", id).maybeSingle();
  if (!d) notFound();
  const h = await headers();
  const qr = await qrSvg(`${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}/verifier/${d.verification_code}`);
  return (
    <>
      <div className="no-print">
        <PageHeader title={`Déclaration de ${d.kind === "naissance" ? "naissance" : "décès"} n° ${d.number}`} subtitle={`Préparée le ${dateTimeFr(d.created_at)}`}
          actions={<><LinkButton variant="secondary" href="/etat-civil">Toutes les déclarations</LinkButton><PrintButton label="Imprimer la déclaration" /></>} />
        {sp.ok && OK[sp.ok] && <Notice tone="ok">{OK[sp.ok]}</Notice>}
        {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-2" data-civil-status={d.status}><Badge tone={ST[d.status][1]}>{ST[d.status][0]}</Badge>{d.reference && <span className="font-mono text-xs">référence {d.reference}</span>}{d.error && <span className="text-sm text-danger">{d.error}</span>}</div>
      <Card className="print-area">
        <div className="hidden print:block">
          <PrintHeader clinic={staff.clinic} title={`Déclaration de ${d.kind === "naissance" ? "naissance" : "décès"}`}
            right={<p>N° {d.number}<br />Préparée le {dateTimeFr(d.created_at)}</p>} />
        </div>
        <div className="flex flex-wrap justify-between gap-6">
          <dl className="grid w-full min-w-0 flex-1 basis-64 gap-x-6 gap-y-1 text-sm wrap-anywhere sm:grid-cols-2">
            {Object.entries(d.data as Record<string, unknown>).filter(([k]) => LABEL[k]).map(([k, v]) => <div key={k}><dt className="text-xs text-muted">{LABEL[k]}</dt><dd>{val(k, v)}</dd></div>)}
          </dl>
          <div className="text-center"><div className="h-28 w-28" dangerouslySetInnerHTML={{ __html: qr }} /><div className="mt-1 font-mono text-xs">{d.verification_code}</div></div>
        </div>
        {["a_transmettre", "rejetee"].includes(d.status) && <form action={transmit.bind(null, d.id)} className="mt-4 border-t border-line pt-4 print:hidden"><Submit data-transmit>Transmettre au centre d&apos;état civil</Submit></form>}
      </Card>
    </>
  );
}
