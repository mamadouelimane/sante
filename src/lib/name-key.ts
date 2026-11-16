/** Même clé phonétique que la fonction SQL name_key() (migration 0010). */
export function nameKey(s: string | null | undefined) {
  if (!s) return "";
  let k = s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z]/g, "");
  for (const [a, b] of [["ph", "f"], ["th", "t"], ["ch", "x"], ["sh", "x"], ["ou", "u"], ["oo", "u"], ["w", "u"], ["qu", "k"], ["q", "k"], ["ck", "k"]]) k = k.split(a).join(b);
  k = k.replace(/c([eiy])/g, "s$1").replace(/c/g, "k").replace(/z/g, "s").replace(/y/g, "i").replace(/h/g, "");
  k = k.replace(/(.)\1+/g, "$1").replace(/([aeiou])[aeiou]+/g, "$1").replace(/(.)e$/, "$1").replace(/o/g, "u");
  return k.slice(0, 1) + k.slice(1).replace(/[aeiou]/g, "") + (k.match(/[aeiou]/)?.[0] ?? "");
}
