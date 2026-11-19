import { notFound } from "next/navigation";
import { Badge, Card, Field, Input, LinkButton, Notice, PageHeader } from "@/components/ui";
import { Submit } from "@/components/submit";
import { IcdDatalist } from "@/components/diagnoses-panel";
import { can, getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { logAccess } from "@/lib/refs";
import { age, dateTimeFr, fullName } from "@/lib/format";
import { AUTOPSY, MANNER, PLACE, PREGNANCY } from "@/lib/deaths";
import { DeathFields } from "../death-form";
import { certifyDeath, saveDeath } from "../actions";

export const metadata = { title: "Certificat de décès" };
const OK: Record<string, string> = { cree: "Brouillon enregistré.", enregistre: "Brouillon enregistré.", certifie: "Certificat signé : le décès est reporté sur le dossier, le séjour et les urgences." };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const staff = await getStaff();
  if (!can(staff, ["admin", "medecin", "infirmier", "direction", "accueil"])) notFound();
  const supabase = await createClient();
  const { data: d } = await supabase.from("death_certificates").select("*, patient:patients(id, first_name, last_name, file_number, birth_date, sex)").eq("id", id).maybeSingle();
  if (!d) notFound();
  const p = d.patient as { id: string; first_name: string; last_name: string; file_number: string; birth_date: string | null; sex: string | null };
  const codes = ["a", "b", "c", "d"].map((l) => d[`cause_${l}_icd`]).filter(Boolean) as string[];
  const { data: icd } = codes.length ? await supabase.from("icd10").select("code, label").in("code", [...codes, d.underlying_icd].filter(Boolean)) : { data: [] };
  const labels = Object.fromEntries((icd ?? []).map((x) => [x.code, x.label]));
  const draft = d.status === "brouillon";
  const doctor = can(staff, ["admin", "medecin"]);
  const medical = can(staff, ["admin", "medecin", "direction"]);
  const a = age(p.birth_date);
  await logAccess(p.id, "certificat_deces", id);
  return (
    <>
      <PageHeader title={`Certificat de décès n° ${d.number}`} subtitle={`${fullName(p)} · ${p.file_number} · décédé(e) le ${dateTimeFr(d.died_at)}`}
        actions={<>
          <LinkButton variant="secondary" href={`/patients/${p.id}`}>Dossier patient</LinkButton>
          {!draft && <LinkButton variant="secondary" href={`/deces/${id}/imprimer`}>Imprimer</LinkButton>}
          <LinkButton variant="secondary" href="/morgue">Morgue</LinkButton>
        </>} />
      {sp.ok && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="mb-4 flex flex-wrap gap-2">
        {draft ? <Badge tone="warn">Brouillon</Badge> : <span data-certifie><Badge tone="ok">Signé par {d.certifier_name} le {dateTimeFr(d.certified_at)}</Badge></span>}
        {d.medicolegal_obstacle && <Badge tone="danger">Obstacle médico-légal</Badge>}
      </div>
      {draft && doctor ? (
        <Card>
          <form action={saveDeath.bind(null, id)} className="flex flex-col gap-4">
            <DeathFields d={d} labels={labels} femaleOfAge={p.sex === "F" && a !== null && a >= 10 && a <= 54} />
            <div><Submit variant="secondary">Enregistrer le brouillon</Submit></div>
            <div className="flex flex-wrap items-end gap-3 border-t border-line pt-4">
              <Field label="Mot de passe (signature du médecin)"><Input type="password" name="password" autoComplete="current-password" /></Field>
              <Submit formAction={certifyDeath.bind(null, id)}>Signer le certificat</Submit>
            </div>
          </form>
          <IcdDatalist />
        </Card>
      ) : (
        <Card title="Certificat">
          <dl className="grid gap-2 text-sm sm:grid-cols-2">
            <div><dt className="text-muted">Lieu</dt><dd>{PLACE[d.place]}</dd></div>
            {medical && <div><dt className="text-muted">Circonstances</dt><dd>{MANNER[d.manner]}</dd></div>}
          </dl>
          {medical ? (
            <div className="mt-4 text-sm" data-causes>
              {["a", "b", "c", "d"].filter((l) => d[`cause_${l}`]).map((l) => (
                <p key={l}><b>{l})</b> {d[`cause_${l}`]} {d[`cause_${l}_icd`] && <span className="font-mono text-xs">[{d[`cause_${l}_icd`]}]</span>} {d[`interval_${l}`] && <span className="text-muted">· {d[`interval_${l}`]}</span>}</p>
              ))}
              {d.contributing && <p className="mt-2"><b>Partie II :</b> {d.contributing}</p>}
              <p className="mt-2"><b>Cause initiale :</b> <span className="font-mono">{d.underlying_icd}</span> {labels[d.underlying_icd] ?? ""}</p>
              <p className="mt-2 text-muted">Autopsie : {AUTOPSY[d.autopsy]}{d.pregnancy ? ` · Grossesse : ${PREGNANCY[d.pregnancy]}` : ""}</p>
            </div>
          ) : <p className="mt-3 text-sm text-muted" data-causes-masquees>Les causes médicales du décès sont réservées aux médecins.</p>}
        </Card>
      )}
    </>
  );
}
