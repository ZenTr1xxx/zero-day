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
    // Quantize static updates to ~20fps so it looks genuinely 8-bit stepped
    const stepMs = 46;
    let lastDrawStep = -1;
    let rafId = 0;

    // Deterministic-feel fast PRNG per frame for crisp noise
    let seed = (spawnKey * 2654435761 + 97531) >>> 0;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    const drawStaticFrame = (progress: number) => {
      ctx.clearRect(0, 0, width, height);
      if (progress >= 0.96) return;

      // Envelope peaks early-to-mid spawn and drops cleanly as sprite locks in
      const envelope =
        progress < 0.16
          ? progress / 0.16
          : Math.pow(Math.max(0, 1 - (progress - 0.16) / 0.8), 1.35);
      const strength = envelope * glitchIntensity;
      if (strength <= 0.02) return;

      // Active materialization front sweeps downward from slightly above (-28px offset -> full height)
      const frontY = progress * height * 1.05;
      const bandTop = Math.max(0, frontY - height * 0.42);
      const bandBottom = Math.min(height, frontY + 46);
      const bandH = Math.max(16, bandBottom - bandTop);

      // 1. Crisp 8-bit blocky static pixels (quantized to 4px retro grid)
      const blockCount = Math.round(36 * strength);
      for (let i = 0; i < blockCount; i++) {
        const bx = Math.floor((rand() * width) / 4) * 4;
        const by = Math.floor((bandTop + rand() * bandH) / 4) * 4;
        const bw = (1 + Math.floor(rand() * 5)) * 4;
        const bh = (1 + Math.floor(rand() * 2)) * 3;
        const colorIdx = Math.floor(rand() * STATIC_COLORS.length);
        ctx.globalAlpha =
          colorIdx === 4 ? 0.72 * envelope : (0.28 + rand() * 0.56) * envelope;
        ctx.fillStyle = STATIC_COLORS[colorIdx];
        ctx.fillRect(bx, by, bw, bh);
      }

      // 2. Horizontal CRT interference tear bars (quantized 2px slices)
      const barCount = Math.max(1, Math.round(5 * strength));
      for (let i = 0; i < barCount; i++) {
        const y = Math.floor((bandTop + rand() * bandH) / 2) * 2;
        const x = Math.floor((rand() * width * 0.45) / 4) * 4;
        const w = Math.floor((width * (0.22 + rand() * 0.52)) / 4) * 4;
        const h = rand() > 0.65 ? 3 : 2;
        ctx.globalAlpha = (0.35 + rand() * 0.5) * envelope;
        ctx.fillStyle = rand() > 0.52 ? '#ECFFF2' : '#4ADE80';
        ctx.fillRect(x, y, w, h);
      }

      // 3. Leading descending 8-bit teleport scan beam at the reveal edge
      if (progress < 0.76) {
        const scanY = Math.floor(Math.min(height - 4, frontY) / 2) * 2;
        ctx.globalAlpha = 0.78 * envelope;
        ctx.fillStyle = '#ECFFF2';
        ctx.fillRect(0, scanY, width * 0.88, 2);
        ctx.globalAlpha = 0.32 * envelope;
        ctx.fillStyle = '#22C55E';
        ctx.fillRect(0, scanY - 4, width * 0.82, 4);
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
