import "server-only";
import QRCode from "qrcode";
import { ticketQrPayload } from "./tickets";

/** QR du billet en SVG, généré côté serveur : il ne contient que l'identifiant signé du billet. */
export async function ticketQrSvg(ticketId: string): Promise<string> {
  return QRCode.toString(ticketQrPayload(ticketId), { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#080808", light: "#ffffff" } });
}
