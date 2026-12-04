// Profils synthétiques communs aux tests de profils (D68) : taux par occasion, convertis en compteurs.
import { withDefaults, type Counters } from "@/engines/playerStats";

export type R = { vpip: number; pfr: number; limp: number; tb: number; cbet: number; fcb: number; wtsd: number; bets: number; calls: number; small: number;
  /** Phase 2 : part des occasions de donk, et réaction à l'isolation (relance, call). */
  donk?: number; isoRaise?: number; isoCall?: number };
export const CAS: Record<string, R> = {
  A: { vpip: .55, pfr: .08, limp: .40, tb: .02, cbet: .40, fcb: .25, wtsd: .45, bets: .2, calls: .6, small: .4 },  // fish récréatif
  B: { vpip: .45, pfr: .06, limp: .10, tb: .01, cbet: .30, fcb: .20, wtsd: .45, bets: .1, calls: .7, small: .3 },  // fish passif
  C: { vpip: .50, pfr: .08, limp: .10, tb: .02, cbet: .40, fcb: .30, wtsd: .40, bets: .5, calls: .4, small: .5, donk: .35 },  // fish donkeur
  D1: { vpip: .55, pfr: .05, limp: .45, tb: .01, cbet: .30, fcb: .20, wtsd: .45, bets: .1, calls: .7, small: .3, isoRaise: 0, isoCall: .85 }, // limpe et paie tout
  D2: { vpip: .50, pfr: .10, limp: .40, tb: .02, cbet: .50, fcb: .30, wtsd: .35, bets: .3, calls: .4, small: .3, isoRaise: .35, isoCall: .45 }, // limpe, relance fort
  E: { vpip: .50, pfr: .18, limp: .10, tb: .06, cbet: .70, fcb: .25, wtsd: .42, bets: .9, calls: .3, small: .2 },  // fish agressif
  F: { vpip: .23, pfr: .19, limp: .01, tb: .08, cbet: .60, fcb: .45, wtsd: .27, bets: .5, calls: .3, small: .3 },  // reg
  Nit: { vpip: .12, pfr: .09, limp: .01, tb: .03, cbet: .55, fcb: .60, wtsd: .25, bets: .3, calls: .3, small: .2 },
  LAG: { vpip: .32, pfr: .26, limp: .02, tb: .12, cbet: .70, fcb: .40, wtsd: .28, bets: .7, calls: .3, small: .3 },
  Maniac: { vpip: .60, pfr: .40, limp: .02, tb: .20, cbet: .85, fcb: .30, wtsd: .35, bets: 1.2, calls: .3, small: .2 },
};
export function synth(r: R, n: number): Counters {
  const flops = Math.round(n * r.vpip), cb = Math.round(flops * 0.4), fc = Math.round(flops * 0.5);
  const limps = Math.round(n * .8 * r.limp), iso = Math.round(limps * 0.6), donkOpp = Math.round(flops * 0.5);
  const isoR = Math.round(iso * (r.isoRaise ?? 0.1)), isoC = Math.round(iso * (r.isoCall ?? 0.5));
  return withDefaults({
    donkOpp, donk: Math.round(donkOpp * (r.donk ?? 0.05)), isoFaced: iso, limpRaise: isoR, limpCall: isoC, limpFold: Math.max(0, iso - isoR - isoC),
    hands: n, vpipOpp: n, vpip: Math.round(n * r.vpip), pfr: Math.round(n * r.pfr), limpOpp: Math.round(n * .8), limp: Math.round(n * .8 * r.limp),
    threeBetOpp: Math.round(n * .3), threeBet: Math.round(n * .3 * r.tb), cbetOpp: cb, cbet: Math.round(cb * r.cbet), foldCbetOpp: fc, foldCbet: Math.round(fc * r.fcb),
    wtsdOpp: flops, wtsd: Math.round(flops * r.wtsd), aggBets: Math.round(flops * r.bets), aggCalls: Math.round(flops * r.calls),
    postBets: Math.round(flops * r.bets), smallBets: Math.round(flops * r.bets * r.small),
  });
}
