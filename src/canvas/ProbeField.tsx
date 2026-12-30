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
export function ProbeField() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    const reduced = prefersReducedMotion();

    // Pre-bake 3 brightness tiers once offscreen — zero shadowBlur in rAF
    const font = '500 13px "JetBrains Mono", ui-monospace, monospace';
    const dimSprites: BakedSprite[] = bakeGlyphTier(
      GLYPHS,
      font,
      'rgba(162, 157, 184, 0.24)',
      undefined,
      28,
    );
    const violetSprites: BakedSprite[] = bakeGlyphTier(
      GLYPHS,
      font,
      'rgba(192, 132, 252, 0.82)',
      'rgba(168, 85, 247, 0.16)',
      28,
    );
    const hotSprites: BakedSprite[] = bakeGlyphTier(
      GLYPHS,
      font,
      'rgba(245, 236, 255, 0.96)',
      'rgba(168, 85, 247, 0.32)',
      28,
    );

    let width = 0;
    let height = 0;
    let dpr = 1;
    let nodes: GridNode[] = [];

    const buildGrid = (w: number, h: number) => {
      const spacing = w < 640 ? 52 : 46;
      const cols = Math.ceil(w / spacing) + 1;
      const rows = Math.ceil(h / spacing) + 1;
      const offsetX = (w - (cols - 1) * spacing) * 0.5;
      const offsetY = (h - (rows - 1) * spacing) * 0.5;

      const list: GridNode[] = [];
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          // Deterministic hash per grid cell so glyphs stay stable across resizes
          const hash = ((c * 73856093) ^ (r * 19349663)) >>> 0;
          // Sparse feel: keep ~72% of cells populated
          if (hash % 100 < 28) continue;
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
      width = Math.max(1, Math.floor(w));
      height = Math.max(1, Math.floor(h));
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      buildGrid(width, height);
    };

    const drawFrame = (tSec: number) => {
      ctx.clearRect(0, 0, width, height);

      // 3 invisible drifting focal circles following smooth Lissajous / orbital curves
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
            // Smoothstep curve for organic displacement & illumination
            const smooth = norm * norm * (3 - 2 * norm);
            const pushMag = smooth * 13;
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
          ctx.globalAlpha = 0.72 + 0.18 * Math.sin(tSec * 0.6 + n.phase);
          ctx.drawImage(s.canvas, px - s.half, py - s.half);
        } else if (clamped < 0.58) {
          const s = violetSprites[n.glyphIndex];
          ctx.globalAlpha = 0.3 + clamped * 0.95;
          ctx.drawImage(s.canvas, px - s.half, py - s.half);
        } else {
          const s = hotSprites[n.glyphIndex];
          ctx.globalAlpha = Math.min(1, 0.55 + clamped * 0.45);
          ctx.drawImage(s.canvas, px - s.half, py - s.half);
        }
      }

      ctx.globalAlpha = 1;
    };

    let rafId = 0;
    let startTime = performance.now();

    const loop = (now: number) => {
      rafId = 0;
      if (document.hidden) return;
      drawFrame((now - startTime) / 1000);
      rafId = requestAnimationFrame(loop);
    };

    const start = () => {
      if (reduced) {
        drawFrame(2.4);
        return;
      }
      if (!rafId && !document.hidden) {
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
      if (reduced) {
        drawFrame(2.4);
      }
    });
    ro.observe(canvas);

    const handleVisibility = () => {
      if (document.hidden) {
        stop();
      } else {
        startTime = performance.now() - 1000;
        start();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    // Wait for font load or kick off right away (bundled @fontsource is local)
    start();

    return () => {
      stop();
      ro.disconnect();
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 h-full w-full"
    />
  );
}
