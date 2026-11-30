// S2 — Taux de déclenchement du solveur CFR tête-à-tête sur des spots turn/river réalistes (aucune correction ici).
// Corpus scripté et reproductible (graine) : lignes préflop tête-à-tête de la bibliothèque cash 100 bb (ouvertures, calls,
// 3-bets, limps), tirées selon leur fréquence dans la stratégie ; ta main tirée dans ta range de cette ligne ; flops secs,
// mouillés, appariés, monochromes ; mises de 33, 50, 75, 100 % du pot et tapis. Chaque spot passe par les fonctions de la
// page : siteView, tes décisions passées rejouées (ta vraie range, D47), postflopContext, puis la préparation du solveur
// (arbre, ranges, nœud où tu joues : c'est là qu'il refuse). On note : déclenché ou non, le code de non-déclenchement (S1),
// le temps de calcul de ta vraie range (pendant lequel la page affiche le conseiller) et le temps de préparation.
// Lancer : nice -n 10 npx vite-node --mode production tests-solveur/s2/corpus.ts [spots par rue] [graine]
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { setSolverBaseGame, type SolverGame } from "@/engines/solverSpots";
import { pastHeroNodes, selfStart, selfRangeSync, type PageFixed } from "@/lib/selfRangePage";
import { postflopContext } from "@/lib/postflopContext";
import { buildHandState } from "@/core/handState";
import { solveEndgame } from "@/engines/endgame/solve";
import type { SkipCode } from "@/lib/decisionSource";
import type { PlayerAction } from "@/components/ActionMenu";
import type { LiveHand } from "@/lib/liveHand";
import { rng, DECK, type Rng } from "../outils/hasard";

const root = process.cwd();
const g = JSON.parse(readFileSync(join(root, "public/solver/cash100.json"), "utf8")) as SolverGame;
setSolverBaseGame(g);
const PER_STREET = Number(process.argv[2] ?? 520);
const SEED = Number(process.argv[3] ?? 20261130);
const POS = ["BTN", "SB", "BB", "UTG", "MP", "CO"];          // bouton au siège 0
const seatOf = (p: string) => POS.indexOf(p);
const ORDER_POST = ["SB", "BB", "UTG", "MP", "CO", "BTN"];    // ordre de parole après le flop

// ---------------------------------------------------------------- lignes préflop tête-à-tête de la bibliothèque
interface PreLine { acts: { pos: string; act: string }[]; prob: number; players: [string, string] }
function preflopLines(): PreLine[] {
  const byKey = new Map(g.spots.map(s => [s.k, s]));
  const out: PreLine[] = [];
  const rec = (key: string, acts: PreLine["acts"], prob: number, raises: number) => {
    const spot = byKey.get(key);
    if (!spot) return;
    spot.acts.forEach((act, i) => {
      const p = prob * (spot.f[i] ?? 0) / 100;
      if (p < 1e-5 || act.startsWith("A")) return;               // pas de tapis préflop : il n'y a plus de turn à jouer
      if (act.startsWith("R") && raises >= 3) return;
      const nk = (key ? key + "," : "") + `${spot.a}:${act}`;
      const nacts = [...acts, { pos: spot.a, act }];
      if (byKey.has(nk)) return rec(nk, nacts, p, raises + (act.startsWith("R") ? 1 : 0));
      const folded = new Set(nacts.filter(a => a.act === "F").map(a => a.pos));
      const inPot = POS.filter(x => !folded.has(x));
      if (inPot.length === 2 && act !== "F") out.push({ acts: nacts, prob: p, players: [inPot[0], inPot[1]] });
    });
  };
  rec("", [], 1, 0);
  return out;
}

/** Actions de la page (montants comme la saisie : relance « à », call = ce qui est ajouté). */
function toPageActions(line: PreLine): PlayerAction[] {
  const put: Record<string, number> = { SB: 0.5, BB: 1 };
  let level = 1;
  return line.acts.map(({ pos, act }) => {
    const seatIdx = seatOf(pos);
    const A = (type: PlayerAction["type"], amountBB = 0): PlayerAction => ({ seatIdx, street: "Preflop", type, amountBB });
    if (act === "F") return A("Fold");
    if (act === "X") return A("Check");
    if (act === "C" || act === "L") { const add = Math.round((level - (put[pos] ?? 0)) * 100) / 100; put[pos] = level; return A("Call", add); }
    const to = Number(act.slice(1)); level = to; put[pos] = to; return A("Raise", to);
  });
}

/** Ta main : tirée dans ta range de la ligne (poids = produit de tes fréquences préflop). */
function heroHand(r: Rng, line: PreLine, hero: string, dead: Set<string>): string[] | null {
  const byKey = new Map(g.spots.map(s => [s.k, s]));
  const w = new Map<string, number>();
  let key = "";
  for (const { pos, act } of line.acts) {
    const spot = byKey.get(key)!;
    if (pos === hero) {
      const i = spot.acts.indexOf(act);
      for (const [h, f] of Object.entries(spot.h)) w.set(h, (w.has(h) ? w.get(h)! : 1) * (f[i] ?? 0) / 100);
      for (const h of [...w.keys()]) if (!(h in spot.h)) w.delete(h);
    }
    key = (key ? key + "," : "") + `${pos}:${act}`;
  }
  const items = [...w.entries()].filter(([, x]) => x > 0);
  const tot = items.reduce((t, [, x]) => t + x, 0);
  if (!tot) return null;
  let u = r.next() * tot, label = items[0][0];
  for (const [h, x] of items) { u -= x; if (u <= 0) { label = h; break; } }
  // une combinaison concrète de cette main, sans carte morte
  const [a, b] = [label[0], label[1]], kind = label[2];
  const S = "shdc".split("");
  const combos: string[][] = [];
  for (const s1 of S) for (const s2 of S) {
    if (a === b && s1 >= s2) continue;
    if (kind === "s" && s1 !== s2) continue;
    if (kind === "o" && s1 === s2) continue;
    const c = [a + s1, b + s2];
    if (!dead.has(c[0]) && !dead.has(c[1])) combos.push(c);
  }
  return combos.length ? r.pick(combos) : null;
}

// ---------------------------------------------------------------- flops par texture
type Texture = "sec" | "mouillé" | "apparié" | "monochrome";
const RANKS = "23456789TJQKA";
function textureOf(f: string[]): Texture {
  const suits = new Set(f.map(c => c[1])), ranks = f.map(c => RANKS.indexOf(c[0])).sort((x, y) => x - y);
  if (suits.size === 1) return "monochrome";
  if (new Set(ranks).size < 3) return "apparié";
  const connected = ranks[2] - ranks[0] <= 4 || (ranks[2] === 12 && ranks[1] <= 3);
  return suits.size === 2 || connected ? "mouillé" : "sec";
}
function flopOf(r: Rng, want: Texture, dead: Set<string>): string[] {
  for (;;) {
    const f = r.shuffle(DECK.filter(c => !dead.has(c))).slice(0, 3);
    if (textureOf(f) === want) return f;
  }
}

// ---------------------------------------------------------------- un spot : ligne préflop, flop, turn (et river), ta décision
const SIZES = [0.33, 0.5, 0.75, 1, "tapis"] as const;
interface Spot { street: "Turn" | "River"; line: string; texture: Texture; heroIp: boolean; facing: string; live: LiveHand }

function buildSpot(r: Rng, lines: PreLine[], cum: number[], street: "Turn" | "River", texture: Texture): Spot | null {
  const u = r.next() * cum[cum.length - 1];
  const line = lines[cum.findIndex(c => c >= u)];
  const [p0, p1] = line.players;
  const oop = ORDER_POST.indexOf(p0) < ORDER_POST.indexOf(p1) ? p0 : p1, ip = oop === p0 ? p1 : p0;
  const heroIp = r.chance(0.5), hero = heroIp ? ip : oop, vil = heroIp ? oop : ip;
  const board0 = flopOf(r, texture, new Set());
  const hole = heroHand(r, line, hero, new Set(board0));
  if (!hole) return null;
  const rest = r.shuffle(DECK.filter(c => !board0.includes(c) && !hole.includes(c)));
  const board = [...board0, rest[0], rest[1]].slice(0, street === "Turn" ? 4 : 5);
  const actions = toPageActions(line);
  const stacks = Array(6).fill(100);
  const S = (st: PlayerAction["street"]) => ({
    state: () => buildHandState({ tableSize: 6, dealerIdx: 0, heroIdx: seatOf(hero), stacksBB: stacks, hole, board: board.slice(0, st === "Flop" ? 3 : st === "Turn" ? 4 : 5), actions }).state,
  });
  const act = (st: PlayerAction["street"], pos: string, type: PlayerAction["type"], amountBB = 0) => actions.push({ seatIdx: seatOf(pos), street: st, type, amountBB });
  const betSize = (st: PlayerAction["street"], pos: string, size: (typeof SIZES)[number]) => {
    const s = S(st).state(), seat = s.seats[seatOf(pos)];
    const all = Math.round((seat.streetBB + seat.remainingBB) * 10) / 10;
    return size === "tapis" ? all : Math.min(all, Math.max(1, Math.round(size * s.pot * 10) / 10));
  };
  // streets déjà jouées : check-check ou mise puis call (taille au hasard, sans tapis)
  const past: PlayerAction["street"][] = street === "Turn" ? ["Flop"] : ["Flop", "Turn"];
  for (const st of past) {
    const kind = r.pick(["xx", "xbc", "bc"]);
    const size = r.pick([0.33, 0.5, 0.75, 1] as const);
    if (kind === "xx") { act(st, oop, "Check"); act(st, ip, "Check"); }
    else if (kind === "xbc") { act(st, oop, "Check"); const b = betSize(st, ip, size); act(st, ip, "Bet", b); act(st, oop, "Call", b); }
    else { const b = betSize(st, oop, size); act(st, oop, "Bet", b); act(st, ip, "Call", b); }
  }
  // la street de ta décision : tu parles en premier, ou après un check, ou face à une mise
  let facing = "personne n'a misé";
  const size = r.pick([...SIZES]);
  if (hero === oop) {
    if (r.chance(0.5)) { act(street, oop, "Check"); const b = betSize(street, ip, size); act(street, ip, "Bet", b); facing = `mise ${size === "tapis" ? "tapis" : Math.round(size * 100) + " %"}`; }
  } else if (r.chance(0.5)) act(street, oop, "Check");
  else { const b = betSize(street, oop, size); act(street, oop, "Bet", b); facing = `mise ${size === "tapis" ? "tapis" : Math.round(size * 100) + " %"}`; }
  const lineText = line.acts.filter(a => a.act !== "F").map(a => `${a.pos} ${a.act}`).join(", ");
  return { street, line: lineText, texture, heroIp: hero === ip, facing,
    live: { tableSize: 6, dealerIdx: 0, userIdx: seatOf(hero), stacks, hole, board, actions, folded: Array(6).fill(false), shown: {} } };
}

// ---------------------------------------------------------------- ce que fait la page sur ce spot
// DUMP=1 : garde l'entrée exacte du solveur de chaque spot déclenché (et le conseil à règles), pour S4 et S5
const DUMPS: { street: string; line: string; texture: string; input: unknown; advice: { action: string; verb: string; label: string; sizeBB?: number } }[] = [];
interface Row { street: string; line: string; texture: Texture; heroIp: boolean; facing: string; fired: boolean; code: SkipCode | null;
  selfMs: number; prepMs: number; pastDecisions: number; heroInSelfRange: boolean | null;
  /** S3a : départ immédiat avec ta range des règles de ligne (sans attendre ta vraie range) — déclenché, code, temps (ms). */
  firedEarly?: boolean; codeEarly?: SkipCode | null; earlyMs?: number;
  /** Spots non déclenchés : la main (pour comprendre la cause). */
  hand?: { hero: number; hole: string[]; board: string[]; actions: string } }
const POSITIONS_FIXED = (userIdx: number): PageFixed => ({ positions: POS, tableSize: 6, userIdx, position: POS[userIdx],
  exploit: { villainSeat: null, villainFile: null, realOpponents: 1 }, exploitMode: false, folded: Array(6).fill(false), analyzerMode: "cash" });

function measure(sp: Spot): Row {
  const { live } = sp;
  const fixed = POSITIONS_FIXED(live.userIdx);
  const sv = { tracked: true, stack: 100, potTyped: 0, callTyped: 0 };
  // tes décisions passées (la page les rejoue pour ta vraie range) ; l'entrée de la décision en cours
  const past = pastHeroNodes(live, fixed, sv);
  const nodes = pastHeroNodes({ ...live, actions: [...live.actions, { seatIdx: live.userIdx, street: sp.street, type: "Fold", amountBB: 0 }] }, fixed, sv);
  const input = { ...nodes[nodes.length - 1].input, skipEndgame: false };
  // S3a : le premier calcul part tout de suite, avec ta range des règles de ligne
  const te = performance.now();
  const early = postflopContext(input as never);
  let firedEarly = false, codeEarly: SkipCode | null = early?.endgameSkip ?? null;
  if (early?.endgame) {
    let sk: SkipCode | null = null;
    const res = solveEndgame({ ...early.endgame, maxIter: 1, timeBudgetMs: 1, onSkip: c => { sk = c; } });
    firedEarly = !!res; codeEarly = res ? null : sk;
  } else if (!codeEarly) codeEarly = early?.multiway ? null : "SOLVEUR_NON_DEMANDE";
  const earlyMs = performance.now() - te;
  const t0 = performance.now();
  const start = past.length ? selfStart(past) : null;
  const self = start && past.length ? selfRangeSync(start, past, sp.street) : null;
  const selfMs = performance.now() - t0;
  const ctx = postflopContext({ ...input, heroRangeOverride: self?.range ?? null, heroRangeStreetStart: self?.streetStart ?? null } as never);
  let fired = false, code: SkipCode | null = ctx?.endgameSkip ?? null, prepMs = 0;
  if (ctx?.endgame) {
    let skip: SkipCode | null = null;
    const t1 = performance.now();
    const res = solveEndgame({ ...ctx.endgame, maxIter: 1, timeBudgetMs: 1, onSkip: c => { skip = c; } });
    prepMs = performance.now() - t1;
    fired = !!res;
    if (fired && process.env.DUMP) DUMPS.push({ street: sp.street, line: sp.line, texture: sp.texture, input: ctx.endgame,
      advice: { action: ctx.advice.action, verb: ctx.advice.verb, label: ctx.advice.label, sizeBB: ctx.advice.sizeBB } });
    code = res ? null : skip;
  } else if (!code) code = ctx?.multiway ? null : "SOLVEUR_NON_DEMANDE";
  return { street: sp.street, line: sp.line, texture: sp.texture, heroIp: sp.heroIp, facing: sp.facing, fired, code,
    selfMs, prepMs, pastDecisions: past.length, heroInSelfRange: self ? self.heroInRange : null, firedEarly, codeEarly, earlyMs,
    hand: fired ? undefined : { hero: live.userIdx, hole: live.hole, board: live.board, actions: live.actions.map(a => `${POS[a.seatIdx]}:${a.street[0]}:${a.type}${a.amountBB ? " " + a.amountBB : ""}`).join(", ") } };
}

// ---------------------------------------------------------------- corpus et rapport
const r = rng(SEED);
const lines = preflopLines();
let acc = 0;
const cum = lines.map(l => (acc += l.prob));
const TEX: Texture[] = ["sec", "mouillé", "apparié", "monochrome"];
const rows: Row[] = [];
const t0 = Date.now();
// FUSION=a.json,b.json : pas de nouveau calcul, rapport sur les spots de plusieurs lancements (graines différentes)
const FUSION = process.env.FUSION?.split(",").filter(Boolean) ?? [];
for (const f of FUSION) rows.push(...(JSON.parse(readFileSync(f, "utf8")).rows as Row[]));
// RUES=River : seulement ces rues (pour répartir le calcul sur plusieurs processus)
const STREETS = (process.env.RUES ?? "Turn,River").split(",").filter(x => x === "Turn" || x === "River") as ("Turn" | "River")[];
for (const street of FUSION.length ? [] : STREETS) {
  for (let i = 0; i < PER_STREET; i++) {
    let sp: Spot | null = null;
    while (!sp) sp = buildSpot(r, lines, cum, street, TEX[i % 4]);
    // TRANCHE=début-fin : seulement ces spots (les autres sont tirés mais pas mesurés : mêmes spots, partagés entre processus)
    const [from, to] = (process.env.TRANCHE ?? "0-1000000").split("-").map(Number);
    if (i < from || i >= to) continue;
    rows.push(measure(sp));
    // sauvegarde en cours de route : un arrêt du Mac ne perd pas les spots déjà mesurés
    if ((i + 1) % 25 === 0) {
      mkdirSync(join(root, "tests-solveur/rapports"), { recursive: true });
      writeFileSync(join(root, `tests-solveur/rapports/s2-en-cours-${SEED}${process.env.TRANCHE ? "-" + process.env.TRANCHE : ""}.json`), JSON.stringify({ seed: SEED, perStreet: PER_STREET, lines: lines.length, rows }));
      console.log(`${street} : ${i + 1} / ${PER_STREET} spots, ${Math.round((Date.now() - t0) / 1000)} s`);
    }
  }
}

// spots sans décision possible (tout le monde à tapis avant ta décision) : artefact du générateur, exclus des taux
const POSI = (p: string) => POS.indexOf(p);
const STREET_OF: Record<string, PlayerAction["street"]> = { P: "Preflop", F: "Flop", T: "Turn", R: "River" };
function noDecision(x: Row): boolean {
  if (x.fired || !x.hand) return false;
  const actions: PlayerAction[] = x.hand.actions.split(", ").map(t => {
    const [pos, st, rest] = t.split(":"); const [type, amt] = rest.split(" ");
    return { seatIdx: POSI(pos), street: STREET_OF[st], type: type as PlayerAction["type"], amountBB: Number(amt ?? 0) };
  });
  const st = buildHandState({ tableSize: 6, dealerIdx: 0, heroIdx: x.hand.hero, stacksBB: 100, hole: x.hand.hole, board: x.hand.board, actions }).state;
  return st.toAct !== x.hand.hero;
}
const excluded = rows.filter(noDecision);
for (const x of excluded) (x as Row & { excluded?: boolean }).excluded = true;
const kept = rows.filter(x => !(x as Row & { excluded?: boolean }).excluded);
const pct = (n: number, d: number) => (d ? `${(100 * n / d).toFixed(1).replace(".", ",")} %` : "—");
const q = (xs: number[], p: number) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : 0; };
const ms = (x: number) => (x >= 1000 ? `${(x / 1000).toFixed(1).replace(".", ",")} s` : `${Math.round(x)} ms`);
const L: string[] = [];
L.push(`# S2 — Taux de déclenchement du solveur CFR tête-à-tête (turn, river)`, "",
  `${FUSION.length ? `Fusion de ${FUSION.length} lancements (graines différentes)` : `Graine ${SEED}`}, ${kept.length} spots retenus (${kept.filter(x => x.street === "Turn").length} turn, ${kept.filter(x => x.street === "River").length} river), ${lines.length} lignes préflop tête-à-tête de la bibliothèque cash 100 bb, tirées selon leur fréquence. ${process.env.NOTE ?? `Calcul ${Math.round((Date.now() - t0) / 1000)} s.`}`, "",
  `${excluded.length} spots générés sans décision possible (les deux joueurs déjà à tapis avant ta décision : la page n'y affiche pas de conseil) sont exclus : artefact du générateur, pas de la page.`, "");
for (const st of ["Turn", "River", "Tout"]) {
  const R = kept.filter(x => st === "Tout" || x.street === st);
  L.push(`## ${st === "Tout" ? "Turn et river" : st} : ${pct(R.filter(x => x.fired).length, R.length)} déclenchés (${R.filter(x => x.fired).length} / ${R.length})`, "");
  const byCode = new Map<string, number>();
  for (const x of R) if (!x.fired) byCode.set(x.code ?? "—", (byCode.get(x.code ?? "—") ?? 0) + 1);
  L.push("| Cause de non-déclenchement | Spots | Part des spots |", "|---|---|---|");
  for (const [c, n] of [...byCode.entries()].sort((a, b) => b[1] - a[1])) L.push(`| ${c} | ${n} | ${pct(n, R.length)} |`);
  L.push("");
}
// S3a : départ immédiat (avant ta vraie range)
const E = kept.filter(x => x.firedEarly !== undefined);
if (E.length) {
  L.push(`## Départ immédiat (S3a, ta range des règles de ligne, étiqueté « Approximation ») : ${pct(E.filter(x => x.firedEarly).length, E.length)} déclenchés (${E.filter(x => x.firedEarly).length} / ${E.length})`, "",
    "| Rue | Spots | Déclenchés | Solveur disponible après (contexte + préparation) p50 | p90 | p99 |", "|---|---|---|---|---|---|");
  for (const st of ["Turn", "River"]) {
    const R = E.filter(x => x.street === st);
    L.push(`| ${st} | ${R.length} | ${pct(R.filter(x => x.firedEarly).length, R.length)} | ${ms(q(R.map(x => x.earlyMs!), 0.5))} | ${ms(q(R.map(x => x.earlyMs!), 0.9))} | ${ms(q(R.map(x => x.earlyMs!), 0.99))} |`);
  }
  const ec = new Map<string, number>();
  for (const x of E) if (!x.firedEarly) ec.set(x.codeEarly ?? "—", (ec.get(x.codeEarly ?? "—") ?? 0) + 1);
  if (ec.size) { L.push("", "| Cause (départ immédiat) | Spots |", "|---|---|"); for (const [c, n] of ec) L.push(`| ${c} | ${n} |`); }
  L.push("");
}
// temps pendant lesquels la page affiche le conseiller avant le solveur
const T = kept.filter(x => x.pastDecisions > 0);
L.push("## Temps avant que le solveur puisse partir (la page affiche le conseiller pendant ce temps)", "",
  "Calcul de ta vraie range (tes décisions passées rejouées, `ATTENTE_VRAIE_RANGE`), puis préparation du solveur (arbre et ranges). Le calcul du solveur lui-même vient ensuite (river : 3 s au plus ; turn : premier résultat à 15 s au plus, sur plusieurs cœurs) : mesuré en S4.", "",
  "| Rue | Spots | Vraie range p50 | p90 | p99 | Préparation p50 | p90 | p99 |", "|---|---|---|---|---|---|---|---|");
for (const st of ["Turn", "River"]) {
  const R = T.filter(x => x.street === st), P = kept.filter(x => x.street === st && x.prepMs > 0);
  L.push(`| ${st} | ${R.length} | ${ms(q(R.map(x => x.selfMs), 0.5))} | ${ms(q(R.map(x => x.selfMs), 0.9))} | ${ms(q(R.map(x => x.selfMs), 0.99))} | ${ms(q(P.map(x => x.prepMs), 0.5))} | ${ms(q(P.map(x => x.prepMs), 0.9))} | ${ms(q(P.map(x => x.prepMs), 0.99))} |`);
}
L.push("");
// par catégorie de spot
const by = (label: string, f: (x: Row) => string) => {
  L.push(`### Par ${label}`, "", `| ${label} | Spots | Déclenchés |`, "|---|---|---|");
  const m = new Map<string, Row[]>();
  for (const x of kept) m.set(f(x), [...(m.get(f(x)) ?? []), x]);
  for (const [k, R] of [...m.entries()].sort((a, b) => b[1].length - a[1].length).slice(0, 12)) L.push(`| ${k} | ${R.length} | ${pct(R.filter(x => x.fired).length, R.length)} |`);
  L.push("");
};
by("texture", x => x.texture);
by("situation", x => `${x.heroIp ? "en position" : "hors de position"}, ${x.facing}`);
by("ligne préflop (10 plus fréquentes)", x => x.line);
L.push(`Ta main dans ta vraie range : ${pct(T.filter(x => x.heroInSelfRange).length, T.length)} des spots (sinon la page approche ta range).`, "");
L.push("## Limites", "",
  "- Tête-à-tête seulement : la part du multiway dans tes vraies mains n'est pas mesurée ici (il faut tes mains jouées).",
  "- Le solveur est préparé pour de vrai (arbre, ranges, nœud) mais pas résolu : ce rapport dit s'il part, pas sa qualité ni son temps de calcul (S4, S5).",
  "- Les lignes postflop (check, mise, call) et les tailles sont tirées au hasard parmi des choix usuels, pas selon une stratégie.",
  "- Temps mesurés sur un Mac chargé (voir les conditions en tête) : à refaire machine libre (S4).");
const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "").replace(/^(\d{8})(\d{4})$/, "$1-$2");
mkdirSync(join(root, "tests-solveur/rapports"), { recursive: true });
const base = join(root, `tests-solveur/rapports/${stamp}-s2-declenchement-${FUSION.length ? "fusion" : SEED}${process.env.TRANCHE ? "-" + process.env.TRANCHE : ""}`);
writeFileSync(base + ".md", L.join("\n"));
writeFileSync(base + ".json", JSON.stringify({ seed: SEED, perStreet: PER_STREET, lines: lines.length, rows }, null, 1));
if (DUMPS.length) writeFileSync(base + "-entrees.json", JSON.stringify(DUMPS));
console.log(L.join("\n"));
console.log(`Rapport : ${base}.md`);
