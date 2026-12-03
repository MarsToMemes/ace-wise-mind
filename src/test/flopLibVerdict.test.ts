import { describe, it, expect } from "vitest";
import { verdictOf, type VerdictInput } from "@/lib/verdict";
import type { FlopLibView } from "@/lib/flopLibSpot";

// D66, phase 3 : au flop, la bibliothèque de flops passe avant le conseiller à règles quand elle répond.
const engine = { equityPct: 50, reqEquity: 30, suggestedAction: "Call", texture: "Dry", heroRA: "", villainRA: "", category: "Pair",
  score: 0, adjScore: 0, drawType: "None", outs: 0, potOdds: 0.3, decisionReason: "", sizing: null } as never;
const postflop = { action: "check", verb: "CHECK", label: "Checker", pct: 100, mix: [{ label: "Check", pct: 100 }], role: "showdown",
  reasons: ["raison du conseiller"], plan: ["plan"], stats: { rangeEquity: 50, handEquity: 40, eqEdge: 0, nutEdge: 0, percentile: 60, spr: 3, required: 30 } } as never;
const base = (o: Partial<VerdictInput>): VerdictInput => ({ street: "Flop", engine, polar: null, pot: 5.5, toCall: 0, stack: 97.5, postflop, ...o });
const VIEW: FlopLibView = {
  spotName: "BTN contre BB", ranges: "le BTN ouvre 43 % des mains, la BB paie avec 26 %", exploitPct: 0.87, notes: [],
  actions: [{ label: "Check", kind: "check", freq: 0.001 }, { label: "Mise 33 % (1,8 BB)", kind: "bet", freq: 0.452 }, { label: "Mise 75 % (4,1 BB)", kind: "bet", freq: 0.547 }],
};

describe("Décision synthétique au flop avec la bibliothèque de flops", () => {
  it("la bibliothèque répond → son action la plus fréquente, sa répartition, sa source", () => {
    const v = verdictOf(base({ flopLib: { view: VIEW, skip: null, why: null, hand: "A♠A♦" } }))!;
    expect([v.engine, v.skip, v.indicative]).toEqual(["Bibliothèque de flops", "FLOP_BIBLIOTHEQUE", false]);
    expect(v.verb).toBe("MISE");
    expect(v.sizeLine).toBe("Mise 75 % (4,1 BB)");
    expect(v.mix).toEqual([{ label: "Mise 33 % (1,8 BB)", pct: 45 }, { label: "Mise 75 % (4,1 BB)", pct: 55 }]);
    expect(v.source).toBe("Bibliothèque de flops · BTN contre BB · 100 bb");
    expect(v.handLine).toBe("A♠A♦ : 55 % mise 75 %");
    expect(v.reasons.join(" ")).toMatch(/0,87 % du pot/);
    expect(v.reasons.join(" ")).toMatch(/BTN ouvre 43 %/);
    expect(v.plan).toEqual([]);
  });

  it("taille rapprochée → approché, indicatif, et la remarque en premier", () => {
    const v = verdictOf(base({ flopLib: { view: { ...VIEW, notes: ["Mise de 50 % du pot rapprochée de la mise calculée de 33 %."] }, skip: null, why: null } }))!;
    expect(v.source).toBe("Bibliothèque de flops · BTN contre BB · 100 bb · approché");
    expect(v.indicative).toBe(true);
    expect(v.reasons[0]).toMatch(/50 %.*33 %/);
  });

  it("verbes : check, call, fold, relance, tapis", () => {
    const one = (label: string, kind: string) => verdictOf(base({ flopLib: { view: { ...VIEW, actions: [{ label, kind, freq: 1 }] }, skip: null, why: null } }))!.verb;
    expect([one("Check", "check"), one("Call", "call"), one("Fold", "fold"), one("Relance à 7,3 BB", "raise"), one("Tapis (97,5 BB)", "raise")])
      .toEqual(["CHECK", "CALL", "FOLD", "RELANCE", "TAPIS"]);
  });

  it("la bibliothèque ne répond pas → conseiller à règles, avec son code et sa raison", () => {
    const v = verdictOf(base({ flopLib: { view: null, skip: "FLOP_HORS_BIBLIOTHEQUE", why: "Bibliothèque de flops : seulement les pots relancés une fois (pas de 3-bet)." } }))!;
    expect([v.engine, v.skip]).toEqual(["Conseiller à règles", "FLOP_HORS_BIBLIOTHEQUE"]);
    expect(v.verb).toBe("CHECK");
    expect(v.reasons[0]).toMatch(/pas de 3-bet/);
  });

  it("fichier en chargement → conseiller à règles en attendant (FLOP_CHARGEMENT)", () => {
    const v = verdictOf(base({ flopLib: { view: null, skip: "FLOP_CHARGEMENT", why: null } }))!;
    expect([v.engine, v.skip]).toEqual(["Conseiller à règles", "FLOP_CHARGEMENT"]);
  });

  it("sans entrée de la bibliothèque → comme avant (FLOP_NON_COUVERT)", () => {
    const v = verdictOf(base({}))!;
    expect([v.engine, v.skip]).toEqual(["Conseiller à règles", "FLOP_NON_COUVERT"]);
  });

  it("la bibliothèque n'est lue qu'au flop", () => {
    const v = verdictOf(base({ street: "Turn", flopLib: { view: VIEW, skip: null, why: null } }))!;
    expect(v.engine).not.toBe("Bibliothèque de flops");
  });
});
