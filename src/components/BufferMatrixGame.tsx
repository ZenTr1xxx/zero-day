import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import {
  coordKey,
  evaluateSequences,
  getAvailableMoves,
  type BufferPuzzle,
  type MatrixCoord,
} from '../utils/bufferMatrix';
import { ScrambleText, prefersReducedMotion } from '../utils/scramble';

export interface BufferMatrixResult {
  matchedCount: number;
  totalCount: number;
  reason: 'complete' | 'partial' | 'auto-skip';
  bufferUsed: number;
}

export interface BufferMatrixGameProps {
  puzzle: BufferPuzzle;
  targetName: string;
  onComplete: (result: BufferMatrixResult) => void;
  onReset: () => void;
  onBackToTargets: () => void;
  onActivityPulse?: (intensity: number) => void;
  onKeyPress?: (code: string) => void;
}

type MatrixPhase = 'playing' | 'won' | 'partial' | 'exhausted';

/**
 * Guaranteed-solvable Breach-Protocol-style hex matrix game sized for the
 * 680x510 3D CRT aperture (zero desktop scroll) and stacked mobile Flat CRT.
 * TRACE timer updates DOM refs directly inside rAF (zero React setState per frame).
 */
export function BufferMatrixGame({
  puzzle,
  targetName,
  onComplete,
  onReset,
  onBackToTargets,
  onActivityPulse,
  onKeyPress,
}: BufferMatrixGameProps) {
  const [buffer, setBuffer] = useState<string[]>([]);
  const [usedKeys, setUsedKeys] = useState<string[]>([]);
  const [axis, setAxis] = useState<'row' | 'col'>('row');
  const [activeIndex, setActiveIndex] = useState(0);
  const [phase, setPhase] = useState<MatrixPhase>('playing');
  const [timerArmed, setTimerArmed] = useState(false);
  const [cursorCoord, setCursorCoord] = useState<MatrixCoord>({ row: 0, col: 0 });
  const [matchedPulseTick, setMatchedPulseTick] = useState(0);

  const cellBtnRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const timerTextRef = useRef<HTMLSpanElement | null>(null);
  const timerBarRef = useRef<HTMLDivElement | null>(null);
  const remainingSecRef = useRef(puzzle.timeLimitSec);
  const timerStartedRef = useRef(false);
  const doneRef = useRef(false);
  const finishTimerRef = useRef<number | null>(null);
  const prevMatchedCountRef = useRef(0);

  const callbacksRef = useRef({ onComplete, onActivityPulse, onKeyPress });
  callbacksRef.current = { onComplete, onActivityPulse, onKeyPress };

  const usedSet = useMemo(() => new Set(usedKeys), [usedKeys]);
  const remainingSlots = Math.max(0, puzzle.bufferSize - buffer.length);

  const evaluations = useMemo(
    () => evaluateSequences(buffer, puzzle.sequences, remainingSlots),
    [buffer, puzzle.sequences, remainingSlots],
  );

  const matchedCount = useMemo(
    () => evaluations.filter((ev) => ev.status === 'matched').length,
    [evaluations],
  );

  const availableMoves = useMemo(
    () => getAvailableMoves(puzzle.size, axis, activeIndex, usedSet),
    [puzzle.size, axis, activeIndex, usedSet],
  );

  const clearFinishTimer = useCallback(() => {
    if (finishTimerRef.current !== null) {
      window.clearTimeout(finishTimerRef.current);
      finishTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearFinishTimer();
    };
  }, [clearFinishTimer]);

  const paintTimer = useCallback(
    (sec: number) => {
      const clamped = Math.max(0, sec);
      if (timerTextRef.current) {
        timerTextRef.current.textContent = `${clamped.toFixed(1)}s`;
      }
      if (timerBarRef.current) {
        const frac = puzzle.timeLimitSec > 0 ? clamped / puzzle.timeLimitSec : 0;
        timerBarRef.current.style.transform = `scaleX(${frac.toFixed(4)})`;
      }
    },
    [puzzle.timeLimitSec],
  );

  // Sync initial timer readout on mount / fresh puzzle
  useEffect(() => {
    remainingSecRef.current = puzzle.timeLimitSec;
    paintTimer(puzzle.timeLimitSec);
  }, [paintTimer, puzzle.timeLimitSec]);

  const finalizeRun = useCallback(
    (
      nextPhase: 'won' | 'partial' | 'exhausted',
      count: number,
      usedSlots: number,
    ) => {
      if (doneRef.current) return;
      doneRef.current = true;
      clearFinishTimer();
      setPhase(nextPhase);

      if (nextPhase === 'exhausted') {
        callbacksRef.current.onActivityPulse?.(0.25);
        return;
      }

      const reason = nextPhase === 'won' ? 'complete' : 'partial';
      const delayMs = prefersReducedMotion() ? 0 : nextPhase === 'won' ? 680 : 620;
      callbacksRef.current.onActivityPulse?.(nextPhase === 'won' ? 1.0 : 0.72);

      if (delayMs === 0) {
        callbacksRef.current.onComplete({
          matchedCount: count,
          totalCount: puzzle.sequences.length,
          reason,
          bufferUsed: usedSlots,
        });
        return;
      }

      finishTimerRef.current = window.setTimeout(() => {
        finishTimerRef.current = null;
        callbacksRef.current.onComplete({
          matchedCount: count,
          totalCount: puzzle.sequences.length,
          reason,
          bufferUsed: usedSlots,
        });
      }, delayMs);
    },
    [clearFinishTimer, puzzle.sequences.length],
  );

  // Latest state refs read by timeout handler without restarting rAF unnecessarily
  const liveStateRef = useRef({ matchedCount, bufferLen: buffer.length });
  liveStateRef.current = { matchedCount, bufferLen: buffer.length };

  // rAF-driven TRACE countdown starting strictly after first cell pick
  useEffect(() => {
    if (!timerArmed || phase !== 'playing') return;

    let rafId = 0;
    let lastTime = performance.now();

    const tick = (now: number) => {
      rafId = 0;
      if (document.hidden || doneRef.current) return;

      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      const nextSec = Math.max(0, remainingSecRef.current - dt);
      remainingSecRef.current = nextSec;
      paintTimer(nextSec);

      if (nextSec <= 0) {
        const { matchedCount: mCount, bufferLen } = liveStateRef.current;
        finalizeRun(mCount > 0 ? 'partial' : 'exhausted', mCount, bufferLen);
        return;
      }

      rafId = requestAnimationFrame(tick);
    };

    const handleVisibility = () => {
      if (!document.hidden && !doneRef.current && !rafId) {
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
  }, [finalizeRun, paintTimer, phase, timerArmed]);

  // Pulse hardware LED when a new daemon sequence locks in
  useEffect(() => {
    if (matchedCount > prevMatchedCountRef.current) {
      setMatchedPulseTick((t) => t + 1);
      callbacksRef.current.onActivityPulse?.(0.75);
    }
    prevMatchedCountRef.current = matchedCount;
  }, [matchedCount]);

  // Keep keyboard cursor pointing at a valid cell in the active row/column
  useEffect(() => {
    if (phase !== 'playing' || availableMoves.length === 0) return;
    const stillValid = availableMoves.some(
      (m) => m.row === cursorCoord.row && m.col === cursorCoord.col,
    );
    if (!stillValid) {
      setCursorCoord(availableMoves[0]);
    }
  }, [availableMoves, cursorCoord, phase]);

  const handlePickCell = useCallback(
    (row: number, col: number) => {
      if (phase !== 'playing' || doneRef.current) return;
      const key = coordKey(row, col);
      if (usedSet.has(key)) return;
      if (axis === 'row' && row !== activeIndex) return;
      if (axis === 'col' && col !== activeIndex) return;

      if (!timerStartedRef.current) {
        timerStartedRef.current = true;
        setTimerArmed(true);
      }

      const value = puzzle.grid[row][col];
      const nextBuffer = [...buffer, value];
      const nextUsed = [...usedKeys, key];
      const nextUsedSet = new Set(nextUsed);
      const nextRemaining = Math.max(0, puzzle.bufferSize - nextBuffer.length);
      const nextEvals = evaluateSequences(
        nextBuffer,
        puzzle.sequences,
        nextRemaining,
      );
      const nextMatched = nextEvals.filter((ev) => ev.status === 'matched').length;

      setBuffer(nextBuffer);
      setUsedKeys(nextUsed);
      callbacksRef.current.onActivityPulse?.(0.32);

      const allMatched = nextMatched === puzzle.sequences.length;
      if (allMatched) {
        finalizeRun('won', nextMatched, nextBuffer.length);
        return;
      }

      const nextAxis: 'row' | 'col' = axis === 'row' ? 'col' : 'row';
      const nextActiveIndex = axis === 'row' ? col : row;
      const nextMoves = getAvailableMoves(
        puzzle.size,
        nextAxis,
        nextActiveIndex,
        nextUsedSet,
      );

      if (nextRemaining === 0 || nextMoves.length === 0) {
        finalizeRun(
          nextMatched > 0 ? 'partial' : 'exhausted',
          nextMatched,
          nextBuffer.length,
        );
        return;
      }

      setAxis(nextAxis);
      setActiveIndex(nextActiveIndex);
      setCursorCoord(nextMoves[0]);

      const btn = cellBtnRefs.current.get(coordKey(nextMoves[0].row, nextMoves[0].col));
      btn?.focus({ preventScroll: true });
    },
    [
      activeIndex,
      axis,
      buffer,
      finalizeRun,
      phase,
      puzzle.bufferSize,
      puzzle.grid,
      puzzle.sequences,
      puzzle.size,
      usedKeys,
      usedSet,
    ],
  );

  const handleSkip = useCallback(() => {
    if (doneRef.current && phase !== 'exhausted') return;
    doneRef.current = true;
    clearFinishTimer();
    callbacksRef.current.onActivityPulse?.(0.6);
    callbacksRef.current.onComplete({
      matchedCount,
      totalCount: puzzle.sequences.length,
      reason: 'auto-skip',
      bufferUsed: buffer.length,
    });
  }, [buffer.length, clearFinishTimer, matchedCount, phase, puzzle.sequences.length]);

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    callbacksRef.current.onKeyPress?.(e.code);

    if (e.key === 'Escape') {
      e.preventDefault();
      handleSkip();
      return;
    }

    if ((e.key === 'r' || e.key === 'R') && phase !== 'won' && phase !== 'partial') {
      e.preventDefault();
      onReset();
      return;
    }

    if (phase !== 'playing' || availableMoves.length === 0) return;

    const arrowStep =
      e.key === 'ArrowRight' || e.key === 'ArrowDown'
        ? 1
        : e.key === 'ArrowLeft' || e.key === 'ArrowUp'
          ? -1
          : 0;

    if (arrowStep !== 0) {
      e.preventDefault();
      const idx = availableMoves.findIndex(
        (m) => m.row === cursorCoord.row && m.col === cursorCoord.col,
      );
      const nextIdx =
        idx === -1
          ? 0
          : (idx + arrowStep + availableMoves.length) % availableMoves.length;
      const target = availableMoves[nextIdx];
      setCursorCoord(target);
      cellBtnRefs.current
        .get(coordKey(target.row, target.col))
        ?.focus({ preventScroll: true });
    }
  };

  const isSix = puzzle.size >= 6;
  const cellClassSize = isSix
    ? 'aspect-square w-full sm:h-[40px] sm:w-[40px]'
    : 'aspect-square w-full sm:h-[44px] sm:w-[44px]';

  return (
    <div
      onKeyDown={handleKeyDown}
      className="flex h-full min-h-0 flex-col gap-3 font-mono"
    >
      {/* Top strip: Buffer slots + live TRACE countdown */}
      <div className="flex flex-col gap-2 bg-[#050B07]/65 px-3 py-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex items-center gap-2 text-[10px] tracking-[0.14em] text-[#96AD9E] uppercase">
            <span>Buffer</span>
            <span className="tabular-nums text-[#4ADE80]">
              {buffer.length}/{puzzle.bufferSize}
            </span>
          </div>
          <div
            className="grid grid-cols-4 gap-1 sm:flex sm:flex-wrap sm:items-center"
            aria-label="Selected buffer bytes"
          >
            {Array.from({ length: puzzle.bufferSize }, (_, idx) => {
              const byte = buffer[idx];
              return (
                <span
                  key={idx}
                  translate="no"
                  className={`inline-flex h-6 w-full items-center justify-center border text-[11px] font-semibold tabular-nums transition-colors duration-150 sm:w-8 ${
                    byte
                      ? 'border-[#ECFFF2]/85 bg-[#22C55E]/22 text-[#ECFFF2]'
                      : 'border-[#22C55E]/28 bg-[#050B07]/70 text-[#96AD9E]/45'
                  }`}
                >
                  {byte ?? '--'}
                </span>
              );
            })}
          </div>
        </div>

        <div className="w-full shrink-0 sm:w-44">
          <div className="mb-1 flex items-center justify-between text-[10px] tracking-[0.12em] uppercase tabular-nums">
            <span className="text-[#96AD9E]">
              {timerArmed ? 'Trace active' : 'Trace armed'}
            </span>
            <span
              ref={timerTextRef}
              className="font-semibold text-[#ECFFF2]"
            >
              {puzzle.timeLimitSec.toFixed(1)}s
            </span>
          </div>
          <div className="zd-crt-bar relative h-2.5 w-full overflow-hidden">
            <div
              ref={timerBarRef}
              className="h-full w-full origin-left"
              style={{
                transform: 'scaleX(1)',
                background:
                  'linear-gradient(90deg, #22C55E 0%, #4ADE80 55%, #ECFFF2 100%)',
              }}
            />
            <div
              aria-hidden="true"
              className="zd-crt-bar-scanlines pointer-events-none absolute inset-0"
            />
          </div>
        </div>
      </div>

      {/* Main two-column CRT playfield (zero scrolling on desktop 680x510) */}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 sm:grid-cols-[auto_1fr] sm:items-start sm:gap-4">
        {/* Left: Hex Matrix */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-[10px] tracking-[0.12em] uppercase">
            <span className="text-[#96AD9E]">
              Hex matrix ·{' '}
              <span className="text-[#4ADE80]">
                {axis === 'row' ? `ROW ${activeIndex + 1}` : `COL ${activeIndex + 1}`}
              </span>
            </span>
            <span className="tabular-nums text-[#96AD9E]/75">
              {puzzle.size}×{puzzle.size}
            </span>
          </div>

          <div
            role="grid"
            aria-label={`${targetName} hex matrix`}
            className="grid w-full gap-1 border border-[#22C55E]/32 bg-[#040905]/85 p-1.5 sm:inline-grid sm:w-fit"
            style={{
              gridTemplateColumns: `repeat(${puzzle.size}, minmax(0, 1fr))`,
            }}
          >
            {puzzle.grid.map((row, rIdx) =>
              row.map((byte, cIdx) => {
                const key = coordKey(rIdx, cIdx);
                const isUsed = usedSet.has(key);
                const onActiveLine =
                  phase === 'playing' &&
                  (axis === 'row' ? rIdx === activeIndex : cIdx === activeIndex);
                const isSelectable = onActiveLine && !isUsed;
                const isFocusedCursor =
                  isSelectable &&
                  cursorCoord.row === rIdx &&
                  cursorCoord.col === cIdx;

                return (
                  <button
                    key={key}
                    ref={(el) => {
                      if (el) {
                        cellBtnRefs.current.set(key, el);
                      } else {
                        cellBtnRefs.current.delete(key);
                      }
                    }}
                    type="button"
                    role="gridcell"
                    data-interactive={isSelectable ? 'true' : undefined}
                    data-matrix-cell={key}
                    data-active={isSelectable ? 'true' : 'false'}
                    disabled={!isSelectable}
                    tabIndex={isFocusedCursor ? 0 : -1}
                    aria-label={`${byte}, row ${rIdx + 1}, column ${cIdx + 1}${
                      isUsed ? ', used' : isSelectable ? ', selectable' : ', locked'
                    }`}
                    onClick={() => handlePickCell(rIdx, cIdx)}
                    onMouseEnter={() => {
                      if (isSelectable) setCursorCoord({ row: rIdx, col: cIdx });
                    }}
                    className={`inline-flex items-center justify-center border text-xs font-semibold tabular-nums transition-colors duration-100 select-none ${cellClassSize} ${
                      isUsed
                        ? 'cursor-default border-[#22C55E]/10 bg-[#050B07]/40 text-[#96AD9E]/25 line-through'
                        : isSelectable
                          ? isFocusedCursor
                            ? 'cursor-pointer border-[#ECFFF2] bg-[#22C55E]/34 text-[#ECFFF2] shadow-[0_0_calc(10px*var(--glow))_rgba(34,197,94,0.55)]'
                            : 'cursor-pointer border-[#22C55E]/65 bg-[#22C55E]/16 text-[#ECFFF2] hover:border-[#ECFFF2] hover:bg-[#22C55E]/30'
                          : 'cursor-default border-transparent bg-transparent text-[#96AD9E]/60'
                    }`}
                  >
                    {isUsed ? '··' : byte}
                  </button>
                );
              }),
            )}
          </div>
        </div>

        {/* Right: Target Daemon Sequences + Status + Controls */}
        <div className="flex min-w-0 flex-1 flex-col justify-between gap-3 self-stretch">
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[10px] tracking-[0.12em] uppercase">
              <span className="text-[#96AD9E]">Sequences</span>
              <span className="tabular-nums text-[#4ADE80]">
                <ScrambleText
                  text={`${matchedCount}/${puzzle.sequences.length} LOCKED`}
                  trigger={matchedPulseTick}
                  skipInitial
                  durationMs={260}
                  className="text-[#ECFFF2]"
                />
              </span>
            </div>

            <ul className="space-y-1.5" aria-label="Target sequences">
              {puzzle.sequences.map((seq, idx) => {
                const ev = evaluations[idx];
                const isMatched = ev.status === 'matched';
                const isFailed = ev.status === 'failed';

                return (
                  <li
                    key={seq.id}
                    className={`flex items-center justify-between gap-2 border px-2.5 py-2 transition-colors duration-150 ${
                      isMatched
                        ? 'border-[#ECFFF2]/70 bg-[#22C55E]/22'
                        : isFailed
                          ? 'border-[#96AD9E]/20 bg-[#050B07]/45 opacity-55'
                          : ev.status === 'partial'
                            ? 'border-[#4ADE80]/60 bg-[#22C55E]/12'
                            : 'border-[#22C55E]/26 bg-[#050B07]/60'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        translate="no"
                        className="text-[10px] font-semibold tracking-wider text-[#96AD9E]"
                      >
                        {seq.label}
                      </span>
                      <div className="flex items-center gap-1">
                        {seq.bytes.map((byte, bIdx) => {
                          const lit = isMatched || bIdx < ev.progress;
                          return (
                            <span
                              key={`${seq.id}-${bIdx}`}
                              translate="no"
                              className={`inline-flex h-6 w-7 items-center justify-center text-[11px] font-semibold tabular-nums ${
                                lit
                                  ? 'zd-core-glow bg-[#22C55E]/30 text-[#ECFFF2]'
                                  : isFailed
                                    ? 'text-[#96AD9E]/55 line-through'
                                    : 'bg-[#09140D] text-[#EBF4EE]/85'
                              }`}
                            >
                              {byte}
                            </span>
                          );
                        })}
                      </div>
                    </div>

                    <span
                      translate="no"
                      className={`text-[10px] font-semibold tracking-wider uppercase ${
                        isMatched
                          ? 'zd-core-glow text-[#ECFFF2]'
                          : isFailed
                            ? 'text-[#96AD9E]/70'
                            : ev.status === 'partial'
                              ? 'text-[#4ADE80]'
                              : 'text-[#96AD9E]/55'
                      }`}
                    >
                      {isMatched ? '✓ OK' : isFailed ? '× FAIL' : '·'}
                    </span>
                  </li>
                );
              })}
            </ul>

            {/* Live phase status banner */}
            {phase === 'won' && (
              <div
                aria-live="polite"
                className="zd-core-glow border border-[#ECFFF2]/75 bg-[#22C55E]/28 px-2.5 py-2 text-center text-[11px] font-semibold tracking-[0.14em] text-[#ECFFF2] uppercase"
              >
                ACCESS_PATH_CONFIRMED
              </div>
            )}

            {phase === 'partial' && (
              <div
                aria-live="polite"
                className="border border-[#4ADE80]/70 bg-[#22C55E]/20 px-2.5 py-2 text-center text-[11px] font-semibold tracking-[0.12em] text-[#ECFFF2] uppercase"
              >
                PARTIAL BREACH · {matchedCount}/{puzzle.sequences.length}
              </div>
            )}

            {phase === 'exhausted' && (
              <div
                aria-live="polite"
                className="space-y-2 border border-[#96AD9E]/45 bg-[#050B07]/85 px-2.5 py-2 text-[11px]"
              >
                <div className="font-semibold text-[#EBF4EE]">
                  Trace exhausted — 0/{puzzle.sequences.length} matched
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    data-interactive="true"
                    onClick={onReset}
                    className="zd-btn-primary min-h-[36px] cursor-pointer px-3 text-[11px] font-semibold"
                  >
                    [ Retry matrix ]
                  </button>
                  <button
                    type="button"
                    data-interactive="true"
                    onClick={handleSkip}
                    className="zd-btn-ghost min-h-[36px] cursor-pointer px-3 text-[11px]"
                  >
                    [ Open brief ]
                  </button>
                </div>
              </div>
            )}

            {phase === 'playing' && (
              <p className="text-[11px] leading-snug text-[#96AD9E]">
                {timerArmed
                  ? 'Alternate row → col. Match sequences before buffer fills.'
                  : 'Pick any cell in row 1 to start TRACE. Arrows + Enter or click.'}
              </p>
            )}
          </div>

          {/* Bottom compact utility controls */}
          <div className="flex flex-wrap items-center gap-2 border-t border-[#22C55E]/18 pt-2.5">
            <button
              type="button"
              data-interactive="true"
              disabled={phase === 'won' || phase === 'partial'}
              onClick={onReset}
              className="zd-btn-ghost min-h-[36px] cursor-pointer px-3 text-[11px] disabled:cursor-default disabled:opacity-45"
            >
              [ Reset ]
            </button>
            <button
              type="button"
              data-interactive="true"
              disabled={phase === 'won' || phase === 'partial'}
              onClick={handleSkip}
              className="zd-btn-ghost min-h-[36px] cursor-pointer px-3 text-[11px] text-[#96AD9E] disabled:cursor-default disabled:opacity-45"
            >
              [ Skip / auto-run ]
            </button>
            <button
              type="button"
              data-interactive="true"
              disabled={phase === 'won' || phase === 'partial'}
              onClick={onBackToTargets}
              className="zd-btn-ghost min-h-[36px] cursor-pointer px-3 text-[11px] text-[#96AD9E] disabled:cursor-default disabled:opacity-45"
            >
              [ Targets ]
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
