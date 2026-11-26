"use server";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";

/** Style d'interface choisi sur ce poste (Gravity, Expanse, Epic). */
export async function setUiStyle(f: FormData) {
  const v = String(f.get("style") ?? "");
  const jar = await cookies();
  if (["gravity", "expanse", "epic"].includes(v)) jar.set("gs-ui", v, { path: "/", maxAge: 31536000, sameSite: "lax" });
  else jar.delete("gs-ui");
  revalidatePath("/", "layout");
}
