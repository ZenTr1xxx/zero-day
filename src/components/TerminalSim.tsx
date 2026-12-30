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

export type TerminalStage = 'auth' | 'target' | 'confirm' | 'timing' | 'outcome';

export interface TerminalSimProps {
  embedded?: boolean;
  onStageChange?: (stage: TerminalStage) => void;
  onInputFocusChange?: (focused: boolean) => void;
  onActivityPulse?: (intensity: number) => void;
  onKeyPress?: (code: string) => void;
}

type PatchPhase = 'idle' | 'patching' | 'patched';
type TimerGroup =
  | 'timing-flash'
  | 'timing-hitstop'
  | 'cascade'
  | 'chain'
  | 'report'
  | 'patch'
  | 'focus';

interface TrackedTimer {
  id: number;
  group: TimerGroup;
}

interface LogEntry {
  id: number;
  tone: 'muted' | 'accent' | 'core';
  text: string;
}

const MAX_MISSES = 4;
const HITSTOP_MS = 180;
const TIMING_GRACE_MS = 260;

const STAGE_LABELS: Record<TerminalStage, string> = {
  auth: 'Sign in',
  target: 'Target',
  confirm: 'Authorize',
  timing: 'Timing lock',
  outcome: 'Outcome',
};

const CASCADE_BAR_LABELS: Record<1 | 2 | 3, string> = {
  1: 'TOKEN LOCKED',
  2: 'PIVOT VERIFIED',
  3: 'ACCESS_PATH_CONFIRMED',
};

/**
 * Interactive Red Team Terminal (zeroday@ops).
 * Supports both full keyboard typing and mouse/touch clicks (>=44px targets) at every step.
 * Timing Lock needle and numeric risk readout mutate DOM directly inside rAF (zero React setState per frame).
 */
export function TerminalSim({
  embedded = false,
  onStageChange,
  onInputFocusChange,
  onActivityPulse,
  onKeyPress,
}: TerminalSimProps = {}) {
  const [stage, setStage] = useState<TerminalStage>('auth');
  const [operatorInput, setOperatorInput] = useState('');
  const [operatorName, setOperatorName] = useState('guest');
  const [selectedTarget, setSelectedTarget] = useState<TerminalTarget>(
    TERMINAL_TARGETS[0],
  );
  const [confirmInput, setConfirmInput] = useState('');
  const [logs, setLogs] = useState<LogEntry[]>([
    {
      id: 1,
      tone: 'muted',
      text: 'Sandbox ready.',
    },
  ]);

  // Timing Lock discrete state (never mutated per-frame)
  const [hits, setHits] = useState(0);
  const [misses, setMisses] = useState(0);
  const [windowStartPct, setWindowStartPct] = useState(38);
  const [windowWidthPct, setWindowWidthPct] = useState(22);
  const [timingFlash, setTimingFlash] = useState<'none' | 'hit' | 'miss' | 'full'>(
    'none',
  );
  const [cascadeStep, setCascadeStep] = useState<0 | 1 | 2 | 3>(0);
  const [timingNote, setTimingNote] = useState(
    'Press Space, Enter, or click the bar when the needle enters the green window.',
  );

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
  const nextLogId = useRef(2);
  const stepEnteredAtRef = useRef(0);
  const timersRef = useRef<TrackedTimer[]>([]);
  const firstTargetBtnRef = useRef<HTMLButtonElement | null>(null);
  const confirmInputRef = useRef<HTMLInputElement | null>(null);
  const timingBarRef = useRef<HTMLButtonElement | null>(null);
  const reportBtnRef = useRef<HTMLButtonElement | null>(null);
  const newTargetBtnRef = useRef<HTMLButtonElement | null>(null);
  const terminalRootRef = useRef<HTMLDivElement | null>(null);
  const terminalInViewRef = useRef(false);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const needleRef = useRef<HTMLDivElement | null>(null);
  const riskDisplayRef = useRef<HTMLSpanElement | null>(null);
  const displayedRiskRef = useRef(TERMINAL_TARGETS[0].initialRisk);

  // Mutable animation refs read inside rAF
  const trackWidthRef = useRef(300);
  const needlePosRef = useRef(0.08);
  const needleDirRef = useRef(1);
  const hitsRef = useRef(0);
  const missesRef = useRef(0);
  const windowStartRef = useRef(38);
  const windowWidthRef = useRef(22);
  const hitstopUntilRef = useRef(0);
  const lockedDoneRef = useRef(false);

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
    setLogs((prev) => [...prev.slice(-6), { id, tone, text }]);
  }, []);

  const callbacksRef = useRef({
    onStageChange,
    onInputFocusChange,
    onActivityPulse,
    onKeyPress,
  });
  callbacksRef.current = {
    onStageChange,
    onInputFocusChange,
    onActivityPulse,
    onKeyPress,
  };

  const enterStage = useCallback((next: TerminalStage) => {
    stepEnteredAtRef.current = performance.now();
    setStage(next);
    callbacksRef.current.onStageChange?.(next);
    callbacksRef.current.onActivityPulse?.(0.32);
  }, []);

  // Track whether terminal is visible in viewport so global Space never hijacks scrolling off-screen
  useEffect(() => {
    const root = terminalRootRef.current;
    if (!root) return;
    const io = new IntersectionObserver(
      (entries) => {
        terminalInViewRef.current = entries[0]?.isIntersecting ?? false;
      },
      { threshold: 0.1 },
    );
    io.observe(root);
    return () => io.disconnect();
  }, []);

  // Measure Timing Lock track synchronously on entry and keep synced via ResizeObserver
  useEffect(() => {
    const track = trackRef.current;
    if (!track || stage !== 'timing') return;

    const initialW = Math.max(80, track.clientWidth);
    trackWidthRef.current = initialW;
    if (needleRef.current) {
      const px = needlePosRef.current * Math.max(0, initialW - 4);
      needleRef.current.style.transform = `translate3d(${px.toFixed(2)}px, 0, 0)`;
    }

    const ro = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry) {
        trackWidthRef.current = Math.max(80, entry.contentRect.width);
      }
    });
    ro.observe(track);
    return () => ro.disconnect();
  }, [stage]);

  // Smooth rAF sweeper loop for Timing Lock (zero React setState inside rAF)
  useEffect(() => {
    if (stage !== 'timing') return;

    const reduced = prefersReducedMotion();
    let rafId = 0;
    let lastTime = performance.now();

    const tick = (now: number) => {
      rafId = 0;
      if (document.hidden || lockedDoneRef.current) return;

      // Freeze needle cleanly during Hit 1 hitstop
      if (now < hitstopUntilRef.current) {
        lastTime = now;
        rafId = requestAnimationFrame(tick);
        return;
      }

      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      const baseSpeed = reduced ? 0.42 : hitsRef.current === 0 ? 0.72 : 0.94;
      let pos = needlePosRef.current + needleDirRef.current * baseSpeed * dt;
      if (pos >= 0.985) {
        pos = 0.985;
        needleDirRef.current = -1;
      } else if (pos <= 0.015) {
        pos = 0.015;
        needleDirRef.current = 1;
      }
      needlePosRef.current = pos;

      if (needleRef.current) {
        const px = pos * Math.max(0, trackWidthRef.current - 4);
        needleRef.current.style.transform = `translate3d(${px.toFixed(2)}px, 0, 0)`;
      }

      rafId = requestAnimationFrame(tick);
    };

    const handleVisibility = () => {
      if (!document.hidden && !lockedDoneRef.current && !rafId) {
        lastTime = performance.now();
        rafId = requestAnimationFrame(tick);
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    rafId = requestAnimationFrame(tick);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [stage]);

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

  // Step 1: Operator sign-in
  const handleAuthSubmit = (e: FormEvent) => {
    e.preventDefault();
    clearAllTimers();
    const cleaned = operatorInput.trim().slice(0, 28) || 'guest';
    setOperatorName(cleaned);
    appendLog(`operator signed in as ${cleaned}`, 'accent');
    enterStage('target');
    scheduleTimer(
      () => {
        firstTargetBtnRef.current?.focus({ preventScroll: true });
      },
      20,
      'focus',
    );
  };

  // Step 2: Select target
  const handleSelectTarget = useCallback(
    (target: TerminalTarget) => {
      clearAllTimers();
      setSelectedTarget(target);
      setConfirmInput('');
      appendLog(
        `target queued: [${target.key}] ${target.name} (${target.cidr})`,
        'muted',
      );
      enterStage('confirm');
      scheduleTimer(
        () => {
          confirmInputRef.current?.focus({ preventScroll: true });
        },
        20,
        'focus',
      );
    },
    [appendLog, clearAllTimers, enterStage, scheduleTimer],
  );

  // Start Timing Lock
  const startTimingLock = useCallback(() => {
    clearAllTimers();
    hitsRef.current = 0;
    missesRef.current = 0;
    lockedDoneRef.current = false;
    hitstopUntilRef.current = 0;
    needlePosRef.current = 0.08;
    needleDirRef.current = 1;
    windowStartRef.current = 38;
    windowWidthRef.current = 22;

    setHits(0);
    setMisses(0);
    setWindowStartPct(38);
    setWindowWidthPct(22);
    setTimingFlash('none');
    setCascadeStep(0);
    setTimingNote(
      'Press Space, Enter, or click the bar when the needle enters the green window.',
    );
    setShowReport(false);
    setVisibleReportLines(0);
    setRevealedChainCount(0);
    setPatchPhase('idle');
    setActivePatchStep(-1);
    setSealedControls(0);

    appendLog('authorization confirmed [Y]: calibrating timing lock', 'accent');
    enterStage('timing');
    scheduleTimer(
      () => {
        timingBarRef.current?.focus({ preventScroll: true });
      },
      20,
      'focus',
    );
  }, [appendLog, clearAllTimers, enterStage, scheduleTimer]);

  // Step 3: Linux [Y/n] confirm or abort
  const handleConfirmDecision = useCallback(
    (decision: 'yes' | 'no') => {
      if (decision === 'yes') {
        startTimingLock();
      } else {
        clearAllTimers();
        appendLog(
          `simulation aborted by ${operatorName} [n]: target lock released`,
          'muted',
        );
        setConfirmInput('');
        enterStage('target');
        scheduleTimer(
          () => {
            firstTargetBtnRef.current?.focus({ preventScroll: true });
          },
          20,
          'focus',
        );
      }
    },
    [appendLog, clearAllTimers, enterStage, operatorName, scheduleTimer, startTimingLock],
  );

  const handleConfirmSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (
      performance.now() - stepEnteredAtRef.current < TIMING_GRACE_MS &&
      confirmInput === ''
    ) {
      return;
    }
    const val = confirmInput.trim().toLowerCase();
    if (val === '' || val === 'y' || val === 'yes') {
      handleConfirmDecision('yes');
    } else if (val === 'n' || val === 'no') {
      handleConfirmDecision('no');
    } else {
      appendLog(`unrecognized input "${val}": enter Y or n`, 'muted');
      setConfirmInput('');
    }
  };

  // Finish Timing Lock with staged live breach confirmation cascade -> Outcome Fork
  const completeTimingLock = useCallback(
    (reason: 'manual' | 'auto-skip' | 'auto-misses') => {
      if (lockedDoneRef.current) return;
      clearTimerGroup('timing-flash');
      clearTimerGroup('timing-hitstop');
      clearTimerGroup('cascade');

      lockedDoneRef.current = true;
      hitstopUntilRef.current = 0;
      hitsRef.current = 2;
      setHits(2);
      setTimingFlash('full');
      setCascadeStep(1);

      const token = selectedTarget.tokenTarget;
      const pivotFrom = selectedTarget.attackChainNodes[2];
      const pivotTo = selectedTarget.attackChainNodes[3];
      const reduced = prefersReducedMotion();

      const openOutcome = () => {
        displayedRiskRef.current = selectedTarget.initialRisk;
        setLiveRisk(selectedTarget.initialRisk);
        setPatchPhase('idle');
        setActivePatchStep(-1);
        setSealedControls(0);
        setShowReport(false);
        setVisibleReportLines(0);
        setStatusFlipCount((c) => c + 1);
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
      };

      if (reduced) {
        appendLog(`token locked (${token})`, 'core');
        appendLog(`pivot verified: ${pivotFrom} -> ${pivotTo}`, 'accent');
        appendLog('ACCESS_PATH_CONFIRMED', 'core');
        setCascadeStep(3);
        setTimingNote('ACCESS_PATH_CONFIRMED.');
        openOutcome();
        return;
      }

      const prefix =
        reason === 'auto-misses'
          ? 'Auto-calibration engaged. '
          : reason === 'auto-skip'
            ? 'Auto-run engaged. '
            : '';

      setTimingNote(`${prefix}Token locked (${token}). Verifying lateral pivot...`);
      appendLog(`token locked (${token})`, 'core');

      scheduleTimer(
        () => {
          setCascadeStep(2);
          setTimingNote(`Pivot verified: ${pivotFrom} -> ${pivotTo}.`);
          appendLog(`pivot verified: ${pivotFrom} -> ${pivotTo}`, 'accent');
        },
        280,
        'cascade',
      );

      scheduleTimer(
        () => {
          setCascadeStep(3);
          setTimingNote('ACCESS_PATH_CONFIRMED.');
          appendLog('ACCESS_PATH_CONFIRMED', 'core');
        },
        560,
        'cascade',
      );

      scheduleTimer(
        () => {
          openOutcome();
        },
        760,
        'cascade',
      );
    },
    [
      appendLog,
      clearTimerGroup,
      enterStage,
      scheduleTimer,
      selectedTarget.attackChainNodes,
      selectedTarget.initialRisk,
      selectedTarget.tokenTarget,
    ],
  );

  // Timing Lock hit attempt
  const handleTimingStrike = useCallback(() => {
    if (stage !== 'timing' || lockedDoneRef.current) return;
    const now = performance.now();
    // Ignore accidental Enter carry-over from [Y/n] and double-strikes during Hit 1 hitstop
    if (now - stepEnteredAtRef.current < TIMING_GRACE_MS) return;
    if (now < hitstopUntilRef.current) return;

    clearTimerGroup('timing-flash');

    const currentHits = hitsRef.current;
    const widthPct = windowWidthRef.current;
    const startPct = windowStartRef.current;
    const needlePct = needlePosRef.current * 100;
    const isHit =
      needlePct >= startPct - 1.2 && needlePct <= startPct + widthPct + 1.2;

    if (isHit) {
      if (currentHits === 0) {
        hitsRef.current = 1;
        setHits(1);
        hitstopUntilRef.current = now + HITSTOP_MS;
        setTimingFlash('hit');
        callbacksRef.current.onActivityPulse?.(0.75);
        setTimingNote(
          'Lock 1/2 captured. Narrow window active for final confirmation.',
        );
        appendLog('timing lock [1/2] captured: half-token decrypted', 'accent');

        const nextStart = startPct < 45 ? 58 : 24;
        clearTimerGroup('timing-hitstop');
        scheduleTimer(
          () => {
            if (lockedDoneRef.current) return;
            windowStartRef.current = nextStart;
            windowWidthRef.current = 14;
            setWindowStartPct(nextStart);
            setWindowWidthPct(14);
            setTimingFlash('none');
          },
          HITSTOP_MS,
          'timing-hitstop',
        );
      } else {
        callbacksRef.current.onActivityPulse?.(1.0);
        completeTimingLock('manual');
      }
    } else {
      const nextMisses = missesRef.current + 1;
      missesRef.current = nextMisses;
      setMisses(nextMisses);
      setTimingFlash('miss');
      callbacksRef.current.onActivityPulse?.(0.22);

      if (nextMisses >= MAX_MISSES) {
        callbacksRef.current.onActivityPulse?.(0.85);
        completeTimingLock('auto-misses');
      } else {
        setTimingNote(
          `Offset detected (${nextMisses}/${MAX_MISSES}). Try again or select Skip / auto-run.`,
        );
        scheduleTimer(
          () => {
            if (!lockedDoneRef.current) setTimingFlash('none');
          },
          220,
          'timing-flash',
        );
      }
    }
  }, [appendLog, clearTimerGroup, completeTimingLock, scheduleTimer, stage]);

  // Step 5: Animated [ report ] dossier printout toggle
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

  // Step 5: Staged live [ patch ] execution sequence
  const handleApplyPatch = useCallback(() => {
    if (patchPhase !== 'idle') return;

    clearTimerGroup('report');
    clearTimerGroup('chain');
    clearTimerGroup('patch');

    // Ensure full dossier and attack chain are immediately visible while fixes execute live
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

    const step1Risk = Math.round(selectedTarget.initialRisk * 0.63);
    const step2Risk = Math.round(selectedTarget.initialRisk * 0.23);

    // Step 1 (~0ms -> 480ms)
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

    // Step 2 (~520ms -> 1020ms)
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

    // Step 3 (~1060ms -> 1560ms)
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

    // Complete (~1720ms, synced with final 0% risk drain)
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
    patchPhase,
    scheduleTimer,
    selectedTarget.initialRisk,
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
    setCascadeStep(0);
    appendLog(`ready for next authorized target (${operatorName})`, 'muted');
    enterStage('target');
    scheduleTimer(
      () => {
        firstTargetBtnRef.current?.focus({ preventScroll: true });
      },
      20,
      'focus',
    );
  }, [appendLog, clearAllTimers, enterStage, operatorName, scheduleTimer]);

  // Keyboard shortcuts scoped to the terminal container
  const handleTerminalKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    callbacksRef.current.onKeyPress?.(e.code);
    if (e.repeat) return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    const isTypingInput = tag === 'INPUT' || tag === 'TEXTAREA';

    if (stage === 'target' && !isTypingInput) {
      if (e.key === '1' || e.key === '2' || e.key === '3') {
        e.preventDefault();
        const found = TERMINAL_TARGETS.find((t) => t.key === e.key);
        if (found) handleSelectTarget(found);
      }
    } else if (stage === 'timing') {
      if (e.key === ' ' || e.key === 'Enter') {
        const btn = (e.target as HTMLElement | null)?.closest(
          '[data-skip-btn="true"]',
        );
        if (btn) return;
        e.preventDefault();
        handleTimingStrike();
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

  // Global Space/Enter convenience during Timing Lock ONLY when terminal is in viewport
  useEffect(() => {
    if (stage !== 'timing') return;
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.repeat) return;
      if (e.key !== ' ' && e.key !== 'Enter') return;
      if (!terminalInViewRef.current) return;

      const activeEl = document.activeElement as HTMLElement | null;
      if (activeEl?.closest('form[data-scope-form="true"]')) return;
      if (activeEl?.closest('[data-skip-btn="true"]')) return;
      if (activeEl?.closest('[data-timing-btn="true"]')) return;
      if (
        activeEl &&
        activeEl !== document.body &&
        !terminalRootRef.current?.contains(activeEl)
      ) {
        return;
      }
      e.preventDefault();
      callbacksRef.current.onKeyPress?.(e.code);
      handleTimingStrike();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleTimingStrike, stage]);

  // Derived scrambled token display during Timing Lock
  const halfLen = Math.ceil(selectedTarget.tokenTarget.length / 2);
  const partialToken =
    hits === 0
      ? 'X9$K_7#Q_0M4R'
      : hits === 1
        ? `${selectedTarget.tokenTarget.slice(0, halfLen)}#7$Q`
        : selectedTarget.tokenTarget;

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
      {/* Terminal Chrome Bar */}
      <div
        className={
          embedded
            ? 'flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[#22C55E]/22 bg-[#040a06]/75 px-6 pt-3.5 pb-2.5 text-xs'
            : 'flex flex-wrap items-center justify-between gap-2 border-b border-[#22C55E]/18 bg-[#050B07]/60 px-4 py-3 text-xs sm:px-6'
        }
      >
        <span translate="no" className="zd-text-glow font-semibold text-[#EBF4EE]">
          zeroday@ops:~
        </span>
        <div className="flex items-center gap-4 text-[#96AD9E]">
          <span translate="no">
            Operator:{' '}
            <strong className="font-medium text-[#EBF4EE]">{operatorName}</strong>
          </span>
          <span className="text-[#4ADE80]">{STAGE_LABELS[stage]}</span>
        </div>
      </div>

      {/* Terminal Body */}
      <div
        className={
          embedded
            ? 'zd-crt-screen-scroll min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-4 text-[13px]'
            : 'space-y-6 px-4 py-5 text-sm sm:p-6'
        }
      >
        {/* Compact telemetry log */}
        <div
          aria-live="polite"
          className={
            embedded
              ? 'space-y-0.5 border-b border-[#22C55E]/20 pb-3 text-[11px] leading-relaxed'
              : 'space-y-1 border-b border-[#22C55E]/18 pb-4 text-xs leading-relaxed'
          }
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

        {/* STEP 1: Operator Sign-In */}
        {stage === 'auth' && (
          <form onSubmit={handleAuthSubmit} className="space-y-4">
            <div className="space-y-1">
              <label
                htmlFor="zd-operator-input"
                className="block text-sm text-[#EBF4EE]"
              >
                Enter operator name
              </label>
              <p className="text-xs text-[#96AD9E]">
                Leave blank and press Enter to continue as{' '}
                <code translate="no" className="text-[#EBF4EE]">
                  guest
                </code>
                .
              </p>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <div className="relative flex-1">
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-[#22C55E]"
                >
                  &gt;
                </span>
                <input
                  id="zd-operator-input"
                  name="operator"
                  type="text"
                  autoComplete="off"
                  spellCheck={false}
                  maxLength={28}
                  value={operatorInput}
                  onChange={(e) => setOperatorInput(e.target.value)}
                  placeholder="guest"
                  className="min-h-[44px] w-full border-b border-[#22C55E]/40 bg-[#050B07]/60 py-2 pr-3 pl-8 text-sm text-[#ECFFF2] placeholder:text-[#96AD9E]/55 transition-colors duration-150 focus:border-[#ECFFF2]"
                />
              </div>

              <button
                type="submit"
                data-interactive="true"
                className="zd-btn-primary min-h-[44px] cursor-pointer px-5 text-xs font-semibold"
              >
                Continue
              </button>
            </div>
          </form>
        )}

        {/* STEP 2: Target Selection */}
        {stage === 'target' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="text-sm text-[#EBF4EE]">
                Select target{' '}
                <span translate="no" className="text-[#4ADE80]">
                  [1-3]
                </span>
              </p>
              <span className="text-xs text-[#96AD9E]">Press 1, 2, or 3</span>
            </div>

            <div className="space-y-3" role="group" aria-label="Simulation targets">
              {TERMINAL_TARGETS.map((target, idx) => (
                <button
                  key={target.id}
                  ref={idx === 0 ? firstTargetBtnRef : undefined}
                  type="button"
                  data-interactive="true"
                  onClick={() => handleSelectTarget(target)}
                  className="group flex min-h-14 w-full cursor-pointer flex-col justify-between gap-1 bg-[#050B07]/60 px-4 py-3 text-left transition-colors duration-150 hover:bg-[#22C55E]/14 sm:flex-row sm:items-center"
                >
                  <div className="flex items-baseline gap-3">
                    <span
                      translate="no"
                      className="shrink-0 text-xs font-semibold text-[#4ADE80] group-hover:text-[#ECFFF2]"
                    >
                      [{target.key}]
                    </span>
                    <div>
                      <div className="font-semibold text-[#EBF4EE] group-hover:text-[#ECFFF2]">
                        {target.name}
                      </div>
                      <div className="text-xs text-[#96AD9E]">{target.subtitle}</div>
                    </div>
                  </div>
                  <span
                    translate="no"
                    className="pl-8 text-xs tabular-nums text-[#4ADE80]/85 sm:pl-0"
                  >
                    {target.cidr}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* STEP 3: Linux [Y/n] Confirmation */}
        {stage === 'confirm' && (
          <form onSubmit={handleConfirmSubmit} className="space-y-5">
            <div className="bg-[#050B07]/60 px-4 py-3 text-xs text-[#96AD9E]">
              {selectedTarget.telemetryLines.map((line, idx) => (
                <div key={idx} className="py-0.5">
                  <span aria-hidden="true" className="mr-2 text-[#4ADE80]">
                    [recon]
                  </span>
                  {line}
                </div>
              ))}
            </div>

            <div className="space-y-1">
              <label
                htmlFor="zd-confirm-input"
                className="block text-sm text-[#EBF4EE]"
              >
                Authorize simulation on{' '}
                <strong className="zd-text-glow font-semibold text-[#ECFFF2]">
                  {selectedTarget.name}
                </strong>
                ?{' '}
                <span translate="no" className="text-[#4ADE80]">
                  [Y/n]
                </span>
              </label>
              <p className="text-xs text-[#96AD9E]">
                Press Enter to confirm, or type n to abort.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="relative w-28">
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[#22C55E]"
                >
                  &gt;
                </span>
                <input
                  ref={confirmInputRef}
                  id="zd-confirm-input"
                  name="confirm"
                  type="text"
                  autoComplete="off"
                  spellCheck={false}
                  maxLength={3}
                  value={confirmInput}
                  onChange={(e) => setConfirmInput(e.target.value)}
                  placeholder="Y"
                  className="min-h-[44px] w-full border-b border-[#22C55E]/40 bg-[#050B07]/60 py-2 pr-3 pl-8 text-sm text-[#ECFFF2] placeholder:text-[#96AD9E]/55 transition-colors duration-150 focus:border-[#ECFFF2]"
                />
              </div>

              <button
                type="button"
                data-interactive="true"
                onClick={() => handleConfirmDecision('yes')}
                className="zd-btn-primary min-h-[44px] cursor-pointer px-5 text-xs font-semibold"
              >
                [ Y ] Confirm
              </button>

              <button
                type="button"
                data-interactive="true"
                onClick={() => handleConfirmDecision('no')}
                className="zd-btn-ghost min-h-[44px] cursor-pointer px-4 text-xs font-medium"
              >
                [ n ] Abort
              </button>
            </div>
          </form>
        )}

        {/* STEP 4: Timing Lock Micro-Game */}
        {stage === 'timing' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-3">
                <span className="text-[#96AD9E]">Token lock:</span>
                <ScrambleText
                  text={partialToken}
                  trigger={hits}
                  durationMs={420}
                  className="zd-core-glow font-semibold tracking-wider text-[#ECFFF2]"
                />
              </div>
              <div className="flex items-center gap-4 tabular-nums">
                <span className="text-[#4ADE80]">Hits: {hits}/2</span>
                <span className="text-[#96AD9E]">
                  Misses: {misses}/{MAX_MISSES}
                </span>
              </div>
            </div>

            {/* Luminous CRT Timing Track (20px flat-edged horizontal bar + scanlines) */}
            <button
              ref={timingBarRef}
              type="button"
              data-interactive="true"
              data-timing-btn="true"
              aria-busy={timingFlash === 'full'}
              aria-label="Timing Lock bar. Press Space, Enter, or click when the vertical needle is inside the glowing green target window."
              onClick={handleTimingStrike}
              className="flex min-h-[44px] w-full cursor-pointer items-center text-left"
            >
              <div
                ref={trackRef}
                className={`zd-crt-bar relative h-5 w-full overflow-hidden transition-[border-color,box-shadow] duration-150 ${
                  timingFlash === 'full'
                    ? 'zd-crt-bar-full'
                    : timingFlash === 'hit'
                      ? 'zd-crt-bar-hit'
                      : timingFlash === 'miss'
                        ? 'border-[#96AD9E]/70'
                        : ''
                }`}
              >
                {timingFlash === 'full' ? (
                  <div
                    className="absolute inset-0 flex items-center justify-center"
                    style={{
                      background:
                        'linear-gradient(90deg, #22C55E 0%, #4ADE80 55%, #ECFFF2 100%)',
                    }}
                  >
                    {cascadeStep !== 0 && (
                      <span
                        translate="no"
                        className="relative z-10 text-[10px] font-bold tracking-[0.18em] text-[#050B07]"
                      >
                        {CASCADE_BAR_LABELS[cascadeStep]}
                      </span>
                    )}
                  </div>
                ) : (
                  /* Instant visual + hitbox sync: zero width/left CSS transition */
                  <div
                    className="absolute top-0 bottom-0"
                    style={{
                      left: `${windowStartPct}%`,
                      width: `${windowWidthPct}%`,
                      background:
                        'linear-gradient(90deg, rgba(34,197,94,0.72) 0%, rgba(74,222,128,0.92) 50%, rgba(34,197,94,0.72) 100%)',
                      boxShadow:
                        '0 0 calc(16px * var(--glow)) rgba(34, 197, 94, 0.85)',
                    }}
                  >
                    <span
                      aria-hidden="true"
                      className="absolute top-0 bottom-0 left-0 w-[2px] bg-[#ECFFF2]"
                    />
                    <span
                      aria-hidden="true"
                      className="absolute top-0 right-0 bottom-0 w-[2px] bg-[#ECFFF2]"
                    />
                  </div>
                )}

                <div
                  aria-hidden="true"
                  className="zd-crt-bar-scanlines pointer-events-none absolute inset-0"
                />

                <div
                  ref={needleRef}
                  aria-hidden="true"
                  className={`pointer-events-none absolute top-0 bottom-0 left-0 w-[4px] bg-[#ECFFF2] transition-opacity duration-150 ${
                    timingFlash === 'full' ? 'opacity-0' : 'opacity-100'
                  }`}
                  style={{
                    willChange: 'transform',
                    boxShadow:
                      '0 0 calc(10px * var(--glow)) rgba(236, 255, 242, 0.95), 0 0 calc(18px * var(--glow)) rgba(34, 197, 94, 0.9)',
                  }}
                />
              </div>
            </button>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <p aria-live="polite" className="text-xs text-[#96AD9E]">
                {timingNote}
              </p>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  data-interactive="true"
                  data-timing-btn="true"
                  disabled={timingFlash === 'full'}
                  onClick={handleTimingStrike}
                  className={`zd-btn-primary min-h-[44px] px-4 text-xs font-semibold ${
                    timingFlash === 'full'
                      ? 'cursor-default opacity-65'
                      : 'cursor-pointer'
                  }`}
                >
                  Lock signal
                </button>
                <button
                  type="button"
                  data-interactive="true"
                  data-skip-btn="true"
                  disabled={timingFlash === 'full'}
                  onClick={() => completeTimingLock('auto-skip')}
                  className={`zd-btn-ghost min-h-[44px] px-4 text-xs text-[#96AD9E] ${
                    timingFlash === 'full'
                      ? 'cursor-default opacity-50'
                      : 'cursor-pointer'
                  }`}
                >
                  Skip / auto-run
                </button>
              </div>
            </div>
          </div>
        )}

        {/* STEP 5: Final Outcome Fork */}
        {stage === 'outcome' && (
          <div className="space-y-5">
            {/* Recessed summary strip (zero inner border box) */}
            <div className="space-y-4 bg-[#050B07]/60 p-4 sm:p-5">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-2">
                  <div className="text-xs text-[#96AD9E]">
                    Target:{' '}
                    <span className="text-[#EBF4EE]">{selectedTarget.name}</span>
                  </div>
                  <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                    <ScrambleText
                      text={isPatched ? 'HARDENED' : 'SIMULATED BREACH'}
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
                <div className="w-full sm:w-52">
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

              {/* Visual Attack Chain Strip (hairline divider only, zero nested box borders) */}
              <div
                aria-label="Simulated attack chain"
                className="border-t border-[#22C55E]/18 pt-4"
              >
                <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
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
                              style={
                                isRevealed && !isOriginCutOff
                                  ? {
                                      boxShadow: isSealingNow
                                        ? '0 0 calc(10px * var(--glow)) rgba(236, 255, 242, calc(0.95 * var(--glow)))'
                                        : '0 0 calc(8px * var(--glow)) rgba(74, 222, 128, calc(0.9 * var(--glow)))',
                                    }
                                  : undefined
                              }
                            />
                          )}
                          <span>{node}</span>
                          {isSealed && <span className="sr-only"> (sealed)</span>}
                          {isSealingNow && (
                            <span className="sr-only"> (sealing)</span>
                          )}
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

            {/* Inline Sanitized Technical Brief (hairline divider, no outer border box) */}
            {showReport && (
              <div className="space-y-5 border-t border-[#22C55E]/20 pt-5 text-xs leading-relaxed">
                {visibleReportLines >= 1 && (
                  <div className="flex flex-wrap items-baseline justify-between gap-3">
                    <div>
                      <div className="font-semibold text-[#ECFFF2]">
                        Sanitized brief: {selectedTarget.name}
                      </div>
                      <div className="text-[#96AD9E]">
                        Authorized by: {operatorName}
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
                  <div className="grid gap-5 sm:grid-cols-2">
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
                    <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                      <div className="text-[#4ADE80]">
                        Remediation controls{' '}
                        {isPatched
                          ? '(applied and verified)'
                          : isPatching
                            ? '(applying live)'
                            : ''}
                      </div>
                    </div>

                    {/* Live Hardening Status Line + segmented CRT progress indicator */}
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
                            style={{
                              boxShadow:
                                '0 0 calc(8px * var(--glow)) rgba(236, 255, 242, calc(0.85 * var(--glow)))',
                            }}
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

                        <div className="flex items-center gap-2.5 tabular-nums">
                          <div
                            aria-hidden="true"
                            className="flex items-center gap-1"
                          >
                            {[0, 1, 2].map((segIdx) => {
                              const segSealed = segIdx < sealedControls;
                              const segActive =
                                isPatching && activePatchStep === segIdx;
                              return (
                                <span
                                  key={segIdx}
                                  className={`relative block h-2.5 w-7 overflow-hidden transition-[background-color,box-shadow] duration-200 motion-reduce:transition-none ${
                                    segSealed
                                      ? 'bg-[#ECFFF2]'
                                      : segActive
                                        ? 'bg-[#22C55E]'
                                        : 'bg-[#22C55E]/18'
                                  }`}
                                  style={
                                    segSealed
                                      ? {
                                          background:
                                            'linear-gradient(90deg, #22C55E 0%, #4ADE80 45%, #ECFFF2 100%)',
                                          boxShadow:
                                            '0 0 calc(10px * var(--glow)) rgba(74, 222, 128, calc(0.75 * var(--glow)))',
                                        }
                                      : segActive
                                        ? {
                                            boxShadow:
                                              '0 0 calc(10px * var(--glow)) rgba(34, 197, 94, calc(0.85 * var(--glow)))',
                                          }
                                        : undefined
                                  }
                                >
                                  <span className="zd-crt-bar-scanlines pointer-events-none absolute inset-0" />
                                </span>
                              );
                            })}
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
