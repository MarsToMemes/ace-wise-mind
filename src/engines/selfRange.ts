// Ta vraie range (D47) : ta range de départ, puis chacune de tes décisions passées rejouée pour chaque main — on garde
// les mains avec lesquelles ta stratégie aurait fait exactement ce que tu as fait (même action, même montant). C'est la
// range qu'un adversaire qui connaît ta stratégie peut suivre (l'exploiteur du banc B3) ; les règles de ligne, elles,
// laissaient dans ta range des mains fortes que tu aurais misées (défense réelle face aux tapis : 1,7 % au flop au lieu
// de 5,5 % prévus).
// La stratégie est déterministe (le conseiller tire ses simulations avec une graine fixe) : le filtre est exact.
// Coût : un appel de ta stratégie par main encore possible et par décision passée (≈ 5 ms par main pour le conseiller,
// ≈ 1,4 s par décision) ; au fil de la main, seule la dernière décision est ajoutée.
import type { Combo } from "@/engines/rangeVsRange";

/** Choix de ta stratégie pour chaque main à ce moment-là (une clé par main, comparée à la clé de l'action jouée). */
export type SelfPolicy<V> = (view: V, hands: [string, string][]) => string[];

export class SelfRangeTracker<V> {
  private r: Combo[];
  /** Appels de la stratégie (une main = un appel). */
  calls = 0;
  /** Décisions où aucune main n'aurait fait l'action jouée (stratégie changée en cours de main) : range gardée. */
  inconsistent = 0;
  constructor(start: Combo[], private policy: SelfPolicy<V>, private boardOf: (v: V) => string[]) {
    this.r = start.filter(c => c.w > 0);
  }
  get range(): Combo[] { return this.r; }

  /** Ajoute une de tes décisions (sa vue, la clé de l'action jouée) et rend ta range après elle. */
  add(view: V, key: string): Combo[] {
    const dead = new Set(this.boardOf(view));
    const alive = this.r.filter(c => !dead.has(c.cards[0]) && !dead.has(c.cards[1]));
    const keys = this.policy(view, alive.map(c => [c.cards[0], c.cards[1]] as [string, string]));
    this.calls += alive.length;
    const kept = alive.filter((_, i) => keys[i] === key);
    if (kept.length) this.r = kept;
    else { this.r = alive; this.inconsistent++; }
    return this.r;
  }
}

/** Même calcul, d'un coup, depuis le départ. */
export function selfRange<V>(start: Combo[], past: { view: V; key: string }[], policy: SelfPolicy<V>, boardOf: (v: V) => string[]): Combo[] {
  const t = new SelfRangeTracker(start, policy, boardOf);
  for (const p of past) t.add(p.view, p.key);
  return t.range;
}
