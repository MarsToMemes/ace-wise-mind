// Bibliothèque de flops (D66, phase 2) : stratégies du flop calculées par GTOpen pour un spot à deux joueurs
// (ex. BTN contre BB, 100 bb). Les 22 100 flops possibles se ramènent à 1 755 flops calculés en échangeant les couleurs
// (As Ks Qs se joue comme Ac Kc Qc). Un fichier compact par flop calculé, chargé seulement quand la main en a besoin.
import type { Card } from "@/lib/pokerEngine";

const RANKS = "23456789TJQKA";
const SUITS = ["c", "d", "h", "s"];
const SCALE = 1000; // stratégies stockées au millième (0,1 point)

/** Les 24 façons d'échanger les couleurs. */
const PERMS: string[][] = (() => {
  const out: string[][] = [];
  const go = (rest: string[], acc: string[]) => {
    if (!rest.length) { out.push(acc); return; }
    rest.forEach((s, i) => go([...rest.slice(0, i), ...rest.slice(i + 1)], [...acc, s]));
  };
  go(SUITS, []);
  return out;
})();

const rank = (c: Card) => RANKS.indexOf(c[0]);
const byCard = (a: Card, b: Card) => rank(b) - rank(a) || (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0);

/**
 * Flop calculé qui correspond au vrai flop : la plus petite écriture (cartes de la plus haute à la plus basse,
 * couleurs c < d < h < s) parmi les 24 échanges de couleurs, et l'échange qui y mène (vraie couleur → couleur calculée).
 */
export function canonFlop(board: Card[]): { key: string; perm: Record<string, string> } {
  let best: { key: string; perm: Record<string, string> } | null = null;
  for (const p of PERMS) {
    const perm: Record<string, string> = { c: p[0], d: p[1], h: p[2], s: p[3] };
    const key = board.map(c => c[0] + perm[c[1]]).sort(byCard).join("");
    if (!best || key < best.key) best = { key, perm };
  }
  return best!;
}

/** Écriture unique d'une main de deux cartes (la plus haute d'abord). */
export function comboKey(cards: Card[]): string {
  return [...cards].sort(byCard).join("");
}

export interface RawNode {
  path: number[]; player: number; actions: string[]; kinds: string[]; pot: number;
  hands: Record<string, number[]>;
}
/** Fichier produit par scripts/flops_gtopen.py (un par flop, couleurs du flop calculé par GTOpen). */
export interface RawFlop {
  spot: string; board: string; weight: number; iterations: number; exploit_pct: number; seconds: number;
  tree_nodes: number; nodes: RawNode[];
}
export interface CompactNode {
  p: number[];      // ligne : indices des actions depuis le début du flop
  w: number;        // joueur qui parle (0 = hors de position, 1 = en position)
  a: string[];      // actions
  k: string[];      // type de chaque action (check, bet, fold, call, raise)
  pot: number;
  s?: number[];     // pour chaque main de r[w], les n-1 premières fréquences au millième ; -1 = main absente ici
}
export interface CompactFlop {
  v: 1;
  spot: string;
  b: string;        // flop calculé canonique (canonFlop)
  e: number;        // précision atteinte, en % du pot
  r: [string, string]; // mains de chaque joueur au flop, 4 caractères chacune, dans l'ordre des fréquences
  n: CompactNode[];
}

/** Échanges de couleurs qui laissent le flop inchangé (ex. sur Ac 2c 2d, cœur ↔ pique). */
function symmetries(key: string): Record<string, string>[] {
  const cards = (key.match(/../g) as Card[]);
  const set = cards.join(",");
  return PERMS.map(p => ({ c: p[0], d: p[1], h: p[2], s: p[3] }) as Record<string, string>)
    .filter(m => cards.map(c => c[0] + m[c[1]]).sort(byCard).join(",") === set);
}

/**
 * Convertit un fichier brut au format compact, recoloré vers le flop canonique. Les mains jumelles (mêmes cartes à un
 * échange près des couleurs absentes du board) reçoivent la moyenne de leurs stratégies : le solveur les laisse
 * parfois différer de quelques points sur des décisions rares, et une jumelle absente prend la stratégie de l'autre.
 */
export function encodeFlop(raw: RawFlop): CompactFlop {
  const board = raw.board.match(/../g) as Card[];
  const { key, perm } = canonFlop(board);
  const syms = symmetries(key);
  const recolor = (combo: string, m: Record<string, string>) => comboKey((combo.match(/../g) as Card[]).map(c => c[0] + m[c[1]]));
  const ranges: [Set<string>, Set<string>] = [new Set(), new Set()];
  for (const n of raw.nodes) for (const c of Object.keys(n.hands)) {
    const k = recolor(c, perm);
    for (const m of syms) ranges[n.player].add(recolor(k, m));
  }
  const lists = ranges.map(s => [...s].sort()) as [string[], string[]];
  const nodes = raw.nodes.map(n => {
    const out: CompactNode = { p: n.path, w: n.player, a: n.actions, k: n.kinds, pot: Math.round(n.pot * 1000) / 1000 };
    if (n.actions.length < 2) return out;
    const byCombo = new Map(Object.entries(n.hands).map(([c, v]) => [recolor(c, perm), v]));
    const stride = n.actions.length - 1;
    out.s = lists[n.player].flatMap(c => {
      const twins = [...new Set(syms.map(m => recolor(c, m)))].map(t => byCombo.get(t)).filter((v): v is number[] => !!v);
      if (!twins.length) return Array(stride).fill(-1);
      return Array.from({ length: stride }, (_, i) => Math.round(twins.reduce((a, v) => a + v[i], 0) / twins.length * SCALE));
    });
    return out;
  });
  return { v: 1, spot: raw.spot, b: key, e: raw.exploit_pct, r: lists.map(l => l.join("")) as [string, string], n: nodes };
}

const sameLine = (a: number[], b: number[]) => a.length === b.length && a.every((x, i) => x === b[i]);

/**
 * Stratégie d'une main à une décision du flop. `board` = vrai flop, `hole` = vraies cartes du joueur, `path` = ligne
 * jouée depuis le début du flop (indices des actions). null si la ligne n'existe pas ou si la main n'est pas dans la
 * range du joueur à cet endroit.
 */
export function flopStrategy(file: CompactFlop, board: Card[], hole: Card[], path: number[]):
  { actions: string[]; kinds: string[]; probs: number[]; player: number } | null {
  const { key, perm } = canonFlop(board);
  if (key !== file.b) throw new Error(`flop ${board.join("")} absent du fichier ${file.b}`);
  const node = file.n.find(n => sameLine(n.p, path));
  if (!node) return null;
  const base = { actions: node.a, kinds: node.k, player: node.w };
  if (!node.s) return { ...base, probs: [1] };
  const combo = comboKey(hole.map(c => c[0] + perm[c[1]]));
  const list = file.r[node.w];
  let idx = -1;
  for (let i = 0; i < list.length; i += 4) if (list.slice(i, i + 4) === combo) { idx = i / 4; break; }
  if (idx < 0) return null;
  const stride = node.a.length - 1;
  const head = node.s.slice(idx * stride, idx * stride + stride);
  if (head[0] < 0) return null;
  const probs = head.map(x => x / SCALE);
  probs.push(Math.max(0, 1 - probs.reduce((a, b) => a + b, 0)));
  return { ...base, probs };
}

/**
 * Lit un fichier de flop : compressé (gzip, ce qui est stocké dans le site) ou déjà en clair (si l'hébergeur l'a
 * décompressé en route).
 */
export async function parseFlopBytes(bytes: Uint8Array): Promise<CompactFlop> {
  let text: string;
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
    const stream = new Response(bytes).body!.pipeThrough(new DecompressionStream("gzip"));
    text = await new Response(stream).text();
  } else {
    text = new TextDecoder().decode(bytes);
  }
  return JSON.parse(text) as CompactFlop;
}

const cache = new Map<string, Promise<CompactFlop | null>>();

/** Charge le fichier du flop calculé (public/flops/<spot>/<flop>.json.gz) ; null s'il n'existe pas. */
export function loadFlop(spot: string, board: Card[]): Promise<CompactFlop | null> {
  const { key } = canonFlop(board);
  const url = `/flops/${spot}/${key}.json.gz`;
  if (!cache.has(url)) {
    cache.set(url, fetch(url)
      .then(async r => (r.ok ? parseFlopBytes(new Uint8Array(await r.arrayBuffer())) : null))
      .catch(() => null));
  }
  return cache.get(url)!;
}
