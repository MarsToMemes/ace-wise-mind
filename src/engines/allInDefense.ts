// Défense minimale face à un tapis en tête-à-tête (D46). Après un tapis, plus aucune décision : on paie avec la meilleure
// part de sa range, et seulement elle. Cette part vaut pot d'avant la mise / pot avec la mise (la « défense minimale ») :
// un bluff ne rapporte alors rien à l'adversaire, et sa value ne fait pas payer des mains trop faibles. La règle ne dépend
// pas de la range qu'on lui prête (c'est ce modèle que le banc B3 a exploité : trop de calls au flop et à la turn, trop de
// folds à la river). Classement des mains : force à l'abattage sur le board actuel, dans ta range (égalités pour moitié).
// D48 : cette défense est un plancher. On paie aussi une main qui reste rentable même si l'adversaire ne fait tapis
// qu'avec le haut (20 %) de sa range de départ (sa range préflop de la ligne, sans les filtres de la ligne jouée) : une
// main qui passe ce test ne peut pas être exploitée par des tapis de value. Mesuré sur l'analyse de B3 (après D47) :
// 23 mains couchées l'auraient été, toutes gagnantes (11 brelans, quintes, couleurs, deux paires, paires fortes).
// D63 : face à un tapis sans mise de ta part, le haut passe de 20 à 30 % (mesure sur l'analyse B3 du 1er déc. : 9 mains
// couchées en plus payées, toutes gagnantes). Face à une relance à tapis par-dessus ta mise (D62), il reste à 20 %.
import { handPercentile, removeDead } from "@/engines/postflopRanges";
import { rank7 } from "@/engines/handEval7";
import { FULL_DECK, type Combo } from "@/engines/rangeVsRange";

export interface AllInDefense {
  mdf: number; percentile: number; inTop: boolean;
  /** Main très forte (D48) : équité contre le haut de sa range de départ ≥ la cote (absent sans range de départ). */
  strong?: boolean; strongEquity?: number; price?: number;
  /** Part du haut de sa range utilisée pour ce test (D63 : 30 %, ou 20 % face à une relance à tapis sur ta mise). */
  share?: number;
  /** Payer : dans le haut de ta range, ou main très forte. */
  call: boolean;
  /** D62 : relance à tapis par-dessus ta mise → la défense minimale ne s'applique pas (seule la main très forte paie). */
  noFloor?: boolean;
}

/** Part du haut de la range de départ de l'adversaire contre laquelle une main doit rester rentable (D48 : 20 %, D63 : 30 %). */
export const STRONG_SHARE = 0.3;
/** Même test face à une relance à tapis par-dessus ta mise (D62, D63) : ces relances sont presque toujours fortes. */
export const STRONG_SHARE_RERAISE = 0.2;

/** Le haut de la range (part `share` du poids), classé par force à l'abattage sur le board actuel. */
export function topOfRange(range: Combo[], board: string[], dead: string[], share = STRONG_SHARE): Combo[] {
  const r = removeDead(range, [...board, ...dead]).filter(c => c.w > 0)
    .map(c => ({ c, s: rank7([...c.cards, ...board]) })).sort((a, b) => b.s - a.s);
  const tot = r.reduce((t, x) => t + x.c.w, 0);
  const out: Combo[] = [];
  let acc = 0;
  for (const x of r) { if (acc >= share * tot) break; out.push(x.c); acc += x.c.w; }
  return out;
}

/** Équité exacte de ta main contre ces mains (toutes les fins de board, sans tirage au hasard). */
export function exactEquity(hole: string[], board: string[], vs: Combo[]): number {
  const used = new Set([...hole, ...board]);
  const rest = FULL_DECK.filter(c => !used.has(c));
  const runs: string[][] = board.length >= 5 ? [[]] : board.length === 4 ? rest.map(c => [c]) : rest.flatMap((a, i) => rest.slice(i + 1).map(b => [a, b]));
  let win = 0, tot = 0;
  for (const v of vs) {
    if (used.has(v.cards[0]) || used.has(v.cards[1])) continue;
    for (const run of runs) {
      if (run.includes(v.cards[0]) || run.includes(v.cards[1])) continue;
      const b = [...board, ...run], me = rank7([...hole, ...b]), op = rank7([...v.cards, ...b]);
      win += v.w * (me > op ? 1 : me === op ? 0.5 : 0); tot += v.w;
    }
  }
  return tot > 0 ? win / tot : 0;
}

/** Part de ta range à défendre : pot d'avant la mise de l'adversaire / pot avec sa mise (pot = tout l'argent au milieu). */
export const minimumDefense = (potBB: number, toCallBB: number) => (potBB > 0 ? Math.max(0, Math.min(1, (potBB - toCallBB) / potBB)) : 0);

/** Payer clôt les enchères : un seul adversaire, et plus de relance possible (il est à tapis, ou ton tapis ne couvre pas). */
export const isTerminalCall = (o: { toCallBB: number; heroStackBB: number; canRaise?: boolean; opponents: number }) =>
  o.opponents === 1 && o.toCallBB > 0 && (o.canRaise === false || o.toCallBB >= o.heroStackBB - 1e-6);

/**
 * `villainStart` : range de départ de l'adversaire (sa range préflop de la ligne, cartes mortes retirées ou non) ; sans
 * elle, seule la défense minimale s'applique. La cote : à payer / (pot avec sa mise + à payer).
 */
export function allInDefense(hole: string[], heroRange: Combo[], board: string[], potBB: number, toCallBB: number, villainStart?: Combo[] | null,
  opts: { floor?: boolean } = {}): AllInDefense {
  // D62 : face à une relance à tapis par-dessus ta propre mise, pas de défense minimale (ces relances sont presque
  // toujours des mains fortes) ; seule une main rentable contre le haut de sa range paie
  const floor = opts.floor ?? true;
  const mdf = minimumDefense(potBB, toCallBB);
  const percentile = handPercentile(hole, heroRange, board);
  const inTop = percentile >= 1 - mdf;
  const noFloor = floor ? undefined : true;
  if (!villainStart?.length) return { mdf, percentile, inTop, call: floor && inTop, noFloor };
  const price = toCallBB / (potBB + toCallBB);
  const share = floor ? STRONG_SHARE : STRONG_SHARE_RERAISE;
  const top = topOfRange(villainStart, board, hole, share);
  const strongEquity = top.length ? exactEquity(hole, board, top) : 0;
  const strong = top.length > 0 && strongEquity >= price;
  return { mdf, percentile, inTop, strong, strongEquity, price, share, call: (floor && inTop) || strong, noFloor };
}

/** Phrase affichée. */
export const defenseText = (d: AllInDefense) => {
  const eq0 = `${Math.round(100 * (d.strongEquity ?? 0))} %`, need0 = `${Math.round(100 * (d.price ?? 0))} %`;
  const top = `${Math.round(100 * (d.share ?? (d.noFloor ? STRONG_SHARE_RERAISE : STRONG_SHARE)))} %`;
  if (d.noFloor) {
    const head = "Il relance à tapis par-dessus ta mise : la défense minimale ne s'applique pas (ces relances sont presque toujours des mains fortes).";
    if (d.strong === undefined) return `${head} Tu te couches.`;
    return d.strong
      ? `${head} Ta main reste rentable même contre les ${top} les plus forts de sa range (${eq0} d'équité, il en faut ${need0}) : tu paies.`
      : `${head} Contre les ${top} les plus forts de sa range, ta main n'a que ${eq0} d'équité (il en faut ${need0}) : tu te couches.`;
  }
  const base = `Face à un tapis, défense minimale : tu paies avec les ${Math.round(100 * d.mdf)} % du haut de ta range ; ta main est au ${Math.round(100 * d.percentile)}e centile de ta range, donc ${d.inTop ? "dedans" : "en dessous"}.`;
  if (d.inTop || d.strong === undefined) return base;
  const eq = `${Math.round(100 * (d.strongEquity ?? 0))} %`, need = `${Math.round(100 * (d.price ?? 0))} %`;
  return d.strong
    ? `${base} Mais elle reste rentable même contre les ${top} les plus forts de sa range (${eq} d'équité, il en faut ${need}) : tu paies.`
    : `${base} Contre les ${top} les plus forts de sa range, elle n'a que ${eq} d'équité (il en faut ${need}).`;
};
