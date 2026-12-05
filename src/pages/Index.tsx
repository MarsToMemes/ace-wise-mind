import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sparkles, RotateCcw, Spade, ChevronDown } from "lucide-react";
import { CardPicker } from "@/components/CardPicker";
import { StreetSlots } from "@/components/StreetSlots";
import { EngineReadout, EngineResult } from "@/components/EngineReadout";
import { AIPanel, AIAnalysis } from "@/components/AIPanel";
import { PokerTable, TableSize, SeatMode, labelToPosition, seatLabel } from "@/components/PokerTable";
import { PlayerAction, ActionType } from "@/components/ActionMenu";
import { guardAction } from "@/lib/actionGuard";
import {
  evaluateBest, detectDraws, classifyTexture, rangeAdvantage,
  potOdds, adjustedScore, decide, recommendSizing,
  classifyHandStrength,
} from "@/lib/pokerEngine";
import { inferRanges, rangeModifiers } from "@/lib/rangeInference";
import { buildExplanation } from "@/lib/explanationEngine";
import { buildConditionalLines } from "@/lib/conditionalLines";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { useI18n } from "@/lib/i18n";
import { LanguageSelector } from "@/components/LanguageSelector";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { TrainingMode } from "@/components/TrainingMode";
import { TournamentPanel } from "@/components/TournamentPanel";
import { analyzePreflop } from "@/engines/cashPreflopEngine";
import { CashHUD } from "@/components/CashHUD";
import { AlphaPanel } from "@/components/AlphaPanel";
import { GeometricSizingPanel } from "@/components/GeometricSizingPanel";
import { EVCalculatorPanel } from "@/components/EVCalculatorPanel";
import { BankrollPanel } from "@/components/BankrollPanel";
import { assessPolarization } from "@/engines/polarizationAssessor";
import { PolarizationPanel } from "@/components/PolarizationPanel";
import { JamFoldPanel } from "@/components/JamFoldPanel";
import { DecisionVerdict } from "@/components/DecisionVerdict";
import { ResizableDock } from "@/components/ResizableDock";
import { HandHistory } from "@/components/HandHistory";
import { exportReminder, historyStatus, saveHand, worthSaving, type HandSnapshot, type SavedHand } from "@/lib/handHistory";
import { gapsOf, recordGaps, heroJustActed, endsOnHeroDecision, type Gap } from "@/lib/gapLog";
import { loadSeat, saveSeat, nextHandSeat, seatNumber, type TableSeat } from "@/lib/tableSeat";
import { loadStacks, saveStacks, rebuy, loadAutoRebuy, saveAutoRebuy, setSeatRemaining, loadAbsent, saveAbsent } from "@/lib/tableStacks";
import { settleLive, replayLive, type LiveHand } from "@/lib/liveHand";
import { WinnerDialog, type PotToAsk } from "@/components/WinnerDialog";
import { StacksPanel } from "@/components/StacksPanel";
import { RangeExplorer } from "@/components/RangeExplorer";
import { BoardCbetPanel } from "@/components/BoardCbetPanel";
import { BountyKoPanel } from "@/components/BountyKoPanel";
import { MyTablePanel } from "@/components/MyTablePanel";
import { advisePostflop } from "@/engines/postflopAdvisor";
import { filterByLine, filterByBet, removeDead, LineEvent, PostStreet } from "@/engines/postflopRanges";
import { expandRange } from "@/engines/rangeVsRange";
import { getRange, slotsFor } from "@/engines/matchupRanges";
import { topPercentRange } from "@/engines/preflopEquity";
import { estimate as estimateStats, FAMILY_LABEL } from "@/engines/playerStats";
import type { SolverPreflop, EndgameView } from "@/components/DecisionVerdict";
import { verdictOf } from "@/lib/verdict";
import { spotSummary } from "@/lib/spotSummary";
import { recordDecision } from "@/lib/decisionLog";
import { solverSkipOf } from "@/lib/decisionSource";
import { pickEndgameView } from "@/lib/endgamePick";
import { SolverSpotsPanel } from "@/components/SolverSpotsPanel";
import { SolverAdviceBox } from "@/components/SolverAdviceBox";
import { ShowdownPanel } from "@/components/ShowdownPanel";
import { parseCards, buildShowdownRecord, showdownSeats, strengthAt } from "@/engines/showdown";
import type { EndgameInput } from "@/engines/endgame/solve";
import { useEndgameSolve } from "@/hooks/use-endgame-solve";
import { heroStakes } from "@/lib/heroStakes";
import { baseEquity } from "@/lib/baseEquity";
import { useMultiwaySolve, type MultiwayJob } from "@/hooks/use-multiway-solve";
import { multiwayRoute } from "@/engines/multiway/route";
import { spotKey } from "@/engines/multiway/spotCache";
import { bluffGuard } from "@/engines/endgame/guard";
import { exploitPlan, isPayer, PLAN_SIZES } from "@/engines/exploitPlan";
import { playersBehindPreflop, regularBehind } from "@/engines/linear3bet";
import { blockerAdvice, callBlockerAdvice } from "@/lib/blockerAdvice";
import { valueSizeAdvice, withSolverNote } from "@/lib/valueSizeAdvice";
import { valueSizing } from "@/engines/valueSizing";
import { useSolverBase } from "@/hooks/use-solver-base";
import { cashCoverage, CASH_DEPTHS, getSolverBaseGame } from "@/engines/solverSpots";
import { lineRanges, type LinePotType } from "@/engines/lineRanges";
import { loadMyRanges } from "@/engines/myRanges";
import { CASH_RAKE } from "@/core/rake";
import { emptyNodeAdvice } from "@/engines/emptyNodeAdvice";
import { handKey } from "@/lib/baseEquity";
import { runExploits, deriveLine, HeroStrength } from "@/engines/exploitEngine";
import { classify, effectiveFamily, hudTags, FAMILY_SHORT, Family } from "@/engines/playerStats";
import { analyzeBoard } from "@/engines/boardTexture";
import { actsFirstPostflop } from "@/engines/matchupRanges";
import { usePlayers } from "@/hooks/use-players";
import { useExploitSettings } from "@/lib/exploitSettings";
import { countAnalyzedHand } from "@/engines/playerStats";
import { getSeatPlayers, addStatsMany, loadPlayers, clearTable, addShownRecord, creditableSeats } from "@/lib/playersStore";
import { RangeTrackerPanel } from "@/components/RangeTrackerPanel";
import { FooterDisclaimer } from "@/components/FooterDisclaimer";
import { trackPot } from "@/lib/potTracker";
import { siteView, tableLabels, blindSeats } from "@/lib/siteView";
import { postflopContext } from "@/lib/postflopContext";
import { pastHeroNodes, rememberSolver, nodeKey, selfStart, type PageFixed } from "@/lib/selfRangePage";
import { useSelfRange } from "@/hooks/use-self-range";
import { useFlopLib } from "@/hooks/use-flop-lib";
import { VoiceInput } from "@/components/VoiceInput";
import type { VoiceResult, VoiceTable } from "@/lib/voiceInput";

type PickMode = "hole" | "flop" | "turn" | "river";
type Street = "Preflop" | "Flop" | "Turn" | "River";
type AnalyzerMode = "cash" | "tournament";

/** Clé d'une entrée du solveur de fin de main (la même situation n'est pas recalculée). */
function endgameKeyOf(e: Omit<EndgameInput, "onProgress"> | null | undefined): string {
  if (!e) return "";
  let h = 0;
  for (const r of e.ranges) for (const c of r) { const str = c.cards[0] + c.cards[1] + c.w.toFixed(3); for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0; }
  return JSON.stringify([e.street, e.board, e.startPot, e.stack, e.hero, e.heroCards, e.path, e.rake, h]);
}

const Index = () => {
  const { t, lang } = useI18n();
  const [appMode, setAppMode] = useState<"analyzer" | "training">("analyzer");
  const [analyzerMode, setAnalyzerMode] = useState<AnalyzerMode>("cash");
  const [tournamentResetKey, setTournamentResetKey] = useState(0);
  const [hole, setHole] = useState<string[]>([]);
  const [flop, setFlop] = useState<string[]>([]);
  const [turn, setTurn] = useState<string | null>(null);
  const [river, setRiver] = useState<string | null>(null);
  const [pickMode, setPickMode] = useState<PickMode>("hole");
  // table en cours (bouton et ta place), reprise d'une visite à l'autre jusqu'à « Nouvelle table »
  const [initSeat] = useState(loadSeat);
  const [tableSize, setTableSize] = useState<TableSize>(() => initSeat?.size ?? 6);
  const [dealerIdx, setDealerIdx] = useState<number>(() => initSeat?.dealer ?? -1);
  const [userIdx, setUserIdx] = useState<number>(() => initSeat?.user ?? -1);
  const [seatMode, setSeatMode] = useState<SeatMode>(() => (!initSeat ? "dealer" : initSeat.user < 0 ? "user" : "action"));
  const [folded, setFolded] = useState<boolean[]>(() => Array(initSeat?.size ?? 6).fill(false));
  const [stack, setStack] = useState(100);
  // tapis de chaque siège, suivis d'une main à l'autre à la même table (cash) ; « Nouvelle table » les remet à 100 bb
  const [seatStacks, setSeatStacks] = useState<number[]>(() => loadStacks(initSeat?.size ?? 6));
  const [pendingSettle, setPendingSettle] = useState<{ pots: PotToAsk[]; leaveTable: boolean } | null>(null);
  useEffect(() => { saveStacks(seatStacks); }, [seatStacks]);
  // joueurs absents (D65) : assis sans cartes, gardés d'une main à l'autre
  const [absentSeats, setAbsentSeats] = useState<boolean[]>(() => loadAbsent(initSeat?.size ?? 6));
  useEffect(() => { saveAbsent(absentSeats); }, [absentSeats]);
  // recave automatique (réglage gardé dans le navigateur)
  const [autoRebuy, setAutoRebuy] = useState<boolean>(() => loadAutoRebuy());
  useEffect(() => { saveAutoRebuy(autoRebuy); }, [autoRebuy]);
  const [pot, setPot] = useState(10);
  const [call, setCall] = useState(0);
  const [actionHistory, setActionHistory] = useState<PlayerAction[]>([]);
  const [shownCards, setShownCards] = useState<Record<number, string>>({});
  const [aiResult, setAiResult] = useState<AIAnalysis | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [geminiText, setGeminiText] = useState<string | null>(null);
  const [geminiLoading, setGeminiLoading] = useState(false);
  const [reviewId, setReviewId] = useState<string | null>(null); // main rouverte depuis l'historique
  const liveSeat = useRef<TableSeat | null>(null); // table en cours, mise de côté pendant qu'on revoit une main
  const liveAbsent = useRef<boolean[] | null>(null); // ses joueurs absents (D65)
  const [dockH, setDockH] = useState(0); // hauteur du panneau de décision (réglable), pour la marge en bas de page
  const [decisionOpen, setDecisionOpen] = useState<boolean>(() => {
    try { return localStorage.getItem("ace.decisionOpen") !== "0"; } catch { return true; }
  });
  const [advanced, setAdvanced] = useState<boolean>(() => {
    try { return localStorage.getItem("ace.advanced") === "1"; } catch { return false; }
  });

  const userLabel = userIdx >= 0 && dealerIdx >= 0 ? seatLabel(userIdx, dealerIdx, tableSize, absentSeats) : "";
  const position = userLabel ? labelToPosition(userLabel) : "BTN";
  // Active opponents = seats not folded, excluding the user
  const activeSeats = folded.reduce((n, f) => n + (f ? 0 : 1), 0);
  const opponents = Math.max(
    0,
    activeSeats - (userIdx >= 0 && !folded[userIdx] ? 1 : 0),
  );
  // Heads-up (2 players): BTN posts SB, the other seat is BB
  const { sbIdx, bbIdx } = blindSeats(tableSize, dealerIdx, absentSeats);
  // position simple d'un siège pour la bibliothèque ("" pour un absent ou sans bouton)
  const posOfSeat = (i: number) => { const l = seatLabel(i, dealerIdx, tableSize, absentSeats); return l ? labelToPosition(l) : ""; };

  const board = useMemo(() => {
    const b = [...flop];
    if (turn) b.push(turn);
    if (river) b.push(river);
    return b;
  }, [flop, turn, river]);

  const selected = [...hole, ...board];

  const currentStreet: Street = useMemo(() => {
    if (board.length === 0) return "Preflop";
    if (board.length === 3) return "Flop";
    if (board.length === 4) return "Turn";
    if (board.length === 5) return "River";
    return "Preflop";
  }, [board.length]);

  // === Action tracking (per current street) ===
  const streetActions = useMemo(
    () => actionHistory.filter(a => a.street === currentStreet),
    [actionHistory, currentStreet],
  );
  // tapis suivis (cash, table en cours) : tapis de départ de chaque siège, ce qu'il lui reste, tapis effectif pour les conseils
  const tracked = analyzerMode === "cash" && !reviewId && userIdx >= 0 && seatStacks.length === tableSize;
  const heroStart = tracked ? seatStacks[userIdx] : stack;
  // entre deux mains (rien de saisi) : la recave est possible ; la recave automatique remonte ton tapis à 100 bb
  const betweenHands = tracked && actionHistory.length === 0;
  useEffect(() => {
    if (betweenHands && autoRebuy && seatStacks[userIdx] < 100) setSeatStacks(s => rebuy(s, userIdx));
  }, [betweenHands, autoRebuy, seatStacks, userIdx]);
  // la main en cours, rejouée par le moteur de règles commun (docs/DECISIONS.md D1) : tapis restants, pots, règlement
  const liveHand = useMemo<LiveHand>(() => ({
    tableSize, dealerIdx, userIdx, stacks: seatStacks, hole, board, actions: actionHistory, folded, shown: shownCards, absent: absentSeats,
  }), [tableSize, dealerIdx, userIdx, seatStacks, hole, board, actionHistory, folded, shownCards, absentSeats]);
  const seatRemaining = useMemo(
    () => (tracked ? replayLive(liveHand).state.seats.map(s => Math.round(s.remainingBB * 10) / 10) : undefined),
    [tracked, liveHand],
  );
  // pot, à payer, tapis effectif : calcul commun à la page et au banc de test (lib/siteView.ts)
  const view = useMemo(() => siteView({ live: liveHand, tracked, stack, potTyped: pot, callTyped: call }), [liveHand, tracked, stack, pot, call]);
  const { potFromActions, potOpts, potState, effStack, currentBet, stakes, tablePot, dynamicPot, userToCall, effLeft, facingBet, minRaiseTo } = view;
  // mises de la street et libellés : montants du moteur de règles, plafonnés au tapis de chacun (audit, bug 2)
  const streetContribs = useMemo(
    () => Array.from({ length: tableSize }, (_, i) => view.seatStreet?.[i] ?? potState.contribs[i] ?? 0),
    [view.seatStreet, potState, tableSize],
  );
  const lastActions = useMemo(() => tableLabels(streetActions, { street: currentStreet, seatStreet: view.seatStreet }).slice(0, tableSize), [streetActions, currentStreet, view.seatStreet, tableSize]);
  const defaultRaise = Math.max(currentBet * 3, currentBet + 2, Math.round(tablePot * 0.66));

  const engineBase = useMemo<EngineResult | null>(() => {
    if (hole.length < 2) return null;
    const all = [...hole, ...board];
    const ev = evaluateBest(all);
    const draws = detectDraws(hole, board);
    const texture = classifyTexture(board);
    const ra = rangeAdvantage(position, board);
    const po = potOdds(userToCall, dynamicPot);
    const adjScore = adjustedScore({ baseScore: ev.score, outs: draws.outs, texture, position });

    // Range inference from action history
    const liveOpponentSeats: number[] = [];
    if (dealerIdx >= 0) {
      for (let i = 0; i < tableSize; i++) {
        if (i === userIdx) continue;
        if (!folded[i]) liveOpponentSeats.push(i);
      }
    }
    const positionsMap: Record<number, string> = {};
    if (dealerIdx >= 0) {
      for (let i = 0; i < tableSize; i++) positionsMap[i] = seatLabel(i, dealerIdx, tableSize, absentSeats);
    }
    const rangeReadout = inferRanges({
      actions: actionHistory,
      liveOpponentSeats,
      positions: positionsMap,
      pot: potOpts,
    });
    const rangeMods = rangeModifiers(rangeReadout);

    // ===== Équité : contre les ranges adverses déduites des actions (aussi avant le flop), sinon contre une main au
    // hasard avant le flop, sinon règle des outs (lib/baseEquity.ts)
    const { equityPct, vsRange: hvr } = baseEquity(hole, board, draws.outs, rangeReadout.opponents);

    // Apply range strength delta to effective adjScore for decision making
    const effAdjScore = Math.max(0, adjScore + rangeMods.strengthDelta);
    // Prefer the range-relative equity when available — it's contextual, not absolute.
    const effEquityPct = hvr
      ? hvr.equity_percentage
      : Math.max(0, Math.min(100, equityPct + rangeMods.aggressionDelta * 5));

    // Detect "facing a raise": hero has already bet/raised this street AND there is now a higher bet to call
    const heroBetThisStreet = userIdx >= 0 && streetActions.some(
      a => a.seatIdx === userIdx && (a.type === "Bet" || a.type === "Raise"),
    );
    const facingRaise = heroBetThisStreet && userToCall > 0;
    const betSizePct = facingBet && dynamicPot > 0 ? (userToCall / dynamicPot) * 100 : 0;

    let handClass = classifyHandStrength({
      baseScore: ev.score,
      category: ev.category,
      outs: draws.outs,
      drawType: draws.drawType,
      equityPct: effEquityPct,
      texture,
      opponents,
      position,
      street: currentStreet,
      facingAggression: facingBet || facingRaise,
      betSizePct,
    });

    // OVERRIDE absolute classification with range-relative verdict when available.
    // This eliminates false "weak hand" bias when hero crushes opponents' actual ranges.
    if (hvr && board.length >= 3) {
      const map: Record<string, "Strong" | "Medium" | "Weak"> = {
        "Strong vs Range": "Strong",
        "Medium vs Range": "Medium",
        "Weak vs Range": "Weak",
      };
      const rangeCat = map[hvr.hand_vs_range_strength];
      // Draws keep their Draw label (equity is realized later).
      if (handClass.hand_category !== "Draw") {
        handClass = {
          hand_category: rangeCat,
          confidence_level: hvr.confidence_level,
          reason: `vs opp range: ${hvr.detail}`,
        };
      }
    }

    const decision = decide({
      baseScore: ev.score,
      adjScore: effAdjScore,
      outs: draws.outs,
      equityPct: effEquityPct,
      potOddsPct: po ? po.reqEquity : null,
      boardLen: board.length,
      facingRaise,
      betSizePct,
      street: currentStreet,
      texture,
      opponents,
      position,
      handClass,
    });
    const sizing = recommendSizing({
      street: currentStreet,
      baseScore: ev.score,
      adjScore: effAdjScore,
      outs: draws.outs,
      equityPct: effEquityPct,
      texture,
      position,
      pot: dynamicPot,
      call: userToCall,
      opponents,
      action: decision.action,
      rangeMods,
    });
    return {
      category: ev.category, score: ev.score,
      adjScore,
      drawType: draws.drawType, outs: draws.outs,
      equityPct: hvr ? hvr.equity_percentage : equityPct,
      texture, heroRA: ra.hero, villainRA: ra.villain,
      potOdds: po?.odds ?? null, reqEquity: po?.reqEquity ?? null,
      suggestedAction: decision.action,
      decisionReason: decision.reason + ` ${rangeMods.reason}`,
      sizing,
      rangeReadout,
      handClass,
    } as EngineResult;
  }, [hole, board, position, dynamicPot, userToCall, currentStreet, opponents, actionHistory, dealerIdx, userIdx, tableSize, folded, potOpts, facingBet]);

  // Nœud vide de la bibliothèque préflop (problème 2) : étiquette « conseil indicatif » ; pour un call terminal en
  // tête-à-tête, l'équité affichée et la décision viennent de la même range de tapis et des mêmes montants (EV du call).
  const [libTick, setLibTick] = useState(0);
  useEffect(() => {
    const on = () => setLibTick(t => t + 1);
    window.addEventListener("ace:myRanges", on);
    return () => window.removeEventListener("ace:myRanges", on);
  }, []);
  const emptyNode = useMemo(() => {
    if (currentStreet !== "Preflop" || hole.length < 2 || analyzerMode !== "cash" || dealerIdx < 0 || userIdx < 0) return null;
    return emptyNodeAdvice({
      game: getSolverBaseGame(), seatPos: Array.from({ length: tableSize }, (_, i) => posOfSeat(i)),
      heroSeat: userIdx, actions: actionHistory, stackBB: effStack, hand: handKey(hole),
      potBB: dynamicPot, toCallBB: userToCall, heroStackBB: effLeft, rake: CASH_RAKE,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentStreet, hole, analyzerMode, dealerIdx, userIdx, tableSize, actionHistory, effStack, dynamicPot, userToCall, effLeft, libTick]);
  const engine = useMemo<EngineResult | null>(() => {
    if (!engineBase || !emptyNode || emptyNode.scope !== "call-terminal" || !emptyNode.action) return engineBase;
    return {
      ...engineBase,
      equityPct: 100 * emptyNode.equity!, reqEquity: 100 * emptyNode.required!, suggestedAction: emptyNode.action,
      decisionReason: `EV du call contre la range de tapis de ${emptyNode.shover} : ${emptyNode.ev!.toFixed(1)} bb.`,
    };
  }, [engineBase, emptyNode]);

  // === Moteur d'exploits : adversaire de la main + ligne jouée ===
  useSolverBase(effStack);
  const [solverPreflop, setSolverPreflop] = useState<SolverPreflop | null>(null);
  // l'analyse cash n'utilise que les tables cash (le tournoi a son propre espace)
  const solverFormat = "cash" as const;
  const cashCover = cashCoverage(effStack);
  const exploitSettings = useExploitSettings();
  const { players: playerFiles, seats: seatPlayers, table: tablePlayers } = usePlayers();
  const exploit = useMemo(() => {
    // adversaire auto : joueur associé au dernier siège qui a misé ou relancé
    let autoSeat = -1;
    for (let i = actionHistory.length - 1; i >= 0; i--) {
      const a = actionHistory[i];
      if (a.seatIdx !== userIdx && (a.type === "Bet" || a.type === "Raise") && seatPlayers[a.seatIdx]) { autoSeat = a.seatIdx; break; }
    }
    if (autoSeat < 0) {
      const s = Object.keys(seatPlayers).map(Number).find(i => i !== userIdx && !folded[i]);
      if (s !== undefined) autoSeat = s;
    }
    const autoId = autoSeat >= 0 ? seatPlayers[autoSeat] : "";
    const villainId = exploitSettings.villainId && playerFiles[exploitSettings.villainId] ? exploitSettings.villainId : autoId;
    const villainFile = villainId ? playerFiles[villainId] : undefined;
    const villainSeat = villainId ? Number(Object.keys(seatPlayers).find(k => seatPlayers[+k] === villainId) ?? -1) : -1;
    const { line, heroIsPfr, checkedToHero } = deriveLine(actionHistory, villainSeat, userIdx, potOpts);
    const heroPos = position;
    const villainPos = villainSeat >= 0 && dealerIdx >= 0 ? posOfSeat(villainSeat) : "";
    const heroInPosition = villainPos ? !actsFirstPostflop(heroPos, villainPos) : ["BTN", "CO"].includes(heroPos);
    const cat = engine?.handClass?.hand_category;
    const score = engine?.score ?? 0;
    const pairedBoard = new Set(board.map(c => c[0])).size < board.length;
    const heroStrength: HeroStrength = score >= 130 || (score >= 90 && cat === "Strong" && !pairedBoard) ? "nuts"
      : cat === "Strong" ? "strong" : cat === "Draw" ? "draw" : cat === "Medium" ? "medium" : "weak";
    // adversaires réellement dans le coup : ceux qui ont mis de l'argent (ou checké) préflop sans se coucher
    const inHand = new Set(actionHistory.filter(a => a.street === "Preflop" && a.type !== "Fold" && a.seatIdx !== userIdx).map(a => a.seatIdx));
    actionHistory.filter(a => a.type === "Fold").forEach(a => inHand.delete(a.seatIdx));
    const realOpponents = currentStreet !== "Preflop" && inHand.size > 0 ? inHand.size : Math.max(1, opponents);
    // D76 : avant le flop, un régulier (fiche de « Ma table ») reste-t-il à parler derrière toi ?
    const labels = Array.from({ length: tableSize }, (_, i) => (dealerIdx >= 0 ? seatLabel(i, dealerIdx, tableSize, absentSeats) : ""));
    const regBehind = currentStreet === "Preflop"
      ? regularBehind(playersBehindPreflop({ labels, userIdx, actions: actionHistory, folded }), seatPlayers, playerFiles)
      : false;
    const res = runExploits({
      street: currentStreet,
      board,
      heroIsPfr,
      heroInPosition,
      opponentsInHand: realOpponents,
      heroStrength,
      checkedToHero: checkedToHero(currentStreet),
      staticBoard: board.length >= 3 ? !analyzeBoard(board).dynamic : undefined,
      villain: villainFile ? { name: villainFile.name, counters: villainFile.counters, shown: villainFile.shown } : undefined,
      line,
      // tapis restant / pot (D69 : « pot, pot, tapis »)
      spr: currentStreet !== "Preflop" && dynamicPot > 0 && effLeft > 0 ? effLeft / dynamicPot : undefined,
      hole, regBehind, isBB: heroPos === "BB",
    });
    // D70 : action et taille conseillées contre lui (encadré « Contre »)
    const planInput = villainFile ? {
      street: currentStreet, heroStrength, heroInPosition, heroIsPfr, isBB: heroPos === "BB",
      pot: dynamicPot, toCall: userToCall, stackLeft: effLeft, line, counters: villainFile.counters, shown: villainFile.shown,
      hole, regBehind,
    } : null;
    const plan = planInput ? exploitPlan(planInput) : null;
    return { ...res, plan, planInput, heroStrength, realOpponents, villainSeat, villainFile, villainId: exploitSettings.villainId, resolvedId: villainId, autoName: autoId ? playerFiles[autoId]?.name : undefined };
  }, [actionHistory, userIdx, seatPlayers, playerFiles, exploitSettings.villainId, folded, potOpts, position, dealerIdx, tableSize, engine, board, currentStreet, opponents, dynamicPot, effLeft, userToCall, hole, absentSeats]);

  // === Conseiller de mises après le flop + entrée du solveur de fin de main (décision synthétique) ===
  // ce qui ne dépend pas du moment de la main (réutilisé pour rejouer tes décisions passées, D47)
  const pfFixed = useMemo<PageFixed>(() => ({
    positions: Array.from({ length: tableSize }, (_, i) => (dealerIdx >= 0 ? posOfSeat(i) : "")),
    tableSize, userIdx, position, exploit, exploitMode: !!exploitSettings.mode, folded, analyzerMode,
  }), [tableSize, dealerIdx, userIdx, position, exploit, exploitSettings.mode, folded, analyzerMode]);
  const pfInput = useMemo(() => ({
    ...pfFixed, currentStreet, hole, board, actionHistory, dynamicPot, userToCall, effStack, effLeft, stakes, currentBet, minRaiseTo, potState, potOpts, liveHand,
  }), [pfFixed, currentStreet, hole, board, actionHistory, dynamicPot, userToCall, effStack, effLeft, stakes, currentBet, minRaiseTo, potState, potOpts, liveHand]);
  // la range de départ et tes décisions passées ne dépendent pas de ta vraie range : calcul de base, sans le solveur
  const postflopBase = useMemo(() => postflopContext({ ...pfInput, skipEndgame: true }), [pfInput]);
  // ta vraie range : tes décisions passées de la main rejouées avec le conseil ou le solveur (D47, étapes 3b-3c)
  const pastNodes = useMemo(
    () => (postflopBase && hole.length === 2 ? pastHeroNodes(liveHand, pfFixed, { tracked, stack, potTyped: pot, callTyped: call }) : null),
    [postflopBase, hole, liveHand, pfFixed, tracked, stack, pot, call],
  );
  const selfKey = useMemo(() => (postflopBase && pastNodes?.length
    ? JSON.stringify([hole, board, actionHistory.map(a => [a.seatIdx, a.street, a.type, a.amountBB]), postflopBase.heroStart.length, postflopBase.heroStart[0]?.cards, pfFixed.exploitMode, pfFixed.analyzerMode])
    : ""), [postflopBase, pastNodes, hole, board, actionHistory, pfFixed]);
  // range de départ : celle de ta première décision du flop (pas celle du board en cours)
  const selfFrom = useMemo(() => (pastNodes?.length ? selfStart(pastNodes) : null), [pastNodes]);
  const selfRange = useSelfRange(selfFrom, pastNodes, selfKey, currentStreet);
  const selfDone = selfRange.status === "done" && !!selfRange.result;
  // le conseil et le solveur avec ta vraie range ; le solveur attend qu'elle soit prête (pas de calcul en double)
  const postflopCtx = useMemo(() => postflopContext({
    ...pfInput,
    heroRangeOverride: selfDone ? selfRange.result!.range : null,
    heroRangeStreetStart: selfDone ? selfRange.result!.streetStart : null,
    skipEndgame: !!pastNodes?.length && !selfDone,
    skipReason: pastNodes?.length && !selfDone ? "ATTENTE_VRAIE_RANGE" : null,
  }), [pfInput, selfDone, selfRange.result, pastNodes]);
  const postflopAdvice = postflopCtx?.advice ?? null;
  // D73 : ligne « Bloqueurs » (bluff envisagé à la turn ou à la river, coup à deux) ; l'action ne change pas
  // D74 : face à sa mise à la river, « Bloqueurs pour payer »
  const blockers = useMemo(() => {
    const common = { street: currentStreet, heroStrength: exploit.heroStrength, opponents: exploit.realOpponents, toCall: userToCall, hole, board,
      villain: postflopCtx?.blockerRange };
    if (userToCall > 0) return callBlockerAdvice(common);
    // D75 : main à value (moyenne et mieux) → taille de value ; sinon → bloqueurs pour bluffer (D73)
    if (exploit.heroStrength === "medium" || exploit.heroStrength === "strong" || exploit.heroStrength === "nuts") return valueSizeAdvice({ ...common, pot: dynamicPot,
      payer: exploit.villainFile ? isPayer(exploit.villainFile.counters, exploit.villainFile.shown) : false });
    return blockerAdvice({ ...common, betPct: PLAN_SIZES.bluff * 100,
      villainCallsTooMuch: exploit.villainFile ? effectiveFamily(exploit.villainFile.counters) === "recPassif" : false });
  }, [currentStreet, exploit, userToCall, hole, board, postflopCtx, dynamicPot]);
  // D79 : à la river, « Action contre lui » prend la taille calculée contre sa range (main forte, ou moyenne contre un payeur)
  const exploitPlanShown = useMemo(() => {
    const pi = exploit.planInput;
    if (!pi || currentStreet !== "River" || userToCall > 0 || !postflopCtx?.blockerRange?.length) return exploit.plan;
    // main forte ou très forte : toujours ; main moyenne : seulement contre un payeur (sinon value fine 25 %, D69)
    const payer = isPayer(pi.counters, pi.shown);
    const s = exploit.heroStrength;
    if (!(s === "strong" || s === "nuts" || (s === "medium" && payer))) return exploit.plan;
    const vs = valueSizing({ hero: hole, board, villain: postflopCtx.blockerRange, pot: dynamicPot, payer });
    return vs ? exploitPlan({ ...pi, riverValuePct: vs.best ? vs.best.pct : null }) : exploit.plan;
  }, [exploit, currentStreet, userToCall, postflopCtx, hole, board, dynamicPot]);
  // bibliothèque de flops (D66) : stratégie précalculée au flop pour BTN ou CO contre BB, 100 bb
  const flopLib = useFlopLib({ street: currentStreet, analyzerMode, positions: pfFixed.positions, userIdx, steps: potState.steps, board, hole, effStack });
  const selfRangeNote = selfRange.status === "running"
    ? `ta range est en calcul (${Math.round(selfRange.progress * 100)} %)`
    : selfRange.status === "done" && selfRange.result
      ? `ta range : ${selfRange.result.nodes} décision${selfRange.result.nodes > 1 ? "s" : ""} passée${selfRange.result.nodes > 1 ? "s" : ""} rejouée${selfRange.result.nodes > 1 ? "s" : ""}${selfRange.result.solverNodes ? `, dont ${selfRange.result.solverNodes} avec le solveur` : ""} (${selfRange.result.range.length} mains)${selfRange.result.heroInRange ? "" : " · tu as joué autrement que le conseil : range approchée"}`
      : null;
  const endgameKey = useMemo(() => endgameKeyOf(postflopCtx?.endgame), [postflopCtx]);
  const endgame = useEndgameSolve(postflopCtx?.endgame ?? null, endgameKey);
  // S3a (D54) : premier calcul du solveur lancé tout de suite avec ta range des règles de ligne, sans attendre ta vraie
  // range ; gardé tant que le calcul principal (ta vraie range) n'a pas de résultat ; arrêté s'il n'a rien quand le
  // principal démarre (pas deux calculs lourds en même temps)
  const earlyCtx = useMemo(() => (pastNodes?.length ? postflopContext({ ...pfInput, skipEndgame: false }) : null), [pfInput, pastNodes]);
  const earlyHad = useRef(false);
  const earlyInput = pastNodes?.length && !endgame.result && (!selfDone || earlyHad.current) ? earlyCtx?.endgame ?? null : null;
  const earlyKey = useMemo(() => endgameKeyOf(earlyInput), [earlyInput]);
  const earlyEndgame = useEndgameSolve(earlyInput, earlyKey);
  earlyHad.current = !!earlyEndgame.result;
  // retient la stratégie du solveur pour toute ta range à ce nœud : rejouer cette décision plus tard (D47, étape 3c)
  useEffect(() => {
    if (endgame.status === "done" && endgame.result?.heroActions && (currentStreet === "Turn" || currentStreet === "River"))
      rememberSolver(nodeKey(currentStreet, board, actionHistory), endgame.result.heroActions);
  }, [endgame, currentStreet, board, actionHistory]);
  const multiwayJob = postflopCtx?.multiway ?? null;
  const multiwayKey = useMemo(() => (multiwayJob ? `${spotKey(multiwayJob.spec)}|${multiwayJob.node}|${multiwayJob.player}|${multiwayJob.hand}` : ""), [multiwayJob]);
  const multiway = useMultiwaySolve(multiwayJob, multiwayKey);
  // garde-fou : contre un récréatif (fiche), pas de bluff du solveur → conseil maison
  const endgameGuard = useMemo(() => {
    const vf = exploit.villainFile;
    if (endgame.status !== "done" || !endgame.result || hole.length < 2 || !vf) return null;
    const fam = effectiveFamily(vf.counters);
    if (!bluffGuard(endgame.result, fam, strengthAt(hole, board))) return null;
    return `Garde-fou : le solveur voulait bluffer, mais ${vf.name} est un ${FAMILY_LABEL[fam].toLowerCase()} qui paie trop pour qu'un bluff rapporte. Conseil maison à la place.`;
  }, [endgame, exploit.villainFile, hole, board]);

  // === Lacunes : conseils moins fiables que le solveur, notées par main dans ce navigateur (onglet « À calculer »)
  const [preflopMissing, setPreflopMissing] = useState<string | null>(null);
  const gapsNow = useMemo(() => gapsOf({
    street: currentStreet, hasHand: hole.length === 2 && userIdx >= 0 && dealerIdx >= 0, stackBB: effStack, depthOk: cashCover.ok,
    preflop: currentStreet === "Preflop" ? solverPreflop : null,
    preflopMissing: currentStreet === "Preflop" ? preflopMissing : null,
    postflop: currentStreet !== "Preflop" && !!postflopAdvice,
    multiway: !!postflopCtx?.endgameNote && !postflopCtx?.multiway, guard: !!endgameGuard,
    flopLib: flopLib ? { answered: !!flopLib.view, loading: flopLib.skip === "FLOP_CHARGEMENT", gap: flopLib.gap } : null,
  }), [currentStreet, hole, userIdx, dealerIdx, effStack, cashCover.ok, solverPreflop, preflopMissing, postflopAdvice, postflopCtx, endgameGuard, flopLib]);
  // lacunes des décisions de la main en cours : le conseil affiché juste avant chaque action du joueur
  const handGaps = useRef(new Map<string, Gap>());
  const gapsSeen = useRef<{ len: number; gaps: Gap[] }>({ len: 0, gaps: [] });
  useEffect(() => {
    const prev = gapsSeen.current;
    if (heroJustActed(prev.len, actionHistory, userIdx)) for (const g of prev.gaps) handGaps.current.set(g.key, g);
    gapsSeen.current = { len: actionHistory.length, gaps: gapsNow };
  }, [actionHistory, gapsNow, userIdx]);

  // Pseudo + profil court affichés au-dessus de chaque siège associé à une fiche
  const seatNames = useMemo(() => {
    const TONE: Record<Family, string> = {
      recPassif: "text-primary border-primary/50", recAgressif: "text-red-400 border-red-500/50",
      regCompetent: "text-emerald-300 border-emerald-500/40", regSerre: "text-sky-300 border-sky-500/40",
      regAgressif: "text-orange-300 border-orange-500/40", inconnu: "text-muted-foreground border-border",
    };
    return Array.from({ length: tableSize }, (_, i) => {
      const p = seatPlayers[i] ? playerFiles[seatPlayers[i]] : undefined;
      if (!p || i === userIdx) return undefined;
      const { provisional } = classify(p.counters);
      const fam = effectiveFamily(p.counters);
      const tags = hudTags(p.counters, p.shown);
      return { name: p.name, profile: `${FAMILY_SHORT[fam]}${provisional && fam !== "inconnu" ? "?" : ""} · ${p.counters.hands}${tags.length ? ` · ${tags.join(" ")}` : ""}`, tone: TONE[fam] };
    });
  }, [tableSize, seatPlayers, playerFiles, userIdx]);

  const polarization = useMemo(() => {
    if (!engine) return null;
    return assessPolarization({
      position,
      street: currentStreet,
      texture: engine.texture,
      handCategory: engine.handClass?.hand_category ?? "Medium",
      equityPct: engine.equityPct,
      heroRA: Number(engine.heroRA) || 50,
      villainRA: Number(engine.villainRA) || 50,
      opponents,
      heroIsAggressor: userIdx >= 0 && actionHistory.some(
        a => a.seatIdx === userIdx && (a.type === "Bet" || a.type === "Raise"),
      ),
      facingBet,
      betSizePctOfPot: facingBet && dynamicPot > 0 ? (userToCall / dynamicPot) * 100 : undefined,
    });
  }, [engine, position, currentStreet, opponents, userIdx, actionHistory, userToCall, dynamicPot, facingBet]);

  const removeCard = (card: string) => {
    if (hole.includes(card)) return setHole(hole.filter(c => c !== card));
    if (flop.includes(card)) {
      // removing a flop card invalidates turn/river
      setFlop(flop.filter(c => c !== card));
      setTurn(null); setRiver(null);
      return;
    }
    if (turn === card) { setTurn(null); setRiver(null); return; }
    if (river === card) { setRiver(null); return; }
  };

  const pickCard = (card: string) => {
    if (selected.includes(card)) return removeCard(card);

    if (pickMode === "hole") {
      if (hole.length >= 2) { toast.error(t("toast.holeFull")); return; }
      const next = [...hole, card];
      setHole(next);
      if (next.length === 2) setPickMode("flop");
      return;
    }
    if (pickMode === "flop") {
      if (flop.length >= 3) { toast.error(t("toast.flopFull")); return; }
      const next = [...flop, card];
      setFlop(next);
      if (next.length === 3) setPickMode("turn");
      return;
    }
    if (pickMode === "turn") {
      if (flop.length < 3) { toast.error(t("toast.completeFlop")); return; }
      if (turn) { toast.error(t("toast.turnSet")); return; }
      setTurn(card);
      setPickMode("river");
      return;
    }
    if (pickMode === "river") {
      if (!turn) { toast.error(t("toast.setTurn")); return; }
      if (river) { toast.error(t("toast.riverSet")); return; }
      setRiver(card);
    }
  };

  // Compte la main saisie dans les fiches des joueurs associés aux sièges.
  const recordHandForPlayers = () => {
    // ni ton siège, ni un joueur placé sur deux sièges (on ne saurait pas quelle main est la sienne)
    const seatMap = creditableSeats(getSeatPlayers(), userIdx);
    if (!actionHistory.length || !Object.keys(seatMap).length || dealerIdx < 0) return;
    const positions: Record<number, string> = {};
    for (let i = 0; i < tableSize; i++) positions[i] = seatLabel(i, dealerIdx, tableSize, absentSeats);
    const perSeat = countAnalyzedHand({
      actions: actionHistory,
      positions,
      boardCards: flop.length + (turn ? 1 : 0) + (river ? 1 : 0),
    });
    const players = loadPlayers();
    const deltas: Record<string, typeof perSeat[number]> = {};
    for (const [seat, d] of Object.entries(perSeat)) {
      const pid = seatMap[+seat];
      if (pid && players[pid] && +seat !== userIdx) deltas[pid] = d;
    }
    const n = Object.keys(deltas).length;
    if (n) {
      addStatsMany(deltas);
      toast.success(`Main comptée dans ${n} fiche${n > 1 ? "s" : ""} joueur.`);
    }
    // cartes montrées à l'abattage → enregistrées avec toute la ligne
    const board5 = [...flop, ...(turn ? [turn] : []), ...(river ? [river] : [])];
    let shownSaved = 0;
    for (const [seat, text] of Object.entries(shownCards)) {
      const cards = parseCards(text);
      const pid = seatMap[+seat];
      if (!cards || !pid || !players[pid] || cards.some(c => hole.includes(c) || board5.includes(c))) continue;
      addShownRecord(pid, buildShowdownRecord(cards, +seat, positions[+seat], actionHistory, board5, potOpts));
      shownSaved++;
    }
    if (shownSaved) toast.success(`Cartes montrées enregistrées dans ${shownSaved} fiche${shownSaved > 1 ? "s" : ""}.`);
  };

  /** Fin de main : enregistrée dans l'historique (cash, deux cartes entrées) et comptée dans les fiches joueurs.
   *  Une main rouverte depuis l'historique est mise à jour, et n'est pas comptée une seconde fois. */
  const finishHand = () => {
    if (analyzerMode === "cash") {
      const snap: HandSnapshot = { tableSize, dealerIdx, userIdx, hole, flop, turn, river, folded, stack: heroStart, pot, call, actions: actionHistory, shown: shownCards,
        ...(absentSeats.some(Boolean) ? { absent: absentSeats } : {}) };
      // D71 : une main sans aucune action saisie n'est pas gardée (rien à revoir ni à compter)
      const saved = worthSaving(snap) ? saveHand(snap, { replaceId: reviewId ?? undefined }) : null;
      if (saved && !reviewId) {
        const reminder = exportReminder(historyStatus().sinceExport);
        if (reminder) toast.info(reminder);
      }
      if (saved) {
        // main laissée au moment où le joueur devait agir : le conseil affiché compte aussi
        if (endsOnHeroDecision(actionHistory, userIdx)) for (const g of gapsNow) handGaps.current.set(g.key, g);
        recordGaps([...handGaps.current.values()], saved.id);
      }
    }
    handGaps.current = new Map();
    if (!reviewId) recordHandForPlayers();
    setReviewId(null);
  };

  /** Remet une main de l'historique dans l'analyseur (la main en cours est d'abord enregistrée). */
  const reviewHand = (h: SavedHand) => {
    if (!reviewId) {
      // la table en cours est mise de côté ; si une main y était entamée, la suivante aura le bouton avancé
      const cur: TableSeat = { size: tableSize, dealer: dealerIdx, user: userIdx };
      const started = hole.length > 0 || flop.length > 0 || actionHistory.length > 0;
      liveSeat.current = started ? nextHandSeat(cur, absentSeats) : cur;
      liveAbsent.current = absentSeats;
    }
    finishHand();
    setAppMode("analyzer"); setAnalyzerMode("cash");
    setTableSize(h.tableSize);
    setHole(h.hole); setFlop(h.flop); setTurn(h.turn); setRiver(h.river);
    setPickMode(h.river ? "river" : h.turn ? "river" : h.flop.length === 3 ? "turn" : "flop");
    setDealerIdx(h.dealerIdx); setUserIdx(h.userIdx);
    setSeatMode(h.dealerIdx >= 0 && h.userIdx >= 0 ? "action" : h.dealerIdx >= 0 ? "user" : "dealer");
    setFolded(h.folded.length === h.tableSize ? h.folded : Array(h.tableSize).fill(false));
    setAbsentSeats(h.absent?.length === h.tableSize ? h.absent : Array(h.tableSize).fill(false));
    setStack(h.stack); setPot(h.pot); setCall(h.call);
    setActionHistory(h.actions);
    setShownCards(h.shown ?? {});
    setAiResult(null); setAiError(null);
    setVoiceUndo([]);
    setReviewId(h.id);
    const SYM: Record<string, string> = { s: "♠", h: "♥", d: "♦", c: "♣" };
    toast.success(`Main ${h.hole.map(c => c[0] + (SYM[c[1]] ?? c[1])).join(" ")}${h.hero ? ` (${h.hero})` : ""} rechargée depuis l'historique.`);
  };

  /** Main suivante. À la même table, le bouton passe au siège suivant et tu gardes ta place ;
   *  `leaveTable` (« Nouvelle table ») efface le bouton et ta place. */
  /** Libellé d'un siège : numéro comme sur Betclic, position, pseudo. */
  const stackLabel = (i: number) => [
    i === userIdx ? `Toi (siège ${seatNumber(i, userIdx, tableSize)})` : `Siège ${seatNumber(i, userIdx, tableSize)}`,
    dealerIdx >= 0 ? seatLabel(i, dealerIdx, tableSize, absentSeats) : "",
    i !== userIdx ? seatNames[i]?.name ?? "" : "",
  ].filter(Boolean).join(" · ");

  const startHand = (leaveTable: boolean, settled = false) => {
    // tapis suivis : on règle la main avant de passer à la suivante (on demande le gagnant s'il ne se devine pas)
    if (!settled && !leaveTable && tracked && actionHistory.length > 0) {
      const r = settleLive(liveHand, { rake: CASH_RAKE });
      if (r.kind === "ask") { setPendingSettle({ pots: r.pots, leaveTable }); return; }
      if (r.kind === "settled") setSeatStacks(r.stacksAfter);
      else toast.info(r.kind === "incomplete"
        ? "Main pas finie : tapis inchangés. Corrige-les dans « Tapis des joueurs » si besoin."
        : "Actions impossibles dans cette main : tapis inchangés. Corrige-les dans « Tapis des joueurs » si besoin.");
    }
    if (leaveTable) { setSeatStacks(Array(tableSize).fill(100)); setAbsentSeats(Array(tableSize).fill(false)); }
    finishHand();
    setHole([]); setFlop([]); setTurn(null); setRiver(null);
    setAiResult(null); setAiError(null);
    setPickMode("hole");
    const next: TableSeat = leaveTable
      ? { size: tableSize, dealer: -1, user: -1 }
      : reviewId
        ? liveSeat.current ?? { size: tableSize, dealer: -1, user: -1 }
        : nextHandSeat({ size: tableSize, dealer: dealerIdx, user: userIdx }, absentSeats);
    liveSeat.current = null;
    if (reviewId && !leaveTable) setAbsentSeats(liveAbsent.current?.length === next.size ? liveAbsent.current : Array(next.size).fill(false));
    liveAbsent.current = null;
    setTableSize(next.size); setDealerIdx(next.dealer); setUserIdx(next.user);
    setSeatMode(next.dealer < 0 ? "dealer" : next.user < 0 ? "user" : "action");
    setFolded(Array(next.size).fill(false));
    setStack(100); setPot(10); setCall(0);
    setActionHistory([]);
    setShownCards({});
    setVoiceUndo([]);
    setTournamentResetKey(k => k + 1);
  };
  const reset = () => startHand(false);
  const newTable = () => startHand(true);

  // garde la table (bouton, ta place) pour la prochaine visite ; pas pendant qu'on revoit une main de l'historique
  useEffect(() => {
    if (!reviewId) saveSeat(dealerIdx >= 0 ? { size: tableSize, dealer: dealerIdx, user: userIdx } : null);
  }, [tableSize, dealerIdx, userIdx, reviewId]);

  const handleSeatClick = (i: number) => {
    if (seatMode === "absent") {
      if (i === userIdx) { toast.error("Tu ne peux pas te mettre absent : choisis un autre siège."); return; }
      const next = absentSeats.map((a, k) => (k === i ? !a : a));
      if (next.filter(a => !a).length < 2) { toast.error("Il faut au moins deux joueurs présents."); return; }
      setAbsentSeats(next);
      return;
    }
    if (seatMode === "fold") {
      setFolded(prev => {
        const next = [...prev];
        next[i] = !next[i];
        return next;
      });
      return;
    }
    if (seatMode === "action") return; // handled by ActionMenu inside table
    if (seatMode === "dealer") {
      setDealerIdx(i);
      setSeatMode("user");
    } else {
      setUserIdx(i);
    }
  };

  const handlePlayerAction = (seatIdx: number, type: ActionType, amountBB: number) => {
    // toute saisie passe par le moteur de règles avant d'être enregistrée (audit, bug 1)
    const g = guardAction(liveHand, { seatIdx, street: currentStreet, type, amountBB });
    if (!g.ok) { toast.error(g.reason); return; }
    if (g.note) toast.message(g.note);
    setActionHistory(prev => [...prev, g.action]);
    if (type === "Fold") {
      setFolded(prev => {
        const next = [...prev];
        next[seatIdx] = true;
        return next;
      });
    }
  };

  // === Saisie vocale : ce qui est compris s'ajoute à la main ; « annule » revient à l'état d'avant la dictée ===
  type VoiceSnap = { actionHistory: PlayerAction[]; folded: boolean[]; hole: string[]; flop: string[]; turn: string | null; river: string | null; pickMode: PickMode };
  const [voiceUndo, setVoiceUndo] = useState<VoiceSnap[]>([]);
  const voiceTable: VoiceTable = {
    size: tableSize, dealerIdx, userIdx, actions: actionHistory, board, hole, folded, absent: absentSeats, stack, stacks: tracked ? seatStacks : undefined,
    blinds: potFromActions && dealerIdx >= 0, startPot: potOpts.startPot ?? 0,
  };
  const applyVoice = (r: VoiceResult) => {
    setVoiceUndo(u => [...u, { actionHistory, folded, hole, flop, turn, river, pickMode }].slice(-20));
    // chaque action dictée passe par le même contrôle que la table ; une action refusée n'est pas enregistrée
    const kept: PlayerAction[] = [];
    for (const a of r.actions) {
      const g = guardAction({ ...liveHand, actions: [...actionHistory, ...kept] }, a);
      if (g.ok) { kept.push(g.action); if (g.note) toast.message(`Dictée : ${g.note}`); }
      else toast.error(`Dictée : ${g.reason}`);
    }
    if (kept.length) {
      setActionHistory(prev => [...prev, ...kept]);
      setFolded(prev => prev.map((f, i) => f || kept.some(a => a.seatIdx === i && a.type === "Fold")));
    }
    const nextHole = r.hole ?? hole;
    const nextBoard = r.board ?? board;
    if (r.hole) setHole(r.hole);
    if (r.board) { setFlop(r.board.slice(0, 3)); setTurn(r.board[3] ?? null); setRiver(r.board[4] ?? null); }
    if (r.hole || r.board) {
      setPickMode(nextHole.length < 2 ? "hole" : nextBoard.length < 3 ? "flop" : nextBoard.length < 4 ? "turn" : "river");
    }
  };
  const undoVoice = () => {
    const snap = voiceUndo[voiceUndo.length - 1];
    if (!snap) return;
    setVoiceUndo(u => u.slice(0, -1));
    setActionHistory(snap.actionHistory); setFolded(snap.folded); setHole(snap.hole);
    setFlop(snap.flop); setTurn(snap.turn); setRiver(snap.river); setPickMode(snap.pickMode);
  };

  const handleSizeChange = (s: TableSize) => {
    setTableSize(s);
    setSeatStacks(Array(s).fill(100));
    setAbsentSeats(Array(s).fill(false));
    setDealerIdx(-1); setUserIdx(-1); setSeatMode("dealer");
    setFolded(Array(s).fill(false));
    setActionHistory([]);
    setVoiceUndo([]);
  };

  const runAI = async () => {
    if (!engine) { toast.error(t("toast.pickHole")); return; }
    setAiLoading(true); setAiError(null); setAiResult(null);
    try {
      // Local deterministic analysis — no external AI required.
      const action = engine.suggestedAction || "Check";
      const sizing = engine.sizing;
      const rr = engine.rangeReadout;
      const ip = ["BTN", "CO", "HJ"].includes(position);
      const explanation = buildExplanation({
        engine, street: currentStreet, position, opponents,
        userToCall, pot: dynamicPot, lang,
      });
      const reasoning = explanation.fullText;
      const sizingLine = sizing
        ? `${t(`act.${sizing.heroAction}`) || sizing.heroAction} ${sizing.amountBB} BB (${sizing.pctMin}–${sizing.pctMax}% ${t("engine.ofPot")}) — ${sizing.intent}. ${sizing.explanation}`
        : t("local.noBet");
      const rangeLine = rr && rr.opponents.length
        ? t("local.oppRange", { s: rr.aggregateStrength, type: rr.dominantRangeType, bf: Math.round(rr.aggregateBluffFreq * 100) })
        : t("local.noOpp");
      const flushDrawOnBoard = /([shdc]).*\1.*\1/.test(board.join(""));
      const boardVals = board.map(c => "23456789TJQKA".indexOf(c[0]) + 2).sort((a, b) => a - b);
      let straightDrawOnBoard = false;
      for (let i = 0; i + 1 < boardVals.length; i++) {
        if (boardVals[i + 1] - boardVals[i] <= 2) { straightDrawOnBoard = true; break; }
      }
      const conditional = buildConditionalLines({
        engine, street: currentStreet, position, opponents,
        userToCall, pot: dynamicPot, lang,
        flushDrawOnBoard, straightDrawOnBoard,
      });

      const analysis: AIAnalysis = {
        decision_explanation: {
          action: (["Raise", "Call", "Check", "Fold"].includes(action) ? action : "Check") as string,
          reasoning: `${reasoning} ${sizingLine}`.trim(),
          confidence: Math.max(0.5, Math.min(0.95, (engine.adjScore || 50) / 100)),
        },
        street_strategy: {
          current_street_plan: `${currentStreet}: ${sizingLine}`,
          turn_plan: currentStreet === "Preflop" || currentStreet === "Flop"
            ? (engine.adjScore >= 65 ? t("local.turnContinue") : engine.outs >= 8 ? t("local.turnBarrel") : t("local.turnControl"))
            : t("local.recap"),
          river_plan: currentStreet === "River"
            ? t("local.riverFinal")
            : (engine.adjScore >= 70 ? t("local.riverValue") : engine.adjScore <= 35 ? t("local.riverGiveup") : t("local.riverCatch")),
        },
        conditional_lines: conditional,
        range_thinking: {
          what_you_represent: `${ip ? "IP" : "OOP"} ${userLabel || position}: ${Number(engine.heroRA) >= 55 ? t("local.repAdv") : t("local.repCap")}.`,
          what_opponent_represents: rangeLine,
        },
        key_concepts: [
          t("local.kc.equity"),
          t("local.kc.range", { h: engine.heroRA, v: engine.villainRA }),
          t("local.kc.texture", { t: t(`texture.${engine.texture}`) }),
          opponents >= 2 ? t("local.kc.multi") : t("local.kc.hu"),
        ],
        mistakes_to_avoid: [
          engine.adjScore <= 35 ? t("local.av.bluff") : t("local.av.slow"),
          sizing?.facingBet && (engine.potOdds && engine.reqEquity && engine.equityPct < engine.reqEquity)
            ? t("local.av.callPrice")
            : t("local.av.sizeOut"),
          t("local.av.position"),
        ],
      };
      setAiResult(analysis);
    } catch (e: any) {
      const msg = e?.message || "Local analysis failed";
      setAiError(msg);
      toast.error(msg);
    } finally {
      setAiLoading(false);
    }
  };

  const explainWithGemini = async () => {
    if (!engine) { toast.error(t("toast.pickHole")); return; }
    setGeminiLoading(true); setGeminiText(null);
    try {
      const ctx: string[] = [];
      if (engine.equityPct && engine.reqEquity) {
        ctx.push(engine.equityPct >= engine.reqEquity
          ? (lang === "fr" ? "équité supérieure à la cote du pot" : "equity exceeds pot odds")
          : (lang === "fr" ? "équité inférieure à la cote du pot" : "equity below pot odds"));
      }
      if (engine.drawType && engine.drawType !== "None") ctx.push(engine.drawType);
      if (engine.texture) ctx.push(`${engine.texture} board`);
      if (opponents >= 2) ctx.push(lang === "fr" ? "pot multiway" : "multiway pot");
      if (engine.sizing?.facingBet) ctx.push(lang === "fr" ? "face à une mise" : "facing a bet");
      const lastAggressive = [...actionHistory].reverse().find(a => a.type === "Bet" || a.type === "Raise");
      if (lastAggressive) ctx.push(`${lang === "fr" ? "adversaire" : "opponent"} ${lastAggressive.type.toLowerCase()} ${lastAggressive.amountBB}bb`);

      const local = lang === "fr"
        ? `Décision: ${engine.suggestedAction}. Main: ${engine.category ?? "?"} (score ajusté ${engine.adjScore}). Équité ${engine.equityPct}%${engine.reqEquity ? ` vs cote requise ${engine.reqEquity}%` : ""}. Position ${position} en ${currentStreet}, ${opponents + 1} joueurs actifs. ${ctx.length ? `Contexte: ${ctx.join(", ")}.` : ""}`
        : `Decision: ${engine.suggestedAction}. Hand: ${engine.category ?? "?"} (adj. score ${engine.adjScore}). Equity ${engine.equityPct}%${engine.reqEquity ? ` vs required ${engine.reqEquity}%` : ""}. Position ${position} on ${currentStreet}, ${opponents + 1} active players. ${ctx.length ? `Context: ${ctx.join(", ")}.` : ""}`;
      setGeminiText(local);
    } catch (e: any) {
      toast.error(e?.message || "Local explanation error");
    } finally {
      setGeminiLoading(false);
    }
  };

  // solveur de fin de main (ou multiway) tel que la décision synthétique le lit
  const endgameView: EndgameView = multiwayJob
        ? {
          status: multiway.status === "done" ? "done" : multiway.status === "running" ? "running" : "idle",
          progress: 0, result: multiway.status === "done" ? multiway.result : null, guard: null,
          live: multiway.status === "running" ? (multiway.progress ? { pct: multiway.progress.nashConvPct, seconds: multiway.progress.ms / 1000 } : null) : undefined,
          note: [postflopCtx?.endgameNote, multiway.status === "rough" && multiway.result
            ? (multiway.why === "local"
              ? `Solveur multiway : la ligne jouée n'arrive presque jamais dans le jeu calculé, donc le solveur n'est pas fiable à ta décision (ta range y perdrait ${(multiway.result.localPct ?? 0).toFixed(1).replace(".", ",")} % du pot) : conseil maison.`
              : `Solveur multiway : précision insuffisante dans le temps donné (${multiway.result.exploitPct.toFixed(1).replace(".", ",")} % du pot) : conseil maison.`) : null,
          multiway.status === "error" ? "Solveur multiway : erreur de calcul, conseil maison affiché." : null].filter(Boolean).join(" ") || null,
          skip: multiway.status === "rough" ? "MULTIWAY_IMPRECIS" : multiway.status === "error" ? "ERREUR_CALCUL"
            : solverSkipOf({ contextSkip: postflopCtx?.endgameSkip, requested: true, status: multiway.status, hasResult: multiway.status === "done" }),
        }
        : pickEndgameView({ ...endgame, note: postflopCtx?.endgameNote ?? null, guard: endgameGuard,
          skip: solverSkipOf({ contextSkip: postflopCtx?.endgameSkip, requested: !!postflopCtx?.endgame, status: endgame.status, calcSkip: endgame.skip, hasResult: !!endgame.result }) },
        earlyInput ? { ...earlyEndgame, note: null } : null);
  // la décision synthétique, calculée une fois, et sa fiche commune : tous les panneaux lisent les mêmes action, taille,
  // équité et seuil (audit, bug 3, docs/DECISIONS.md D51)
  const verdict = verdictOf({ street: currentStreet, engine, polar: polarization, pot: dynamicPot, toCall: userToCall, stack: effLeft,
    solver: currentStreet === "Preflop" ? solverPreflop : null, postflop: postflopAdvice, endgame: endgameView,
    solverNote: cashCover.note, emptyNode: currentStreet === "Preflop" ? emptyNode : null, flopLib });
  const spot = verdict && !view.done ? spotSummary({ street: currentStreet, verdict, postflop: postflopAdvice, engine,
    emptyNode: currentStreet === "Preflop" ? emptyNode : null, pot: dynamicPot, toCall: userToCall, rake: analyzerMode === "cash" ? CASH_RAKE : null }) : null;

  // journal des décisions (S1) : moteur réel et code de non-déclenchement de chaque décision affichée
  const decisionKey = hole.length === 2 && dealerIdx >= 0 && userIdx >= 0
    ? JSON.stringify([hole, board, actionHistory.map(a => [a.seatIdx, a.street, a.type, a.amountBB])]) : "";
  useEffect(() => {
    if (!verdict || !decisionKey || view.done) return;
    recordDecision({ key: decisionKey, at: Date.now(), street: currentStreet, engine: verdict.engine, skip: verdict.skip, verb: verdict.verb, sizeLine: verdict.sizeLine,
      solver: verdict.solverInfo ? { iterations: verdict.solverInfo.iterations, exploitPct: verdict.solverInfo.exploitPct, ms: verdict.solverInfo.ms, partial: verdict.solverInfo.partial } : null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [decisionKey, verdict?.engine, verdict?.skip, verdict?.verb, verdict?.sizeLine, verdict?.solverInfo?.iterations, verdict?.solverInfo?.partial, view.done]);

  // décision synthétique : affichée à côté de la table (droite sur ordinateur, sous la table sur mobile)
  const decisionBox = (
    <DecisionVerdict
      street={currentStreet}
      engine={engine}
      done={view.done}
      polar={polarization}
      pot={dynamicPot}
      toCall={userToCall}
      stack={effLeft}
      solver={currentStreet === "Preflop" ? solverPreflop : null}
      postflop={postflopAdvice}
      endgame={endgameView}
      verdict={verdict}
      spot={spot}
      format={solverFormat}
      solverNote={cashCover.note}
      rake={analyzerMode === "cash" ? CASH_RAKE : null}
      emptyNode={currentStreet === "Preflop" ? emptyNode : null}
      rangeSource={postflopCtx ? [postflopCtx.rangeSource, selfRangeNote].filter(Boolean).join(" · ") : null}
      blockers={withSolverNote(blockers, !!verdict?.source?.startsWith("Solveur"))}
      exploit={{
        mode: exploitSettings.mode,
        items: exploit.items,
        adjust: exploit.adjust,
        plan: exploitPlanShown,
        familyLabel: exploit.villainFile ? FAMILY_LABEL[effectiveFamily(exploit.villainFile.counters)] : undefined,
        villainName: exploit.villainFile?.name,
        villainId: exploit.villainId,
        villainOptions: (tablePlayers.length ? tablePlayers : Object.keys(playerFiles)).map(id => playerFiles[id]).filter(Boolean),
        autoName: exploit.autoName,
      }}
    />
  );

  return (
    <div className="min-h-screen">
      <RangeExplorer />
      <header className="border-b border-border/40 backdrop-blur-md bg-background/40 sticky top-0 z-20">
        <div className="container py-4 flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-3">
            <div className="hidden sm:flex w-10 h-10 shrink-0 rounded-lg items-center justify-center" style={{ background: "var(--gradient-gold)" }}>
              <Spade className="w-5 h-5 text-primary-foreground" />
            </div>
            <div className="min-w-0">
              <h1 className="display text-lg sm:text-2xl gold-text leading-none whitespace-nowrap">{t("app.title")}</h1>
              <p className="hidden sm:block text-xs text-muted-foreground">{t("app.subtitle")}</p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <LanguageSelector />
            <HandHistory onReview={reviewHand} />
            {appMode === "analyzer" && (
              <Button variant="outline" size="sm" onClick={reset} className="gold-border">
                <RotateCcw className="w-4 h-4 sm:mr-2" /><span className="sr-only sm:not-sr-only">{t("btn.reset")}</span>
              </Button>
            )}
          </div>
        </div>
      </header>

      <div className="container pt-6">
        <Tabs value={appMode} onValueChange={(v) => setAppMode(v as "analyzer" | "training")}>
          <TabsList className="grid w-full max-w-md mx-auto grid-cols-2">
            <TabsTrigger value="analyzer">{t("mode.analyzer")}</TabsTrigger>
            <TabsTrigger value="training">{t("mode.training")}</TabsTrigger>
          </TabsList>

          <TabsContent value="analyzer">
            <div className="flex justify-center gap-2 pt-6">
              <Button
                variant={analyzerMode === "cash" ? "default" : "outline"}
                size="sm"
                onClick={() => setAnalyzerMode("cash")}
              >
                Cash Game
              </Button>
              <Button
                variant={analyzerMode === "tournament" ? "default" : "outline"}
                size="sm"
                onClick={() => setAnalyzerMode("tournament")}
              >
                Tournament
              </Button>
            </div>
            {analyzerMode === "tournament" ? (
              <main className="py-6 space-y-6">
                <TournamentPanel key={tournamentResetKey} />
                <MyTablePanel />
                <BountyKoPanel />
                <SolverSpotsPanel prefer="mtt" />
              </main>
            ) : (
            <main className="py-6 space-y-6">
              <SolverAdviceBox
                headless
                format={solverFormat}
                hole={hole}
                seatPos={Array.from({ length: tableSize }, (_, i) => (dealerIdx >= 0 ? posOfSeat(i) : ""))}
                heroSeat={userIdx}
                actions={actionHistory}
                stackBB={effStack}
                defaultFormat={solverFormat}
                onAdvice={setSolverPreflop}
                onMiss={setPreflopMissing}
              />
              <div className="grid lg:grid-cols-2 gap-8 items-start">
              <div className="space-y-6">
                <Card className="glass-panel p-3 sm:p-5">
                  <StreetSlots
                    hole={hole}
                    flop={flop}
                    turn={turn}
                    river={river}
                    pickMode={pickMode}
                    setPickMode={setPickMode}
                    onRemove={removeCard}
                    currentStreet={currentStreet}
                  />
                  <div className="pt-3 mt-3 lg:pt-5 lg:mt-5 border-t border-border/40">
                    <p className="text-xs uppercase tracking-wider text-muted-foreground mb-2">{t("section.deck")}</p>
                    <CardPicker selected={selected} hole={hole} board={board} onPick={pickCard} />
                  </div>
                </Card>
              </div>

              <div className="space-y-6 order-first lg:order-none">
                <Card className="glass-panel p-6">
                  <h2 className="display text-xl mb-4">{t("section.tableAndPosition")}</h2>
                  <PokerTable
                    size={tableSize}
                    dealerIdx={dealerIdx}
                    userIdx={userIdx}
                    mode={seatMode}
                    folded={folded}
                    streetContribs={streetContribs}
                    lastActions={lastActions}
                    currentBet={currentBet}
                    toCallBB={userToCall}
                    defaultRaise={defaultRaise}
                    onSeatClick={handleSeatClick}
                    onRebuy={betweenHands ? () => setSeatStacks(s => rebuy(s, userIdx)) : undefined}
                    onPlayerAction={handlePlayerAction}
                    onModeChange={setSeatMode}
                    onSizeChange={handleSizeChange}
                    seatNames={seatNames}
                    street={currentStreet}
                    potBB={tablePot}
                    stackBB={heroStart}
                    seatStacksBB={seatRemaining}
                    absent={absentSeats}
                    onStackChange={tracked ? (i, v) => setSeatStacks(s => setSeatRemaining(s, seatRemaining ?? s, i, v)) : undefined}
                    seatAllInTo={stakes?.allInTo}
                    minRaiseTo={minRaiseTo}
                    board={board}
                    hole={hole}
                    heroHand={hole.length === 2 && board.length >= 3 ? engine?.category : undefined}
                  />
                  <VoiceInput table={voiceTable} onApply={applyVoice} onUndo={undoVoice} canUndo={voiceUndo.length > 0}
                    onNewHand={reset} />
                  {(river || actionHistory.some(a => a.amountBB >= effStack * 0.9)) && dealerIdx >= 0 && (
                    <ShowdownPanel
                      seats={showdownSeats(actionHistory, folded, userIdx)
                        .map(i => ({ seat: i, label: seatLabel(i, dealerIdx, tableSize, absentSeats), name: seatPlayers[i] ? playerFiles[seatPlayers[i]]?.name : undefined }))}
                      values={shownCards}
                      onChange={(seat, text) => setShownCards(v => ({ ...v, [seat]: text }))}
                      hero={hole}
                      board={[...flop, ...(turn ? [turn] : []), ...(river ? [river] : [])]}
                    />
                  )}
                  {(dealerIdx >= 0 || seatNames.some(Boolean)) && (
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                      {dealerIdx >= 0 && !reviewId ? (
                        <p className="text-xs text-muted-foreground">Le bouton avance d'un siège à chaque nouvelle main.</p>
                      ) : <span />}
                      <div className="flex gap-1">
                        {dealerIdx >= 0 && (
                          <Button size="sm" variant="ghost" type="button" className="text-xs text-muted-foreground hover:text-foreground" onClick={newTable}>
                            Nouvelle table
                          </Button>
                        )}
                        {seatNames.some(Boolean) && (
                          <Button size="sm" variant="ghost" type="button" className="text-xs text-muted-foreground hover:text-foreground"
                            onClick={() => {
                              if (window.confirm("Changer de table : effacer les pseudos des sièges et vider « Ma table » ? Les fiches et leurs stats sont gardées.")) { clearTable(); newTable(); }
                            }}>
                            Changer de table · effacer les pseudos
                          </Button>
                        )}
                      </div>
                    </div>
                  )}
                  {tracked && dealerIdx >= 0 && (
                    <StacksPanel stacks={seatStacks} labelOf={stackLabel} onChange={setSeatStacks} autoRebuy={autoRebuy} onAutoRebuy={setAutoRebuy}
                      order={Array.from({ length: tableSize }, (_, i) => i).sort((a, b) => seatNumber(a, userIdx, tableSize) - seatNumber(b, userIdx, tableSize))} />
                  )}
                  {pendingSettle && (
                    <WinnerDialog pots={pendingSettle.pots} labelOf={stackLabel}
                      onPick={choices => {
                        const l = pendingSettle.leaveTable;
                        const r = settleLive(liveHand, { rake: CASH_RAKE, choices });
                        if (r.kind === "settled") setSeatStacks(r.stacksAfter);
                        setPendingSettle(null); startHand(l, true);
                      }}
                      onSkip={() => { const l = pendingSettle.leaveTable; setPendingSettle(null); startHand(l, true); }} />
                  )}
                </Card>

              </div>
              </div>

              {/* décision synthétique toujours visible : fixée en bas de l'écran, repliable */}
              <div className="fixed inset-x-0 bottom-0 z-40 pointer-events-none">
                <div className="container pb-2 sm:pb-3">
                  <section aria-label="Décision synthétique" className="pointer-events-auto relative rounded-2xl border border-primary/35 bg-background/95 backdrop-blur-md shadow-[0_-24px_48px_-24px_#000]">
                    <button
                      type="button"
                      onClick={() => setDecisionOpen(o => { const v = !o; try { localStorage.setItem("ace.decisionOpen", v ? "1" : "0"); } catch { /* stockage indisponible */ } return v; })}
                      aria-expanded={decisionOpen}
                      className={decisionOpen
                        ? "absolute -top-3 right-4 z-10 flex items-center gap-1 rounded-full border border-primary/40 bg-background px-3 py-1 text-[11px] font-semibold text-muted-foreground hover:text-foreground"
                        : "flex w-full items-center justify-between gap-2 px-4 py-3 text-sm font-semibold"}
                    >
                      {decisionOpen ? <>Réduire <ChevronDown className="h-3.5 w-3.5" /></> : <><span className="text-xs uppercase tracking-widest text-muted-foreground">Décision synthétique</span><span className="flex items-center gap-1 text-primary">Afficher <ChevronDown className="h-4 w-4 rotate-180" /></span></>}
                    </button>
                    {decisionOpen && <ResizableDock onHeight={setDockH}>{decisionBox}</ResizableDock>}
                  </section>
                </div>
              </div>

              {/* tout le reste, replié par défaut : la page montre l'essentiel (cartes, table, décision) */}
              <div className="flex justify-center pt-2">
                <Button type="button" variant="outline" className="gap-2" aria-expanded={advanced} aria-controls="advanced-tools"
                  onClick={() => setAdvanced(a => { const v = !a; try { localStorage.setItem("ace.advanced", v ? "1" : "0"); } catch { /* stockage indisponible */ } return v; })}>
                  {advanced ? "Masquer les options avancées" : "Options avancées"}
                  <ChevronDown className={`h-4 w-4 transition-transform duration-200 ${advanced ? "rotate-180" : ""}`} />
                </Button>
              </div>
              {!advanced && (
                <p className="text-center text-xs text-muted-foreground -mt-3">
                  Ma table et pseudos, mises, calculateurs (EV, stack-off, jam/fold), range du vilain, bankroll, spots du solveur, analyse IA.
                </p>
              )}
              {advanced && (
                <section id="advanced-tools" aria-label="Options avancées" className="space-y-6">
                <MyTablePanel
                  seatLabels={Array.from({ length: tableSize }, (_, i) => (dealerIdx >= 0 ? seatLabel(i, dealerIdx, tableSize, absentSeats) : ""))}
                  heroSeat={userIdx}
                  onChangeTable={newTable}
                />
                  <div className="gap-6 lg:columns-2 [&>*]:mb-6 [&>*]:break-inside-avoid">
                    <Card className="glass-panel p-6">
                      <h2 className="display text-xl mb-4">{t("section.stakes")}</h2>
                      <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <Label>{t("field.stack")}</Label>
                          <div role="radiogroup" aria-label={t("field.stack")} className="flex rounded-md border border-border overflow-hidden text-sm">
                            {CASH_DEPTHS.map(d => (
                              <button key={d.bb} type="button" role="radio" aria-checked={stack === d.bb} disabled={!d.ready}
                                onClick={() => { setStack(d.bb); if (tracked) setSeatStacks(v => v.map((x, i) => (i === userIdx ? d.bb : x))); }} title={d.ready ? undefined : "Pas encore calculé"}
                                className={`flex-1 px-2 py-1.5 ${stack === d.bb ? "bg-primary text-primary-foreground" : "hover:bg-secondary"} disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent`}>
                                {d.bb}
                              </button>
                            ))}
                          </div>
                          <p className="text-xs text-muted-foreground">Tables calculées à 20, 30, 50, 75, 100 et 150 bb. Entre deux, le conseil prend la plus proche et le dit.</p>
                        </div>
                        <div className="space-y-1.5">
                          <Label>{t("field.pot")}</Label>
                          {potFromActions ? (
                            <Input type="number" value={dynamicPot} readOnly disabled aria-describedby="pot-hint" />
                          ) : (
                            <Input type="number" min={0} value={pot} onChange={e => setPot(+e.target.value)} aria-describedby="pot-hint" />
                          )}
                          <p id="pot-hint" className="text-xs text-muted-foreground">
                            {t(potFromActions ? (dealerIdx >= 0 ? "field.potAuto" : "field.potAutoNoDealer") : "field.potManual")}
                          </p>
                        </div>
                        <div className="space-y-1.5 col-span-2">
                          <Label>{t("field.call")}</Label>
                          <Input type="number" min={0} value={call} onChange={e => setCall(+e.target.value)} />
                        </div>
                      </div>
                    </Card>
                    <CashHUD
                      preflop={hole.length === 2 ? analyzePreflop({
                        hole,
                        position,
                        stackBB: stack,
                        facingRaise: facingBet,
                        raiseSizeBB: currentBet,
                        opponents,
                        canRaise: stakes?.canRaise,
                      }) : null}
                      spot={spot}
                      street={currentStreet}
                      stackBB={stack}
                      opponents={opponents}
                    />
                    <EngineReadout result={engine} spot={spot} />

                    <AlphaPanel
                      defaultPot={dynamicPot}
                      defaultBet={facingBet ? userToCall : Math.max(1, Math.round(dynamicPot * 0.66))}
                      perspective={facingBet ? "hero-facing" : "hero-betting"}
                      spot={spot}
                    />

                    <BoardCbetPanel flop={flop} heroPosition={position} villainId={exploit.resolvedId} />

                    <GeometricSizingPanel
                      defaultPot={dynamicPot}
                      defaultHeroStack={stack}
                      defaultVillainStack={stack}
                      streetsRemaining={
                        (currentStreet === "Preflop" || currentStreet === "Flop"
                          ? 3
                          : currentStreet === "Turn"
                          ? 2
                          : 1) as 1 | 2 | 3
                      }
                    />

                    <EVCalculatorPanel
                      defaultEquityPct={spot?.equityPct ?? engine?.equityPct ?? 50}
                      requiredWithRake={spot?.requiredPct != null && spot.rakeLabel ? { pct: spot.requiredPct, rakeLabel: spot.rakeLabel } : null}
                      defaultRiskBB={facingBet ? userToCall : Math.max(1, Math.round(dynamicPot * 0.66))}
                      defaultRewardBB={Math.max(1, dynamicPot)}
                    />

                    <BankrollPanel />

                    <PolarizationPanel result={polarization} />

                    <RangeTrackerPanel
                      hole={hole}
                      board={board}
                      potBB={dynamicPot}
                      texture={(engine?.texture as "Dry" | "Semi-wet" | "Wet") ?? "Semi-wet"}
                      rake={analyzerMode === "cash" ? CASH_RAKE : null}
                    />

                    <JamFoldPanel
                      defaultPotBB={dynamicPot}
                      defaultStackBB={stack}
                      defaultEquityPct={Math.round(engine?.equityPct ?? 35)}
                    />

                    <SolverSpotsPanel prefer="cash" />

                    <Button
                      onClick={runAI}
                      disabled={!engine || aiLoading}
                      className="w-full h-12 text-base font-semibold"
                      style={{ background: "var(--gradient-gold)", color: "hsl(var(--primary-foreground))" }}
                    >
                      <Sparkles className="w-5 h-5 mr-2" />
                      {aiLoading ? t("btn.analyzing") : `${t("btn.runAi")} (${currentStreet})`}
                    </Button>

                    <AIPanel analysis={aiResult} loading={aiLoading} error={aiError} />

                    {aiResult && (
                      <Card className="glass-panel p-6 space-y-3">
                        <div className="flex items-center justify-between">
                          <h4 className="display text-lg gold-text">{lang === "fr" ? "Explication détaillée" : "Detailed explanation"}</h4>
                          <Button size="sm" variant="outline" onClick={explainWithGemini} disabled={geminiLoading}>
                            <Sparkles className="w-4 h-4 mr-2" />
                            {geminiLoading ? (lang === "fr" ? "Analyse..." : "Thinking...") : (lang === "fr" ? "Expliquer la décision" : "Explain decision")}
                          </Button>
                        </div>
                        {geminiText && <p className="text-sm leading-relaxed text-foreground/90 whitespace-pre-wrap">{geminiText}</p>}
                      </Card>
                    )}
                  </div>
                </section>
              )}
            </main>
            )}
          </TabsContent>

          <TabsContent value="training">
            <main className="py-6">
              <TrainingMode />
            </main>
          </TabsContent>
        </Tabs>
      </div>

      <FooterDisclaimer />
      {/* place pour la décision fixée en bas, pour qu'elle ne cache jamais le bas de la page */}
      {appMode === "analyzer" && analyzerMode === "cash" && <div aria-hidden className={decisionOpen ? undefined : "h-16"} style={decisionOpen ? { height: dockH + 24 } : undefined} />}
    </div>
  );
};

export default Index;
