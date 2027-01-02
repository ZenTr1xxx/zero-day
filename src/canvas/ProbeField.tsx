import { useEffect, useRef } from 'react';
import { prefersReducedMotion } from '../utils/scramble';
import { bakeGlyphTier, type BakedSprite } from './sprites';

const GLYPHS = ['·', '+', '×', '/', ':'] as const;

interface GridNode {
  x: number;
  y: number;
  glyphIndex: number;
  phase: number;
}

/**
 * Global Background — Autonomous Probe Field (#6).
 * Sparse monospace glyphs subtly displaced and illuminated by 3 invisible drifting focal circles.
 * Strictly NO cursor reaction. DPR capped at 1.5, ResizeObserver measured, paused when hidden.
 */
export function ProbeField({ opacity = 1 }: { opacity?: number }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    const reduced = prefersReducedMotion();
    const font = '500 12px "JetBrains Mono", ui-monospace, monospace';

    let dimSprites: BakedSprite[] = [];
    let greenSprites: BakedSprite[] = [];
    let hotSprites: BakedSprite[] = [];
    let spriteScale = 0;

    const rebuildSprites = (scale: number) => {
      spriteScale = scale;
      dimSprites = bakeGlyphTier(
        GLYPHS,
        font,
        'rgba(150, 173, 158, 0.14)',
        undefined,
        26,
        scale,
      );
      greenSprites = bakeGlyphTier(
        GLYPHS,
        font,
        'rgba(74, 222, 128, 0.44)',
        undefined,
        26,
        scale,
      );
      hotSprites = bakeGlyphTier(
        GLYPHS,
        font,
        'rgba(236, 255, 242, 0.64)',
        'rgba(34, 197, 94, 0.10)',
        26,
        scale,
      );
    };

    let width = 0;
    let height = 0;
    // Cap ambient background DPR at 1 to cut full-viewport GPU texture uploads by ~56-75%
    const dpr = 1;
    let nodes: GridNode[] = [];
    let elapsedSec = reduced ? 2.4 : 0;
    let disposed = false;

    rebuildSprites(dpr);

    const buildGrid = (w: number, h: number) => {
      const spacing = w < 640 ? 74 : 66;
      const cols = Math.ceil(w / spacing) + 1;
      const rows = Math.ceil(h / spacing) + 1;
      const offsetX = (w - (cols - 1) * spacing) * 0.5;
      const offsetY = (h - (rows - 1) * spacing) * 0.5;

      const list: GridNode[] = [];
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const hash = ((c * 73856093) ^ (r * 19349663)) >>> 0;
          // Sparse feel: keep ~52% of cells populated
          if (hash % 100 < 48) continue;
          const glyphIndex = hash % GLYPHS.length;
          list.push({
            x: offsetX + c * spacing,
            y: offsetY + r * spacing,
            glyphIndex,
            phase: (hash % 360) * (Math.PI / 180),
          });
        }
      }
      nodes = list;
    };

    const resize = (w: number, h: number) => {
      const nextW = Math.max(1, Math.floor(w));
      const nextH = Math.max(1, Math.floor(h));
      if (Math.abs(nextW - width) < 2 && Math.abs(nextH - height) < 2) {
        return;
      }
      width = nextW;
      height = nextH;
      canvas.width = width;
      canvas.height = height;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      if (spriteScale !== dpr) {
        rebuildSprites(dpr);
      }
      buildGrid(width, height);
    };

    const drawFrame = (tSec: number) => {
      if (width <= 0 || height <= 0) return;
      ctx.clearRect(0, 0, width, height);

      // 3 invisible drifting focal circles following smooth Lissajous curves
      const minDim = Math.min(width, height);
      const r1 = Math.max(150, minDim * 0.26);
      const r2 = Math.max(130, minDim * 0.22);
      const r3 = Math.max(170, minDim * 0.29);

      const f1x = width * (0.5 + 0.36 * Math.sin(tSec * 0.23 + 0.4));
      const f1y = height * (0.48 + 0.34 * Math.cos(tSec * 0.17 + 1.1));

      const f2x = width * (0.5 + 0.38 * Math.cos(tSec * 0.19 + 2.3));
      const f2y = height * (0.52 + 0.32 * Math.sin(tSec * 0.27 + 0.6));

      const f3x = width * (0.5 + 0.34 * Math.sin(tSec * 0.14 + 4.1));
      const f3y = height * (0.5 + 0.36 * Math.cos(tSec * 0.21 + 3.4));

      const focals = [
        { x: f1x, y: f1y, r: r1, rSq: r1 * r1 },
        { x: f2x, y: f2y, r: r2, rSq: r2 * r2 },
        { x: f3x, y: f3y, r: r3, rSq: r3 * r3 },
      ];

      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        let pushX = 0;
        let pushY = 0;
        let energy = 0;

        for (let k = 0; k < 3; k++) {
          const f = focals[k];
          const dx = n.x - f.x;
          const dy = n.y - f.y;
          const distSq = dx * dx + dy * dy;
          if (distSq < f.rSq && distSq > 0.01) {
            const dist = Math.sqrt(distSq);
            const norm = 1 - dist / f.r;
            const smooth = norm * norm * (3 - 2 * norm);
            const pushMag = smooth * 11;
            pushX += (dx / dist) * pushMag;
            pushY += (dy / dist) * pushMag;
            energy += smooth;
          }
        }

        const clamped = Math.min(energy, 1.15);
        const px = n.x + pushX;
        const py = n.y + pushY;

        if (clamped < 0.08) {
          const s = dimSprites[n.glyphIndex];
          ctx.globalAlpha = 0.56 + 0.12 * Math.sin(tSec * 0.6 + n.phase);
          ctx.drawImage(s.canvas, px - s.half, py - s.half, s.cssSize, s.cssSize);
        } else if (clamped < 0.58) {
          const s = greenSprites[n.glyphIndex];
          ctx.globalAlpha = Math.min(0.72, 0.34 + clamped * 0.62);
          ctx.drawImage(s.canvas, px - s.half, py - s.half, s.cssSize, s.cssSize);
        } else {
          const s = hotSprites[n.glyphIndex];
          ctx.globalAlpha = Math.min(0.72, 0.52 + clamped * 0.17);
          ctx.drawImage(s.canvas, px - s.half, py - s.half, s.cssSize, s.cssSize);
        }
      }

      ctx.globalAlpha = 1;
    };

    let rafId = 0;
    let lastTime = performance.now();
    let frameAccum = 0;
    // Slow Lissajous ambient field updates cleanly at ~28Hz, halving full-viewport GPU uploads
    const AMBIENT_STEP_SEC = 1 / 28;

    const loop = (now: number) => {
      rafId = 0;
      if (document.hidden) return;
      const dt = Math.min((now - lastTime) / 1000, 0.08);
      lastTime = now;
      elapsedSec += dt;
      frameAccum += dt;
      if (frameAccum >= AMBIENT_STEP_SEC) {
        frameAccum = 0;
        drawFrame(elapsedSec);
      }
      rafId = requestAnimationFrame(loop);
    };

    const start = () => {
      if (reduced) {
        drawFrame(elapsedSec);
        return;
      }
      if (!rafId && !document.hidden) {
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
      drawFrame(elapsedSec);
    });
    ro.observe(canvas);

    const handleVisibility = () => {
      if (document.hidden) {
        stop();
      } else {
        start();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    document.fonts?.ready.then(() => {
      if (disposed) return;
      rebuildSprites(dpr);
      drawFrame(elapsedSec);
    });

    start();

    return () => {
      disposed = true;
      stop();
      ro.disconnect();
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      style={{ opacity }}
      className="pointer-events-none fixed inset-0 z-0 h-full w-full"
    />
  );
}
