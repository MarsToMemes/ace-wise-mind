// B3 — Contrôle de la vraie range (D47) : sur les parties de B3, à chaque décision du site face à un tapis (flop, turn),
// la range calculée par selfRange.ts au fil de la main (ses décisions passées rejouées main par main) doit être celle que
// l'exploiteur suit en observant le site. Lancer : npx vite-node --mode production tests-solveur/b3/controleVraieRange.ts [N]
import { deal, playGame, initRanges, type Player } from "../b4/match";
import { init, decide, type View } from "../b4/joueur";
import { makeLBR, newStats } from "./lbr";
import { sitePolicy, keyOfChoice, type Hole } from "./politique";
import { SelfRangeTracker } from "@/engines/selfRange";
import { getRange, slotsFor } from "@/engines/matchupRanges";
import { expandRange } from "@/engines/rangeVsRange";

export function controleVraieRange(seed: number, situations: number) {
  const out: { street: string; identique: boolean; mains: number; ms: number }[] = [];
  for (let k = 0; k < 2000 && out.length < situations; k++) {
    const d = deal(seed, k);
    for (const lbrFirst of [true, false]) {
      if (out.length >= situations) break;
      const lbr = makeLBR("exploiteur", sitePolicy, newStats());
      let shove = false, tracker: SelfRangeTracker<View> | null = null, ms = 0;
      const lbrW: Player = {
        name: "exploiteur",
        begin: (role, info) => {
          lbr.begin!(role, info);
          const slots = slotsFor(info.pfrPos, info.callPos, "srp");
          const start = expandRange(getRange(role === 0 ? slots.caller : slots.pfr).weights, []);   // la place du site
          tracker = new SelfRangeTracker<View>(start, (v, hands) => sitePolicy(v, hands as Hole[]), v => v.board);
        },
        observe: (v, c) => lbr.observe!(v, c),
        decide: (v, r, ctx) => {
          const c = lbr.decide(v, r, ctx);
          const max = v.legal.raise?.maxTo ?? (v.legal.bet ? v.legal.bet.max + v.myStreet : 0);
          shove = (c.kind === "bet" || c.kind === "raise") && Math.abs((c.to ?? 0) - max) < 1e-9;
          return c;
        },
      };
      const siteW: Player = {
        name: "site",
        decide: (v: View) => {
          const c = decide(v);
          if (shove && v.toCall > 0 && v.street !== "River" && out.length < situations) {
            const dead = new Set(v.board);
            const mine = tracker!.range.filter(x => !dead.has(x.cards[0]) && !dead.has(x.cards[1])).map(x => x.cards.join(""));
            const lb = new Set(lbr.peek().filter(x => !x.h.some(cc => dead.has(cc))).map(x => x.h.join("")));
            // l'exploiteur retire aussi ses propres cartes : on compare sur ce qu'il peut voir
            const visible = mine.filter(h => lb.has(h) || ![...lb].length);
            out.push({ street: v.street, identique: visible.length === lb.size && [...lb].every(h => mine.includes(h)), mains: lb.size, ms });
          }
          // seules les décisions du flop et de la turn comptent pour les tapis du flop et de la turn (la river du site
          // passe par le solveur : une main absente de sa range coûte un calcul complet)
          if (v.street !== "River") {
            const t0 = performance.now();
            tracker!.add(v, keyOfChoice(c));
            ms = performance.now() - t0;
          }
          shove = false;
          return c;
        },
      };
      playGame(d, lbrFirst ? [lbrW, siteW] : [siteW, lbrW], false);
    }
  }
  return out;
}
