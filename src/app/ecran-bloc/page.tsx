import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { AutoRefresh } from "@/components/auto-refresh";
import { STEPS, familyStatus, type Timed } from "@/lib/theatre-steps";

export const dynamic = "force-dynamic";
export const metadata = { title: "Bloc opératoire — information des familles" };

const TONE = { neutral: "bg-white/10", info: "bg-sky-500/30", warn: "bg-amber-400/30", ok: "bg-emerald-500/30" } as const;

/** Écran des familles (téléviseur de la salle d'attente du bloc) : code de suivi remis à la famille et étape, jamais de nom ni d'acte. */
export default async function Page() {
  const staff = await requireRole(["admin", "accueil", "medecin", "infirmier", "direction"]);
  const supabase = await createClient();
  const day = new Date().toISOString().slice(0, 10), next = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  const { data } = await supabase.from("surgeries").select(`tracking_code, status, scheduled_at, duration_min, ${STEPS.map(([k]) => k).join(", ")}`)
    .gte("scheduled_at", day).lt("scheduled_at", next).order("scheduled_at");
  const rows = ((data ?? []) as unknown as (Timed & { tracking_code: string | null })[]).filter((s) => s.tracking_code);
  return (
    <main className="min-h-screen bg-primary-strong p-8 text-white">
      <AutoRefresh seconds={30} />
      <header className="mb-6 flex items-baseline justify-between">
        <h1 className="text-3xl font-bold">{staff.clinic.name} · Bloc opératoire</h1>
        <p className="text-lg text-white/80">Repérez le code remis par l&apos;équipe soignante</p>
      </header>
      {!rows.length ? <p className="text-2xl">Aucune intervention aujourd&apos;hui.</p> : (
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3" data-family-board>
          {rows.map((s) => { const f = familyStatus(s); return (
            <li key={s.tracking_code} className={`flex items-center justify-between rounded-2xl px-6 py-4 ${TONE[f.tone]}`} data-code={s.tracking_code}>
              <span className="font-mono text-4xl font-bold tracking-widest">{s.tracking_code}</span>
              <span className="text-right text-2xl" data-family-status>{f.label}</span>
            </li>); })}
        </ul>)}
      <p className="mt-8 text-white/70">Pour toute question, adressez-vous à l&apos;accueil du bloc. Aucune information médicale n&apos;est affichée sur cet écran.</p>
    </main>
  );
}
