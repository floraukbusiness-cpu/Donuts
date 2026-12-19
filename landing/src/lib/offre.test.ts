import { describe, expect, it } from "vitest";
import { messageOffre, offre } from "./offre";

describe("offre : tous les 9 donuts achetés, 3 offerts", () => {
  it("lots de 12 = 9 payés + 3 offerts", () => {
    expect(offre(12)).toMatchObject({ offerts: 3, payes: 9 });
    expect(offre(24)).toMatchObject({ offerts: 6, payes: 18 });
    expect(offre(36)).toMatchObject({ offerts: 9, payes: 27 });
  });
  it("en dessous de 12 : rien d'offert ; entre deux lots : on ne paie que les donuts hors lot", () => {
    expect(offre(9)).toMatchObject({ offerts: 0, payes: 9, manque: 3 });
    expect(offre(11)).toMatchObject({ offerts: 0, payes: 11, manque: 1 });
    expect(offre(14)).toMatchObject({ offerts: 3, payes: 11, manque: 10 });
    expect(offre(0)).toMatchObject({ offerts: 0, payes: 0 });
    expect(offre(-4)).toMatchObject({ total: 0 });
  });
  it("messages d'encouragement", () => {
    expect(messageOffre(0)).toBe("");
    expect(messageOffre(9)).toBe("Ajoutez 3 donuts pour avoir 3 donuts offerts !");
    expect(messageOffre(11)).toBe("Ajoutez 1 donut pour avoir 3 donuts offerts !");
    expect(messageOffre(6)).toBe("Ajoutez 6 donuts pour avoir 3 donuts offerts !");
    expect(messageOffre(7)).toBe("Ajoutez 5 donuts pour avoir 3 donuts offerts !");
    expect(messageOffre(5)).toBe(""); // trop loin du lot suivant : pas de relance
    expect(messageOffre(12)).toBe("12 donuts dont 3 offerts (9 payés).");
    expect(messageOffre(20)).toBe("20 donuts dont 3 offerts (17 payés). Ajoutez 4 donuts pour avoir 6 donuts offerts !");
    expect(messageOffre(24)).toBe("24 donuts dont 6 offerts (18 payés).");
  });
});
