import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { bakeGlowDot, bakeRoundedSquare, type BakedSprite } from '../../canvas/sprites';
import { prefersReducedMotion } from '../../utils/scramble';
import type { TerminalGameProps } from './types';

const LOGICAL_W = 580;
const LOGICAL_H = 304;
const PADDLE_BASE_W = 92;
const PADDLE_WIDE_W = 134;
const PADDLE_H = 10;
const PADDLE_Y = LOGICAL_H - 22;
const BALL_R = 5;
const START_LIVES = 3;
const BASE_SPEED = 290;
const MAX_SPEED = 390;

interface Brick {
  x: number;
  y: number;
  w: number;
  h: number;
  hp: number;
  maxHp: number;
  hitFlash: number;
}

interface Ball {
  x: number;
  y: number;
  vx: number;
  vy: number;
  stuck: boolean;
  trail: Array<{ x: number; y: number }>;
}

interface PowerUp {
  x: number;
  y: number;
  vy: number;
  kind: 'wide' | 'split';
}

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
}

type BreakerPhase = 'ready' | 'playing' | 'won' | 'lost';

function buildFirewallBricks(): Brick[] {
  const cols = 9;
  const rows = 5;
  const gapX = 6;
  const gapY = 6;
  const marginX = 24;
  const topY = 24;
  const brickW = (LOGICAL_W - marginX * 2 - gapX * (cols - 1)) / cols;
  const brickH = 17;

  const bricks: Brick[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      // Intentional flank lanes & tactical notches for ricochet bank shots
      if (r === 0 && (c === 0 || c === cols - 1)) continue;
      if (r === 3 && (c === 1 || c === cols - 2)) continue;
      if (r === 4 && (c === 0 || c === cols - 1)) continue;

      let hp = 1;
      if (r === 0) hp = 3;
      else if (r === 1) hp = 2;
      else if (r === 3 && c % 2 === 0) hp = 2;

      bricks.push({
        x: marginX + c * (brickW + gapX),
        y: topY + r * (brickH + gapY),
        w: brickW,
        h: brickH,
        hp,
        maxHp: hp,
        hitFlash: 0,
      });
    }
  }
  return bricks;
}

/**
 * Ecom API — FIREWALL BREAKER (Classic CRT Arkanoid / Breakout).
 * Multi-HP fortified firewall layers, +W wide-paddle & x2 split-packet powerups,
 * 3 lives, mouse/touch + keyboard paddle control, pre-baked sprites (zero shadowBlur in rAF).
 */
export function FirewallBreakerGame({
  targetName,
  onComplete,
  onReset,
  onBackToTargets,
  onActivityPulse,
  onKeyPress,
}: TerminalGameProps) {
  const [phase, setPhase] = useState<BreakerPhase>('ready');
  const [finalCleared, setFinalCleared] = useState(0);
  const [totalBricksCount] = useState(() => buildFirewallBricks().length);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const blocksHudRef = useRef<HTMLSpanElement | null>(null);
  const livesHudRef = useRef<HTMLSpanElement | null>(null);
  const buffHudRef = useRef<HTMLSpanElement | null>(null);

  const rectCacheRef = useRef<DOMRect | null>(null);
  const launchFnRef = useRef<(() => void) | null>(null);
  const pointerTargetXRef = useRef<number | null>(null);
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
      gameId: 'firewall-breaker',
      gameTitle: 'FIREWALL BREAKER',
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
    const container = containerRef.current;
    if (!canvas || !container) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let ballSprite: BakedSprite;
    let sparkSprite: BakedSprite;

    const rebuildSprites = (scale: number) => {
      ballSprite = bakeGlowDot(
        BALL_R,
        13,
        'rgba(236, 255, 242, 1)',
        'rgba(74, 222, 128, 0.85)',
        'rgba(34, 197, 94, 0)',
        scale,
      );
      sparkSprite = bakeRoundedSquare(
        3,
        0.5,
        'rgba(236, 255, 242, 1)',
        'rgba(34, 197, 94, 0.72)',
        4,
        scale,
      );
    };

    const applyCanvasSize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(LOGICAL_W * dpr);
      canvas.height = Math.floor(LOGICAL_H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      rebuildSprites(dpr);
      rectCacheRef.current = canvas.getBoundingClientRect();
    };
    applyCanvasSize();

    const ro = new ResizeObserver(() => {
      rectCacheRef.current = canvas.getBoundingClientRect();
    });
    ro.observe(canvas);

    const refreshRect = () => {
      rectCacheRef.current = canvas.getBoundingClientRect();
    };
    window.addEventListener('scroll', refreshRect, { passive: true });
    window.addEventListener('resize', refreshRect, { passive: true });

    // Mutable game simulation state (zero React setState in rAF)
    const bricks = buildFirewallBricks();
    const totalBricks = bricks.length;
    let remainingBricks = totalBricks;
    let lives = START_LIVES;
    let paddleX = LOGICAL_W * 0.5;
    let paddleW = PADDLE_BASE_W;
    let wideTimer = 0;
    let paddleFlash = 0;
    let localPhase: BreakerPhase = 'ready';

    const makeStuckBall = (): Ball => ({
      x: paddleX,
      y: PADDLE_Y - BALL_R - 1,
      vx: 0,
      vy: 0,
      stuck: true,
      trail: [],
    });

    let balls: Ball[] = [makeStuckBall()];
    const powerUps: PowerUp[] = [];
    const sparks: Spark[] = [];

    const keys = { left: false, right: false };

    const syncHud = () => {
      if (blocksHudRef.current) {
        blocksHudRef.current.textContent = `${totalBricks - remainingBricks}/${totalBricks}`;
      }
      if (livesHudRef.current) {
        livesHudRef.current.textContent =
          '●'.repeat(Math.max(0, lives)) + '○'.repeat(Math.max(0, START_LIVES - lives));
      }
      if (buffHudRef.current) {
        if (wideTimer > 0) {
          buffHudRef.current.textContent = `WIDE ${wideTimer.toFixed(0)}s`;
        } else if (balls.length > 1) {
          buffHudRef.current.textContent = `MULTI ×${balls.length}`;
        } else {
          buffHudRef.current.textContent = 'STD';
        }
      }
    };
    syncHud();

    const spawnSparks = (x: number, y: number, count: number) => {
      if (prefersReducedMotion()) return;
      for (let i = 0; i < count; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 45 + Math.random() * 145;
        sparks.push({
          x,
          y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          life: 0,
          maxLife: 0.24 + Math.random() * 0.22,
        });
      }
      if (sparks.length > 64) {
        sparks.splice(0, sparks.length - 64);
      }
    };

    const currentBallSpeed = () => {
      const progress = (totalBricks - remainingBricks) / Math.max(1, totalBricks);
      return BASE_SPEED + progress * (MAX_SPEED - BASE_SPEED);
    };

    const launchBalls = () => {
      if (localPhase === 'won' || localPhase === 'lost') return;
      let launchedAny = false;
      const spd = currentBallSpeed();
      for (const b of balls) {
        if (b.stuck) {
          const angle = ((Math.random() - 0.5) * 0.55); // Slight aimable variance
          b.vx = Math.sin(angle) * spd;
          b.vy = -Math.cos(angle) * spd;
          b.stuck = false;
          launchedAny = true;
        }
      }
      if (launchedAny) {
        if (localPhase === 'ready') {
          localPhase = 'playing';
          setPhase('playing');
        }
        callbacksRef.current.onActivityPulse?.(0.36);
      }
    };
    launchFnRef.current = launchBalls;

    const triggerVictory = () => {
      if (doneRef.current) return;
      doneRef.current = true;
      localPhase = 'won';
      setFinalCleared(totalBricks);
      setPhase('won');
      callbacksRef.current.onActivityPulse?.(1.0);

      const payload = {
        gameId: 'firewall-breaker' as const,
        gameTitle: 'FIREWALL BREAKER',
        outcomeSummary: `firewall shattered (${totalBricks}/${totalBricks} blocks · ${lives} lives left) -> ACCESS_PATH_CONFIRMED`,
        badgeSummary: `${totalBricks}/${totalBricks} blocks · ${lives} lives`,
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

    const handleKeyDown = (e: KeyboardEvent) => {
      const tag = (document.activeElement as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (document.querySelector('[aria-modal="true"]')) return;

      callbacksRef.current.onKeyPress?.(e.code);

      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        e.preventDefault();
        keys.left = true;
        pointerTargetXRef.current = null;
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        e.preventDefault();
        keys.right = true;
        pointerTargetXRef.current = null;
      } else if (e.key === ' ' || e.key === 'Enter') {
        if (balls.some((b) => b.stuck)) {
          e.preventDefault();
          launchBalls();
        }
      } else if ((e.key === 'r' || e.key === 'R') && localPhase !== 'won') {
        e.preventDefault();
        onReset();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        handleSkip();
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        keys.left = false;
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        keys.right = false;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);

    const stepPhysics = (dt: number) => {
      // Wide paddle timer
      if (wideTimer > 0) {
        wideTimer = Math.max(0, wideTimer - dt);
        if (wideTimer === 0) paddleW = PADDLE_BASE_W;
      }
      if (paddleFlash > 0) {
        paddleFlash = Math.max(0, paddleFlash - dt * 3.5);
      }

      // Paddle movement (keyboard or smooth pointer tracking)
      const kbSpeed = 440;
      if (keys.left && !keys.right) {
        paddleX -= kbSpeed * dt;
      } else if (keys.right && !keys.left) {
        paddleX += kbSpeed * dt;
      } else if (pointerTargetXRef.current !== null) {
        const diff = pointerTargetXRef.current - paddleX;
        paddleX += diff * Math.min(1, dt * 24);
      }
      const halfPad = paddleW * 0.5;
      paddleX = Math.max(halfPad + 6, Math.min(LOGICAL_W - halfPad - 6, paddleX));

      // Update brick hit flash
      for (let i = 0; i < bricks.length; i++) {
        if (bricks[i].hitFlash > 0) {
          bricks[i].hitFlash = Math.max(0, bricks[i].hitFlash - dt * 4);
        }
      }

      // Update falling power-ups
      for (let i = powerUps.length - 1; i >= 0; i--) {
        const p = powerUps[i];
        p.y += p.vy * dt;
        if (p.y > LOGICAL_H + 14) {
          powerUps.splice(i, 1);
          continue;
        }
        // Catch on paddle
        if (
          p.y + 7 >= PADDLE_Y &&
          p.y - 7 <= PADDLE_Y + PADDLE_H &&
          Math.abs(p.x - paddleX) <= halfPad + 12
        ) {
          if (p.kind === 'wide') {
            paddleW = PADDLE_WIDE_W;
            wideTimer = 11;
          } else if (p.kind === 'split' && balls.length < 3) {
            const lead = balls.find((b) => !b.stuck) ?? balls[0];
            if (lead) {
              const spd = Math.hypot(lead.vx, lead.vy) || currentBallSpeed();
              const angle = Math.atan2(lead.vy, lead.vx);
              const altAngle = angle + (Math.random() > 0.5 ? 0.36 : -0.36);
              balls.push({
                x: lead.x,
                y: lead.y,
                vx: Math.cos(altAngle) * spd,
                vy: -Math.abs(Math.sin(altAngle) * spd) || -spd * 0.75,
                stuck: false,
                trail: [],
              });
            }
          }
          paddleFlash = 1;
          spawnSparks(p.x, PADDLE_Y, 8);
          callbacksRef.current.onActivityPulse?.(0.65);
          powerUps.splice(i, 1);
        }
      }

      // Sub-step balls (2 micro-steps prevents high-speed tunneling)
      const subSteps = 2;
      const subDt = dt / subSteps;

      for (let bIdx = balls.length - 1; bIdx >= 0; bIdx--) {
        const b = balls[bIdx];
        if (b.stuck) {
          b.x = paddleX;
          b.y = PADDLE_Y - BALL_R - 1;
          continue;
        }

        b.trail.push({ x: b.x, y: b.y });
        if (b.trail.length > 6) b.trail.shift();

        let lostBall = false;
        for (let s = 0; s < subSteps; s++) {
          b.x += b.vx * subDt;
          b.y += b.vy * subDt;

          // Walls
          if (b.x - BALL_R < 4) {
            b.x = 4 + BALL_R;
            b.vx = Math.abs(b.vx);
          } else if (b.x + BALL_R > LOGICAL_W - 4) {
            b.x = LOGICAL_W - 4 - BALL_R;
            b.vx = -Math.abs(b.vx);
          }
          if (b.y - BALL_R < 4) {
            b.y = 4 + BALL_R;
            b.vy = Math.abs(b.vy);
          }

          // Paddle bounce
          if (
            b.vy > 0 &&
            b.y + BALL_R >= PADDLE_Y &&
            b.y - BALL_R <= PADDLE_Y + PADDLE_H + 3 &&
            b.x >= paddleX - halfPad - BALL_R &&
            b.x <= paddleX + halfPad + BALL_R
          ) {
            const norm = Math.max(-1, Math.min(1, (b.x - paddleX) / halfPad));
            const maxAngle = 1.08; // ~62 deg
            const angle = norm * maxAngle;
            const spd = currentBallSpeed();
            b.vx = Math.sin(angle) * spd;
            b.vy = -Math.cos(angle) * spd;
            b.y = PADDLE_Y - BALL_R - 0.5;
            paddleFlash = 0.85;
            callbacksRef.current.onActivityPulse?.(0.24);
          }

          // Brick collision
          for (let k = 0; k < bricks.length; k++) {
            const br = bricks[k];
            if (br.hp <= 0) continue;

            const closestX = Math.max(br.x, Math.min(b.x, br.x + br.w));
            const closestY = Math.max(br.y, Math.min(b.y, br.y + br.h));
            const dx = b.x - closestX;
            const dy = b.y - closestY;
            if (dx * dx + dy * dy <= BALL_R * BALL_R) {
              const overlapX = br.w * 0.5 + BALL_R - Math.abs(b.x - (br.x + br.w * 0.5));
              const overlapY = br.h * 0.5 + BALL_R - Math.abs(b.y - (br.y + br.h * 0.5));
              if (overlapX < overlapY) {
                b.vx = -b.vx;
              } else {
                b.vy = -b.vy;
              }

              // Prevent degenerate near-horizontal stall
              const spd = currentBallSpeed();
              if (Math.abs(b.vy) < spd * 0.25) {
                b.vy = (b.vy >= 0 ? 1 : -1) * spd * 0.32;
                const remVx = Math.sqrt(Math.max(1, spd * spd - b.vy * b.vy));
                b.vx = (b.vx >= 0 ? 1 : -1) * remVx;
              }

              br.hp -= 1;
              br.hitFlash = 1;
              spawnSparks(closestX, closestY, br.hp <= 0 ? 9 : 4);

              if (br.hp <= 0) {
                remainingBricks -= 1;
                callbacksRef.current.onActivityPulse?.(0.45);
                if (powerUps.length < 2 && Math.random() < 0.2) {
                  powerUps.push({
                    x: br.x + br.w * 0.5,
                    y: br.y + br.h * 0.5,
                    vy: 112,
                    kind: Math.random() < 0.55 ? 'split' : 'wide',
                  });
                }
                if (remainingBricks <= 0) {
                  triggerVictory();
                  return;
                }
              } else {
                callbacksRef.current.onActivityPulse?.(0.22);
              }
              break;
            }
          }

          if (b.y - BALL_R > LOGICAL_H + 6) {
            lostBall = true;
            break;
          }
        }

        if (lostBall) {
          balls.splice(bIdx, 1);
        }
      }

      // Check ball loss
      if (balls.length === 0 && localPhase === 'playing') {
        lives -= 1;
        callbacksRef.current.onActivityPulse?.(0.8);
        if (lives <= 0) {
          localPhase = 'lost';
          setFinalCleared(totalBricks - remainingBricks);
          setPhase('lost');
        } else {
          paddleW = PADDLE_BASE_W;
          wideTimer = 0;
          balls = [makeStuckBall()];
        }
      }

      // Sparks
      for (let i = sparks.length - 1; i >= 0; i--) {
        const sp = sparks[i];
        sp.life += dt;
        if (sp.life >= sp.maxLife) {
          sparks.splice(i, 1);
          continue;
        }
        sp.x += sp.vx * dt;
        sp.y += sp.vy * dt;
        sp.vy += 180 * dt;
      }

      syncHud();
    };

    const draw = () => {
      // Deep phosphor obsidian background
      ctx.fillStyle = '#040A06';
      ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

      // Subtle CRT tactical reference grid
      ctx.strokeStyle = 'rgba(34, 197, 94, 0.06)';
      ctx.lineWidth = 1;
      for (let x = 29; x < LOGICAL_W; x += 29) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, LOGICAL_H);
        ctx.stroke();
      }
      for (let y = 24; y < LOGICAL_H; y += 24) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(LOGICAL_W, y);
        ctx.stroke();
      }

      // Bricks
      for (let i = 0; i < bricks.length; i++) {
        const br = bricks[i];
        if (br.hp <= 0) continue;

        if (br.hitFlash > 0.05) {
          ctx.fillStyle = `rgba(236, 255, 242, ${(0.35 + br.hitFlash * 0.55).toFixed(2)})`;
          ctx.strokeStyle = '#ECFFF2';
        } else if (br.hp >= 3) {
          ctx.fillStyle = 'rgba(236, 255, 242, 0.24)';
          ctx.strokeStyle = '#ECFFF2';
        } else if (br.hp === 2) {
          ctx.fillStyle = 'rgba(74, 222, 128, 0.26)';
          ctx.strokeStyle = '#4ADE80';
        } else {
          ctx.fillStyle = 'rgba(34, 197, 94, 0.2)';
          ctx.strokeStyle = 'rgba(34, 197, 94, 0.78)';
        }

        ctx.fillRect(br.x, br.y, br.w, br.h);
        ctx.lineWidth = 1.2;
        ctx.strokeRect(br.x + 0.5, br.y + 0.5, br.w - 1, br.h - 1);

        // Armor pip indicator on multi-HP bricks
        if (br.maxHp > 1) {
          const pipW = 5;
          const pipGap = 3;
          const totalPipW = br.hp * pipW + (br.hp - 1) * pipGap;
          const px0 = br.x + (br.w - totalPipW) * 0.5;
          const py0 = br.y + br.h * 0.5 - 1.5;
          ctx.fillStyle = br.hp >= 3 ? '#ECFFF2' : '#86EFAC';
          for (let p = 0; p < br.hp; p++) {
            ctx.fillRect(px0 + p * (pipW + pipGap), py0, pipW, 3);
          }
        }
      }

      // Power-ups
      ctx.font = '700 10px "JetBrains Mono", ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (let i = 0; i < powerUps.length; i++) {
        const p = powerUps[i];
        ctx.fillStyle = 'rgba(9, 20, 13, 0.94)';
        ctx.strokeStyle = '#ECFFF2';
        ctx.lineWidth = 1.2;
        ctx.fillRect(p.x - 16, p.y - 8, 32, 16);
        ctx.strokeRect(p.x - 16, p.y - 8, 32, 16);
        ctx.fillStyle = p.kind === 'split' ? '#ECFFF2' : '#4ADE80';
        ctx.fillText(p.kind === 'split' ? '×2' : '+W', p.x, p.y + 0.5);
      }

      // Paddle
      const halfPad = paddleW * 0.5;
      ctx.fillStyle =
        paddleFlash > 0.1
          ? '#ECFFF2'
          : wideTimer > 0
            ? '#86EFAC'
            : '#4ADE80';
      ctx.fillRect(paddleX - halfPad, PADDLE_Y, paddleW, PADDLE_H);
      ctx.fillStyle = '#ECFFF2';
      ctx.fillRect(paddleX - halfPad + 3, PADDLE_Y + 2, paddleW - 6, 2);

      // Ball trails & balls (using pre-baked glow sprite)
      for (let i = 0; i < balls.length; i++) {
        const b = balls[i];
        for (let t = 0; t < b.trail.length; t++) {
          const pt = b.trail[t];
          const frac = (t + 1) / (b.trail.length + 1);
          ctx.globalAlpha = frac * 0.32;
          const sz = ballSprite.cssSize * (0.55 + frac * 0.35);
          ctx.drawImage(ballSprite.canvas, pt.x - sz * 0.5, pt.y - sz * 0.5, sz, sz);
        }
        ctx.globalAlpha = 1;
        ctx.drawImage(
          ballSprite.canvas,
          b.x - ballSprite.half,
          b.y - ballSprite.half,
          ballSprite.cssSize,
          ballSprite.cssSize,
        );
      }

      // Sparks
      for (let i = 0; i < sparks.length; i++) {
        const sp = sparks[i];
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

      // Launch prompt when ball perched on paddle
      if ((localPhase === 'ready' || localPhase === 'playing') && balls.some((b) => b.stuck)) {
        ctx.fillStyle = 'rgba(236, 255, 242, 0.85)';
        ctx.font = '600 11px "JetBrains Mono", ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.fillText(
          'CLICK OR PRESS SPACE TO LAUNCH PACKET',
          LOGICAL_W * 0.5,
          LOGICAL_H - 58,
        );
      }
    };

    let rafId = 0;
    let lastTime = performance.now();

    const loop = (now: number) => {
      rafId = 0;
      if (document.hidden) return;
      const dt = Math.min((now - lastTime) / 1000, 0.033);
      lastTime = now;
      if (localPhase === 'ready' || localPhase === 'playing') {
        stepPhysics(dt);
      }
      draw();
      if (localPhase !== 'won' && localPhase !== 'lost') {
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
      ro.disconnect();
      window.removeEventListener('scroll', refreshRect);
      window.removeEventListener('resize', refreshRect);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      document.removeEventListener('visibilitychange', handleVis);
    };
  }, [handleSkip, onReset]);

  const updatePointerX = (clientX: number) => {
    const rect = rectCacheRef.current;
    if (!rect || rect.width <= 0) return;
    const normX = (clientX - rect.left) / rect.width;
    pointerTargetXRef.current = Math.max(0, Math.min(LOGICAL_W, normX * LOGICAL_W));
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    updatePointerX(e.clientX);
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (canvasRef.current) {
      rectCacheRef.current = canvasRef.current.getBoundingClientRect();
    }
    updatePointerX(e.clientX);
    launchFnRef.current?.();
  };

  return (
    <div
      ref={containerRef}
      className="flex h-full min-h-0 flex-col gap-2 font-mono"
    >
      {/* Top HUD */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-[#050B07]/75 px-3 py-1.5 text-[11px]">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 tabular-nums">
          <span>
            <span className="text-[#96AD9E]">BREACHED </span>
            <span ref={blocksHudRef} className="font-semibold text-[#ECFFF2]">
              0/{totalBricksCount}
            </span>
          </span>
          <span>
            <span className="text-[#96AD9E]">LIVES </span>
            <span ref={livesHudRef} className="font-semibold tracking-widest text-[#4ADE80]">
              ●●●
            </span>
          </span>
          <span>
            <span className="text-[#96AD9E]">MOD </span>
            <span ref={buffHudRef} className="font-semibold text-[#ECFFF2]">
              STD
            </span>
          </span>
        </div>
        <span className="text-[10px] tracking-[0.12em] text-[#4ADE80] uppercase">
          FIREWALL BREAKER
        </span>
      </div>

      {/* Playfield */}
      <div className="relative flex min-h-0 flex-1 items-center justify-center">
        <div className="relative w-full max-w-[590px] border border-[#22C55E]/38 bg-[#040A06]">
          <canvas
            ref={canvasRef}
            onPointerMove={handlePointerMove}
            onPointerDown={handlePointerDown}
            className="block aspect-[580/304] w-full cursor-crosshair touch-none"
          />

          {phase === 'won' && (
            <div
              aria-live="polite"
              className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[#040A06]/72"
            >
              <div className="zd-core-glow border border-[#ECFFF2]/80 bg-[#09140D]/95 px-5 py-3 text-center text-xs font-semibold tracking-[0.16em] text-[#ECFFF2] uppercase">
                FIREWALL SHATTERED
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
                  Packets dropped — {finalCleared}/{totalBricksCount} blocks breached
                </div>
                <div className="flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    data-interactive="true"
                    onClick={onReset}
                    className="zd-btn-primary min-h-[34px] cursor-pointer px-4 text-[11px] font-semibold"
                  >
                    [ Retry breach ]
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

      {/* Bottom utility strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#22C55E]/18 pt-2">
        <span className="text-[10px] text-[#96AD9E]">
          Mouse / Touch or ← → / A D · Catch +W &amp; ×2 drops
        </span>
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
