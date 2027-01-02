import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import { TERMINAL_TARGETS, type TerminalTarget } from '../data/content';
import { ScrambleText, prefersReducedMotion } from '../utils/scramble';
import { CrtScreenShutter, type ShutterState } from './CrtBoot';
import { FirewallBreakerGame } from './games/FirewallBreakerGame';
import { IceSweepGame } from './games/IceSweepGame';
import { TARGET_GAMES, type TerminalGameResult } from './games/types';
import { WormRouteGame } from './games/WormRouteGame';

export type TerminalStage = 'start' | 'target' | 'game' | 'outcome';

export interface TerminalSimProps {
  embedded?: boolean;
  shutterState?: ShutterState;
  shutterReplayKey?: number;
  onShutterOpened?: () => void;
  onStageChange?: (stage: TerminalStage) => void;
  onInputFocusChange?: (focused: boolean) => void;
  onActivityPulse?: (intensity: number) => void;
  onKeyPress?: (code: string) => void;
}

type PatchPhase = 'idle' | 'patching' | 'patched';
type TimerGroup = 'chain' | 'report' | 'patch' | 'focus';

interface TrackedTimer {
  id: number;
  group: TimerGroup;
}

interface LogEntry {
  id: number;
  tone: 'muted' | 'accent' | 'core';
  text: string;
}

const STAGE_LABELS: Record<TerminalStage, string> = {
  start: 'CONSOLE ARMED',
  target: 'SELECT TARGET',
  game: 'BREACH MODULE',
  outcome: 'OUTCOME',
};

/**
 * Interactive Red Team Terminal (zeroday@ops).
 * Flow: scroll CRT shutter -> type "start" / click [ START ]
 *   -> select target [1-3] -> target-specific CRT arcade/puzzle breach module
 *      ([1] ICE SWEEP Minesweeper, [2] FIREWALL BREAKER Arkanoid, [3] WORM ROUTE Snake)
 *   -> [ report ] / [ patch ] / [ new target ].
 */
export function TerminalSim({
  embedded = false,
  shutterState = 'done',
  shutterReplayKey = 0,
  onShutterOpened,
  onStageChange,
  onInputFocusChange,
  onActivityPulse,
  onKeyPress,
}: TerminalSimProps = {}) {
  const [stage, setStage] = useState<TerminalStage>('start');
  const [startInput, setStartInput] = useState('');
  const [startFocused, setStartFocused] = useState(false);
  const [startFeedback, setStartFeedback] = useState<string | null>(null);
  const [selectedTarget, setSelectedTarget] = useState<TerminalTarget>(
    TERMINAL_TARGETS[0],
  );
  const [gameSeedKey, setGameSeedKey] = useState(0);
  const [gameResult, setGameResult] = useState<TerminalGameResult | null>(null);
  const [logs, setLogs] = useState<LogEntry[]>([]);

  // Outcome Fork discrete state
  const [showReport, setShowReport] = useState(false);
  const [visibleReportLines, setVisibleReportLines] = useState(0);
  const [revealedChainCount, setRevealedChainCount] = useState(0);
  const [patchPhase, setPatchPhase] = useState<PatchPhase>('idle');
  const [activePatchStep, setActivePatchStep] = useState(-1);
  const [sealedControls, setSealedControls] = useState(0);
  const [liveRisk, setLiveRisk] = useState(TERMINAL_TARGETS[0].initialRisk);
  const [statusFlipCount, setStatusFlipCount] = useState(0);

  // Refs for zero-lag animation, timers, and focus management
  const nextLogId = useRef(1);
  const timersRef = useRef<TrackedTimer[]>([]);
  const terminalRootRef = useRef<HTMLDivElement | null>(null);
  const terminalInViewRef = useRef(false);
  const startInputRef = useRef<HTMLInputElement | null>(null);
  const firstTargetBtnRef = useRef<HTMLButtonElement | null>(null);
  const reportBtnRef = useRef<HTMLButtonElement | null>(null);
  const newTargetBtnRef = useRef<HTMLButtonElement | null>(null);
  const riskDisplayRef = useRef<HTMLSpanElement | null>(null);
  const displayedRiskRef = useRef(TERMINAL_TARGETS[0].initialRisk);

  const scheduleTimer = useCallback(
    (fn: () => void, delayMs: number, group: TimerGroup) => {
      const id = window.setTimeout(() => {
        timersRef.current = timersRef.current.filter((timer) => timer.id !== id);
        fn();
      }, delayMs);
      timersRef.current.push({ id, group });
      return id;
    },
    [],
  );

  const clearTimerGroup = useCallback((group: TimerGroup) => {
    const remaining: TrackedTimer[] = [];
    for (const timer of timersRef.current) {
      if (timer.group === group) {
        window.clearTimeout(timer.id);
      } else {
        remaining.push(timer);
      }
    }
    timersRef.current = remaining;
  }, []);

  const clearAllTimers = useCallback(() => {
    for (const timer of timersRef.current) {
      window.clearTimeout(timer.id);
    }
    timersRef.current = [];
  }, []);

  const appendLog = useCallback((text: string, tone: LogEntry['tone'] = 'muted') => {
    const id = nextLogId.current++;
    setLogs((prev) => [...prev.slice(-5), { id, tone, text }]);
  }, []);

  const callbacksRef = useRef({
    onShutterOpened,
    onStageChange,
    onInputFocusChange,
    onActivityPulse,
    onKeyPress,
  });
  callbacksRef.current = {
    onShutterOpened,
    onStageChange,
    onInputFocusChange,
    onActivityPulse,
    onKeyPress,
  };

  const enterStage = useCallback((next: TerminalStage) => {
    setStage(next);
    callbacksRef.current.onStageChange?.(next);
    callbacksRef.current.onActivityPulse?.(0.32);
  }, []);

  // Track viewport visibility so unfocused desktop typing capture only works while terminal is visible
  useEffect(() => {
    const root = terminalRootRef.current;
    if (!root) return;
    const io = new IntersectionObserver(
      (entries) => {
        terminalInViewRef.current = entries[0]?.isIntersecting ?? false;
      },
      { threshold: 0.2 },
    );
    io.observe(root);
    return () => io.disconnect();
  }, []);

  // Typing-first capture on desktop: pressing a-z while armed and in view seeds & focuses input
  // without auto-focusing on scroll (keeps 3D tilt free, avoids Space hijack & mobile keyboard popup)
  useEffect(() => {
    if (stage !== 'start' || shutterState !== 'done') return;
    const isFine = window.matchMedia('(pointer: fine)').matches;
    if (!isFine) return;

    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (!terminalInViewRef.current) return;
      if (!/^[a-zA-Z]$/.test(e.key)) return;

      const active = document.activeElement as HTMLElement | null;
      if (
        active &&
        (active.tagName === 'INPUT' ||
          active.tagName === 'TEXTAREA' ||
          active.tagName === 'SELECT' ||
          active.isContentEditable)
      ) {
        return;
      }

      e.preventDefault();
      setStartFeedback(null);
      setStartInput((prev) => (prev + e.key.toLowerCase()).slice(0, 24));
      callbacksRef.current.onKeyPress?.(e.code);
      startInputRef.current?.focus({ preventScroll: true });
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [shutterState, stage]);

  // Smooth rAF tween for exposure risk percentage readout (direct DOM mutation, zero setState in rAF)
  useLayoutEffect(() => {
    if (stage !== 'outcome') return;
    const el = riskDisplayRef.current;
    if (!el) return;

    const from = displayedRiskRef.current;
    const to = liveRisk;

    if (from === to || prefersReducedMotion() || document.hidden) {
      displayedRiskRef.current = to;
      el.textContent = `${to}%`;
      return;
    }

    el.textContent = `${Math.round(from)}%`;

    let rafId = 0;
    const start = performance.now();
    const duration = to === 0 ? 180 : 280;

    const tick = (now: number) => {
      rafId = 0;
      if (document.hidden) {
        displayedRiskRef.current = to;
        el.textContent = `${to}%`;
        return;
      }

      const progress = Math.min((now - start) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      const current = from + (to - from) * eased;
      displayedRiskRef.current = current;
      el.textContent = `${Math.round(current)}%`;

      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        displayedRiskRef.current = to;
        el.textContent = `${to}%`;
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [stage, liveRisk]);

  useEffect(() => {
    return () => {
      clearAllTimers();
    };
  }, [clearAllTimers]);

  const advanceToTargets = useCallback(() => {
    clearAllTimers();
    setStartFeedback(null);
    setStartInput('');
    enterStage('target');
    scheduleTimer(
      () => {
        firstTargetBtnRef.current?.focus({ preventScroll: true });
      },
      20,
      'focus',
    );
  }, [clearAllTimers, enterStage, scheduleTimer]);

  const handleStartSubmit = (e: FormEvent) => {
    e.preventDefault();
    const raw = startInputRef.current?.value ?? startInput;
    const normalized = raw.trim().toLowerCase().replace(/\s+/g, ' ');
    if (normalized === 'start' || normalized === 'print start') {
      advanceToTargets();
      return;
    }
    if (normalized === '') {
      setStartFeedback('type "start" and press Enter — or click [ START ].');
      return;
    }
    setStartFeedback(
      `command not found: "${normalized}". type "start" to arm console.`,
    );
    setStartInput('');
  };

  const launchGameForTarget = useCallback(
    (target: TerminalTarget) => {
      clearAllTimers();
      setSelectedTarget(target);
      setGameSeedKey((k) => k + 1);
      setGameResult(null);
      setShowReport(false);
      setVisibleReportLines(0);
      setRevealedChainCount(0);
      setPatchPhase('idle');
      setActivePatchStep(-1);
      setSealedControls(0);
      setLogs([]);
      enterStage('game');
    },
    [clearAllTimers, enterStage],
  );

  const handleResetGame = useCallback(() => {
    setGameSeedKey((k) => k + 1);
    callbacksRef.current.onActivityPulse?.(0.35);
  }, []);

  const handleBackToTargets = useCallback(() => {
    clearAllTimers();
    enterStage('target');
    scheduleTimer(
      () => {
        firstTargetBtnRef.current?.focus({ preventScroll: true });
      },
      20,
      'focus',
    );
  }, [clearAllTimers, enterStage, scheduleTimer]);

  const handleGameComplete = useCallback(
    (result: TerminalGameResult) => {
      clearAllTimers();
      setGameResult(result);

      const scale =
        result.reason === 'complete' || result.reason === 'auto-skip'
          ? 1
          : Math.max(0.55, result.scoreRatio);
      const initialRisk = Math.round(selectedTarget.initialRisk * scale);
      displayedRiskRef.current = initialRisk;
      setLiveRisk(initialRisk);
      setPatchPhase('idle');
      setActivePatchStep(-1);
      setSealedControls(0);
      setShowReport(false);
      setVisibleReportLines(0);
      setStatusFlipCount((c) => c + 1);

      setLogs([
        {
          id: nextLogId.current++,
          tone: result.reason === 'complete' ? 'core' : 'accent',
          text: result.outcomeSummary,
        },
      ]);

      enterStage('outcome');

      if (prefersReducedMotion()) {
        setRevealedChainCount(4);
      } else {
        setRevealedChainCount(1);
        scheduleTimer(() => setRevealedChainCount(2), 110, 'chain');
        scheduleTimer(() => setRevealedChainCount(3), 220, 'chain');
        scheduleTimer(() => setRevealedChainCount(4), 330, 'chain');
      }

      scheduleTimer(
        () => {
          reportBtnRef.current?.focus({ preventScroll: true });
        },
        20,
        'focus',
      );
    },
    [clearAllTimers, enterStage, scheduleTimer, selectedTarget.initialRisk],
  );

  // Outcome: Animated [ report ] dossier printout toggle
  const handleToggleReport = useCallback(() => {
    clearTimerGroup('report');

    if (showReport) {
      setShowReport(false);
      setVisibleReportLines(0);
      return;
    }

    appendLog(
      `opened sanitized remediation brief for ${selectedTarget.name}`,
      'accent',
    );
    setShowReport(true);

    if (prefersReducedMotion()) {
      setVisibleReportLines(5);
      return;
    }

    setVisibleReportLines(1);
    scheduleTimer(() => setVisibleReportLines(2), 90, 'report');
    scheduleTimer(() => setVisibleReportLines(3), 180, 'report');
    scheduleTimer(() => setVisibleReportLines(4), 270, 'report');
    scheduleTimer(() => setVisibleReportLines(5), 360, 'report');
  }, [appendLog, clearTimerGroup, scheduleTimer, selectedTarget.name, showReport]);

  // Outcome: Staged live [ patch ] execution sequence
  const handleApplyPatch = useCallback(() => {
    if (patchPhase !== 'idle') return;

    clearTimerGroup('report');
    clearTimerGroup('chain');
    clearTimerGroup('patch');

    setShowReport(true);
    setVisibleReportLines(5);
    setRevealedChainCount(4);

    const checks = selectedTarget.patchChecks;

    if (prefersReducedMotion()) {
      setPatchPhase('patched');
      setActivePatchStep(-1);
      setSealedControls(3);
      setLiveRisk(0);
      setStatusFlipCount((c) => c + 1);
      appendLog(checks[0], 'accent');
      appendLog(checks[1], 'accent');
      appendLog(checks[2], 'accent');
      appendLog('all 3 controls verified. perimeter hardened.', 'core');
      scheduleTimer(
        () => {
          newTargetBtnRef.current?.focus({ preventScroll: true });
        },
        20,
        'focus',
      );
      return;
    }

    const baseRisk = liveRisk;
    const step1Risk = Math.round(baseRisk * 0.63);
    const step2Risk = Math.round(baseRisk * 0.23);

    setPatchPhase('patching');
    setActivePatchStep(0);
    setSealedControls(0);
    appendLog('applying control 1/3...', 'muted');

    scheduleTimer(
      () => {
        setSealedControls(1);
        setActivePatchStep(-1);
        setLiveRisk(step1Risk);
        appendLog(checks[0], 'accent');
        callbacksRef.current.onActivityPulse?.(0.65);
      },
      480,
      'patch',
    );

    scheduleTimer(
      () => {
        setActivePatchStep(1);
        appendLog('applying control 2/3...', 'muted');
      },
      520,
      'patch',
    );

    scheduleTimer(
      () => {
        setSealedControls(2);
        setActivePatchStep(-1);
        setLiveRisk(step2Risk);
        appendLog(checks[1], 'accent');
        callbacksRef.current.onActivityPulse?.(0.75);
      },
      1020,
      'patch',
    );

    scheduleTimer(
      () => {
        setActivePatchStep(2);
        appendLog('applying control 3/3...', 'muted');
      },
      1060,
      'patch',
    );

    scheduleTimer(
      () => {
        setSealedControls(3);
        setActivePatchStep(-1);
        setLiveRisk(0);
        appendLog(checks[2], 'accent');
        callbacksRef.current.onActivityPulse?.(0.85);
      },
      1560,
      'patch',
    );

    scheduleTimer(
      () => {
        setPatchPhase('patched');
        setStatusFlipCount((c) => c + 1);
        appendLog('all 3 controls verified. perimeter hardened.', 'core');
        callbacksRef.current.onActivityPulse?.(1.0);
        scheduleTimer(
          () => {
            newTargetBtnRef.current?.focus({ preventScroll: true });
          },
          20,
          'focus',
        );
      },
      1720,
      'patch',
    );
  }, [
    appendLog,
    clearTimerGroup,
    liveRisk,
    patchPhase,
    scheduleTimer,
    selectedTarget.patchChecks,
  ]);

  const handleNewTarget = useCallback(() => {
    clearAllTimers();
    setShowReport(false);
    setVisibleReportLines(0);
    setRevealedChainCount(0);
    setPatchPhase('idle');
    setActivePatchStep(-1);
    setSealedControls(0);
    enterStage('target');
    scheduleTimer(
      () => {
        firstTargetBtnRef.current?.focus({ preventScroll: true });
      },
      20,
      'focus',
    );
  }, [clearAllTimers, enterStage, scheduleTimer]);

  const handleTerminalKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    callbacksRef.current.onKeyPress?.(e.code);
    if (e.repeat) return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    const isTypingInput = tag === 'INPUT' || tag === 'TEXTAREA';

    if (stage === 'target' && !isTypingInput) {
      if (e.key === '1' || e.key === '2' || e.key === '3') {
        e.preventDefault();
        const found = TERMINAL_TARGETS.find((t) => t.key === e.key);
        if (found) launchGameForTarget(found);
      }
    } else if (stage === 'outcome' && !isTypingInput) {
      const k = e.key.toLowerCase();
      if (k === 'r') {
        e.preventDefault();
        handleToggleReport();
      } else if (k === 'p') {
        e.preventDefault();
        handleApplyPatch();
      } else if (k === 't') {
        e.preventDefault();
        handleNewTarget();
      }
    }
  };

  const activeGameMeta = TARGET_GAMES[selectedTarget.id];
  const isPatched = patchPhase === 'patched';
  const isPatching = patchPhase === 'patching';
  const patchStepDisplay = Math.min(
    activePatchStep >= 0 ? activePatchStep + 1 : Math.max(sealedControls, 1),
    3,
  );

  return (
    <div
      ref={terminalRootRef}
      onKeyDown={handleTerminalKeyDown}
      onFocusCapture={(e) => {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA') {
          callbacksRef.current.onInputFocusChange?.(true);
        }
      }}
      onBlurCapture={(e) => {
        const next = e.relatedTarget as HTMLElement | null;
        const staysInInput =
          Boolean(next && terminalRootRef.current?.contains(next)) &&
          (next?.tagName === 'INPUT' || next?.tagName === 'TEXTAREA');
        if (!staysInInput) {
          callbacksRef.current.onInputFocusChange?.(false);
        }
      }}
      className={
        embedded
          ? 'zd-crt-screen-bg relative flex h-full w-full flex-col overflow-hidden font-mono'
          : 'zd-console relative w-full max-w-[980px] overflow-hidden font-mono'
      }
    >
      {/* Terminal-scoped CRT telescope shutter (plays once when scrolled into center or replayed) */}
      <CrtScreenShutter
        key={shutterReplayKey}
        shutterState={shutterState}
        onOpened={() => callbacksRef.current.onShutterOpened?.()}
      />

      {/* Terminal Chrome Bar */}
      <div
        className={
          embedded
            ? 'flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[#22C55E]/22 bg-[#040a06]/75 px-5 pt-3 pb-2 text-xs'
            : 'flex flex-wrap items-center justify-between gap-2 border-b border-[#22C55E]/18 bg-[#050B07]/60 px-4 py-3 text-xs sm:px-6'
        }
      >
        <span translate="no" className="zd-text-glow font-semibold text-[#EBF4EE]">
          zeroday@ops:~
        </span>
        <div className="flex items-center gap-3 text-[11px] text-[#96AD9E]">
          {stage === 'game' && (
            <span className="text-[#EBF4EE]">{selectedTarget.name}</span>
          )}
          <span className="font-semibold tracking-wider text-[#4ADE80]">
            {stage === 'game' ? activeGameMeta.title : STAGE_LABELS[stage]}
          </span>
        </div>
      </div>

      {/* Terminal Body */}
      <div
        className={
          embedded
            ? stage === 'game'
              ? 'min-h-0 flex-1 overflow-y-auto px-5 py-2.5 text-[12px] sm:overflow-hidden'
              : 'zd-crt-screen-scroll min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-5 text-[13px]'
            : 'space-y-6 px-4 py-5 text-sm sm:p-6'
        }
      >
        {/* STEP 1: Armed blinking-cursor START prompt */}
        {stage === 'start' && (
          <div
            onClick={(e) => {
              if ((e.target as Element | null)?.closest('button')) return;
              startInputRef.current?.focus({ preventScroll: true });
            }}
            className="flex h-full min-h-[340px] cursor-text flex-col justify-between gap-6 py-2"
          >
            <div className="space-y-6">
              <div className="flex items-center gap-2 text-xs text-[#96AD9E]">
                <span aria-hidden="true" className="text-[#22C55E]">
                  &gt;
                </span>
                <span>link established: VT100 // 3 breach modules online</span>
              </div>

              <div className="space-y-3">
                <h3 className="zd-core-glow text-2xl font-semibold tracking-tight text-[#ECFFF2]">
                  Breach console ready
                </h3>
                <p className="max-w-[46ch] font-sans text-sm leading-relaxed text-[#96AD9E]">
                  Select an enterprise target to launch its dedicated terminal
                  breach game — Minesweeper, Arkanoid, or Snake — then inspect
                  and seal the exposed kill chain.
                </p>
              </div>

              <form onSubmit={handleStartSubmit} className="space-y-3">
                <label htmlFor="zd-start-input" className="sr-only">
                  Type start and press Enter to begin simulation
                </label>
                <div className="flex items-center gap-2 border-b border-[#22C55E]/45 bg-[#050B07]/75 px-3.5 py-3 focus-within:border-[#ECFFF2]">
                  <span
                    aria-hidden="true"
                    className="shrink-0 font-semibold text-[#4ADE80]"
                  >
                    zeroday@ops:~ $
                  </span>

                  <div className="relative flex min-w-0 flex-1 items-center">
                    {!startFocused && startInput === '' && (
                      <div
                        aria-hidden="true"
                        className="pointer-events-none flex items-center text-sm"
                      >
                        <span className="zd-cursor-blink mr-0.5 inline-block h-[1.15em] w-[0.58em] bg-[#ECFFF2] shadow-[0_0_calc(10px*var(--glow))_rgba(74,222,128,0.85)]" />
                        <span className="text-[#96AD9E]/55">start</span>
                      </div>
                    )}
                    <input
                      ref={startInputRef}
                      id="zd-start-input"
                      name="command"
                      type="text"
                      autoComplete="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      maxLength={24}
                      value={startInput}
                      onFocus={() => setStartFocused(true)}
                      onBlur={() => setStartFocused(false)}
                      onChange={(e) => {
                        setStartFeedback(null);
                        setStartInput(e.target.value);
                      }}
                      placeholder={startFocused ? 'start' : ''}
                      className={`min-h-[28px] w-full bg-transparent text-sm text-[#ECFFF2] outline-none placeholder:text-[#96AD9E]/45 ${
                        !startFocused && startInput === ''
                          ? 'absolute inset-0 opacity-0'
                          : ''
                      }`}
                    />
                  </div>
                </div>

                {startFeedback ? (
                  <p aria-live="polite" className="text-xs text-[#4ADE80]">
                    <span aria-hidden="true" className="mr-2">
                      !
                    </span>
                    {startFeedback}
                  </p>
                ) : (
                  <p className="text-[11px] tracking-wide text-[#96AD9E]">
                    [ type &quot;start&quot; and press Enter — or click start ]
                  </p>
                )}
              </form>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#22C55E]/18 pt-4">
              <span className="text-[11px] tracking-wider text-[#96AD9E]/80 uppercase">
                3 arcade breach modules · keyboard &amp; mouse
              </span>
              <button
                type="button"
                data-interactive="true"
                onClick={advanceToTargets}
                className="zd-btn-primary min-h-[44px] cursor-pointer px-6 text-xs font-semibold tracking-[0.12em]"
              >
                [ START ]
              </button>
            </div>
          </div>
        )}

        {/* STEP 2: Target Selection (each enterprise target maps to a unique proven CRT game) */}
        {stage === 'target' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="text-sm text-[#EBF4EE]">
                Select target &amp; breach game{' '}
                <span translate="no" className="text-[#4ADE80]">
                  [1-3]
                </span>
              </p>
              <span className="text-xs text-[#96AD9E]">
                Press 1, 2, or 3 or click a target
              </span>
            </div>

            <div className="space-y-3" role="group" aria-label="Simulation targets">
              {TERMINAL_TARGETS.map((target, idx) => {
                const game = TARGET_GAMES[target.id];
                return (
                  <button
                    key={target.id}
                    ref={idx === 0 ? firstTargetBtnRef : undefined}
                    type="button"
                    data-interactive="true"
                    onClick={() => launchGameForTarget(target)}
                    className="group flex min-h-16 w-full cursor-pointer flex-col justify-between gap-2 border border-[#22C55E]/24 bg-[#050B07]/68 px-4 py-3 text-left transition-colors duration-150 hover:border-[#4ADE80]/75 hover:bg-[#22C55E]/14 sm:flex-row sm:items-center"
                  >
                    <div className="flex items-baseline gap-3">
                      <span
                        translate="no"
                        className="shrink-0 text-xs font-semibold text-[#4ADE80] group-hover:text-[#ECFFF2]"
                      >
                        [{target.key}]
                      </span>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-[#EBF4EE] group-hover:text-[#ECFFF2]">
                            {target.name}
                          </span>
                          <span
                            translate="no"
                            className="border border-[#4ADE80]/55 bg-[#22C55E]/14 px-1.5 py-0.5 text-[10px] font-semibold tracking-wider text-[#ECFFF2]"
                          >
                            {game.title}
                          </span>
                          <span
                            translate="no"
                            className="text-[10px] font-semibold tracking-wider text-[#4ADE80]"
                          >
                            {game.genreLabel}
                          </span>
                        </div>
                        <div className="mt-0.5 text-xs text-[#96AD9E]">
                          {target.subtitle}
                        </div>
                      </div>
                    </div>

                    <div
                      translate="no"
                      className="flex flex-col items-start gap-0.5 pl-8 text-[11px] tabular-nums sm:items-end sm:pl-0"
                    >
                      <span className="text-[10px] font-semibold tracking-wider text-[#ECFFF2]">
                        {game.difficultyLabel}
                      </span>
                      <span className="text-[#4ADE80]/90">
                        {game.specSummary}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between border-t border-[#22C55E]/18 pt-3 text-[11px] text-[#96AD9E]">
              <span>Each target runs a distinct classic terminal challenge.</span>
              <button
                type="button"
                data-interactive="true"
                onClick={() => enterStage('start')}
                className="cursor-pointer text-[#4ADE80] transition-colors hover:text-[#ECFFF2]"
              >
                [ Back ]
              </button>
            </div>
          </div>
        )}

        {/* STEP 3: Target-Specific Proven CRT Breach Game */}
        {stage === 'game' && (
          <>
            {selectedTarget.id === 'bank-core' && (
              <IceSweepGame
                key={`ice-sweep-${gameSeedKey}`}
                targetName={selectedTarget.name}
                onComplete={handleGameComplete}
                onReset={handleResetGame}
                onBackToTargets={handleBackToTargets}
                onActivityPulse={callbacksRef.current.onActivityPulse}
                onKeyPress={callbacksRef.current.onKeyPress}
              />
            )}
            {selectedTarget.id === 'ecom-api' && (
              <FirewallBreakerGame
                key={`firewall-breaker-${gameSeedKey}`}
                targetName={selectedTarget.name}
                onComplete={handleGameComplete}
                onReset={handleResetGame}
                onBackToTargets={handleBackToTargets}
                onActivityPulse={callbacksRef.current.onActivityPulse}
                onKeyPress={callbacksRef.current.onKeyPress}
              />
            )}
            {selectedTarget.id === 'logistics-vpn' && (
              <WormRouteGame
                key={`worm-route-${gameSeedKey}`}
                targetName={selectedTarget.name}
                onComplete={handleGameComplete}
                onReset={handleResetGame}
                onBackToTargets={handleBackToTargets}
                onActivityPulse={callbacksRef.current.onActivityPulse}
                onKeyPress={callbacksRef.current.onKeyPress}
              />
            )}
          </>
        )}

        {/* STEP 4: Final Outcome Fork (keeps telemetry log for patch checks) */}
        {stage === 'outcome' && (
          <div className="space-y-4">
            {logs.length > 0 && (
              <div
                aria-live="polite"
                className="space-y-0.5 border-b border-[#22C55E]/20 pb-2.5 text-[11px] leading-relaxed"
              >
                {logs.map((entry) => (
                  <div
                    key={entry.id}
                    className={
                      entry.tone === 'core'
                        ? 'zd-text-glow text-[#ECFFF2]'
                        : entry.tone === 'accent'
                          ? 'text-[#4ADE80]'
                          : 'text-[#96AD9E]'
                    }
                  >
                    <span aria-hidden="true" className="mr-2 text-[#22C55E]/75">
                      &gt;
                    </span>
                    {entry.text}
                  </div>
                ))}
              </div>
            )}

            <div className="space-y-4 bg-[#050B07]/60 p-4 sm:p-5">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#96AD9E]">
                    <span>
                      Target:{' '}
                      <span className="text-[#EBF4EE]">{selectedTarget.name}</span>
                    </span>
                    {gameResult && (
                      <span className="tabular-nums text-[#4ADE80]">
                        {gameResult.gameTitle}: {gameResult.badgeSummary}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                    <ScrambleText
                      text={
                        isPatched
                          ? 'HARDENED'
                          : gameResult?.reason === 'partial'
                            ? 'PARTIAL BREACH'
                            : 'SIMULATED BREACH'
                      }
                      trigger={statusFlipCount}
                      durationMs={520}
                      className="zd-core-glow text-sm font-semibold tracking-wider text-[#ECFFF2]"
                    />
                    <span
                      translate="no"
                      className="text-xs tabular-nums text-[#4ADE80]"
                    >
                      Token: {selectedTarget.tokenTarget}
                    </span>
                  </div>
                </div>

                {/* Exposure risk meter */}
                <div className="w-full sm:w-48">
                  <div className="mb-1.5 flex items-center justify-between text-xs tabular-nums">
                    <span className="text-[#96AD9E]">Exposure risk</span>
                    <span className="font-semibold text-[#ECFFF2]">
                      <span className="sr-only">{liveRisk}%</span>
                      <span ref={riskDisplayRef} aria-hidden="true" />
                    </span>
                  </div>
                  <div className="zd-crt-bar relative h-3 w-full overflow-hidden">
                    <div
                      className="h-full w-full origin-left transition-transform duration-300 ease-out motion-reduce:transition-none"
                      style={{
                        transform: `scaleX(${liveRisk / 100})`,
                        background:
                          'linear-gradient(90deg, #22C55E 0%, #4ADE80 65%, #ECFFF2 100%)',
                      }}
                    />
                    <div
                      aria-hidden="true"
                      className="zd-crt-bar-scanlines pointer-events-none absolute inset-0"
                    />
                  </div>
                </div>
              </div>

              {/* Visual Attack Chain Strip */}
              <div
                aria-label="Simulated attack chain"
                className="border-t border-[#22C55E]/18 pt-3.5"
              >
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="tracking-wider text-[#96AD9E] uppercase">
                    Attack chain
                  </span>
                  <span
                    className={
                      isPatched
                        ? 'zd-core-glow font-medium text-[#ECFFF2]'
                        : 'text-[#4ADE80]'
                    }
                  >
                    {isPatched
                      ? 'Route sealed (3/3)'
                      : isPatching
                        ? `Sealing path [ ${patchStepDisplay}/3 ]`
                        : 'Compromised route active'}
                  </span>
                </div>

                <ol className="flex flex-wrap items-center gap-x-2 gap-y-2 text-xs">
                  {selectedTarget.attackChainNodes.map((node, idx) => {
                    const isRevealed = idx < revealedChainCount;
                    const isSealed = idx > 0 && idx <= sealedControls;
                    const isSealingNow =
                      isPatching && activePatchStep === idx - 1;
                    const isOriginCutOff = idx === 0 && isPatched;

                    return (
                      <li key={node} className="flex items-center gap-2">
                        {idx > 0 && (
                          <span
                            aria-hidden="true"
                            className={`inline-flex items-center gap-1 select-none transition-colors duration-200 motion-reduce:transition-none ${
                              isSealed
                                ? 'text-[#96AD9E]/40'
                                : isSealingNow
                                  ? 'text-[#ECFFF2]'
                                  : isRevealed
                                    ? 'text-[#22C55E]'
                                    : 'text-[#96AD9E]/20'
                            }`}
                          >
                            <span className="inline-block h-[1px] w-3 bg-current sm:w-4" />
                            <span
                              className={`text-[10px] leading-none ${
                                isSealed ? 'text-[#ECFFF2]/70' : ''
                              }`}
                            >
                              {isSealed ? '×' : '>'}
                            </span>
                            <span className="inline-block h-[1px] w-2 bg-current sm:w-3" />
                          </span>
                        )}

                        <span
                          translate="no"
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 tracking-wide transition-[opacity,background-color,color,box-shadow] duration-200 motion-reduce:transition-none ${
                            !isRevealed
                              ? 'bg-transparent text-[#96AD9E]/30 opacity-30'
                              : isSealed
                                ? 'bg-[#ECFFF2]/7 text-[#96AD9E]'
                                : isSealingNow
                                  ? 'bg-[#22C55E]/30 text-[#ECFFF2]'
                                  : isOriginCutOff
                                    ? 'bg-[#050B07]/45 text-[#96AD9E]/50'
                                    : 'bg-[#22C55E]/16 text-[#ECFFF2]'
                          }`}
                          style={
                            isRevealed && !isSealed && !isOriginCutOff
                              ? {
                                  boxShadow: isSealingNow
                                    ? '0 0 calc(16px * var(--glow)) rgba(236, 255, 242, calc(0.42 * var(--glow))), inset 0 -1px 0 rgba(236, 255, 242, 0.92)'
                                    : '0 0 calc(12px * var(--glow)) rgba(34, 197, 94, calc(0.32 * var(--glow))), inset 0 -1px 0 rgba(74, 222, 128, 0.72)',
                                }
                              : isSealed
                                ? {
                                    boxShadow:
                                      'inset 0 -1px 0 rgba(236, 255, 242, 0.35)',
                                  }
                                : undefined
                          }
                        >
                          {isSealed ? (
                            <span
                              aria-hidden="true"
                              className="zd-core-glow text-[10px] leading-none text-[#ECFFF2]"
                            >
                              ✓
                            </span>
                          ) : (
                            <span
                              aria-hidden="true"
                              className={`h-1.5 w-1.5 shrink-0 transition-colors duration-200 motion-reduce:transition-none ${
                                !isRevealed
                                  ? 'bg-[#96AD9E]/30'
                                  : isSealingNow
                                    ? 'bg-[#ECFFF2]'
                                    : isOriginCutOff
                                      ? 'bg-[#96AD9E]/35'
                                      : 'bg-[#4ADE80]'
                              }`}
                            />
                          )}
                          <span>{node}</span>
                        </span>
                      </li>
                    );
                  })}
                </ol>
              </div>
            </div>

            {/* Outcome Fork Controls */}
            <div className="flex flex-wrap items-center gap-3">
              <button
                ref={reportBtnRef}
                type="button"
                data-interactive="true"
                aria-expanded={showReport}
                onClick={handleToggleReport}
                className="zd-btn-primary min-h-[44px] cursor-pointer px-4 text-xs font-semibold"
              >
                {showReport ? '[ hide report ]' : '[ report ]'}
              </button>
              <button
                type="button"
                data-interactive="true"
                disabled={patchPhase !== 'idle'}
                onClick={handleApplyPatch}
                className={`zd-btn-ghost min-h-[44px] px-4 text-xs font-medium ${
                  isPatching
                    ? 'cursor-default text-[#4ADE80] opacity-85'
                    : isPatched
                      ? 'cursor-default opacity-55'
                      : 'cursor-pointer'
                }`}
              >
                {isPatching
                  ? '[ patching… ]'
                  : isPatched
                    ? '[ patched ]'
                    : '[ patch ]'}
              </button>
              <button
                ref={newTargetBtnRef}
                type="button"
                data-interactive="true"
                onClick={handleNewTarget}
                className="zd-btn-ghost min-h-[44px] cursor-pointer px-4 text-xs font-medium"
              >
                [ new target ]
              </button>
            </div>

            {/* Inline Sanitized Technical Brief */}
            {showReport && (
              <div className="space-y-4 border-t border-[#22C55E]/20 pt-4 text-xs leading-relaxed">
                {visibleReportLines >= 1 && (
                  <div className="flex flex-wrap items-baseline justify-between gap-3">
                    <div>
                      <div className="font-semibold text-[#ECFFF2]">
                        Sanitized brief: {selectedTarget.name}
                      </div>
                      <div className="text-[#96AD9E]">
                        Session: zeroday@ops
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-5 tabular-nums text-[#4ADE80]">
                      <span>
                        Time to objective: {selectedTarget.timeToObjective}
                      </span>
                      <span>Severity: {selectedTarget.severity}</span>
                    </div>
                  </div>
                )}

                {visibleReportLines >= 2 && (
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <div className="mb-1 text-[#4ADE80]">Entry vector</div>
                      <p className="font-sans text-sm text-[#EBF4EE]">
                        {selectedTarget.entryVector}
                      </p>
                    </div>
                    <div>
                      <div className="mb-1 text-[#4ADE80]">Blast radius</div>
                      <p className="font-sans text-sm text-[#EBF4EE]">
                        {selectedTarget.blastRadius}
                      </p>
                    </div>
                  </div>
                )}

                {visibleReportLines >= 3 && (
                  <div>
                    <div className="mb-2 text-[#4ADE80]">
                      Remediation controls{' '}
                      {isPatched
                        ? '(applied and verified)'
                        : isPatching
                          ? '(applying live)'
                          : ''}
                    </div>

                    {patchPhase !== 'idle' && (
                      <div
                        aria-live="polite"
                        className="mb-3 flex flex-wrap items-center justify-between gap-3 bg-[#050B07]/65 px-3 py-2 text-xs"
                      >
                        <div className="flex items-center gap-2.5">
                          <span
                            aria-hidden="true"
                            className={`h-1.5 w-1.5 shrink-0 ${
                              isPatched ? 'bg-[#ECFFF2]' : 'bg-[#4ADE80]'
                            }`}
                          />
                          <span
                            className={
                              isPatched
                                ? 'zd-core-glow font-medium text-[#ECFFF2]'
                                : 'text-[#EBF4EE]'
                            }
                          >
                            {isPatched
                              ? 'All 3 controls verified. Perimeter hardened.'
                              : activePatchStep >= 0
                                ? `Applying control ${activePatchStep + 1}/3...`
                                : `Control ${sealedControls}/3 verified. Advancing sequence...`}
                          </span>
                        </div>
                        <span
                          translate="no"
                          className={
                            isPatched
                              ? 'zd-core-glow font-semibold text-[#ECFFF2]'
                              : 'font-semibold text-[#4ADE80]'
                          }
                        >
                          [ {patchStepDisplay}/3 ]
                        </span>
                      </div>
                    )}

                    <ol className="space-y-2 font-sans text-sm text-[#EBF4EE]">
                      {selectedTarget.fixes.map((fix, idx) => {
                        if (visibleReportLines < idx + 3) return null;
                        const isFixSealed = idx < sealedControls;
                        const isFixActive =
                          isPatching && activePatchStep === idx;

                        return (
                          <li
                            key={idx}
                            className={`-mx-2.5 flex items-start gap-3 px-2.5 py-1.5 transition-colors duration-200 motion-reduce:transition-none ${
                              isFixActive
                                ? 'bg-[#22C55E]/16'
                                : isFixSealed
                                  ? 'bg-[#ECFFF2]/5'
                                  : 'bg-transparent'
                            }`}
                          >
                            <span
                              translate="no"
                              className={`mt-0.5 shrink-0 font-mono text-xs tabular-nums ${
                                isFixSealed
                                  ? 'zd-core-glow text-[#ECFFF2]'
                                  : isFixActive
                                    ? 'zd-text-glow text-[#ECFFF2]'
                                    : 'text-[#4ADE80]'
                              }`}
                            >
                              {isFixSealed
                                ? '✓'
                                : isFixActive
                                  ? '>'
                                  : `${idx + 1}.`}
                            </span>

                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex flex-wrap items-baseline justify-between gap-2">
                                <span
                                  className={
                                    isFixSealed
                                      ? 'text-[#EBF4EE]/85'
                                      : 'text-[#EBF4EE]'
                                  }
                                >
                                  {fix}
                                </span>
                                {isFixActive && (
                                  <span
                                    translate="no"
                                    className="zd-text-glow shrink-0 font-mono text-[11px] font-semibold tracking-wider text-[#4ADE80]"
                                  >
                                    APPLYING
                                  </span>
                                )}
                                {isFixSealed && (
                                  <span
                                    translate="no"
                                    className="zd-core-glow shrink-0 font-mono text-[11px] font-semibold tracking-wider text-[#ECFFF2]"
                                  >
                                    [ SEALED ]
                                  </span>
                                )}
                              </div>

                              {isFixSealed && (
                                <div className="font-mono text-[11px] text-[#4ADE80]">
                                  <span
                                    aria-hidden="true"
                                    className="mr-1.5 text-[#22C55E]"
                                  >
                                    &gt;
                                  </span>
                                  {selectedTarget.patchChecks[idx]}
                                </div>
                              )}
                            </div>
                          </li>
                        );
                      })}
                    </ol>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
