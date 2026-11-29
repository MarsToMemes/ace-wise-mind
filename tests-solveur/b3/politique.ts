// B3 — Politique d'un joueur pour toute une range : le choix qu'il ferait avec chaque main, à un nœud donné. C'est ce
// que l'exploiteur a le droit de connaître (la stratégie), pas les cartes réelles.
//  - joueur simple ou site au flop et à la turn : on lui pose la question main par main (sa décision est déterministe :
//    le conseiller maison tire ses simulations avec une graine fixe) ;
//  - site à la river : le solveur résout le même jeu pour toutes les mains de sa range ; on le résout une fois et on lit
//    l'action la plus jouée par chaque main (joueurPage.riverPolicy, garde-fou D46 compris ; contrôlé main par main dans
//    le rapport). Une main absente de sa range change le jeu (la page l'ajoute avec un petit poids) : on la demande à
//    decide, une par une.
// Le site est le joueur construit sur les fonctions de la page (b4/joueurPage.ts, D47) : ta vraie range comprise.
import { decide, riverPolicy, type View, type Choice } from "../b4/joueurPage";

export type Hole = [string, string];
export const keyOf = (a: string, b: string) => (a < b ? a + b : b + a);
/** Clé d'un choix : genre, et montant « à » au centième pour une mise ou une relance. */
export const keyOfChoice = (c: Choice) => (c.kind === "bet" || c.kind === "raise" ? `${c.kind}:${Math.round((c.to ?? 0) * 100)}` : c.kind);

export interface PolicyStats { asked: number; riverSolves: number; riverOne: number }
export const pstats: PolicyStats = { asked: 0, riverSolves: 0, riverOne: 0 };

/** Choix du site pour chaque main (vue de l'adversaire, cartes remplacées). */
export function sitePolicy(v: View, hands: Hole[]): string[] {
  pstats.asked += hands.length;
  if (v.street === "River") {
    pstats.riverSolves++;
    const one = riverPolicy(v);
    return hands.map(h => {
      const c = one?.(h);
      if (c) return keyOfChoice(c);
      pstats.riverOne++;
      return keyOfChoice(decide({ ...v, hole: h }));
    });
  }
  return hands.map(h => keyOfChoice(decide({ ...v, hole: h })));
}

/** Choix d'un joueur simple et déterministe pour chaque main. */
export const simplePolicy = (dec: (v: View, r: () => number) => Choice) => (v: View, hands: Hole[]) =>
  hands.map(h => keyOfChoice(dec({ ...v, hole: h }, () => 0.5)));
