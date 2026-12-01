import { describe, it, expect, vi, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { render, screen, waitFor, cleanup } from "@testing-library/react";
import { borderlineOf, borderlineText, type LimitsFile } from "@/lib/borderline";
import type { SolverGame } from "@/engines/solverSpots";
import { DecisionVerdict } from "@/components/DecisionVerdict";
import { SolverAdviceBox } from "@/components/SolverAdviceBox";
import { verdictOf } from "@/lib/verdict";

// D64 — mains limites des ouvertures cash : ouvrir et se coucher rapportent presque autant (écart < 0,02 bb, EV de
// GTOpen calculées sur la sauvegarde exacte de chaque table). Information seulement : l'action conseillée ne change pas.
const dir = join(process.cwd(), "public/solver");
const limits = JSON.parse(readFileSync(join(dir, "limites-cash.json"), "utf8")) as LimitsFile;
const table = (id: string) => JSON.parse(readFileSync(join(dir, `${id}.json`), "utf8")) as SolverGame;
const cash100 = table("cash100");
const utg = cash100.spots.find(s => s.k === "")!;
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("mains limites des ouvertures (D64)", () => {
  it("le fichier correspond aux tables du site (empreinte, spots, mains, seuil)", () => {
    expect(limits.seuilBB).toBe(0.02);
    expect(Object.keys(limits.tables).sort()).toEqual(["cash100", "cash150", "cash20", "cash30", "cash50", "cash75"]);
    for (const [id, t] of Object.entries(limits.tables)) {
      const raw = readFileSync(join(dir, `${id}.json`));
      expect(t.sha256, id).toBe(createHash("sha256").update(raw).digest("hex"));
      const g = JSON.parse(raw.toString()) as SolverGame;
      expect(Object.keys(t.spots)).toHaveLength(5);
      for (const [k, hands] of Object.entries(t.spots)) {
        const spot = g.spots.find(s => s.k === k);
        expect(spot, `${id} [${k}]`).toBeTruthy();
        for (const [h, ev] of Object.entries(hands)) {
          expect(spot!.h[h], `${id} [${k}] ${h}`).toBeTruthy();
          expect(Math.abs(ev)).toBeLessThan(limits.seuilBB);
        }
      }
    }
  });

  it("UTG 100 bb : A4s (ouverte 80 %) est un bas de range, 22 (ouverte 6 %) un haut des folds", () => {
    expect(borderlineOf(limits, "cash100", utg, "A4s")).toMatchObject({ side: "bas" });
    expect(borderlineOf(limits, "cash100", utg, "22")).toMatchObject({ side: "haut" });
  });

  it("AA et 72o ne sont pas limites ; une table ou un spot absents non plus", () => {
    expect(borderlineOf(limits, "cash100", utg, "AA")).toBeNull();
    expect(borderlineOf(limits, "cash100", utg, "72o")).toBeNull();
    expect(borderlineOf(limits, "mtt20", utg, "A4s")).toBeNull();
    expect(borderlineOf(null, "cash100", utg, "A4s")).toBeNull();
    const facing = cash100.spots.find(s => s.k === "UTG:R2.5")!;
    expect(borderlineOf(limits, "cash100", facing, "A4s")).toBeNull();
  });

  it("la phrase dit le côté et comment s'adapter", () => {
    const bas = borderlineText(borderlineOf(limits, "cash100", utg, "A4s")!);
    expect(bas).toMatch(/bas de ta range d'ouverture/);
    expect(bas).toMatch(/0,02 bb/);
    expect(borderlineText(borderlineOf(limits, "cash100", utg, "22")!)).toMatch(/haut de tes mains couchées/);
  });

  it("la décision synthétique affiche la phrase sous le conseil préflop", () => {
    const text = borderlineText(borderlineOf(limits, "cash100", utg, "A4s")!);
    render(<DecisionVerdict street="Preflop" engine={{ equityPct: 50, reqEquity: null, suggestedAction: "Raise", texture: "Dry", sizing: null } as never}
      polar={null} pot={1.5} toCall={0} stack={100}
      solver={{ act: "R2.5", pct: 80, label: "Cash · 100 bb", hand: "A4s", mix: [{ label: "Relance 2.5", pct: 80 }, { label: "Fold", pct: 20 }], borderline: text }} />);
    expect(screen.getByText(text).getAttribute("data-borderline")).toBe("1");
  });

  it("le conseil préflop la remonte pour ta main (UTG, cash 100 bb)", async () => {
    const files: Record<string, unknown> = {
      "index.json": [{ id: "cash100", kind: "cash", label: "Cash · 100 bb", stack: 100, spots: cash100.spots.length }],
      "cash100.json": cash100, "limites-cash.json": limits,
    };
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      const f = Object.keys(files).find(n => url.endsWith(`solver/${n}`));
      return f ? { ok: true, json: async () => files[f] } : { ok: false, json: async () => null };
    }));
    const onAdvice = vi.fn();
    render(<SolverAdviceBox hole={["As", "4s"]} seatPos={["UTG", "MP", "CO", "BTN", "SB", "BB"]} heroSeat={0} actions={[]} stackBB={100}
      defaultFormat="cash" format="cash" headless onAdvice={onAdvice} />);
    await waitFor(() => expect(onAdvice.mock.calls.some(c => c[0]?.borderline)).toBe(true));
    const last = onAdvice.mock.calls.filter(c => c[0]).at(-1)![0];
    expect(last.act).toBe("R2.5");
    expect(last.borderline).toMatch(/bas de ta range d'ouverture/);
  });

  it("l'action conseillée ne change pas : pour toutes les mains de tous les spots d'ouverture, même verdict avec ou sans la phrase", () => {
    let n = 0;
    for (const id of Object.keys(limits.tables)) {
      const g = table(id);
      for (const k of Object.keys(limits.tables[id].spots)) {
        const spot = g.spots.find(s => s.k === k)!;
        for (const [h, row] of Object.entries(spot.h)) {
          const i = row.indexOf(Math.max(...row));
          const solver = { act: spot.acts[i], pct: row[i], label: id, hand: h };
          const b = borderlineOf(limits, id, spot, h);
          const base = { street: "Preflop" as const, engine: { equityPct: 50 } as never, polar: null, pot: 1.5, toCall: 0, stack: g.stack };
          const a = verdictOf({ ...base, solver }), c = verdictOf({ ...base, solver: { ...solver, borderline: b ? borderlineText(b) : undefined } });
          expect(c!.verb).toBe(a!.verb);
          expect(c!.sizeLine).toBe(a!.sizeLine);
          n++;
        }
      }
    }
    expect(n).toBe(30 * 169);
  });
});
