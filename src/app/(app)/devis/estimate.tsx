import { fcfa } from "@/lib/format";
import type { Estimate } from "@/lib/quotes";

/** Totaux du devis et conditions de prise en charge, identiques à ce que la facture appliquera. */
export function EstimateBlock({ e, discount }: { e: Estimate; discount: number }) {
  const rates = new Set(e.lines.map((l) => l.rate));
  return (
    <div className="ml-auto mt-4 w-full max-w-sm space-y-1 text-sm" data-totaux>
      <div className="flex justify-between"><span>Sous-total</span><span className="tabular-nums">{fcfa(e.sub)}</span></div>
      {discount > 0 && <div className="flex justify-between"><span>Remise</span><span className="tabular-nums">− {fcfa(discount)}</span></div>}
      <div className="flex justify-between font-bold"><span>Total estimé</span><span className="tabular-nums" data-total={e.total}>{fcfa(e.total)}</span></div>
      {e.payer_name && (
        <div className="flex justify-between text-muted">
          <span>{e.scheme ? `${e.scheme} (${e.payer_name})` : e.payer_name}{rates.size === 1 ? ` (${[...rates][0]} %)` : " (taux de la convention)"}</span>
          <span className="tabular-nums" data-payer={e.payer}>− {fcfa(e.payer)}</span>
        </div>)}
      <div className="flex justify-between border-t border-line pt-1 text-base font-bold"><span>Reste à charge estimé</span><span className="tabular-nums" data-reste={e.patient}>{fcfa(e.patient)}</span></div>
      <ul className="pt-2 text-xs text-muted" data-conditions>
        {e.convention && rates.size > 1 && e.lines.filter((l) => l.rate < 100).map((l, i) => <li key={i}>{l.label} : pris en charge à {l.rate} %</li>)}
        {e.capped > 0 && <li className="text-danger" data-capped={e.capped}>Plafond annuel de {fcfa(e.ceiling ?? 0)} : il reste {fcfa(e.ceiling_left ?? 0)} ; {fcfa(e.capped)} restent à la charge du patient.</li>}
        {e.voucher_required && <li data-voucher>{e.voucher ? `Bon de prise en charge n° ${e.voucher} valide.` : "Bon de prise en charge de l’organisme à présenter avant les soins."}</li>}
        {e.referral_required && <li data-referral>Gratuité soumise à une référence d’un poste ou centre de santé (sauf urgence).</li>}
      </ul>
    </div>
  );
}
