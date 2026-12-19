"use client";
import { useId, useState } from "react";
import { CATEGORIES_PARFUMS, parfumValue } from "@/lib/catalogue";
import { ecarts, QUANTITE_MAX, SANS_MINI, serialiser, totaux, type Repartition, type Taille } from "@/lib/parfums";
import { Erreur } from "./champs";

type Props = {
  /** Nombre de donuts classiques commandés (champ du formulaire) */
  nbDonuts: number;
  /** Nombre de mini donuts commandés */
  nbMinis: number;
  erreur?: string;
};

const NOM_TAILLE: Record<Taille, { court: string; long: string }> = {
  c: { court: "Classiques", long: "donuts classiques" },
  m: { court: "Mini", long: "mini donuts" },
};

function Compteur({ nom, taille, valeur, afficherTaille, onChange }: { nom: string; taille: Taille; valeur: number; afficherTaille: boolean; onChange: (n: number) => void }) {
  const libelle = `${nom}, ${NOM_TAILLE[taille].long}`;
  const bouton =
    "flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 border-[#d9b8cf] bg-white text-2xl font-bold leading-none text-violet disabled:opacity-30";
  return (
    <div className="flex items-center gap-1" role="group" aria-label={libelle}>
      {afficherTaille && <span className="mr-1 w-[4.5rem] text-sm text-[#5d3a58]">{NOM_TAILLE[taille].court}</span>}
      <button type="button" className={bouton} disabled={valeur === 0} onClick={() => onChange(valeur - 1)} aria-label={`Un de moins : ${libelle}`}>
        <span aria-hidden="true">−</span>
      </button>
      <input
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        value={valeur}
        aria-label={`Quantité : ${libelle}`}
        onChange={(e) => onChange(Math.min(QUANTITE_MAX, parseInt(e.target.value.replace(/\D/g, ""), 10) || 0))}
        onFocus={(e) => e.target.select()}
        className="h-11 w-14 rounded-xl border-2 border-[#c9a5bf] bg-white text-center text-base font-bold"
      />
      <button type="button" className={bouton} disabled={valeur >= QUANTITE_MAX} onClick={() => onChange(valeur + 1)} aria-label={`Un de plus : ${libelle}`}>
        <span aria-hidden="true">+</span>
      </button>
    </div>
  );
}

/**
 * Choix des parfums avec la quantité de chaque parfum (ex. 10 donuts × 6 parfums).
 * Affiche en direct le total choisi par rapport à la commande, et alerte s'il en manque ou s'il y en a trop.
 */
export function RepartitionParfums({ nbDonuts, nbMinis, erreur }: Props) {
  const id = useId();
  const [quantites, setQuantites] = useState<Repartition>({});

  const avecC = nbDonuts > 0;
  const avecM = nbMinis > 0;
  const deuxTailles = avecC && avecM;

  // Seules les tailles commandées comptent (si l'on réduit une commande à 0, ses parfums sont ignorés)
  const effectives: Repartition = {};
  for (const [cle, q] of Object.entries(quantites)) {
    const c = avecC ? q.c : 0;
    const m = avecM && !SANS_MINI.has(cle) ? q.m : 0;
    if (c > 0 || m > 0) effectives[cle] = { c, m };
  }
  const total = totaux(effectives);
  const ecart = ecarts(effectives, nbDonuts, nbMinis);
  const rienChoisi = total.c + total.m === 0;

  function changer(cle: string, taille: Taille, n: number) {
    setQuantites((prec) => {
      const q = prec[cle] ?? { c: 0, m: 0 };
      return { ...prec, [cle]: { ...q, [taille]: Math.max(0, n) } };
    });
  }

  const lignes: { taille: Taille; commande: number }[] = [];
  if (avecC) lignes.push({ taille: "c", commande: nbDonuts });
  if (avecM) lignes.push({ taille: "m", commande: nbMinis });

  return (
    <fieldset data-champ="parfums" tabIndex={-1} aria-describedby={`${id}-aide`} className="outline-none">
      <legend className="label">
        Parfums <span className="font-normal text-[#5d3a58]">(facultatif)</span>
      </legend>
      <p id={`${id}-aide`} className="aide mb-2">
        Choisissez combien de donuts vous voulez pour chaque parfum (par exemple 10 donuts de 6 parfums différents). Le total doit être égal à votre commande.
        Vous pouvez aussi laisser vide : la boutique choisira les parfums avec vous.
      </p>
      <input type="hidden" name="repartition" value={serialiser(effectives)} />

      {!avecC && !avecM ? (
        <p className="rounded-xl bg-poudre p-3 font-bold text-violet">Indiquez d&apos;abord le nombre de donuts ci-dessus (classiques et/ou mini) pour répartir les parfums.</p>
      ) : (
        <>
          <div className="space-y-2">
            {CATEGORIES_PARFUMS.map((cat) => {
              const choisis = cat.parfums.reduce((n, p) => {
                const q = effectives[parfumValue(cat, p)];
                return n + (q ? q.c + q.m : 0);
              }, 0);
              const toutSansMini = avecM && !avecC && cat.parfums.every((p) => SANS_MINI.has(parfumValue(cat, p)));
              return (
                <details key={cat.id} className="group rounded-xl border-2 border-[#ecd3e3] bg-white">
                  <summary className="flex min-h-12 cursor-pointer items-center justify-between gap-2 px-4 py-2 font-bold">
                    <span>
                      <span aria-hidden="true">{cat.emoji} </span>
                      {cat.titre}
                      {cat.note && <span className="block text-sm font-normal text-[#5d3a58]">{cat.note}</span>}
                      <span className="mt-0.5 block text-sm font-bold text-magenta-fonce">
                        <span className="group-open:hidden">▸ Cliquer pour voir les parfums</span>
                        <span className="hidden group-open:inline">▾ Cliquer pour replier</span>
                      </span>
                    </span>
                    {choisis > 0 && <span className="rounded-full bg-magenta px-2.5 py-0.5 text-sm text-white">{choisis}</span>}
                  </summary>
                  {toutSansMini ? (
                    <p className="px-4 pb-4">Ces parfums n&apos;existent pas en mini : ils ne sont disponibles qu&apos;en donuts classiques.</p>
                  ) : (
                    <ul className="px-4 pb-2">
                      {cat.parfums.map((p) => {
                        const cle = parfumValue(cat, p);
                        const q = quantites[cle] ?? { c: 0, m: 0 };
                        const sansMini = SANS_MINI.has(cle);
                        return (
                          <li key={cle} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-poudre py-2 first:border-t-0">
                            <span className="min-w-0 flex-1 basis-32">{p}</span>
                            <div className="flex flex-col gap-1">
                              {avecC && <Compteur nom={p} taille="c" valeur={q.c} afficherTaille={deuxTailles} onChange={(n) => changer(cle, "c", n)} />}
                              {avecM &&
                                (sansMini ? (
                                  <p className="text-sm text-[#5d3a58]">Pas disponible en mini</p>
                                ) : (
                                  <Compteur nom={p} taille="m" valeur={q.m} afficherTaille={deuxTailles} onChange={(n) => changer(cle, "m", n)} />
                                ))}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </details>
              );
            })}
          </div>

          {/* Total en direct + alerte : reste visible en bas de l'écran pendant qu'on choisit */}
          <div
            role="status"
            aria-live="polite"
            className={`sticky bottom-2 z-10 mt-3 space-y-0.5 rounded-2xl border-2 px-3 py-2 text-[0.95rem] shadow-lg ${
              rienChoisi
                ? "border-[#d9b8cf] bg-white text-encre"
                : ecart.c === 0 && ecart.m === 0
                  ? "border-[#1f7a3d] bg-[#e9f7ee] text-[#14532d]"
                  : "border-[#b34700] bg-[#fff1e0] text-[#6b2d00]"
            }`}
          >
            {lignes.map(({ taille, commande }) => {
              const choisi = total[taille];
              const e = ecart[taille];
              return (
                <p key={taille} className="font-bold">
                  {NOM_TAILLE[taille].court === "Mini" ? "Mini donuts" : "Donuts classiques"} : {choisi} / {commande}
                  {!rienChoisi && (
                    <span>
                      {" "}
                      {e === 0 ? (
                        <>
                          <span aria-hidden="true">✓</span> le compte est bon
                        </>
                      ) : e > 0 ? (
                        <>
                          <span aria-hidden="true">⚠</span> il en manque {e}
                        </>
                      ) : (
                        <>
                          <span aria-hidden="true">⚠</span> {-e} en trop
                        </>
                      )}
                    </span>
                  )}
                </p>
              );
            })}
            {rienChoisi && <p className="text-sm">Aucun parfum choisi pour l&apos;instant : vous pouvez laisser vide et choisir avec la boutique.</p>}
          </div>
        </>
      )}
      <Erreur id={`${id}-err`} message={erreur} />
    </fieldset>
  );
}
