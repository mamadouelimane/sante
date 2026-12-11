import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { SUPABASE_ANON_KEY, SUPABASE_URL, supabaseConfigured } from "@/lib/env";

const DEVICE_COOKIE = "gs_device";

const PUBLIC = ["/connexion", "/compte/activation", "/inscription", "/configuration", "/api/fhir", "/hors-ligne", "/api/paiements", "/payer", "/api/demo/creation", "/verifier", "/etat", "/api/sante", "/api/erreurs", "/api/rappels", "/avis", "/visio", "/portail", "/langue", "/api/ussd", "/api/automates", "/api/dicom", "/asc", "/api/asc", "/bienvenue", "/api/hie", "/api/dhis2", "/api/whatsapp", "/api/registre", "/api/sauvegarde", "/api/reunions/purge", "/entreprise/"];

export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  if (path === "/api/telephonie/premier-rendez-vous") return NextResponse.next();
  // Clés Supabase absentes : page d'explication au lieu d'une erreur 500
  if (!supabaseConfigured) {
    if (path.startsWith("/configuration")) return NextResponse.next();
    const url = request.nextUrl.clone();
    url.pathname = "/configuration";
    return NextResponse.redirect(url);
  }
  // chemin demandé, transmis aux mises en page (espace de travail actif)
  try { request.headers.set("x-gs-path", path); } catch { /* en-têtes en lecture seule */ }
  let response = NextResponse.next({ request });
  try {
    const supabase = createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (list) => {
          list.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    });
    const { data: { user } } = await supabase.auth.getUser();
    const isPublic = path === "/hopital/accueil-hopital.mp4" || path === "/premier-rendez-vous" || (path === "/espace-professionnel" || path.startsWith("/espace-professionnel/")) || PUBLIC.some((p) => path.startsWith(p));
    // identifiant d'appareil (cookie aléatoire, 2 ans) : sert à l'inventaire et au contrôle des appareils autorisés
    // seulement sur une navigation de page : les requêtes parallèles (préchargements, actions) créeraient plusieurs identifiants
    if (user && !request.cookies.get(DEVICE_COOKIE) && request.method === "GET" && (request.headers.get("sec-fetch-mode") ?? "navigate") === "navigate" && !request.headers.get("rsc") && !request.headers.get("next-router-prefetch")) {
      const value = crypto.randomUUID() + crypto.randomUUID().replace(/-/g, "");
      request.cookies.set(DEVICE_COOKIE, value);
      const prev = response;
      response = NextResponse.next({ request });
      prev.cookies.getAll().forEach((c) => response.cookies.set(c));
      response.cookies.set(DEVICE_COOKIE, value, { httpOnly: true, secure: request.nextUrl.protocol === "https:", sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 730 });
    }
    // visiteur non connecté sur la racine : page d'accueil de l'hôpital
    if (!user && path === "/") {
      const url = request.nextUrl.clone();
      url.pathname = "/bienvenue";
      return NextResponse.redirect(url);
    }
    if (!user && !isPublic) {
      const url = request.nextUrl.clone();
      url.pathname = "/connexion";
      return NextResponse.redirect(url);
    }
  } catch {
    // Supabase injoignable : on laisse la page s'afficher, elle redirigera vers la connexion
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|sw.js|manifest.webmanifest|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
