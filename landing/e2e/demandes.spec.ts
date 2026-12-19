import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const MOCK = "http://127.0.0.1:4010";

type Call = { method: string; path: string; json?: Record<string, unknown>; headers: Record<string, string>; size: number };

async function appels(page: Page): Promise<Call[]> {
  return (await page.request.get(`${MOCK}/__calls`)).json();
}

function dansJours(n: number) {
  const now = new Date(new Date().toLocaleString("en-US", { timeZone: "Europe/Paris" }));
  now.setDate(now.getDate() + n);
  if (n >= 7 && now.getDay() === 0) now.setDate(now.getDate() + 1); // boutique fermée le dimanche
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

/** Ouvre la page d'une boutique (Lyon par défaut) puis le formulaire de la carte demandée. */
async function ouvrir(page: Page, carte: RegExp, url = "/lyon") {
  await page.goto(url);
  await page.getByRole("button", { name: carte }).click();
  const form = page.locator("form");
  await expect(form).toBeVisible();
  return form;
}

async function coordonnees(page: Page) {
  const f = page.locator("form");
  await f.locator('[name="prenom"]').fill("Camille");
  await f.locator('[name="nom"]').fill("Martin");
  await f.locator('[name="telephone"]').fill("06 12 34 56 78");
  await f.locator('[name="email"]').fill("camille@example.com");
}

/** Clique un jour précis dans le calendrier (en changeant de mois si besoin). */
async function choisirJourCalendrier(page: Page, iso: string) {
  const f = page.locator("form");
  const bouton = f.locator(`button[data-date="${iso}"]`);
  for (let i = 0; i < 3 && (await bouton.count()) === 0; i++) await f.getByRole("button", { name: "Mois suivant" }).click();
  await bouton.click();
}

/** Jours cliquables du calendrier affiché et du mois suivant (puis retour au mois affiché). */
async function joursDisponibles(page: Page): Promise<string[]> {
  const f = page.locator("form");
  const lire = () => f.locator("table button:not([disabled])").evaluateAll((bs) => bs.map((b) => (b as HTMLElement).dataset.date!));
  const mois1 = await lire();
  await f.getByRole("button", { name: "Mois suivant" }).click();
  const mois2 = await lire();
  await f.getByRole("button", { name: "Mois précédent" }).click();
  return [...mois1, ...mois2];
}

async function finir(page: Page, date: string | null = ouvrable(10)) {
  const f = page.locator("form");
  if (date) await choisirJourCalendrier(page, date);
  await f.locator('[name="message"]').fill("Merci !");
  await f.locator('[name="source"]').selectOption("Instagram");
  await f.locator('[name="rgpd"]').check();
  // Le filtre anti-robots refuse les envois en moins de 3 secondes
  await page.waitForTimeout(3100);
  await f.getByRole("button", { name: "Envoyer ma demande" }).click();
}

/** Première date à partir de J+n qui n'est pas un dimanche. */
function ouvrable(n: number) {
  for (let i = n; i < n + 14; i++) {
    const d = dansJours(i);
    if (new Date(d + "T00:00:00Z").getUTCDay() !== 0) return d;
  }
  throw new Error("introuvable");
}

const CRENEAUX_ATTENDUS = ["11h00 – 12h00", "12h30 – 13h30", "14h00 – 15h00", "15h30 – 16h30", "17h00 – 18h00"];

/** Prochaine date (mercredi ou samedi) à au moins n jours, au format AAAA-MM-JJ. */
function prochainJourOuvert(n: number) {
  for (let i = n; i < n + 14; i++) {
    const d = dansJours(i);
    const j = new Date(d + "T00:00:00Z").getUTCDay();
    if (j === 3 || j === 6) return d;
  }
  throw new Error("introuvable");
}

/** Clique le premier jour disponible du calendrier « sur place » et renvoie sa date. */
async function choisirJourSurPlace(page: Page, avecJour?: string): Promise<string> {
  const f = page.locator("form");
  const cible = avecJour ? f.locator(`button[data-date="${avecJour}"]`) : f.locator("table button:not([disabled])").first();
  if ((await cible.count()) === 0) await f.getByRole("button", { name: "Mois suivant" }).click();
  await cible.first().click();
  return f.locator('input[name="date"]').evaluate((el) => (el as HTMLInputElement).value);
}

/** Règle la quantité d'un parfum (classiques par défaut) dans sa catégorie. */
async function parfum(page: Page, categorie: string, nom: string, quantite: number, taille: "classiques" | "mini" = "classiques") {
  const cat = page.locator("form details", { hasText: categorie }).first();
  if (!(await cat.evaluate((el) => (el as HTMLDetailsElement).open))) await cat.locator("summary").click();
  await cat.getByLabel(`Quantité : ${nom}, ${taille === "mini" ? "mini donuts" : "donuts classiques"}`, { exact: true }).fill(String(quantite));
}

test.beforeEach(async ({ page }) => {
  await page.request.delete(`${MOCK}/__calls`);
});

test("page d'accueil de Lyon : contenu, SEO, pas de défilement horizontal", async ({ page }) => {
  await page.goto("/lyon");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Des donuts pour toutes vos occasions");
  await expect(page.getByRole("link", { name: "Faire ma demande" }).first()).toBeVisible();
  for (const t of ["Quelle est votre demande ?", "Comment ça marche ?", "Nos réalisations", "Parfums et prix", "Questions fréquentes"]) {
    await expect(page.getByRole("heading", { name: t })).toBeVisible();
  }
  await expect(page.getByText("3,50 €").first()).toBeVisible();
  await expect(page.getByText("1,75 €").first()).toBeVisible();
  await expect(page.getByText("Champagne").first()).toBeVisible();
  await expect(page.getByText("Ferrero Rocher").first()).toBeVisible();
  await expect(page.getByText("Rocher", { exact: true })).toHaveCount(0);
  await expect(page).toHaveTitle(/Donuts pour anniversaires, événements et professionnels à Lyon Part-Dieu/);
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", /opengraph-image/);
  await expect(page.getByRole("link", { name: /Instagram @donutsanddonuts_lyonpartdieu/ }).first()).toBeVisible();
  // Lyon n'affiche que ses informations : ni l'Instagram ni les horaires de Strasbourg
  const pied = page.locator("footer");
  await expect(pied.getByText("Ouvert du lundi au samedi, de 10h à 20h")).toBeVisible();
  await expect(pied.getByText(/Place des Halles/)).toHaveCount(0);
  await expect(page.getByRole("link", { name: /Instagram @donutsanddonuts_strasbourg/ })).toHaveCount(0);
  const deborde = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  expect(deborde).toBe(false);
});

test("accessibilité (axe, WCAG AA) : accueil + formulaire ouvert + mentions", async ({ page }) => {
  const axe = () => new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  await page.goto("/"); // première page : choix de la boutique
  let r = await axe();
  expect(r.violations, JSON.stringify(r.violations, null, 1)).toEqual([]);
  await page.goto("/strasbourg");
  r = await axe();
  expect(r.violations, JSON.stringify(r.violations, null, 1)).toEqual([]);

  await page.goto("/lyon");
  r = await axe();
  expect(r.violations, JSON.stringify(r.violations, null, 1)).toEqual([]);
  await page.getByRole("button", { name: /Anniversaire/ }).click();
  await page.getByLabel("Sur place, à la boutique").check();
  await page.locator("form").getByRole("button", { name: "Envoyer ma demande" }).click(); // affiche les erreurs
  r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(r.violations, JSON.stringify(r.violations, null, 1)).toEqual([]);

  await page.goto("/mentions-legales");
  r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(r.violations, JSON.stringify(r.violations, null, 1)).toEqual([]);
});

test("formulaire vide : messages d'erreur et rien n'est envoyé", async ({ page }) => {
  const f = await ouvrir(page, /Commande personnalisée/);
  await f.getByRole("button", { name: "Envoyer ma demande" }).click();
  await expect(f.getByRole("alert")).toContainText("champs à corriger");
  await expect(f.getByText("Indiquez votre prénom.")).toBeVisible();
  await expect(f.getByText("Cochez cette case pour que la boutique puisse vous recontacter.")).toBeVisible();
  await expect(f.locator('[name="prenom"]')).toBeFocused();
  expect(await appels(page)).toHaveLength(0);
});

test("calendrier : les 5 prochains jours et les dimanches sont bloqués sur tous les formulaires", async ({ page }) => {
  const verifier = async (f: ReturnType<Page["locator"]>) => {
    await expect(f.getByRole("table")).toBeVisible();
    await expect(f.getByText(/au moins 5 jours/).first()).toBeVisible();
    await expect(f.getByText(/fermée le dimanche/).first()).toBeVisible();
    const jours = await joursDisponibles(page);
    expect(jours.length).toBeGreaterThan(0);
    for (const d of jours) {
      expect(d >= dansJours(5)).toBe(true); // jamais avant J+5
      expect(new Date(d + "T00:00:00Z").getUTCDay()).not.toBe(0); // jamais un dimanche
    }
    expect(jours[0]).toBe(ouvrable(5)); // le premier jour proposé est J+5 (ou le lundi suivant)
    await expect(f.locator(`button[data-date="${dansJours(4)}"]`)).toBeDisabled(); // J+4 bloqué (si affiché)
  };
  // Anniversaire à emporter
  let f = await ouvrir(page, /Anniversaire/);
  await expect(f.locator('input[name="date"]')).toHaveCount(0);
  await f.getByLabel("À emporter", { exact: true }).check();
  await verifier(f);
  // Commande personnalisée
  f = await ouvrir(page, /Commande personnalisée/);
  await verifier(f);
  // Professionnel
  f = await ouvrir(page, /professionnel/);
  await verifier(f);
});

test("calendrier : sans date, le formulaire demande d'en choisir une", async ({ page }) => {
  const f = await ouvrir(page, /Commande personnalisée/);
  await coordonnees(page);
  await f.getByLabel("EVJF", { exact: true }).check();
  await f.locator('[name="theme"]').fill("Rose");
  await f.locator('[name="nb_donuts"]').fill("12");
  await f.getByLabel(/Boîte\(s\)/).check();
  await f.locator('[name="heure_retrait"]').fill("14:00");
  await finir(page, null);
  await expect(f.getByText("Choisissez une date.")).toBeVisible();
  expect(await appels(page)).toHaveLength(0);
});

test("première page : choix de la boutique ; les liens Instagram avec ?boutique= vont directement à la bonne page", async ({ page }) => {
  await page.goto("/?utm_source=instagram&utm_medium=bio");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Des donuts pour toutes vos occasions");
  await expect(page.getByText("Dans quelle boutique souhaitez-vous commander ?")).toBeVisible();
  await expect(page.getByRole("button", { name: /Faire ma demande/ })).toHaveCount(0); // pas de formules avant d'avoir choisi
  await expect(page).toHaveTitle(/Lyon Part-Dieu et Strasbourg/);
  // première page neutre : ni adresse, ni horaires, ni Instagram d'une boutique (seulement les 2 cartes de choix)
  await expect(page.locator("footer").getByText(/rue du Docteur Bouchut|place des Halles|Ouvert du lundi/)).toHaveCount(0);
  await expect(page.getByText("📍 Lyon Part-Dieu · Strasbourg")).toHaveCount(0);
  await expect(page.getByRole("link", { name: /Instagram @/ })).toHaveCount(0);
  // le choix garde les paramètres de provenance
  await page.getByRole("main").getByRole("link", { name: /Strasbourg/ }).click();
  await expect(page).toHaveURL(/\/strasbourg\?utm_source=instagram&utm_medium=bio$/);
  await expect(page).toHaveTitle(/à Strasbourg/);
  await expect(page.getByRole("button", { name: /Anniversaire/ })).toBeVisible();
  await expect(page.getByText("À emporter uniquement.").first()).toBeVisible(); // texte de la carte Anniversaire à Strasbourg
  // anciens liens ?boutique=… : redirigés, provenance conservée
  await page.goto("/?boutique=lyon&utm_source=instagram");
  await expect(page).toHaveURL(/\/lyon\?utm_source=instagram$/);
  await expect(page).toHaveTitle(/professionnels à Lyon Part-Dieu/);
  await page.goto("/?boutique=strasbourg");
  await expect(page).toHaveURL(/\/strasbourg$/);
  expect((await page.goto("/paris"))?.status()).toBe(404);
  // lien « Changer de boutique »
  await page.goto("/lyon");
  await page.getByRole("link", { name: "Changer de boutique" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByText("Dans quelle boutique souhaitez-vous commander ?")).toBeVisible();
});

test("chaque boutique a sa page : options sur place seulement à Lyon, adresse et Instagram de la boutique", async ({ page }) => {
  await page.goto("/lyon");
  await expect(page.getByText("(anniversaire sur place)").first()).toBeVisible();
  await expect(page.locator("footer").getByText(/17 rue du Docteur Bouchut/)).toBeVisible();
  await page.goto("/strasbourg");
  await expect(page.getByText("(anniversaire sur place)")).toHaveCount(0);
  await expect(page.locator("footer").getByText(/24 place des Halles/)).toBeVisible();
  await expect(page.locator("footer").getByText(/9h30 à 20h/)).toBeVisible();
  await expect(page.getByRole("link", { name: /Instagram @donutsanddonuts_strasbourg/ }).first()).toBeVisible();
  await expect(page.getByText(/Docteur Bouchut|Westfield/)).toHaveCount(0); // rien de Lyon sur la page de Strasbourg
  await expect(page.getByRole("link", { name: /Instagram @donutsanddonuts_lyonpartdieu/ })).toHaveCount(0);
  const ld = await page.locator('script[type="application/ld+json"]').first().textContent();
  expect(JSON.parse(ld!)).toMatchObject({ "@type": "Bakery", address: { addressLocality: "Strasbourg" }, openingHoursSpecification: [{ opens: "09:30", closes: "20:00" }] });
});

test("STRASBOURG : anniversaire à emporter uniquement, envoi de bout en bout", async ({ page }) => {
  const f = await ouvrir(page, /Anniversaire/, "/strasbourg");
  await expect(f.getByText("À Strasbourg, les anniversaires sont uniquement à emporter.")).toBeVisible();
  await expect(f.getByLabel("Sur place, à la boutique")).toHaveCount(0);
  await expect(f.getByText("Bougies et décoration")).toHaveCount(0);
  await expect(f.getByText("Créneau horaire souhaité")).toHaveCount(0); // pas de créneaux « sur place »
  await expect(f.locator('[name="heure_retrait"]')).toHaveAttribute("min", "09:30"); // Strasbourg ouvre à 9h30
  await expect(f.locator('[name="heure_retrait"]')).toHaveAttribute("max", "19:45");
  await expect(f.getByText("Entre 9h30 et 20h.")).toBeVisible();
  await coordonnees(page);
  await f.locator('[name="heure_retrait"]').fill("09:30");
  await f.locator('[name="nb_donuts"]').fill("12");
  await page.getByLabel(/Boîte\(s\)/).check();
  await finir(page);
  await expect(page.getByRole("status")).toContainText("Merci, la boutique vous recontacte sous 48 h");
  await expect(page.getByRole("status")).toContainText("Donuts & Donuts Strasbourg");
  const c = await appels(page);
  expect(c.find((x) => x.path === "/rest/v1/demandes")!.json).toMatchObject({ type: "anniversaire", details: { boutique: "strasbourg", mode: "a_emporter", heure_retrait: "09:30" } });
  const mail = c.find((x) => x.path === "/emails")!;
  expect(String(mail.json!.subject)).toMatch(/^\[ANNIVERSAIRE\] \[STRASBOURG\] Camille Martin – /);
  expect(String(mail.json!.text)).toContain("Boutique : Strasbourg");
});

test("anniversaire sur place : calendrier mercredi/samedi dès J+5, créneaux d'1 h, 4 enfants et 1 adulte maximum", async ({ page }) => {
  const f = await ouvrir(page, /Anniversaire/);
  await expect(f.locator('input[name="date"]')).toHaveCount(0); // pas avant d'avoir choisi sur place / à emporter
  await page.getByLabel("Sur place, à la boutique").check();
  await expect(f.getByRole("table")).toBeVisible();
  await expect(f.getByText("Aucune date choisie pour l'instant.")).toBeVisible();
  await expect(f.getByLabel("11h00 – 12h00")).toHaveCount(0); // créneaux visibles seulement après avoir choisi une date

  // Seuls les mercredis et samedis, à partir de J+5, sont cliquables (mois affiché + mois suivant)
  const lire = () => f.locator("table button:not([disabled])").evaluateAll((bs) => bs.map((b) => (b as HTMLElement).dataset.date!));
  let dispos = await lire();
  await f.getByRole("button", { name: "Mois suivant" }).click();
  dispos = [...dispos, ...(await lire())];
  expect(dispos.length).toBeGreaterThan(0);
  for (const d of dispos) {
    expect([3, 6]).toContain(new Date(d + "T00:00:00Z").getUTCDay());
    expect(d >= dansJours(5)).toBe(true);
  }
  expect(dispos[0]).toBe(prochainJourOuvert(5)); // le premier jour proposé est bien le prochain mer./sam. à J+5 ou plus
  await f.getByRole("button", { name: "Mois précédent" }).click();

  const jour = await choisirJourSurPlace(page);
  await expect(f.getByText(/Date choisie/)).toContainText(String(Number(jour.slice(8))));
  const noms = await f.locator('input[name="creneau"]').evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value));
  expect(noms).toEqual(CRENEAUX_ATTENDUS); // 5 créneaux d'1 h avec 30 min de pause
  await expect(f.getByText("4 enfants et 1 adulte maximum par créneau")).toBeVisible();
  await expect(f.locator('[name="enfants"]')).toHaveAttribute("max", "4");
  await expect(f.locator('[name="adultes"]')).toHaveAttribute("max", "1");
  await coordonnees(page);
  await f.getByLabel("14h00 – 15h00").check();
  await f.locator('[name="enfants"]').fill("5");
  await f.locator('[name="adultes"]').fill("2");
  await f.locator('[name="nb_donuts"]').fill("12");
  await page.getByLabel(/Boîte\(s\)/).check();
  await finir(page, null);
  await expect(f.getByText("Sur place, 4 enfants maximum par créneau.")).toBeVisible();
  await expect(f.getByText("Sur place, 1 adulte maximum par créneau.")).toBeVisible();
  await expect(f.getByText(/Indiquez si vous apportez vos bougies et votre déco, ou si Donuts & Donuts s'occupe de tout/)).toBeVisible();
  expect(await appels(page)).toHaveLength(0);
});

test("bougies et déco : question seulement sur place ; « Donuts & Donuts s'occupe de tout » = bougie + 1 ballon par enfant", async ({ page }) => {
  const f = await ouvrir(page, /Anniversaire/);
  await page.locator("form").getByLabel("À emporter", { exact: true }).check();
  await expect(f.getByText("Bougies et décoration")).toHaveCount(0);
  await page.getByLabel("Sur place, à la boutique").check();
  await expect(f.getByText("Bougies et décoration")).toBeVisible();
  await expect(f.getByLabel("Je ramène mes bougies et ma déco")).toBeVisible();
  const toutFaire = f.getByLabel(/Donuts & Donuts s'occupe de tout/);
  await expect(toutFaire).toBeVisible();
  await expect(f.getByText(/bougie 2\s€ \+ 1\sballon par enfant, 3\s€\/enfant/)).toBeVisible();
  // en italique et plus petit que le libellé principal
  const style = await f.getByText(/bougie 2\s€ \+ 1\sballon par enfant/).evaluate((el) => {
    const s = getComputedStyle(el);
    return { italic: s.fontStyle, taille: parseFloat(s.fontSize), parent: parseFloat(getComputedStyle(el.parentElement!).fontSize) };
  });
  expect(style.italic).toBe("italic");
  expect(style.taille).toBeLessThan(style.parent);
  // aucune case séparée pour la bougie ou le ballon
  await expect(f.getByLabel(/Bougie d'anniversaire/)).toHaveCount(0);
  await expect(f.getByLabel(/Ballon hélium/)).toHaveCount(0);

  await toutFaire.check();
  await expect(f.getByText(/Indiquez le nombre d'enfants ci-dessus/)).toBeVisible();
  await f.locator('[name="enfants"]').fill("2");
  await expect(f.getByText("Total : 8 €")).toBeVisible(); // bougie 2 € + 2 ballons × 3 €
  await f.getByLabel("Je ramène mes bougies et ma déco").check();
  await expect(f.getByText(/Total :/)).toHaveCount(0);
  expect(await appels(page)).toHaveLength(0);
});

test("anniversaire sur place : sans date, le message d'erreur s'affiche sur le calendrier", async ({ page }) => {
  const f = await ouvrir(page, /Anniversaire/);
  await page.getByLabel("Sur place, à la boutique").check();
  await coordonnees(page);
  await f.locator('[name="nb_donuts"]').fill("12");
  await page.getByLabel(/Boîte\(s\)/).check();
  await finir(page, null);
  await expect(f.getByText("Choisissez une date.")).toBeVisible();
  expect(await appels(page)).toHaveLength(0);
});

test("heure de retrait à Lyon : à partir de 10h", async ({ page }) => {
  const f = await ouvrir(page, /Commande personnalisée/);
  await expect(f.locator('[name="heure_retrait"]')).toHaveAttribute("min", "10:00");
  await expect(f.getByText("Entre 10h et 20h.")).toBeVisible();
});

test("pièce montée avec uniquement des mini donuts : acceptée", async ({ page }) => {
  const f = await ouvrir(page, /Commande personnalisée/);
  await expect(f.getByText(/Pièce montée \(donuts classiques, fourrés possibles, ou mini donuts\)/)).toBeVisible();
  await coordonnees(page);
  await f.getByLabel("Mariage", { exact: true }).check();
  await f.locator('[name="theme"]').fill("Blanc et or");
  await f.locator('[name="nb_minis"]').fill("24"); // aucun donut classique
  await f.getByLabel(/Pièce montée/).check();
  await f.locator('[name="heure_retrait"]').fill("14:00");
  await finir(page, ouvrable(10));
  await expect(page.getByRole("status")).toContainText("Merci, la boutique vous recontacte sous 48 h");
  const c = await appels(page);
  expect(c.find((x) => x.path === "/rest/v1/demandes")!.json).toMatchObject({ details: { presentation: "piece-montee", nb_donuts: 0, nb_minis: 24 } });
  expect(String(c.find((x) => x.path === "/emails")!.json!.text)).toContain("Mini donuts : 24");
});

test("minimum de 6 donuts contrôlé", async ({ page }) => {
  const f = await ouvrir(page, /Anniversaire/);
  await coordonnees(page);
  await page.locator("form").getByLabel("À emporter", { exact: true }).check();
  await f.locator('[name="heure_retrait"]').fill("15:00");
  await f.locator('[name="nb_donuts"]').fill("3");
  await f.locator('[name="nb_minis"]').fill("2");
  await page.getByLabel(/Boîte\(s\)/).check();
  await finir(page);
  await expect(f.locator(".erreur", { hasText: /Minimum 6 donuts/ })).toBeVisible();
  expect(await appels(page)).toHaveLength(0);
});

test("ANNIVERSAIRE sur place : envoi de bout en bout + UTM", async ({ page }) => {
  await ouvrir(page, /Anniversaire/, "/lyon?utm_source=instagram&utm_medium=bio&utm_campaign=noel");
  await coordonnees(page);
  const f = page.locator("form");
  await page.getByLabel("Sur place, à la boutique").check();
  const jour = await choisirJourSurPlace(page);
  await f.getByLabel("14h00 – 15h00").check();
  await f.locator('[name="enfants"]').fill("4");
  await f.locator('[name="adultes"]').fill("1");
  await f.getByLabel(/Donuts & Donuts s'occupe de tout/).check();
  await expect(f.getByText(/4 enfants × 3 € = 12 €/)).toBeVisible();
  await expect(f.getByText("Total : 14 €")).toBeVisible(); // bougie 2 € + 4 ballons × 3 €
  await f.locator('[name="age"]').fill("7");
  await f.locator('[name="prenom_fete"]').fill("Léa");
  await f.locator('[name="nb_donuts"]').fill("12");
  await f.locator('[name="nb_minis"]').fill("6");
  await page.getByLabel(/Pièce montée/).check();
  await f.locator('[name="deco"]').check();
  // 12 donuts classiques + 6 mini à répartir entre les parfums
  await parfum(page, "Les Chocolatés", "Nutella", 7);
  await parfum(page, "Le Festif", "Champagne", 5);
  await parfum(page, "Les Chocolatés", "Nutella", 4, "mini");
  await parfum(page, "Les Fruités", "Fraise", 2, "mini");
  await expect(f.getByRole("status").filter({ hasText: "Donuts classiques" })).toContainText("12 / 12");
  await expect(f.getByRole("status").filter({ hasText: "Donuts classiques" })).toContainText("Mini donuts : 6 / 6");
  await f.locator('[name="theme"]').fill("Licorne, rose et doré");
  await expect(f.getByText(/sans pouvoir les reproduire à l'identique/)).toBeVisible();
  await f.locator('input[type="file"]').setInputFiles(["public/images/donut-p8.webp", "public/images/salle-p28.webp"]);
  await expect(f.getByRole("button", { name: "Retirer la photo 2" })).toBeVisible();
  await finir(page, null);

  await expect(page.getByRole("status")).toContainText("Merci, la boutique vous recontacte sous 48 h");

  const c = await appels(page);
  const insert = c.find((x) => x.path === "/rest/v1/demandes" && x.method === "POST")!;
  expect(insert.headers.apikey).toBe("sb_secret_test");
  expect(insert.json).toMatchObject({
    type: "anniversaire",
    prenom: "Camille",
    nom: "Martin",
    email: "camille@example.com",
    date_souhaitee: jour,
    source: "Instagram",
    utm_source: "instagram",
    utm_medium: "bio",
    utm_campaign: "noel",
    details: {
      mode: "sur_place",
      creneau: "14h00 – 15h00",
      enfants: 4,
      adultes: 1,
      apport: "boutique",
      age: "7",
      prenom_fete: "Léa",
      nb_donuts: 12,
      nb_minis: 6,
      presentation: "piece-montee",
      deco: "on",
      repartition: { "Chocolatés : Nutella": { c: 7, m: 4 }, "Festif : Champagne": { c: 5, m: 0 }, "Fruités : Fraise": { c: 0, m: 2 } },
      theme: "Licorne, rose et doré",
    },
  });
  const mail = c.find((x) => x.path === "/emails")!;
  expect(String(mail.json!.subject)).toMatch(/^\[ANNIVERSAIRE\] \[LYON\] Camille Martin – /);
  expect(mail.json!.to).toEqual(["donutsdonuts.lyonpartdieu@gmail.com"]);
  expect(mail.json!.reply_to).toBe("camille@example.com");
  for (const t of ["Sur place", "14h00 – 15h00", "Léa", "s'occupe de tout", "Bougie d'anniversaire", "4 enfants × 3 € = 12 €", "Total options (bougie + ballons) : 14 €", "Pièce montée", "Nutella (Chocolatés) × 7", "Champagne (Festif) × 5", "Fraise (Fruités) × 2", "Licorne, rose et doré", "utm_source=instagram"]) {
    expect(String(mail.json!.text)).toContain(t);
  }
  const uploads = c.filter((x) => x.method === "POST" && x.path.startsWith("/storage/v1/object/inspirations/"));
  expect(uploads).toHaveLength(2);
  expect((insert.json!.details as { inspirations: string[] }).inspirations).toHaveLength(2);
  expect(String(mail.json!.text)).toContain("Photo d'inspiration 2");
  expect(c.some((x) => x.method === "PATCH")).toBe(true); // statut « e-mail envoyé » mis à jour
  // Une seule notification : pas d'e-mail au client
  expect(c.filter((x) => x.path === "/emails")).toHaveLength(1);
});

test("PERSONNALISÉE avec image d'inspiration : envoi de bout en bout", async ({ page }) => {
  await ouvrir(page, /Commande personnalisée/);
  await coordonnees(page);
  const f = page.locator("form");
  await page.getByLabel("Autre", { exact: true }).check();
  await f.locator('[name="evenement_autre"]').fill("Gender reveal");
  await f.locator('[name="theme"]').fill("Bleu et rose, message « Boy or girl ? »");
  await f.locator('input[type="file"]').setInputFiles("public/images/donut-p2.webp");
  await f.locator('[name="nb_minis"]').fill("24");
  await page.getByLabel(/Bouquet de brochettes/).check();
  await parfum(page, "Les Fruités", "Framboise", 24, "mini");
  await f.locator('[name="heure_retrait"]').fill("11:30");
  await finir(page);

  await expect(page.getByRole("status")).toContainText("Merci, la boutique vous recontacte sous 48 h");
  const c = await appels(page);
  const upload = c.find((x) => x.method === "POST" && x.path.startsWith("/storage/v1/object/inspirations/"))!;
  expect(["image/webp", "image/jpeg"]).toContain(upload.headers["content-type"]);
  expect(upload.size).toBeGreaterThan(1000);
  const insert = c.find((x) => x.path === "/rest/v1/demandes")!;
  expect(insert.json).toMatchObject({
    type: "personnalisee",
    image_path: expect.stringMatching(/\.(webp|jpg)$/),
    details: { evenement: "Autre", evenement_autre: "Gender reveal", nb_minis: 24, presentation: "brochettes", heure_retrait: "11:30", repartition: { "Fruités : Framboise": { c: 0, m: 24 } }, parfums: ["Fruités : Framboise"] },
  });
  const mail = c.find((x) => x.path === "/emails")!;
  expect(String(mail.json!.subject)).toMatch(/^\[PERSONNALISÉE\] \[LYON\] Camille Martin – /);
  expect(String(mail.json!.html)).toContain("Voir la photo");
  expect(String(mail.json!.text)).toContain("Autre : Gender reveal");
});

test("offre : tous les 9 donuts achetés, 3 offerts — affichée sur la page, encouragement dans le formulaire, mention dans l'e-mail", async ({ page }) => {
  // même offre et mêmes prix dans les deux boutiques
  for (const boutique of ["/lyon", "/strasbourg"]) {
    await page.goto(boutique);
    await expect(page.getByText("Donuts : tous les 9 achetés, 3 offerts")).toBeVisible();
    await expect(page.getByText("Mini donuts : tous les 18 achetés, 6 offerts")).toBeVisible();
    await expect(page.getByText(/24 mini donuts = 18 payés \+ 6 offerts/)).toBeVisible();
    // prix du menu de la boutique
    await expect(page.getByText("Donut Dubai :")).toContainText("4,00 €");
    await expect(page.getByText("Boîte de 6 donuts").locator("..")).toContainText("16,90 €");
    await expect(page.getByText("Boîte de 6 donuts").locator("..")).toContainText("5 + 1 offert");
    await expect(page.getByText("Boîte de 12 donuts").locator("..")).toContainText("29,90 €");
    await expect(page.getByText("Boîte de 12 donuts").locator("..")).toContainText("9 + 3 offerts");
    await expect(page.getByText(/12 donuts = 9 payés \+ 3 offerts/)).toBeVisible();
    await expect(page.getByText("3,50 €").first()).toBeVisible();
    await expect(page.getByText(/12 donuts commandés = 1 donut offert/)).toHaveCount(0); // ancienne offre retirée
  }
  const f = await ouvrir(page, /Commande personnalisée/);
  await f.locator('[name="nb_donuts"]').fill("9");
  await expect(f.getByText("Ajoutez 3 donuts pour avoir 3 donuts offerts !")).toBeVisible(); // il suffit de passer à 12
  await f.locator('[name="nb_donuts"]').fill("11");
  await expect(f.getByText("Ajoutez 1 donut pour avoir 3 donuts offerts !")).toBeVisible();
  await f.locator('[name="nb_donuts"]').fill("12");
  await expect(f.getByText("12 donuts dont 3 offerts (9 payés).")).toBeVisible();
  await f.locator('[name="nb_donuts"]').fill("24");
  await expect(f.getByText("24 donuts dont 6 offerts (18 payés).")).toBeVisible();
  // mini donuts : 24 = 18 payés + 6 offerts
  await f.locator('[name="nb_minis"]').fill("24");
  await expect(f.getByText("24 mini donuts dont 6 offerts (18 payés).")).toBeVisible();
  await f.locator('[name="nb_minis"]').fill("0");
  // envoi : la boutique voit les donuts offerts
  await coordonnees(page);
  await f.getByLabel("Soirée", { exact: true }).check();
  await f.locator('[name="theme"]').fill("Rose");
  await f.getByLabel(/Boîte\(s\)/).check();
  await f.locator('[name="heure_retrait"]').fill("14:00");
  await f.locator('[name="nb_donuts"]').fill("12");
  await finir(page);
  await expect(page.getByRole("status")).toContainText("Merci, la boutique vous recontacte sous 48 h");
  const mail = (await appels(page)).find((x) => x.path === "/emails")!;
  expect(String(mail.json!.text)).toContain("Donuts classiques : 12 (dont 3 offerts : 9 à payer)");
});

test("parfums : chaque bandeau de catégorie indique « Cliquer pour voir les parfums »", async ({ page }) => {
  for (const [carte, gauche] of [[/Commande personnalisée/, "personnalisée"], [/professionnel/, "pro"]] as const) {
    const f = await ouvrir(page, carte);
    if (gauche === "personnalisée") await f.locator('[name="nb_donuts"]').fill("12"); // les bandeaux apparaissent avec la commande
    const bandeaux = f.locator("details > summary");
    expect(await bandeaux.count()).toBe(5); // Chocolatés, Gourmands, Fruités, Fourrés, Festif
    for (let i = 0; i < 5; i++) await expect(bandeaux.nth(i).getByText("Cliquer pour voir les parfums")).toBeVisible();
    await bandeaux.first().click();
    await expect(bandeaux.first().getByText("Cliquer pour replier")).toBeVisible();
    await expect(bandeaux.first().getByText("Cliquer pour voir les parfums")).toBeHidden();
    await expect(bandeaux.nth(1).getByText("Cliquer pour voir les parfums")).toBeVisible(); // les autres restent fermés
  }
});

test("parfums : quantité par parfum, total en direct, alerte s'il en manque ou s'il y en a trop, envoi bloqué", async ({ page }) => {
  const f = await ouvrir(page, /Commande personnalisée/);
  await expect(f.getByText(/Indiquez d'abord le nombre de donuts ci-dessus/)).toBeVisible();
  await f.locator('[name="nb_donuts"]').fill("12");
  const statut = f.getByRole("status");
  await expect(statut).toContainText("Donuts classiques : 0 / 12");
  await expect(statut).toContainText("Aucun parfum choisi"); // facultatif tant que rien n'est choisi
  await parfum(page, "Les Chocolatés", "Nutella", 5);
  await expect(statut).toContainText("5 / 12");
  await expect(statut).toContainText("il en manque 7");
  // boutons + et −
  const cat = f.locator("details", { hasText: "Les Chocolatés" }).first();
  await cat.getByRole("button", { name: "Un de plus : Nutella, donuts classiques" }).click();
  await expect(cat.getByLabel("Quantité : Nutella, donuts classiques", { exact: true })).toHaveValue("6");
  await cat.getByRole("button", { name: "Un de moins : Nutella, donuts classiques" }).click();
  await expect(cat.getByLabel("Quantité : Nutella, donuts classiques", { exact: true })).toHaveValue("5");
  await parfum(page, "Les Gourmands", "Spéculoos", 7);
  await expect(statut).toContainText("12 / 12");
  await expect(statut).toContainText("le compte est bon");
  await parfum(page, "Les Chocolatés", "Nutella", 7);
  await expect(statut).toContainText("14 / 12");
  await expect(statut).toContainText("2 en trop");
  // l'envoi est refusé tant que le compte n'est pas bon
  await coordonnees(page);
  await f.getByLabel("EVJF", { exact: true }).check();
  await f.locator('[name="theme"]').fill("Rose et or");
  await f.getByLabel(/Boîte\(s\)/).check();
  await f.locator('[name="heure_retrait"]').fill("14:00");
  await finir(page);
  await expect(f.getByText("Vos parfums ne correspondent pas à votre commande : 2 donuts classiques en trop.")).toBeVisible();
  expect(await appels(page)).toHaveLength(0);
  // on corrige : le compte est bon, l'envoi passe
  await parfum(page, "Les Chocolatés", "Nutella", 5);
  await finir(page);
  await expect(page.getByRole("status")).toContainText("Merci, la boutique vous recontacte sous 48 h");
});

test("parfums : 10 donuts de 6 parfums différents (60 donuts), enregistrés et envoyés dans l'e-mail", async ({ page }) => {
  const f = await ouvrir(page, /Commande personnalisée/);
  await coordonnees(page);
  await f.getByLabel("Mariage", { exact: true }).check();
  await f.locator('[name="theme"]').fill("Blanc et or");
  await f.locator('[name="nb_donuts"]').fill("60");
  await f.getByLabel(/Boîte\(s\)/).check();
  const six: [string, string][] = [
    ["Les Chocolatés", "Nutella"],
    ["Les Chocolatés", "Kinder Maxi"],
    ["Les Gourmands", "Bueno"],
    ["Les Gourmands", "Caramel"],
    ["Les Fruités", "Fraise"],
    ["Les Fruités", "Mangue"],
  ];
  for (const [categorie, nom] of six) await parfum(page, categorie, nom, 10);
  await expect(f.getByRole("status")).toContainText("60 / 60");
  await expect(f.getByRole("status")).toContainText("le compte est bon");
  await f.locator('[name="heure_retrait"]').fill("14:00");
  await finir(page);
  await expect(page.getByRole("status")).toContainText("Merci, la boutique vous recontacte sous 48 h");
  const c = await appels(page);
  const details = c.find((x) => x.path === "/rest/v1/demandes")!.json!.details as { repartition: Record<string, { c: number; m: number }>; parfums: string[] };
  expect(Object.keys(details.repartition)).toHaveLength(6);
  for (const q of Object.values(details.repartition)) expect(q).toEqual({ c: 10, m: 0 });
  expect(details.parfums).toHaveLength(6);
  const texte = String(c.find((x) => x.path === "/emails")!.json!.text);
  for (const attendu of ["Nutella (Chocolatés) × 10", "Kinder Maxi (Chocolatés) × 10", "Bueno (Gourmands) × 10", "Caramel (Gourmands) × 10", "Fraise (Fruités) × 10", "Mangue (Fruités) × 10"]) {
    expect(texte).toContain(attendu);
  }
});

test("parfums : classiques et mini sont comptés séparément ; les fourrés n'existent pas en mini", async ({ page }) => {
  const f = await ouvrir(page, /Commande personnalisée/);
  await f.locator('[name="nb_donuts"]').fill("6");
  await f.locator('[name="nb_minis"]').fill("6");
  const statut = f.getByRole("status");
  await expect(statut).toContainText("Donuts classiques : 0 / 6");
  await expect(statut).toContainText("Mini donuts : 0 / 6");
  const fourres = f.locator("details", { hasText: "Les Fourrés" }).first();
  await fourres.locator("summary").click();
  await expect(fourres.getByLabel("Quantité : Dubai, donuts classiques", { exact: true })).toBeVisible();
  await expect(fourres.getByLabel("Quantité : Dubai, mini donuts", { exact: true })).toHaveCount(0);
  await expect(fourres.getByText("Pas disponible en mini").first()).toBeVisible();
  await parfum(page, "Les Chocolatés", "Nutella", 3);
  await parfum(page, "Les Chocolatés", "Nutella", 6, "mini");
  await expect(statut).toContainText("Donuts classiques : 3 / 6");
  await expect(statut).toContainText("il en manque 3");
  await expect(statut).toContainText("Mini donuts : 6 / 6");
  // commande en mini uniquement : la catégorie des fourrés l'explique
  await f.locator('[name="nb_donuts"]').fill("0");
  await expect(statut).not.toContainText("Donuts classiques");
  await expect(f.locator("details", { hasText: "Les Fourrés" }).first()).toContainText("n'existent pas en mini");
});

test("photos : 3 maximum, retrait possible", async ({ page }) => {
  const f = await ouvrir(page, /Anniversaire/);
  const input = f.locator('input[type="file"]');
  await input.setInputFiles(["public/images/donut-p2.webp", "public/images/donut-p7.webp", "public/images/donut-p8.webp", "public/images/donut-p12.webp"]);
  await expect(f.getByText(/3 photos maximum/)).toBeVisible();
  await expect(f.getByRole("img", { name: /Photo ajoutée/ })).toHaveCount(3);
  await expect(input).toHaveCount(0); // bouton d'ajout masqué une fois plein
  await f.getByRole("button", { name: "Retirer la photo 1" }).click();
  await expect(f.getByRole("img", { name: /Photo ajoutée/ })).toHaveCount(2);
  await expect(f.getByText("Ajouter une autre photo")).toBeVisible();
});

test("cartes : diaporama de photos (clic, flèches, points) sans ouvrir le formulaire", async ({ page }) => {
  await page.goto("/lyon");
  const carrousel = page.getByRole("region", { name: /Photos : Anniversaire/ });
  const statut = carrousel.locator("p[aria-live]");
  await expect(statut).toHaveText("Photo 1 sur 4");
  await carrousel.getByRole("button", { name: "Photo suivante" }).click();
  await expect(statut).toHaveText("Photo 2 sur 4");
  await carrousel.getByRole("img").nth(1).click(); // un clic sur l'image visible fait avancer
  await expect(statut).toHaveText("Photo 3 sur 4");
  await carrousel.getByRole("button", { name: "Photo précédente" }).click();
  await expect(statut).toHaveText("Photo 2 sur 4");
  await carrousel.getByRole("button", { name: "Afficher la photo 4" }).click();
  await expect(statut).toHaveText("Photo 4 sur 4");
  await carrousel.getByRole("button", { name: "Photo suivante" }).click(); // reboucle
  await expect(statut).toHaveText("Photo 1 sur 4");
  // Clavier : on atteint la zone avec Tab, puis flèche droite
  await carrousel.getByRole("group").first().evaluate((el) => (el.parentElement as HTMLElement).focus());
  await page.keyboard.press("ArrowRight");
  await expect(statut).toHaveText("Photo 2 sur 4");
  // Clics rapides : deux « suivante » d'affilée = deux photos plus loin
  const suivante = carrousel.getByRole("button", { name: "Photo suivante" });
  await suivante.click();
  await suivante.click();
  await expect(statut).toHaveText("Photo 4 sur 4");
  await suivante.click();
  await expect(statut).toHaveText("Photo 1 sur 4");
  await expect(page.locator("form")).toHaveCount(0); // aucun formulaire ouvert par ces clics
  // La carte pro n'a qu'une photo : pas de flèches
  await expect(page.getByRole("region", { name: /Photos : Vous êtes un professionnel/ }).getByRole("button")).toHaveCount(0);
});

test("galerie : 4 photos visibles sur grand écran, défilement pour voir les autres", async ({ page }) => {
  await page.goto("/lyon");
  const galerie = page.getByRole("region", { name: /Galerie de photos/ });
  const piste = galerie.locator("ul");
  await piste.scrollIntoViewIfNeeded();
  const largeur = page.viewportSize()!.width;
  const photos = piste.locator("li");
  expect(await photos.count()).toBeGreaterThan(4);
  const visible = async (i: number) =>
    photos.nth(i).evaluate((li) => {
      const r = li.getBoundingClientRect();
      const c = li.parentElement!.getBoundingClientRect();
      return r.left >= c.left - 1 && r.right <= c.right + 1;
    });
  expect(await piste.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true); // il y a de quoi défiler
  if (largeur >= 1024) {
    for (let i = 0; i < 4; i++) expect(await visible(i)).toBe(true);
    expect(await visible(4)).toBe(false);
    await expect(galerie.getByRole("button", { name: "Photos précédentes" })).toHaveCount(0);
    await galerie.getByRole("button", { name: "Photos suivantes" }).click();
    await expect.poll(() => piste.evaluate((el) => el.scrollLeft)).toBeGreaterThan(100);
    await expect(galerie.getByRole("button", { name: "Photos précédentes" })).toBeVisible();
  } else {
    // Téléphone : plus d'une photo mais pas la suivante entière (elle dépasse), balayage natif
    expect(await visible(0)).toBe(true);
    expect(await visible(1)).toBe(false);
    await piste.evaluate((el) => el.scrollBy({ left: el.clientWidth, behavior: "instant" }));
    await expect.poll(() => piste.evaluate((el) => el.scrollLeft)).toBeGreaterThan(100);
  }
  const deborde = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  expect(deborde).toBe(false);
});

test("PRO récurrent, parfums à définir : envoi de bout en bout", async ({ page }) => {
  await ouvrir(page, /Vous êtes un professionnel/);
  await coordonnees(page);
  const f = page.locator("form");
  await f.locator('[name="societe"]').fill("Traiteur Bellecour");
  await f.locator('[name="secteur"]').selectOption("Traiteur");
  await f.locator('[name="siret"]').fill("123 456 789 00012");
  await page.getByLabel("Revente").check();
  await f.locator('[name="quantite"]').fill("100 donuts");
  await page.getByLabel("Récurrente").check();
  await f.locator('[name="rythme"]').fill("Chaque vendredi");
  await f.locator('[name="budget"]').fill("300 € par semaine");
  await page.getByLabel("À définir ensemble").check();
  await expect(f.getByText("3,50 €")).toHaveCount(0); // pas de prix pour les pros
  await finir(page);

  await expect(page.getByRole("status")).toContainText("Merci, la boutique vous recontacte sous 48 h");
  const c = await appels(page);
  expect(c.find((x) => x.path === "/rest/v1/demandes")!.json).toMatchObject({
    type: "pro",
    details: { societe: "Traiteur Bellecour", secteur: "Traiteur", siret: "12345678900012", usage: "Revente", frequence: "recurrente", rythme: "Chaque vendredi", parfums: ["À définir ensemble"] },
  });
  const mail = c.find((x) => x.path === "/emails")!;
  expect(String(mail.json!.subject)).toMatch(/^\[PRO\] \[LYON\] Camille Martin \(Traiteur Bellecour\) – /);
  expect(String(mail.json!.text)).toContain("Date de la première commande");
});

test("anti-spam : champ invisible rempli → rien n'est enregistré ni envoyé", async ({ page }) => {
  const fd = {
    type: "pro",
    site_web: "http://spam.example",
    t: String(Date.now() - 60_000),
    prenom: "Bot",
    nom: "Bot",
    telephone: "0612345678",
    email: "bot@example.com",
    date: dansJours(10),
    rgpd: "on",
  };
  const res = await page.request.post("/api/demande", { multipart: fd });
  expect(res.ok()).toBe(true);
  // Envoi trop rapide (moins de 3 s) → ignoré aussi
  const res2 = await page.request.post("/api/demande", { multipart: { ...fd, site_web: "", t: String(Date.now()) } });
  expect(res2.ok()).toBe(true);
  expect(await appels(page)).toHaveLength(0);
});

test("le serveur refuse une date à moins de 5 jours même hors du site", async ({ page }) => {
  const res = await page.request.post("/api/demande", {
    multipart: {
      type: "pro", t: String(Date.now() - 60_000), prenom: "A", nom: "B", telephone: "0612345678", email: "a@example.com",
      date: dansJours(2), rgpd: "on", societe: "X", secteur: "Entreprise", usage: "Revente", quantite: "10", frequence: "ponctuelle",
      budget: "100 €", parfums: "À définir ensemble",
    },
  });
  expect(res.status()).toBe(422);
  expect((await res.json()).erreurs.date).toMatch(/J\+5/);
  expect(await appels(page)).toHaveLength(0);
});

test("le serveur refuse un anniversaire sur place un jour fermé ou trop proche", async ({ page }) => {
  const base = {
    type: "anniversaire", t: String(Date.now() - 60_000), prenom: "A", nom: "B", telephone: "0612345678", email: "a@example.com",
    rgpd: "on", mode: "sur_place", creneau: "14h00 – 15h00", enfants: "2", adultes: "1", nb_donuts: "12", presentation: "boite",
  };
  // un mardi à plus de 5 jours
  let ferme = "";
  for (let i = 8; i < 22 && !ferme; i++) if (new Date(dansJours(i) + "T00:00:00Z").getUTCDay() === 2) ferme = dansJours(i);
  const r1 = await page.request.post("/api/demande", { multipart: { ...base, date: ferme } });
  expect(r1.status()).toBe(422);
  expect((await r1.json()).erreurs.date).toMatch(/mercredi et le samedi/);
  // un mercredi/samedi à moins de 5 jours
  let proche = "";
  for (let i = 0; i < 5 && !proche; i++) if ([3, 6].includes(new Date(dansJours(i) + "T00:00:00Z").getUTCDay())) proche = dansJours(i);
  if (proche) {
    const r2 = await page.request.post("/api/demande", { multipart: { ...base, date: proche } });
    expect(r2.status()).toBe(422);
    expect((await r2.json()).erreurs.date).toMatch(/au moins 5 jours/);
  }
  // un créneau inventé
  const r3 = await page.request.post("/api/demande", { multipart: { ...base, date: prochainJourOuvert(5), creneau: "12h00 – 13h00" } });
  expect(r3.status()).toBe(422);
  expect((await r3.json()).erreurs.creneau).toBeTruthy();
  // sur place sans avoir répondu pour les bougies et la déco
  const r4 = await page.request.post("/api/demande", { multipart: { ...base, date: prochainJourOuvert(5) } });
  expect(r4.status()).toBe(422);
  expect((await r4.json()).erreurs.apport).toMatch(/bougies et votre déco/);
  expect(await appels(page)).toHaveLength(0);
});

test("le serveur refuse un anniversaire sur place à Strasbourg ; sans boutique, la demande est pour Lyon", async ({ page }) => {
  const base = {
    type: "anniversaire", t: String(Date.now() - 60_000), prenom: "A", nom: "B", telephone: "0612345678", email: "a@example.com",
    rgpd: "on", mode: "sur_place", creneau: "14h00 – 15h00", apport: "apporte", enfants: "2", adultes: "1", nb_donuts: "12", presentation: "boite",
    date: prochainJourOuvert(6),
  };
  const r = await page.request.post("/api/demande", { multipart: { ...base, boutique: "strasbourg" } });
  expect(r.status()).toBe(422);
  expect((await r.json()).erreurs.mode).toMatch(/uniquement à emporter/);
  expect(await appels(page)).toHaveLength(0);
  const ok = await page.request.post("/api/demande", { multipart: base }); // ancienne page : pas de champ boutique
  expect(ok.ok()).toBe(true);
  const c = await appels(page);
  expect(c.find((x) => x.path === "/rest/v1/demandes")!.json).toMatchObject({ details: { boutique: "lyon" } });
  expect(String(c.find((x) => x.path === "/emails")!.json!.subject)).toMatch(/\[LYON\]/);
  const inconnue = await page.request.post("/api/demande", { multipart: { ...base, boutique: "paris" } });
  expect(inconnue.status()).toBe(422);
});

test("le serveur contrôle la répartition des parfums", async ({ page }) => {
  const base = {
    type: "personnalisee", t: String(Date.now() - 60_000), prenom: "A", nom: "B", telephone: "0612345678", email: "a@example.com",
    rgpd: "on", evenement: "EVJF", theme: "Rose", presentation: "boite", heure_retrait: "14:00", date: ouvrable(10),
    nb_donuts: "12", nb_minis: "6",
  };
  const post = (repartition: unknown) => page.request.post("/api/demande", { multipart: { ...base, repartition: JSON.stringify(repartition) } });
  // 12 classiques + 6 mini répartis exactement : accepté
  const bon = await post({ "Chocolatés : Nutella": { c: 12, m: 6 } });
  expect(bon.ok()).toBe(true);
  expect(await appels(page)).toHaveLength(3); // insertion, e-mail, mise à jour du statut
  await page.request.delete(`${MOCK}/__calls`);
  // il en manque
  const manque = await post({ "Chocolatés : Nutella": { c: 10, m: 6 } });
  expect(manque.status()).toBe(422);
  expect((await manque.json()).erreurs.parfums).toMatch(/il manque 2 donuts classiques/);
  // trop
  const trop = await post({ "Chocolatés : Nutella": { c: 12, m: 9 } });
  expect((await trop.json()).erreurs.parfums).toMatch(/3 mini donuts en trop/);
  // parfum inconnu, fourré en mini, quantité invalide
  expect((await post({ "Chocolatés : Saumon": { c: 12, m: 6 } })).status()).toBe(422);
  expect((await post({ "Fourrés : Dubai": { c: 12, m: 6 } })).status()).toBe(422);
  expect((await post({ "Chocolatés : Nutella": { c: -1, m: 6 } })).status()).toBe(422);
  expect((await page.request.post("/api/demande", { multipart: { ...base, repartition: "pas du json" } })).status()).toBe(422);
  expect(await appels(page)).toHaveLength(0);
  // aucun parfum choisi : accepté (à définir avec la boutique)
  expect((await page.request.post("/api/demande", { multipart: base })).ok()).toBe(true);
  // ancienne page : liste de parfums sans quantités, toujours acceptée
  await page.request.delete(`${MOCK}/__calls`);
  expect((await page.request.post("/api/demande", { multipart: { ...base, parfums: "Chocolatés : Nutella" } })).ok()).toBe(true);
});
