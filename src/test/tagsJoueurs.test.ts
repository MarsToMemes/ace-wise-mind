import { describe, it, expect } from "vitest";
import { emptyCounters, secondaryTags, type Counters } from "@/engines/playerStats";
import { showdownInsights, type ShowdownEvent } from "@/engines/showdown";

// D68, phase 3 : tags secondaires, en plus de l'étiquette principale (jamais à sa place).
const C = (o: Partial<Counters>): Counters => ({ ...emptyCounters(), hands: 60, ...o });
const ids = (c: Counters, shown: { events: ShowdownEvent[] }[] = []) => secondaryTags(c, shown).map(t => t.id);

describe("Donkeur", () => {
  it("donk 25 % et plus sur 8 occasions et plus", () => {
    expect(ids(C({ donkOpp: 8, donk: 2 }))).toContain("donkeur");
  });
  it("pas assez d'occasions, ou pas assez de donks → pas de tag", () => {
    expect(ids(C({ donkOpp: 7, donk: 5 }))).not.toContain("donkeur");
    expect(ids(C({ donkOpp: 12, donk: 2 }))).not.toContain("donkeur");
  });
  it("conseil : relancer petit (3x) puis construire le pot ; force des donks montrés dans le détail", () => {
    const shown = [{ events: [{ street: "Flop", act: "Bet", donk: true, strength: "bluff" as const }] }, { events: [{ street: "Flop", act: "Bet", donk: true, strength: "value" as const }] }];
    const t = secondaryTags(C({ donkOpp: 10, donk: 4 }), shown).find(x => x.id === "donkeur")!;
    expect(t.advice).toMatch(/3x/);
    expect(t.detail).toMatch(/1 sur 2 montrés sans main forte/);
  });
});

describe("Limpeur face à l'isolation (D1 contre D2)", () => {
  it("relance 20 % et plus de ses isolations (5 et plus) → Limp-relance", () => {
    expect(ids(C({ isoFaced: 5, limpRaise: 1, limpCall: 4 }))).toContain("limpRelance");
  });
  it("paie 60 % et plus → Paie l'isolation, sans Limp-relance", () => {
    const t = ids(C({ isoFaced: 6, limpRaise: 0, limpCall: 5, limpFold: 1 }));
    expect(t).toContain("limpCall");
    expect(t).not.toContain("limpRelance");
  });
});

describe("Piégeur", () => {
  it("check-raise 15 % et plus sur 8 occasions et plus", () => {
    expect(ids(C({ xrOpp: 8, checkRaise: 2 }))).toContain("piegeur");
  });
  it("ou 2 checks montrés avec une main forte", () => {
    const shown = [1, 2].map(() => ({ events: [{ street: "Turn", act: "Check", strength: "value" as const }] }));
    expect(ids(C({}), shown)).toContain("piegeur");
  });
});

describe("Sous pression", () => {
  it("se couche 60 % et plus face aux grosses mises (6 et plus) → Lâche sous pression", () => {
    const t = secondaryTags(C({ bigBetFaced: 6, foldVsBig: 4 })).find(x => x.id === "lacheSousPression")!;
    expect(t.detail).toMatch(/grosses mises : 4 sur 6/);
  });
  it("ou face au 3-bet (65 % et plus sur 5) ou aux barrels (55 % et plus sur 5)", () => {
    expect(ids(C({ threeBetFaced: 5, foldVs3bet: 4 }))).toContain("lacheSousPression");
    expect(ids(C({ barrelFaced: 5, foldVsBarrel: 3 }))).toContain("lacheSousPression");
  });
  it("se couche 25 % ou moins face aux grosses mises → Ne lâche pas", () => {
    const t = ids(C({ bigBetFaced: 8, foldVsBig: 2 }));
    expect(t).toContain("neLachePas");
    expect(t).not.toContain("lacheSousPression");
  });
});

describe("Cohérence mise et force (mains montrées)", () => {
  const big = (strength: "value" | "bluff" | "medium") => ({ events: [{ street: "Turn", act: "Bet", sizePct: 75, strength }] });
  it("3 grosses mises montrées et plus, 80 % et plus de mains fortes → Mise gros = main forte", () => {
    expect(ids(C({}), [big("value"), big("value"), big("value")])).toContain("miseForce");
  });
  it("2 grosses mises montrées et plus, la moitié et plus sans main → Mise gros sans main", () => {
    expect(ids(C({}), [big("bluff"), big("value")])).toContain("miseSansForce");
  });
  it("les insights comptent les grosses mises montrées (2/3 du pot et plus, toutes streets)", () => {
    const ins = showdownInsights([big("value"), big("bluff"), { events: [{ street: "Flop", act: "Bet", sizePct: 33, strength: "bluff" }] }]);
    expect([ins.bigBets, ins.bigBetsValue]).toEqual([2, 1]);
  });
});

describe("Peu de données", () => {
  it("fiche vide → aucun tag", () => {
    expect(secondaryTags(emptyCounters())).toEqual([]);
  });
});
