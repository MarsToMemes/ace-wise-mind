import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { I18nProvider } from "@/lib/i18n";
import { pastHeroNodes, type PageFixed } from "@/lib/selfRangePage";
import { postflopContext } from "@/lib/postflopContext";
import { verdictOf } from "@/lib/verdict";
import { spotSummary } from "@/lib/spotSummary";
import { analyzePreflop } from "@/engines/cashPreflopEngine";
import { CASH_RAKE } from "@/core/rake";
import { CashHUD } from "@/components/CashHUD";
import { AlphaPanel } from "@/components/AlphaPanel";
import { EngineReadout, type EngineResult } from "@/components/EngineReadout";
import { DecisionVerdict } from "@/components/DecisionVerdict";
import type { PlayerAction } from "@/components/ActionMenu";

// le curseur (Radix) mesure sa taille : jsdom n'a pas ResizeObserver
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as never;

// Audit, bug 3 — panneaux contradictoires. AA sur K♦7♣2♠, BB contre UTG : le conseiller proposait un check-raise à 10,5 bb,
// le HUD « 3-bet » avec une explication préflop, et les panneaux donnaient des équités et des seuils différents. Une seule
// fiche (lib/spotSummary.ts, tirée de la décision synthétique, lib/verdict.ts) alimente maintenant tous les panneaux.
const A = (seatIdx: number, street: PlayerAction["street"], type: PlayerAction["type"], amountBB = 0): PlayerAction => ({ seatIdx, street, type, amountBB });
// 6 joueurs, bouton siège 0 : SB 1, BB 2 (toi), UTG 3. UTG ouvre 2,5, tu paies ; flop K♦7♣2♠ : tu checkes, UTG mise 3,5.
const ACTS = [A(3, "Preflop", "Raise", 2.5), A(4, "Preflop", "Fold"), A(5, "Preflop", "Fold"), A(0, "Preflop", "Fold"), A(1, "Preflop", "Fold"),
  A(2, "Preflop", "Call", 1.5), A(2, "Flop", "Check"), A(3, "Flop", "Bet", 3.5)];
const fixed: PageFixed = {
  positions: ["BTN", "SB", "BB", "UTG", "MP", "CO"], tableSize: 6, userIdx: 2, position: "BB",
  exploit: { villainSeat: null, villainFile: null, realOpponents: 1 }, exploitMode: false, folded: Array(6).fill(false), analyzerMode: "cash",
};

/** La situation telle que la page la calcule (siteView puis conseiller), au moment où tu dois répondre à la mise d'UTG. */
function aaSpot() {
  // une décision fictive à toi en fin d'historique donne l'entrée de la page au moment de cette décision
  const live = { tableSize: 6, dealerIdx: 0, userIdx: 2, stacks: Array(6).fill(100), hole: ["Ah", "Ac"], board: ["Kd", "7c", "2s"],
    actions: [...ACTS, A(2, "Flop", "Fold")], folded: Array(6).fill(false), shown: {} };
  const nodes = pastHeroNodes(live as never, fixed, { tracked: true, stack: 100, potTyped: 0, callTyped: 0 });
  const inp = nodes[nodes.length - 1].input;
  const postflop = postflopContext({ ...inp, skipEndgame: true } as never)!.advice;
  const engine = { equityPct: 88, reqEquity: 28, suggestedAction: "Raise", texture: "Dry", heroRA: "Neutral", villainRA: "Neutral",
    category: "Pair", score: 0, adjScore: 0, drawType: "None", outs: 0, potOdds: 0.28, decisionReason: "", sizing: null } as unknown as EngineResult;
  const pot = inp.dynamicPot, toCall = inp.userToCall, stack = inp.effLeft;
  const verdict = verdictOf({ street: "Flop", engine, polar: null, pot, toCall, stack, postflop })!;
  const spot = spotSummary({ street: "Flop", verdict, postflop, engine, pot, toCall, rake: CASH_RAKE });
  const preflop = analyzePreflop({ hole: ["Ah", "Ac"], position: "BB", stackBB: 100, facingRaise: true, raiseSizeBB: 3.5, opponents: 1 });
  return { postflop, engine, verdict, spot, pot, toCall, stack, preflop };
}

describe("une seule source pour le conseiller, le HUD et l'Alpha Engine (audit, bug 3)", () => {
  const s = aaSpot();

  it("la fiche : même action, même taille, même équité et même seuil que le conseiller", () => {
    expect(s.verdict.verb).toBe("CHECK-RAISE");
    expect(s.spot.verb).toBe(s.verdict.verb);
    expect(s.spot.sizeLine).toBe(s.postflop.label);
    expect(s.spot.sizeLine).toMatch(/Check-raise à 10\.5 BB/);
    expect(s.spot.equityPct).toBe(s.postflop.stats.handEquity);
    expect(s.spot.requiredPct).toBe(s.postflop.stats.required);
    expect(s.spot.requiredNoRakePct).toBeCloseTo(28, 1);   // 3,5 / (9 + 3,5)
    expect({ pot: s.spot.potBeforeBet, bet: s.spot.bet }).toEqual({ pot: 5.5, bet: 3.5 });
  });

  const pct = (x: number) => `${x.toFixed(1).replace(".", ",")} %`;

  it("HUD au flop : l'action et la taille du conseiller, jamais « 3-bet » ni d'explication préflop", () => {
    const { container } = render(<CashHUD preflop={s.preflop} spot={s.spot} street="Flop" stackBB={100} opponents={1} />);
    const text = container.textContent ?? "";
    expect(s.preflop.recommendedAction).toBe("3-bet");      // ce que le HUD affichait avant
    expect(text).toContain(s.spot.sizeLine);
    expect(text).toContain(pct(s.spot.equityPct!));
    expect(text).toContain(pct(s.spot.requiredPct!));
    expect(text).toMatch(/rake/i);
    expect(text).not.toMatch(/3-bet/i);
    expect(text).not.toMatch(/open-raise|premium hand/i);
  });

  it("décision synthétique, lecture moteur et Alpha Engine : mêmes équité et seuil, convention de rake écrite", () => {
    const verdict = render(<DecisionVerdict street="Flop" engine={s.engine} polar={null} pot={s.pot} toCall={s.toCall} stack={s.stack}
      postflop={s.postflop} verdict={s.verdict} spot={s.spot} rake={CASH_RAKE} />).container.textContent ?? "";
    expect(verdict).toContain(s.spot.sizeLine);
    const readout = render(<I18nProvider><EngineReadout result={s.engine} spot={s.spot} /></I18nProvider>).container.textContent ?? "";
    const alpha = render(<AlphaPanel spot={s.spot} perspective="hero-facing" />).container.textContent ?? "";
    for (const t of [verdict, readout]) {
      expect(t).toContain(pct(s.spot.equityPct!));
      expect(t).toContain(pct(s.spot.requiredPct!));
    }
    for (const t of [verdict, readout, alpha]) {
      expect(t).toContain(pct(s.spot.requiredNoRakePct!));   // 28,0 % sans rake
      expect(t).toMatch(/rake/i);
    }
    expect(alpha).toContain(pct(s.spot.requiredPct!));       // et 29,5 % avec le rake du conseiller
    expect(alpha).toMatch(/64\s?% (du pot|of pot)/);         // 3,5 dans un pot de 5,5 (et non 39 %)
    expect(readout).not.toMatch(/\b88\s?%/);                 // plus l'ancienne équité de la lecture moteur
  });

  it("préflop aussi : le HUD reprend l'action de la décision synthétique (solveur), pas ses propres règles", () => {
    const spot = { ...s.spot, street: "Preflop" as const, verb: "CALL", sizeLine: "Suivre 1.5 BB", source: "Solveur GTOpen · Cash · 100 bb",
      reason: "Le solveur joue cette main toujours de la même façon ici.", equityPct: null, requiredPct: null, requiredNoRakePct: null };
    const text = render(<CashHUD preflop={s.preflop} spot={spot} street="Preflop" stackBB={100} opponents={1} />).container.textContent ?? "";
    expect(text).toContain("Suivre 1.5 BB");
    expect(text).not.toMatch(/3-bet/i);
  });
});
