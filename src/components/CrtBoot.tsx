import { useEffect, useState } from 'react';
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

  useEffect(() => {
    const reduced = prefersReducedMotion();
    const settleDelay = reduced ? 480 : 880;
    const unmountDelay = reduced ? 650 : 1080;

    const settleTimer = window.setTimeout(() => {
      onSettled();
    }, settleDelay);

    const unmountTimer = window.setTimeout(() => {
      setVisible(false);
    }, unmountDelay);

    return () => {
      window.clearTimeout(settleTimer);
      window.clearTimeout(unmountTimer);
    };
  }, [onSettled]);

  if (!visible) return null;

  return (
    <div
      aria-hidden="true"
      className="crt-boot-veil fixed inset-0 z-50 overflow-hidden bg-[#08060F]"
    >
      {/* Initial phosphor ignition dot (0–180ms) */}
      <div className="crt-boot-dot pointer-events-none absolute top-1/2 left-1/2 h-2.5 w-2.5 rounded-full bg-[#F5ECFF]" />

      {/* Horizontal beam -> vertical expansion (150–850ms) */}
      <div
        className="crt-boot-beam pointer-events-none absolute inset-0"
        style={{
          background:
            'linear-gradient(180deg, rgba(168,85,247,0.34) 0%, rgba(245,236,255,0.92) 50%, rgba(168,85,247,0.34) 100%)',
        }}
      />

      {/* Soft electric-violet bloom wash settling into the hero */}
      <div
        className="crt-boot-wash pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse at center, rgba(245,236,255,0.45) 0%, rgba(168,85,247,0.28) 42%, rgba(8,6,15,0) 76%)',
        }}
      />
    </div>
  );
}
