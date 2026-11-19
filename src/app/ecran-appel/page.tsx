import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { AutoRefresh } from "@/components/auto-refresh";
import { Announcer } from "./announcer";
import { getLang } from "@/lib/lang";
import { translator } from "@/lib/i18n";

export const dynamic = "force-dynamic";
export const metadata = { title: "Écran d'appel" };

/** Écran de salle d'attente (téléviseur) : numéros appelés et destination, jamais de nom. */
export default async function Page() {
  const staff = await requireRole(["admin", "accueil", "medecin", "infirmier", "direction"]);
  const lang = await getLang(), tr = translator(lang);
  // pas de synthèse vocale en wolof : l'annonce orale se fait en français
  const speak = translator(lang === "en" ? "en" : "fr");
  const supabase = await createClient();
  const since = new Date(Date.now() - 12 * 3600_000).toISOString();
  const day = new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Dakar" });
  const [{ data: calls }, { count: waitingTickets }, { count: waitingOpd }] = await Promise.all([
    supabase.from("waiting_calls").select("id, kind, label, destination, called_at").gte("called_at", since).order("called_at", { ascending: false }).limit(7),
    supabase.from("queue_tickets").select("id", { count: "exact", head: true }).eq("day", day).eq("status", "attente"),
    supabase.from("opd_visits").select("id", { count: "exact", head: true }).eq("visit_date", day).eq("status", "attente"),
  ]);
  const list = calls ?? [];
  const [cur, ...prev] = list;
  const say = (c: { kind: string; label: string; destination: string }) => c.kind === "ticket"
    ? speak("ecran.annonce.ticket", { n: c.label.split("").join(" "), d: c.destination })
    : speak("ecran.annonce.patient", { n: c.label, d: c.destination });
  return (
    <main className="flex min-h-screen flex-col bg-primary-strong p-8 text-white">
      <AutoRefresh seconds={4} />
      <Announcer id={cur ? Number(cur.id) : null} text={cur ? say(cur) : ""} lang={lang === "en" ? "en" : "fr"} />
      <header className="flex items-center justify-between text-2xl">
        <span className="font-bold">{staff.clinic.name}</span>
        <span className="text-white/70">{tr("ecran.attente", { a: waitingTickets ?? 0, c: waitingOpd ?? 0 })}</span>
      </header>
      <section className="flex flex-1 flex-col items-center justify-center" data-appel-courant>
        {cur ? (
          <>
            <p className="text-3xl text-white/70">{cur.kind === "ticket" ? tr("ecran.ticket") : tr("ecran.patient")}</p>
            <p className="text-[12rem] font-black leading-none tracking-wider" data-numero>{cur.label}</p>
            <p className="mt-4 text-6xl font-bold" data-destination>→ {cur.destination}</p>
          </>
        ) : <p className="text-4xl text-white/70">{tr("ecran.vide")}</p>}
      </section>
      <footer className="grid grid-cols-3 gap-4 lg:grid-cols-6" data-appels-precedents>
        {prev.map((c) => (
          <div key={c.id} className="rounded-xl bg-white/10 p-3 text-center">
            <p className="text-4xl font-bold">{c.label}</p><p className="text-lg text-white/80">{c.destination}</p>
          </div>
        ))}
      </footer>
    </main>
  );
}
