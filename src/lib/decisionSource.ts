// Quel moteur a produit la décision affichée, et pourquoi le solveur CFR ne l'a pas produite (S1, docs/DECISIONS.md D52).
// L'étiquette est posée par la branche de code qui calcule la décision (lib/verdict.ts) ; le code de non-déclenchement
// vient de l'endroit exact où le solveur s'arrête (lib/postflopContext.ts, engines/endgame/solve.ts, le calcul en
// arrière-plan), jamais d'une déduction après coup.

export type EngineLabel = "Solveur CFR" | "Bibliothèque préflop" | "Bibliothèque de flops" | "Conseiller à règles" | "Moteur de base" | "Approximation";

export type SkipCode =
  | "PREFLOP_BIBLIOTHEQUE"       // préflop : la bibliothèque précalculée répond (le CFR ne couvre que turn et river)
  | "PREFLOP_HORS_BIBLIOTHEQUE"  // préflop : pas de réponse de la bibliothèque pour cette ligne ou cette profondeur
  | "FLOP_NON_COUVERT"           // flop : aucun solveur
  | "FLOP_BIBLIOTHEQUE"          // flop : la bibliothèque de flops précalculée répond (D66)
  | "FLOP_HORS_BIBLIOTHEQUE"     // flop : situation absente de la bibliothèque de flops (spot, type de pot, profondeur)
  | "FLOP_MAIN_HORS_RANGE"       // flop : ta main n'est pas dans la range calculée à cet endroit
  | "FLOP_CHARGEMENT"            // flop : fichier du flop en chargement
  | "SANS_POSITION"              // bouton ou ton siège non placés : pas de conseil postflop
  | "ATTENTE_VRAIE_RANGE"        // le solveur attend ta vraie range (décisions passées rejouées, D47)
  | "MULTIWAY"                   // 3 joueurs ou plus, sans solveur multiway pour ce spot
  | "MULTIWAY_IMPRECIS"          // solveur multiway pas assez précis dans le temps donné
  | "COMPTE_JOUEURS_DIVERGE"     // la page compte plusieurs adversaires, la main rejouée n'en a qu'un
  | "PAS_D_ADVERSAIRE"           // aucun adversaire identifié dans le coup
  | "AUTRES_JOUEURS_ACTIFS"      // un autre joueur agit sur la street en cours
  | "TAPIS_OU_POT_NUL"           // tapis effectif ou pot de départ nul
  | "PAS_TON_TOUR"               // ce n'est pas à toi de parler
  | "LIGNE_HORS_ARBRE"           // les actions saisies ne suivent pas l'arbre de mises (ordre ou type d'action)
  | "RANGE_VIDE"                 // la range adverse est vide après les filtres de ligne
  | "MAIN_HORS_JEU"              // ta main est incompatible avec le board
  | "CALCUL_EN_COURS"            // le solveur calcule, pas encore de premier résultat
  | "ERREUR_CALCUL"              // le calcul en arrière-plan a échoué
  | "GARDE_FOU"                  // garde-fou anti-bluff contre un récréatif (fiche joueur)
  | "SOLVEUR_NON_DEMANDE";       // aucune entrée du solveur et aucune raison connue (ne doit jamais arriver)

export const SKIP_TEXT: Record<SkipCode, string> = {
  PREFLOP_BIBLIOTHEQUE: "préflop : bibliothèque précalculée (le solveur CFR ne couvre que la turn et la river)",
  PREFLOP_HORS_BIBLIOTHEQUE: "préflop : ligne ou profondeur absente de la bibliothèque",
  FLOP_NON_COUVERT: "flop : pas de solveur à cette street",
  FLOP_BIBLIOTHEQUE: "flop : bibliothèque de flops précalculée (le solveur CFR ne couvre que la turn et la river)",
  FLOP_HORS_BIBLIOTHEQUE: "flop : situation absente de la bibliothèque de flops",
  FLOP_MAIN_HORS_RANGE: "flop : ta main n'est pas dans la range calculée à cet endroit",
  FLOP_CHARGEMENT: "flop : bibliothèque de flops en chargement",
  SANS_POSITION: "bouton ou ton siège non placés",
  ATTENTE_VRAIE_RANGE: "en attente de ta vraie range (décisions passées rejouées)",
  MULTIWAY: "3 joueurs ou plus, pas de solveur pour ce spot",
  MULTIWAY_IMPRECIS: "solveur multiway pas assez précis dans le temps donné",
  COMPTE_JOUEURS_DIVERGE: "nombre de joueurs dans le coup incohérent (la page en compte plus que la main rejouée)",
  PAS_D_ADVERSAIRE: "aucun adversaire identifié dans le coup",
  AUTRES_JOUEURS_ACTIFS: "un autre joueur agit sur cette street",
  TAPIS_OU_POT_NUL: "tapis effectif ou pot de départ nul",
  PAS_TON_TOUR: "ce n'est pas à toi de parler",
  LIGNE_HORS_ARBRE: "les actions saisies ne suivent pas l'arbre de mises",
  RANGE_VIDE: "range adverse vide après les filtres de ligne",
  MAIN_HORS_JEU: "ta main est incompatible avec le board",
  CALCUL_EN_COURS: "solveur en calcul, pas encore de résultat",
  ERREUR_CALCUL: "le calcul du solveur a échoué",
  GARDE_FOU: "garde-fou anti-bluff contre un récréatif",
  SOLVEUR_NON_DEMANDE: "aucune raison enregistrée",
};

/** Ce que le solveur a calculé, affiché avec sa décision. */
export interface SolverInfo {
  /** Arbre de mises utilisé (tailles). */
  tree: string;
  iterations: number;
  /** Exploitabilité mesurée, % du pot. */
  exploitPct: number;
  ms: number;
  /** Premier résultat, le calcul continue. */
  partial: boolean;
  /** Précision visée atteinte (exploitabilité ≤ TARGET_PCT) ; sinon résultat non convergé, jamais présenté comme final. */
  converged: boolean;
  players: number;
}

/**
 * Raison retenue pour le solveur, dans l'ordre : celle du contexte de la page (pas d'entrée du solveur), celle du calcul
 * (rien rendu, erreur), sinon « calcul en cours » quand le solveur est demandé mais n'a pas encore de résultat — y compris
 * le court instant où il est demandé sans avoir démarré.
 */
export function solverSkipOf(o: { contextSkip: SkipCode | null | undefined; requested: boolean; status: string; calcSkip?: SkipCode | null; hasResult: boolean }): SkipCode | null {
  if (o.contextSkip) return o.contextSkip;
  if (o.calcSkip) return o.calcSkip;
  if (o.requested && !o.hasResult && (o.status === "idle" || o.status === "running")) return "CALCUL_EN_COURS";
  return null;
}
