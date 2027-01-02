import { useEffect, useRef } from 'react';
import { prefersReducedMotion } from '../utils/scramble';
import { bakeGlowDot, bakeRoundedSquare, type BakedSprite } from './sprites';

interface ExposedNode {
  id: number;
  nx: number;
  ny: number;
  triggeredPass: number;
  pingAge: number; // < 0 means inactive
}

interface SkyPacket {
  x: number;
  y: number;
  speed: number;
  length: number;
  grad: CanvasGradient;
}

// Normalized institutional banking & datacenter skyline blueprint
const BUILDINGS: ReadonlyArray<{
  x0: number;
  x1: number;
  h: number;
  depth: 0 | 1 | 2;
  spire?: boolean;
}> = [
  { x0: 0.01, x1: 0.09, h: 0.34, depth: 0 },
  { x0: 0.05, x1: 0.13, h: 0.56, depth: 1 },
  { x0: 0.14, x1: 0.21, h: 0.72, depth: 2, spire: true },
  { x0: 0.2, x1: 0.29, h: 0.44, depth: 0 },
  { x0: 0.27, x1: 0.36, h: 0.5, depth: 2 },
  { x0: 0.37, x1: 0.43, h: 0.82, depth: 1, spire: true },
  { x0: 0.44, x1: 0.51, h: 0.66, depth: 2 },
  { x0: 0.52, x1: 0.61, h: 0.38, depth: 0 },
  { x0: 0.57, x1: 0.66, h: 0.54, depth: 2 },
  { x0: 0.67, x1: 0.74, h: 0.76, depth: 1, spire: true },
  { x0: 0.75, x1: 0.84, h: 0.48, depth: 2 },
  { x0: 0.83, x1: 0.91, h: 0.62, depth: 1 },
  { x0: 0.91, x1: 0.99, h: 0.4, depth: 0 },
];

// Varied architectural detection points strictly inside building silhouettes.
const EXPOSED_BLUEPRINT: ReadonlyArray<{
  x: number;
  hFrac: number;
  desktopOnly?: boolean;
}> = [
  { x: 0.082, hFrac: 0.28, desktopOnly: true },
  { x: 0.152, hFrac: 0.48 },
  { x: 0.295, hFrac: 0.26 },
  { x: 0.345, hFrac: 0.42, desktopOnly: true },
  { x: 0.384, hFrac: 0.69 },
  { x: 0.418, hFrac: 0.31, desktopOnly: true },
  { x: 0.488, hFrac: 0.54 },
  { x: 0.588, hFrac: 0.22 },
  { x: 0.642, hFrac: 0.46, desktopOnly: true },
  { x: 0.688, hFrac: 0.63 },
  { x: 0.726, hFrac: 0.35, desktopOnly: true },
  { x: 0.865, hFrac: 0.49 },
];

const BEAM_SLOPE = 0.24;
const PING_DURATION = 2.4;

// Stepped trailing beam-illumination bands (blits pre-baked scanned skyline cache)
const SCAN_BANDS: ReadonlyArray<{ start: number; end: number; alpha: number }> = [
  { start: 0.66, end: 1.0, alpha: 0.24 },
  { start: 0.33, end: 0.66, alpha: 0.56 },
  { start: 0.0, end: 0.33, alpha: 0.92 },
];

/**
 * Footer — Lidar Sweep Skyline (#4).
 * Ultra-fast offscreen-cached architecture: pre-bakes both the calm skyline and the
 * illuminated scanned skyline ONCE on resize, eliminating ~3,000 per-frame drawImage calls
 * and per-frame destination-out readbacks (top fade uses GPU CSS mask-image instead).
 * STRICT beam sync: circular ping nodes stay invisible until beam contact (dx <= 0).
 */
export function LidarSkyline() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    const calmCache = document.createElement('canvas');
    const calmCtx = calmCache.getContext('2d', { alpha: true });
    const scanCache = document.createElement('canvas');
    const scanCtx = scanCache.getContext('2d', { alpha: true });
    if (!calmCtx || !scanCtx) return;

    const reduced = prefersReducedMotion();

    let dotFar: BakedSprite;
    let dotMid: BakedSprite;
    let dotNear: BakedSprite;
    let dotScanned: BakedSprite;
    let pingCoreSprite: BakedSprite;
    let packetSprite: BakedSprite;
    let spriteScale = 0;

    const rebuildSprites = (scale: number) => {
      spriteScale = scale;
      dotFar = bakeRoundedSquare(4, 1.1, 'rgba(42, 92, 64, 0.34)', undefined, 0, scale);
      dotMid = bakeRoundedSquare(4.5, 1.2, 'rgba(62, 138, 92, 0.54)', undefined, 0, scale);
      dotNear = bakeRoundedSquare(5, 1.4, 'rgba(34, 197, 94, 0.7)', undefined, 0, scale);
      dotScanned = bakeRoundedSquare(
        5.2,
        1.4,
        'rgba(166, 240, 190, 0.88)',
        'rgba(34, 197, 94, 0.44)',
        5.5,
        scale,
      );
      pingCoreSprite = bakeGlowDot(
        3.1,
        13,
        'rgba(236, 255, 242, 1)',
        'rgba(74, 222, 128, 0.82)',
        'rgba(34, 197, 94, 0)',
        scale,
      );
      packetSprite = bakeGlowDot(
        1.6,
        6,
        'rgba(236, 255, 242, 0.92)',
        'rgba(34, 197, 94, 0.52)',
        'rgba(34, 197, 94, 0)',
        scale,
      );
    };

    let width = 0;
    let height = 0;
    // Cap DPR at 1.25 to cut backing buffer fill-rate by ~61% vs DPR 2 while staying sharp
    let dpr = Math.min(window.devicePixelRatio || 1, 1.25);
    rebuildSprites(dpr);

    let exposed: ExposedNode[] = [];
    let packets: SkyPacket[] = [];
    let trailW = 120;
    let beamGrad: CanvasGradient | null = null;

    let sweepX = -80;
    let initialized = false;
    let passId = 1;
    let inView = false;

    const beamXAtY = (y: number) => sweepX - (height - y) * BEAM_SLOPE;

    const buildScene = (w: number, h: number, preserveProgress: boolean, prevW: number) => {
      const step = w < 640 ? 9 : 8;
      const baseY = h - 10;
      const maxTowerH = h * 0.76;

      const cellMap = new Map<
        string,
        { x: number; y: number; depth: 0 | 1 | 2; litOffset: number }
      >();

      for (const b of BUILDINGS) {
        const startCol = Math.floor((b.x0 * w) / step);
        const endCol = Math.floor((b.x1 * w) / step);
        const topY = baseY - b.h * maxTowerH;

        for (let c = startCol; c <= endCol; c++) {
          const x = c * step + step * 0.5;
          for (let y = baseY; y >= topY; y -= step) {
            const rowIdx = Math.round((baseY - y) / step);
            const colLocal = c - startCol;
            const isEdge = c === startCol || c === endCol || y - step < topY;
            if (!isEdge && b.depth === 2 && rowIdx % 3 === 1 && colLocal % 2 === 1) {
              continue;
            }
            const key = `${c}:${rowIdx}`;
            const existing = cellMap.get(key);
            if (!existing || b.depth >= existing.depth) {
              cellMap.set(key, {
                x,
                y,
                depth: b.depth,
                litOffset: ((c * 31 + rowIdx * 17) % 10) * 0.03,
              });
            }
          }
        }

        if (b.spire) {
          const spireCol = Math.floor(((b.x0 + b.x1) * 0.5 * w) / step);
          const sx = spireCol * step + step * 0.5;
          const spireHeight = step * 4;
          for (let sy = topY - step; sy >= topY - spireHeight; sy -= step) {
            const rowIdx = Math.round((baseY - sy) / step);
            cellMap.set(`${spireCol}:${rowIdx}`, {
              x: sx,
              y: sy,
              depth: 1,
              litOffset: 0.1,
            });
          }
        }
      }

      // Bake BOTH full-skyline layers ONCE into offscreen canvases (zero per-dot loop in rAF!)
      calmCache.width = canvas.width;
      calmCache.height = canvas.height;
      calmCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      calmCtx.clearRect(0, 0, w, h);

      scanCache.width = canvas.width;
      scanCache.height = canvas.height;
      scanCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      scanCtx.clearRect(0, 0, w, h);

      // Subtle horizon baseline baked into calmCache (serves as the clean footer separator)
      calmCtx.strokeStyle = 'rgba(34, 197, 94, 0.24)';
      calmCtx.lineWidth = 1;
      calmCtx.beginPath();
      calmCtx.moveTo(0, h - 4);
      calmCtx.lineTo(w, h - 4);
      calmCtx.stroke();

      for (const d of cellMap.values()) {
        const sprite = d.depth === 2 ? dotNear : d.depth === 1 ? dotMid : dotFar;
        calmCtx.globalAlpha = 0.8 - d.litOffset;
        calmCtx.drawImage(
          sprite.canvas,
          d.x - sprite.half,
          d.y - sprite.half,
          sprite.cssSize,
          sprite.cssSize,
        );

        scanCtx.globalAlpha = 0.96;
        scanCtx.drawImage(
          dotScanned.canvas,
          d.x - dotScanned.half,
          d.y - dotScanned.half,
          dotScanned.cssSize,
          dotScanned.cssSize,
        );
      }
      calmCtx.globalAlpha = 1;
      scanCtx.globalAlpha = 1;

      // Shared trail width for beam wash & clipped scanned-skyline reveal
      trailW = Math.min(136, Math.max(76, w * 0.13));

      // Pre-allocate beam wash gradient in sweep-local coordinates
      const midY = h * 0.5;
      const localMidX = -midY * BEAM_SLOPE;
      const normLen = Math.hypot(1, BEAM_SLOPE);
      const nx = 1 / normLen;
      const ny = -BEAM_SLOPE / normLen;
      const bGrad = ctx.createLinearGradient(
        localMidX - nx * trailW,
        midY - ny * trailW,
        localMidX,
        midY,
      );
      bGrad.addColorStop(0, 'rgba(34, 197, 94, 0)');
      bGrad.addColorStop(0.68, 'rgba(34, 197, 94, 0.11)');
      bGrad.addColorStop(0.95, 'rgba(74, 222, 128, 0.25)');
      bGrad.addColorStop(1, 'rgba(236, 255, 242, 0.38)');
      beamGrad = bGrad;

      const makePacket = (
        xFrac: number,
        yFrac: number,
        speed: number,
        length: number,
      ): SkyPacket => {
        const g = ctx.createLinearGradient(-length, 0, 0, 0);
        g.addColorStop(0, 'rgba(34, 197, 94, 0)');
        g.addColorStop(1, 'rgba(74, 222, 128, 0.52)');
        return { x: w * xFrac, y: h * yFrac, speed, length, grad: g };
      };

      packets = [
        makePacket(0.12, 0.18, 54, 42),
        makePacket(0.55, 0.25, 40, 34),
        makePacket(0.82, 0.15, 66, 48),
      ];

      if (preserveProgress && prevW > 0) {
        sweepX = (sweepX / prevW) * w;
      } else {
        sweepX = -80;
        passId += 1;
      }

      const isDesktopView = w >= 768;
      const prevExposed = new Map(exposed.map((node) => [node.id, node]));
      const nextExposed: ExposedNode[] = [];

      for (let idx = 0; idx < EXPOSED_BLUEPRINT.length; idx++) {
        const bp = EXPOSED_BLUEPRINT[idx];
        if (bp.desktopOnly && !isDesktopView) continue;

        const nxPos = bp.x * w;
        const nyPos = baseY - bp.hFrac * maxTowerH;
        const old = preserveProgress ? prevExposed.get(idx) : undefined;
        const alreadyPassed = nxPos - beamXAtY(nyPos) <= 0;

        nextExposed.push({
          id: idx,
          nx: nxPos,
          ny: nyPos,
          triggeredPass:
            old && alreadyPassed ? old.triggeredPass : alreadyPassed ? passId : -1,
          pingAge: old && alreadyPassed ? old.pingAge : -1,
        });
      }

      exposed = nextExposed;
    };

    const resize = (w: number, h: number) => {
      const nextW = Math.max(1, Math.floor(w));
      const nextH = Math.max(1, Math.floor(h));
      const nextDpr = Math.min(window.devicePixelRatio || 1, 1.25);

      if (
        initialized &&
        Math.abs(nextW - width) < 2 &&
        Math.abs(nextH - height) < 2 &&
        nextDpr === dpr
      ) {
        return;
      }

      const prevW = width;
      width = nextW;
      height = nextH;
      dpr = nextDpr;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      if (spriteScale !== dpr) {
        rebuildSprites(dpr);
      }

      buildScene(width, height, initialized, prevW);
      initialized = true;
    };

    const render = (dt: number) => {
      if (width <= 0 || height <= 0) return;

      ctx.clearRect(0, 0, width, height);

      if (!reduced) {
        const sweepSpeed = Math.max(150, width * 0.145);
        sweepX += sweepSpeed * dt;
        const exitThreshold = width + height * BEAM_SLOPE + 180;
        if (sweepX > exitThreshold) {
          sweepX = -90;
          passId += 1;
        }
      }

      // 1. Faint horizontal sky packet pulses (3 tiny draw calls)
      if (!reduced) {
        for (let i = 0; i < packets.length; i++) {
          const p = packets[i];
          p.x += p.speed * dt;
          if (p.x - p.length > width + 40) {
            p.x = -40;
          }

          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.strokeStyle = p.grad;
          ctx.lineWidth = 1.25;
          ctx.beginPath();
          ctx.moveTo(-p.length, 0);
          ctx.lineTo(0, 0);
          ctx.stroke();
          ctx.restore();

          ctx.globalAlpha = 0.8;
          ctx.drawImage(
            packetSprite.canvas,
            p.x - packetSprite.half,
            p.y - packetSprite.half,
            packetSprite.cssSize,
            packetSprite.cssSize,
          );
        }
        ctx.globalAlpha = 1;
      }

      const localTopX = -height * BEAM_SLOPE;

      // 2. Angled diagonal lidar sweep wash & leading beam line
      if (!reduced && beamGrad) {
        ctx.save();
        ctx.translate(sweepX, 0);

        ctx.fillStyle = beamGrad;
        ctx.beginPath();
        ctx.moveTo(localTopX - trailW, 0);
        ctx.lineTo(localTopX, 0);
        ctx.lineTo(0, height);
        ctx.lineTo(-trailW, height);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = 'rgba(236, 255, 242, 0.68)';
        ctx.lineWidth = 1.35;
        ctx.beginPath();
        ctx.moveTo(localTopX, 0);
        ctx.lineTo(0, height);
        ctx.stroke();

        ctx.restore();
      }

      // 3. Blit ALL ~3,000 base skyline dots in ONE single drawImage() call!
      ctx.globalAlpha = 1;
      ctx.drawImage(calmCache, 0, 0, width, height);

      // 4. Blit trailing illuminated skyline behind the beam in 3 narrow clipped bands
      if (!reduced) {
        for (let b = 0; b < SCAN_BANDS.length; b++) {
          const band = SCAN_BANDS[b];
          const offR = band.start * trailW;
          const offL = band.end * trailW;
          const topX = sweepX + localTopX;

          // Skip band if completely outside viewport
          if (sweepX - offR < 0 || topX - offL > width) continue;

          ctx.save();
          ctx.beginPath();
          ctx.moveTo(topX - offL, 0);
          ctx.lineTo(topX - offR, 0);
          ctx.lineTo(sweepX - offR, height);
          ctx.lineTo(sweepX - offL, height);
          ctx.closePath();
          ctx.clip();

          // Source sub-rect clipped tightly to this narrow band to minimize GPU fill-rate
          const minX = Math.max(0, Math.floor((topX - offL - 8) * dpr));
          const maxX = Math.min(scanCache.width, Math.ceil((sweepX - offR + 8) * dpr));
          const sw = maxX - minX;
          if (sw > 0) {
            ctx.globalAlpha = band.alpha;
            ctx.drawImage(
              scanCache,
              minX,
              0,
              sw,
              scanCache.height,
              minX / dpr,
              0,
              sw / dpr,
              height,
            );
          }
          ctx.restore();
        }
        ctx.globalAlpha = 1;
      }

      // 5. STRICT BEAM-SYNC EXPOSED NODE MARKERS (only 1-3 active pings drawn per frame)
      if (!reduced) {
        for (let i = 0; i < exposed.length; i++) {
          const node = exposed[i];
          const dx = node.nx - beamXAtY(node.ny);

          if (node.triggeredPass < passId && dx <= 0) {
            node.triggeredPass = passId;
            node.pingAge = 0;
          }

          if (node.pingAge >= 0) {
            node.pingAge += dt;
            if (node.pingAge >= PING_DURATION) {
              node.pingAge = -1;
              continue;
            }

            const t = node.pingAge / PING_DURATION;
            const easeOut = 1 - Math.pow(1 - t, 3);
            const alpha = Math.pow(1 - t, 1.45);

            const ringRadius = 4 + easeOut * 25;
            ctx.strokeStyle = `rgba(34, 197, 94, ${(alpha * 0.88).toFixed(3)})`;
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.arc(node.nx, node.ny, ringRadius, 0, Math.PI * 2);
            ctx.stroke();

            if (t < 0.55) {
              const innerT = t / 0.55;
              const innerAlpha = (1 - innerT) * 0.75;
              ctx.strokeStyle = `rgba(236, 255, 242, ${innerAlpha.toFixed(3)})`;
              ctx.lineWidth = 1.1;
              ctx.beginPath();
              ctx.arc(node.nx, node.ny, 3 + innerT * 13, 0, Math.PI * 2);
              ctx.stroke();
            }

            ctx.globalAlpha = Math.min(1, alpha * 1.15);
            ctx.drawImage(
              pingCoreSprite.canvas,
              node.nx - pingCoreSprite.half,
              node.ny - pingCoreSprite.half,
              pingCoreSprite.cssSize,
              pingCoreSprite.cssSize,
            );
            ctx.globalAlpha = 1;
          }
        }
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
    ro.observe(container);

    const io = new IntersectionObserver(
      (entries) => {
        inView = entries[0]?.isIntersecting ?? false;
        if (inView) {
          start();
        } else {
          stop();
        }
      },
      { threshold: 0.02 },
    );
    io.observe(container);

    const handleVisibility = () => {
      if (document.hidden) {
        stop();
      } else if (inView) {
        start();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      stop();
      ro.disconnect();
      io.disconnect();
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className="relative h-[220px] w-full overflow-hidden sm:h-[260px]"
      style={{
        WebkitMaskImage: 'linear-gradient(to bottom, transparent 0px, #000 56px)',
        maskImage: 'linear-gradient(to bottom, transparent 0px, #000 56px)',
      }}
    >
      <canvas ref={canvasRef} className="block h-full w-full" />
    </div>
  );
}
