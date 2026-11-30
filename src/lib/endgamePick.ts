// S3a (D54) — le solveur ne attend plus ta vraie range. Deux calculs : le « premier », lancé tout de suite avec ta range
// des règles de ligne, et le principal, avec ta vraie range (tes décisions passées rejouées) dès qu'elle est prête. La
// décision lit le principal dès qu'il a un résultat ; avant, le premier, étiqueté approximation avec l'écart écrit.
import type { EndgameView } from "@/components/DecisionVerdict";

export const EARLY_APPROX = "Premier calcul avec ta range des règles de ligne (ta vraie range, tes décisions passées rejouées, est en calcul) : approximation.";

export function pickEndgameView(main: EndgameView, early: EndgameView | null): EndgameView {
  if (main.result || !early?.result) return main;
  return { ...early, note: main.note, guard: null, approx: EARLY_APPROX, skip: main.skip ?? "ATTENTE_VRAIE_RANGE" };
}
