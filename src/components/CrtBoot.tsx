import { useEffect, useRef, useState, type AnimationEvent } from 'react';
import { prefersReducedMotion } from '../utils/scramble';

interface CrtBootProps {
  onSettled: () => void;
}

/**
 * Non-skippable CRT Power-On sequence (~1.05s, GPU-only transform + opacity).
 * Plays automatically once on load; intentionally has zero click or keyboard skip handlers.
 */
export function CrtBoot({ onSettled }: CrtBootProps) {
  const [visible, setVisible] = useState(true);
  const settledRef = useRef(false);

  useEffect(() => {
    const reduced = prefersReducedMotion();
    const settleDelay = reduced ? 460 : 860;
    const fallbackUnmountDelay = reduced ? 620 : 1120;

    const settleTimer = window.setTimeout(() => {
      if (!settledRef.current) {
        settledRef.current = true;
        onSettled();
      }
    }, settleDelay);

    const unmountTimer = window.setTimeout(() => {
      setVisible(false);
    }, fallbackUnmountDelay);

    return () => {
      window.clearTimeout(settleTimer);
      window.clearTimeout(unmountTimer);
    };
  }, [onSettled]);

  const handleStageAnimationEnd = (e: AnimationEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    if (!settledRef.current) {
      settledRef.current = true;
      onSettled();
    }
    setVisible(false);
  };

  if (!visible) return null;

  return (
    <div
      aria-hidden="true"
      onAnimationEnd={handleStageAnimationEnd}
      className="crt-boot-stage pointer-events-auto fixed inset-0 z-50 overflow-hidden"
    >
      {/* Parting obsidian shutters */}
      <div className="crt-shutter-top pointer-events-none absolute top-0 right-0 left-0 h-1/2 bg-[#08060F]" />
      <div className="crt-shutter-bottom pointer-events-none absolute right-0 bottom-0 left-0 h-1/2 bg-[#08060F]" />

      {/* Restrained violet bloom wash (peak opacity 0.18) */}
      <div
        className="crt-boot-wash pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse at center, rgba(168, 85, 247, 0.88) 0%, rgba(168, 85, 247, 0.34) 44%, rgba(8, 6, 15, 0) 76%)',
        }}
      />

      {/* Initial phosphor ignition dot (0-18%) */}
      <div className="crt-boot-dot pointer-events-none absolute top-1/2 left-1/2 h-2 w-2 rounded-full bg-[#F5ECFF]" />

      {/* Razor-thin 2px horizontal phosphor scanline */}
      <div className="crt-boot-line pointer-events-none absolute top-1/2 right-0 left-0 -mt-[1px] h-[2px] bg-[#F5ECFF]" />
    </div>
  );
}
