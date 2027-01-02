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

// 19x13 classic symmetric zero-dead-end arcade maze with warp tunnel on row 6
const MAZE_TEMPLATE = [
  '###################',
  '#o.......#.......o#',
  '#.###.##.#.##.###.#',
  '#.................#',
  '#.###.#.###.#.###.#',
  '#.....#     #.....#',
  '  ###.##===##.###  ',
  '#.....##GGG##.....#',
  '#.###.#######.###.#',
  '#........P........#',
  '#.###.##.#.##.###.#',
  '#o.......#.......o#',
  '###################',
] as const;

const COLS = 19;
const ROWS = 13;
const CELL = 24;
const LOGICAL_W = COLS * CELL; // 456
const LOGICAL_H = ROWS * CELL; // 312

const START_LIVES = 3;
const PAC_SPEED = 5.4;
const PAC_POWER_SPEED = 5.95;
const POWER_DURATION_SEC = 6.5;

type Dir = 'up' | 'down' | 'left' | 'right';
type PacPhase = 'ready' | 'playing' | 'won' | 'lost';
type GhostMode = 'pen' | 'exiting' | 'chase' | 'frightened' | 'eaten';

interface Vec2 {
  x: number;
  y: number;
}

interface Ghost {
  id: number;
  role: 'hunter' | 'ambusher' | 'flanker';
  x: number;
  y: number;
  dir: Dir;
  mode: GhostMode;
  releaseTimer: number;
  baseSpeed: number;
  homeX: number;
  homeY: number;
}

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
}

const DIR_VEC: Record<Dir, Vec2> = {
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

const ALL_DIRS: readonly Dir[] = ['up', 'left', 'down', 'right'];

function tileAt(c: number, r: number): string {
  if (r < 0 || r >= ROWS) return '#';
  const wrappedC = ((c % COLS) + COLS) % COLS;
  return MAZE_TEMPLATE[r][wrappedC];
}

function isWalkableForPac(c: number, r: number): boolean {
  const ch = tileAt(c, r);
  return ch !== '#' && ch !== '=' && ch !== 'G';
}

function isWalkableForGhost(c: number, r: number, allowGate: boolean): boolean {
  const ch = tileAt(c, r);
  if (ch === '#') return false;
  if (ch === '=' || ch === 'G') return allowGate;
  return true;
}

function countInitialPellets(): number {
  let count = 0;
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const ch = MAZE_TEMPLATE[r][c];
      if (ch === '.' || ch === 'o') count += 1;
    }
  }
  return count;
}

/**
 * Bank Core — PAC BREACH (Classic CRT Pac-Man).
 * 19x13 symmetric arcade maze with side warp tunnel, 108 data pellets,
 * 4 corner Overclock power nodes, 3 distinct AI Sentinels (Hunter, Ambusher, Flanker),
 * buffered arcade cornering, pre-baked static maze cache (zero shadowBlur in rAF).
 */
export function PacBreachGame({
  targetName,
  onComplete,
  onReset,
  onBackToTargets,
  onActivityPulse,
  onKeyPress,
}: TerminalGameProps) {
  const [phase, setPhase] = useState<PacPhase>('ready');
  const [finalEaten, setFinalEaten] = useState(0);
  const [totalPellets] = useState(() => countInitialPellets());

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pelletsHudRef = useRef<HTMLSpanElement | null>(null);
  const livesHudRef = useRef<HTMLSpanElement | null>(null);
  const modeHudRef = useRef<HTMLSpanElement | null>(null);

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
      gameId: 'pac-breach',
      gameTitle: 'PAC BREACH',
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

    // Pre-bake static glowing CRT maze walls ONCE onto an offscreen canvas
    const mazeCache = document.createElement('canvas');
    mazeCache.width = canvas.width;
    mazeCache.height = canvas.height;
    const mCtx = mazeCache.getContext('2d', { alpha: false });
    if (mCtx) {
      mCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      mCtx.fillStyle = '#040A06';
      mCtx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          const ch = MAZE_TEMPLATE[r][c];
          const x = c * CELL;
          const y = r * CELL;

          if (ch === '#') {
            mCtx.fillStyle = '#091B10';
            mCtx.fillRect(x + 1, y + 1, CELL - 2, CELL - 2);

            // Draw crisp phosphor outlines only on exposed wall borders
            mCtx.strokeStyle = 'rgba(34, 197, 94, 0.72)';
            mCtx.lineWidth = 1.6;
            mCtx.beginPath();
            if (r > 0 && MAZE_TEMPLATE[r - 1][c] !== '#') {
              mCtx.moveTo(x + 1, y + 1.5);
              mCtx.lineTo(x + CELL - 1, y + 1.5);
            }
            if (r < ROWS - 1 && MAZE_TEMPLATE[r + 1][c] !== '#') {
              mCtx.moveTo(x + 1, y + CELL - 1.5);
              mCtx.lineTo(x + CELL - 1, y + CELL - 1.5);
            }
            if (c > 0 && MAZE_TEMPLATE[r][c - 1] !== '#') {
              mCtx.moveTo(x + 1.5, y + 1);
              mCtx.lineTo(x + 1.5, y + CELL - 1);
            }
            if (c < COLS - 1 && MAZE_TEMPLATE[r][c + 1] !== '#') {
              mCtx.moveTo(x + CELL - 1.5, y + 1);
              mCtx.lineTo(x + CELL - 1.5, y + CELL - 1);
            }
            mCtx.stroke();
          } else if (ch === '=') {
            // Sentinel pen exit gate
            mCtx.fillStyle = 'rgba(236, 255, 242, 0.7)';
            mCtx.fillRect(x, y + CELL * 0.5 - 1.5, CELL, 3);
          }
        }
      }
    }

    const powerOrbSprite: BakedSprite = bakeGlowDot(
      4.5,
      14,
      'rgba(236, 255, 242, 1)',
      'rgba(74, 222, 128, 0.85)',
      'rgba(34, 197, 94, 0)',
      dpr,
    );
    const pacHaloSprite: BakedSprite = bakeGlowDot(
      6,
      15,
      'rgba(236, 255, 242, 0.75)',
      'rgba(74, 222, 128, 0.45)',
      'rgba(34, 197, 94, 0)',
      dpr,
    );
    const sparkSprite: BakedSprite = bakeRoundedSquare(
      3,
      0.5,
      'rgba(236, 255, 242, 1)',
      'rgba(34, 197, 94, 0.75)',
      4,
      dpr,
    );

    // Mutable pellets grid: 0 = empty, 1 = dot, 2 = power node
    const pellets = new Uint8Array(COLS * ROWS);
    let totalCount = 0;
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const ch = MAZE_TEMPLATE[r][c];
        if (ch === '.') {
          pellets[r * COLS + c] = 1;
          totalCount += 1;
        } else if (ch === 'o') {
          pellets[r * COLS + c] = 2;
          totalCount += 1;
        }
      }
    }

    let eatenCount = 0;
    let lives = START_LIVES;
    let powerTimer = 0;
    let hitFreezeTimer = 0;
    let elapsedSec = 0;
    let localPhase: PacPhase = 'ready';

    const pac = {
      x: 9,
      y: 9,
      dir: 'left' as Dir,
      desiredDir: 'left' as Dir,
      moving: false,
    };

    const makeGhosts = (): Ghost[] => [
      {
        id: 0,
        role: 'hunter',
        x: 9,
        y: 5,
        dir: 'left',
        mode: 'chase',
        releaseTimer: 0,
        baseSpeed: 4.55,
        homeX: 9,
        homeY: 7,
      },
      {
        id: 1,
        role: 'ambusher',
        x: 8,
        y: 7,
        dir: 'up',
        mode: 'pen',
        releaseTimer: 2.2,
        baseSpeed: 4.35,
        homeX: 8,
        homeY: 7,
      },
      {
        id: 2,
        role: 'flanker',
        x: 10,
        y: 7,
        dir: 'up',
        mode: 'pen',
        releaseTimer: 4.8,
        baseSpeed: 4.2,
        homeX: 10,
        homeY: 7,
      },
    ];

    let ghosts = makeGhosts();
    const sparks: Spark[] = [];

    const syncHud = () => {
      if (pelletsHudRef.current) {
        pelletsHudRef.current.textContent = `${eatenCount}/${totalCount}`;
      }
      if (livesHudRef.current) {
        livesHudRef.current.textContent =
          '●'.repeat(Math.max(0, lives)) + '○'.repeat(Math.max(0, START_LIVES - lives));
      }
      if (modeHudRef.current) {
        if (powerTimer > 0) {
          modeHudRef.current.textContent = `OVERCLOCK ${powerTimer.toFixed(1)}s`;
        } else {
          modeHudRef.current.textContent = 'STEALTH';
        }
      }
    };
    syncHud();

    const spawnSparks = (tileX: number, tileY: number, count: number) => {
      if (prefersReducedMotion()) return;
      const cx = (tileX + 0.5) * CELL;
      const cy = (tileY + 0.5) * CELL;
      for (let i = 0; i < count; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 45 + Math.random() * 130;
        sparks.push({
          x: cx,
          y: cy,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          life: 0,
          maxLife: 0.26 + Math.random() * 0.22,
        });
      }
      if (sparks.length > 64) sparks.splice(0, sparks.length - 64);
    };

    const steer = (next: Dir) => {
      if (localPhase === 'won' || localPhase === 'lost') return;
      pac.desiredDir = next;
      if (localPhase === 'ready') {
        pac.dir = next;
        pac.moving = true;
        localPhase = 'playing';
        setPhase('playing');
        callbacksRef.current.onActivityPulse?.(0.32);
      } else if (next === OPPOSITE[pac.dir]) {
        pac.dir = next;
        pac.moving = true;
      }
    };
    steerFnRef.current = steer;

    const triggerVictory = () => {
      if (doneRef.current) return;
      doneRef.current = true;
      localPhase = 'won';
      setFinalEaten(totalCount);
      setPhase('won');
      callbacksRef.current.onActivityPulse?.(1.0);

      const payload = {
        gameId: 'pac-breach' as const,
        gameTitle: 'PAC BREACH',
        outcomeSummary: `ledger maze drained (${totalCount}/${totalCount} packets · ${lives} lives left) -> ACCESS_PATH_CONFIRMED`,
        badgeSummary: `${totalCount}/${totalCount} packets · ${lives} lives`,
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
    };

    const resetPositionsAfterHit = () => {
      pac.x = 9;
      pac.y = 9;
      pac.dir = 'left';
      pac.desiredDir = 'left';
      pac.moving = true;
      powerTimer = 0;
      ghosts = makeGhosts();
      hitFreezeTimer = 0.55;
      syncHud();
    };

    const chooseGhostDirAtTile = (g: Ghost, cx: number, cy: number): Dir => {
      const allowGate = g.mode === 'eaten' || g.mode === 'exiting';
      const valid = ALL_DIRS.filter((d) => {
        if (d === OPPOSITE[g.dir]) return false;
        const v = DIR_VEC[d];
        return isWalkableForGhost(cx + v.x, cy + v.y, allowGate);
      });

      if (valid.length === 0) {
        const rev = OPPOSITE[g.dir];
        const v = DIR_VEC[rev];
        return isWalkableForGhost(cx + v.x, cy + v.y, allowGate) ? rev : g.dir;
      }
      if (valid.length === 1) return valid[0];

      // Determine target coordinate by ghost mode & personality
      let tx = pac.x;
      let ty = pac.y;

      if (g.mode === 'eaten') {
        tx = 9;
        ty = 7;
      } else if (g.mode === 'frightened') {
        // Maximize distance away from Pac-Man (with mild jitter so it feels organic)
        let bestDir = valid[0];
        let bestScore = -Infinity;
        for (const d of valid) {
          const v = DIR_VEC[d];
          const nx = cx + v.x;
          const ny = cy + v.y;
          const dist = Math.hypot(nx - pac.x, ny - pac.y) + Math.random() * 1.4;
          if (dist > bestScore) {
            bestScore = dist;
            bestDir = d;
          }
        }
        return bestDir;
      } else if (g.role === 'ambusher') {
        const pv = DIR_VEC[pac.dir];
        tx = pac.x + pv.x * 3;
        ty = pac.y + pv.y * 3;
      } else if (g.role === 'flanker') {
        const dPac = Math.hypot(cx - pac.x, cy - pac.y);
        if (dPac < 4.5) {
          tx = 1;
          ty = 11;
        }
      }

      let bestDir = valid[0];
      let bestDist = Infinity;
      for (const d of valid) {
        const v = DIR_VEC[d];
        const nx = cx + v.x;
        const ny = cy + v.y;
        const dist = (nx - tx) * (nx - tx) + (ny - ty) * (ny - ty);
        if (dist < bestDist) {
          bestDist = dist;
          bestDir = d;
        }
      }
      return bestDir;
    };

    const stepPac = (dt: number) => {
      const spd = powerTimer > 0 ? PAC_POWER_SPEED : PAC_SPEED;
      const move = spd * dt;

      // Attempt buffered turn whenever aligned close to a tile center
      const nearX = Math.round(pac.x);
      const nearY = Math.round(pac.y);
      const distCenter = Math.hypot(pac.x - nearX, pac.y - nearY);

      if (pac.desiredDir !== pac.dir && distCenter <= move + 0.14) {
        const dv = DIR_VEC[pac.desiredDir];
        if (isWalkableForPac(nearX + dv.x, nearY + dv.y)) {
          pac.x = nearX;
          pac.y = nearY;
          pac.dir = pac.desiredDir;
          pac.moving = true;
        }
      }

      const v = DIR_VEC[pac.dir];
      const nextX = pac.x + v.x * move;
      const nextY = pac.y + v.y * move;

      // Wrap-around horizontal warp tunnel on row 6
      if (Math.round(pac.y) === 6) {
        if (nextX < -0.45) {
          pac.x = COLS - 0.55;
          pac.y = 6;
          return;
        }
        if (nextX > COLS - 0.55) {
          pac.x = -0.45;
          pac.y = 6;
          return;
        }
      }

      // Check collision with wall ahead
      const aheadC = Math.round(pac.x + v.x * 0.51);
      const aheadR = Math.round(pac.y + v.y * 0.51);

      if (!isWalkableForPac(aheadC, aheadR)) {
        // Clamp smoothly at center of current tile
        const clampX = Math.round(pac.x);
        const clampY = Math.round(pac.y);
        if ((v.x > 0 && nextX >= clampX) || (v.x < 0 && nextX <= clampX)) {
          pac.x = clampX;
          pac.moving = false;
        } else {
          pac.x = nextX;
        }
        if ((v.y > 0 && nextY >= clampY) || (v.y < 0 && nextY <= clampY)) {
          pac.y = clampY;
          pac.moving = false;
        } else {
          pac.y = nextY;
        }
      } else {
        pac.x = nextX;
        pac.y = nextY;
        pac.moving = true;
        // Keep aligned on perpendicular axis for zero drift
        if (v.x !== 0) pac.y += (Math.round(pac.y) - pac.y) * 0.35;
        if (v.y !== 0) pac.x += (Math.round(pac.x) - pac.x) * 0.35;
      }

      // Eat pellet or Overclock power node at current tile
      const tc = ((Math.round(pac.x) % COLS) + COLS) % COLS;
      const tr = Math.max(0, Math.min(ROWS - 1, Math.round(pac.y)));
      const pVal = pellets[tr * COLS + tc];
      if (pVal > 0 && Math.hypot(pac.x - tc, pac.y - tr) < 0.42) {
        pellets[tr * COLS + tc] = 0;
        eatenCount += 1;

        if (pVal === 2) {
          powerTimer = POWER_DURATION_SEC;
          spawnSparks(tc, tr, 14);
          callbacksRef.current.onActivityPulse?.(0.75);
          for (const g of ghosts) {
            if (g.mode === 'chase') {
              g.mode = 'frightened';
              g.dir = OPPOSITE[g.dir];
            }
          }
        } else if (eatenCount % 5 === 0) {
          callbacksRef.current.onActivityPulse?.(0.2);
        }

        syncHud();
        if (eatenCount >= totalCount) {
          triggerVictory();
        }
      }
    };

    const stepGhosts = (dt: number) => {
      const progressBoost = (eatenCount / Math.max(1, totalCount)) * 0.65;

      for (const g of ghosts) {
        if (g.mode === 'pen') {
          g.releaseTimer -= dt;
          // Gentle bob inside pen
          g.y = g.homeY + Math.sin(elapsedSec * 5 + g.id) * 0.14;
          if (g.releaseTimer <= 0) {
            g.mode = 'exiting';
          }
          continue;
        }

        if (g.mode === 'exiting') {
          // Move horizontally to x=9, then up through gate to y=5
          const exitSpeed = 3.8 * dt;
          if (Math.abs(g.x - 9) > 0.08) {
            g.x += Math.sign(9 - g.x) * Math.min(exitSpeed, Math.abs(9 - g.x));
            g.dir = g.x < 9 ? 'right' : 'left';
          } else {
            g.x = 9;
            g.dir = 'up';
            g.y -= exitSpeed;
            if (g.y <= 5) {
              g.y = 5;
              g.mode = powerTimer > 0 ? 'frightened' : 'chase';
              g.dir = Math.random() < 0.5 ? 'left' : 'right';
            }
          }
          continue;
        }

        const speed =
          g.mode === 'eaten'
            ? 8.5
            : g.mode === 'frightened'
              ? 3.05
              : g.baseSpeed + progressBoost;
        const move = speed * dt;

        // If eaten eyes arrived back at gate/pen, respawn and exit
        if (g.mode === 'eaten' && Math.hypot(g.x - 9, g.y - 7) < 0.35) {
          g.x = 9;
          g.y = 7;
          g.mode = 'exiting';
          continue;
        }

        const v = DIR_VEC[g.dir];
        const prevX = g.x;
        const prevY = g.y;
        const nextX = prevX + v.x * move;
        const nextY = prevY + v.y * move;

        // Horizontal warp tunnel on row 6
        if (Math.round(g.y) === 6) {
          if (nextX < -0.45) {
            g.x = COLS - 0.55;
            g.y = 6;
            continue;
          }
          if (nextX > COLS - 0.55) {
            g.x = -0.45;
            g.y = 6;
            continue;
          }
        }

        // Check if crossing a tile center during this step
        const targetCx = v.x > 0 ? Math.floor(prevX) + 1 : v.x < 0 ? Math.ceil(prevX) - 1 : Math.round(prevX);
        const targetCy = v.y > 0 ? Math.floor(prevY) + 1 : v.y < 0 ? Math.ceil(prevY) - 1 : Math.round(prevY);

        const crossedX =
          (v.x > 0 && prevX <= targetCx && nextX >= targetCx) ||
          (v.x < 0 && prevX >= targetCx && nextX <= targetCx);
        const crossedY =
          (v.y > 0 && prevY <= targetCy && nextY >= targetCy) ||
          (v.y < 0 && prevY >= targetCy && nextY <= targetCy);

        if (crossedX || crossedY) {
          const cx = crossedX ? targetCx : Math.round(nextX);
          const cy = crossedY ? targetCy : Math.round(nextY);
          const overshoot = crossedX
            ? Math.abs(nextX - targetCx)
            : Math.abs(nextY - targetCy);
          const nextDir = chooseGhostDirAtTile(g, cx, cy);
          const nv = DIR_VEC[nextDir];
          g.dir = nextDir;
          g.x = cx + nv.x * overshoot;
          g.y = cy + nv.y * overshoot;
        } else {
          // Guard against stuck wall face
          const aheadC = Math.round(g.x + v.x * 0.51);
          const aheadR = Math.round(g.y + v.y * 0.51);
          if (!isWalkableForGhost(aheadC, aheadR, g.mode === 'eaten')) {
            g.x = Math.round(g.x);
            g.y = Math.round(g.y);
            g.dir = chooseGhostDirAtTile(g, g.x, g.y);
          } else {
            g.x = nextX;
            g.y = nextY;
          }
        }
      }

      // Check Pac-Man vs Ghost collisions
      for (const g of ghosts) {
        if (g.mode === 'pen' || g.mode === 'eaten') continue;
        const dist = Math.hypot(g.x - pac.x, g.y - pac.y);
        if (dist < 0.62) {
          if (g.mode === 'frightened') {
            g.mode = 'eaten';
            spawnSparks(g.x, g.y, 14);
            callbacksRef.current.onActivityPulse?.(0.85);
          } else {
            lives -= 1;
            spawnSparks(pac.x, pac.y, 16);
            callbacksRef.current.onActivityPulse?.(0.92);
            if (lives <= 0) {
              localPhase = 'lost';
              setFinalEaten(eatenCount);
              setPhase('lost');
              syncHud();
            } else {
              resetPositionsAfterHit();
            }
            return;
          }
        }
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const tag = (document.activeElement as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (document.querySelector('[aria-modal="true"]')) return;

      callbacksRef.current.onKeyPress?.(e.code);

      if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
        e.preventDefault();
        steer('up');
      } else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
        e.preventDefault();
        steer('down');
      } else if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        e.preventDefault();
        steer('left');
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        e.preventDefault();
        steer('right');
      } else if (e.key === ' ' && localPhase === 'ready') {
        e.preventDefault();
        steer('left');
      } else if ((e.key === 'r' || e.key === 'R') && localPhase !== 'won') {
        e.preventDefault();
        onReset();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        handleSkip();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    const drawGhost = (g: Ghost) => {
      const gx = (g.x + 0.5) * CELL;
      const gy = (g.y + 0.5) * CELL;
      const r = 8.5;
      const dv = DIR_VEC[g.dir];

      if (g.mode === 'eaten') {
        // Only zipping bright phosphor eyes returning to pen
        ctx.fillStyle = '#ECFFF2';
        ctx.fillRect(gx - 4.5 + dv.x * 1.5, gy - 3 + dv.y * 1.5, 3.2, 3.8);
        ctx.fillRect(gx + 1.3 + dv.x * 1.5, gy - 3 + dv.y * 1.5, 3.2, 3.8);
        return;
      }

      const isFright = g.mode === 'frightened';
      const blinkWarn = isFright && powerTimer < 1.8 && Math.floor(elapsedSec * 10) % 2 === 0;

      ctx.beginPath();
      ctx.arc(gx, gy - 1.5, r, Math.PI, 0, false);
      ctx.lineTo(gx + r, gy + r - 1);
      // Classic 3-wave arcade skirt
      const wave = Math.sin(elapsedSec * 14 + g.id) * 1.2;
      ctx.lineTo(gx + r * 0.5, gy + r - 3.5 + wave);
      ctx.lineTo(gx, gy + r - 1 - wave);
      ctx.lineTo(gx - r * 0.5, gy + r - 3.5 + wave);
      ctx.lineTo(gx - r, gy + r - 1);
      ctx.closePath();

      if (isFright) {
        ctx.fillStyle = blinkWarn ? 'rgba(236, 255, 242, 0.3)' : 'rgba(34, 197, 94, 0.14)';
        ctx.strokeStyle = blinkWarn ? '#ECFFF2' : '#4ADE80';
        ctx.lineWidth = 1.5;
        ctx.fill();
        ctx.stroke();

        // Stunned eyes + zig-zag mouth
        ctx.fillStyle = '#ECFFF2';
        ctx.fillRect(gx - 4, gy - 3, 2.4, 2.4);
        ctx.fillRect(gx + 1.6, gy - 3, 2.4, 2.4);
        ctx.strokeStyle = '#ECFFF2';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(gx - 4.5, gy + 2.5);
        ctx.lineTo(gx - 2, gy + 1);
        ctx.lineTo(gx, gy + 2.5);
        ctx.lineTo(gx + 2, gy + 1);
        ctx.lineTo(gx + 4.5, gy + 2.5);
        ctx.stroke();
      } else {
        // Distinct phosphor silhouette per Sentinel personality
        if (g.role === 'hunter') {
          ctx.fillStyle = '#4ADE80';
          ctx.fill();
        } else if (g.role === 'ambusher') {
          ctx.fillStyle = 'rgba(134, 239, 172, 0.78)';
          ctx.strokeStyle = '#ECFFF2';
          ctx.lineWidth = 1.2;
          ctx.fill();
          ctx.stroke();
        } else {
          ctx.fillStyle = '#22C55E';
          ctx.strokeStyle = '#86EFAC';
          ctx.lineWidth = 1.2;
          ctx.fill();
          ctx.stroke();
        }

        // Directional eyes
        ctx.fillStyle = '#040A06';
        ctx.fillRect(gx - 4.8 + dv.x * 1.4, gy - 3.6 + dv.y * 1.4, 3.4, 4);
        ctx.fillRect(gx + 1.4 + dv.x * 1.4, gy - 3.6 + dv.y * 1.4, 3.4, 4);
        ctx.fillStyle = '#ECFFF2';
        ctx.fillRect(gx - 3.8 + dv.x * 2, gy - 2.6 + dv.y * 2, 1.5, 1.5);
        ctx.fillRect(gx + 2.4 + dv.x * 2, gy - 2.6 + dv.y * 2, 1.5, 1.5);
      }
    };

    const draw = () => {
      // 1. Blit entire pre-baked static glowing CRT maze in ONE call!
      ctx.drawImage(mazeCache, 0, 0, LOGICAL_W, LOGICAL_H);

      // 2. Draw remaining data pellets & pulsing corner Power Nodes
      const orbPulse = 0.84 + 0.22 * Math.sin(elapsedSec * 7.2);
      ctx.fillStyle = '#4ADE80';
      for (let r = 0; r < ROWS; r++) {
        const rowOff = r * COLS;
        const cy = (r + 0.5) * CELL;
        for (let c = 0; c < COLS; c++) {
          const val = pellets[rowOff + c];
          if (val === 1) {
            ctx.fillRect((c + 0.5) * CELL - 1.5, cy - 1.5, 3, 3);
          } else if (val === 2) {
            const cx = (c + 0.5) * CELL;
            const sz = powerOrbSprite.cssSize * orbPulse;
            ctx.drawImage(powerOrbSprite.canvas, cx - sz * 0.5, cy - sz * 0.5, sz, sz);
          }
        }
      }

      // 3. Draw 3 AI Sentinels
      for (const g of ghosts) {
        drawGhost(g);
      }

      // 4. Draw Pac-Man with crisp chomping jaw + phosphor halo
      const px = (pac.x + 0.5) * CELL;
      const py = (pac.y + 0.5) * CELL;
      ctx.drawImage(
        pacHaloSprite.canvas,
        px - pacHaloSprite.half,
        py - pacHaloSprite.half,
        pacHaloSprite.cssSize,
        pacHaloSprite.cssSize,
      );

      const dirAngle =
        pac.dir === 'right'
          ? 0
          : pac.dir === 'down'
            ? Math.PI * 0.5
            : pac.dir === 'left'
              ? Math.PI
              : -Math.PI * 0.5;
      const chomp =
        pac.moving && localPhase === 'playing'
          ? 0.14 + 0.42 * Math.abs(Math.sin(elapsedSec * 15))
          : 0.28;

      ctx.fillStyle = '#ECFFF2';
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.arc(px, py, 8.8, dirAngle + chomp, dirAngle + Math.PI * 2 - chomp);
      ctx.closePath();
      ctx.fill();

      // 5. Sparks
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
        ctx.fillStyle = 'rgba(4, 10, 6, 0.78)';
        ctx.fillRect(LOGICAL_W * 0.5 - 148, LOGICAL_H - 42, 296, 22);
        ctx.fillStyle = '#ECFFF2';
        ctx.font = '600 10px "JetBrains Mono", ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(
          'PRESS ARROWS / WASD OR D-PAD TO BREACH',
          LOGICAL_W * 0.5,
          LOGICAL_H - 31,
        );
      }
    };

    let rafId = 0;
    let lastTime = performance.now();

    const loop = (now: number) => {
      rafId = 0;
      if (document.hidden) return;
      const dt = Math.min((now - lastTime) / 1000, 0.04);
      lastTime = now;
      elapsedSec += dt;

      if (localPhase === 'playing') {
        if (hitFreezeTimer > 0) {
          hitFreezeTimer = Math.max(0, hitFreezeTimer - dt);
        } else {
          if (powerTimer > 0) {
            powerTimer = Math.max(0, powerTimer - dt);
            if (powerTimer === 0) {
              for (const g of ghosts) {
                if (g.mode === 'frightened') g.mode = 'chase';
              }
            }
            syncHud();
          }
          stepPac(dt);
          if (localPhase === 'playing') {
            stepGhosts(dt);
          }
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
    if (Math.hypot(dx, dy) < 16) return;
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
            <span className="text-[#96AD9E]">PACKETS </span>
            <span ref={pelletsHudRef} className="font-semibold text-[#ECFFF2]">
              0/{totalPellets}
            </span>
          </span>
          <span>
            <span className="text-[#96AD9E]">LIVES </span>
            <span ref={livesHudRef} className="font-semibold tracking-widest text-[#4ADE80]">
              ●●●
            </span>
          </span>
          <span>
            <span className="text-[#96AD9E]">MODE </span>
            <span ref={modeHudRef} className="font-semibold text-[#ECFFF2]">
              STEALTH
            </span>
          </span>
        </div>
        <span className="text-[10px] tracking-[0.12em] text-[#4ADE80] uppercase">
          PAC BREACH // PAC-MAN
        </span>
      </div>

      {/* Playfield */}
      <div className="relative flex min-h-0 flex-1 items-center justify-center">
        <div className="relative w-full max-w-[468px] border border-[#22C55E]/38 bg-[#040A06]">
          <canvas
            ref={canvasRef}
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
            onClick={() => {
              if (phase === 'ready') steerFnRef.current?.('left');
            }}
            className="block aspect-[19/13] w-full cursor-pointer touch-none"
          />

          {phase === 'won' && (
            <div
              aria-live="polite"
              className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[#040A06]/72"
            >
              <div className="zd-core-glow border border-[#ECFFF2]/80 bg-[#09140D]/95 px-5 py-3 text-center text-xs font-semibold tracking-[0.16em] text-[#ECFFF2] uppercase">
                LEDGER MAZE DRAINED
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
                  Intercepted by Sentinel — {finalEaten}/{totalPellets} packets cleared
                </div>
                <div className="flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    data-interactive="true"
                    onClick={onReset}
                    className="zd-btn-primary min-h-[34px] cursor-pointer px-4 text-[11px] font-semibold"
                  >
                    [ Retry maze ]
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
