import Link from "next/link";
import { Badge, Card, Field, Input, LinkButton, Notice, PageHeader, Select, Table, Td, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, todayISO } from "@/lib/format";
import { COMM_TEAM, MAIL_CATEGORY, MAIL_CHANNEL, MAIL_OFFICE, MAIL_STATUS } from "@/lib/communication";
import { CommNav } from "../nav";
import { registerMail } from "../actions";

export const metadata = { title: "Courrier" };
type M = { id: string; number: string; direction: string; mail_date: string; correspondent: string; subject: string; category: string; status: string; urgent: boolean; confidential: boolean; due_date: string | null; department: { name: string } | null; assignee: { full_name: string } | null };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await getStaff();
  const sp = await searchParams;
  const office = can(staff, MAIL_OFFICE);
  const supabase = await createClient();
  const vue = sp.vue ?? "entrant";
  const form = vue === "enregistrer" || vue === "rediger";
  let q = supabase.from("mail_items").select("id, number, direction, mail_date, correspondent, subject, category, status, urgent, confidential, due_date, department:departments(name), assignee:profiles!mail_items_assignee_id_fkey(full_name)")
    .order("created_at", { ascending: false }).limit(300);
  if (vue === "entrant" || vue === "sortant") q = q.eq("direction", vue);
  if (sp.statut && MAIL_STATUS[sp.statut]) q = q.eq("status", sp.statut);
  if (vue === "moi") q = q.eq("assignee_id", staff.id).in("status", ["impute", "en_traitement"]);
  if (sp.q) q = q.or(`subject.ilike.%${sp.q.replace(/[%,()]/g, "")}%,correspondent.ilike.%${sp.q.replace(/[%,()]/g, "")}%,number.ilike.%${sp.q.replace(/[%,()]/g, "")}%`);
  const { data } = form ? { data: [] } : await q;
  const rows = (data ?? []) as unknown as M[];
  const today = todayISO();
  const tabs: [string, string][] = [["entrant", "Courrier arrivé"], ["sortant", "Courrier départ"], ["moi", "Imputé à moi"], ...(office ? [["enregistrer", "+ Enregistrer un courrier arrivé"] as [string, string]] : []), ["rediger", "+ Rédiger un courrier"]];
  return (
    <>
      <PageHeader title="Courrier" subtitle="Registre du courrier arrivé et départ : enregistrement, imputation, traitement, réponse signée et expédition" />
      <CommNav current="/communication/courrier" team={can(staff, COMM_TEAM)} />
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="mb-4 flex flex-wrap gap-4 text-sm">{tabs.map(([k, l]) => <Link key={k} href={`?vue=${k}`} className={vue === k ? "font-semibold text-primary" : "text-muted"}>{l}</Link>)}</div>
      {form ? (
        <form action={registerMail} className="space-y-6" data-mail-form={vue}>
          <input type="hidden" name="direction" value={vue === "enregistrer" ? "entrant" : "sortant"} />
          <Card title={vue === "enregistrer" ? "Enregistrer un courrier arrivé" : "Rédiger un courrier départ"}>
            <div className="grid gap-4 sm:grid-cols-4">
              <Field label={vue === "enregistrer" ? "Expéditeur" : "Destinataire"} className="sm:col-span-2"><Input name="correspondent" required placeholder="Ex. Ministère de la Santé et de l'Action sociale" /></Field>
              <Field label="Adresse" className="sm:col-span-2"><Input name="address" /></Field>
              <Field label="Objet" className="sm:col-span-2"><Input name="subject" required /></Field>
              <Field label="Catégorie"><Select name="category" defaultValue="administration">{Object.entries(MAIL_CATEGORY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
              <Field label={vue === "enregistrer" ? "Date du courrier" : "Date"}><Input type="date" name="mail_date" defaultValue={today} /></Field>
              {vue === "enregistrer" && <>
                <Field label="Arrivé par"><Select name="channel">{Object.entries(MAIL_CHANNEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
                <Field label="Référence de l'expéditeur"><Input name="ref" placeholder="N° 0451/MSAS/DPM" /></Field>
                <Field label="Scan du courrier (PDF ou photo)" className="sm:col-span-2"><Input type="file" name="file" accept="application/pdf,image/jpeg,image/png,image/webp" /></Field>
                <Field label="Résumé" className="sm:col-span-4"><Textarea name="summary" rows={3} placeholder="Ce que demande le courrier, délai éventuel" /></Field>
              </>}
              {vue === "rediger" && <Field label="Texte du courrier" className="sm:col-span-4"><Textarea name="body" rows={12} defaultValue={"Madame, Monsieur,\n\n\n\nVeuillez agréer, Madame, Monsieur, l'expression de notre considération distinguée."} /></Field>}
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="urgent" value="1" /> Urgent</label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="confidential" value="1" /> Confidentiel (direction et destinataire seulement)</label>
            </div>
          </Card>
          <Submit data-register-mail>{vue === "enregistrer" ? "Enregistrer" : "Créer le projet"}</Submit>
        </form>
      ) : (<>
        <form className="mb-4 flex flex-wrap gap-2"><input type="hidden" name="vue" value={vue} />
          <Input name="q" defaultValue={sp.q ?? ""} placeholder="Objet, correspondant, numéro" className="w-72" />
          <Select name="statut" defaultValue={sp.statut ?? ""} className="w-auto"><option value="">Tous les états</option>{Object.entries(MAIL_STATUS).filter(([k]) => (vue === "sortant" ? ["brouillon", "en_validation", "valide", "envoye", "rejete"] : ["enregistre", "impute", "en_traitement", "repondu", "classe"]).includes(k)).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select>
          <button className="h-10 rounded-[10px] border border-line-strong bg-surface px-3 text-sm font-semibold">Filtrer</button>
          {vue === "sortant" && <LinkButton variant="secondary" href="?vue=rediger">+ Rédiger</LinkButton>}
        </form>
        <Card>
          <Table head={["N°", "Date", vue === "sortant" ? "Destinataire" : "Expéditeur", "Objet", "Imputation", "État"]} empty="Aucun courrier.">
            {rows.map((m) => (
              <tr key={m.id} data-mail={m.number}>
                <Td><Link className="font-semibold text-primary" href={`/communication/courrier/${m.id}`}>{m.number}</Link></Td>
                <Td className="whitespace-nowrap text-sm">{dateFr(m.mail_date)}</Td>
                <Td className="text-sm">{m.correspondent}<div className="text-xs text-muted">{MAIL_CATEGORY[m.category]}</div></Td>
                <Td className="text-sm">{m.confidential && <Badge tone="danger">Confidentiel</Badge>} {m.urgent && <Badge tone="warn">Urgent</Badge>} {m.subject}</Td>
                <Td className="text-sm">{m.assignee?.full_name ?? m.department?.name ?? "—"}{m.due_date && <div className={`text-xs ${m.due_date < today && ["impute", "en_traitement"].includes(m.status) ? "font-semibold text-danger" : "text-muted"}`}>avant le {dateFr(m.due_date)}</div>}</Td>
                <Td><Badge tone={MAIL_STATUS[m.status].tone}>{MAIL_STATUS[m.status].label}</Badge></Td>
              </tr>))}
          </Table>
        </Card>
      </>)}
    </>
  );
}
