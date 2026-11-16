import QRCode from "qrcode";

/** QR code en SVG (chaîne) pour un lien de paiement. */
export async function qrSvg(text: string) {
  return QRCode.toString(text, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#0b2a24", light: "#ffffff" } });
}
