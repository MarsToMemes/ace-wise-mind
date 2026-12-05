import { useEffect, useMemo, useState } from "react";
import { usePlayers } from "@/hooks/use-players";
import { runExploits } from "@/engines/exploitEngine";
import { useExploitSettings } from "@/lib/exploitSettings";
import { classify, Profile, profileText } from "@/engines/playerStats";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { RangeGrid, RangeCombo } from "@/components/RangeGrid";
import { getRange } from "@/engines/matchupRanges";
import { trackerCombos, toGrid, type BluffLevel } from "@/engines/rangeTrackerCount";
import { comboCount } from "@/engines/comboCount";
import { callBlockers } from "@/engines/bluffBlockers";
import { callBlockerText } from "@/lib/blockerAdvice";
import type { RakeRule } from "@/core/rake";
import {
  analyzeBluffDetailed, classifySizing,
  type VillainType, type PositionRel,
} from "@/engines/bluffDetectionEngine";

interface Props {
  hole: string[];
  board: string[];
  potBB?: number;
  texture?: "Dry" | "Semi-wet" | "Wet";
  /** Rake du cash (absent en tournoi). */
  rake?: RakeRule | null;
}

type FT = "Bet" | "Check" | null;

const RANK = "AKQJT98765432";

function detectRunoutFlags(board: string[]) {
  if (board.length !== 5) return {};
  const ranks = board.map(c => c[0]);
  const suits = board.map(c => c[1]);
  const counts: Record<string, number> = {};
  ranks.forEach(r => (counts[r] = (counts[r] || 0) + 1));
  const paired = Object.values(counts).some(v => v >= 2);
  const suitCounts: Record<string, number> = {};
  suits.forEach(s => (suitCounts[s] = (suitCounts[s] || 0) + 1));
  const flushCompleted = Object.values(suitCounts).some(v => v >= 3);
  // straight detection: sorted unique rank indices, look for 5 in a row
  const idx = [...new Set(ranks.map(r => RANK.indexOf(r)))].sort((a, b) => a - b);
  let straightCompleted = false;
  for (let i = 0; i <= idx.length - 5; i++) {
    if (idx[i + 4] - idx[i] === 4) { straightCompleted = true; break; }
  }
  const riverCard = board[4][0];
  const scareCardBroadway = "AKQ".includes(riverCard);
  const lowCard = "23456".includes(riverCard);
  const brickRiver = !flushCompleted && !straightCompleted && !paired && !scareCardBroadway;
  return { paired, flushCompleted, straightCompleted, scareCardBroadway, lowCard, brickRiver };
}

export function RangeTrackerPanel({ hole, board, potBB = 20, texture = "Semi-wet", rake = null }: Props) {
  const [villainPosition, setVillainPosition] = useState("BTN");
  const [colorMode, setColorMode] = useState<"probability" | "category">("probability");
  const [flopAction, setFlopAction] = useState<FT>(null);
  const [turnAction, setTurnAction] = useState<FT>(null);
  const [riverSizeBB, setRiverSizeBB] = useState(0);

  // New bluff-detection inputs
  const [villainType, setVillainType] = useState<VillainType>("Unknown");
  // Fiche joueur : le type d'adversaire se règle tout seul depuis son profil calculé.
  const { players, table } = usePlayers();
  const [villainId, setVillainId] = useState("");
  const PROFILE_TO_TYPE: Record<Profile, VillainType> = {
    Nit: "Nit", TAG: "TAG", LAG: "LAG", Maniac: "Maniac", Station: "Station", FishLimper: "Whale", FishAgressif: "LAG", Unknown: "Unknown",
  };
  useEffect(() => {
    const p = villainId ? players[villainId] : undefined;
    if (p) setVillainType(PROFILE_TO_TYPE[classify(p.counters).profile]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [villainId, players]);
  const [relPosition, setRelPosition] = useState<PositionRel>("IP");
  const [villainStackBB, setVillainStackBB] = useState(100);
  const [isLive, setIsLive] = useState(false);
  const [isCheckRaise, setIsCheckRaise] = useState(false);
  const [isDonkBet, setIsDonkBet] = useState(false);
  const [isDelayedCbet, setIsDelayedCbet] = useState(false);
  const [isBlockBet, setIsBlockBet] = useState(false);
  const [isAllIn, setIsAllIn] = useState(false);

  const [bluffLevel, setBluffLevel] = useState<BluffLevel>("normal");
  // Les ranges d'ouverture arrivent avec la bibliothèque préflop (ou changent dans « Mes ranges ») : on recalcule.
  const [rangesVersion, setRangesVersion] = useState(0);
  useEffect(() => {
    const bump = () => setRangesVersion(v => v + 1);
    window.addEventListener("ace:myRanges", bump);
    return () => window.removeEventListener("ace:myRanges", bump);
  }, []);
  const combos = useMemo(() => trackerCombos({
    weights: getRange(`open:${villainPosition}`).weights, board, hole,
    flop: flopAction, turn: turnAction, riverBet: riverSizeBB > 0, villainIP: relPosition === "IP", bluffs: bluffLevel,
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [villainPosition, flopAction, turnAction, riverSizeBB, relPosition, bluffLevel, rangesVersion, board.join(), hole.join()]);
  const range = useMemo<RangeCombo[]>(() => toGrid(combos, hole, board), [combos, hole, board]);
  const count = useMemo(() => comboCount({ hero: hole, board, villain: combos, potBefore: potBB, bet: riverSizeBB, rake }),
    [combos, hole, board, potBB, riverSizeBB, rake]);
  // D74 : la même range sans retirer tes cartes, pour dire ce que tes cartes lui retirent (bluffs ou value)
  const callBlk = useMemo(() => {
    if (!count) return null;
    const before = trackerCombos({
      weights: getRange(`open:${villainPosition}`).weights, board, hole: [],
      flop: flopAction, turn: turnAction, riverBet: true, villainIP: relPosition === "IP", bluffs: bluffLevel,
    });
    const r = callBlockers({ hero: hole, board, villain: before });
    return r ? callBlockerText(r) : null;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count, villainPosition, flopAction, turnAction, relPosition, bluffLevel, rangesVersion, board.join(), hole.join()]);

  useEffect(() => {
    if (board.length === 5 && riverSizeBB > 0) setColorMode("category");
  }, [board.length, riverSizeBB]);

  const totalCombos = Math.round(combos.reduce((s, c) => s + c.w, 0));
  const valueCombos = count ? Math.round(count.beatsYou) : 0;
  const bluffCombos = count ? Math.round(count.youBeat) : 0;

  const riverBet = board.length === 5 && riverSizeBB > 0;
  const runout = useMemo(() => detectRunoutFlags(board), [board]);
  const analysis = riverBet
    ? analyzeBluffDetailed({
        street: "River",
        sizeBB: riverSizeBB,
        potBB,
        texture,
        villainCbetFlop: flopAction === "Bet",
        villainBarrelTurn: turnAction === "Bet",
        isCheckRaise, isDonkBet, isDelayedCbet, isBlockBet, isAllIn,
        villainType, villainPosition: relPosition,
        villainStackBB, isLive,
        ...runout,
      })
    : null;

  // Mode exploit : bluffs adverses et seuil de call ajustés selon sa fiche et sa ligne.
  const exploitSettings = useExploitSettings();
  const exploit = useMemo(() => {
    if (!analysis || !exploitSettings.mode) return null;
    const vf = villainId ? players[villainId] : undefined;
    const riverPct = potBB > 0 ? Math.round((riverSizeBB / potBB) * 100) : 0;
    const ex = runExploits({
      street: "River", board, heroIsPfr: false, heroInPosition: relPosition === "OOP", opponentsInHand: 1,
      heroStrength: "medium", checkedToHero: false,
      villain: vf ? { name: vf.name, counters: vf.counters } : undefined,
      line: {
        isPfr: isDelayedCbet || flopAction === "Bet", limped: false, limpers: 0,
        checkedFlopAsPfr: isDelayedCbet, cbetFlop: flopAction === "Bet", calledHeroCbet: false,
        bets: {
          ...(turnAction === "Bet" ? { Turn: [isBlockBet ? 25 : 60] } : {}),
          River: [riverPct],
        },
      },
    });
    const items = ex.items.filter(i => (i.adjust.villainBluffDelta ?? 0) !== 0 || (i.adjust.callThresholdDelta ?? 0) !== 0);
    if (!items.length) return null;
    const bluff = Math.max(0, Math.min(100, analysis.bluffFrequency + ex.adjust.villainBluffDelta));
    const need = analysis.potOddsPct != null ? Math.max(0, analysis.potOddsPct + ex.adjust.callThresholdDelta) : null;
    return { bluff, need, items, call: need != null ? bluff >= need : null };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [analysis?.bluffFrequency, analysis?.potOddsPct, exploitSettings.mode, villainId, players, riverSizeBB, potBB, isDelayedCbet, flopAction, turnAction, isBlockBet, relPosition, board]);

  return (
    <Card className="p-4 space-y-4">
      <div>
        <h3 className="text-lg font-semibold">🎯 Villain Range Tracker</h3>
        <p className="text-xs text-muted-foreground">
          Narrow villain's range action-by-action and detect bluffs.
        </p>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <FieldSelect label="Villain Position" value={villainPosition} onChange={setVillainPosition}
          options={["UTG","MP","CO","BTN","SB"]} />
        <FieldSelect label="Flop Action" value={flopAction ?? "none"} onChange={(v) => setFlopAction(v === "none" ? null : v as FT)}
          options={["none","Bet","Check"]} />
        <FieldSelect label="Turn Action" value={turnAction ?? "none"} onChange={(v) => setTurnAction(v === "none" ? null : v as FT)}
          options={["none","Bet","Check"]} />
        <div className="space-y-1">
          <Label className="text-xs">River Bet (BB)</Label>
          <Input type="number" min={0} value={riverSizeBB || ""}
            onChange={(e) => setRiverSizeBB(Number(e.target.value) || 0)} placeholder="0" />
        </div>
      </div>

      <div className="flex gap-2">
        <Button size="sm" variant={colorMode === "probability" ? "default" : "outline"} onClick={() => setColorMode("probability")}>Heat Map</Button>
        <Button size="sm" variant={colorMode === "category" ? "default" : "outline"} onClick={() => setColorMode("category")}>Te bat / Tu bats</Button>
      </div>
      {board.length === 5 && riverSizeBB > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-muted-foreground">Ses bluffs à la river (mains sans paire qui misent) :</span>
          {(["peu", "normal", "beaucoup"] as BluffLevel[]).map(l => (
            <Button key={l} size="sm" variant={bluffLevel === l ? "default" : "outline"} onClick={() => setBluffLevel(l)}>
              {l === "peu" ? "Peu (1 sur 4)" : l === "normal" ? "Normal (1 sur 2)" : "Beaucoup (toutes)"}
            </Button>
          ))}
        </div>
      )}

      <RangeGrid range={range} colorMode={colorMode} />

      <div className="grid grid-cols-3 gap-3 text-center">
        <Stat label="Combinaisons" value={totalCombos} />
        <Stat label="Te battent (sa valeur)" value={valueCombos} className="text-green-600" />
        <Stat label="Tu bats (ses bluffs)" value={bluffCombos} className="text-red-600" />
      </div>

      {count && (
        <div className={`rounded-lg border p-3 space-y-1 text-sm ${count.verdict === "call" ? "border-green-600/50 bg-green-500/10" : count.verdict === "fold" ? "border-red-600/50 bg-red-500/10" : "border-amber-500/50 bg-amber-500/10"}`}>
          <p className="font-semibold">
            Compte des combinaisons : {count.verdict === "call" ? "paie" : count.verdict === "fold" ? "couche-toi" : "limite"}
          </p>
          <p>Il te bat avec {fr1(count.beatsYou)} combinaisons, tu en bats {fr1(count.youBeat)}{count.ties > 0 ? `, ${fr1(count.ties)} à égalité` : ""}.</p>
          <p>Pour payer {fr1(riverSizeBB)} bb dans {fr1(potBB)} bb, il te faut {fr1(count.required * 100)} % d'équité{rake ? " (rake compris)" : ""} : il lui faut au moins {Math.ceil(count.bluffsNeeded)} bluffs. Ton équité contre cette range : {fr1(count.equity * 100)} %.</p>
          {callBlk && <p data-testid="call-blockers-line" className="text-xs">{callBlk.text}</p>}
          <p className="text-xs text-muted-foreground">Hypothèses : range d'ouverture {villainPosition} du site (celle de « Mes ranges » si tu l'as modifiée), filtrée à chaque street selon le board ; à la river, il mise toujours top paire et mieux, une petite paire 1 fois sur 4, une main sans paire selon le réglage ci-dessus.</p>
        </div>
      )}

      {/* Bluff Detection Inputs */}
      <div className="rounded-lg border p-3 space-y-3 bg-muted/20">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Bluff Detection Context</p>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div className="space-y-1 col-span-2 md:col-span-4">
            <Label className="text-xs">Adversaire (fiche joueur)</Label>
            <select value={villainId} onChange={e => setVillainId(e.target.value)}
              className="w-full h-9 rounded-md border border-input bg-background px-2 text-sm">
              <option value="">— choisir à la main ci-dessous —</option>
              {(table.length ? table : Object.keys(players)).map(id => players[id] && (
                <option key={id} value={id}>{players[id].name} · {profileText(players[id].counters)}</option>
              ))}
            </select>
          </div>
          <FieldSelect label="Villain Type" value={villainType} onChange={(v) => setVillainType(v as VillainType)}
            options={["Unknown","Nit","TAG","LAG","Maniac","Station","Whale"]} />
          <FieldSelect label="Villain vs Hero" value={relPosition} onChange={(v) => setRelPosition(v as PositionRel)}
            options={["IP","OOP"]} />
          <div className="space-y-1">
            <Label className="text-xs">Villain Stack (BB)</Label>
            <Input type="number" min={1} value={villainStackBB}
              onChange={(e) => setVillainStackBB(Number(e.target.value) || 0)} />
          </div>
          <ToggleRow label="Live game" value={isLive} onChange={setIsLive} />
        </div>
        <div className="grid grid-cols-2 md:grid-cols-5 gap-2">
          <ToggleRow label="Check-raise" value={isCheckRaise} onChange={setIsCheckRaise} />
          <ToggleRow label="Donk bet" value={isDonkBet} onChange={setIsDonkBet} />
          <ToggleRow label="Delayed c-bet" value={isDelayedCbet} onChange={setIsDelayedCbet} />
          <ToggleRow label="Block bet" value={isBlockBet} onChange={setIsBlockBet} />
          <ToggleRow label="All-in" value={isAllIn} onChange={setIsAllIn} />
        </div>
      </div>

      {analysis && (
        <Card className="p-4 space-y-3 border-primary/30 bg-primary/5">
          <div className="flex items-baseline justify-between gap-2">
            <h4 className="font-semibold text-sm">🎲 Bluff Detection</h4>
            <span className="text-xs text-muted-foreground">
              Sizing: {classifySizing(riverSizeBB, potBB)} ({((riverSizeBB / Math.max(1, potBB)) * 100).toFixed(0)}% pot)
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2 text-center">
            <Stat label="Base Bluff %" value={Math.round(analysis.baseBluffFrequency)} className="text-amber-600" />
            <Stat label="Adjusted Bluff %" value={Math.round(analysis.bluffFrequency)} className="text-red-600" />
            <Stat label="Confidence" value={Math.round(analysis.confidence)} />
          </div>

          <div className="text-xs space-y-1">
            <p><span className="font-medium">Heuristic:</span> {analysis.heuristicUsed}</p>
            <p className="text-muted-foreground">{analysis.reasoning}</p>
            {analysis.potOddsPct != null && (
              <p>• Break-even equity needed: <span className="font-mono">{analysis.potOddsPct.toFixed(1)}%</span></p>
            )}
            {count && <p>• Compte : {valueCombos} te battent, tu en bats {bluffCombos}</p>}
          </div>

          {analysis.adjustments.length > 0 && (
            <div className="text-xs">
              <p className="font-medium mb-1">Adjustment trail:</p>
              <ul className="space-y-0.5 text-muted-foreground">
                {analysis.adjustments.map((a, i) => <li key={i}>· {a}</li>)}
              </ul>
            </div>
          )}

          <div className={`mt-1 p-2 rounded font-semibold text-sm ${
            analysis.recommendation === "Call"
              ? "bg-green-500/15 text-green-700 dark:text-green-400"
              : "bg-red-500/15 text-red-700 dark:text-red-400"
          }`}>
            💡 {analysis.recommendation.toUpperCase()}: {analysis.recommendationReasoning}
          </div>

          {exploit && (
            <div className="rounded border border-primary/40 p-2 space-y-1 text-xs">
              <p className="font-semibold text-sm text-primary">
                Exploit : bluffs estimés {Math.round(analysis.bluffFrequency)} % → {Math.round(exploit.bluff)} %
                {exploit.need != null && <> · équité requise {analysis.potOddsPct!.toFixed(1)} % → {exploit.need.toFixed(1)} %</>}
                {exploit.call != null && <> · {exploit.call ? "CALL" : "FOLD"} avec un bluff-catcher</>}
              </p>
              <ul className="space-y-0.5 text-muted-foreground">
                {exploit.items.map(i => <li key={i.id}>· {i.title} ({i.source})</li>)}
              </ul>
            </div>
          )}
        </Card>
      )}
    </Card>
  );
}

const fr1 = (x: number) => String(Math.round(x * 10) / 10).replace(".", ",");

function FieldSelect({ label, value, onChange, options }: {
  label: string; value: string; onChange: (v: string) => void; options: string[];
}) {
  return (
    <div className="space-y-1">
      <Label className="text-xs">{label}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger><SelectValue /></SelectTrigger>
        <SelectContent>
          {options.map(o => <SelectItem key={o} value={o}>{o === "none" ? "—" : o}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  );
}

function ToggleRow({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center justify-between gap-2 p-2 rounded bg-background/60 border">
      <Label className="text-xs cursor-pointer">{label}</Label>
      <Switch checked={value} onCheckedChange={onChange} />
    </div>
  );
}

function Stat({ label, value, className = "" }: { label: string; value: number; className?: string }) {
  return (
    <div className="p-2 rounded bg-muted/40">
      <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className={`text-xl font-bold ${className}`}>{value}</p>
    </div>
  );
}
