import { useEffect, useRef } from 'react';
import { prefersReducedMotion } from '../utils/scramble';
import { bakeGlowDot, bakeRoundedSquare } from './sprites';

interface DotNode {
  bx: number;
  by: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  isPerimeter: boolean;
  isCore: boolean;
  heat: number;
  diagNorm: number;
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

interface CrackPoint {
  x: number;
  y: number;
}

type CyclePhase = 'calm' | 'fracture' | 'heal';

/**
 * Hero Centerpiece — Perimeter Fracture (#3).
 * Dot-matrix firewall grid with frequent breach cycle (~1.5–2.2s calm -> jagged diagonal
 * white-hot fracture + escaping sparks -> diagonal patch self-heal) + click/keyboard trigger.
 * Zero ctx.shadowBlur in loops; ResizeObserver + IntersectionObserver + visibilitychange gated.
 */
export function PerimeterFracture() {
  const containerRef = useRef<HTMLButtonElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const statusRef = useRef<HTMLSpanElement | null>(null);
  const triggerRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    const reduced = prefersReducedMotion();

    // Pre-baked sprites (zero shadowBlur inside animation loop)
    const dotCalm = bakeRoundedSquare(5, 1.4, 'rgba(130, 114, 176, 0.44)');
    const dotEdge = bakeRoundedSquare(5.5, 1.5, 'rgba(168, 85, 247, 0.72)');
    const dotViolet = bakeRoundedSquare(
      6,
      1.6,
      'rgba(192, 132, 252, 0.95)',
      'rgba(168, 85, 247, 0.52)',
      6,
    );
    const dotHot = bakeRoundedSquare(
      6.5,
      1.8,
      'rgba(245, 236, 255, 1)',
      'rgba(168, 85, 247, 0.75)',
      9,
    );
    const sparkSprite = bakeGlowDot(
      1.8,
      9,
      'rgba(245, 236, 255, 1)',
      'rgba(192, 132, 252, 0.72)',
      'rgba(168, 85, 247, 0)',
    );

    let width = 1;
    let height = 1;
    let dpr = 1;
    let dots: DotNode[] = [];
    let sparks: Spark[] = [];
    let crackPoints: CrackPoint[] = [];

    let phase: CyclePhase = 'calm';
    let phaseTime = 0;
    let calmDuration = 1.65;
    let seedCounter = 0;
    let inView = true;

    const setStatusLabel = (text: string) => {
      if (statusRef.current) {
        statusRef.current.textContent = text;
      }
    };

    const buildGrid = (w: number, h: number) => {
      const padX = Math.max(22, w * 0.08);
      const padY = Math.max(40, h * 0.15);
      const innerW = Math.max(80, w - padX * 2);
      const innerH = Math.max(80, h - padY * 2);
      const cols = w < 420 ? 18 : 26;
      const rows = h < 280 ? 12 : 16;
      const stepX = innerW / (cols - 1);
      const stepY = innerH / (rows - 1);

      const list: DotNode[] = [];
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const bx = padX + c * stepX;
          const by = padY + r * stepY;
          const isPerimeter =
            r === 0 || r === rows - 1 || c === 0 || c === cols - 1;
          const isCore =
            r >= Math.floor(rows * 0.34) &&
            r <= Math.ceil(rows * 0.66) &&
            c >= Math.floor(cols * 0.34) &&
            c <= Math.ceil(cols * 0.66);

          list.push({
            bx,
            by,
            x: bx,
            y: by,
            vx: 0,
            vy: 0,
            isPerimeter,
            isCore,
            heat: 0,
            diagNorm: (c / (cols - 1) + r / (rows - 1)) * 0.5,
          });
        }
      }
      dots = list;
    };

    const distToSegment = (
      px: number,
      py: number,
      ax: number,
      ay: number,
      bx: number,
      by: number,
    ) => {
      const abx = bx - ax;
      const aby = by - ay;
      const lenSq = abx * abx + aby * aby || 1;
      const t = Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby) / lenSq));
      const cx = ax + t * abx;
      const cy = ay + t * aby;
      const dx = px - cx;
      const dy = py - cy;
      return { dist: Math.hypot(dx, dy), nx: dx, ny: dy };
    };

    const igniteFracture = () => {
      seedCounter += 1;
      phase = 'fracture';
      phaseTime = 0;
      setStatusLabel('BREACH_VECTOR // FRACTURE');

      // Alternate diagonal axis with jagged fault offsets
      const flip = seedCounter % 2 === 0;
      const startX = flip ? width * 0.11 : width * 0.13;
      const startY = flip ? height * 0.16 : height * 0.84;
      const endX = flip ? width * 0.89 : width * 0.87;
      const endY = flip ? height * 0.84 : height * 0.16;

      const segments = 11;
      const pts: CrackPoint[] = [];
      for (let i = 0; i <= segments; i++) {
        const u = i / segments;
        const baseX = startX + (endX - startX) * u;
        const baseY = startY + (endY - startY) * u;
        const jitter =
          i === 0 || i === segments
            ? 0
            : (Math.sin(seedCounter * 12.7 + i * 3.9) * 0.65 +
                Math.cos(seedCounter * 5.3 + i * 7.1) * 0.35) *
              Math.min(width, height) *
              0.085;
        // Offset perpendicular to diagonal
        const px = baseX + (flip ? -jitter : jitter);
        const py = baseY + jitter * 0.72;
        pts.push({ x: px, y: py });
      }
      crackPoints = pts;

      // Scatter nearby perimeter nodes outward perpendicular to fracture segments
      const impactRadius = Math.max(44, Math.min(width, height) * 0.16);
      for (let i = 0; i < dots.length; i++) {
        const d = dots[i];
        let minDist = Infinity;
        let bestNx = 0;
        let bestNy = 0;

        for (let s = 0; s < pts.length - 1; s++) {
          const res = distToSegment(
            d.bx,
            d.by,
            pts[s].x,
            pts[s].y,
            pts[s + 1].x,
            pts[s + 1].y,
          );
          if (res.dist < minDist) {
            minDist = res.dist;
            bestNx = res.nx;
            bestNy = res.ny;
          }
        }

        if (minDist < impactRadius) {
          const force = Math.pow(1 - minDist / impactRadius, 1.35);
          const len = Math.hypot(bestNx, bestNy) || 1;
          const impulse = (145 + (i % 5) * 18) * force;
          d.vx += (bestNx / len) * impulse;
          d.vy += (bestNy / len) * impulse;
          d.heat = Math.min(1, Math.max(d.heat, force * 1.35));
        }
      }

      // Emit white-hot sparks along crack vertices
      const sparkCount = reduced ? 10 : 34;
      for (let i = 0; i < sparkCount; i++) {
        const segIdx = Math.floor(Math.random() * (pts.length - 1));
        const t = Math.random();
        const a = pts[segIdx];
        const b = pts[segIdx + 1];
        const sx = a.x + (b.x - a.x) * t;
        const sy = a.y + (b.y - a.y) * t;
        const angle = Math.random() * Math.PI * 2;
        const speed = 55 + Math.random() * 170;
        sparks.push({
          x: sx,
          y: sy,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          life: 0,
          maxLife: 0.42 + Math.random() * 0.48,
          scale: 0.65 + Math.random() * 0.65,
        });
      }
      if (sparks.length > 90) {
        sparks.splice(0, sparks.length - 90);
      }
    };

    triggerRef.current = igniteFracture;

    const resize = (w: number, h: number) => {
      width = Math.max(1, Math.floor(w));
      height = Math.max(1, Math.floor(h));
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      buildGrid(width, height);
    };

    const drawCrackPath = (progress: number, alpha: number) => {
      if (crackPoints.length < 2 || alpha <= 0.01) return;
      const totalSegs = crackPoints.length - 1;
      const drawSegs = Math.max(0.01, Math.min(totalSegs, progress * totalSegs));
      const fullCount = Math.floor(drawSegs);
      const rem = drawSegs - fullCount;

      const trace = () => {
        ctx.beginPath();
        ctx.moveTo(crackPoints[0].x, crackPoints[0].y);
        for (let i = 1; i <= fullCount; i++) {
          ctx.lineTo(crackPoints[i].x, crackPoints[i].y);
        }
        if (fullCount < totalSegs && rem > 0) {
          const a = crackPoints[fullCount];
          const b = crackPoints[fullCount + 1];
          ctx.lineTo(a.x + (b.x - a.x) * rem, a.y + (b.y - a.y) * rem);
        }
      };

      ctx.lineCap = 'square';
      ctx.lineJoin = 'miter';

      // Layered bloom strokes without ctx.shadowBlur
      trace();
      ctx.strokeStyle = `rgba(168, 85, 247, ${(0.28 * alpha).toFixed(3)})`;
      ctx.lineWidth = 11;
      ctx.stroke();

      trace();
      ctx.strokeStyle = `rgba(192, 132, 252, ${(0.72 * alpha).toFixed(3)})`;
      ctx.lineWidth = 3.8;
      ctx.stroke();

      trace();
      ctx.strokeStyle = `rgba(245, 236, 255, ${(0.98 * alpha).toFixed(3)})`;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    };

    const render = (dt: number, elapsedSec: number) => {
      phaseTime += dt;

      // Phase state machine: frequent ~1.5–2.2s calm -> fracture (0.72s) -> diagonal heal (0.74s)
      if (!reduced) {
        if (phase === 'calm' && phaseTime >= calmDuration) {
          igniteFracture();
        } else if (phase === 'fracture' && phaseTime >= 0.72) {
          phase = 'heal';
          phaseTime = 0;
          setStatusLabel('PATCH_SWEEP // SEALING');
        } else if (phase === 'heal' && phaseTime >= 0.74) {
          phase = 'calm';
          phaseTime = 0;
          calmDuration = 1.5 + Math.random() * 0.7;
          setStatusLabel('PERIMETER_GRID // NOMINAL');
        }
      } else if (phase !== 'calm' && phaseTime >= 0.9) {
        phase = 'calm';
        phaseTime = 0;
        setStatusLabel('PERIMETER_GRID // NOMINAL');
      }

      ctx.clearRect(0, 0, width, height);

      // Subtle internal shield guide box
      const padX = Math.max(22, width * 0.08);
      const padY = Math.max(40, height * 0.15);
      ctx.strokeStyle = 'rgba(168, 85, 247, 0.15)';
      ctx.lineWidth = 1;
      ctx.strokeRect(
        padX - 8,
        padY - 8,
        Math.max(0, width - padX * 2 + 16),
        Math.max(0, height - padY * 2 + 16),
      );

      // Update & draw grid dots
      const healProgress = phase === 'heal' ? Math.min(1, phaseTime / 0.74) : 0;

      for (let i = 0; i < dots.length; i++) {
        const d = dots[i];

        // Spring pull back to resting coordinate (stronger during heal sweep)
        const healedHere =
          phase === 'heal' && d.diagNorm <= healProgress + 0.12;
        const stiffness = phase === 'calm' ? 38 : healedHere ? 95 : 16;
        const damping = phase === 'calm' ? 8.5 : healedHere ? 11.5 : 5.2;

        const ax = (d.bx - d.x) * stiffness - d.vx * damping;
        const ay = (d.by - d.y) * stiffness - d.vy * damping;
        d.vx += ax * dt;
        d.vy += ay * dt;
        d.x += d.vx * dt;
        d.y += d.vy * dt;

        const coolRate = healedHere ? 3.2 : 1.35;
        d.heat = Math.max(0, d.heat - dt * coolRate);

        const breath =
          0.62 +
          0.26 * Math.sin(elapsedSec * 2.1 - d.diagNorm * 5.2) +
          (d.isCore ? 0.14 : 0);

        if (d.heat > 0.52) {
          ctx.globalAlpha = 0.98;
          ctx.drawImage(dotHot.canvas, d.x - dotHot.half, d.y - dotHot.half);
        } else if (d.heat > 0.16) {
          ctx.globalAlpha = 0.75 + d.heat * 0.35;
          ctx.drawImage(
            dotViolet.canvas,
            d.x - dotViolet.half,
            d.y - dotViolet.half,
          );
        } else if (d.isPerimeter) {
          ctx.globalAlpha = Math.min(1, breath + 0.12);
          ctx.drawImage(dotEdge.canvas, d.x - dotEdge.half, d.y - dotEdge.half);
        } else {
          ctx.globalAlpha = Math.max(0.32, breath * 0.85);
          ctx.drawImage(dotCalm.canvas, d.x - dotCalm.half, d.y - dotCalm.half);
        }
      }
      ctx.globalAlpha = 1;

      // Fracture fissure polyline
      if (phase === 'fracture') {
        const ripProgress = Math.min(1, phaseTime / 0.14);
        const flicker = 0.88 + 0.12 * Math.sin(elapsedSec * 52);
        drawCrackPath(ripProgress, flicker);
      } else if (phase === 'heal') {
        const fadeOut = Math.max(0, 1 - healProgress * 1.45);
        drawCrackPath(1, fadeOut);

        // Diagonal luminous patch sweep line restoring the perimeter
        const sweepCoord = healProgress * (width + height);
        const x1 = Math.max(0, sweepCoord - height);
        const y1 = Math.min(height, sweepCoord);
        const x2 = Math.min(width, sweepCoord);
        const y2 = Math.max(0, sweepCoord - width);

        ctx.strokeStyle = 'rgba(192, 132, 252, 0.45)';
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(245, 236, 255, 0.85)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }

      // Escaping white-hot particle sparks (pre-baked sprite, zero shadowBlur)
      for (let i = sparks.length - 1; i >= 0; i--) {
        const sp = sparks[i];
        sp.life += dt;
        if (sp.life >= sp.maxLife) {
          sparks.splice(i, 1);
          continue;
        }
        sp.vx *= Math.exp(-3.4 * dt);
        sp.vy *= Math.exp(-3.4 * dt);
        sp.x += sp.vx * dt;
        sp.y += sp.vy * dt;

        const alpha = 1 - sp.life / sp.maxLife;
        const size = sparkSprite.size * sp.scale;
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
    const startTime = lastTime;

    const loop = (now: number) => {
      rafId = 0;
      if (document.hidden || !inView) return;
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      render(dt, (now - startTime) / 1000);
      rafId = requestAnimationFrame(loop);
    };

    const start = () => {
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
      render(0.016, 0);
    });
    ro.observe(container);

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
    io.observe(container);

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

  const handleActivate = () => {
    triggerRef.current?.();
  };

  return (
    <button
      ref={containerRef}
      type="button"
      data-interactive="true"
      onClick={handleActivate}
      aria-label="Perimeter firewall simulation canvas. Activate to trigger a breach fracture."
      className="zd-card zd-card-interactive group relative block h-[280px] w-full cursor-pointer overflow-hidden rounded-sm text-left sm:h-[340px] lg:h-[400px]"
    >
      <canvas ref={canvasRef} className="block h-full w-full" aria-hidden="true" />

      {/* Crisp minimal HUD chrome */}
      <span className="pointer-events-none absolute top-3 right-3.5 left-3.5 flex items-center justify-between font-mono text-[11px] tracking-wider text-[#A29DB8]">
        <span ref={statusRef} translate="no" className="text-[#C084FC]">
          PERIMETER_GRID // NOMINAL
        </span>
        <span className="hidden text-[#A29DB8]/80 sm:inline">CLICK TO PROBE</span>
      </span>

      <span className="pointer-events-none absolute right-3.5 bottom-3 left-3.5 flex items-center justify-between font-mono text-[11px] text-[#A29DB8]/75">
        <span translate="no">FW-NODE // 26x16 MATRIX</span>
        <span translate="no" className="tabular-nums text-[#ECEBF4]/80">
          AUTO-CYCLE 1.8s
        </span>
      </span>
    </button>
  );
}
