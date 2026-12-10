import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { takePreAdmissionTicket, takeTicket } from "./actions";
import { TicketPrint } from "./ticket-print";
import { getLang } from "@/lib/lang";
import { translator } from "@/lib/i18n";
import { LangSwitch } from "@/components/lang-switch";

export const dynamic = "force-dynamic";
export const metadata = { title: "Borne d'accueil" };

/** Borne en libre-service (tablette ou écran tactile ouvert avec un compte d'accueil) : un ticket par service. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "accueil"]);
  const sp = await searchParams;
  const lang = await getLang(), tr = translator(lang);
  const supabase = await createClient();
  const { data: deps } = await supabase.from("departments").select("id, name").eq("active", true).gt("consultation_price", 0).order("sort").order("name").limit(18);
  return (
    <main className="flex min-h-screen flex-col items-center bg-bg p-6">
      <LangSwitch lang={lang} back="/borne" className="no-print mb-4 text-lg" />
      <h1 className="no-print text-center text-3xl font-bold">{staff.clinic.name}</h1>
      <p className="no-print mb-8 text-center text-lg text-muted">{tr("borne.bienvenue")}</p>
      {sp.erreur && <p className="no-print mb-4 rounded-lg bg-danger-soft p-3 text-danger">{sp.erreur}</p>}
      {sp.ticket ? (
        <div className="print-area flex flex-col items-center rounded-2xl border-2 border-black bg-white p-8 text-center text-black" data-ticket={sp.ticket}>
          <TicketPrint />
          <p className="text-lg">{staff.clinic.name}</p>
          <p className="text-sm">{sp.service}</p>
          <p className="my-4 text-7xl font-black tracking-wider">{sp.ticket}</p>
          <p>{Number(sp.avant) === 0 ? tr("borne.prochain") : tr("borne.avant", { n: sp.avant })}</p>
          <p className="mt-2 text-sm">{tr("borne.ecran")}</p>
          <p className="mt-1 text-xs">{new Date().toLocaleString("fr-FR", { timeZone: "Africa/Dakar" })}</p>
        </div>
      ) : (
        <div className="grid w-full max-w-4xl gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <form action={takeTicket.bind(null, null)}><button className="h-32 w-full rounded-2xl bg-primary text-2xl font-bold text-white shadow" data-service="accueil">{tr("borne.accueil")}</button></form>
          <form action={takePreAdmissionTicket}><button className="h-32 w-full rounded-2xl border-2 border-primary bg-white px-3 text-2xl font-bold text-primary shadow">Admission programmée</button></form>
          {(deps ?? []).map((d) => (
            <form key={d.id} action={takeTicket.bind(null, d.id)}><button className="h-32 w-full rounded-2xl border-2 border-primary bg-white text-2xl font-bold text-primary shadow" data-service={d.name}>{d.name}</button></form>
          ))}
        </div>
      )}
    </main>
  );
}
