import { describe, it, expect } from "vitest";
import { regularBehind } from "@/engines/linear3bet";
import { withDefaults } from "@/engines/playerStats";
import { CAS, synth } from "@/test/profilsSynth";

// D76, phase 2 : un régulier reste-t-il à parler derrière toi ? D'après les fiches assises à la table (Ma table).
const files = {
  reg: { counters: synth(CAS.F, 60) },
  fish: { counters: synth(CAS.A, 60) },
  neuf: { counters: withDefaults({ hands: 5 }) },
};

describe("régulier derrière toi", () => {
  it("un régulier (famille Reg, Nit ou Reg agro) parmi les sièges qui restent : oui", () => {
    expect(regularBehind([4, 5], { 4: "fish", 5: "reg" }, files)).toBe(true);
  });
  it("seulement des récréatifs, des inconnus ou des sièges sans fiche : non", () => {
    expect(regularBehind([4, 5], { 4: "fish", 5: "neuf" }, files)).toBe(false);
    expect(regularBehind([4, 5], {}, files)).toBe(false);
    expect(regularBehind([], { 5: "reg" }, files)).toBe(false);
  });
});
