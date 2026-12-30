import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { prefersReducedMotion } from '../utils/scramble';
import { bakeGlowDot, bakeRoundedSquare, type BakedSprite } from './sprites';

export interface PerimeterFractureHandle {
  triggerAt: (clientX: number, clientY: number) => void;
}

interface DotNode {
  bx: number;
  by: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  isCore: boolean;
  heat: number;
  baseFade: number;
  diagNorm: number;
  healPos: number;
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

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0 || 1)));
  return t * t * (3 - 2 * t);
}

/**
 * Hero Centerpiece — Unboxed Atmospheric Perimeter Fracture (#3).
 * Full-bleed dot-matrix field weighted across the right 68% on desktop with soft
 * radial/edge feathering and a quiet zone behind the left headline. Frequent breach
 * cycle (~1.6–2.2s calm -> jagged branched diagonal fracture + sparks -> direction-matched
 * perpendicular heal sweep) + click-originated branched fracture via triggerAt().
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
          const ox = clientX - rect.left;
          const oy = clientY - rect.top;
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
      let dotMid: BakedSprite;
      let dotViolet: BakedSprite;
      let dotHot: BakedSprite;
      let sparkSprite: BakedSprite;
      let spriteScale = 0;

      const rebuildSprites = (scale: number) => {
        spriteScale = scale;
        dotCalm = bakeRoundedSquare(
          4.6,
          1.3,
          'rgba(130, 114, 176, 0.42)',
          undefined,
          0,
          scale,
        );
        dotMid = bakeRoundedSquare(
          5,
          1.4,
          'rgba(168, 85, 247, 0.62)',
          undefined,
          0,
          scale,
        );
        dotViolet = bakeRoundedSquare(
          5.8,
          1.6,
          'rgba(192, 132, 252, 0.94)',
          'rgba(168, 85, 247, 0.48)',
          6,
          scale,
        );
        dotHot = bakeRoundedSquare(
          6.4,
          1.8,
          'rgba(245, 236, 255, 1)',
          'rgba(168, 85, 247, 0.72)',
          9,
          scale,
        );
        sparkSprite = bakeGlowDot(
          1.8,
          9,
          'rgba(245, 236, 255, 1)',
          'rgba(192, 132, 252, 0.72)',
          'rgba(168, 85, 247, 0)',
          scale,
        );
      };

      let width = 0;
      let height = 0;
      let dpr = Math.min(window.devicePixelRatio || 1, 2);
      rebuildSprites(dpr);

      let dots: DotNode[] = [];
      let sparks: Spark[] = [];
      let crackBranches: CrackPoint[][] = [];

      let faultDirX = 0.78;
      let faultDirY = 0.625;
      let projMin = 0;
      let projMax = 1;

      let phase: CyclePhase = 'calm';
      let phaseTime = 0;
      let calmDuration = 1.75;
      let seedCounter = 0;
      let elapsedSec = 0;
      let inView = true;

      const updateDotHealProjections = () => {
        if (dots.length === 0) return;
        let minP = Infinity;
        let maxP = -Infinity;
        for (let i = 0; i < dots.length; i++) {
          const p = dots[i].bx * faultDirX + dots[i].by * faultDirY;
          if (p < minP) minP = p;
          if (p > maxP) maxP = p;
        }
        projMin = minP - 28;
        projMax = maxP + 28;
        const span = projMax - projMin || 1;
        for (let i = 0; i < dots.length; i++) {
          const p = dots[i].bx * faultDirX + dots[i].by * faultDirY;
          dots[i].healPos = (p - projMin) / span;
        }
      };

      const buildGrid = (w: number, h: number) => {
        const step = w < 640 ? 28 : 30;
        const cols = Math.max(8, Math.floor((w - 28) / step) + 1);
        const rows = Math.max(8, Math.floor((h - 28) / step) + 1);
        const offsetX = (w - (cols - 1) * step) * 0.5;
        const offsetY = (h - (rows - 1) * step) * 0.5;
        const isDesktop = w >= 1024;

        const list: DotNode[] = [];
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const bx = offsetX + c * step;
            const by = offsetY + r * step;

            const topFade = smoothstep(0, Math.min(96, h * 0.17), by);
            const botFade = smoothstep(0, Math.min(110, h * 0.2), h - by);
            const leftFade = smoothstep(0, Math.min(84, w * 0.08), bx);
            const rightFade = smoothstep(0, Math.min(96, w * 0.09), w - bx);
            const edgeFade = topFade * botFade * leftFade * rightFade;
            if (edgeFade < 0.02) continue;

            let baseFade: number;
            let isCore = false;

            if (isDesktop) {
              // Weight matrix across right ~68%; keep left headline column calm (~0.16)
              const nx = bx / w;
              const colWeight = 0.16 + 0.84 * smoothstep(0.28, 0.52, nx);
              const radialDist = Math.hypot(
                (bx - w * 0.69) / (w * 0.34),
                (by - h * 0.5) / (h * 0.48),
              );
              const radialBoost = 0.72 + 0.28 * (1 - smoothstep(0.2, 1.15, radialDist));
              baseFade = edgeFade * colWeight * radialBoost;
              isCore = radialDist < 0.55 && nx > 0.46;
            } else {
              // Mobile/tablet: softly centered behind hero with top/bottom feathering
              const centerDist = Math.hypot(
                (bx - w * 0.5) / (w * 0.56),
                (by - h * 0.5) / (h * 0.52),
              );
              const radialWeight = 0.3 + 0.7 * (1 - smoothstep(0.45, 1.12, centerDist));
              baseFade = edgeFade * radialWeight * 0.68;
              isCore = centerDist < 0.46;
            }

            list.push({
              bx,
              by,
              x: bx,
              y: by,
              vx: 0,
              vy: 0,
              isCore,
              heat: 0,
              baseFade,
              diagNorm: (c / Math.max(1, cols - 1) + r / Math.max(1, rows - 1)) * 0.5,
              healPos: 0,
            });
          }
        }
        dots = list;
        updateDotHealProjections();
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

      const buildSubBranch = (
        start: CrackPoint,
        angle: number,
        length: number,
        segments: number,
        seed: number,
      ): CrackPoint[] => {
        const dx = Math.cos(angle);
        const dy = Math.sin(angle);
        const perpX = -dy;
        const perpY = dx;
        const pts: CrackPoint[] = [start];

        for (let i = 1; i <= segments; i++) {
          const u = i / segments;
          const jitter =
            i === segments
              ? 0
              : Math.sin(seed * 9.3 + i * 4.7) * length * 0.14;
          pts.push({
            x: start.x + dx * length * u + perpX * jitter,
            y: start.y + dy * length * u + perpY * jitter,
          });
        }
        return pts;
      };

      const igniteFracture = (origin?: { x: number; y: number }) => {
        if (width <= 0 || height <= 0) return;

        seedCounter += 1;
        phase = 'fracture';
        phaseTime = 0;

        const isDesktop = width >= 1024;
        const flip = seedCounter % 2 === 0;
        const minDim = Math.min(width, height);

        // Anchor center either on click origin or in the open right-side field
        const centerX = origin
          ? Math.max(16, Math.min(width - 16, origin.x))
          : isDesktop
            ? width * 0.69
            : width * 0.5;
        const centerY = origin
          ? Math.max(16, Math.min(height - 16, origin.y))
          : height * 0.5;

        const baseAngle = flip ? 0.64 : -0.64;
        const angleJitter = Math.sin(seedCounter * 4.1) * 0.12;
        const angle = baseAngle + angleJitter;
        faultDirX = Math.cos(angle);
        faultDirY = Math.sin(angle);
        const perpX = -faultDirY;
        const perpY = faultDirX;

        const halfLen = origin
          ? minDim * 0.44
          : isDesktop
            ? Math.min(width * 0.27, height * 0.46)
            : minDim * 0.44;

        const segments = 12;
        const midIdx = Math.floor(segments / 2);
        const primary: CrackPoint[] = [];

        for (let i = 0; i <= segments; i++) {
          const offsetAlong = ((i / segments) * 2 - 1) * halfLen;
          const isPinned = i === 0 || i === segments || (Boolean(origin) && i === midIdx);
          const jitter = isPinned
            ? 0
            : (Math.sin(seedCounter * 12.7 + i * 3.9) * 0.65 +
                Math.cos(seedCounter * 5.3 + i * 7.1) * 0.35) *
              minDim *
              0.07;

          primary.push({
            x: centerX + faultDirX * offsetAlong + perpX * jitter,
            y: centerY + faultDirY * offsetAlong + perpY * jitter,
          });
        }

        const branches: CrackPoint[][] = [primary];

        // Sprout 1-2 shorter forked secondary branches off vertices near origin / center
        const branchCount = origin ? 2 : 1;
        for (let b = 0; b < branchCount; b++) {
          const anchorIdx = b === 0 ? midIdx : Math.min(segments - 2, midIdx + 2);
          const anchor = primary[anchorIdx];
          const side = b === 0 ? 1 : -1;
          const forkAngle =
            angle + side * (0.58 + (seedCounter % 3) * 0.14) + (b === 1 ? Math.PI * 0.08 : 0);
          const forkLen = minDim * (origin ? 0.22 - b * 0.04 : 0.17);
          branches.push(
            buildSubBranch(anchor, forkAngle, forkLen, 4, seedCounter * 3 + b),
          );
        }

        crackBranches = branches;
        updateDotHealProjections();

        // Scatter nearby perimeter nodes outward perpendicular to all fracture segments
        const impactRadius = Math.max(46, minDim * 0.16);
        for (let i = 0; i < dots.length; i++) {
          const d = dots[i];
          let minDist = Infinity;
          let bestNx = 0;
          let bestNy = 0;

          for (let b = 0; b < branches.length; b++) {
            const pts = branches[b];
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
          }

          if (minDist < impactRadius) {
            const force = Math.pow(1 - minDist / impactRadius, 1.35);
            const len = Math.hypot(bestNx, bestNy) || 1;
            const impulse = (140 + (i % 5) * 18) * force;
            d.vx += (bestNx / len) * impulse;
            d.vy += (bestNy / len) * impulse;
            d.heat = Math.min(1, Math.max(d.heat, force * 1.35));
          }
        }

        // Emit white-hot sparks along primary & forked branches
        const sparkCount = reduced ? 10 : 32;
        for (let i = 0; i < sparkCount; i++) {
          const branch = branches[i % branches.length];
          const segIdx = Math.floor(Math.random() * (branch.length - 1));
          const t = Math.random();
          const a = branch[segIdx];
          const b = branch[segIdx + 1];
          const sx = a.x + (b.x - a.x) * t;
          const sy = a.y + (b.y - a.y) * t;
          const sparkAngle = Math.random() * Math.PI * 2;
          const speed = 55 + Math.random() * 165;
          sparks.push({
            x: sx,
            y: sy,
            vx: Math.cos(sparkAngle) * speed,
            vy: Math.sin(sparkAngle) * speed,
            life: 0,
            maxLife: 0.4 + Math.random() * 0.46,
            scale: 0.65 + Math.random() * 0.6,
          });
        }

        // Extra concentrated white-hot burst directly at click origin
        if (origin && !reduced) {
          for (let i = 0; i < 18; i++) {
            const sparkAngle = (Math.PI * 2 * i) / 18 + (Math.random() - 0.5) * 0.25;
            const speed = 85 + Math.random() * 190;
            sparks.push({
              x: centerX,
              y: centerY,
              vx: Math.cos(sparkAngle) * speed,
              vy: Math.sin(sparkAngle) * speed,
              life: 0,
              maxLife: 0.36 + Math.random() * 0.42,
              scale: 0.78 + Math.random() * 0.55,
            });
          }
        }

        if (sparks.length > 105) {
          sparks.splice(0, sparks.length - 105);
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
      };

      const drawPolyline = (
        pts: CrackPoint[],
        progress: number,
        alpha: number,
        widthScale: number,
      ) => {
        if (pts.length < 2 || alpha <= 0.01 || progress <= 0.005) return;
        const totalSegs = pts.length - 1;
        const drawSegs = Math.max(0.01, Math.min(totalSegs, progress * totalSegs));
        const fullCount = Math.floor(drawSegs);
        const rem = drawSegs - fullCount;

        const trace = () => {
          ctx.beginPath();
          ctx.moveTo(pts[0].x, pts[0].y);
          for (let i = 1; i <= fullCount; i++) {
            ctx.lineTo(pts[i].x, pts[i].y);
          }
          if (fullCount < totalSegs && rem > 0) {
            const a = pts[fullCount];
            const b = pts[fullCount + 1];
            ctx.lineTo(a.x + (b.x - a.x) * rem, a.y + (b.y - a.y) * rem);
          }
        };

        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';

        trace();
        ctx.strokeStyle = `rgba(168, 85, 247, ${(0.26 * alpha).toFixed(3)})`;
        ctx.lineWidth = 10 * widthScale;
        ctx.stroke();

        trace();
        ctx.strokeStyle = `rgba(192, 132, 252, ${(0.72 * alpha).toFixed(3)})`;
        ctx.lineWidth = 3.4 * widthScale;
        ctx.stroke();

        trace();
        ctx.strokeStyle = `rgba(245, 236, 255, ${(0.96 * alpha).toFixed(3)})`;
        ctx.lineWidth = 1.4 * widthScale;
        ctx.stroke();
      };

      const render = (dt: number) => {
        if (width <= 0 || height <= 0) return;

        elapsedSec += dt;
        phaseTime += dt;

        // Frequent cycle: 1.6-2.2s calm -> fracture (0.72s) -> direction-matched heal (0.74s)
        if (!reduced) {
          if (phase === 'calm' && phaseTime >= calmDuration) {
            igniteFracture();
          } else if (phase === 'fracture' && phaseTime >= 0.72) {
            phase = 'heal';
            phaseTime = 0;
          } else if (phase === 'heal' && phaseTime >= 0.74) {
            phase = 'calm';
            phaseTime = 0;
            calmDuration = 1.6 + Math.random() * 0.6;
          }
        } else if (phase !== 'calm' && phaseTime >= 0.9) {
          phase = 'calm';
          phaseTime = 0;
        }

        ctx.clearRect(0, 0, width, height);

        const healProgress = phase === 'heal' ? Math.min(1, phaseTime / 0.74) : 0;

        for (let i = 0; i < dots.length; i++) {
          const d = dots[i];

          const healedHere =
            phase === 'heal' && d.healPos <= healProgress + 0.1;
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
            0.58 +
            0.24 * Math.sin(elapsedSec * 2.0 - d.diagNorm * 5.2) +
            (d.isCore ? 0.14 : 0);

          if (d.heat > 0.52) {
            ctx.globalAlpha = Math.min(1, 0.95 * (0.35 + 0.65 * d.baseFade));
            ctx.drawImage(
              dotHot.canvas,
              d.x - dotHot.half,
              d.y - dotHot.half,
              dotHot.cssSize,
              dotHot.cssSize,
            );
          } else if (d.heat > 0.16) {
            ctx.globalAlpha = Math.min(
              1,
              (0.72 + d.heat * 0.3) * (0.3 + 0.7 * d.baseFade),
            );
            ctx.drawImage(
              dotViolet.canvas,
              d.x - dotViolet.half,
              d.y - dotViolet.half,
              dotViolet.cssSize,
              dotViolet.cssSize,
            );
          } else if (d.isCore) {
            ctx.globalAlpha = Math.min(1, breath * d.baseFade * 0.95);
            ctx.drawImage(
              dotMid.canvas,
              d.x - dotMid.half,
              d.y - dotMid.half,
              dotMid.cssSize,
              dotMid.cssSize,
            );
          } else {
            ctx.globalAlpha = Math.max(0, breath * d.baseFade * 0.78);
            ctx.drawImage(
              dotCalm.canvas,
              d.x - dotCalm.half,
              d.y - dotCalm.half,
              dotCalm.cssSize,
              dotCalm.cssSize,
            );
          }
        }
        ctx.globalAlpha = 1;

        // Primary + forked fracture fissure polylines
        if (phase === 'fracture') {
          const ripProgress = Math.min(1, phaseTime / 0.15);
          const flicker = 0.88 + 0.12 * Math.sin(elapsedSec * 52);
          for (let b = 0; b < crackBranches.length; b++) {
            const branchProgress =
              b === 0 ? ripProgress : Math.max(0, (ripProgress - 0.35) / 0.65);
            drawPolyline(
              crackBranches[b],
              branchProgress,
              b === 0 ? flicker : flicker * 0.86,
              b === 0 ? 1 : 0.72,
            );
          }
        } else if (phase === 'heal') {
          const fadeOut = Math.max(0, 1 - healProgress * 1.45);
          for (let b = 0; b < crackBranches.length; b++) {
            drawPolyline(
              crackBranches[b],
              1,
              b === 0 ? fadeOut : fadeOut * 0.82,
              b === 0 ? 1 : 0.72,
            );
          }

          // Direction-matched perpendicular heal sweep from projMin -> projMax
          const sweepProj = projMin + healProgress * (projMax - projMin);
          const tangX = -faultDirY;
          const tangY = faultDirX;
          const originX = sweepProj * faultDirX;
          const originY = sweepProj * faultDirY;
          const centerT =
            (width * 0.5 - originX) * tangX + (height * 0.5 - originY) * tangY;
          const cx = originX + centerT * tangX;
          const cy = originY + centerT * tangY;
          const span = Math.hypot(width, height);
          const x1 = cx - tangX * span;
          const y1 = cy - tangY * span;
          const x2 = cx + tangX * span;
          const y2 = cy + tangY * span;
          const edgeEnvelope = Math.sin(healProgress * Math.PI);

          ctx.lineCap = 'round';
          ctx.strokeStyle = `rgba(192, 132, 252, ${(0.36 * edgeEnvelope).toFixed(3)})`;
          ctx.lineWidth = 8;
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();

          ctx.strokeStyle = `rgba(245, 236, 255, ${(0.78 * edgeEnvelope).toFixed(3)})`;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();
        }

        // Escaping white-hot particle sparks (pre-baked Retina DPR sprite, zero shadowBlur)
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
