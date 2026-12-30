import { useEffect, useRef, useState, type AnimationEvent } from 'react';
import { prefersReducedMotion } from '../utils/scramble';

interface CrtBootProps {
  onSettled: () => void;
}

/**
 * Non-skippable CRT Power-On sequence (~1.06s, GPU-only transform + opacity).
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
      {/* Layer 0: Horizontal scanline phosphor flash masked strictly between parting shutters */}
      <div className="crt-boot-raster pointer-events-none absolute inset-0 z-0" />

      {/* Layer 1 (behind dark shutters): 44px violet ionization trails visible only inside the open aperture */}
      <div className="crt-shutter-top pointer-events-none absolute top-0 right-0 left-0 z-10 h-1/2">
        <div
          className="crt-shutter-edge absolute top-full right-0 left-0 h-[44px]"
          style={{
            background:
              'linear-gradient(to bottom, rgba(168, 85, 247, 0.48) 0%, rgba(168, 85, 247, 0.14) 52%, rgba(168, 85, 247, 0) 100%)',
          }}
        />
      </div>
      <div className="crt-shutter-bottom pointer-events-none absolute right-0 bottom-0 left-0 z-10 h-1/2">
        <div
          className="crt-shutter-edge absolute right-0 bottom-full left-0 h-[44px]"
          style={{
            background:
              'linear-gradient(to top, rgba(168, 85, 247, 0.48) 0%, rgba(168, 85, 247, 0.14) 52%, rgba(168, 85, 247, 0) 100%)',
          }}
        />
      </div>

      {/* Layer 2: Parting dark obsidian veil masks */}
      <div className="crt-shutter-top pointer-events-none absolute top-0 right-0 left-0 z-20 h-1/2 bg-[#08060F]" />
      <div className="crt-shutter-bottom pointer-events-none absolute right-0 bottom-0 left-0 z-20 h-1/2 bg-[#08060F]" />

      {/* Layer 3: Crisp 2px #F5ECFF parting scan-edges locked 1:1 to each shutter rim */}
      <div className="crt-shutter-top pointer-events-none absolute top-0 right-0 left-0 z-30 h-1/2">
        <div className="crt-shutter-edge crt-shutter-edge-line absolute right-0 -bottom-[1px] left-0 h-[2px] bg-[#F5ECFF]" />
      </div>
      <div className="crt-shutter-bottom pointer-events-none absolute right-0 bottom-0 left-0 z-30 h-1/2">
        <div className="crt-shutter-edge crt-shutter-edge-line absolute -top-[1px] right-0 left-0 h-[2px] bg-[#F5ECFF]" />
      </div>

      {/* Layer 4: Initial phosphor ignition spark dot (0-150ms) and horizontal razor beam (150-430ms) */}
      <div className="crt-boot-dot pointer-events-none absolute top-1/2 left-1/2 z-40 h-2.5 w-2.5 rounded-full bg-[#F5ECFF]" />
      <div className="crt-boot-line pointer-events-none absolute top-1/2 right-0 left-0 z-40 -mt-[1px] h-[2px] bg-[#F5ECFF]" />
    </div>
  );
}
