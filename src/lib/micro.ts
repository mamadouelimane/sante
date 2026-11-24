export const SPECIMENS: Record<string, string> = { sang: "Hémoculture", urine: "Urine (ECBU)", pus: "Pus / plaie", lcr: "Liquide céphalorachidien", selles: "Selles (coproculture)", crachat: "Crachat", prelevement_genital: "Prélèvement génital", autre: "Autre" };
export const ANTIBIOTICS = ["Amoxicilline", "Amoxicilline-acide clavulanique", "Oxacilline", "Céfazoline", "Ceftriaxone", "Céfotaxime", "Ceftazidime", "Céfépime", "Imipénème", "Méropénème",
  "Gentamicine", "Amikacine", "Ciprofloxacine", "Lévofloxacine", "Cotrimoxazole", "Nitrofurantoïne", "Fosfomycine", "Érythromycine", "Clindamycine", "Vancomycine", "Colistine", "Pipéracilline-tazobactam"];
export const ORGANISMS = ["Escherichia coli", "Klebsiella pneumoniae", "Staphylococcus aureus", "Pseudomonas aeruginosa", "Acinetobacter baumannii", "Enterobacter cloacae", "Proteus mirabilis",
  "Streptococcus pneumoniae", "Enterococcus faecalis", "Salmonella typhi", "Salmonella spp.", "Shigella spp.", "Haemophilus influenzae", "Neisseria meningitidis"];
/** Couleur conventionnelle des antibiogrammes cumulés : ≥ 80 % de sensibles, 60–79 %, < 60 %. */
export const pctTone = (p: number) => (p >= 80 ? "bg-ok-soft text-ok" : p >= 60 ? "bg-warning/15 text-warning" : "bg-danger-soft text-danger");
