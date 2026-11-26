// Lot 115 : prévention et contrôle des infections.
export const MDRO: Record<string, string> = {
  sarm: "SARM (staphylocoque résistant à la méticilline)", blse: "Entérobactérie BLSE", epc: "Entérobactérie productrice de carbapénémase (BHRe)",
  erv: "Entérocoque résistant à la vancomycine (BHRe)", abri: "Acinetobacter résistant à l'imipénème", clostridioides: "Clostridioides difficile", tuberculose: "Tuberculose", autre: "Autre",
};
export const PRECAUTION: Record<string, string> = { contact: "Contact", contact_renforce: "Contact renforcé (BHRe)", gouttelettes: "Gouttelettes", air: "Air" };
export const HAI: Record<string, string> = {
  bacteriemie_cvc: "Bactériémie sur cathéter central", infection_urinaire_sonde: "Infection urinaire sur sonde", pneumopathie_ventilation: "Pneumopathie sous ventilation",
  site_operatoire: "Infection du site opératoire", clostridioides: "Infection à Clostridioides difficile", autre: "Autre",
};
