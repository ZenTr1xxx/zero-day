import { useEffect, useRef } from 'react';
import { prefersReducedMotion } from '../utils/scramble';
import { bakeGlowDot, bakeRoundedSquare } from './sprites';

interface SkylineDot {
  x: number;
  y: number;
  depth: 0 | 1 | 2; // 0 = distant backdrop, 1 = mid tower, 2 = foreground datacenter/window
  litOffset: number;
}

interface ExposedNode {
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
}

// Normalized institutional banking & datacenter skyline blueprint (xStart, xEnd, heightFrac, depth, hasSpire)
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
  { x0: 0.27, x1: 0.36, h: 0.5, depth: 2 }, // wide datacenter hall
  { x0: 0.37, x1: 0.43, h: 0.82, depth: 1, spire: true }, // tall clearing tower
  { x0: 0.44, x1: 0.51, h: 0.66, depth: 2 },
  { x0: 0.52, x1: 0.61, h: 0.38, depth: 0 },
  { x0: 0.57, x1: 0.66, h: 0.54, depth: 2 }, // regional vault block
  { x0: 0.67, x1: 0.74, h: 0.76, depth: 1, spire: true },
  { x0: 0.75, x1: 0.84, h: 0.48, depth: 2 }, // server campus
  { x0: 0.83, x1: 0.91, h: 0.62, depth: 1 },
  { x0: 0.91, x1: 0.99, h: 0.4, depth: 0 },
];

// Normalized exposed-node coordinates anchored on specific building roofs / ports
const EXPOSED_BLUEPRINT: ReadonlyArray<{ x: number; hFrac: number }> = [
  { x: 0.175, hFrac: 0.68 },
  { x: 0.315, hFrac: 0.48 },
  { x: 0.4, hFrac: 0.78 },
  { x: 0.48, hFrac: 0.62 },
  { x: 0.615, hFrac: 0.52 },
  { x: 0.705, hFrac: 0.72 },
  { x: 0.8, hFrac: 0.45 },
];

const BEAM_SLOPE = 0.24;
const PING_DURATION = 2.4;

/**
 * Footer — Lidar Sweep Skyline (#4).
 * Full-bleed dot-matrix skyline of banking towers and datacenter blocks with an angled
 * lidar sweep. STRICT beam sync: white-violet circular ping markers are invisible before
 * the angled beam touches them (dx > 0) and ignite only at/after contact (dx <= 0).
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

    const reduced = prefersReducedMotion();

    // Pre-baked rounded-square skyline sprites & circular white-violet ping sprite
    const dotFar = bakeRoundedSquare(4, 1.1, 'rgba(94, 78, 138, 0.34)');
    const dotMid = bakeRoundedSquare(4.5, 1.2, 'rgba(132, 108, 188, 0.56)');
    const dotNear = bakeRoundedSquare(5, 1.4, 'rgba(168, 85, 247, 0.74)');
    const dotScanned = bakeRoundedSquare(
      5.5,
      1.5,
      'rgba(225, 198, 255, 0.96)',
      'rgba(168, 85, 247, 0.68)',
      7,
    );
    const pingCoreSprite = bakeGlowDot(
      3.1,
      13,
      'rgba(245, 236, 255, 1)',
      'rgba(192, 132, 252, 0.8)',
      'rgba(168, 85, 247, 0)',
    );
    const packetSprite = bakeGlowDot(
      1.6,
      6,
      'rgba(245, 236, 255, 0.95)',
      'rgba(168, 85, 247, 0.55)',
      'rgba(168, 85, 247, 0)',
    );

    let width = 1;
    let height = 1;
    let dpr = 1;
    let dots: SkylineDot[] = [];
    let exposed: ExposedNode[] = [];
    let packets: SkyPacket[] = [];

    let sweepX = -120;
    let passId = 1;
    let inView = false;

    const beamXAtY = (y: number) => sweepX - (height - y) * BEAM_SLOPE;

    const buildScene = (w: number, h: number) => {
      const step = w < 640 ? 9 : 8;
      const baseY = h - 10;
      const maxTowerH = h * 0.76;

      // Use a cell map to keep higher-depth foreground buildings crisp over backdrop
      const cellMap = new Map<string, SkylineDot>();

      for (const b of BUILDINGS) {
        const startCol = Math.floor((b.x0 * w) / step);
        const endCol = Math.floor((b.x1 * w) / step);
        const topY = baseY - b.h * maxTowerH;

        for (let c = startCol; c <= endCol; c++) {
          const x = c * step + step * 0.5;
          for (let y = baseY; y >= topY; y -= step) {
            // Subtle datacenter rack / window rhythm
            const rowIdx = Math.round((baseY - y) / step);
            const colLocal = c - startCol;
            const isEdge =
              c === startCol || c === endCol || y - step < topY;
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

        // Narrow rooftop communications spire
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

      dots = Array.from(cellMap.values());

      // Anchor exposed nodes strictly onto skyline silhouettes
      exposed = EXPOSED_BLUEPRINT.map((bp) => ({
        nx: bp.x * w,
        ny: baseY - bp.hFrac * maxTowerH,
        triggeredPass: -1,
        pingAge: -1,
      }));

      // Quiet horizontal upper-sky packet pulses
      packets = [
        { x: w * 0.12, y: h * 0.14, speed: 54, length: 42 },
        { x: w * 0.55, y: h * 0.21, speed: 40, length: 34 },
        { x: w * 0.82, y: h * 0.11, speed: 66, length: 48 },
      ];

      // Start beam cleanly to the left of all buildings so zero markers pre-trigger
      sweepX = -80;
      passId += 1;
    };

    const resize = (w: number, h: number) => {
      width = Math.max(1, Math.floor(w));
      height = Math.max(1, Math.floor(h));
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      buildScene(width, height);
    };

    const render = (dt: number) => {
      ctx.clearRect(0, 0, width, height);

      // Subtle horizon baseline
      ctx.strokeStyle = 'rgba(168, 85, 247, 0.25)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, height - 6);
      ctx.lineTo(width, height - 6);
      ctx.stroke();

      // Advance angled lidar beam left -> right
      if (!reduced) {
        const sweepSpeed = Math.max(150, width * 0.145);
        sweepX += sweepSpeed * dt;
        const exitThreshold = width + height * BEAM_SLOPE + 180;
        if (sweepX > exitThreshold) {
          sweepX = -90;
          passId += 1;
        }
      }

      // Draw faint horizontal sky packet pulses
      if (!reduced) {
        for (let i = 0; i < packets.length; i++) {
          const p = packets[i];
          p.x += p.speed * dt;
          if (p.x - p.length > width + 40) {
            p.x = -40;
          }
          const grad = ctx.createLinearGradient(p.x - p.length, p.y, p.x, p.y);
          grad.addColorStop(0, 'rgba(168, 85, 247, 0)');
          grad.addColorStop(1, 'rgba(192, 132, 252, 0.55)');
          ctx.strokeStyle = grad;
          ctx.lineWidth = 1.25;
          ctx.beginPath();
          ctx.moveTo(p.x - p.length, p.y);
          ctx.lineTo(p.x, p.y);
          ctx.stroke();

          ctx.globalAlpha = 0.85;
          ctx.drawImage(
            packetSprite.canvas,
            p.x - packetSprite.half,
            p.y - packetSprite.half,
          );
        }
        ctx.globalAlpha = 1;
      }

      // Draw angled diagonal lidar sweep wash behind skyline highlights
      if (!reduced) {
        const topX = beamXAtY(0);
        const botX = beamXAtY(height);
        const trailW = Math.min(140, width * 0.14);

        const midY = height * 0.5;
        const midX = beamXAtY(midY);
        const normLen = Math.hypot(1, BEAM_SLOPE);
        const nx = 1 / normLen;
        const ny = -BEAM_SLOPE / normLen;

        const beamGrad = ctx.createLinearGradient(
          midX - nx * trailW,
          midY - ny * trailW,
          midX,
          midY,
        );
        beamGrad.addColorStop(0, 'rgba(168, 85, 247, 0)');
        beamGrad.addColorStop(0.68, 'rgba(168, 85, 247, 0.12)');
        beamGrad.addColorStop(0.96, 'rgba(192, 132, 252, 0.28)');
        beamGrad.addColorStop(1, 'rgba(245, 236, 255, 0.42)');

        ctx.fillStyle = beamGrad;
        ctx.beginPath();
        ctx.moveTo(topX - trailW, 0);
        ctx.lineTo(topX, 0);
        ctx.lineTo(botX, height);
        ctx.lineTo(botX - trailW, height);
        ctx.closePath();
        ctx.fill();

        // Crisp leading lidar line
        ctx.strokeStyle = 'rgba(245, 236, 255, 0.72)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(topX, 0);
        ctx.lineTo(botX, height);
        ctx.stroke();
      }

      // Draw tonal rounded-square skyline dots
      for (let i = 0; i < dots.length; i++) {
        const d = dots[i];
        const dx = d.x - beamXAtY(d.y);

        // Trailing illumination ONLY at or behind the beam (dx <= 0), never ahead
        if (!reduced && dx <= 0 && dx > -92) {
          const boost = 1 + dx / 92; // 1 right on beam -> 0 at trail tail
          ctx.globalAlpha = 0.42 + boost * 0.58;
          ctx.drawImage(
            dotScanned.canvas,
            d.x - dotScanned.half,
            d.y - dotScanned.half,
          );
        } else {
          const sprite =
            d.depth === 2 ? dotNear : d.depth === 1 ? dotMid : dotFar;
          ctx.globalAlpha = 0.82 - d.litOffset;
          ctx.drawImage(sprite.canvas, d.x - sprite.half, d.y - sprite.half);
        }
      }
      ctx.globalAlpha = 1;

      // STRICT BEAM-SYNC EXPOSED NODE MARKERS:
      // Invisible while dx = nx - beamXAtY(ny) > 0; ignite ONLY when beam reaches nx (dx <= 0).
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

            // Expanding pure violet circular ping ring (NO square-in-square, NO coral-red)
            const ringRadius = 4 + easeOut * 25;
            ctx.strokeStyle = `rgba(168, 85, 247, ${(alpha * 0.88).toFixed(3)})`;
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.arc(node.nx, node.ny, ringRadius, 0, Math.PI * 2);
            ctx.stroke();

            // Secondary crisp inner ring early in ping lifecycle
            if (t < 0.55) {
              const innerT = t / 0.55;
              const innerAlpha = (1 - innerT) * 0.72;
              ctx.strokeStyle = `rgba(245, 236, 255, ${innerAlpha.toFixed(3)})`;
              ctx.lineWidth = 1.1;
              ctx.beginPath();
              ctx.arc(node.nx, node.ny, 3 + innerT * 13, 0, Math.PI * 2);
              ctx.stroke();
            }

            // Crisp glowing circular #F5ECFF dot (pre-baked radial sprite)
            ctx.globalAlpha = Math.min(1, alpha * 1.15);
            ctx.drawImage(
              pingCoreSprite.canvas,
              node.nx - pingCoreSprite.half,
              node.ny - pingCoreSprite.half,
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
      className="relative h-[210px] w-full overflow-hidden sm:h-[245px]"
    >
      <canvas ref={canvasRef} className="block h-full w-full" />
    </div>
  );
}
