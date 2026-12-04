import { describe, it, expect } from "vitest";
import { classify, effectiveFamily, familyOf, withDefaults, type Counters } from "@/engines/playerStats";
import { analyzeTable } from "@/engines/tableAnalyzer";
import { CAS, synth } from "@/test/profilsSynth";

// D68, correction : la famille affichée suit le profil quand c'est un profil de régulier ferme (LAG, TAG, Nit) que la
// famille rangeait parmi les récréatifs (VPIP 35 % et plus, agression sous 2,2).
const LAG_LARGE: Counters = withDefaults({
  hands: 300, vpipOpp: 300, vpip: 114, pfr: 75, limpOpp: 160, limp: 10, threeBetOpp: 130, threeBet: 12,
  cbetOpp: 30, cbet: 8, foldCbetOpp: 20, foldCbet: 7, wtsdOpp: 100, wtsd: 38, aggBets: 75, aggCalls: 42, postBets: 60, smallBets: 15,
});

describe("famille d'un LAG large", () => {
  it("VPIP 38 %, PFR 25 %, agression 1,8 : profil LAG, famille régulier agressif (et non récréatif passif)", () => {
    expect(classify(LAG_LARGE).profile).toBe("LAG");
    expect(effectiveFamily(LAG_LARGE)).toBe("regAgressif");
  });

  it("le LAG synthétique à 60 mains : régulier agressif", () => {
    expect(effectiveFamily(synth(CAS.LAG, 60))).toBe("regAgressif");
  });
});

describe("rien ne change pour les autres", () => {
  it.each<[string, string]>([["A", "recPassif"], ["B", "recPassif"], ["D1", "recPassif"], ["E", "recAgressif"], ["Maniac", "recAgressif"]])(
    "cas %s à 60 mains → %s", (k, fam) => expect(effectiveFamily(synth(CAS[k], 60))).toBe(fam));

  it("sous 15 mains (profil Inconnu) : la famille de base, sans changement", () => {
    for (const k of ["LAG", "Nit", "F", "Maniac"]) {
      const c = synth(CAS[k], 10);
      expect(classify(c).profile).toBe("Unknown");
      expect(effectiveFamily(c)).toBe(familyOf(c));
    }
  });
});

describe("sélection de table", () => {
  it("un LAG large à ta droite n'est plus un récréatif : pas « excellente »", () => {
    const a = analyzeTable(6, 3, { 2: { name: "Lager", counters: LAG_LARGE } });
    expect(a.grade).not.toBe("excellente");
    expect(a.fishSeats).not.toContain(2);
  });
});
