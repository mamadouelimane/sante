import Link from "next/link";
import { notFound } from "next/navigation";
import { ClearDeviceData } from "@/components/offline-status";
import { ServicePicto } from "@/components/site/service-picto";
import { DOOR, DOORS } from "@/lib/service-doors";
import { createClient } from "@/lib/supabase/server";
import type { Role } from "@/lib/types";
import { WS, workspacesFor, type WorkspaceKey } from "@/lib/workspaces";
import { signIn, signOut } from "../../../(auth)/actions";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const ws = WS.get(key as WorkspaceKey);
  return { title: { absolute: ws ? `${ws.label} — Accès du personnel` : "Accès du personnel" } };
}

const ERR: Record<string, string> = {
  identifiants: "Email ou mot de passe incorrect.",
  "compte-desactive": "Ce compte a été désactivé. Contactez l'administrateur de l'établissement.",
  "etablissement-suspendu": "L'accès à cet établissement est suspendu. Contactez votre direction.",
};

export default async function Page({ params, searchParams }: { params: Promise<{ key: string }>; searchParams: Promise<Record<string, string>> }) {
  const { key } = await params;
  const sp = await searchParams;
  const ws = WS.get(key as WorkspaceKey);
  const door = DOOR.get(key as WorkspaceKey);
  if (!ws || !door) notFound();

  // déjà connecté : on propose d'ouvrir l'espace, ou on explique pourquoi il est fermé
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  let me: { name: string; allowed: boolean; own: string | null } | null = null;
  if (user) {
    const { data: p } = await supabase.from("profiles").select("full_name, role, workspaces, extra_roles").eq("id", user.id).maybeSingle();
    if (p) {
      const list = workspacesFor(p.role as Role, p.workspaces as string[] | null, (p.extra_roles ?? []) as Role[]);
      me = { name: p.full_name, allowed: list.some((w) => w.key === key), own: list[0]?.label ?? null };
    }
  }
  const isAdmin = key === "administration";
  const others = DOORS.filter((d) => d.key !== key);
  const style = { "--c": door.color, "--t": door.tint } as React.CSSProperties;

  return (
    <div style={style} data-service={key}>
      <section className="acc-band">
        <div className="site-wrap">
          <nav aria-label="Fil d'Ariane" className="acc-crumb"><Link href="/acces">Accès du personnel</Link> <span aria-hidden>/</span> {ws.label}</nav>
          <div className="acc-band-row">
            <ServicePicto d={door.picto} color="#ffffff26" size={84} />
            <div>
              <h1>{ws.label}</h1>
              <p>{door.lead}</p>
            </div>
          </div>
        </div>
      </section>

      <div className="site-wrap acc-body">
        <div className="acc-about">
          <h2>En arrivant, vous trouvez</h2>
          <ul className="acc-finds">{door.finds.map((f) => <li key={f}>{f}</li>)}</ul>
          <h2>Les écrans de l&apos;espace</h2>
          <ul className="acc-screens">{ws.nav.map((n) => <li key={n.href}>{n.label}</li>)}</ul>
          <h2>Qui peut entrer</h2>
          <p>{door.who}.{" "}{isAdmin ? "Ce compte ouvre aussi tous les autres espaces." : "Les administrateurs y entrent également."} Un compte qui n&apos;a pas droit à cet espace est conduit vers le sien.</p>
        </div>

        <div className="acc-card" id="connexion">
          <ClearDeviceData />
          {me ? (
            <>
              <h2>Vous êtes connecté</h2>
              <p className="acc-who">{me.name}</p>
              {me.allowed ? (
                <Link href={`/espace/${key}`} className="acc-submit" data-open>Ouvrir l&apos;espace {ws.short}</Link>
              ) : (
                <>
                  <p className="acc-refused" role="status">Votre compte n&apos;a pas accès à l&apos;espace {ws.label}.{me.own ? ` Votre espace : ${me.own}.` : ""}</p>
                  <Link href="/espace" className="acc-submit">Ouvrir mon espace</Link>
                </>
              )}
              <form action={signOut}><button type="submit" className="acc-link">Changer de compte</button></form>
            </>
          ) : (
            <>
              <h2>{isAdmin ? "Connexion administrateur" : `Connexion — ${ws.short}`}</h2>
              {sp.erreur && <p className="acc-error" role="alert">{sp.erreur === "bloque" ? `Trop de tentatives échouées : ce compte est bloqué pendant ${sp.min ?? 15} minute(s).` : ERR[sp.erreur] ?? sp.erreur}</p>}
              <form action={signIn} className="acc-form">
                <input type="hidden" name="espace" value={key} />
                <label>Email professionnel<input name="email" type="email" required autoComplete="email" /></label>
                <label>Mot de passe<input name="password" type="password" required autoComplete="current-password" /></label>
                <button type="submit" className="acc-submit">{isAdmin ? "Se connecter" : `Ouvrir l'espace ${ws.short}`}</button>
              </form>
              <p className="acc-note">Mot de passe oublié ? Demandez à l&apos;administrateur de votre établissement un nouveau lien d&apos;activation.</p>
            </>
          )}
        </div>
      </div>

      <section className="acc-others" aria-labelledby="autres">
        <div className="site-wrap">
          <h2 id="autres">Autres services</h2>
          <ul>{others.map((d) => (
            <li key={d.key}><Link href={`/acces/${d.key}`}><ServicePicto d={d.picto} color={d.color} size={26} />{WS.get(d.key)!.short}</Link></li>
          ))}</ul>
        </div>
      </section>
    </div>
  );
}
