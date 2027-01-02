import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
} from 'react';
import { prefersReducedMotion } from '../../utils/scramble';
import type { TerminalGameProps } from './types';

const COLS = 10;
const ROWS = 8;
const MINE_COUNT = 14;
const SAFE_TOTAL = COLS * ROWS - MINE_COUNT;

interface CellState {
  mine: boolean;
  revealed: boolean;
  flagged: boolean;
  adjacent: number;
  detonated: boolean;
}

type SweepPhase = 'armed' | 'playing' | 'won' | 'lost';

function createBlankBoard(): CellState[] {
  return Array.from({ length: COLS * ROWS }, () => ({
    mine: false,
    revealed: false,
    flagged: false,
    adjacent: 0,
    detonated: false,
  }));
}

function getNeighbors(idx: number): number[] {
  const r = Math.floor(idx / COLS);
  const c = idx % COLS;
  const out: number[] = [];
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const nr = r + dr;
      const nc = c + dc;
      if (nr >= 0 && nr < ROWS && nc >= 0 && nc < COLS) {
        out.push(nr * COLS + nc);
      }
    }
  }
  return out;
}

/**
 * Places MINE_COUNT armed ICE traps strictly outside the 3x3 zone around the first pick,
 * guaranteeing a clean, fair logical opening on every run.
 */
function populateMines(firstIdx: number): CellState[] {
  const board = createBlankBoard();
  const protectedSet = new Set<number>([firstIdx, ...getNeighbors(firstIdx)]);
  const pool: number[] = [];
  for (let i = 0; i < board.length; i++) {
    if (!protectedSet.has(i)) pool.push(i);
  }
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }
  for (let i = 0; i < MINE_COUNT && i < pool.length; i++) {
    board[pool[i]].mine = true;
  }
  for (let i = 0; i < board.length; i++) {
    if (board[i].mine) continue;
    let count = 0;
    for (const n of getNeighbors(i)) {
      if (board[n].mine) count += 1;
    }
    board[i].adjacent = count;
  }
  return board;
}

function floodReveal(board: CellState[], startIdx: number): CellState[] {
  const next = board.map((cell) => ({ ...cell }));
  const queue: number[] = [startIdx];
  const visited = new Set<number>([startIdx]);

  while (queue.length > 0) {
    const curr = queue.shift()!;
    const cell = next[curr];
    if (cell.flagged || cell.revealed) continue;
    cell.revealed = true;
    if (cell.adjacent === 0 && !cell.mine) {
      for (const n of getNeighbors(curr)) {
        if (!visited.has(n) && !next[n].revealed && !next[n].flagged) {
          visited.add(n);
          queue.push(n);
        }
      }
    }
  }
  return next;
}

function numberToneClass(n: number): string {
  if (n === 1) return 'text-[#4ADE80]';
  if (n === 2) return 'text-[#86EFAC]';
  if (n === 3) return 'zd-text-glow font-bold text-[#ECFFF2]';
  return 'zd-core-glow font-bold text-[#ECFFF2] bg-[#22C55E]/28';
}

/**
 * Bank Core — ICE SWEEP (Classic CRT Minesweeper).
 * 10x8 vault grid, 14 armed ICE mines, guaranteed safe 3x3 opening,
 * right-click / toggle flagging, pro chording on satisfied numbers, and full keyboard support.
 */
export function IceSweepGame({
  targetName,
  onComplete,
  onReset,
  onBackToTargets,
  onActivityPulse,
  onKeyPress,
}: TerminalGameProps) {
  const [board, setBoard] = useState<CellState[]>(() => createBlankBoard());
  const [phase, setPhase] = useState<SweepPhase>('armed');
  const [flagMode, setFlagMode] = useState(false);
  const [cursorIdx, setCursorIdx] = useState(24);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const timerSpanRef = useRef<HTMLSpanElement | null>(null);
  const elapsedRef = useRef(0);
  const doneRef = useRef(false);
  const finishTimerRef = useRef<number | null>(null);

  const callbacksRef = useRef({ onComplete, onActivityPulse, onKeyPress });
  callbacksRef.current = { onComplete, onActivityPulse, onKeyPress };

  const { revealedSafe, flaggedCount } = useMemo(() => {
    let safe = 0;
    let flags = 0;
    for (let i = 0; i < board.length; i++) {
      if (board[i].revealed && !board[i].mine) safe += 1;
      if (board[i].flagged) flags += 1;
    }
    return { revealedSafe: safe, flaggedCount: flags };
  }, [board]);

  useEffect(() => {
    rootRef.current?.focus({ preventScroll: true });
    return () => {
      if (finishTimerRef.current !== null) {
        window.clearTimeout(finishTimerRef.current);
      }
    };
  }, []);

  // Zero-setState rAF elapsed timer while actively playing
  useEffect(() => {
    if (phase !== 'playing') return;
    let rafId = 0;
    let last = performance.now();

    const tick = (now: number) => {
      rafId = 0;
      if (document.hidden || doneRef.current) return;
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      elapsedRef.current += dt;
      if (timerSpanRef.current) {
        timerSpanRef.current.textContent = `${elapsedRef.current.toFixed(1)}s`;
      }
      rafId = requestAnimationFrame(tick);
    };

    const handleVis = () => {
      if (!document.hidden && !doneRef.current && !rafId) {
        last = performance.now();
        rafId = requestAnimationFrame(tick);
      }
    };

    document.addEventListener('visibilitychange', handleVis);
    rafId = requestAnimationFrame(tick);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', handleVis);
    };
  }, [phase]);

  const finishVictory = useCallback((sec: number) => {
    if (doneRef.current) return;
    doneRef.current = true;
    setPhase('won');
    callbacksRef.current.onActivityPulse?.(1.0);

    const payload = {
      gameId: 'ice-sweep' as const,
      gameTitle: 'ICE SWEEP',
      outcomeSummary: `ICE minefield cleared (${SAFE_TOTAL}/${SAFE_TOTAL} sectors in ${sec.toFixed(1)}s) -> ACCESS_PATH_CONFIRMED`,
      badgeSummary: `Swept ${SAFE_TOTAL}/${SAFE_TOTAL} · ${sec.toFixed(1)}s`,
      reason: 'complete' as const,
      scoreRatio: 1,
    };

    const delay = prefersReducedMotion() ? 0 : 750;
    if (delay === 0) {
      callbacksRef.current.onComplete(payload);
    } else {
      finishTimerRef.current = window.setTimeout(() => {
        callbacksRef.current.onComplete(payload);
      }, delay);
    }
  }, []);

  const revealBoardMinesOnLoss = useCallback((source: CellState[], hitIdx: number) => {
    const revealed = source.map((c, i) => ({
      ...c,
      detonated: i === hitIdx,
      revealed: c.mine ? true : c.revealed,
    }));
    setBoard(revealed);
    setPhase('lost');
    callbacksRef.current.onActivityPulse?.(0.9);
  }, []);

  const applyRevealAt = useCallback(
    (idx: number, currentBoard: CellState[], isFirstClick: boolean) => {
      const working = isFirstClick ? populateMines(idx) : currentBoard;
      const cell = working[idx];
      if (cell.flagged) return;

      // Chording: clicking an already-revealed number with matching adjacent flags opens safe neighbors
      if (cell.revealed && cell.adjacent > 0) {
        const neighbors = getNeighbors(idx);
        const adjFlags = neighbors.filter((n) => working[n].flagged).length;
        if (adjFlags !== cell.adjacent) return;

        let next = working.map((c) => ({ ...c }));
        for (const n of neighbors) {
          if (next[n].flagged || next[n].revealed) continue;
          if (next[n].mine) {
            revealBoardMinesOnLoss(next, n);
            return;
          }
          next = floodReveal(next, n);
        }

        const safeCleared = next.filter((c) => c.revealed && !c.mine).length;
        setBoard(next);
        callbacksRef.current.onActivityPulse?.(0.45);
        if (safeCleared >= SAFE_TOTAL) {
          finishVictory(elapsedRef.current);
        }
        return;
      }

      if (cell.revealed) return;

      if (cell.mine) {
        revealBoardMinesOnLoss(working, idx);
        return;
      }

      const next = floodReveal(working, idx);
      const safeCleared = next.filter((c) => c.revealed && !c.mine).length;
      if (isFirstClick) {
        setPhase('playing');
      }
      setBoard(next);
      callbacksRef.current.onActivityPulse?.(0.32);

      if (safeCleared >= SAFE_TOTAL) {
        finishVictory(elapsedRef.current);
      }
    },
    [finishVictory, revealBoardMinesOnLoss],
  );

  const toggleFlagAt = useCallback(
    (idx: number) => {
      if (phase === 'won' || phase === 'lost') return;
      const cell = board[idx];
      if (cell.revealed) return;
      const next = board.map((c, i) =>
        i === idx ? { ...c, flagged: !c.flagged } : c,
      );
      setBoard(next);
      callbacksRef.current.onActivityPulse?.(0.24);
    },
    [board, phase],
  );

  const handleCellClick = (idx: number) => {
    if (phase === 'won' || phase === 'lost') return;
    setCursorIdx(idx);
    if (flagMode && !board[idx].revealed) {
      toggleFlagAt(idx);
      return;
    }
    applyRevealAt(idx, board, phase === 'armed');
  };

  const handleCellContextMenu = (e: MouseEvent, idx: number) => {
    e.preventDefault();
    if (phase === 'won' || phase === 'lost') return;
    setCursorIdx(idx);
    toggleFlagAt(idx);
  };

  const handleSkip = useCallback(() => {
    if (doneRef.current) return;
    doneRef.current = true;
    if (finishTimerRef.current !== null) {
      window.clearTimeout(finishTimerRef.current);
    }
    callbacksRef.current.onActivityPulse?.(0.55);
    callbacksRef.current.onComplete({
      gameId: 'ice-sweep',
      gameTitle: 'ICE SWEEP',
      outcomeSummary: `auto-run engaged -> ${targetName} ledger brief unlocked`,
      badgeSummary: 'Auto-run',
      reason: 'auto-skip',
      scoreRatio: 1,
    });
  }, [targetName]);

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    callbacksRef.current.onKeyPress?.(e.code);

    if (e.key === 'Escape') {
      e.preventDefault();
      handleSkip();
      return;
    }
    if ((e.key === 'r' || e.key === 'R') && phase !== 'won') {
      e.preventDefault();
      onReset();
      return;
    }
    if (phase === 'won' || phase === 'lost') return;

    const r = Math.floor(cursorIdx / COLS);
    const c = cursorIdx % COLS;

    if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
      e.preventDefault();
      setCursorIdx(r * COLS + ((c + 1) % COLS));
    } else if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
      e.preventDefault();
      setCursorIdx(r * COLS + ((c - 1 + COLS) % COLS));
    } else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
      e.preventDefault();
      setCursorIdx(((r + 1) % ROWS) * COLS + c);
    } else if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
      e.preventDefault();
      setCursorIdx(((r - 1 + ROWS) % ROWS) * COLS + c);
    } else if (e.key === 'f' || e.key === 'F') {
      e.preventDefault();
      toggleFlagAt(cursorIdx);
    } else if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      handleCellClick(cursorIdx);
    }
  };

  const minesRemaining = MINE_COUNT - flaggedCount;

  return (
    <div
      ref={rootRef}
      tabIndex={-1}
      onKeyDown={handleKeyDown}
      className="flex h-full min-h-0 flex-col gap-2.5 font-mono outline-none"
    >
      {/* Top HUD */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-[#050B07]/75 px-3 py-2 text-[11px]">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 tabular-nums">
          <span>
            <span className="text-[#96AD9E]">SAFE </span>
            <span className="font-semibold text-[#ECFFF2]">
              {revealedSafe}/{SAFE_TOTAL}
            </span>
          </span>
          <span>
            <span className="text-[#96AD9E]">ICE </span>
            <span className="font-semibold text-[#4ADE80]">
              {minesRemaining}
            </span>
          </span>
          <span>
            <span className="text-[#96AD9E]">TIME </span>
            <span ref={timerSpanRef} className="font-semibold text-[#ECFFF2]">
              0.0s
            </span>
          </span>
        </div>

        <button
          type="button"
          data-interactive="true"
          disabled={phase === 'won' || phase === 'lost'}
          onClick={() => setFlagMode((m) => !m)}
          className={`min-h-[28px] cursor-pointer border px-2.5 text-[10px] font-semibold tracking-wider transition-colors disabled:opacity-45 ${
            flagMode
              ? 'border-[#ECFFF2] bg-[#22C55E]/32 text-[#ECFFF2]'
              : 'border-[#22C55E]/40 bg-[#09140D] text-[#4ADE80] hover:border-[#ECFFF2]'
          }`}
        >
          {flagMode ? 'MODE: FLAG ▲' : 'MODE: DIG'}
        </button>
      </div>

      {/* Main Playfield: 10x8 Minesweeper Grid + Right Tactical Sidebar */}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 sm:grid-cols-[auto_1fr] sm:items-start">
        <div
          role="grid"
          aria-label={`${targetName} ICE sweep minefield`}
          onContextMenu={(e) => e.preventDefault()}
          className="grid w-full gap-[3px] border border-[#22C55E]/35 bg-[#040905]/90 p-1.5 sm:inline-grid sm:w-fit"
          style={{
            gridTemplateColumns: `repeat(${COLS}, minmax(0, 1fr))`,
          }}
        >
          {board.map((cell, idx) => {
            const isCursor =
              (phase === 'armed' || phase === 'playing') && cursorIdx === idx;
            return (
              <button
                key={idx}
                type="button"
                role="gridcell"
                tabIndex={-1}
                data-interactive={
                  phase === 'armed' || phase === 'playing' ? 'true' : undefined
                }
                aria-label={`Row ${Math.floor(idx / COLS) + 1} Col ${(idx % COLS) + 1}, ${
                  cell.revealed
                    ? cell.mine
                      ? 'ICE mine'
                      : `${cell.adjacent} nearby`
                    : cell.flagged
                      ? 'flagged'
                      : 'hidden'
                }`}
                onClick={() => handleCellClick(idx)}
                onContextMenu={(e) => handleCellContextMenu(e, idx)}
                onMouseEnter={() => {
                  if (phase === 'armed' || phase === 'playing') setCursorIdx(idx);
                }}
                className={`inline-flex aspect-square w-full items-center justify-center border text-[12px] leading-none font-semibold tabular-nums transition-colors duration-75 select-none sm:h-[34px] sm:w-[34px] ${
                  cell.detonated
                    ? 'border-[#ECFFF2] bg-[#ECFFF2]/28 text-[#ECFFF2]'
                    : cell.revealed && cell.mine
                      ? 'border-[#4ADE80]/60 bg-[#22C55E]/22 text-[#ECFFF2]'
                      : cell.revealed
                        ? `border-[#22C55E]/12 bg-[#040905]/70 ${
                            cell.adjacent > 0
                              ? `${numberToneClass(cell.adjacent)} cursor-pointer`
                              : 'text-[#96AD9E]/25'
                          }`
                        : cell.flagged
                          ? 'cursor-pointer border-[#ECFFF2]/75 bg-[#22C55E]/24 text-[#ECFFF2]'
                          : isCursor
                            ? 'cursor-pointer border-[#ECFFF2]/85 bg-[#22C55E]/20 text-[#ECFFF2]'
                            : 'cursor-pointer border-[#22C55E]/34 bg-[#0B1910] text-transparent hover:border-[#4ADE80]/80 hover:bg-[#22C55E]/18'
                }`}
              >
                {cell.revealed
                  ? cell.mine
                    ? '✕'
                    : cell.adjacent > 0
                      ? cell.adjacent
                      : '·'
                  : cell.flagged
                    ? '▲'
                    : ''}
              </button>
            );
          })}
        </div>

        {/* Right Tactical Column */}
        <div className="flex min-w-0 flex-1 flex-col justify-between gap-2.5 self-stretch">
          <div className="space-y-2.5">
            <div className="border-b border-[#22C55E]/18 pb-2">
              <div className="text-[10px] font-semibold tracking-[0.14em] text-[#4ADE80] uppercase">
                ICE SWEEP // MINESWEEPER
              </div>
              <p className="mt-1 font-sans text-[12px] leading-snug text-[#96AD9E]">
                Clear all {SAFE_TOTAL} clean vault sectors. Numbers count adjacent armed ICE mines.
              </p>
            </div>

            {phase === 'won' && (
              <div
                aria-live="polite"
                className="zd-core-glow border border-[#ECFFF2]/75 bg-[#22C55E]/28 px-2.5 py-2 text-center text-[11px] font-semibold tracking-[0.14em] text-[#ECFFF2] uppercase"
              >
                VAULT SECTORS CLEARED
              </div>
            )}

            {phase === 'lost' && (
              <div
                aria-live="polite"
                className="space-y-2 border border-[#4ADE80]/60 bg-[#050B07]/90 px-2.5 py-2 text-[11px]"
              >
                <div className="font-semibold text-[#ECFFF2]">
                  ICE detonated — {revealedSafe}/{SAFE_TOTAL} cleared
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    data-interactive="true"
                    onClick={onReset}
                    className="zd-btn-primary min-h-[32px] cursor-pointer px-3 text-[11px] font-semibold"
                  >
                    [ Retry sweep ]
                  </button>
                  <button
                    type="button"
                    data-interactive="true"
                    onClick={handleSkip}
                    className="zd-btn-ghost min-h-[32px] cursor-pointer px-2.5 text-[11px]"
                  >
                    [ Open brief ]
                  </button>
                </div>
              </div>
            )}

            {(phase === 'armed' || phase === 'playing') && (
              <ul className="space-y-1 text-[11px] text-[#96AD9E]">
                <li>
                  <span className="text-[#4ADE80]">Click / Space</span> · dig or chord number
                </li>
                <li>
                  <span className="text-[#4ADE80]">Right-click / F</span> · mark ICE mine ▲
                </li>
                <li>
                  <span className="text-[#4ADE80]">First click</span> · guaranteed safe pocket
                </li>
              </ul>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 border-t border-[#22C55E]/18 pt-2">
            <button
              type="button"
              data-interactive="true"
              disabled={phase === 'won'}
              onClick={onReset}
              className="zd-btn-ghost min-h-[34px] cursor-pointer px-2.5 text-[11px] disabled:opacity-45"
            >
              [ Reset ]
            </button>
            <button
              type="button"
              data-interactive="true"
              disabled={phase === 'won'}
              onClick={handleSkip}
              className="zd-btn-ghost min-h-[34px] cursor-pointer px-2.5 text-[11px] text-[#96AD9E] disabled:opacity-45"
            >
              [ Skip ]
            </button>
            <button
              type="button"
              data-interactive="true"
              disabled={phase === 'won'}
              onClick={onBackToTargets}
              className="zd-btn-ghost min-h-[34px] cursor-pointer px-2.5 text-[11px] text-[#96AD9E] disabled:opacity-45"
            >
              [ Targets ]
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
