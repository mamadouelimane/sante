"use server";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";

const YEAR = { path: "/", maxAge: 31536000, sameSite: "lax" as const };

/** Affichage choisi sur ce poste : style d'interface (Gravity, Expanse, Epic), densité et thème. */
export async function setUiStyle(f: FormData) {
  const jar = await cookies();
  const v = String(f.get("style") ?? "");
  if (["gravity", "expanse", "epic"].includes(v)) jar.set("gs-ui", v, YEAR);
  else if (f.has("style")) jar.delete("gs-ui");
  if (f.has("density")) {
    const d = String(f.get("density"));
    if (["confort", "standard", "compact"].includes(d)) jar.set("gs-density", d, YEAR); else jar.delete("gs-density");
  }
  if (f.has("theme")) {
    if (f.get("theme") === "nuit") jar.set("gs-theme", "nuit", YEAR); else jar.delete("gs-theme");
  }
  revalidatePath("/", "layout");
}

/** Bascule rapide clair / nuit (raccourci clavier et bouton). */
export async function toggleTheme() {
  const jar = await cookies();
  if (jar.get("gs-theme")?.value === "nuit") jar.delete("gs-theme"); else jar.set("gs-theme", "nuit", YEAR);
  revalidatePath("/", "layout");
}
