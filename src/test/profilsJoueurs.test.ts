import { describe, it, expect } from "vitest";
import { classify, profileText, secondaryTags, withDefaults, type Counters, type Profile } from "@/engines/playerStats";

// D68 — Profils des joueurs sur des stats synthétiques (base de non-régression). Remplace le test
// test-profils-joueurs.cjs décrit par Remi (fichier introuvable sur le Mac) : un cas par profil, à 6, 15 et 60 mains.
type R = { vpip: number; pfr: number; limp: number; tb: number; cbet: number; fcb: number; wtsd: number; bets: number; calls: number; small: number;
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
const prof = (k: string, n: number) => classify(synth(CAS[k], n)).profile;

describe("phase 0 : ce qui marche déjà ne bouge pas", () => {
  it.each<[string, number, Profile]>([
    ["A", 15, "FishLimper"], ["A", 60, "FishLimper"],
    ["B", 15, "Station"], ["B", 60, "Station"],
    ["D1", 15, "FishLimper"], ["D1", 60, "FishLimper"],
    ["F", 60, "TAG"], ["Nit", 15, "Nit"], ["Nit", 60, "Nit"], ["LAG", 60, "LAG"], ["Maniac", 60, "Maniac"],
  ])("cas %s à %i mains → %s", (k, n, p) => expect(prof(k, n)).toBe(p));
});

describe("phase 1 : pas d'étiquette ferme sous 15 mains", () => {
  it("sous 5 mains : Inconnu, sans tendance", () => {
    for (const k of Object.keys(CAS)) {
      const c = synth(CAS[k], 4);
      expect(classify(c).profile).toBe("Unknown");
      expect(profileText(c)).toBe("Inconnu (4 mains)");
    }
  });

  it.each(Object.keys(CAS))("cas %s à 6 mains : Inconnu, provisoire", k => {
    const r = classify(synth(CAS[k], 6));
    expect(r.profile).toBe("Unknown");
    expect(r.provisional).toBe(true);
  });

  it("de 5 à 14 mains : la tendance vue s'affiche (large ou serré, relance ou paie)", () => {
    expect(profileText(synth(CAS.Nit, 10))).toBe("Inconnu (10 mains) · plutôt serré");
    expect(profileText(synth(CAS.Maniac, 10))).toBe("Inconnu (10 mains) · plutôt large, relance beaucoup");
    expect(profileText(synth(CAS.D1, 10))).toBe("Inconnu (10 mains) · plutôt large, paie plus qu'il ne relance");
  });

  it.each(["F", "Nit", "LAG", "Maniac"])("cas %s : jamais Station, à 6, 15 ou 60 mains", k => {
    for (const n of [6, 15, 60]) expect(prof(k, n)).not.toBe("Station");
  });

  it("LAG à 15 mains : LAG (la case du milieu ne renvoie plus vers Station)", () => {
    expect(prof("LAG", 15)).toBe("LAG");
  });

  it("à partir de 15 mains : l'étiquette s'affiche, avec le nombre de mains", () => {
    expect(profileText(synth(CAS.Nit, 15))).toBe("Nit (serré) (15 mains)");
  });

  it("VPIP moyen sans preuve qu'il paie trop : Inconnu « entre deux profils », pas Station", () => {
    const c = synth({ vpip: .30, pfr: .12, limp: .05, tb: .04, cbet: .6, fcb: .45, wtsd: .28, bets: .4, calls: .4, small: .3 }, 40);
    expect(classify(c).profile).toBe("Unknown");
    expect(profileText(c)).toBe("Inconnu (40 mains) · entre deux profils");
  });

  it("VPIP moyen qui paie trop (fold au c-bet bas) : Station", () => {
    const c = synth({ vpip: .30, pfr: .10, limp: .05, tb: .04, cbet: .6, fcb: .15, wtsd: .40, bets: .2, calls: .6, small: .3 }, 40);
    expect(classify(c).profile).toBe("Station");
  });
});

describe("phase 3 : fish agressif et tags secondaires", () => {
  const tags = (k: string, n: number) => secondaryTags(synth(CAS[k], n)).map(t => t.id);

  it.each([15, 60])("E (fish agressif) à %i mains → Fish agressif", n => expect(prof("E", n)).toBe("FishAgressif"));

  it("C (fish donkeur) à 60 mains : Station + tag Donkeur ; à 15 mains, pas encore assez d'occasions", () => {
    expect(prof("C", 60)).toBe("Station");
    expect(tags("C", 60)).toContain("donkeur");
    expect(tags("C", 15)).not.toContain("donkeur");
  });

  it("D1 et D2 à 60 mains : tous deux Fish limpeur, mais D2 a Limp-relance et D1 Paie l'isolation", () => {
    expect([prof("D1", 60), prof("D2", 60)]).toEqual(["FishLimper", "FishLimper"]);
    expect(tags("D2", 60)).toContain("limpRelance");
    expect(tags("D1", 60)).toContain("limpCall");
    expect(tags("D1", 60)).not.toContain("limpRelance");
  });

  it("aucun autre cas ne devient Fish agressif (A, B, C, D1, D2, F, Nit, LAG, Maniac à 15 et 60 mains)", () => {
    for (const k of ["A", "B", "C", "D1", "D2", "F", "Nit", "LAG", "Maniac"]) for (const n of [15, 60]) expect(prof(k, n)).not.toBe("FishAgressif");
  });

  it("un Maniac reste Maniac (VPIP 45 % et plus, PFR 30 % et plus), même agressif à l'abattage", () => {
    expect(prof("Maniac", 60)).toBe("Maniac");
  });
});
