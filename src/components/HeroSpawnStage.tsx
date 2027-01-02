import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { prefersReducedMotion } from '../utils/scramble';

interface HeroSpawnStageProps {
  spawnKey: number;
  durationMs: number;
  glitchIntensity: number;
  children: ReactNode;
}

const STATIC_COLORS = [
  '#ECFFF2',
  '#4ADE80',
  '#22C55E',
  '#15803D',
  '#050B07',
] as const;

/**
 * 8-Bit Character Spawn Wrapper for the Hero left column.
 * Materializes the headline block from ~28px above its resting spot using
 * quantized retro sprite-drop motion, NES spawn-blink frames, and a short-lived
 * chunky pixel-static canvas burst that self-unmounts immediately upon landing.
 */
export function HeroSpawnStage({
  spawnKey,
  durationMs,
  glitchIntensity,
  children,
}: HeroSpawnStageProps) {
  const [animating, setAnimating] = useState<boolean>(() => !prefersReducedMotion());
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (prefersReducedMotion()) {
      setAnimating(false);
      return;
    }
    setAnimating(true);

    const timer = window.setTimeout(() => {
      setAnimating(false);
    }, durationMs + 70);

    return () => window.clearTimeout(timer);
  }, [spawnKey, durationMs]);

  // Short-lived chunky 8-bit pixel static overlay synchronized with the downward spawn
  useEffect(() => {
    if (!animating || prefersReducedMotion()) return;
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    const width = Math.max(120, container.clientWidth + 24);
    const height = Math.max(120, container.clientHeight + 38);
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const startTime = performance.now();
    // Quantize static updates to ~32fps crisp retro frames for fast ~380ms teleport
    const stepMs = 30;
    let lastDrawStep = -1;
    let rafId = 0;

    let seed = (spawnKey * 2654435761 + 97531) >>> 0;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    const drawStaticFrame = (progress: number) => {
      ctx.clearRect(0, 0, width, height);
      if (progress >= 0.94) return;

      const envelope =
        progress < 0.14
          ? progress / 0.14
          : Math.pow(Math.max(0, 1 - (progress - 0.14) / 0.8), 1.45);
      const strength = envelope * glitchIntensity;
      if (strength <= 0.02) return;

      // Crisp descending 8-bit materialization beam sweeping straight top -> bottom
      const frontY = progress * height * 1.06;
      const bandTop = Math.max(0, frontY - height * 0.28);
      const bandBottom = Math.min(height, frontY + 26);
      const bandH = Math.max(14, bandBottom - bandTop);

      // 1. Crisp 8-bit quantized phosphor pixel sparkles around the descending front
      const blockCount = Math.round(28 * strength);
      for (let i = 0; i < blockCount; i++) {
        const bx = Math.floor((rand() * width * 0.92) / 6) * 6;
        const by = Math.floor((bandTop + rand() * bandH) / 4) * 4;
        const bw = (1 + Math.floor(rand() * 3)) * 4;
        const bh = 3;
        const colorIdx = Math.floor(rand() * 4);
        ctx.globalAlpha = (0.35 + rand() * 0.55) * envelope;
        ctx.fillStyle = STATIC_COLORS[colorIdx];
        ctx.fillRect(bx, by, bw, bh);
      }

      // 2. Sharp leading 8-bit warp scan-line sweeping cleanly downward
      if (progress < 0.84) {
        const scanY = Math.floor(Math.min(height - 4, frontY) / 2) * 2;
        ctx.globalAlpha = 0.9 * envelope;
        ctx.fillStyle = '#ECFFF2';
        ctx.fillRect(0, scanY, width * 0.88, 2);
        ctx.globalAlpha = 0.36 * envelope;
        ctx.fillStyle = '#4ADE80';
        ctx.fillRect(0, Math.max(0, scanY - 5), width * 0.84, 5);
      }

      ctx.globalAlpha = 1;
    };

    const tick = (now: number) => {
      rafId = 0;
      if (document.hidden) return;
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / durationMs);
      const step = Math.floor(elapsed / stepMs);

      if (step !== lastDrawStep) {
        lastDrawStep = step;
        drawStaticFrame(progress);
      }

      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        ctx.clearRect(0, 0, width, height);
      }
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      ctx.clearRect(0, 0, width, height);
    };
  }, [animating, spawnKey, durationMs, glitchIntensity]);

  const spawnStyle = {
    '--hero-spawn-ms': `${durationMs}ms`,
    '--hero-glitch-mult': glitchIntensity.toFixed(2),
  } as CSSProperties;

  return (
    <div ref={containerRef} className="relative max-w-[540px]">
      <div
        key={spawnKey}
        style={spawnStyle}
        className={`space-y-6 ${animating ? 'zd-hero-8bit-spawn' : ''}`}
      >
        {children}
      </div>

      {animating && (
        <canvas
          ref={canvasRef}
          aria-hidden="true"
          className="pointer-events-none absolute -top-8 -right-3 bottom-0 -left-3 z-20 h-[calc(100%+2rem)] w-[calc(100%+1.5rem)]"
        />
      )}
    </div>
  );
}
