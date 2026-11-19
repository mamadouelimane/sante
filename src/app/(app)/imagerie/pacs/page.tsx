import Link from "next/link";
import { cookies } from "next/headers";
import { Badge, Card, Field, Input, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr } from "@/lib/format";
import { savePacs } from "./actions";
import { OneTimePacsKey } from "./one-time";

export const metadata = { title: "Liaison PACS / DICOM" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "imagerie"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: s }, { data: hasKey }, { data: ev }] = await Promise.all([
    supabase.from("pacs_settings").select("mode, viewer_url, ae_title, updated_at").maybeSingle(),
    supabase.rpc("pacs_has_key"),
    supabase.from("pacs_events").select("id, kind, accession, status, detail, at, order_id").order("at", { ascending: false }).limit(40),
  ]);
  const flash = (await cookies()).get("gs_cle_pacs")?.value;
  return (
    <>
      <PageHeader title="Liaison PACS / DICOM" subtitle="Liste de travail pour les appareils, rattachement des études, visionneuse web"
        actions={<Link className="text-sm text-primary underline" href="/imagerie">Retour à l&apos;imagerie</Link>} />
      {sp.erreur && <div className="mb-4"><Notice tone="danger">{sp.erreur}</Notice></div>}
      {sp.ok && <div className="mb-4"><Notice tone="ok">Réglages enregistrés.</Notice></div>}
      {flash && <div className="mb-4"><OneTimePacsKey value={flash} /></div>}
      <Notice tone="info">
        Le PACS de l&apos;établissement (Orthanc, dcm4chee…) ou son passerelle interroge <code>GET /api/dicom/worklist?modality=CT</code> et signale chaque étude reçue par
        <code> POST /api/dicom/etude</code> (n° d&apos;accès, StudyInstanceUID), avec l&apos;en-tête <code>X-PACS-Key</code>. Le n° d&apos;accès DICOM est le n° de l&apos;examen (IMG…).
        Les images restent dans le PACS : la plateforme n&apos;en stocke aucune.
      </Notice>
      <Card title="Réglages" className="my-6">
        <form action={savePacs} className="grid gap-3 sm:grid-cols-2">
          <Field label="Connecteur"><Select name="mode" defaultValue={s?.mode ?? "desactive"}><option value="desactive">Désactivé</option><option value="actif">Actif</option></Select></Field>
          <Field label="Titre AE de l'établissement (facultatif)"><Input name="ae_title" defaultValue={s?.ae_title ?? ""} placeholder="GRAVITY_RIS" /></Field>
          <Field label="Adresse de la visionneuse web" hint="{study} est remplacé par le StudyInstanceUID" className="sm:col-span-2"><Input name="viewer_url" defaultValue={s?.viewer_url ?? ""} placeholder="https://pacs.hopital.sn/ohif/viewer?StudyInstanceUIDs={study}" /></Field>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="renew" defaultChecked={!hasKey} className="h-4 w-4" /> {hasKey ? "Générer une nouvelle clé (l'ancienne cesse de fonctionner)" : "Générer la clé du PACS"}</label>
          <div><Submit>Enregistrer</Submit></div>
        </form>
        <div className="mt-3 flex gap-2 text-sm"><Badge tone={s?.mode === "actif" ? "ok" : "neutral"}>{s?.mode === "actif" ? "Actif" : "Désactivé"}</Badge><Badge tone={hasKey ? "info" : "warn"}>{hasKey ? "Clé définie" : "Pas de clé"}</Badge></div>
      </Card>
      <Card title="Derniers échanges avec le PACS">
        <Table head={["Date", "Échange", "N° d'accès", "État", "Détail"]} empty="Aucun échange.">
          {(ev ?? []).map((e) => (
            <tr key={e.id} data-evenement={e.kind}>
              <Td className="text-xs">{dateTimeFr(e.at)}</Td><Td>{e.kind === "worklist" ? "Liste de travail" : "Étude reçue"}</Td>
              <Td className="font-mono text-xs">{e.order_id ? <Link className="text-primary underline" href={`/imagerie/${e.order_id}`}>{e.accession}</Link> : e.accession ?? "—"}</Td>
              <Td><Badge tone={e.status === "ok" ? "ok" : "danger"}>{e.status === "ok" ? "OK" : e.status === "inconnu" ? "Inconnu" : "Erreur"}</Badge></Td><Td className="text-xs">{e.detail}</Td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}
