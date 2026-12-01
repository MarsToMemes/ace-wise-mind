import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { I18nProvider } from "@/lib/i18n";
import { PokerTable } from "@/components/PokerTable";
import { setSeatRemaining } from "@/lib/tableStacks";

// D65 (1) — corriger le tapis d'un joueur directement sur la table : mode « Tapis », tu touches le siège et tu tapes
// ce qui lui reste devant lui (comme affiché sur la table de jeu).
const base = {
  size: 6 as const, dealerIdx: 3, userIdx: 3, mode: "stack" as const, folded: Array(6).fill(false),
  streetContribs: [0, 0, 2.5, 2.5, 0.5, 1], lastActions: Array(6).fill(null), currentBet: 2.5, defaultRaise: 7.5,
  onSeatClick: () => {}, onPlayerAction: () => {}, onModeChange: () => {}, onSizeChange: () => {},
  seatStacksBB: [100, 100, 97.5, 97.5, 99.5, 99],
};
const renderTable = (p: Partial<React.ComponentProps<typeof PokerTable>> = {}) =>
  render(<I18nProvider><PokerTable {...base} {...p} /></I18nProvider>);
const seat = (pos: string) => screen.getByRole("button", { name: new RegExp(` ${pos}$`) });

describe("tapis d'un joueur saisi sur la table (D65)", () => {
  it("le bouton « Tapis » n'apparaît que si la table suit les tapis", () => {
    renderTable({ mode: "user" });
    expect(screen.queryByRole("button", { name: "Tapis" })).toBeNull();
    const onModeChange = vi.fn();
    renderTable({ mode: "user", onStackChange: () => {}, onModeChange });
    fireEvent.click(screen.getByRole("button", { name: "Tapis" }));
    expect(onModeChange).toHaveBeenCalledWith("stack");
  });

  it("mode Tapis : toucher un siège ouvre la saisie, « 142,5 » est envoyé en bb", () => {
    const onStackChange = vi.fn();
    renderTable({ onStackChange });
    fireEvent.click(seat("BB"));
    const input = screen.getByLabelText(/Tapis restant de BB/);
    expect((input as HTMLInputElement).value).toBe("99");
    fireEvent.change(input, { target: { value: "142,5" } });
    fireEvent.click(screen.getByRole("button", { name: "Valider" }));
    expect(onStackChange).toHaveBeenCalledWith(5, 142.5);
    expect(screen.queryByLabelText(/Tapis restant de BB/)).toBeNull();
  });

  it("saisie invalide : message, rien n'est envoyé", () => {
    const onStackChange = vi.fn();
    renderTable({ onStackChange });
    fireEvent.click(seat("CO"));
    fireEvent.change(screen.getByLabelText(/Tapis restant de CO/), { target: { value: "abc" } });
    fireEvent.click(screen.getByRole("button", { name: "Valider" }));
    expect(onStackChange).not.toHaveBeenCalled();
    expect(screen.getByText(/Tape un nombre de blindes/)).toBeTruthy();
  });

  it("le tapis restant saisi en cours de main garde ce qu'il a déjà misé : tapis de départ = restant + mis", () => {
    // départ [100…], restant affiché 97,5 pour le siège 2 (il a mis 2,5) ; on corrige à 50 → départ 52,5
    expect(setSeatRemaining([100, 100, 100, 100, 100, 100], [100, 100, 97.5, 97.5, 99.5, 99], 2, 50)).toEqual([100, 100, 52.5, 100, 100, 100]);
    // entre deux mains (rien de misé) : départ = restant
    expect(setSeatRemaining([100, 80, 100], [100, 80, 100], 1, 120)).toEqual([100, 120, 100]);
  });
});
