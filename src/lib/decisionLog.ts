// Journal des décisions (S1) : pour chaque décision affichée, le moteur qui l'a produite et, hors solveur CFR, le code
// de non-déclenchement. Gardé dans ce navigateur (rien n'est envoyé) ; exporté en JSON sur un clic. Une même décision
// (même main, même moment) garde son dernier état : « calcul en cours » est remplacé par le résultat du solveur.
import type { EngineLabel, SkipCode } from "@/lib/decisionSource";

export const DECISION_LOG_KEY = "ace.decisionLog";
export const DECISION_LOG_MAX = 1000;

export interface DecisionLogEntry {
  /** Identifie la décision : main, board et actions saisies à ce moment. */
  key: string;
  at: number;
  street: string;
  engine: EngineLabel;
  skip: SkipCode | null;
  verb: string;
  sizeLine: string;
  /** Résumé du solveur quand c'est lui : itérations, exploitabilité (% du pot), temps (ms), résultat partiel. */
  solver?: { iterations: number; exploitPct: number; ms: number; partial: boolean } | null;
  /** Moment du premier état de cette décision (ms). */
  firstAt?: number;
  /** États successifs de la décision (ms depuis le premier) : ce qui était affiché avant le résultat final. */
  history?: { ms: number; engine: EngineLabel; skip: SkipCode | null }[];
}

export function loadDecisionLog(): DecisionLogEntry[] {
  try {
    const raw = JSON.parse(localStorage.getItem(DECISION_LOG_KEY) || "[]");
    return Array.isArray(raw) ? raw.filter(e => e && typeof e.key === "string" && typeof e.engine === "string") : [];
  } catch { return []; }
}

/** Enregistre l'état d'une décision (le plus récent en tête) ; ses états précédents restent dans `history`. */
export function recordDecision(e: DecisionLogEntry): void {
  try {
    const all = loadDecisionLog();
    const prev = all.find(x => x.key === e.key);
    const firstAt = prev?.firstAt ?? prev?.at ?? e.at;
    const past = prev ? prev.history ?? [{ ms: 0, engine: prev.engine, skip: prev.skip }] : [];
    const last = past[past.length - 1];
    const history = last && last.engine === e.engine && last.skip === e.skip ? past : [...past, { ms: e.at - firstAt, engine: e.engine, skip: e.skip }].slice(-10);
    const list = all.filter(x => x.key !== e.key);
    localStorage.setItem(DECISION_LOG_KEY, JSON.stringify([{ ...e, firstAt, history }, ...list].slice(0, DECISION_LOG_MAX)));
  } catch { /* stockage indisponible */ }
}

/** Le journal en JSON, avec le décompte par moteur et par code (pour un export). */
export function decisionLogJson(): string {
  const list = loadDecisionLog();
  const count = (f: (e: DecisionLogEntry) => string) => list.reduce<Record<string, number>>((m, e) => { const k = f(e); m[k] = (m[k] ?? 0) + 1; return m; }, {});
  return JSON.stringify({ exported: new Date().toISOString(), decisions: list.length, byEngine: count(e => e.engine),
    bySkip: count(e => e.skip ?? "—"), entries: list }, null, 2);
}
