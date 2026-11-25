import { Card, Notice, PageHeader } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { COMM_TEAM } from "@/lib/communication";
import { CommNav } from "../../nav";
import { NoteFields } from "../note-form";
import { saveNote } from "../../actions";

export const metadata = { title: "Nouvelle note" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await getStaff();
  const sp = await searchParams;
  const { data: deps } = await (await createClient()).from("departments").select("id, name").eq("active", true).order("name");
  return (
    <>
      <PageHeader title="Rédiger une note ou une information" subtitle="La note reste un brouillon jusqu'à sa validation ; elle reçoit un numéro à la publication et est diffusée aux destinataires" />
      <CommNav current="/communication/notes" team={can(staff, COMM_TEAM)} />
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <form action={saveNote.bind(null, null)} data-note-form><Card><NoteFields deps={deps ?? []} team={can(staff, COMM_TEAM)} n={{ kind: sp.type }} /></Card><div className="mt-4"><Submit data-create-note>Créer le brouillon</Submit></div></form>
    </>
  );
}
