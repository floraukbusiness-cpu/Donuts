// Offre sur les lots : le client indique le nombre total de donuts qu'il veut (offerts compris).
//   donuts classiques : chaque lot de 12 = 9 payés + 3 offerts
//   mini donuts       : chaque lot de 24 = 18 payés + 6 offerts
import { OFFRE, OFFRE_LOT } from "./catalogue";

export type Taille = "c" | "m";
export type Offre = { total: number; offerts: number; payes: number; manque: number };

/** Donuts offerts, donuts à payer, et nombre à ajouter pour atteindre le prochain lot. */
export function offre(total: number, taille: Taille = "c"): Offre {
  const n = Math.max(0, Math.floor(total) || 0);
  const lot = OFFRE_LOT[taille];
  const lots = Math.floor(n / lot);
  const offerts = lots * OFFRE[taille].offerts;
  return { total: n, offerts, payes: n - offerts, manque: (lots + 1) * lot - n };
}

const MOTS: Record<Taille, [string, string]> = { c: ["donut", "donuts"], m: ["mini donut", "mini donuts"] };
const quantite = (n: number, taille: Taille) => `${n} ${n > 1 ? MOTS[taille][1] : MOTS[taille][0]}`;

/**
 * Message d'encouragement affiché sous le nombre de donuts : ce qui est offert, ou ce qu'il manque
 * pour obtenir les prochains donuts offerts (seulement quand on en est proche : moins de deux fois le nombre d'offerts).
 */
export function messageOffre(total: number, taille: Taille = "c"): string {
  const o = offre(total, taille);
  if (o.total === 0) return "";
  const parts: string[] = [];
  if (o.offerts > 0) parts.push(`${quantite(o.total, taille)} dont ${o.offerts} offerts (${o.payes} payés).`);
  if (o.manque <= OFFRE[taille].offerts * 2) {
    parts.push(`Ajoutez ${quantite(o.manque, taille)} pour avoir ${quantite(o.offerts + OFFRE[taille].offerts, taille)} offerts !`);
  }
  return parts.join(" ");
}
