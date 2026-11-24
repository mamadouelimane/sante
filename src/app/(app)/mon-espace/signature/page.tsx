import { Card, PageHeader } from "@/components/ui";
import { getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr } from "@/lib/format";
import { KeyTool } from "./key-tool";

export const metadata = { title: "Signature électronique" };

export default async function Page() {
  await getStaff();
  const { data } = await (await createClient()).rpc("my_signing_key");
  const k = data as { fingerprint: string; created_at: string } | null;
  return (
    <>
      <PageHeader title="Ma signature électronique" subtitle="Signature électronique avancée de vos comptes rendus, vérifiable par QR code" />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title={k ? "Ma clé" : "Créer ma clé"}>
          {k && <p className="mb-4 text-sm" data-esig-key>Clé créée le {dateTimeFr(k.created_at)} · empreinte <span className="font-mono">{k.fingerprint.slice(0, 16)}…</span></p>}
          <KeyTool hasKey={!!k} />
        </Card>
        <Card title="Comment ça marche">
          <ul className="list-disc space-y-2 pl-5 text-sm">
            <li>La clé est créée sur votre poste (ECDSA P-256). Sa partie privée est chiffrée avec votre code avant d&apos;être conservée : ni l&apos;établissement ni la plateforme ne peuvent signer à votre place.</li>
            <li>Après la signature d&apos;un compte rendu, cliquez sur « Signer électroniquement » et saisissez votre code : la signature porte sur l&apos;empreinte du texte signé.</li>
            <li>Toute personne qui scanne le QR code du document vérifie que la signature est bien la vôtre et que le texte n&apos;a pas changé.</li>
            <li>Code oublié ou compromis : révoquez la clé et créez-en une nouvelle. Les signatures déjà apposées restent vérifiables.</li>
          </ul>
        </Card>
      </div>
    </>
  );
}
