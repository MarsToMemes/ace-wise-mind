import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { setSolverBaseGame, matchSpot, adviceForHand, coverageOf, type SolverGame } from "@/engines/solverSpots";
import { handLabel } from "@/engines/cashPreflopEngine";
import { buildHandState } from "@/core/handState";
import { siteView } from "@/lib/siteView";
import { pastHeroNodes, type PageFixed } from "@/lib/selfRangePage";
import { postflopContext } from "@/lib/postflopContext";
import { solveEndgame } from "@/engines/endgame/solve";
import { verdictOf } from "@/lib/verdict";
import type { EngineLabel, SkipCode } from "@/lib/decisionSource";
import type { PlayerAction } from "@/components/ActionMenu";
import type { LiveHand } from "@/lib/liveHand";

// S1 — corpus d'au moins 300 décisions rejouées par les fonctions de la page (préflop, flop, turn, river ; tête-à-tête
// et multiway) : 100 % portent une étiquette de moteur, et aucune décision hors solveur CFR n'est sans code précis.
// Le solveur est appelé pour de vrai jusqu'à sa préparation (arbre, ranges, nœud où tu joues : c'est là qu'il refuse),
// avec 1 itération seulement : ce corpus vérifie les étiquettes, pas la qualité ni le temps (mesurés en S2 et S5).
const g = JSON.parse(readFileSync(join(process.cwd(), "public/solver/cash100.json"), "utf8")) as SolverGame;
beforeAll(() => setSolverBaseGame(g));

const POS = ["BTN", "SB", "BB", "UTG", "MP", "CO"];
const DECK = [..."23456789TJQKA"].flatMap(r => [..."shdc"].map(s => r + s));
function rng(seed: number) {
  let a = seed >>> 0;
  const next = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return { next, pick: <T>(xs: T[]) => xs[Math.floor(next() * xs.length)], chance: (p: number) => next() < p,
    shuffle: <T>(xs: T[]) => { const o = [...xs]; for (let i = o.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; } return o; } };
}
const LEN = [0, 3, 4, 5];
const STREET: PlayerAction["street"][] = ["Preflop", "Flop", "Turn", "River"];
const engineStub = { equityPct: 50, reqEquity: null, suggestedAction: "Check", texture: "Dry", heroRA: "", villainRA: "", category: "Pair",
  score: 0, adjScore: 0, drawType: "None", outs: 0, potOdds: null, decisionReason: "", sizing: null } as never;

interface Decision { street: string; engine: EngineLabel; skip: SkipCode | null; solverInfo: boolean }

/** Une main jouée au hasard (actions légales du moteur de règles) ; à chaque décision de `hero`, ce que la page afficherait. */
function playHand(seed: number, out: Decision[]) {
  const r = rng(seed);
  const hero = r.pick([0, 1, 2, 3, 4, 5]);
  const deck = r.shuffle(DECK);
  const hole = deck.slice(0, 2), board = deck.slice(2, 7);
  const actions: PlayerAction[] = [];
  let k = 0;
  // les autres se couchent souvent au préflop (tête-à-tête fréquent), restent parfois (multiway)
  const stayP = r.chance(0.3) ? 0.45 : 0.12;
  for (let step = 0; step < 60; step++) {
    const b = board.slice(0, LEN[k]);
    const st = buildHandState({ tableSize: 6, dealerIdx: 0, heroIdx: hero, stacksBB: 100, hole, board: b, actions }).state;
    const live = st.seats.filter(s => !s.folded);
    if (live.length < 2 || !live.some(s => s.idx === hero)) return;
    if (st.toAct < 0) { if (k === 3 || live.filter(s => !s.allIn).length < 2) return; k++; continue; }
    const seat = st.toAct, L = st.legal!, street = STREET[k];
    if (seat === hero) out.push(decide({ tableSize: 6, dealerIdx: 0, userIdx: hero, stacks: Array(6).fill(100), hole, board: b, actions: [...actions], folded: Array(6).fill(false), shown: {} }, street));
    // action au hasard parmi les légales
    const pot = st.pot, opts: PlayerAction[] = [];
    const A = (type: PlayerAction["type"], amountBB = 0) => opts.push({ seatIdx: seat, street, type, amountBB });
    if (L.check) A("Check"); else { A("Call", L.call); if (seat !== hero && k === 0 && !r.chance(stayP)) { actions.push({ seatIdx: seat, street, type: "Fold", amountBB: 0 }); continue; } if (r.chance(0.15)) A("Fold"); }
    if (L.bet) for (const f of [0.33, 0.5, 0.75, 1]) A("Bet", Math.min(L.bet.max, Math.max(L.bet.min, Math.round(f * pot * 10) / 10)));
    if (L.raise && r.chance(0.5)) A("Raise", L.raise.minTo + (r.chance(0.5) ? 0 : Math.min(L.raise.maxTo - L.raise.minTo, pot)));
    actions.push(r.pick(opts));
  }
}

function decide(live: LiveHand, street: PlayerAction["street"]): Decision {
  const view = siteView({ live, tracked: true, stack: 100, potTyped: 0, callTyped: 0 });
  let verdict;
  if (street === "Preflop") {
    const m = matchSpot(g, POS, live.userIdx, live.actions, 100);
    const adv = m.spot ? adviceForHand(m.spot, handLabel(live.hole)) : null;
    const solver = adv?.[0] ? { act: adv[0].act, pct: adv[0].pct, label: "Cash · 100 bb", coverage: coverageOf(m, null) } : null;
    verdict = verdictOf({ street, engine: engineStub, polar: null, pot: view.dynamicPot, toCall: view.userToCall, stack: view.effLeft, solver });
  } else {
    // l'entrée de la page à ce moment (une décision fictive à toi en fin d'historique), solveur demandé
    const fixed: PageFixed = { positions: POS, tableSize: 6, userIdx: live.userIdx, position: POS[live.userIdx],
      exploit: { villainSeat: null, villainFile: null, realOpponents: 1 }, exploitMode: false, folded: Array(6).fill(false), analyzerMode: "cash" };
    const nodes = pastHeroNodes({ ...live, actions: [...live.actions, { seatIdx: live.userIdx, street, type: "Fold", amountBB: 0 }] }, fixed, { tracked: true, stack: 100, potTyped: 0, callTyped: 0 });
    const ctx = postflopContext({ ...nodes[nodes.length - 1].input, skipEndgame: false } as never);
    let endgame;
    if (ctx?.endgame) {
      let skip: SkipCode | null = null;
      const res = solveEndgame({ ...ctx.endgame, maxIter: 1, timeBudgetMs: 1, onSkip: c => { skip = c; } });
      endgame = res ? { status: "done", progress: 1, result: res, note: null } : { status: "none", progress: 1, result: null, note: null, skip };
    } else if (ctx?.multiway) endgame = { status: "running", progress: 0, result: null, note: null, skip: null };
    else endgame = { status: "idle", progress: 0, result: null, note: null, skip: ctx?.endgameSkip ?? null };
    verdict = verdictOf({ street, engine: engineStub, polar: null, pot: view.dynamicPot, toCall: view.userToCall, stack: view.effLeft,
      postflop: ctx?.advice ?? null, endgame: endgame as never });
  }
  return { street, engine: verdict!.engine, skip: verdict!.skip, solverInfo: !!verdict!.solverInfo };
}

describe("corpus de décisions rejouées (S1)", () => {
  it("au moins 300 décisions : 100 % étiquetées, chaque décision hors solveur CFR a un code précis", () => {
    const out: Decision[] = [];
    for (let seed = 1; out.length < 320 && seed < 3000; seed++) playHand(seed, out);
    const count = (f: (d: Decision) => string) => out.reduce<Record<string, number>>((m, d) => { const key = f(d); m[key] = (m[key] ?? 0) + 1; return m; }, {});
    console.log(`${out.length} décisions`, count(d => d.street), count(d => d.engine), count(d => d.skip ?? "—"));
    expect(out.length).toBeGreaterThanOrEqual(300);
    const LABELS: EngineLabel[] = ["Solveur CFR", "Bibliothèque préflop", "Conseiller à règles", "Moteur de base", "Approximation"];
    for (const d of out) {
      expect(LABELS).toContain(d.engine);
      if (d.engine === "Solveur CFR") { expect(d.skip).toBeNull(); expect(d.solverInfo).toBe(true); }
      else { expect(d.skip).not.toBeNull(); expect(d.skip).not.toBe("SOLVEUR_NON_DEMANDE"); }
    }
    // les quatre streets sont représentées
    for (const s of ["Preflop", "Flop", "Turn", "River"]) expect(out.some(d => d.street === s)).toBe(true);
  }, 600000);
});
