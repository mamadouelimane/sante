// Lecture des messages des automates de laboratoire.
// HL7 v2 (ORU^R01) : segments MSH, PID, OBR (n° d'échantillon en OBR-3, sinon OBR-2 ou SPM-2), OBX.
// ASTM E1394 / LIS2-A2 : enregistrements H, P, O (n° d'échantillon en O-3, sinon O-4), R, L ;
// les caractères de trame (STX, ETX, ETB, ENQ, EOT, n° de trame, somme de contrôle) sont ignorés.

export type ParsedResult = { code: string; value: string; unit: string; flag: string };
export type ParsedSample = { sample: string; results: ParsedResult[] };
export type Parsed = { protocol: "hl7" | "astm"; controlId: string | null; samples: ParsedSample[] };

const lines = (raw: string) => raw.replace(/\r\n?/g, "\n").split("\n").map((l) => l.trim()).filter(Boolean);

export function parseHl7(raw: string): Parsed {
  const segs = lines(raw.replace(/\u000b|\u001c/g, ""));
  const msh = segs.find((s) => s.startsWith("MSH"));
  if (!msh) throw new Error("Message HL7 sans segment MSH");
  const fs = msh.charAt(3) || "|";
  const cs = msh.charAt(4) || "^";
  const mshF = msh.split(fs);
  // MSH-1 est le séparateur lui-même : MSH-10 = index 9 après découpage
  const controlId = mshF[9] ?? null;
  const type = mshF[8] ?? "";
  if (type && !type.startsWith("ORU")) throw new Error(`Type de message non pris en charge : ${type}`);
  const samples: ParsedSample[] = [];
  let cur: ParsedSample | null = null;
  for (const s of segs) {
    const f = s.split(fs);
    if (f[0] === "OBR") {
      const id = (f[3] || f[2] || "").split(cs)[0].trim();
      cur = { sample: id, results: [] };
      samples.push(cur);
    } else if (f[0] === "SPM" && cur && !cur.sample) {
      cur.sample = (f[2] ?? "").split(cs)[0].trim();
    } else if (f[0] === "OBX" && cur) {
      const id = (f[3] ?? "").split(cs);
      const code = (id[0] || id[1] || "").trim();
      if (code) cur.results.push({ code, value: (f[5] ?? "").split(cs)[0].trim(), unit: (f[6] ?? "").split(cs)[0].trim(), flag: (f[8] ?? "").trim() });
    }
  }
  return { protocol: "hl7", controlId, samples: samples.filter((x) => x.sample) };
}

export function parseAstm(raw: string): Parsed {
  // retire les caractères de contrôle de trame et le n° de trame éventuel en tête de ligne
  const clean = raw.replace(/[\u0002\u0004\u0005\u0006\u0015]/g, "").replace(/[\u0003\u0017][0-9A-Fa-f]{2}/g, "");
  const recs = lines(clean).map((l) => l.replace(/^[0-7](?=[HPOCRLMQ]\|)/, ""));
  const h = recs.find((r) => r.startsWith("H"));
  if (!h) throw new Error("Message ASTM sans enregistrement d'en-tête (H)");
  const fs = h.charAt(1) || "|";
  const cs = h.charAt(3) || "^";
  const samples: ParsedSample[] = [];
  let cur: ParsedSample | null = null;
  for (const r of recs) {
    const f = r.split(fs);
    if (f[0] === "O") {
      const id = (f[2] || f[3] || "").split(cs)[0].trim();
      cur = { sample: id, results: [] };
      samples.push(cur);
    } else if (f[0] === "R" && cur) {
      const parts = (f[2] ?? "").split(cs).map((x) => x.trim()).filter(Boolean);
      const code = parts[0] ?? "";
      if (code) cur.results.push({ code, value: (f[3] ?? "").split(cs)[0].trim(), unit: (f[4] ?? "").trim(), flag: (f[6] ?? "").trim() });
    }
  }
  return { protocol: "astm", controlId: null, samples: samples.filter((x) => x.sample) };
}

export function parseMessage(raw: string, protocol: "hl7" | "astm"): Parsed {
  return protocol === "hl7" ? parseHl7(raw) : parseAstm(raw);
}

/** Accusé de réception HL7 (AA = accepté, AE = erreur). */
export function hl7Ack(controlId: string | null, ok: boolean, text: string) {
  const ts = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14);
  return `MSH|^~\\&|GRAVITY-SANTE|LIS|||${ts}||ACK^R01|ACK${ts}|P|2.5\rMSA|${ok ? "AA" : "AE"}|${controlId ?? ""}|${text.replace(/[|\r\n]/g, " ").slice(0, 200)}\r`;
}
