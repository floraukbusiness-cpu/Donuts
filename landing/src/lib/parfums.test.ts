import { describe, expect, it } from "vitest";
import { ecarts, libelleParfum, lireRepartition, messageEcart, phrases, serialiser, totaux, type Repartition } from "./parfums";

const NUTELLA = "Chocolatés : Nutella";
const BUENO = "Gourmands : Bueno";
const FRAISE_FOURREE = "Fourrés : Fraise";

describe("répartition des parfums", () => {
  it("10 donuts de 6 parfums différents = 60 donuts", () => {
    const r: Repartition = {};
    for (const cle of [NUTELLA, "Chocolatés : Kinder Maxi", BUENO, "Gourmands : Caramel", "Fruités : Fraise", "Fruités : Mangue"]) r[cle] = { c: 10, m: 0 };
    expect(totaux(r)).toEqual({ c: 60, m: 0 });
    expect(ecarts(r, 60, 0)).toEqual({ c: 0, m: 0 });
    expect(messageEcart(r, 60, 0)).toBe("");
  });

  it("alerte : il manque / trop, classiques et mini séparés", () => {
    const r: Repartition = { [NUTELLA]: { c: 5, m: 0 } };
    expect(messageEcart(r, 12, 0)).toBe("Vos parfums ne correspondent pas à votre commande : il manque 7 donuts classiques.");
    expect(messageEcart(r, 4, 0)).toBe("Vos parfums ne correspondent pas à votre commande : 1 donut classique en trop.");
    expect(messageEcart(r, 5, 6)).toBe("Vos parfums ne correspondent pas à votre commande : il manque 6 mini donuts.");
    expect(messageEcart({ [NUTELLA]: { c: 5, m: 1 } }, 3, 4)).toBe("Vos parfums ne correspondent pas à votre commande : 2 donuts classiques en trop ; il manque 3 mini donuts.");
  });

  it("aucun parfum choisi : pas d'alerte (à définir avec la boutique)", () => {
    expect(messageEcart({}, 12, 6)).toBe("");
    expect(serialiser({})).toBe("");
  });

  it("lecture : valeurs valides, sans les quantités nulles", () => {
    expect(lireRepartition("")).toEqual({});
    expect(lireRepartition(JSON.stringify({ [NUTELLA]: { c: 3, m: 2 }, [BUENO]: { c: 0, m: 0 } }))).toEqual({ [NUTELLA]: { c: 3, m: 2 } });
    expect(lireRepartition(serialiser({ [NUTELLA]: { c: 1, m: 0 }, [BUENO]: { c: 0, m: 0 } }))).toEqual({ [NUTELLA]: { c: 1, m: 0 } });
  });

  it("lecture : refuse le texte invalide, les parfums inconnus, les quantités invalides et les fourrés en mini", () => {
    for (const mauvais of [
      "pas du json",
      "[]",
      "null",
      JSON.stringify({ "Chocolatés : Saumon": { c: 1, m: 0 } }),
      JSON.stringify({ [NUTELLA]: { c: -1, m: 0 } }),
      JSON.stringify({ [NUTELLA]: { c: 1.5, m: 0 } }),
      JSON.stringify({ [NUTELLA]: { c: 1000, m: 0 } }),
      JSON.stringify({ [NUTELLA]: { c: "3", m: 0 } }),
      JSON.stringify({ [FRAISE_FOURREE]: { c: 0, m: 2 } }),
    ]) {
      expect(lireRepartition(mauvais), mauvais).toBeNull();
    }
    expect(lireRepartition(JSON.stringify({ [FRAISE_FOURREE]: { c: 4, m: 0 } }))).toEqual({ [FRAISE_FOURREE]: { c: 4, m: 0 } });
  });

  it("libellés pour l'e-mail", () => {
    expect(libelleParfum(NUTELLA)).toBe("Nutella (Chocolatés)");
    const r: Repartition = { [NUTELLA]: { c: 7, m: 4 }, [BUENO]: { c: 5, m: 0 } };
    expect(phrases(r, "c")).toBe("Nutella (Chocolatés) × 7, Bueno (Gourmands) × 5");
    expect(phrases(r, "m")).toBe("Nutella (Chocolatés) × 4");
  });
});
