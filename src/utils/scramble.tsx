import { useEffect, useRef } from 'react';

const SCRAMBLE_GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789/_#$%*';

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

interface ScrambleTextProps {
  text: string;
  trigger?: string | number | boolean;
  durationMs?: number;
  skipInitial?: boolean;
  className?: string;
}

/**
 * Restrained password-scramble text reveal.
 * Mutates DOM textContent inside rAF directly — zero React re-renders per frame.
 */
export function ScrambleText({
  text,
  trigger = 0,
  durationMs = 560,
  skipInitial = false,
  className,
}: ScrambleTextProps) {
  const visualRef = useRef<HTMLSpanElement | null>(null);
  const initialTriggerRef = useRef(trigger);
  const initialTextRef = useRef(text);
  const hasTriggeredRef = useRef(false);

  useEffect(() => {
    const el = visualRef.current;
    if (!el) return;

    if (
      skipInitial &&
      !hasTriggeredRef.current &&
      trigger === initialTriggerRef.current &&
      text === initialTextRef.current
    ) {
      el.textContent = text;
      return;
    }

    hasTriggeredRef.current = true;

    if (prefersReducedMotion() || document.hidden) {
      el.textContent = text;
      return;
    }

    let rafId = 0;
    const start = performance.now();
    const len = text.length;

    const tick = (now: number) => {
      if (document.hidden) {
        cancelAnimationFrame(rafId);
        rafId = 0;
        el.textContent = text;
        return;
      }

      const progress = Math.min((now - start) / durationMs, 1);
      const lockedCount = Math.floor(progress * len);

      let out = '';
      for (let i = 0; i < len; i++) {
        const ch = text[i];
        if (i < lockedCount || ch === ' ' || ch === '/' || ch === '_') {
          out += ch;
        } else {
          const idx = Math.floor(Math.random() * SCRAMBLE_GLYPHS.length);
          out += SCRAMBLE_GLYPHS[idx];
        }
      }

      el.textContent = out;

      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        el.textContent = text;
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [text, trigger, durationMs, skipInitial]);

  return (
    <span className={className} translate="no">
      <span className="sr-only">{text}</span>
      <span ref={visualRef} aria-hidden="true">
        {text}
      </span>
    </span>
  );
}
