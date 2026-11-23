import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { SUPABASE_ANON_KEY, SUPABASE_URL, supabaseConfigured } from "@/lib/env";

const PUBLIC = ["/connexion", "/inscription", "/configuration", "/api/fhir", "/hors-ligne", "/api/paiements", "/payer", "/api/demo/creation", "/verifier", "/etat", "/api/sante", "/api/erreurs", "/api/rappels", "/avis", "/visio", "/portail", "/langue", "/api/ussd", "/api/automates", "/api/dicom", "/asc", "/api/asc", "/bienvenue", "/modules", "/api/hie"];

export async function middleware(request: NextRequest) {
  const path = request.nextUrl.pathname;
  // Clés Supabase absentes : page d'explication au lieu d'une erreur 500
  if (!supabaseConfigured) {
    if (path.startsWith("/configuration")) return NextResponse.next();
    const url = request.nextUrl.clone();
    url.pathname = "/configuration";
    return NextResponse.redirect(url);
  }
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
    const isPublic = PUBLIC.some((p) => path.startsWith(p));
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
