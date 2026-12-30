import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import { TERMINAL_TARGETS, type TerminalTarget } from '../data/content';
import { ScrambleText, prefersReducedMotion } from '../utils/scramble';

type TerminalStage = 'auth' | 'target' | 'confirm' | 'timing' | 'outcome';

interface LogEntry {
  id: number;
  tone: 'muted' | 'accent' | 'core';
  text: string;
}

const MAX_MISSES = 4;

/**
 * Interactive Red Team Terminal (zeroday@ops).
 * Supports both full keyboard typing and mouse/touch clicks (>=44px targets) at every step.
 * Timing Lock needle runs on rAF mutating a DOM transform directly — zero React state updates per frame.
 */
export function TerminalSim() {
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
      text: 'session initialized // isolated sandbox telemetry active',
    },
  ]);

  // Timing Lock discrete state (never mutated per-frame)
  const [hits, setHits] = useState(0);
  const [misses, setMisses] = useState(0);
  const [windowStartPct, setWindowStartPct] = useState(38);
  const [timingFlash, setTimingFlash] = useState<'none' | 'hit' | 'miss' | 'full'>(
    'none',
  );
  const [timingNote, setTimingNote] = useState(
    'Press Space, Enter, or tap the bar when the needle crosses the violet band.',
  );

  // Outcome Fork discrete state
  const [showReport, setShowReport] = useState(false);
  const [patched, setPatched] = useState(false);
  const [statusFlipCount, setStatusFlipCount] = useState(0);

  // Refs for zero-lag animation & focus management
  const nextLogId = useRef(2);
  const stepEnteredAtRef = useRef(0);
  const firstTargetBtnRef = useRef<HTMLButtonElement | null>(null);
  const confirmInputRef = useRef<HTMLInputElement | null>(null);
  const timingBarRef = useRef<HTMLButtonElement | null>(null);
  const reportBtnRef = useRef<HTMLButtonElement | null>(null);
  const terminalRootRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const needleRef = useRef<HTMLDivElement | null>(null);

  // Mutable animation refs read inside rAF
  const trackWidthRef = useRef(300);
  const needlePosRef = useRef(0.08); // normalized [0..1]
  const needleDirRef = useRef(1);
  const hitsRef = useRef(0);
  const missesRef = useRef(0);
  const windowStartRef = useRef(38);
  const lockedDoneRef = useRef(false);
  const resolveTimerRef = useRef<number | null>(null);

  const appendLog = useCallback((text: string, tone: LogEntry['tone'] = 'muted') => {
    const id = nextLogId.current++;
    setLogs((prev) => [...prev.slice(-7), { id, tone, text }]);
  }, []);

  const enterStage = useCallback((next: TerminalStage) => {
    stepEnteredAtRef.current = performance.now();
    setStage(next);
  }, []);

  // Measure Timing Lock track via ResizeObserver (never getBoundingClientRect inside rAF)
  useEffect(() => {
    const track = trackRef.current;
    if (!track || stage !== 'timing') return;

    const ro = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry) {
        trackWidthRef.current = Math.max(80, entry.contentRect.width);
      }
    });
    ro.observe(track);
    return () => ro.disconnect();
  }, [stage]);

  // Smooth rAF sweeper loop for Timing Lock — zero React setState inside rAF
  useEffect(() => {
    if (stage !== 'timing') return;

    const reduced = prefersReducedMotion();
    let rafId = 0;
    let lastTime = performance.now();

    const tick = (now: number) => {
      rafId = 0;
      if (document.hidden || lockedDoneRef.current) return;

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

  useEffect(() => {
    return () => {
      if (resolveTimerRef.current) {
        window.clearTimeout(resolveTimerRef.current);
      }
    };
  }, []);

  // Step 1: Operator sign-in
  const handleAuthSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = operatorInput.trim().slice(0, 28) || 'guest';
    setOperatorName(cleaned);
    appendLog(`operator authenticated as ${cleaned}`, 'accent');
    enterStage('target');
    window.setTimeout(() => {
      firstTargetBtnRef.current?.focus({ preventScroll: true });
    }, 20);
  };

  // Step 2: Select target
  const handleSelectTarget = useCallback(
    (target: TerminalTarget) => {
      setSelectedTarget(target);
      setConfirmInput('');
      appendLog(`target queued: [${target.key}] ${target.name} (${target.cidr})`, 'muted');
      enterStage('confirm');
      window.setTimeout(() => {
        confirmInputRef.current?.focus({ preventScroll: true });
      }, 20);
    },
    [appendLog, enterStage],
  );

  // Start Timing Lock
  const startTimingLock = useCallback(() => {
    hitsRef.current = 0;
    missesRef.current = 0;
    lockedDoneRef.current = false;
    needlePosRef.current = 0.08;
    needleDirRef.current = 1;
    windowStartRef.current = 38;

    setHits(0);
    setMisses(0);
    setWindowStartPct(38);
    setTimingFlash('none');
    setTimingNote(
      'Press Space, Enter, or tap the bar when the needle crosses the violet band.',
    );
    setShowReport(false);
    setPatched(false);

    appendLog(`authorization confirmed [Y] — calibrating timing lock…`, 'accent');
    enterStage('timing');
    window.setTimeout(() => {
      timingBarRef.current?.focus({ preventScroll: true });
    }, 20);
  }, [appendLog, enterStage]);

  // Step 3: Linux [Y/n] confirm or abort
  const handleConfirmDecision = useCallback(
    (decision: 'yes' | 'no') => {
      if (decision === 'yes') {
        startTimingLock();
      } else {
        appendLog(
          `simulation aborted by ${operatorName} [n] — target lock released`,
          'muted',
        );
        setConfirmInput('');
        enterStage('target');
        window.setTimeout(() => {
          firstTargetBtnRef.current?.focus({ preventScroll: true });
        }, 20);
      }
    },
    [appendLog, enterStage, operatorName, startTimingLock],
  );

  const handleConfirmSubmit = (e: FormEvent) => {
    e.preventDefault();
    // Ignore stray Enter immediately following a rapid "1 + Enter" target selection
    if (performance.now() - stepEnteredAtRef.current < 260 && confirmInput === '') {
      return;
    }
    const val = confirmInput.trim().toLowerCase();
    if (val === '' || val === 'y' || val === 'yes') {
      handleConfirmDecision('yes');
    } else if (val === 'n' || val === 'no') {
      handleConfirmDecision('no');
    } else {
      appendLog(`unrecognized input "${val}" — enter Y or n`, 'muted');
      setConfirmInput('');
    }
  };

  // Finish Timing Lock -> Outcome Fork
  const completeTimingLock = useCallback(
    (reason: 'manual' | 'auto-skip' | 'auto-misses') => {
      if (lockedDoneRef.current) return;
      lockedDoneRef.current = true;
      setTimingFlash('full');
      setHits(2);
      hitsRef.current = 2;

      if (reason === 'manual') {
        setTimingNote('Lock confirmed — ACCESS_PATH_CONFIRMED.');
        appendLog(
          `token resolved (${selectedTarget.tokenTarget}) — ACCESS_PATH_CONFIRMED`,
          'core',
        );
      } else if (reason === 'auto-misses') {
        setTimingNote('Auto-calibration engaged — ACCESS_PATH_CONFIRMED.');
        appendLog(
          `auto-calibration resolved (${selectedTarget.tokenTarget}) — ACCESS_PATH_CONFIRMED`,
          'core',
        );
      } else {
        setTimingNote('Auto-run sequence completed — ACCESS_PATH_CONFIRMED.');
        appendLog(
          `auto-run sequence locked (${selectedTarget.tokenTarget}) — ACCESS_PATH_CONFIRMED`,
          'core',
        );
      }

      resolveTimerRef.current = window.setTimeout(() => {
        setStatusFlipCount((c) => c + 1);
        enterStage('outcome');
        window.setTimeout(() => {
          reportBtnRef.current?.focus({ preventScroll: true });
        }, 20);
      }, 620);
    },
    [appendLog, enterStage, selectedTarget.tokenTarget],
  );

  // Timing Lock hit attempt
  const handleTimingStrike = useCallback(() => {
    if (stage !== 'timing' || lockedDoneRef.current) return;

    const currentHits = hitsRef.current;
    const widthPct = currentHits === 0 ? 22 : 14;
    const startPct = windowStartRef.current;
    const needlePct = needlePosRef.current * 100;
    // Slight ergonomic grace margin (+/- 1.2%) so crisp taps feel rewarding
    const isHit =
      needlePct >= startPct - 1.2 && needlePct <= startPct + widthPct + 1.2;

    if (isHit) {
      if (currentHits === 0) {
        hitsRef.current = 1;
        setHits(1);
        // Shift and narrow lock window for hit 2
        const nextStart = startPct < 45 ? 58 : 24;
        windowStartRef.current = nextStart;
        setWindowStartPct(nextStart);
        setTimingFlash('hit');
        setTimingNote('Lock 1/2 captured — narrow window active for final confirmation.');
        appendLog('timing lock [1/2] captured — half-token decrypted', 'accent');
        window.setTimeout(() => {
          if (!lockedDoneRef.current) setTimingFlash('none');
        }, 260);
      } else {
        completeTimingLock('manual');
      }
    } else {
      const nextMisses = missesRef.current + 1;
      missesRef.current = nextMisses;
      setMisses(nextMisses);
      setTimingFlash('miss');

      if (nextMisses >= MAX_MISSES) {
        completeTimingLock('auto-misses');
      } else {
        setTimingNote(
          `Offset detected — recalibrating sweep (${nextMisses}/${MAX_MISSES}). Try again or use Skip / auto-run.`,
        );
        window.setTimeout(() => {
          if (!lockedDoneRef.current) setTimingFlash('none');
        }, 220);
      }
    }
  }, [appendLog, completeTimingLock, stage]);

  // Step 5: Outcome actions
  const handleToggleReport = useCallback(() => {
    setShowReport(true);
    appendLog(`opened sanitized remediation brief for ${selectedTarget.name}`, 'accent');
  }, [appendLog, selectedTarget.name]);

  const handleApplyPatch = useCallback(() => {
    if (patched) return;
    setPatched(true);
    setStatusFlipCount((c) => c + 1);
    appendLog(
      `applied 3 remediation controls on ${selectedTarget.name} — risk reduced to 0%`,
      'core',
    );
  }, [appendLog, patched, selectedTarget.name]);

  const handleNewTarget = useCallback(() => {
    setShowReport(false);
    setPatched(false);
    appendLog(`ready for next authorized scope (${operatorName})`, 'muted');
    enterStage('target');
    window.setTimeout(() => {
      firstTargetBtnRef.current?.focus({ preventScroll: true });
    }, 20);
  }, [appendLog, enterStage, operatorName]);

  // Keyboard shortcuts scoped to the terminal container
  const handleTerminalKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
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
        // Don't hijack Enter/Space if user explicitly focused the Skip button
        const btn = (e.target as HTMLElement | null)?.closest('[data-skip-btn="true"]');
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

  // Global Space/Enter convenience during Timing Lock when terminal is active
  useEffect(() => {
    if (stage !== 'timing') return;
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key !== ' ' && e.key !== 'Enter') return;
      const activeEl = document.activeElement as HTMLElement | null;
      if (activeEl?.closest('form[data-scope-form="true"]')) return;
      if (activeEl?.closest('[data-skip-btn="true"]')) return;
      if (activeEl?.closest('[data-timing-btn="true"]')) return;
      // Only capture global Space/Enter when focus is inside terminal or on body
      if (
        activeEl &&
        activeEl !== document.body &&
        !terminalRootRef.current?.contains(activeEl)
      ) {
        return;
      }
      e.preventDefault();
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

  const currentWindowWidth = hits === 0 ? 22 : 14;
  const riskValue = patched ? 0 : selectedTarget.initialRisk;

  return (
    <div
      ref={terminalRootRef}
      onKeyDown={handleTerminalKeyDown}
      className="zd-card relative overflow-hidden rounded-sm font-mono"
    >
      {/* Terminal Chrome Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#A855F7]/35 bg-[#08060F]/85 px-4 py-3 text-xs">
        <div className="flex items-center gap-2.5">
          <span
            aria-hidden="true"
            className="inline-block h-2.5 w-2.5 rounded-full bg-[#F5ECFF] shadow-[0_0_10px_rgba(168,85,247,0.95)]"
          />
          <span translate="no" className="font-semibold text-[#ECEBF4]">
            zeroday@ops:~
          </span>
          <span className="hidden text-[#A29DB8] sm:inline">
            // authorized red-team simulator
          </span>
        </div>
        <div className="flex items-center gap-3 text-[11px] text-[#A29DB8]">
          <span translate="no">
            OP: <strong className="font-medium text-[#C084FC]">{operatorName}</strong>
          </span>
          <span
            translate="no"
            className="border border-[#A855F7]/45 bg-[#A855F7]/12 px-2 py-0.5 text-[#F5ECFF]"
          >
            {stage.toUpperCase()}
          </span>
        </div>
      </div>

      {/* Terminal Body */}
      <div className="space-y-5 p-4 text-sm sm:p-6">
        {/* Compact scrolling telemetry log */}
        <div
          aria-live="polite"
          className="space-y-1 border-b border-[#A855F7]/20 pb-4 text-xs leading-relaxed"
        >
          {logs.map((entry) => (
            <div
              key={entry.id}
              className={
                entry.tone === 'core'
                  ? 'zd-text-glow text-[#F5ECFF]'
                  : entry.tone === 'accent'
                    ? 'text-[#C084FC]'
                    : 'text-[#A29DB8]'
              }
            >
              <span aria-hidden="true" className="mr-2 text-[#A855F7]/80">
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
                className="block text-sm text-[#ECEBF4]"
              >
                <span translate="no" className="text-[#C084FC]">
                  zeroday@ops:~$
                </span>{' '}
                Enter operator name
              </label>
              <p className="text-xs text-[#A29DB8]">
                Leave blank and press Enter to proceed as{' '}
                <code translate="no" className="text-[#ECEBF4]">
                  guest
                </code>
                .
              </p>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <div className="flex min-h-[44px] flex-1 items-center border border-[#A855F7]/45 bg-[#08060F]/85 px-3 focus-within:border-[#F5ECFF] focus-within:ring-2 focus-within:ring-[#A855F7]/70">
                <span aria-hidden="true" className="mr-2 text-[#A855F7]">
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
                  placeholder="guest…"
                  className="w-full bg-transparent py-2 text-sm text-[#F5ECFF] placeholder:text-[#A29DB8]/60 focus:outline-none"
                />
              </div>

              <button
                type="submit"
                data-interactive="true"
                className="zd-btn-primary min-h-[44px] cursor-pointer px-5 text-xs font-semibold tracking-wider uppercase"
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
              <p className="text-sm text-[#ECEBF4]">
                Select authorized engagement target{' '}
                <span translate="no" className="text-[#C084FC]">
                  [1-3]
                </span>
                :
              </p>
              <span className="text-xs text-[#A29DB8]">
                Press 1, 2, or 3 — or click any row
              </span>
            </div>

            <div className="grid gap-2.5" role="group" aria-label="Simulation targets">
              {TERMINAL_TARGETS.map((target, idx) => (
                <button
                  key={target.id}
                  ref={idx === 0 ? firstTargetBtnRef : undefined}
                  type="button"
                  data-interactive="true"
                  onClick={() => handleSelectTarget(target)}
                  className="group flex min-h-[52px] w-full cursor-pointer flex-col justify-between gap-1 border border-[#A855F7]/40 bg-[#08060F]/75 px-4 py-3 text-left transition-[border-color,background-color,box-shadow] duration-150 hover:border-[#F5ECFF] hover:bg-[#A855F7]/15 hover:shadow-[0_0_20px_rgba(168,85,247,0.3)] sm:flex-row sm:items-center"
                >
                  <div className="flex items-center gap-3">
                    <span
                      translate="no"
                      className="inline-flex h-7 w-7 shrink-0 items-center justify-center border border-[#A855F7]/55 bg-[#A855F7]/15 text-xs font-semibold text-[#F5ECFF] group-hover:border-[#F5ECFF]"
                    >
                      [{target.key}]
                    </span>
                    <div>
                      <div className="font-semibold text-[#ECEBF4] group-hover:text-[#F5ECFF]">
                        {target.name}
                      </div>
                      <div className="text-xs text-[#A29DB8]">{target.subtitle}</div>
                    </div>
                  </div>
                  <span
                    translate="no"
                    className="pl-10 text-xs tabular-nums text-[#C084FC]/85 sm:pl-0"
                  >
                    {target.cidr}
                  </span>
                </button>
              ))}
            </div>

            {/* Optional direct numeric input for full CLI typing comfort */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const input = (e.currentTarget.elements.namedItem('targetKey') as HTMLInputElement)
                  ?.value;
                const found = TERMINAL_TARGETS.find((t) => t.key === input.trim());
                if (found) handleSelectTarget(found);
              }}
              className="flex items-center gap-2 pt-1 text-xs text-[#A29DB8]"
            >
              <label htmlFor="zd-target-key" className="shrink-0">
                Or type target index:
              </label>
              <input
                id="zd-target-key"
                name="targetKey"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                spellCheck={false}
                maxLength={1}
                placeholder="1–3…"
                onChange={(e) => {
                  const found = TERMINAL_TARGETS.find(
                    (t) => t.key === e.target.value.trim(),
                  );
                  if (found) {
                    e.target.value = '';
                    handleSelectTarget(found);
                  }
                }}
                className="min-h-[36px] w-16 border border-[#A855F7]/40 bg-[#08060F]/85 px-2.5 text-center text-[#F5ECFF] placeholder:text-[#A29DB8]/50 focus-visible:border-[#F5ECFF]"
              />
            </form>
          </div>
        )}

        {/* STEP 3: Linux [Y/n] Confirmation */}
        {stage === 'confirm' && (
          <form onSubmit={handleConfirmSubmit} className="space-y-4">
            <div className="border-l-2 border-[#A855F7] bg-[#08060F]/70 px-4 py-3 text-xs text-[#A29DB8]">
              {selectedTarget.telemetryLines.map((line, idx) => (
                <div key={idx} className="py-0.5">
                  <span aria-hidden="true" className="mr-2 text-[#C084FC]">
                    [recon]
                  </span>
                  {line}
                </div>
              ))}
            </div>

            <div className="space-y-1">
              <label
                htmlFor="zd-confirm-input"
                className="block text-sm text-[#ECEBF4]"
              >
                Authorize red-team simulation on{' '}
                <strong className="zd-text-glow font-semibold text-[#F5ECFF]">
                  {selectedTarget.name}
                </strong>
                ?{' '}
                <span translate="no" className="text-[#C084FC]">
                  [Y/n]
                </span>
              </label>
              <p className="text-xs text-[#A29DB8]">
                Press Y + Enter, or Enter to confirm (n to abort).
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="flex min-h-[44px] w-28 items-center border border-[#A855F7]/50 bg-[#08060F]/85 px-3 focus-within:border-[#F5ECFF] focus-within:ring-2 focus-within:ring-[#A855F7]/70">
                <span aria-hidden="true" className="mr-2 text-[#A855F7]">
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
                  placeholder="Y…"
                  className="w-full bg-transparent text-sm text-[#F5ECFF] placeholder:text-[#A29DB8]/60 focus:outline-none"
                />
              </div>

              <button
                type="button"
                data-interactive="true"
                onClick={() => handleConfirmDecision('yes')}
                className="zd-btn-primary min-h-[44px] cursor-pointer px-5 text-xs font-semibold tracking-wider"
              >
                [ Y ] Confirm
              </button>

              <button
                type="button"
                data-interactive="true"
                onClick={() => handleConfirmDecision('no')}
                className="zd-btn-ghost min-h-[44px] cursor-pointer px-4 text-xs font-medium tracking-wider"
              >
                [ n ] Abort
              </button>
            </div>
          </form>
        )}

        {/* STEP 4: Timing Lock Micro-Game */}
        {stage === 'timing' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 text-xs">
                <span className="text-[#A29DB8]">TOKEN LOCK:</span>
                <ScrambleText
                  text={partialToken}
                  trigger={`${hits}-${timingFlash}`}
                  durationMs={420}
                  className="zd-core-glow font-semibold tracking-wider text-[#F5ECFF]"
                />
              </div>
              <div className="flex items-center gap-3 text-xs tabular-nums">
                <span className="text-[#C084FC]">HITS: {hits}/2</span>
                <span className="text-[#A29DB8]">
                  MISSES: {misses}/{MAX_MISSES}
                </span>
              </div>
            </div>

            {/* Luminous CRT Timing Track (20px flat-edged horizontal bar + scanlines) */}
            <button
              ref={timingBarRef}
              type="button"
              data-interactive="true"
              data-timing-btn="true"
              aria-label="Timing Lock bar. Press Space, Enter, or click when the vertical needle is inside the glowing violet target window."
              onClick={handleTimingStrike}
              className="flex min-h-[44px] w-full cursor-pointer items-center text-left focus-visible:outline-offset-0"
            >
              <div
                ref={trackRef}
                className={`zd-crt-bar relative h-5 w-full overflow-hidden transition-[border-color,box-shadow] duration-150 ${
                  timingFlash === 'full'
                    ? 'border-[#F5ECFF] shadow-[0_0_28px_rgba(168,85,247,0.9)]'
                    : timingFlash === 'hit'
                      ? 'border-[#F5ECFF] shadow-[0_0_22px_rgba(192,132,252,0.8)]'
                      : timingFlash === 'miss'
                        ? 'border-[#A29DB8]/70'
                        : ''
                }`}
              >
                {/* Full-bar victory flood on Hit 2 */}
                {timingFlash === 'full' ? (
                  <div
                    className="absolute inset-0"
                    style={{
                      background:
                        'linear-gradient(90deg, #A855F7 0%, #C084FC 55%, #F5ECFF 100%)',
                    }}
                  />
                ) : (
                  /* Glowing Target Lock Window (22% -> 14%) */
                  <div
                    className="absolute top-0 bottom-0 transition-[left,width] duration-200"
                    style={{
                      left: `${windowStartPct}%`,
                      width: `${currentWindowWidth}%`,
                      background:
                        'linear-gradient(90deg, rgba(168,85,247,0.72) 0%, rgba(192,132,252,0.92) 50%, rgba(168,85,247,0.72) 100%)',
                      boxShadow:
                        '0 0 calc(16px * var(--glow)) rgba(168, 85, 247, 0.85)',
                    }}
                  >
                    {/* Crisp bright side ticks */}
                    <span
                      aria-hidden="true"
                      className="absolute top-0 bottom-0 left-0 w-[2px] bg-[#F5ECFF]"
                    />
                    <span
                      aria-hidden="true"
                      className="absolute top-0 right-0 bottom-0 w-[2px] bg-[#F5ECFF]"
                    />
                  </div>
                )}

                {/* Horizontal CRT scanlines passing over the track */}
                <div
                  aria-hidden="true"
                  className="zd-crt-bar-scanlines pointer-events-none absolute inset-0"
                />

                {/* Razor-sharp 4px vertical white-hot needle animated via GPU transform */}
                <div
                  ref={needleRef}
                  aria-hidden="true"
                  className="pointer-events-none absolute top-0 bottom-0 left-0 w-[4px] bg-[#F5ECFF]"
                  style={{
                    willChange: 'transform',
                    boxShadow:
                      '0 0 calc(10px * var(--glow)) rgba(245, 236, 255, 0.95), 0 0 calc(18px * var(--glow)) rgba(168, 85, 247, 0.9)',
                  }}
                />
              </div>
            </button>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <p aria-live="polite" className="text-xs text-[#A29DB8]">
                {timingNote}
              </p>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  data-interactive="true"
                  data-timing-btn="true"
                  onClick={handleTimingStrike}
                  className="zd-btn-primary min-h-[44px] cursor-pointer px-4 text-xs font-semibold tracking-wider uppercase"
                >
                  Lock Signal
                </button>
                <button
                  type="button"
                  data-interactive="true"
                  data-skip-btn="true"
                  onClick={() => completeTimingLock('auto-skip')}
                  className="zd-btn-ghost min-h-[44px] cursor-pointer px-3.5 text-xs text-[#A29DB8] hover:text-[#F5ECFF]"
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
            {/* Status + Risk Bar */}
            <div className="flex flex-col gap-4 border border-[#A855F7]/40 bg-[#08060F]/80 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1">
                <div className="text-xs text-[#A29DB8]">
                  Authorized by:{' '}
                  <span translate="no" className="text-[#ECEBF4]">
                    {operatorName}
                  </span>{' '}
                  // Target:{' '}
                  <span className="text-[#ECEBF4]">{selectedTarget.name}</span>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="text-xs text-[#A29DB8]">STATUS:</span>
                  <ScrambleText
                    text={patched ? 'HARDENED' : 'SIMULATED BREACH'}
                    trigger={statusFlipCount}
                    durationMs={520}
                    className={`zd-core-glow inline-block border px-2.5 py-0.5 text-xs font-semibold tracking-wider ${
                      patched
                        ? 'border-[#F5ECFF]/80 bg-[#F5ECFF]/15 text-[#F5ECFF]'
                        : 'border-[#A855F7] bg-[#A855F7]/20 text-[#F5ECFF]'
                    }`}
                  />
                  <span
                    translate="no"
                    className="text-xs tabular-nums text-[#C084FC]"
                  >
                    TOKEN: {selectedTarget.tokenTarget}
                  </span>
                </div>
              </div>

              {/* Risk Meter */}
              <div className="w-full sm:w-52">
                <div className="mb-1.5 flex items-center justify-between text-xs tabular-nums">
                  <span className="text-[#A29DB8]">EXPOSURE RISK</span>
                  <span className="font-semibold text-[#F5ECFF]">{riskValue}%</span>
                </div>
                <div className="zd-crt-bar relative h-3 w-full overflow-hidden">
                  <div
                    className="h-full w-full origin-left transition-transform duration-700 ease-out"
                    style={{
                      transform: `scaleX(${riskValue / 100})`,
                      background:
                        'linear-gradient(90deg, #A855F7 0%, #C084FC 65%, #F5ECFF 100%)',
                    }}
                  />
                  <div
                    aria-hidden="true"
                    className="zd-crt-bar-scanlines pointer-events-none absolute inset-0"
                  />
                </div>
              </div>
            </div>

            {/* Outcome Fork Controls */}
            <div className="flex flex-wrap items-center gap-3">
              <button
                ref={reportBtnRef}
                type="button"
                data-interactive="true"
                onClick={handleToggleReport}
                className="zd-btn-primary min-h-[44px] cursor-pointer px-4 text-xs font-semibold tracking-wider"
              >
                [ report ]
              </button>
              <button
                type="button"
                data-interactive="true"
                disabled={patched}
                onClick={handleApplyPatch}
                className={`zd-btn-ghost min-h-[44px] px-4 text-xs font-medium tracking-wider ${
                  patched ? 'cursor-default opacity-60' : 'cursor-pointer'
                }`}
              >
                {patched ? '[ patched ]' : '[ patch ]'}
              </button>
              <button
                type="button"
                data-interactive="true"
                onClick={handleNewTarget}
                className="zd-btn-ghost min-h-[44px] cursor-pointer px-4 text-xs font-medium tracking-wider"
              >
                [ new target ]
              </button>
            </div>

            {/* Sanitized Technical Brief (shown on [ report ]) */}
            {showReport && (
              <div className="space-y-4 border border-[#A855F7]/45 bg-[#08060F]/90 p-4 text-xs leading-relaxed sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#A855F7]/25 pb-3">
                  <div>
                    <div className="font-semibold text-[#F5ECFF]">
                      SANITIZED BRIEF // {selectedTarget.name.toUpperCase()}
                    </div>
                    <div className="text-[#A29DB8]">
                      Authorized by: {operatorName}
                    </div>
                  </div>
                  <div className="flex gap-3 tabular-nums text-[#C084FC]">
                    <span>TTO: {selectedTarget.timeToObjective}</span>
                    <span>SEV: {selectedTarget.severity.toUpperCase()}</span>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <div className="mb-1 text-[#C084FC]">Entry Vector</div>
                    <p className="font-sans text-sm text-[#ECEBF4]">
                      {selectedTarget.entryVector}
                    </p>
                  </div>
                  <div>
                    <div className="mb-1 text-[#C084FC]">Blast Radius</div>
                    <p className="font-sans text-sm text-[#ECEBF4]">
                      {selectedTarget.blastRadius}
                    </p>
                  </div>
                </div>

                <div>
                  <div className="mb-2 text-[#C084FC]">
                    Top 3 Remediation Controls {patched ? '(Applied & Verified)' : ''}
                  </div>
                  <ol className="space-y-1.5 font-sans text-sm text-[#ECEBF4]">
                    {selectedTarget.fixes.map((fix, idx) => (
                      <li key={idx} className="flex items-start gap-2.5">
                        <span
                          translate="no"
                          className="mt-0.5 font-mono text-xs text-[#C084FC]"
                        >
                          {patched ? '[OK]' : `[${idx + 1}]`}
                        </span>
                        <span>{fix}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
