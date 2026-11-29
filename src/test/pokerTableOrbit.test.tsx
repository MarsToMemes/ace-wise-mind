import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { I18nProvider } from "@/lib/i18n";
import { PokerTable } from "@/components/PokerTable";

const base = {
  size: 6 as const, dealerIdx: 3, userIdx: 3, mode: "user" as const, folded: Array(6).fill(false),
  streetContribs: [0, 0, 2.5, 2.5, 0.5, 1], lastActions: Array(6).fill(null), currentBet: 2.5, defaultRaise: 7.5,
  onSeatClick: () => {}, onPlayerAction: () => {}, onModeChange: () => {}, onSizeChange: () => {},
};
const renderTable = (p: Partial<React.ComponentProps<typeof PokerTable>> = {}) =>
  render(<I18nProvider><PokerTable {...base} {...p} /></I18nProvider>);

describe("PokerTable (Orbite)", () => {
  it("keeps one clickable seat per player with its position", () => {
    const click = vi.fn();
    renderTable({ onSeatClick: click });
    const btn = screen.getByRole("button", { name: "Siège 4 BTN" });
    fireEvent.click(btn);
    expect(click).toHaveBeenCalledWith(3);
    expect(screen.getAllByRole("button", { name: /^Siège \d/ })).toHaveLength(6);
  });

  it("puts your seat at the bottom of the table", () => {
    renderTable({ userIdx: 5 });
    const hero = screen.getByRole("button", { name: "Siège 4 BB" });
    expect(parseFloat(hero.style.top)).toBeGreaterThan(85);
    const across = screen.getByRole("button", { name: "Siège 1 CO" });
    expect(parseFloat(across.style.top)).toBeLessThan(15);
  });

  it("shows each seat's fixed number, which does not follow the button", () => {
    const { rerender } = renderTable({ userIdx: 3, dealerIdx: 3 });
    const left = screen.getByRole("button", { name: /^Siège 5 / });
    expect(left.textContent).toContain("5");
    rerender(<I18nProvider><PokerTable {...base} userIdx={3} dealerIdx={4} /></I18nProvider>);
    // le bouton a avancé : le siège à ta gauche est maintenant le BTN, mais garde son numéro
    expect(screen.getByRole("button", { name: "Siège 5 BTN" })).toBe(screen.getAllByRole("button", { name: /^Siège 5 / })[0]);
  });

  it("shows the pot, the board and your cards in the middle", () => {
    renderTable({ potBB: 32, board: ["Jh", "Th", "9c", "4s"], hole: ["Qs", "Qd"] });
    expect(screen.getByTestId("table-pot").textContent).toContain("32");
    expect(screen.getAllByTestId("board-card")).toHaveLength(4);
    expect(screen.getAllByTestId("hero-card")).toHaveLength(2);
  });

  it("shows the setup prompt while the table is empty", () => {
    renderTable({ dealerIdx: -1, userIdx: -1 });
    expect(screen.queryByTestId("board-card")).toBeNull();
    expect(screen.getByTestId("table-prompt")).toBeTruthy();
  });

  it("marks the dealer with a D button", () => {
    renderTable();
    expect(screen.getByTestId("dealer-button").textContent).toBe("D");
  });

  it("shows what is left for you to pay, not the whole bet", () => {
    renderTable({ currentBet: 20, toCallBB: 12.5 });
    const el = screen.getByTestId("table-to-call");
    expect(el.textContent).toContain("12.5");
    expect(el.textContent).not.toContain("20");
  });

  it("recave : bouton sous ta capsule quand ton tapis est sous 100 bb entre deux mains", () => {
    const onRebuy = vi.fn();
    const stacks = [100, 100, 100, 2.7, 100, 100];
    const { rerender } = renderTable({ seatStacksBB: stacks, onRebuy });
    fireEvent.click(screen.getByRole("button", { name: /recaver à 100 bb|rebuy to 100 bb/i }));
    expect(onRebuy).toHaveBeenCalled();
    // tapis à 100 bb ou plus, ou pas de recave possible (main en cours) : pas de bouton
    rerender(<I18nProvider><PokerTable {...base} seatStacksBB={[100, 100, 100, 100, 100, 100]} onRebuy={onRebuy} /></I18nProvider>);
    expect(screen.queryByRole("button", { name: /recaver à 100 bb|rebuy to 100 bb/i })).toBeNull();
    rerender(<I18nProvider><PokerTable {...base} seatStacksBB={stacks} /></I18nProvider>);
    expect(screen.queryByRole("button", { name: /recaver à 100 bb|rebuy to 100 bb/i })).toBeNull();
  });
});
