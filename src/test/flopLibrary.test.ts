import { describe, it, expect } from "vitest";
import { canonFlop, comboKey, encodeFlop, flopStrategy, parseFlopBytes, type RawFlop } from "@/engines/flopLibrary";

const RANKS = "23456789TJQKA";
const SUITS = "cdhs";
const DECK = [...RANKS].flatMap(r => [...SUITS].map(s => r + s));

function allFlops(): string[][] {
  const out: string[][] = [];
  for (let i = 0; i < 52; i++) for (let j = i + 1; j < 52; j++) for (let k = j + 1; k < 52; k++) out.push([DECK[i], DECK[j], DECK[k]]);
  return out;
}

const swap = (cards: string[], m: Record<string, string>) => cards.map(c => c[0] + m[c[1]]);

describe("canonFlop : même flop à une permutation des couleurs près", () => {
  it("les 22 100 flops se ramènent à 1 755 flops distincts", () => {
    const flops = allFlops();
    expect(flops.length).toBe(22100);
    const count = new Map<string, number>();
    for (const f of flops) {
      const k = canonFlop(f).key;
      count.set(k, (count.get(k) ?? 0) + 1);
    }
    expect(count.size).toBe(1755);
    // chaque flop calculé en représente 4, 12 ou 24 (comme les poids de la liste GTOpen)
    expect(new Set(count.values())).toEqual(new Set([4, 12, 24]));
  });

  it("l'ordre des cartes et les couleurs ne changent pas la clé", () => {
    const a = canonFlop(["As", "Ks", "Qs"]).key;
    expect(canonFlop(["Qc", "Ac", "Kc"]).key).toBe(a);
    expect(canonFlop(["Ah", "Kd", "7c"]).key).toBe(canonFlop(["7s", "Ac", "Kh"]).key);
    expect(canonFlop(["Ah", "Kh", "7c"]).key).not.toBe(canonFlop(["Ah", "Kc", "7h"]).key);
  });

  it("la correspondance des couleurs envoie le vrai flop sur le flop calculé", () => {
    for (const f of [["9s", "6h", "3s"], ["Td", "Tc", "2d"], ["Ah", "Kd", "7c"], ["5c", "5d", "5h"]]) {
      const { key, perm } = canonFlop(f);
      expect(new Set(Object.values(perm)).size).toBe(4);
      expect(canonFlop(swap(f, perm)).key).toBe(key);
      const mapped = swap(f, perm).map(c => c).sort().join("");
      const keyCards = (key.match(/../g) as string[]).sort().join("");
      expect(mapped).toBe(keyCards);
    }
  });
});

describe("comboKey", () => {
  it("ne dépend pas de l'ordre des deux cartes", () => {
    expect(comboKey(["Kd", "As"])).toBe(comboKey(["As", "Kd"]));
    expect(comboKey(["2c", "2d"])).toBe(comboKey(["2d", "2c"]));
  });
});

// Un flop brut sur le modèle des fichiers GTOpen (stratégies arrondies au millième).
const RAW: RawFlop = {
  spot: "btn_bb", board: "9c6d3c", weight: 12, iterations: 80, exploit_pct: 0.935, seconds: 1, tree_nodes: 1,
  nodes: [
    { path: [], player: 0, actions: ["Check"], kinds: ["check"], pot: 5.5, hands: { "AsKs": [1], "QhQd": [1] } },
    { path: [0], player: 1, actions: ["Check", "Bet 1.82 (33%)", "Bet 4.12 (75%)"], kinds: ["check", "bet", "bet"], pot: 5.5,
      hands: { "2d2c": [0.607, 0.309, 0.085], "AhKh": [0, 0, 1], "9h9s": [0.333, 0.333, 0.334] } },
    { path: [0, 1], player: 0, actions: ["Fold", "Call", "Raise 7.29"], kinds: ["fold", "call", "raise"], pot: 7.315,
      hands: { "QhQd": [0.271, 0.601, 0.128] } },
  ],
};

describe("format compact", () => {
  const file = encodeFlop(RAW);

  it("est rangé sous le flop calculé canonique", () => {
    expect(file.b).toBe(canonFlop(["9c", "6d", "3c"]).key);
  });

  it("redonne chaque stratégie à 0,1 point près, pour le flop calculé lui-même", () => {
    for (const node of RAW.nodes) {
      if (node.actions.length < 2) continue;
      for (const [combo, probs] of Object.entries(node.hands)) {
        const got = flopStrategy(file, ["9c", "6d", "3c"], [combo.slice(0, 2), combo.slice(2)], node.path);
        expect(got).not.toBeNull();
        expect(got!.actions).toEqual(node.actions);
        got!.probs.forEach((p, i) => expect(Math.abs(p - probs[i])).toBeLessThanOrEqual(0.001 + 1e-9));
        expect(got!.probs.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
      }
    }
  });

  it("donne la même stratégie sur un flop identique à la couleur près (mains recolorées pareil)", () => {
    // 9c6d3c → 9h6s3h : c→h, d→s, h→c, s→d
    const m: Record<string, string> = { c: "h", d: "s", h: "c", s: "d" };
    const got = flopStrategy(file, ["9h", "6s", "3h"], swap(["2d", "2c"], m), [0]);
    // à 0,1 point près : les fichiers bruts sont arrondis au millième (ici 0,607 + 0,309 + 0,085 = 1,001)
    expect(Math.abs(got!.probs[0] - 0.607)).toBeLessThanOrEqual(0.001 + 1e-9);
    expect(Math.abs(got!.probs[2] - 0.085)).toBeLessThanOrEqual(0.001 + 1e-9);
    const nut = flopStrategy(file, ["3h", "9h", "6s"], swap(["Ah", "Kh"], m), [0]);
    expect(nut!.probs).toEqual([0, 0, 1]);
  });

  it("renvoie null pour une main absente de la range ou une ligne inconnue", () => {
    expect(flopStrategy(file, ["9c", "6d", "3c"], ["7h", "2s"], [0])).toBeNull();
    expect(flopStrategy(file, ["9c", "6d", "3c"], ["2d", "2c"], [0, 2])).toBeNull();
  });

  it("donne la moyenne aux mains jumelles (couleurs absentes du board échangées) et couvre une jumelle manquante", () => {
    // 9c6d3c : cœur et pique ne sont pas sur le board, donc AhKh et AsKs sont la même main
    const twin: RawFlop = { ...RAW, nodes: [RAW.nodes[0], { ...RAW.nodes[1], hands: { "AhKh": [0, 0, 1], "AsKs": [0, 1, 0], "7h5h": [1, 0, 0] } }] };
    const f = encodeFlop(twin);
    expect(flopStrategy(f, ["9c", "6d", "3c"], ["Ah", "Kh"], [0])!.probs).toEqual([0, 0.5, 0.5]);
    expect(flopStrategy(f, ["9c", "6d", "3c"], ["As", "Ks"], [0])!.probs).toEqual([0, 0.5, 0.5]);
    expect(flopStrategy(f, ["9c", "6d", "3c"], ["7s", "5s"], [0])!.probs).toEqual([1, 0, 0]);
  });

  it("relit un fichier compressé (gzip), ou en clair si l'hébergeur l'a déjà décompressé", async () => {
    const { gzipSync } = await import("node:zlib");
    const json = JSON.stringify(file);
    expect(await parseFlopBytes(new Uint8Array(gzipSync(json)))).toEqual(file);
    expect(await parseFlopBytes(new TextEncoder().encode(json))).toEqual(file);
  });

  it("refuse un autre flop que celui du fichier", () => {
    expect(() => flopStrategy(file, ["Ac", "Kd", "Th"], ["2d", "2c"], [0])).toThrow();
  });
});
