import { notFound } from "next/navigation";
import { SidePanel } from "@/components/shell/side-panel";
import Ordonnance from "@/app/(app)/prescriptions/nouvelle/page";
import Imagerie from "@/app/(app)/imagerie/nouvelle/page";
import Admission from "@/app/(app)/admissions/nouvelle/page";
import Examens from "@/app/(app)/examens/nouvelle/page";

// Saisie ouverte depuis le dossier : la page habituelle, affichée dans le panneau latéral, le dossier restant dessous.
const SAISIES = {
  prescriptions: { title: "Nouvelle ordonnance", Page: Ordonnance },
  imagerie: { title: "Demande d'imagerie", Page: Imagerie },
  admissions: { title: "Nouvelle admission", Page: Admission },
  examens: { title: "Demande d'examens", Page: Examens },
} as const;

export const dynamic = "force-dynamic";

export default async function Panneau({ params, searchParams }: { params: Promise<{ id: string; type: string }>; searchParams: Promise<Record<string, string>> }) {
  const { id, type } = await params;
  const s = SAISIES[type as keyof typeof SAISIES];
  if (!s) notFound();
  const sp = await searchParams;
  const { Page } = s;
  return <SidePanel title={s.title}><Page searchParams={Promise.resolve({ ...sp, patient: id, retour: "dossier" })} /></SidePanel>;
}
