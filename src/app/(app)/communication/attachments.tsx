import { createClient } from "@/lib/supabase/server";
import { Input } from "@/components/ui";
import { Submit } from "@/components/submit";
import { dateFr } from "@/lib/format";
import { uploadAttachment } from "./actions";

/** Pièces jointes d'un courrier, d'une réunion, d'une note ou d'une publication. */
export async function Attachments({ type, id, back, canAdd }: { type: string; id: string; back: string; canAdd: boolean }) {
  const { data } = await (await createClient()).from("comm_attachments").select("id, file_name, size, uploaded_at").eq("owner_type", type).eq("owner_id", id).order("uploaded_at");
  return (
    <div data-attachments>
      <ul className="space-y-1 text-sm">
        {(data ?? []).map((a) => <li key={a.id}><a className="text-primary underline" href={`/api/communication/pieces/${a.id}`} target="_blank" rel="noreferrer">{a.file_name}</a> <span className="text-xs text-muted">· {Math.ceil(a.size / 1024)} Ko · {dateFr(a.uploaded_at)}</span></li>)}
        {(data ?? []).length === 0 && <li className="text-muted">Aucune pièce jointe.</li>}
      </ul>
      {canAdd && (
        <form action={uploadAttachment.bind(null, type, id, back)} className="mt-3 flex flex-wrap items-center gap-2">
          <Input type="file" name="file" required accept="application/pdf,image/jpeg,image/png,image/webp,.docx,.xlsx" className="max-w-xs" aria-label="Fichier" />
          <Submit variant="secondary">Joindre</Submit>
        </form>)}
    </div>
  );
}
