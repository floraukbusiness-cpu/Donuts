// Offre « tous les 9 donuts achetés, 3 offerts » : le client indique le nombre total de donuts qu'il veut ;
// chaque lot de 12 donuts compte 9 donuts payés et 3 offerts.
import { OFFRE_LOT, OFFRE_OFFERTS } from "./catalogue";

export type Offre = { total: number; offerts: number; payes: number; manque: number };

/** Donuts offerts, donuts à payer, et nombre de donuts à ajouter pour atteindre le prochain lot. */
export function offre(total: number): Offre {
  const n = Math.max(0, Math.floor(total) || 0);
  const lots = Math.floor(n / OFFRE_LOT);
  return { total: n, offerts: lots * OFFRE_OFFERTS, payes: n - lots * OFFRE_OFFERTS, manque: (lots + 1) * OFFRE_LOT - n };
}

const donuts = (n: number) => `${n} donut${n > 1 ? "s" : ""}`;

/**
 * Message d'encouragement affiché sous le nombre de donuts : ce qui est offert, ou ce qu'il manque
 * pour obtenir les prochains donuts offerts (seulement quand on en est proche).
 */
export function messageOffre(total: number): string {
  const o = offre(total);
  if (o.total === 0) return "";
  const parts: string[] = [];
  if (o.offerts > 0) parts.push(`${donuts(o.total)} dont ${o.offerts} offerts (${o.payes} payés).`);
  if (o.manque <= OFFRE_OFFERTS * 2) {
    const prochains = o.offerts + OFFRE_OFFERTS;
    parts.push(`Ajoutez ${donuts(o.manque)} pour avoir ${prochains} donuts offerts !`);
  }
  return parts.join(" ");
}
