import Link from "next/link";
import { CrisisOfflineEntry } from "./entry";

export const metadata = { title: "Plan blanc hors connexion", robots: { index: false } };

export default function Page() {
  return <main className="mx-auto max-w-2xl space-y-4 p-6">
    <h1 className="text-2xl font-bold">Main courante du plan blanc hors connexion</h1>
    <CrisisOfflineEntry />
    <Link href="/urgences/plan-blanc" prefetch={false} className="text-sm text-primary underline">Retour au plan blanc</Link>
  </main>;
}
