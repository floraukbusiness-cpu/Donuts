// Répartition des parfums : combien de donuts de chaque parfum (classiques et mini).
// Code commun au navigateur (affichage du total et de l'alerte), au serveur (contrôle) et à l'e-mail.
import { CATEGORIES_PARFUMS, parfumValue, TOUS_LES_PARFUMS } from "./catalogue";

/** Quantités d'un parfum : `c` donuts classiques, `m` mini donuts. */
export type Quantites = { c: number; m: number };
/** Clé = « Chocolatés : Nutella » (voir parfumValue). Seuls les parfums choisis sont présents. */
export type Repartition = Record<string, Quantites>;
export type Taille = "c" | "m";

export const QUANTITE_MAX = 999;

/** Parfums qui n'existent pas en mini (catégorie « Fourrés »). */
export const SANS_MINI: ReadonlySet<string> = new Set(
  CATEGORIES_PARFUMS.filter((c) => c.id === "fourres").flatMap((c) => c.parfums.map((p) => parfumValue(c, p))),
);

/** Total de donuts répartis, par taille. */
export function totaux(r: Repartition): Quantites {
  let c = 0;
  let m = 0;
  for (const q of Object.values(r)) {
    c += q.c;
    m += q.m;
  }
  return { c, m };
}

/**
 * Écart entre la commande et les parfums choisis, par taille.
 * Positif : il en manque ; négatif : trop ; 0 : le compte est bon.
 */
export function ecarts(r: Repartition, nbDonuts: number, nbMinis: number): Quantites {
  const t = totaux(r);
  return { c: nbDonuts - t.c, m: nbMinis - t.m };
}

const entierValide = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= QUANTITE_MAX;

/** Lit la répartition envoyée par le formulaire (JSON). Renvoie null si elle est invalide. */
export function lireRepartition(json: string): Repartition | null {
  if (!json) return {};
  let brut: unknown;
  try {
    brut = JSON.parse(json);
  } catch {
    return null;
  }
  if (typeof brut !== "object" || brut === null || Array.isArray(brut)) return null;
  const out: Repartition = {};
  for (const [cle, q] of Object.entries(brut)) {
    if (!TOUS_LES_PARFUMS.has(cle)) return null; // parfum inconnu
    if (typeof q !== "object" || q === null) return null;
    const { c = 0, m = 0 } = q as Partial<Quantites>;
    if (!entierValide(c) || !entierValide(m)) return null;
    if (m > 0 && SANS_MINI.has(cle)) return null; // pas de fourrés en mini
    if (c > 0 || m > 0) out[cle] = { c, m };
  }
  return out;
}

/** Texte envoyé par le formulaire : seulement les parfums choisis. */
export function serialiser(r: Repartition): string {
  const sortie: Repartition = {};
  for (const [cle, q] of Object.entries(r)) if (q.c > 0 || q.m > 0) sortie[cle] = q;
  return Object.keys(sortie).length ? JSON.stringify(sortie) : "";
}

/** « Chocolatés : Nutella » → « Nutella (Chocolatés) » */
export function libelleParfum(cle: string): string {
  const i = cle.indexOf(" : ");
  return i < 0 ? cle : `${cle.slice(i + 3)} (${cle.slice(0, i)})`;
}

/** « Nutella (Chocolatés) × 10, Fraise (Fruités) × 5 » pour une taille. Chaîne vide s'il n'y en a pas. */
export function phrases(r: Repartition, taille: Taille): string {
  return Object.entries(r)
    .filter(([, q]) => q[taille] > 0)
    .map(([cle, q]) => `${libelleParfum(cle)} × ${q[taille]}`)
    .join(", ");
}

const quantite = (n: number, singulier: string, pluriel: string) => `${n} ${n > 1 ? pluriel : singulier}`;

/** Message d'alerte (vide si le compte est bon) quand des parfums sont choisis mais ne correspondent pas à la commande. */
export function messageEcart(r: Repartition, nbDonuts: number, nbMinis: number): string {
  const t = totaux(r);
  if (t.c + t.m === 0) return ""; // aucun parfum choisi : à définir avec la boutique
  const e = ecarts(r, nbDonuts, nbMinis);
  const morceaux: string[] = [];
  const dire = (ecart: number, singulier: string, pluriel: string) => {
    if (ecart > 0) morceaux.push(`il manque ${quantite(ecart, singulier, pluriel)}`);
    if (ecart < 0) morceaux.push(`${quantite(-ecart, singulier, pluriel)} en trop`);
  };
  dire(e.c, "donut classique", "donuts classiques");
  dire(e.m, "mini donut", "mini donuts");
  return morceaux.length ? `Vos parfums ne correspondent pas à votre commande : ${morceaux.join(" ; ")}.` : "";
}
