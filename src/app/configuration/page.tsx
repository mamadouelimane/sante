import { supabaseConfigured } from "@/lib/env";

export const dynamic = "force-dynamic";
export const metadata = { title: "Configuration" };

const VARS = [
  ["NEXT_PUBLIC_SUPABASE_URL", !!(process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL)],
  ["NEXT_PUBLIC_SUPABASE_ANON_KEY", !!(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_PUBLISHABLE_KEY)],
  ["SUPABASE_SERVICE_ROLE_KEY", !!(process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY)],
] as const;

export default function Page() {
  return (
    <main className="mx-auto max-w-xl px-4 py-16">
      <h1 className="text-2xl font-bold">Configuration de Gravity Santé</h1>
      <p className="mt-2 text-muted">
        {supabaseConfigured
          ? "La base de données est configurée."
          : "L'application n'est pas encore reliée à sa base de données Supabase."}
      </p>
      <ul className="mt-6 divide-y divide-line rounded-xl border border-line bg-surface">
        {VARS.map(([name, ok]) => (
          <li key={name} className="flex items-center justify-between px-4 py-3 font-mono text-sm">
            {name}
            <span className={ok ? "font-sans font-semibold text-ok" : "font-sans font-semibold text-danger"}>{ok ? "présente" : "manquante"}</span>
          </li>
        ))}
      </ul>
      {!supabaseConfigured && (
        <ol className="mt-6 list-decimal space-y-2 pl-5 text-sm">
          <li>Dans Vercel, ouvrez le projet › onglet <b>Storage</b> › <b>Create Database</b> › <b>Supabase</b>, puis reliez-la au projet.</li>
          <li>Vérifiez les clés dans <b>Settings › Environment Variables</b>.</li>
          <li>Redéployez : <b>Deployments</b> › ⋯ › <b>Redeploy</b>.</li>
        </ol>
      )}
      {supabaseConfigured && <a href="/connexion" className="mt-6 inline-block font-semibold text-primary">Aller à la connexion →</a>}
    </main>
  );
}
