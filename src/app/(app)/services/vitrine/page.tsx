import Link from "next/link";
import { Button, Card, Field, Input, Notice, PageHeader, Textarea } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { publicServices } from "@/lib/public-services";
import { serviceSlug } from "@/lib/staff-login-path";
import { savePresentation } from "./actions";

export const metadata = { title: "Fiches de présentation" };
const errors: Record<string, string> = {
  adresse: "Choisissez une adresse de fiche valide.",
  contenu: "Vérifiez la taille des champs. Les listes acceptent 20 lignes de 250 caractères chacune.",
  version: "Cette fiche a déjà été modifiée. Vérifiez sa dernière version et recommencez.",
  enregistrement: "L’enregistrement a échoué.",
};

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "direction"]);
  const sp = await searchParams;
  const db = await createClient();
  const demonstration = staff.clinic.is_demo;
  const [{ data: entries, error }, { data: departments }] = await Promise.all([
    db.from("service_publications").select("*").eq("clinic_id", staff.clinic_id).order("name"),
    db.from("departments").select("id, name, code, location, phone").eq("clinic_id", staff.clinic_id).eq("active", true).order("name"),
  ]);
  const department = (departments ?? []).find((d) => d.id === sp.departement || "service-" + d.id === sp.fiche);
  const departmentDefault = department?.code
    ? Array.from(publicServices).find(([, value]) => value.departmentCode === department.code)?.[0] : undefined;
  const slug = serviceSlug(sp.fiche) ?? departmentDefault ?? (department ? `service-${department.id}` : null);
  const entry = (entries ?? []).find((value) => value.slug === slug);
  const base = slug ? publicServices.get(slug) : undefined;
  const editable = Boolean(slug && (entry || base || department || sp.nouvelle));
  const index = new Map(Array.from(publicServices, ([key, value]) => [key, { name: String(value.name), status: "Fiche de démonstration" }]));
  for (const value of entries ?? []) index.set(value.slug, { name: value.name, status: value.published ? "Publiée" : "Privée" });

  return <>
    <PageHeader title="Fiches de présentation" subtitle="Gérez les horaires, les prestations et les informations publiées."
      actions={<Link href="/services" className="text-sm text-primary">← Annuaire des services</Link>} />
    {!demonstration && <Notice tone="info">La vitrine Hôpital Excellence publie le catalogue de l’établissement de démonstration. Les fiches de votre établissement restent accessibles dans cet éditeur.</Notice>}
    {(error || sp.erreur) && <Notice tone="danger">{errors[sp.erreur] ?? "Impossible de charger le registre des fiches."}</Notice>}
    {sp.ok && <Notice tone="ok">{sp.ok === "publie" && demonstration ? "Fiche publiée." : "Fiche enregistrée."}</Notice>}
    <div className="grid gap-6 xl:grid-cols-[minmax(250px,1fr)_minmax(0,2fr)]">
      <div className="space-y-4">
        <Card title="Choisir une fiche">
          <ul className="max-h-[28rem] overflow-auto divide-y divide-line">
            {Array.from(index, ([key, value]) => <li key={key}>
              <Link aria-current={key === slug ? "page" : undefined} href={`?fiche=${key}`} className="flex justify-between gap-3 px-2 py-2 text-sm hover:bg-bg aria-[current=page]:font-bold">
                {value.name}<small className="shrink-0 text-muted">{value.status}</small>
              </Link>
            </li>)}
          </ul>
        </Card>
        <Card title="Depuis un département">
          <ul className="max-h-48 overflow-auto divide-y divide-line">
            {(departments ?? []).map((item) => <li key={item.id}><Link className="block px-2 py-2 text-sm hover:bg-bg" href={`?departement=${item.id}`}>{item.name}</Link></li>)}
          </ul>
        </Card>
      </div>
      <Card title={entry?.name ?? base?.name ?? department?.name ?? "Publication des informations"}>
        {editable && slug ? <form action={savePresentation} className="grid gap-4">
          <input type="hidden" name="slug" value={slug} />
          <input type="hidden" name="version" value={entry?.updated_at ?? ""} />
          <Field label="Nom affiché"><Input name="name" required maxLength={140} defaultValue={entry?.name ?? base?.name ?? department?.name} /></Field>
          <Field label="Présentation publique"><Textarea rows={3} name="description" required maxLength={1200} defaultValue={entry?.description ?? base?.description} /></Field>
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Horaires à jour" hint="Indiquez les jours, les heures et les éventuelles exceptions."><Textarea rows={3} name="hours" maxLength={1000} defaultValue={entry ? entry.hours ?? "" : base?.hours} /></Field>
            <Field label="Responsable habilité à être affiché"><Input name="head" maxLength={160} defaultValue={entry ? entry.head ?? "" : base?.head} /></Field>
            <Field label="Emplacement"><Input name="location" maxLength={200} defaultValue={entry ? entry.location ?? "" : department?.location ?? base?.pole.where} /></Field>
            <Field label="Contact public"><Input name="contact" maxLength={180} defaultValue={entry ? entry.contact ?? "" : department?.phone} /></Field>
            <Field label="Prestations (une par ligne)"><Textarea rows={5} name="services" maxLength={5020} defaultValue={(entry?.services ?? base?.services ?? []).join("\n")} /></Field>
            <Field label="Motifs et diagnostics (un par ligne)"><Textarea rows={5} name="diagnostics" maxLength={5020} defaultValue={(entry?.diagnostics ?? base?.diagnostics ?? []).join("\n")} /></Field>
          </div>
          <Field label="Mission sur la page professionnelle"><Textarea rows={3} name="professional_mission" maxLength={1200} defaultValue={entry?.professional_mission ?? ""} /></Field>
          <Field label="Code du département" hint="Relie la porte professionnelle au tableau de bord interne."><Input name="department_code" maxLength={40} defaultValue={entry?.department_code ?? department?.code ?? base?.departmentCode} /></Field>
          <div className="flex flex-wrap gap-2">
            {demonstration && <Button name="operation" value="publier">Publier la fiche</Button>}
            <Button name="operation" value="prive" variant="secondary">{entry?.published ? "Enregistrer et retirer la version publiée" : "Enregistrer en privé"}</Button>
            {demonstration && (entry?.published || base) && <Link className="self-center text-sm text-primary" href={`/bienvenue/services/${slug}`}>Voir la fiche publique</Link>}
          </div>
        </form> : <p className="text-sm text-muted">Sélectionnez un service du catalogue ou un département de l’établissement.</p>}
      </Card>
    </div>
  </>;
}
