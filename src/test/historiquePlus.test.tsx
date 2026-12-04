import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { HandHistory } from "@/components/HandHistory";
import {
  saveHand, loadHands, historyStatus, markExported, exportReminder, worthSaving,
  HISTORY_KEY, HISTORY_MAX, type HandSnapshot, type SavedHand,
} from "@/lib/handHistory";

// D71 : historique de 2 000 mains, jamais perdu quand la place manque, rappel d'export, mains vides ignorées.
const base: HandSnapshot = {
  tableSize: 6, dealerIdx: 3, userIdx: 3, hole: ["As", "Kd"], flop: [], turn: null, river: null,
  folded: Array(6).fill(false), stack: 100, pot: 10, call: 0,
  actions: [{ seatIdx: 0, street: "Preflop", type: "Raise", amountBB: 2.5 }, { seatIdx: 3, street: "Preflop", type: "Call", amountBB: 2.5 }],
  shown: {},
};
const many = (n: number, from = 0): SavedHand[] =>
  Array.from({ length: n }, (_, i) => ({ ...base, id: `h${from + i}`, at: from + i, hero: "BTN" })).reverse();

describe("limite de l'historique", () => {
  beforeEach(() => localStorage.clear());

  it("garde 2 000 mains (au lieu de 500)", () => {
    expect(HISTORY_MAX).toBe(2000);
  });

  it("au-delà, la plus ancienne part", () => {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(many(HISTORY_MAX)));
    saveHand(base, { at: HISTORY_MAX + 5 });
    const list = loadHands();
    expect(list).toHaveLength(HISTORY_MAX);
    expect(list[0].at).toBe(HISTORY_MAX + 5);
    expect(list.some(h => h.at === 0)).toBe(false);
  });
});

describe("place du navigateur pleine", () => {
  const orig = Storage.prototype.setItem;
  beforeEach(() => localStorage.clear());
  afterEach(() => { Storage.prototype.setItem = orig; });

  it("la nouvelle main est quand même enregistrée : on retire les plus anciennes jusqu'à ce que ça rentre", () => {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(many(300)));
    const limit = JSON.stringify(many(200)).length;
    Storage.prototype.setItem = function (k: string, v: string) {
      if (k === HISTORY_KEY && v.length > limit) throw new DOMException("plein", "QuotaExceededError");
      return orig.call(this, k, v);
    };
    const saved = saveHand(base, { at: 10_000 })!;
    const list = loadHands();
    expect(list[0].id).toBe(saved.id);
    expect(list.length).toBeGreaterThan(100);
    expect(list.length).toBeLessThan(301);
    expect(list.at(-1)!.at).toBeGreaterThan(0);
  });
});

describe("rappel d'export", () => {
  beforeEach(() => localStorage.clear());

  it("compte les mains pas encore exportées depuis le dernier export", () => {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(many(10)));
    expect(historyStatus()).toMatchObject({ count: 10, max: HISTORY_MAX, sinceExport: 10, exportedAt: null, nearlyFull: false });
    markExported(4.5);
    expect(historyStatus()).toMatchObject({ sinceExport: 5, exportedAt: 4.5 });
  });

  it("presque plein à partir de 80 %", () => {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(many(HISTORY_MAX * 0.8)));
    expect(historyStatus().nearlyFull).toBe(true);
  });

  it("un rappel toutes les 200 mains pas exportées, sinon rien", () => {
    expect(exportReminder(199)).toBeNull();
    expect(exportReminder(200)).toMatch(/200 mains.*Exporter/);
    expect(exportReminder(201)).toBeNull();
    expect(exportReminder(400)).toMatch(/400 mains/);
  });

  it("le bouton « Exporter les mains » note la date de l'export", () => {
    saveHand(base, { at: 1000 });
    const click = vi.fn();
    const orig = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = click;
    URL.createObjectURL = vi.fn(() => "blob:x");
    URL.revokeObjectURL = vi.fn();
    render(<HandHistory onReview={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: /historique/i }));
    expect(screen.getByText(/1 main pas encore exportée/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /exporter les mains/i }));
    HTMLAnchorElement.prototype.click = orig;
    expect(click).toHaveBeenCalled();
    expect(historyStatus().sinceExport).toBe(0);
    expect(screen.getByText(/toutes exportées/i)).toBeTruthy();
  });
});

describe("mains vides", () => {
  it("deux cartes sans aucune action : pas enregistrée", () => {
    expect(worthSaving({ ...base, actions: [] })).toBe(false);
    expect(worthSaving({ ...base, hole: ["As"] })).toBe(false);
    expect(worthSaving(base)).toBe(true);
  });
});
