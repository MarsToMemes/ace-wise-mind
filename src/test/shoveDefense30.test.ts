import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { setSolverBaseGame, type SolverGame } from "@/engines/solverSpots";
import { getRange } from "@/engines/matchupRanges";
import { expandRange } from "@/engines/rangeVsRange";
import { allInDefense, defenseText, STRONG_SHARE, STRONG_SHARE_RERAISE } from "@/engines/allInDefense";

// D63 — face à un tapis (sans mise de ta part sur la street), la main paie aussi si elle reste rentable contre les 30 %
// les plus forts de la range de départ de l'adversaire (20 % avant, D48). Face à une relance à tapis par-dessus ta mise
// (D62), le test reste à 20 % : ta main K♦9♠ du 30 nov. doit rester FOLD (raiseJamDefense.test.ts). Mesure (tests-solveur/b3/mesureTapis.ts, analyse B3 du 1er déc.) : 9 mains couchées
// en plus seraient payées, toutes gagnantes contre l'exploiteur (paires hautes avec bon kicker). Cas tirés de cette mesure.
const g = JSON.parse(readFileSync(join(process.cwd(), "public/solver/cash100.json"), "utf8")) as SolverGame;
beforeAll(() => setSolverBaseGame(g));
const start = (slot: string) => expandRange(getRange(slot).weights, []);
/** Ta range réduite à ta main : la défense minimale ne paie pas (une seule main, au 50e centile). */
const solo = (hole: string[]) => [{ cards: hole as [string, string], w: 1 }];

describe("défense face à un tapis : la main rentable contre les 30 % les plus forts paie (D63)", () => {
  it("les parts retenues : 30 % face à un tapis, 20 % face à une relance à tapis par-dessus ta mise", () => {
    expect(STRONG_SHARE).toBe(0.3);
    expect(STRONG_SHARE_RERAISE).toBe(0.2);
  });

  it("A♠J♣ sur A♦4♣T♠ contre un tapis de CO (97,5 dans 5,5) : rentable contre ses 30 % les plus forts → CALL", () => {
    const d = allInDefense(["As", "Jc"], solo(["As", "Jc"]), ["Ad", "4c", "Ts"], 106, 95.5, start("open:CO"));
    expect(d.inTop).toBe(false);
    expect(d.strong).toBe(true);
    expect(d.call).toBe(true);
    expect(defenseText(d)).toMatch(/30 % les plus forts/);
  });

  it("K♥Q♠ sur 7♠3♠K♣6♥ (turn), tapis après ton check : rentable contre ses 30 % les plus forts → CALL", () => {
    const d = allInDefense(["Kh", "Qs"], solo(["Kh", "Qs"]), ["7s", "3s", "Kc", "6h"], 110, 91.5, start("open:CO"));
    expect(d.strong).toBe(true);
    expect(d.call).toBe(true);
  });

  it("même main, mais il relance à tapis par-dessus ta mise : test à 20 % (D62 inchangé) → FOLD, et le texte le dit", () => {
    const d = allInDefense(["Kh", "Qs"], solo(["Kh", "Qs"]), ["7s", "3s", "Kc", "6h"], 110, 91.5, start("open:CO"), { floor: false });
    expect(d.noFloor).toBe(true);
    expect(d.strong).toBe(false);
    expect(d.call).toBe(false);
    expect(defenseText(d)).toMatch(/20 % les plus forts/);
  });

  it("A♥J♦ sur 4♥T♣T♥T♠ (brelan au board) : toujours pas rentable contre ses 30 % les plus forts → FOLD", () => {
    const d = allInDefense(["Ah", "Jd"], solo(["Ah", "Jd"]), ["4h", "Tc", "Th", "Ts"], 107.5, 94, start("open:CO"), { floor: false });
    expect(d.strong).toBe(false);
    expect(d.call).toBe(false);
  });

  it("une petite paire (5♥5♦ sur A♦4♣T♠) reste couchée", () => {
    const d = allInDefense(["5h", "5d"], solo(["5h", "5d"]), ["Ad", "4c", "Ts"], 106, 95.5, start("open:CO"));
    expect(d.strong).toBe(false);
    expect(d.call).toBe(false);
  });
});
