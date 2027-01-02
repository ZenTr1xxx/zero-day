import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type TouchEvent as ReactTouchEvent,
} from 'react';
import { bakeGlowDot, bakeRoundedSquare, type BakedSprite } from '../../canvas/sprites';
import { prefersReducedMotion } from '../../utils/scramble';
import type { TerminalGameProps } from './types';

const COLS = 22;
const ROWS = 13;
const CELL = 25;
const LOGICAL_W = COLS * CELL; // 550
const LOGICAL_H = ROWS * CELL; // 325
const GOAL_NODES = 14;
const BASE_TPS = 7.4; // ticks per second
const MAX_TPS = 12.6;
const BARRIER_TELEGRAPH_SEC = 0.85;

interface GridPos {
  x: number;
  y: number;
}

type Dir = 'up' | 'down' | 'left' | 'right';

interface BarrierCell {
  x: number;
  y: number;
  armTimer: number; // > 0 means warning telegraph, 0 means solid obstacle
}

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
}

type WormPhase = 'ready' | 'playing' | 'won' | 'lost';

const DIR_VEC: Record<Dir, GridPos> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

const OPPOSITE: Record<Dir, Dir> = {
  up: 'down',
  down: 'up',
  left: 'right',
  right: 'left',
};

function cellId(x: number, y: number): string {
  return `${x},${y}`;
}

/**
 * Logistics VPN — WORM ROUTE (Classic CRT Snake + Dynamic ICE Firewall Barriers).
 * Harvest 14 encrypted depot payloads across a 22x13 subnet grid while speed accelerates
 * and telegraphed 2-cell ICE walls deploy every 2 payloads.
 * Features a 2-step turn buffer for razor-sharp responsive cornering.
 */
export function WormRouteGame({
  targetName,
  onComplete,
  onReset,
  onBackToTargets,
  onActivityPulse,
  onKeyPress,
}: TerminalGameProps) {
  const [phase, setPhase] = useState<WormPhase>('ready');
  const [finalScore, setFinalScore] = useState(0);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const depotsHudRef = useRef<HTMLSpanElement | null>(null);
  const speedHudRef = useRef<HTMLSpanElement | null>(null);
  const iceHudRef = useRef<HTMLSpanElement | null>(null);

  const steerFnRef = useRef<((dir: Dir) => void) | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const doneRef = useRef(false);
  const finishTimerRef = useRef<number | null>(null);

  const callbacksRef = useRef({ onComplete, onActivityPulse, onKeyPress });
  callbacksRef.current = { onComplete, onActivityPulse, onKeyPress };

  const handleSkip = useCallback(() => {
    if (doneRef.current) return;
    doneRef.current = true;
    if (finishTimerRef.current !== null) {
      window.clearTimeout(finishTimerRef.current);
    }
    callbacksRef.current.onActivityPulse?.(0.55);
    callbacksRef.current.onComplete({
      gameId: 'worm-route',
      gameTitle: 'WORM ROUTE',
      outcomeSummary: `auto-run engaged -> ${targetName} brief unlocked`,
      badgeSummary: 'Auto-run',
      reason: 'auto-skip',
      scoreRatio: 1,
    });
  }, [targetName]);

  useEffect(() => {
    return () => {
      if (finishTimerRef.current !== null) {
        window.clearTimeout(finishTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(LOGICAL_W * dpr);
    canvas.height = Math.floor(LOGICAL_H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const headHalo: BakedSprite = bakeGlowDot(
      6,
      16,
      'rgba(236, 255, 242, 0.95)',
      'rgba(74, 222, 128, 0.72)',
      'rgba(34, 197, 94, 0)',
      dpr,
    );
    const payloadHalo: BakedSprite = bakeGlowDot(
      5,
      17,
      'rgba(236, 255, 242, 1)',
      'rgba(34, 197, 94, 0.8)',
      'rgba(34, 197, 94, 0)',
      dpr,
    );
    const sparkSprite: BakedSprite = bakeRoundedSquare(
      3.2,
      0.6,
      'rgba(236, 255, 242, 1)',
      'rgba(34, 197, 94, 0.72)',
      4,
      dpr,
    );

    // Initial worm centered left heading right
    const snake: GridPos[] = [
      { x: 7, y: 6 },
      { x: 6, y: 6 },
      { x: 5, y: 6 },
      { x: 4, y: 6 },
    ];
    let currentDir: Dir = 'right';
    const turnQueue: Dir[] = [];
    const barriers: BarrierCell[] = [];
    const sparks: Spark[] = [];

    let collected = 0;
    let growPending = 0;
    let localPhase: WormPhase = 'ready';
    let stepAccum = 0;
    let elapsedSec = 0;

    const isOccupied = (x: number, y: number): boolean => {
      for (const seg of snake) {
        if (seg.x === x && seg.y === y) return true;
      }
      for (const b of barriers) {
        if (b.x === x && b.y === y) return true;
      }
      return false;
    };

    const spawnPayload = (): GridPos => {
      const candidates: GridPos[] = [];
      for (let y = 1; y < ROWS - 1; y++) {
        for (let x = 1; x < COLS - 1; x++) {
          if (!isOccupied(x, y)) candidates.push({ x, y });
        }
      }
      if (candidates.length === 0) {
        for (let y = 0; y < ROWS; y++) {
          for (let x = 0; x < COLS; x++) {
            if (!isOccupied(x, y)) candidates.push({ x, y });
          }
        }
      }
      return candidates[Math.floor(Math.random() * candidates.length)] ?? { x: 15, y: 6 };
    };

    let payload: GridPos = { x: 15, y: 6 };

    const spawnIceBarrierPair = () => {
      const head = snake[0];
      const dv = DIR_VEC[currentDir];
      const forwardCells = new Set<string>();
      for (let s = 1; s <= 5; s++) {
        forwardCells.add(cellId(head.x + dv.x * s, head.y + dv.y * s));
      }

      const pairs: Array<[GridPos, GridPos]> = [];
      for (let y = 2; y < ROWS - 2; y++) {
        for (let x = 2; x < COLS - 2; x++) {
          const dist1 = Math.abs(x - head.x) + Math.abs(y - head.y);
          if (dist1 < 4) continue;
          if (isOccupied(x, y) || (payload.x === x && payload.y === y)) continue;
          if (forwardCells.has(cellId(x, y))) continue;

          // Horizontal or vertical 2-cell barrier pair
          const offsets: GridPos[] = [
            { x: 1, y: 0 },
            { x: 0, y: 1 },
          ];
          for (const off of offsets) {
            const x2 = x + off.x;
            const y2 = y + off.y;
            const dist2 = Math.abs(x2 - head.x) + Math.abs(y2 - head.y);
            if (dist2 < 4) continue;
            if (isOccupied(x2, y2) || (payload.x === x2 && payload.y === y2)) continue;
            if (forwardCells.has(cellId(x2, y2))) continue;
            pairs.push([
              { x, y },
              { x: x2, y: y2 },
            ]);
          }
        }
      }

      if (pairs.length > 0) {
        const chosen = pairs[Math.floor(Math.random() * pairs.length)];
        barriers.push(
          { x: chosen[0].x, y: chosen[0].y, armTimer: BARRIER_TELEGRAPH_SEC },
          { x: chosen[1].x, y: chosen[1].y, armTimer: BARRIER_TELEGRAPH_SEC },
        );
      }
    };

    const spawnSparks = (gx: number, gy: number, count: number) => {
      if (prefersReducedMotion()) return;
      const cx = (gx + 0.5) * CELL;
      const cy = (gy + 0.5) * CELL;
      for (let i = 0; i < count; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 45 + Math.random() * 130;
        sparks.push({
          x: cx,
          y: cy,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          life: 0,
          maxLife: 0.25 + Math.random() * 0.2,
        });
      }
      if (sparks.length > 56) sparks.splice(0, sparks.length - 56);
    };

    const currentTps = () => {
      const frac = collected / GOAL_NODES;
      return BASE_TPS + frac * (MAX_TPS - BASE_TPS);
    };

    const syncHud = () => {
      if (depotsHudRef.current) {
        depotsHudRef.current.textContent = `${collected}/${GOAL_NODES}`;
      }
      if (speedHudRef.current) {
        speedHudRef.current.textContent = `${(currentTps() / BASE_TPS).toFixed(1)}×`;
      }
      if (iceHudRef.current) {
        iceHudRef.current.textContent = `${barriers.length / 2}`;
      }
    };
    syncHud();

    const enqueueDir = (next: Dir) => {
      if (localPhase === 'won' || localPhase === 'lost') return;
      if (localPhase === 'ready') {
        if (next === OPPOSITE[currentDir]) return;
        currentDir = next;
        localPhase = 'playing';
        setPhase('playing');
        callbacksRef.current.onActivityPulse?.(0.32);
        return;
      }

      const lastPlanned =
        turnQueue.length > 0 ? turnQueue[turnQueue.length - 1] : currentDir;
      if (next === lastPlanned || next === OPPOSITE[lastPlanned]) return;
      if (turnQueue.length < 2) {
        turnQueue.push(next);
      }
    };
    steerFnRef.current = enqueueDir;

    const triggerVictory = () => {
      if (doneRef.current) return;
      doneRef.current = true;
      localPhase = 'won';
      setFinalScore(GOAL_NODES);
      setPhase('won');
      callbacksRef.current.onActivityPulse?.(1.0);

      const payloadResult = {
        gameId: 'worm-route' as const,
        gameTitle: 'WORM ROUTE',
        outcomeSummary: `all ${GOAL_NODES} depot payloads harvested (worm length ${snake.length}) -> ACCESS_PATH_CONFIRMED`,
        badgeSummary: `${GOAL_NODES}/${GOAL_NODES} depots · len ${snake.length}`,
        reason: 'complete' as const,
        scoreRatio: 1,
      };
      const delay = prefersReducedMotion() ? 0 : 750;
      if (delay === 0) {
        callbacksRef.current.onComplete(payloadResult);
      } else {
        finishTimerRef.current = window.setTimeout(() => {
          callbacksRef.current.onComplete(payloadResult);
        }, delay);
      }
    };

    const triggerCrash = () => {
      localPhase = 'lost';
      setFinalScore(collected);
      setPhase('lost');
      spawnSparks(snake[0].x, snake[0].y, 14);
      callbacksRef.current.onActivityPulse?.(0.88);
    };

    const stepTick = () => {
      if (turnQueue.length > 0) {
        currentDir = turnQueue.shift()!;
      }
      const dv = DIR_VEC[currentDir];
      const nextHead = { x: snake[0].x + dv.x, y: snake[0].y + dv.y };

      // Wall collision
      if (
        nextHead.x < 0 ||
        nextHead.x >= COLS ||
        nextHead.y < 0 ||
        nextHead.y >= ROWS
      ) {
        triggerCrash();
        return;
      }

      // Solid ICE barrier collision
      for (const b of barriers) {
        if (b.armTimer <= 0 && b.x === nextHead.x && b.y === nextHead.y) {
          triggerCrash();
          return;
        }
      }

      // Self collision (ignore tail tip if not growing this tick)
      const checkLen = growPending > 0 ? snake.length : snake.length - 1;
      for (let i = 0; i < checkLen; i++) {
        if (snake[i].x === nextHead.x && snake[i].y === nextHead.y) {
          triggerCrash();
          return;
        }
      }

      snake.unshift(nextHead);
      if (growPending > 0) {
        growPending -= 1;
      } else {
        snake.pop();
      }

      // Check payload harvest
      if (nextHead.x === payload.x && nextHead.y === payload.y) {
        collected += 1;
        growPending += 1;
        spawnSparks(payload.x, payload.y, 12);
        callbacksRef.current.onActivityPulse?.(0.6);

        if (collected >= GOAL_NODES) {
          syncHud();
          triggerVictory();
          return;
        }

        payload = spawnPayload();
        if (collected % 2 === 0 && barriers.length < 12) {
          spawnIceBarrierPair();
        }
        syncHud();
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const tag = (document.activeElement as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (document.querySelector('[aria-modal="true"]')) return;

      callbacksRef.current.onKeyPress?.(e.code);

      if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
        e.preventDefault();
        enqueueDir('up');
      } else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
        e.preventDefault();
        enqueueDir('down');
      } else if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        e.preventDefault();
        enqueueDir('left');
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        e.preventDefault();
        enqueueDir('right');
      } else if (e.key === ' ' && localPhase === 'ready') {
        e.preventDefault();
        enqueueDir('right');
      } else if ((e.key === 'r' || e.key === 'R') && localPhase !== 'won') {
        e.preventDefault();
        onReset();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        handleSkip();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    const draw = () => {
      ctx.fillStyle = '#040A06';
      ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

      // Subtle CRT dot grid
      ctx.fillStyle = 'rgba(34, 197, 94, 0.14)';
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          ctx.fillRect(c * CELL + CELL * 0.5 - 0.75, r * CELL + CELL * 0.5 - 0.75, 1.5, 1.5);
        }
      }

      // ICE Firewall barriers (telegraphing & solid)
      for (const b of barriers) {
        const bx = b.x * CELL + 2;
        const by = b.y * CELL + 2;
        const bw = CELL - 4;
        if (b.armTimer > 0) {
          const blink = 0.35 + 0.55 * Math.abs(Math.sin(elapsedSec * 16));
          ctx.strokeStyle = `rgba(236, 255, 242, ${blink.toFixed(2)})`;
          ctx.lineWidth = 1.4;
          ctx.setLineDash([4, 3]);
          ctx.strokeRect(bx + 0.5, by + 0.5, bw - 1, bw - 1);
          ctx.setLineDash([]);
        } else {
          ctx.fillStyle = 'rgba(34, 197, 94, 0.22)';
          ctx.strokeStyle = '#4ADE80';
          ctx.lineWidth = 1.3;
          ctx.fillRect(bx, by, bw, bw);
          ctx.strokeRect(bx + 0.5, by + 0.5, bw - 1, bw - 1);
          // Crisp cross hatch inside solid ICE block
          ctx.strokeStyle = 'rgba(236, 255, 242, 0.42)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(bx + 4, by + 4);
          ctx.lineTo(bx + bw - 4, by + bw - 4);
          ctx.moveTo(bx + bw - 4, by + 4);
          ctx.lineTo(bx + 4, by + bw - 4);
          ctx.stroke();
        }
      }

      // Pulsing Encrypted Depot Payload Diamond
      const px = (payload.x + 0.5) * CELL;
      const py = (payload.y + 0.5) * CELL;
      const pulse = 0.85 + 0.2 * Math.sin(elapsedSec * 6.2);
      ctx.globalAlpha = 0.85;
      const haloSize = payloadHalo.cssSize * pulse;
      ctx.drawImage(
        payloadHalo.canvas,
        px - haloSize * 0.5,
        py - haloSize * 0.5,
        haloSize,
        haloSize,
      );
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#ECFFF2';
      ctx.beginPath();
      ctx.moveTo(px, py - 7);
      ctx.lineTo(px + 7, py);
      ctx.lineTo(px, py + 7);
      ctx.lineTo(px - 7, py);
      ctx.closePath();
      ctx.fill();

      // Worm segments (tail -> head)
      for (let i = snake.length - 1; i >= 0; i--) {
        const seg = snake[i];
        const cx = seg.x * CELL;
        const cy = seg.y * CELL;
        const isHead = i === 0;
        const fade = 1 - (i / Math.max(1, snake.length)) * 0.55;

        if (isHead) {
          ctx.drawImage(
            headHalo.canvas,
            cx + CELL * 0.5 - headHalo.half,
            cy + CELL * 0.5 - headHalo.half,
            headHalo.cssSize,
            headHalo.cssSize,
          );
          ctx.fillStyle = '#ECFFF2';
          ctx.fillRect(cx + 3, cy + 3, CELL - 6, CELL - 6);
          // Crisp dark eye/direction slit on head
          const dv = DIR_VEC[currentDir];
          ctx.fillStyle = '#050B07';
          ctx.fillRect(
            cx + CELL * 0.5 + dv.x * 4 - 2,
            cy + CELL * 0.5 + dv.y * 4 - 2,
            4,
            4,
          );
        } else {
          const inset = i > snake.length - 3 ? 5 : 3.5;
          ctx.fillStyle = `rgba(74, 222, 128, ${(0.35 + fade * 0.6).toFixed(2)})`;
          ctx.fillRect(cx + inset, cy + inset, CELL - inset * 2, CELL - inset * 2);
          ctx.strokeStyle = `rgba(236, 255, 242, ${(0.18 + fade * 0.35).toFixed(2)})`;
          ctx.lineWidth = 1;
          ctx.strokeRect(
            cx + inset + 0.5,
            cy + inset + 0.5,
            CELL - inset * 2 - 1,
            CELL - inset * 2 - 1,
          );
        }
      }

      // Sparks
      for (const sp of sparks) {
        ctx.globalAlpha = Math.max(0, 1 - sp.life / sp.maxLife);
        ctx.drawImage(
          sparkSprite.canvas,
          sp.x - sparkSprite.half,
          sp.y - sparkSprite.half,
          sparkSprite.cssSize,
          sparkSprite.cssSize,
        );
      }
      ctx.globalAlpha = 1;

      if (localPhase === 'ready') {
        ctx.fillStyle = 'rgba(236, 255, 242, 0.88)';
        ctx.font = '600 11px "JetBrains Mono", ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.fillText(
          'PRESS ARROWS / WASD OR D-PAD TO ROUTE WORM',
          LOGICAL_W * 0.5,
          LOGICAL_H - 22,
        );
      }
    };

    let rafId = 0;
    let lastTime = performance.now();

    const loop = (now: number) => {
      rafId = 0;
      if (document.hidden) return;
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      elapsedSec += dt;

      if (localPhase === 'playing') {
        for (const b of barriers) {
          if (b.armTimer > 0) {
            b.armTimer = Math.max(0, b.armTimer - dt);
          }
        }
        const stepInterval = 1 / currentTps();
        stepAccum += dt;
        while (stepAccum >= stepInterval && localPhase === 'playing') {
          stepAccum -= stepInterval;
          stepTick();
        }
      }

      for (let i = sparks.length - 1; i >= 0; i--) {
        const sp = sparks[i];
        sp.life += dt;
        if (sp.life >= sp.maxLife) {
          sparks.splice(i, 1);
          continue;
        }
        sp.x += sp.vx * dt;
        sp.y += sp.vy * dt;
      }

      draw();
      if ((localPhase !== 'won' && localPhase !== 'lost') || sparks.length > 0) {
        rafId = requestAnimationFrame(loop);
      }
    };

    const handleVis = () => {
      if (document.hidden) {
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
      } else if (!rafId && localPhase !== 'won' && localPhase !== 'lost') {
        lastTime = performance.now();
        rafId = requestAnimationFrame(loop);
      }
    };

    document.addEventListener('visibilitychange', handleVis);
    rafId = requestAnimationFrame(loop);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('visibilitychange', handleVis);
    };
  }, [handleSkip, onReset]);

  const handleTouchStart = (e: ReactTouchEvent<HTMLCanvasElement>) => {
    const t = e.touches[0];
    if (t) touchStartRef.current = { x: t.clientX, y: t.clientY };
  };

  const handleTouchEnd = (e: ReactTouchEvent<HTMLCanvasElement>) => {
    const start = touchStartRef.current;
    const t = e.changedTouches[0];
    touchStartRef.current = null;
    if (!start || !t) return;
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.hypot(dx, dy) < 18) return;
    if (Math.abs(dx) > Math.abs(dy)) {
      steerFnRef.current?.(dx > 0 ? 'right' : 'left');
    } else {
      steerFnRef.current?.(dy > 0 ? 'down' : 'up');
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-2 font-mono">
      {/* Top HUD */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-[#050B07]/75 px-3 py-1.5 text-[11px]">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 tabular-nums">
          <span>
            <span className="text-[#96AD9E]">DEPOTS </span>
            <span ref={depotsHudRef} className="font-semibold text-[#ECFFF2]">
              0/{GOAL_NODES}
            </span>
          </span>
          <span>
            <span className="text-[#96AD9E]">SPEED </span>
            <span ref={speedHudRef} className="font-semibold text-[#4ADE80]">
              1.0×
            </span>
          </span>
          <span>
            <span className="text-[#96AD9E]">ICE WALLS </span>
            <span ref={iceHudRef} className="font-semibold text-[#ECFFF2]">
              0
            </span>
          </span>
        </div>
        <span className="text-[10px] tracking-[0.12em] text-[#4ADE80] uppercase">
          WORM ROUTE // SNAKE
        </span>
      </div>

      {/* Playfield */}
      <div className="relative flex min-h-0 flex-1 items-center justify-center">
        <div className="relative w-full max-w-[540px] border border-[#22C55E]/38 bg-[#040A06]">
          <canvas
            ref={canvasRef}
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
            onClick={() => {
              if (phase === 'ready') steerFnRef.current?.('right');
            }}
            className="block aspect-[22/13] w-full cursor-pointer touch-none"
          />

          {phase === 'won' && (
            <div
              aria-live="polite"
              className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[#040A06]/72"
            >
              <div className="zd-core-glow border border-[#ECFFF2]/80 bg-[#09140D]/95 px-5 py-3 text-center text-xs font-semibold tracking-[0.16em] text-[#ECFFF2] uppercase">
                SUBNET ROUTED · 14/14
              </div>
            </div>
          )}

          {phase === 'lost' && (
            <div
              aria-live="polite"
              className="absolute inset-0 flex items-center justify-center bg-[#040A06]/82 p-4"
            >
              <div className="space-y-3 border border-[#4ADE80]/60 bg-[#09140D]/96 px-5 py-4 text-center text-xs">
                <div className="font-semibold text-[#ECFFF2]">
                  Link severed — {finalScore}/{GOAL_NODES} depots harvested
                </div>
                <div className="flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    data-interactive="true"
                    onClick={onReset}
                    className="zd-btn-primary min-h-[34px] cursor-pointer px-4 text-[11px] font-semibold"
                  >
                    [ Retry route ]
                  </button>
                  <button
                    type="button"
                    data-interactive="true"
                    onClick={handleSkip}
                    className="zd-btn-ghost min-h-[34px] cursor-pointer px-3 text-[11px]"
                  >
                    [ Open brief ]
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Bottom strip: compact tactile D-pad + utility buttons */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#22C55E]/18 pt-2">
        <div className="flex items-center gap-1" aria-label="Directional controls">
          {(
            [
              ['left', '←'],
              ['up', '↑'],
              ['down', '↓'],
              ['right', '→'],
            ] as const
          ).map(([dir, glyph]) => (
            <button
              key={dir}
              type="button"
              data-interactive="true"
              aria-label={`Steer ${dir}`}
              disabled={phase === 'won' || phase === 'lost'}
              onClick={() => steerFnRef.current?.(dir)}
              className="zd-btn-ghost flex h-8 w-8 cursor-pointer items-center justify-center text-xs font-semibold disabled:opacity-40"
            >
              {glyph}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            data-interactive="true"
            disabled={phase === 'won'}
            onClick={onReset}
            className="zd-btn-ghost min-h-[32px] cursor-pointer px-2.5 text-[11px] disabled:opacity-45"
          >
            [ Reset ]
          </button>
          <button
            type="button"
            data-interactive="true"
            disabled={phase === 'won'}
            onClick={handleSkip}
            className="zd-btn-ghost min-h-[32px] cursor-pointer px-2.5 text-[11px] text-[#96AD9E] disabled:opacity-45"
          >
            [ Skip ]
          </button>
          <button
            type="button"
            data-interactive="true"
            disabled={phase === 'won'}
            onClick={onBackToTargets}
            className="zd-btn-ghost min-h-[32px] cursor-pointer px-2.5 text-[11px] text-[#96AD9E] disabled:opacity-45"
          >
            [ Targets ]
          </button>
        </div>
      </div>
    </div>
  );
}
