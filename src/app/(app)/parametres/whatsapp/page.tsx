import { Card, Field, Input, Notice } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr } from "@/lib/format";
import { aiOn, getAi } from "@/lib/ai-settings";
import { whatsappAppointmentsEnabled } from "@/lib/whatsapp-appointments";
import { saveWhatsapp, simulateBot } from "./actions";

export const metadata = { title: "Assistant WhatsApp" };
export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "accueil", "direction"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: clinic }, ai, { data: convs }] = await Promise.all([
    supabase.from("clinics").select("whatsapp_phone_id").eq("id", staff.clinic_id).single(),
    getAi(supabase),
    supabase.from("bot_conversations").select("id, phone, lang, state, channel, last_at, patient:patients(first_name, last_name)").order("last_at", { ascending: false }).limit(20),
  ]);
  const tel = sp.tel ?? "";
  const conv = (convs ?? []).find((c) => c.phone === tel);
  const { data: msgs } = conv ? await supabase.from("bot_messages").select("id, direction, body, at").eq("conversation_id", conv.id).order("at").limit(60) : { data: [] };
  const live = !!clinic?.whatsapp_phone_id && !!process.env.WHATSAPP_TOKEN && !!process.env.WHATSAPP_APP_SECRET;
  return (
    <div className="flex flex-col gap-6">
      {sp.ok && <Notice tone="ok">Enregistré.</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <Card title="Assistant de rendez-vous WhatsApp">
        <p className="mb-3 text-sm text-muted">
          Les patients écrivent au numéro WhatsApp de l’établissement, en français ou en wolof, pour prendre, voir ou annuler un rendez-vous et obtenir l’adresse.
          Aucune question médicale n’est traitée : l’assistant oriente vers un rendez-vous ou le 1515. {aiOn(ai, "rdv") ? "L’IA aide à comprendre les messages écrits librement." : "Sans IA activée, l’assistant fonctionne par menus numérotés et mots-clés."}
        </p>
        <p className="mb-3 text-sm" data-wa-state>État : <b>{live ? "relié à WhatsApp" : "simulation (essai ci-dessous)"}</b>. Raccordement : application Meta WhatsApp Business, webhook <code>/api/whatsapp</code>,
          variables <code>WHATSAPP_TOKEN</code>, <code>WHATSAPP_APP_SECRET</code> et <code>WHATSAPP_VERIFY_TOKEN</code> sur le serveur.</p>
        <p className="mb-3 text-sm">Confirmations et rappels : <strong>{live && whatsappAppointmentsEnabled() ? "configuration présente" : "raccordement à terminer"}</strong>. Pour une première visite, écrivez « Premier rendez-vous en neurologie », puis « OUI ».</p>
        {staff.role === "admin" && (
          <form action={saveWhatsapp} className="flex items-end gap-3">
            <Field label="Identifiant du numéro WhatsApp (phone_number_id)"><Input name="phone_id" defaultValue={clinic?.whatsapp_phone_id ?? ""} inputMode="numeric" /></Field>
            <Submit variant="secondary">Enregistrer</Submit>
          </form>)}
      </Card>
      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Essayer l’assistant" className="lg:col-span-2">
          <div className="mb-3 flex max-h-96 flex-col gap-2 overflow-y-auto rounded-lg bg-bg p-3" data-wa-chat>
            {(msgs ?? []).length === 0 && <p className="text-sm text-muted">Écrivez comme un patient, par exemple « Dama bëgg jël rendez-vous » ou « 1 ».</p>}
            {(msgs ?? []).map((m) => (
              <div key={m.id} data-wa={m.direction} className={`max-w-[85%] whitespace-pre-line rounded-xl px-3 py-2 text-sm ${m.direction === "in" ? "self-end bg-[#dcf8c6]" : "self-start border border-line bg-surface"}`}>{m.body}</div>))}
          </div>
          <form action={simulateBot} className="flex flex-wrap items-end gap-2">
            <Field label="Téléphone du patient"><Input name="phone" defaultValue={tel} placeholder="77 123 45 67" className="w-40" /></Field>
            <Field label="Message"><Input name="text" autoComplete="off" className="w-72" /></Field>
            <Submit data-wa-send>Envoyer</Submit>
          </form>
        </Card>
        <Card title="Conversations récentes">
          <ul className="flex flex-col gap-2 text-sm">
            {(convs ?? []).map((c) => (
              <li key={c.id}><a className="text-primary" href={`/parametres/whatsapp?tel=${c.phone}`}>{c.phone}</a> · {c.lang === "wo" ? "wolof" : "français"} · {c.channel === "simulation" ? "essai" : "WhatsApp"}
                <div className="text-xs text-muted">{(c.patient as unknown as { first_name: string; last_name: string } | null) ? `${(c.patient as unknown as { first_name: string }).first_name} · ` : ""}{dateTimeFr(c.last_at)}</div></li>))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
