import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { prefersReducedMotion } from '../utils/scramble';
import { bakeRoundedSquare, type BakedSprite } from './sprites';

export interface PerimeterFractureHandle {
  triggerAt: (clientX: number, clientY: number) => void;
}

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  scale: number;
}

type CyclePhase = 'calm' | 'crack' | 'heal';

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0 || 1)));
  return t * t * (3 - 2 * t);
}

const CRACK_ZIP_SEC = 0.56;
const CRACK_HOLD_SEC = 0.45;
const CRACK_TOTAL_SEC = CRACK_ZIP_SEC + CRACK_HOLD_SEC;
const HEAL_TOTAL_SEC = 0.88;
const SPARK_INTERVAL_SEC = 0.022;
const SPARK_GRAVITY = 215;

/**
 * Hero Centerpiece — Pure Dot-Matrix Perimeter Fracture (#3).
 * Pre-baked Retina DPR rounded-square sprites with zero ctx.shadowBlur in rAF.
 * Calm breathing matrix -> jagged vertical-diagonal pixel fissure pushing dot columns
 * apart + gravity pixel sparks -> organic row-by-row self-heal back into neat alignment.
 */
export const PerimeterFracture = forwardRef<PerimeterFractureHandle>(
  function PerimeterFracture(_props, ref) {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const igniteRef = useRef<((origin?: { x: number; y: number }) => void) | null>(
      null,
    );

    useImperativeHandle(
      ref,
      () => ({
        triggerAt(clientX: number, clientY: number) {
          const canvas = canvasRef.current;
          if (!canvas || !igniteRef.current) return;
          // Measure canvas rect strictly inside click handler, NEVER inside rAF
          const rect = canvas.getBoundingClientRect();
          if (rect.width <= 0 || rect.height <= 0) return;
          if (
            clientX < rect.left ||
            clientX > rect.right ||
            clientY < rect.top ||
            clientY > rect.bottom
          ) {
            return;
          }
          const ox = clientX - rect.left;
          const oy = clientY - rect.top;
          // On desktop full-bleed Hero, leave the quiet left editorial column non-reactive
          if (rect.width >= 1024 && ox < rect.width * 0.42) {
            return;
          }
          igniteRef.current({ x: ox, y: oy });
        },
      }),
      [],
    );

    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d', { alpha: true });
      if (!ctx) return;

      const reduced = prefersReducedMotion();

      let dotCalm: BakedSprite;
      let dotAdjacent: BakedSprite;
      let dotHot: BakedSprite;
      let sparkSprite: BakedSprite;
      let spriteScale = 0;

      const rebuildSprites = (scale: number) => {
        spriteScale = scale;
        dotCalm = bakeRoundedSquare(
          7.4,
          1.5,
          'rgba(168, 85, 247, 1)',
          undefined,
          0,
          scale,
        );
        dotAdjacent = bakeRoundedSquare(
          7.8,
          1.6,
          'rgba(192, 132, 252, 1)',
          'rgba(168, 85, 247, 0.52)',
          7,
          scale,
        );
        dotHot = bakeRoundedSquare(
          8.4,
          1.8,
          'rgba(245, 236, 255, 1)',
          'rgba(168, 85, 247, 0.84)',
          11,
          scale,
        );
        sparkSprite = bakeRoundedSquare(
          3.2,
          0.7,
          'rgba(245, 236, 255, 1)',
          'rgba(168, 85, 247, 0.78)',
          5.5,
          scale,
        );
      };

      let width = 0;
      let height = 0;
      let dpr = Math.min(window.devicePixelRatio || 1, 2);
      rebuildSprites(dpr);

      // Grid geometry cached on resize (zero per-frame allocations)
      let isDesktop = false;
      let step = 14;
      let cols = 0;
      let rows = 0;
      let offsetX = 0;
      let offsetY = 0;
      let minActiveCol = 1;
      let maxActiveCol = 2;
      let baseFades = new Float32Array(0);
      let crackCols = new Int16Array(0);

      let sparks: Spark[] = [];
      let phase: CyclePhase = 'calm';
      let phaseTime = 0;
      let calmDuration = 1.65;
      let sparkAccum = 0;
      let cycleCount = 0;
      let elapsedSec = 0;
      let inView = true;

      const buildGrid = (w: number, h: number) => {
        isDesktop = w >= 1024;
        step = isDesktop ? 14 : 13;
        cols = Math.max(6, Math.floor(w / step));
        rows = Math.max(6, Math.floor(h / step));
        offsetX = (w - (cols - 1) * step) * 0.5;
        offsetY = (h - (rows - 1) * step) * 0.5;

        minActiveCol = isDesktop
          ? Math.max(1, Math.floor(cols * 0.5))
          : Math.max(1, Math.floor(cols * 0.14));
        maxActiveCol = isDesktop
          ? Math.min(cols - 2, Math.floor(cols * 0.91))
          : Math.min(cols - 2, Math.floor(cols * 0.86));
        if (maxActiveCol <= minActiveCol) {
          minActiveCol = 1;
          maxActiveCol = Math.max(2, cols - 2);
        }

        const nextFades = new Float32Array(rows * cols);
        for (let r = 0; r < rows; r++) {
          const by = offsetY + r * step;
          const topFade = smoothstep(
            0,
            isDesktop ? Math.min(96, h * 0.16) : Math.min(34, h * 0.18),
            by,
          );
          const botFade = smoothstep(
            0,
            isDesktop ? Math.min(110, h * 0.18) : Math.min(34, h * 0.18),
            h - by,
          );
          const vFade = topFade * botFade;

          for (let c = 0; c < cols; c++) {
            const bx = offsetX + c * step;
            let fade: number;
            if (isDesktop) {
              // Feathered dot-matrix wall across right half; clear quiet space behind left headline
              const nx = bx / w;
              const leftWallFade = smoothstep(0.38, 0.54, nx);
              const rightFade = smoothstep(0, Math.min(92, w * 0.08), w - bx);
              const radialDist = Math.hypot(
                (bx - w * 0.71) / (w * 0.36),
                (by - h * 0.5) / (h * 0.56),
              );
              const radialSoft = 1 - 0.32 * smoothstep(0.45, 1.15, radialDist);
              fade = vFade * leftWallFade * rightFade * radialSoft;
            } else {
              const leftFade = smoothstep(0, Math.min(44, w * 0.11), bx);
              const rightFade = smoothstep(0, Math.min(44, w * 0.11), w - bx);
              fade = vFade * leftFade * rightFade;
            }
            nextFades[r * cols + c] = fade < 0.02 ? 0 : fade;
          }
        }

        baseFades = nextFades;
        crackCols = new Int16Array(rows).fill(-100);
      };

      const stepColumn = (c: number, dir: number, driftBias: number): number => {
        const roll = Math.random();
        let next = c;
        if (roll < driftBias) {
          next += dir;
        } else if (roll < driftBias + 0.14) {
          next += dir * 2;
        } else if (roll < driftBias + 0.28) {
          next -= dir;
        }
        return Math.max(minActiveCol, Math.min(maxActiveCol, next));
      };

      const generateCrackPath = (origin?: { x: number; y: number }) => {
        if (rows <= 0 || cols <= 0) return;
        const path = new Int16Array(rows);
        const activeSpan = Math.max(4, maxActiveCol - minActiveCol);
        const dir = cycleCount % 2 === 0 ? 1 : -1;
        // Scale diagonal drift so both short mobile and tall desktop walls stay inside active bounds
        const driftBias = isDesktop ? 0.44 : 0.62;

        if (origin) {
          const seedCol = Math.max(
            minActiveCol,
            Math.min(maxActiveCol, Math.round((origin.x - offsetX) / step)),
          );
          const seedRow = Math.max(
            0,
            Math.min(rows - 1, Math.round((origin.y - offsetY) / step)),
          );
          path[seedRow] = seedCol;

          let cUp = seedCol;
          for (let r = seedRow - 1; r >= 0; r--) {
            cUp = stepColumn(cUp, -dir, driftBias);
            path[r] = cUp;
          }

          let cDown = seedCol;
          for (let r = seedRow + 1; r < rows; r++) {
            cDown = stepColumn(cDown, dir, driftBias);
            path[r] = cDown;
          }
        } else {
          const startFrac =
            dir > 0
              ? 0.12 + Math.random() * 0.26
              : 0.62 + Math.random() * 0.26;
          let c = Math.round(minActiveCol + activeSpan * startFrac);
          for (let r = 0; r < rows; r++) {
            path[r] = c;
            c = stepColumn(c, dir, driftBias);
          }
        }

        crackCols = path;
      };

      const spawnSparksAt = (x: number, y: number, count: number, boost = 1) => {
        if (reduced) return;
        for (let i = 0; i < count; i++) {
          sparks.push({
            x,
            y,
            vx: (Math.random() - 0.5) * 200 * boost,
            vy: (Math.random() - 0.72) * 165 * boost,
            life: 0,
            maxLife: 0.42 + Math.random() * 0.36,
            scale: 0.75 + Math.random() * 0.55,
          });
        }
        if (sparks.length > 96) {
          sparks.splice(0, sparks.length - 96);
        }
      };

      const igniteFracture = (origin?: { x: number; y: number }) => {
        if (reduced || width <= 0 || height <= 0 || rows <= 0) return;
        cycleCount += 1;
        phase = 'crack';
        phaseTime = 0;
        sparkAccum = 0;
        generateCrackPath(origin);

        if (origin) {
          const seedRow = Math.max(
            0,
            Math.min(rows - 1, Math.round((origin.y - offsetY) / step)),
          );
          const cc = crackCols[seedRow];
          spawnSparksAt(offsetX + cc * step, offsetY + seedRow * step, 10, 1.15);
        }
      };

      igniteRef.current = igniteFracture;

      const resize = (w: number, h: number) => {
        const nextW = Math.max(1, Math.floor(w));
        const nextH = Math.max(1, Math.floor(h));
        const nextDpr = Math.min(window.devicePixelRatio || 1, 2);
        if (
          Math.abs(nextW - width) < 2 &&
          Math.abs(nextH - height) < 2 &&
          nextDpr === dpr
        ) {
          return;
        }
        width = nextW;
        height = nextH;
        dpr = nextDpr;
        canvas.width = Math.floor(width * dpr);
        canvas.height = Math.floor(height * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        if (spriteScale !== dpr) {
          rebuildSprites(dpr);
        }
        buildGrid(width, height);
        if (phase !== 'calm') {
          generateCrackPath();
        }
      };

      const render = (dt: number) => {
        if (width <= 0 || height <= 0 || rows <= 0 || cols <= 0) return;

        elapsedSec += dt;
        phaseTime += dt;

        if (!reduced) {
          if (phase === 'calm' && phaseTime >= calmDuration) {
            igniteFracture();
          } else if (phase === 'crack') {
            if (phaseTime < CRACK_ZIP_SEC) {
              sparkAccum += dt;
              const zipNorm = phaseTime / CRACK_ZIP_SEC;
              const tipRow = Math.min(rows - 1, Math.floor(zipNorm * rows));
              while (sparkAccum >= SPARK_INTERVAL_SEC) {
                sparkAccum -= SPARK_INTERVAL_SEC;
                const cc = crackCols[tipRow];
                if (cc >= 0) {
                  spawnSparksAt(offsetX + cc * step, offsetY + tipRow * step, 2);
                }
              }
            }
            if (phaseTime >= CRACK_TOTAL_SEC) {
              phase = 'heal';
              phaseTime = 0;
            }
          } else if (phase === 'heal' && phaseTime >= HEAL_TOTAL_SEC) {
            phase = 'calm';
            phaseTime = 0;
            calmDuration = 1.6 + Math.random() * 0.6;
          }
        } else if (phase !== 'calm' && phaseTime >= 0.85) {
          phase = 'calm';
          phaseTime = 0;
        }

        ctx.clearRect(0, 0, width, height);

        const zipProgress =
          phase === 'crack' ? Math.min(1, phaseTime / CRACK_ZIP_SEC) : 0;
        const healProgress =
          phase === 'heal' ? Math.min(1, phaseTime / HEAL_TOTAL_SEC) : 0;
        const holdHum =
          phase === 'crack' && phaseTime > CRACK_ZIP_SEC
            ? 0.94 + 0.06 * Math.sin((phaseTime - CRACK_ZIP_SEC) * 18)
            : 1;
        const invRows = 1 / Math.max(1, rows - 1);

        for (let r = 0; r < rows; r++) {
          const rowNorm = r * invRows;
          const cc = crackCols[r];
          let intensity = 0;

          if (cc >= 0) {
            if (phase === 'crack') {
              const reveal = zipProgress * 1.12;
              if (rowNorm <= reveal) {
                const tipLead = Math.min(1, (reveal - rowNorm) * 5.5 + 0.45);
                intensity = Math.min(1, tipLead) * holdHum;
              }
            } else if (phase === 'heal') {
              // Organic row-by-row cooling from top to bottom (zero wiper bar)
              const rowCool = healProgress * 1.32 - rowNorm * 0.32;
              intensity = Math.max(0, Math.min(1, 1 - rowCool));
            }
          }

          const by = offsetY + r * step;
          const rowBase = r * cols;

          for (let c = 0; c < cols; c++) {
            const fade = baseFades[rowBase + c];
            if (fade <= 0) continue;

            const dist = Math.abs(c - cc);
            let px = offsetX + c * step;
            const breath =
              0.18 + 0.075 * Math.sin(elapsedSec * 2.1 + c * 0.3 + r * 0.22);

            if (intensity > 0.01 && dist <= 3) {
              const near = 1 - dist / 3.6;
              const push = intensity * near * 5.6;
              if (dist > 0) {
                px += c < cc ? -push : push;
              }

              // Calm base layer ensures seamless fade during heal without threshold pop
              ctx.globalAlpha = breath * fade;
              ctx.drawImage(
                dotCalm.canvas,
                px - dotCalm.half,
                by - dotCalm.half,
                dotCalm.cssSize,
                dotCalm.cssSize,
              );

              const visFade = 0.28 + 0.72 * fade;
              if (dist === 0) {
                const pulse = 1 + 0.1 * intensity;
                const drawSize = dotHot.cssSize * pulse;
                const drawHalf = drawSize * 0.5;
                ctx.globalAlpha = Math.min(1, intensity * 1.12) * visFade;
                ctx.drawImage(
                  dotHot.canvas,
                  px - drawHalf,
                  by - drawHalf,
                  drawSize,
                  drawSize,
                );
              } else {
                ctx.globalAlpha = Math.min(0.95, intensity * near * 0.96) * visFade;
                ctx.drawImage(
                  dotAdjacent.canvas,
                  px - dotAdjacent.half,
                  by - dotAdjacent.half,
                  dotAdjacent.cssSize,
                  dotAdjacent.cssSize,
                );
              }
            } else {
              ctx.globalAlpha = breath * fade;
              ctx.drawImage(
                dotCalm.canvas,
                px - dotCalm.half,
                by - dotCalm.half,
                dotCalm.cssSize,
                dotCalm.cssSize,
              );
            }
          }
        }
        ctx.globalAlpha = 1;

        // White-hot pixel sparks arcing cleanly downward with light gravity
        for (let i = sparks.length - 1; i >= 0; i--) {
          const sp = sparks[i];
          sp.life += dt;
          if (sp.life >= sp.maxLife) {
            sparks.splice(i, 1);
            continue;
          }
          sp.vx *= Math.exp(-1.5 * dt);
          sp.vy += SPARK_GRAVITY * dt;
          sp.x += sp.vx * dt;
          sp.y += sp.vy * dt;

          const alpha = 1 - sp.life / sp.maxLife;
          const size = sparkSprite.cssSize * sp.scale;
          ctx.globalAlpha = alpha;
          ctx.drawImage(
            sparkSprite.canvas,
            sp.x - size * 0.5,
            sp.y - size * 0.5,
            size,
            size,
          );
        }
        ctx.globalAlpha = 1;
      };

      let rafId = 0;
      let lastTime = performance.now();

      const loop = (now: number) => {
        rafId = 0;
        if (document.hidden || !inView) return;
        const dt = Math.min((now - lastTime) / 1000, 0.05);
        lastTime = now;
        render(dt);
        rafId = requestAnimationFrame(loop);
      };

      const start = () => {
        if (reduced) {
          render(0);
          return;
        }
        if (!rafId && !document.hidden && inView) {
          lastTime = performance.now();
          rafId = requestAnimationFrame(loop);
        }
      };

      const stop = () => {
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
      };

      const ro = new ResizeObserver((entries) => {
        const entry = entries[0];
        if (!entry) return;
        const { width: w, height: h } = entry.contentRect;
        resize(w, h);
        render(0);
      });
      ro.observe(canvas);

      const io = new IntersectionObserver(
        (entries) => {
          inView = entries[0]?.isIntersecting ?? true;
          if (inView) {
            start();
          } else {
            stop();
          }
        },
        { threshold: 0.02 },
      );
      io.observe(canvas);

      const handleVisibility = () => {
        if (document.hidden) {
          stop();
        } else if (inView) {
          start();
        }
      };
      document.addEventListener('visibilitychange', handleVisibility);

      start();

      return () => {
        stop();
        ro.disconnect();
        io.disconnect();
        document.removeEventListener('visibilitychange', handleVisibility);
      };
    }, []);

    return (
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full"
      />
    );
  },
);
