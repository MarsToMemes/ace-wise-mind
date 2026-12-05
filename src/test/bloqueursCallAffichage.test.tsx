import { describe, it, expect } from "vitest";
import { render, fireEvent } from "@testing-library/react";
import { callBlockerAdvice, type CallBlockerAdviceInput } from "@/lib/blockerAdvice";
import { RangeTrackerPanel } from "@/components/RangeTrackerPanel";
import type { Combo } from "@/engines/rangeVsRange";
import { saveMyRange } from "@/engines/myRanges";
import { topPercentRange } from "@/engines/preflopEquity";

// D74, phase 2 : ligne « Bloqueurs pour payer » (river, face à sa mise, coup à deux, main moyenne ou forte), dans la
// Décision synthétique et dans le suivi de range. L'action et le verdict du compte ne changent pas.
const R = (...hands: [string, string][]): Combo[] => hands.map(cards => ({ cards, w: 1 }));
const board = ["Kd", "Qs", "4s", "2h", "5c"];
const villain = [
  ...R(["Ah", "Kc"], ["Ac", "Kh"], ["Kc", "Qh"], ["Kh", "Qc"], ["Qh", "Qd"], ["4h", "4d"], ["2c", "2d"], ["Kc", "Jc"]),
  ...R(["Ah", "Ts"], ["Ac", "Ts"], ["Ah", "Th"], ["Ac", "Tc"], ["Jd", "Ts"], ["Jh", "Th"], ["Jc", "Tc"], ["As", "Js"], ["9s", "8s"], ["Ts", "9s"]),
];
const base: CallBlockerAdviceInput = { street: "River", heroStrength: "medium", opponents: 1, toCall: 20, hole: ["Kh", "Ts"], board, villain };

describe("la ligne « Bloqueurs pour payer »", () => {
  it("R♥10♠ : mauvaise main pour payer, avec les bluffs retirés et l'équité sans et avec l'effet", () => {
    const a = callBlockerAdvice(base)!;
    expect(a.tone).toBe("mauvais");
    expect(a.text).toMatch(/^Bloqueurs pour payer : mauvaise main/);
    expect(a.text).toMatch(/40 % de ses bluffs/);
    expect(a.text).toMatch(/25 % de sa value/);
    expect(a.text).toMatch(/ton équité est de 50 % au lieu de 56 %/);
  });
  it("R♥7♥ : bonne main pour payer", () => {
    const a = callBlockerAdvice({ ...base, hole: ["Kh", "7h"] })!;
    expect(a.tone).toBe("bon");
    expect(a.text).toMatch(/^Bloqueurs pour payer : bonne main/);
  });
  it("main forte aussi ; neutre quand tes cartes ne retirent rien", () => {
    expect(callBlockerAdvice({ ...base, heroStrength: "strong" })).not.toBeNull();
    expect(callBlockerAdvice({ ...base, hole: ["6d", "6c"] })!.tone).toBe("neutre");
  });
  it.each<[string, Partial<CallBlockerAdviceInput>]>([
    ["à la turn", { street: "Turn", board: board.slice(0, 4) }],
    ["sans mise à payer", { toCall: 0 }],
    ["coup à trois", { opponents: 2 }],
    ["main très forte (on paie toujours)", { heroStrength: "nuts" }],
    ["main faible", { heroStrength: "weak" }],
    ["tirage", { heroStrength: "draw" }],
    ["sans range adverse", { villain: null }],
  ])("%s : rien", (_, o) => {
    expect(callBlockerAdvice({ ...base, ...o })).toBeNull();
  });
});

describe("dans le suivi de range", () => {
  it("à la river, une fois sa mise entrée : la ligne apparaît sous le compte des combinaisons", () => {
    // en test, la bibliothèque préflop n'est pas chargée : la range d'ouverture du BTN vient de « Mes ranges »
    localStorage.clear();
    saveMyRange("open:BTN", topPercentRange(43));
    const r = render(<RangeTrackerPanel hole={["Kh", "Ts"]} board={board} potBB={20} />);
    expect(r.queryByTestId("call-blockers-line")).toBeNull();
    const input = r.container.querySelector('input[type="number"][placeholder="0"]') as HTMLInputElement;
    fireEvent.change(input, { target: { value: "20" } });
    expect(r.getByTestId("call-blockers-line").textContent).toMatch(/^Bloqueurs pour payer/);
  });
});
