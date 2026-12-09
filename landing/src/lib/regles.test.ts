import { describe, expect, it } from "vitest";
import { lignesDemande, sujet } from "./email";
import { aujourdhuiParis, ajouterJours, dateMinimum, dateMinimumSurPlace, estDimanche, jourSemaine } from "./dates";
import { valider } from "./schema";
import { CRENEAUX_SUR_PLACE } from "./catalogue";

describe("dates", () => {
  it("J+5 calculé à l'heure de Lyon", () => {
    // 9 nov. 2026 23h30 à Paris = 22h30 UTC
    const now = new Date("2026-11-09T22:30:00Z");
    expect(aujourdhuiParis(now)).toBe("2026-11-09");
    expect(dateMinimum(now)).toBe("2026-11-14");
  });
  it("passage de mois / d'année", () => {
    expect(ajouterJours("2026-12-28", 7)).toBe("2027-01-04");
  });
});

/** Prochain mercredi ou samedi à au moins 6 jours. */
const dateSurPlace = () => {
  let d = ajouterJours(aujourdhuiParis(), 6);
  while (![3, 6].includes(jourSemaine(d))) d = ajouterJours(d, 1);
  return d;
};
const dateOuvrable = () => {
  let d = ajouterJours(aujourdhuiParis(), 8);
  while (estDimanche(d)) d = ajouterJours(d, 1);
  return d;
};
const base = {
  prenom: "Camille",
  nom: "Martin",
  telephone: "+33 6 12 34 56 78",
  email: "Camille@Example.com",
  date: dateOuvrable(),
  rgpd: "on",
};

describe("anniversaire sur place : calendrier et créneaux", () => {
  it("5 créneaux d'1 h entre 11h et 18h, avec 30 min de pause", () => {
    expect(CRENEAUX_SUR_PLACE).toEqual(["11h00 – 12h00", "12h30 – 13h30", "14h00 – 15h00", "15h30 – 16h30", "17h00 – 18h00"]);
  });
  it("J+5 pour tous les formulaires, sur place compris", () => {
    const now = new Date("2026-11-09T10:00:00Z");
    expect(dateMinimumSurPlace(now)).toBe("2026-11-14");
    expect(dateMinimum(now)).toBe("2026-11-14");
    expect(jourSemaine("2026-11-14")).toBe(6); // samedi
  });
});

describe("validation", () => {
  it("dimanche refusé", () => {
    // premier dimanche à au moins 8 jours
    let d = ajouterJours(aujourdhuiParis(), 8);
    while (!estDimanche(d)) d = ajouterJours(d, 1);
    const r = valider("pro", { ...base, date: d, type: "pro", societe: "X", secteur: "Entreprise", usage: "Revente", quantite: "50", frequence: "ponctuelle", budget: "200 €", parfums: ["À définir ensemble"] });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.erreurs.date).toMatch(/dimanche/);
  });
  it("anniversaire à emporter valide", () => {
    const r = valider("anniversaire", { ...base, type: "anniversaire", mode: "a_emporter", heure_retrait: "16:30", nb_donuts: "12", presentation: "boite" });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.demande.email).toBe("camille@example.com");
  });
  it("heure hors ouverture refusée", () => {
    const r = valider("anniversaire", { ...base, type: "anniversaire", mode: "a_emporter", heure_retrait: "21:00", nb_donuts: "12", presentation: "boite" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.erreurs.heure_retrait).toMatch(/10h à 20h/);
  });
  it("sur place : créneau et invités obligatoires", () => {
    const r = valider("anniversaire", { ...base, type: "anniversaire", mode: "sur_place", nb_donuts: "6", presentation: "boite" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.erreurs)).toEqual(expect.arrayContaining(["creneau", "enfants"]));
  });
  it("sur place : mercredi ou samedi, au moins 5 jours à l'avance", () => {
    const sp = { ...base, type: "anniversaire", mode: "sur_place", creneau: "14h00 – 15h00", apport: "apporte", enfants: "2", adultes: "1", nb_donuts: "12", presentation: "boite" };
    expect(valider("anniversaire", { ...sp, date: dateSurPlace() }).ok).toBe(true);
    let mardi = ajouterJours(aujourdhuiParis(), 8);
    while (jourSemaine(mardi) !== 2) mardi = ajouterJours(mardi, 1);
    const r = valider("anniversaire", { ...sp, date: mardi });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.erreurs.date).toMatch(/mercredi et le samedi/);
    const trop = valider("anniversaire", { ...sp, date: ajouterJours(aujourdhuiParis(), 2) });
    expect(trop.ok).toBe(false);
    expect(valider("anniversaire", { ...sp, date: dateSurPlace(), creneau: "10h00 – 11h00" }).ok).toBe(false);
  });
  it("heure de retrait : Strasbourg dès 9h30, Lyon dès 10h, dernier retrait 19h45", () => {
    const perso = { ...base, type: "personnalisee", evenement: "EVJF", theme: "Rose", nb_donuts: "12", presentation: "boite" };
    const ok = (boutique: string, heure: string) => valider("personnalisee", { ...perso, boutique, heure_retrait: heure }).ok;
    expect(ok("strasbourg", "09:30")).toBe(true);
    expect(ok("strasbourg", "09:00")).toBe(false);
    expect(ok("lyon", "09:30")).toBe(false);
    expect(ok("lyon", "10:00")).toBe(true);
    expect(ok("lyon", "19:45")).toBe(true);
    expect(ok("strasbourg", "19:45")).toBe(true);
    expect(ok("strasbourg", "20:00")).toBe(false);
    const r = valider("personnalisee", { ...perso, boutique: "strasbourg", heure_retrait: "09:00" });
    if (!r.ok) expect(r.erreurs.heure_retrait).toBe("La boutique est ouverte de 9h30 à 20h.");
    const l = valider("anniversaire", { ...base, type: "anniversaire", mode: "a_emporter", heure_retrait: "09:30", nb_donuts: "12", presentation: "boite" });
    expect(l.ok).toBe(false);
    if (!l.ok) expect(l.erreurs.heure_retrait).toBe("La boutique est ouverte de 10h à 20h.");
  });
  it("pièce montée : donuts classiques, mini donuts, ou un mélange ; brochettes : mini donuts obligatoires", () => {
    const perso = { ...base, type: "personnalisee", evenement: "Mariage", theme: "Blanc et or", heure_retrait: "12:00" };
    const ok = (c: Record<string, string>) => valider("personnalisee", { ...perso, ...c }).ok;
    expect(ok({ presentation: "piece-montee", nb_donuts: "12" })).toBe(true);
    expect(ok({ presentation: "piece-montee", nb_minis: "24" })).toBe(true); // que des minis
    expect(ok({ presentation: "piece-montee", nb_donuts: "6", nb_minis: "12" })).toBe(true);
    expect(ok({ presentation: "piece-montee", nb_minis: "3" })).toBe(false); // sous le minimum de 6
    expect(ok({ presentation: "brochettes", nb_donuts: "12" })).toBe(false); // brochettes = minis
    expect(ok({ presentation: "brochettes", nb_minis: "12" })).toBe(true);
  });
  it("Strasbourg : pas de sur place ; boutique par défaut = Lyon", () => {
    const sp = { ...base, date: dateSurPlace(), type: "anniversaire", mode: "sur_place", creneau: "14h00 – 15h00", apport: "apporte", enfants: "2", adultes: "1", nb_donuts: "12", presentation: "boite" };
    const lyon = valider("anniversaire", sp);
    expect(lyon.ok).toBe(true);
    if (lyon.ok) expect(lyon.demande.boutique).toBe("lyon");
    const strasbourg = valider("anniversaire", { ...sp, boutique: "strasbourg" });
    expect(strasbourg.ok).toBe(false);
    if (!strasbourg.ok) expect(strasbourg.erreurs.mode).toMatch(/uniquement à emporter/);
    const emporter = { ...base, type: "anniversaire", mode: "a_emporter", heure_retrait: "12:00", nb_donuts: "12", presentation: "boite", boutique: "strasbourg" };
    expect(valider("anniversaire", emporter).ok).toBe(true);
    expect(valider("anniversaire", { ...emporter, boutique: "paris" }).ok).toBe(false);
  });
  it("sur place : bougies et déco — apportées, ou Donuts & Donuts s'occupe de tout", () => {
    const sp = { ...base, date: dateSurPlace(), type: "anniversaire", mode: "sur_place", creneau: "14h00 – 15h00", enfants: "2", adultes: "1", nb_donuts: "12", presentation: "boite" };
    expect(valider("anniversaire", sp).ok).toBe(false); // choix obligatoire
    expect(valider("anniversaire", { ...sp, apport: "apporte" }).ok).toBe(true);
    expect(valider("anniversaire", { ...sp, apport: "boutique" }).ok).toBe(true);
    expect(valider("anniversaire", { ...sp, apport: "n'importe quoi" }).ok).toBe(false);
    // à emporter : aucune de ces questions
    expect(valider("anniversaire", { ...base, type: "anniversaire", mode: "a_emporter", heure_retrait: "12:00", nb_donuts: "12", presentation: "boite" }).ok).toBe(true);
  });
  it("sur place : 4 enfants et 1 adulte maximum par créneau", () => {
    const sp = { ...base, date: dateSurPlace(), type: "anniversaire", mode: "sur_place", creneau: "14h00 – 15h00", apport: "apporte", nb_donuts: "12", presentation: "boite" };
    expect(valider("anniversaire", { ...sp, enfants: "4", adultes: "1" }).ok).toBe(true);
    const r = valider("anniversaire", { ...sp, enfants: "5", adultes: "2" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.erreurs)).toEqual(expect.arrayContaining(["enfants", "adultes"]));
    // à emporter : pas de limite d'invités
    expect(valider("anniversaire", { ...base, type: "anniversaire", mode: "a_emporter", heure_retrait: "12:00", nb_donuts: "12", presentation: "boite", enfants: "9" }).ok).toBe(true);
  });
  it("parfum inventé refusé", () => {
    const r = valider("anniversaire", { ...base, type: "anniversaire", mode: "a_emporter", heure_retrait: "12:00", nb_donuts: "6", presentation: "boite", parfums: ["Fourrés : Saumon"] });
    expect(r.ok).toBe(false);
  });
  it("pro : SIRET de 14 chiffres, sinon erreur", () => {
    const pro = { ...base, type: "pro", societe: "X", secteur: "Entreprise", usage: "Revente", quantite: "50", frequence: "ponctuelle", budget: "200 €", parfums: ["À définir ensemble"] };
    expect(valider("pro", { ...pro, siret: "123" }).ok).toBe(false);
    const ok = valider("pro", { ...pro, siret: "123 456 789 00012" });
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(sujet(ok.demande)).toMatch(/^\[PRO\] \[LYON\] Camille Martin \(X\)/);
      expect(lignesDemande(ok.demande).find(([k]) => k === "SIRET")?.[1]).toBe("12345678900012");
    }
  });
});
