import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { prefersReducedMotion } from '../utils/scramble';
import { bakeRoundedSquare, type BakedSprite } from './sprites';

export interface PerimeterFractureHandle {
  triggerAt: (clientX: number, clientY: number) => void;
  triggerRandom: () => void;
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

interface DirtyRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

type CyclePhase = 'calm' | 'crack' | 'heal';

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0 || 1)));
  return t * t * (3 - 2 * t);
}

const CRACK_ZIP_SEC = 0.42;
const CRACK_HOLD_SEC = 0.38;
const CRACK_TOTAL_SEC = CRACK_ZIP_SEC + CRACK_HOLD_SEC;
const HEAL_TOTAL_SEC = 0.62;
const SPARK_INTERVAL_SEC = 0.024;
const SPARK_GRAVITY = 215;

// Desktop wrapper starts at 34% width of the Hero section so the quiet left
// editorial column is never allocated, cleared, or composited.
const DESKTOP_LEFT_FRAC = 0.34;
const DESKTOP_SPAN_FRAC = 1 - DESKTOP_LEFT_FRAC;
const CALM_BASE_ALPHA = 0.245;

/**
 * Hero Centerpiece — Pure Dot-Matrix Perimeter Fracture (#3).
 * Pre-renders the calm dot-matrix wall ONCE into an offscreen backing canvas and
 * restores only the narrow dirty bounding box around the active crack + sparks.
 * Calm breathing runs via pure GPU compositor opacity (zero per-frame canvas draws).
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
          const isDesktopViewport = window.matchMedia('(min-width: 1024px)').matches;
          // On desktop, keep the quiet left feather zone non-reactive (~42% of hero width)
          if (isDesktopViewport && ox < rect.width * 0.12) {
            return;
          }
          igniteRef.current({ x: ox, y: oy });
        },
        triggerRandom() {
          igniteRef.current?.();
        },
      }),
      [],
    );

    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d', { alpha: true });
      if (!ctx) return;

      const calmCache = document.createElement('canvas');
      const calmCtx = calmCache.getContext('2d', { alpha: true });
      if (!calmCtx) return;

      const reduced = prefersReducedMotion();
      const desktopMq = window.matchMedia('(min-width: 1024px)');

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
          'rgba(34, 197, 94, 1)',
          undefined,
          0,
          scale,
        );
        dotAdjacent = bakeRoundedSquare(
          7.8,
          1.6,
          'rgba(74, 222, 128, 1)',
          'rgba(34, 197, 94, 0.52)',
          7,
          scale,
        );
        dotHot = bakeRoundedSquare(
          8.4,
          1.8,
          'rgba(236, 255, 242, 1)',
          'rgba(34, 197, 94, 0.84)',
          11,
          scale,
        );
        sparkSprite = bakeRoundedSquare(
          3.2,
          0.7,
          'rgba(236, 255, 242, 1)',
          'rgba(34, 197, 94, 0.78)',
          5.5,
          scale,
        );
      };

      let width = 0;
      let height = 0;
      // Cap DPR at 1.25 to cut backing buffer texture upload size while keeping crisp dots
      let dpr = Math.min(window.devicePixelRatio || 1, 1.25);
      rebuildSprites(dpr);

      // Grid geometry cached on resize (zero per-frame allocations)
      let isDesktop = desktopMq.matches;
      let step = 16;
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
      let calmDuration = 0.7;
      let sparkAccum = 0;
      let cycleCount = 0;
      let elapsedSec = 0;
      let inView = true;
      let prevDirty: DirtyRect | null = null;
      let lastAppliedOpacity = -1;

      const setCanvasOpacity = (alpha: number) => {
        const quantized = Math.round(alpha * 50) / 50;
        if (quantized !== lastAppliedOpacity) {
          lastAppliedOpacity = quantized;
          canvas.style.opacity = String(quantized);
        }
      };

      const bakeCalmLayer = (w: number, h: number) => {
        calmCache.width = canvas.width;
        calmCache.height = canvas.height;
        calmCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        calmCtx.clearRect(0, 0, w, h);

        for (let r = 0; r < rows; r++) {
          const by = offsetY + r * step;
          const rowBase = r * cols;
          for (let c = 0; c < cols; c++) {
            const fade = baseFades[rowBase + c];
            if (fade <= 0) continue;
            const px = offsetX + c * step;
            calmCtx.globalAlpha = CALM_BASE_ALPHA * fade;
            calmCtx.drawImage(
              dotCalm.canvas,
              px - dotCalm.half,
              by - dotCalm.half,
              dotCalm.cssSize,
              dotCalm.cssSize,
            );
          }
        }
        calmCtx.globalAlpha = 1;

        ctx.clearRect(0, 0, w, h);
        ctx.globalAlpha = 1;
        ctx.drawImage(calmCache, 0, 0, w, h);
        prevDirty = null;
      };

      const restoreDirtyRect = (dirty: DirtyRect) => {
        const sx = Math.max(0, Math.floor(dirty.x * dpr));
        const sy = Math.max(0, Math.floor(dirty.y * dpr));
        const ex = Math.min(calmCache.width, Math.ceil((dirty.x + dirty.w) * dpr));
        const ey = Math.min(calmCache.height, Math.ceil((dirty.y + dirty.h) * dpr));
        const sw = ex - sx;
        const sh = ey - sy;
        if (sw <= 0 || sh <= 0) return;

        const dx = sx / dpr;
        const dy = sy / dpr;
        const dw = sw / dpr;
        const dh = sh / dpr;
        ctx.clearRect(dx, dy, dw, dh);
        ctx.globalAlpha = 1;
        ctx.drawImage(calmCache, sx, sy, sw, sh, dx, dy, dw, dh);
      };

      const buildGrid = (w: number, h: number) => {
        isDesktop = desktopMq.matches;
        step = isDesktop ? 16 : 14;
        cols = Math.max(6, Math.floor(w / step));
        rows = Math.max(6, Math.floor(h / step));
        offsetX = (w - (cols - 1) * step) * 0.5;
        offsetY = (h - (rows - 1) * step) * 0.5;

        if (isDesktop) {
          // Canvas spans [DESKTOP_LEFT_FRAC..1.0] of Hero width
          minActiveCol = Math.max(
            1,
            Math.floor(cols * ((0.5 - DESKTOP_LEFT_FRAC) / DESKTOP_SPAN_FRAC)),
          );
          maxActiveCol = Math.min(
            cols - 2,
            Math.floor(cols * ((0.91 - DESKTOP_LEFT_FRAC) / DESKTOP_SPAN_FRAC)),
          );
        } else {
          minActiveCol = Math.max(1, Math.floor(cols * 0.14));
          maxActiveCol = Math.min(cols - 2, Math.floor(cols * 0.86));
        }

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
              // Map canvas-local X back to full-hero normalized X for seamless feathering
              const heroNx = DESKTOP_LEFT_FRAC + (bx / w) * DESKTOP_SPAN_FRAC;
              const leftWallFade = smoothstep(0.38, 0.54, heroNx);
              const rightFade = smoothstep(0, Math.min(92, w * 0.12), w - bx);
              const radialDist = Math.hypot(
                (heroNx - 0.71) / 0.36,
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
        bakeCalmLayer(w, h);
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
        if (sparks.length > 84) {
          sparks.splice(0, sparks.length - 84);
        }
      };

      const igniteFracture = (origin?: { x: number; y: number }) => {
        if (reduced || width <= 0 || height <= 0 || rows <= 0) return;
        cycleCount += 1;
        phase = 'crack';
        phaseTime = 0;
        sparkAccum = 0;
        generateCrackPath(origin);
        setCanvasOpacity(1);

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
        const nextDpr = Math.min(window.devicePixelRatio || 1, 1.25);
        if (
          Math.abs(nextW - width) < 2 &&
          Math.abs(nextH - height) < 2 &&
          nextDpr === dpr &&
          isDesktop === desktopMq.matches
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
            calmDuration = 0.7 + Math.random() * 0.55;
          }
        } else if (phase !== 'calm' && phaseTime >= 0.85) {
          phase = 'calm';
          phaseTime = 0;
        }

        // Fast path: pure calm state with no remaining sparks — zero pixel writes!
        if (phase === 'calm' && sparks.length === 0) {
          if (prevDirty) {
            restoreDirtyRect(prevDirty);
            prevDirty = null;
          }
          if (reduced) {
            setCanvasOpacity(1);
          } else {
            // Subtle GPU-composited breathing wave with zero canvas redraw cost
            setCanvasOpacity(0.86 + 0.14 * Math.sin(elapsedSec * 1.8));
          }
          return;
        }

        setCanvasOpacity(1);

        // Restore ONLY the previous frame's active crack + spark bounding box
        if (prevDirty) {
          restoreDirtyRect(prevDirty);
        }

        let minX = Infinity;
        let minY = Infinity;
        let maxX = -Infinity;
        let maxY = -Infinity;

        const includeRect = (x0: number, y0: number, x1: number, y1: number) => {
          if (x0 < minX) minX = x0;
          if (y0 < minY) minY = y0;
          if (x1 > maxX) maxX = x1;
          if (y1 > maxY) maxY = y1;
        };

        if (phase === 'crack' || phase === 'heal') {
          const zipProgress =
            phase === 'crack' ? Math.min(1, phaseTime / CRACK_ZIP_SEC) : 0;
          const healProgress =
            phase === 'heal' ? Math.min(1, phaseTime / HEAL_TOTAL_SEC) : 0;
          const holdHum =
            phase === 'crack' && phaseTime > CRACK_ZIP_SEC
              ? 0.94 + 0.06 * Math.sin((phaseTime - CRACK_ZIP_SEC) * 18)
              : 1;
          const invRows = 1 / Math.max(1, rows - 1);
          const clearHalfX = 3.5 * step;
          const rowHalfY = step * 0.5;
          const hotPad = dotHot.half + 2;

          for (let r = 0; r < rows; r++) {
            const rowNorm = r * invRows;
            const cc = crackCols[r];
            if (cc < 0) continue;

            let intensity = 0;
            if (phase === 'crack') {
              const reveal = zipProgress * 1.12;
              if (rowNorm <= reveal) {
                const tipLead = Math.min(1, (reveal - rowNorm) * 5.5 + 0.45);
                intensity = Math.min(1, tipLead) * holdHum;
              }
            } else if (phase === 'heal') {
              const rowCool = healProgress * 1.32 - rowNorm * 0.32;
              intensity = Math.max(0, Math.min(1, 1 - rowCool));
            }

            if (intensity <= 0.01) continue;

            const by = offsetY + r * step;
            const ccX = offsetX + cc * step;
            const clearX0 = Math.max(0, ccX - clearHalfX);
            const clearX1 = Math.min(width, ccX + clearHalfX);
            const clearY0 = Math.max(0, by - rowHalfY);
            const clearY1 = Math.min(height, by + rowHalfY);

            // Part the fissure cleanly so ProbeField remains visible inside the crack
            ctx.clearRect(clearX0, clearY0, clearX1 - clearX0, clearY1 - clearY0);
            includeRect(
              ccX - clearHalfX - hotPad,
              by - Math.max(rowHalfY, hotPad),
              ccX + clearHalfX + hotPad,
              by + Math.max(rowHalfY, hotPad),
            );

            const rowBase = r * cols;
            const cStart = Math.max(0, cc - 3);
            const cEnd = Math.min(cols - 1, cc + 3);

            for (let c = cStart; c <= cEnd; c++) {
              const fade = baseFades[rowBase + c];
              if (fade <= 0) continue;

              const dist = Math.abs(c - cc);
              const near = 1 - dist / 3.6;
              const push = dist > 0 ? intensity * near * 5.6 : 0;
              const px =
                offsetX + c * step + (dist > 0 ? (c < cc ? -push : push) : 0);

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
                const adjAlpha = Math.min(0.95, intensity * near * 0.96) * visFade;
                if (adjAlpha > 0.08) {
                  ctx.globalAlpha = adjAlpha;
                  ctx.drawImage(
                    dotAdjacent.canvas,
                    px - dotAdjacent.half,
                    by - dotAdjacent.half,
                    dotAdjacent.cssSize,
                    dotAdjacent.cssSize,
                  );
                } else {
                  ctx.globalAlpha = CALM_BASE_ALPHA * fade;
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
          }
          ctx.globalAlpha = 1;
        }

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
          const half = size * 0.5;
          ctx.globalAlpha = alpha;
          ctx.drawImage(sparkSprite.canvas, sp.x - half, sp.y - half, size, size);
          includeRect(
            sp.x - half - 2,
            sp.y - half - 2,
            sp.x + half + 2,
            sp.y + half + 2,
          );
        }
        ctx.globalAlpha = 1;

        if (maxX > minX && maxY > minY) {
          const clampedX = Math.max(0, minX - 2);
          const clampedY = Math.max(0, minY - 2);
          prevDirty = {
            x: clampedX,
            y: clampedY,
            w: Math.min(width, maxX + 2) - clampedX,
            h: Math.min(height, maxY + 2) - clampedY,
          };
        } else {
          prevDirty = null;
        }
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
        style={{ willChange: 'opacity' }}
        className="pointer-events-none absolute inset-0 h-full w-full"
      />
    );
  },
);
