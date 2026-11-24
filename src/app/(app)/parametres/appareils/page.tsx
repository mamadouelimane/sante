import { Badge, Card, Input, Notice, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr } from "@/lib/format";
import { ROLE_LABEL } from "@/lib/labels";
import { decideDevice, setBiometrics, setPolicy } from "./actions";

export const metadata = { title: "Appareils autorisés" };
const ST: Record<string, [string, "ok" | "warn" | "danger"]> = { autorise: ["Autorisé", "ok"], en_attente: ["En attente", "warn"], revoque: ["Révoqué", "danger"] };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: clinic }, { data: devices }] = await Promise.all([
    supabase.from("clinics").select("device_policy, biometric_mode, biometric_agent_url").eq("id", staff.clinic_id).single(),
    supabase.from("staff_devices").select("id, label, status, first_seen, last_seen, decided_at, user:profiles!staff_devices_user_id_fkey(full_name, role)").order("status").order("last_seen", { ascending: false }),
  ]);
  const rank = (s: string) => (s === "en_attente" ? 0 : s === "autorise" ? 1 : 2);
  const list = [...(devices ?? [])].sort((a, b) => rank(a.status) - rank(b.status));
  const pending = list.filter((d) => d.status === "en_attente").length;
  const restricted = clinic?.device_policy === "restreint";
  return (
    <div className="flex flex-col gap-6">
      {sp.ok && <Notice tone="ok">{sp.ok === "biometrie" ? "Réglages biométriques enregistrés." : sp.ok === "politique" ? "Politique enregistrée." : sp.ok === "autorise" ? "Appareil autorisé." : "Accès retiré à cet appareil."}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <Card title="Lecteur d'empreintes digitales (identification des patients)">
        <p className="mb-3 text-sm text-muted">L&apos;empreinte sert à retrouver le bon dossier quand le patient n&apos;a pas de pièce d&apos;identité. Elle passe par un <b>agent local</b> installé sur le poste équipé du lecteur
          (service HTTP sur 127.0.0.1, protocole documenté dans <span className="font-mono">docs/biometrie.md</span>). Le gabarit est chiffré avant d&apos;être conservé, jamais l&apos;image du doigt.
          Le mode <b>simulation</b> permet de former le personnel sans lecteur : aucune empreinte réelle n&apos;est lue.</p>
        <form action={setBiometrics} className="flex flex-wrap items-end gap-3" data-biometric-form>
          <Select name="biometric_mode" defaultValue={clinic?.biometric_mode ?? "desactive"} className="max-w-xs"><option value="desactive">Désactivé</option><option value="simulation">Simulation (formation)</option><option value="agent">Lecteur réel (agent local)</option></Select>
          <Input name="biometric_agent_url" defaultValue={clinic?.biometric_agent_url ?? "http://127.0.0.1:7755"} className="max-w-xs" />
          <Submit>Enregistrer</Submit>
        </form>
      </Card>
      <Card title="Politique de connexion">
        <p className="mb-3 text-sm text-muted">
          En mode <b>libre</b>, tout appareil peut ouvrir une session (il est simplement inventorié). En mode <b>restreint</b>, un nouvel appareil
          reste bloqué jusqu’à votre accord : un ordinateur personnel ou un téléphone perdu n’ouvre pas le dossier patient. Les appareils déjà utilisés
          restent autorisés lors du passage en mode restreint, et les comptes administrateurs ne sont jamais bloqués.
        </p>
        <form action={setPolicy} className="flex items-end gap-3" data-policy={clinic?.device_policy}>
          <Select name="policy" defaultValue={clinic?.device_policy ?? "libre"} className="max-w-xs">
            <option value="libre">Libre (inventaire seulement)</option>
            <option value="restreint">Restreint (appareils approuvés)</option>
          </Select>
          <Submit data-save-policy>Enregistrer</Submit>
        </form>
      </Card>
      <Card title={`Appareils du personnel${pending ? ` · ${pending} en attente` : ""}`}>
        {restricted && pending > 0 && <Notice tone="warn">{pending} appareil(s) attendent votre accord.</Notice>}
        <Table head={["Personne", "Appareil", "Première connexion", "Dernière activité", "Statut", ""]} empty="Aucun appareil enregistré.">
          {list.map((d) => {
            const u = d.user as unknown as { full_name: string; role: string } | null;
            return (
              <tr key={d.id} data-device={`${u?.full_name ?? ""}|${d.label}`}>
                <Td className="font-semibold">{u?.full_name}<div className="text-xs text-muted">{ROLE_LABEL[u?.role as keyof typeof ROLE_LABEL] ?? u?.role}</div></Td>
                <Td>{d.label}</Td>
                <Td className="text-sm">{dateTimeFr(d.first_seen)}</Td>
                <Td className="text-sm">{dateTimeFr(d.last_seen)}</Td>
                <Td><Badge tone={ST[d.status][1]}>{ST[d.status][0]}</Badge></Td>
                <Td className="flex gap-2">
                  {d.status !== "autorise" && <form action={decideDevice.bind(null, d.id, "autorise")}><Submit variant="secondary" className="px-2 py-1 text-xs">Autoriser</Submit></form>}
                  {d.status !== "revoque" && <form action={decideDevice.bind(null, d.id, "revoque")}><Submit variant="ghost" className="px-2 py-1 text-xs">Retirer l’accès</Submit></form>}
                </Td>
              </tr>);
          })}
        </Table>
      </Card>
    </div>
  );
}
