// Ce que la page conseille après le flop (D47, étape 3a) : extrait tel quel de Index.tsx (bloc postflopCtx) pour être
// appelé ailleurs — la vraie range (rejouer tes décisions passées main par main) et le banc d'essai, qui jouera alors
// exactement comme la page. Aucune différence de calcul avec l'ancien bloc.
import type { PlayerAction } from "@/components/ActionMenu";
import type { LiveHand } from "@/lib/liveHand";
import type { PotOptions, PotState } from "@/lib/potTracker";
import { trackPot } from "@/lib/potTracker";
import { advisePostflop, type PostflopAdvice } from "@/engines/postflopAdvisor";
import { filterByLine, filterByBet, removeDead, type LineEvent, type PostStreet } from "@/engines/postflopRanges";
import { expandRange, type Combo } from "@/engines/rangeVsRange";
import { getRange, slotsFor, actsFirstPostflop } from "@/engines/matchupRanges";
import { topPercentRange } from "@/engines/preflopEquity";
import { estimate as estimateStats } from "@/engines/playerStats";
import type { EndgameInput } from "@/engines/endgame/solve";
import type { MultiwayJob } from "@/hooks/use-multiway-solve";
import type { SkipCode } from "@/lib/decisionSource";
import { multiwayRoute } from "@/engines/multiway/route";
import { getSolverBaseGame } from "@/engines/solverSpots";
import { lineRanges, type LinePotType } from "@/engines/lineRanges";
import { loadMyRanges } from "@/engines/myRanges";
import { CASH_RAKE } from "@/core/rake";

export interface PostflopContextInput {
  currentStreet: string; hole: string[]; board: string[];
  /** Position de chaque siège (« » si le bouton n'est pas placé). */
  positions: string[];
  tableSize: number; userIdx: number; position: string;
  exploit: { villainSeat?: number | null; villainFile?: { counters: Parameters<typeof estimateStats>[0] } | null; realOpponents: number; adjust?: unknown };
  exploitMode: boolean;
  actionHistory: PlayerAction[]; folded: boolean[];
  dynamicPot: number; userToCall: number; effStack: number; effLeft: number;
  stakes?: { canRaise?: boolean } | null; currentBet: number; minRaiseTo: number | null | undefined;
  potState: PotState; potOpts: PotOptions; analyzerMode: string; liveHand: LiveHand;
  /** Ta vraie range (étape 3b) : remplace la range tirée des règles de ligne pour le conseil (pas encore pour le solveur). */
  heroRangeOverride?: Combo[] | null;
  /** Sans l'entrée du solveur de fin de main (rejouer tes décisions passées n'en a pas besoin). */
  skipEndgame?: boolean;
  /** Pourquoi le solveur est sauté (S1), ex. ATTENTE_VRAIE_RANGE quand la page attend ta vraie range. */
  skipReason?: SkipCode | null;
  /** Ta vraie range au début de la street (étape 3c) : celle que reçoit le solveur, qui rejoue lui-même la street. */
  heroRangeStreetStart?: Combo[] | null;
}

export interface PostflopContext {
  advice: PostflopAdvice; endgame: Omit<EndgameInput, "onProgress"> | null; endgameNote: string | null;
  /** Turn et river sans entrée du solveur ni solveur multiway : la raison précise (S1). */
  endgameSkip: SkipCode | null;
  rangeSource: string; multiway: MultiwayJob | null;
  /** Ta range de départ (ligne préflop), avant les filtres de ligne : le départ de ta vraie range. */
  heroStart: Combo[];
  /** Sa range à ce moment, AVANT de retirer tes cartes : pour les bloqueurs (D73) ; null sans adversaire identifié. */
  blockerRange: Combo[] | null;
}

export function postflopContext(inp: PostflopContextInput): PostflopContext | null {
  const { currentStreet, hole, board, positions, tableSize, userIdx, position, exploit, actionHistory, folded, dynamicPot, userToCall,
    effStack, effLeft, stakes, currentBet, minRaiseTo, potState, potOpts, analyzerMode, liveHand } = inp;
  const exploitSettings = { mode: inp.exploitMode };
    if (currentStreet === "Preflop" || hole.length < 2 || board.length < 3) return null;
    const posOf = (seat: number) => (seat >= 0 ? positions[seat] ?? "" : "");
    const heroPos = posOf(userIdx) || position;
    // adversaire principal : celui de l'exploit, sinon le dernier à avoir misé, sinon le premier encore en jeu ; jamais un
    // joueur couché (par une action ou par le bouton « Couché ») — S3b, D55 : sinon un adversaire qui n'a jamais misé était
    // remplacé par un joueur couché, et le solveur ne partait pas (AUTRES_JOUEURS_ACTIFS)
    const gone = new Set<number>(actionHistory.filter(a => a.type === "Fold").map(a => a.seatIdx));
    folded.forEach((f, k) => { if (f) gone.add(k); });
    let vSeat = exploit.villainSeat != null && !gone.has(exploit.villainSeat) ? exploit.villainSeat : -1;
    if (vSeat < 0) {
      for (let i = actionHistory.length - 1; i >= 0; i--) {
        const a = actionHistory[i];
        if (a.seatIdx !== userIdx && !gone.has(a.seatIdx) && (a.type === "Bet" || a.type === "Raise")) { vSeat = a.seatIdx; break; }
      }
    }
    if (vSeat < 0) vSeat = actionHistory.find(a => a.seatIdx !== userIdx && !gone.has(a.seatIdx))?.seatIdx ?? -1;
    const villainPos = vSeat >= 0 ? posOf(vSeat) || "BB" : heroPos === "BB" ? "BTN" : "BB";
    // qui a relancé préflop, et quel type de pot
    const pre = actionHistory.filter(a => a.street === "Preflop");
    const raises = pre.filter(a => a.type === "Raise" || a.type === "Bet");
    const lastRaiser = raises.length ? raises[raises.length - 1].seatIdx : -1;
    const heroIsPfr = lastRaiser >= 0 ? lastRaiser === userIdx : !actsFirstPostflop(heroPos, villainPos);
    const slots = slotsFor(heroIsPfr ? heroPos : villainPos, heroIsPfr ? villainPos : heroPos, raises.length >= 2 ? "3bet" : "srp");
    const combos = (slot: string, fallbackPct: number) => {
      const w = getRange(slot).weights;
      return expandRange(Object.keys(w).length ? w : topPercentRange(fallbackPct), board);
    };
    // ranges d'entrée : celles de la ligne préflop jouée (table du solveur cash), sauf si tu as réglé la tienne
    // dans « Mes ranges » ; à défaut, les situations types (pot simple / 3-betté, tête-à-tête)
    const baseGame = analyzerMode === "cash" ? getSolverBaseGame() : null;
    const lr = baseGame ? lineRanges(baseGame, positions.map((_, i) => posOf(i)), actionHistory, effStack) : null;
    const mine = loadMyRanges();
    const fromLine = (seat: number, slot: string) => {
      if (!lr || seat < 0 || (mine[slot] && Object.keys(mine[slot]).length)) return null;
      const w = lr.bySeat[seat];
      const top = w ? Math.max(0, ...Object.values(w)) : 0;
      // poids relatifs ramenés à 1 pour la main la plus présente (les filtres suivants ont des seuils absolus)
      return top > 0 ? expandRange(Object.fromEntries(Object.entries(w).map(([h, x]) => [h, x / top])), board) : null;
    };
    const heroSlot = heroIsPfr ? slots.pfr : slots.caller, villainSlot = heroIsPfr ? slots.caller : slots.pfr;
    const heroLineRange = fromLine(userIdx, heroSlot), villainLineRange = fromLine(vSeat, villainSlot);
    let heroRange = heroLineRange ?? combos(heroSlot, 30);
    const heroStart = heroRange;
    const villainBase = villainLineRange ?? combos(villainSlot, 35);
    const POT_FR: Record<LinePotType, string> = { limp: "pot limpé", srp: "pot simple", "3bet": "pot 3-betté", "4bet": "pot 4-betté" };
    const rangeSource = heroLineRange && villainLineRange && lr
      ? `ligne jouée · ${POT_FR[lr.potType]}${lr.rare ? " · ligne rare" : ""}`
      : "situations types";
    let villainRange = removeDead(villainBase, hole);
    // ligne de chacun aux streets précédentes (le « filtre » sur les ranges)
    const streets: PostStreet[] = ["Flop", "Turn", "River"];
    const cur = streets.indexOf(currentStreet as PostStreet);
    const heroFirst = actsFirstPostflop(heroPos, villainPos);
    const lineOf = (seat: number, first: boolean): LineEvent[] => streets.slice(0, cur).flatMap(st => {
      const acts = actionHistory.filter(a => a.street === st && a.seatIdx === seat);
      const act = acts.some(a => a.type === "Bet" || a.type === "Raise") ? "bet" as const
        : acts.some(a => a.type === "Call") ? "call" as const
        : acts.some(a => a.type === "Check") ? (first ? "checkFirst" as const : "checkBack" as const) : null;
      return act ? [{ street: st, act }] : [];
    });
    const heroLine = lineOf(userIdx, heroFirst);
    const villainLine = vSeat >= 0 ? lineOf(vSeat, !heroFirst) : [];
    const heroRangeLine = filterByLine(heroRange, board, heroLine);
    heroRange = inp.heroRangeOverride ? removeDead(inp.heroRangeOverride, board) : heroRangeLine;
    // ce qu'un adversaire a fait sur la street EN COURS : une mise resserre sa range selon sa taille, un call la resserre aussi
    const curStreet = currentStreet as PostStreet;
    const thisStreet = (range: typeof villainRange, seat: number) => {
      const acts = potState.steps.filter(st => st.action.street === curStreet && st.action.seatIdx === seat);
      const aggr = [...acts].reverse().find(st => st.action.type === "Bet" || st.action.type === "Raise");
      if (aggr) return filterByBet(range, board, curStreet, aggr.potBefore > 0 ? (aggr.action.amountBB || 0) / aggr.potBefore : 0.5);
      if (acts.some(st => st.action.type === "Call")) return filterByLine(range, board, [{ street: curStreet, act: "call" }]);
      return range;
    };
    villainRange = filterByLine(villainRange, board, villainLine);
    if (vSeat >= 0) villainRange = thisStreet(villainRange, vSeat);
    // D73 : la même range sans retirer tes cartes, pour compter ce que tes cartes lui retirent
    const blockerRange = vSeat >= 0 ? thisStreet(filterByLine(villainBase, board, villainLine), vSeat) : null;
    // autres adversaires encore dans le coup (pot à 3 ou plus) : chacun avec sa range préflop puis sa ligne
    const raiserPos = lastRaiser >= 0 ? posOf(lastRaiser) || villainPos : heroIsPfr ? heroPos : villainPos;
    const potType = raises.length >= 2 ? "3bet" : "srp";
    const otherSeats = [...new Set(pre.filter(a => a.type !== "Fold").map(a => a.seatIdx))]
      .filter(seat => seat !== userIdx && seat !== vSeat && !folded[seat] && !actionHistory.some(a => a.seatIdx === seat && a.type === "Fold"));
    const otherRanges = otherSeats.map(seat => {
      const p = posOf(seat);
      const slot = seat === lastRaiser || !p ? slotsFor(raiserPos, villainPos, potType).pfr : slotsFor(raiserPos, p, potType).caller;
      const first = actsFirstPostflop(p || villainPos, heroPos);
      return thisStreet(filterByLine(removeDead(fromLine(seat, slot) ?? combos(slot, 35), hole), board, lineOf(seat, first)), seat);
    });
    const prev = cur > 0 ? streets[cur - 1] : null;
    const vf = exploit.villainFile;
    const villainAggressive = vf ? estimateStats(vf.counters).af >= 2 : false;
    const advice = advisePostflop({
      street: currentStreet as PostStreet, board, hole, heroRange, villainRange, villainStart: removeDead(villainBase, hole),
      heroInPosition: !heroFirst, heroIsPfr, potBB: dynamicPot, toCallBB: userToCall, heroStackBB: effLeft,
      canRaise: stakes?.canRaise, betLevel: currentBet, minRaiseTo, heroCheckedThisStreet: actionHistory.some(a => a.street === currentStreet && a.seatIdx === userIdx && a.type === "Check")
        && !actionHistory.some(a => a.street === currentStreet && a.seatIdx === userIdx && (a.type === "Bet" || a.type === "Raise")),
      heroBetThisStreet: actionHistory.some(a => a.street === currentStreet && a.seatIdx === userIdx && (a.type === "Bet" || a.type === "Raise")),
      opponents: exploit.realOpponents,
      otherRanges,
      prevVillain: prev ? villainLine.find(e => e.street === prev)?.act : undefined,
      prevHero: prev ? heroLine.find(e => e.street === prev)?.act : undefined,
      villainCheckedThisStreet: vSeat >= 0 && actionHistory.some(a => a.street === currentStreet && a.seatIdx === vSeat && a.type === "Check"),
      villainAggressive,
      adjust: exploitSettings.mode ? exploit.adjust : undefined,
      rake: analyzerMode === "cash" ? CASH_RAKE : null,
    });

    // solveur de fin de main : turn et river, en tête-à-tête ; ranges du DÉBUT de la street (le solveur rejoue la street)
    let endgame: Omit<EndgameInput, "onProgress"> | null = null;
    let endgameNote: string | null = null;
    let multiway: MultiwayJob | null = null;
    let endgameSkip: SkipCode | null = null;
    const lateStreet = (currentStreet === "Turn" || currentStreet === "River") && board.length >= (currentStreet === "Turn" ? 4 : 5);
    if (lateStreet && inp.skipEndgame) endgameSkip = inp.skipReason ?? null;
    if (!inp.skipEndgame && lateStreet) {
      const curActs = actionHistory.filter(a => a.street === currentStreet && a.type !== "Fold");
      const others = curActs.some(a => a.seatIdx !== userIdx && a.seatIdx !== vSeat);
      // S6b (D58) : la main rejouée (couchés compris, bouton « Couché » de la table aussi) n'a plus que deux joueurs →
      // tête-à-tête, même si le compte de la page en voit plus
      const route0 = exploit.realOpponents !== 1 && vSeat >= 0 && !others ? multiwayRoute({
        street: currentStreet, live: { ...liveHand, stacks: liveHand.stacks.length === tableSize ? liveHand.stacks : Array(tableSize).fill(effStack) },
        positions: positions.map((_, i) => posOf(i)), game: analyzerMode === "cash" ? getSolverBaseGame() : null,
        effStack, rake: analyzerMode === "cash" ? CASH_RAKE : null,
      }) : null;
      const headsUp = vSeat >= 0 && !others && (exploit.realOpponents === 1 || route0?.kind === "headsup");
      if (!headsUp) {
        endgameNote = "Solveur de fin de main : seulement en tête-à-tête (pot à 3 ou plus : conseil maison).";
        // pot à 3 ou plus : solveur multiway exact à la river à 3 joueurs (D29), sinon conseil maison avec la raison
        const route = multiwayRoute({
          street: currentStreet, live: { ...liveHand, stacks: liveHand.stacks.length === tableSize ? liveHand.stacks : Array(tableSize).fill(effStack) },
          positions: positions.map((_, i) => posOf(i)), game: analyzerMode === "cash" ? getSolverBaseGame() : null,
          effStack, rake: analyzerMode === "cash" ? CASH_RAKE : null,
        });
        if (route.kind === "multiway") {
          multiway = { spec: route.spot.spec, node: route.spot.pathNode.id, player: route.spot.heroPlayer, hand: route.spot.heroHand };
          endgameNote = route.spot.notes.length ? `Solveur multiway : ${route.spot.notes.join(" ").replace(/^./, c => c.toLowerCase())}` : null;
        } else if (route.kind === "house") endgameNote = route.note;
        else if (route.kind === "none") endgameNote = null;
        // raison précise (S1) : un seul adversaire compté mais pas identifié, ou un autre joueur qui agit ; sinon ce que
        // dit la main rejouée (« tête-à-tête » alors que la page compte plusieurs adversaires : les deux comptes divergent)
        endgameSkip = route.kind === "multiway" ? null
          : exploit.realOpponents === 1 && vSeat < 0 ? "PAS_D_ADVERSAIRE"
          : exploit.realOpponents === 1 && others ? "AUTRES_JOUEURS_ACTIFS"
          : route.kind === "none" ? "PAS_TON_TOUR"
          : route.kind === "headsup" ? "COMPTE_JOUEURS_DIVERGE"
          : "MULTIWAY";
      } else {
        const order = ["Preflop", "Flop", "Turn", "River"];
        const before = actionHistory.filter(a => order.indexOf(a.street) < order.indexOf(currentStreet));
        const startPot = trackPot(before, potOpts).pot;
        const heroPut = order.slice(0, order.indexOf(currentStreet)).reduce((t, st) => t + (trackPot(before, potOpts, st as PostStreet | "Preflop").contribs[userIdx] ?? 0), 0);
        const egStack = Math.max(0, effStack - heroPut);
        const heroPl: 0 | 1 = heroFirst ? 0 : 1;
        const villainEg = filterByLine(villainBase, board, villainLine);
        const heroEg = inp.heroRangeStreetStart ? removeDead(inp.heroRangeStreetStart, board) : heroRangeLine;
        const kind = { Check: "check", Bet: "bet", Raise: "raise", Call: "call", Fold: "fold" } as const;
        if (!(egStack > 0 && startPot > 0)) endgameSkip = "TAPIS_OU_POT_NUL";
        if (egStack > 0 && startPot > 0) endgame = {
          street: currentStreet, board: board.slice(0, currentStreet === "Turn" ? 4 : 5), startPot, stack: egStack,
          ranges: heroFirst ? [heroEg, villainEg] : [villainEg, heroEg],
          hero: heroPl, heroCards: [hole[0], hole[1]],
          path: actionHistory.filter(a => a.street === currentStreet && (a.seatIdx === userIdx || a.seatIdx === vSeat))
            .map(a => ({ player: (a.seatIdx === userIdx ? heroPl : 1 - heroPl) as 0 | 1, kind: kind[a.type], to: a.amountBB })),
          rake: analyzerMode === "cash" ? CASH_RAKE : null,
        };
      }
    }
    return { advice, endgame, endgameNote, endgameSkip, rangeSource, multiway, heroStart, blockerRange };
}
