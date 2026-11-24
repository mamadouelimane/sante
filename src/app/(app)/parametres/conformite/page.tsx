import Link from "next/link";
import { Badge, Card, LinkButton } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createServiceClient } from "@/lib/supabase/server";
import { complianceChecks, score, type Level } from "@/lib/compliance";

export const metadata = { title: "Conformité aux standards nationaux" };
const LV: Record<Level, [string, "ok" | "warn" | "danger"]> = { conforme: ["Conforme", "ok"], partiel: ["Partiel", "warn"], non_conforme: ["Non conforme", "danger"] };

export default async function Page() {
  const staff = await requireRole(["admin", "direction"]);
  const checks = await complianceChecks(createServiceClient(), staff.clinic_id);
  const s = score(checks);
  const themes = [...new Set(checks.map((c) => c.theme))];
  return (
    <div className="flex flex-col gap-6">
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="text-sm text-muted">Score de conformité, mesuré en direct</div>
            <div className="text-4xl font-bold tabular-nums" data-score>{s} %</div>
            <div className="text-sm text-muted">{checks.filter((c) => c.level === "conforme").length} exigence(s) conforme(s) sur {checks.length}</div>
          </div>
          <LinkButton prefetch={false} variant="secondary" href="/parametres/conformite/attestation" data-attestation>Télécharger l’attestation (JSON signé par empreinte)</LinkButton>
        </div>
        <p className="mt-3 text-sm text-muted">
          Exigences minimales d’un dossier patient informatisé pouvant être certifié au niveau national : interopérabilité FHIR, accès par rôle,
          journal des accès, rapports nationaux, paiement numérique, sauvegarde et reprise. Une exigence passe « conforme » quand elle est réellement utilisée,
          pas seulement disponible : un connecteur en simulation reste « partiel ».
        </p>
      </Card>
      {themes.map((t) => (
        <Card key={t} title={t}>
          <ul className="divide-y divide-line">
            {checks.filter((c) => c.theme === t).map((c) => (
              <li key={c.key} className="flex flex-wrap items-start justify-between gap-3 py-3" data-check={c.key} data-level={c.level}>
                <div className="min-w-0 flex-1"><div className="font-semibold">{c.label}</div><div className="text-sm text-muted">{c.evidence}</div></div>
                <div className="flex items-center gap-3">
                  {c.fix && c.level !== "conforme" && <Link prefetch={false} className="text-sm text-primary" href={c.fix.href}>{c.fix.label}</Link>}
                  <Badge tone={LV[c.level][1]}>{LV[c.level][0]}</Badge>
                </div>
              </li>))}
          </ul>
        </Card>))}
    </div>
  );
}
