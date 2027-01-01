import { useEffect, useRef, type AnimationEvent } from 'react';
import { prefersReducedMotion } from '../utils/scramble';

export type ShutterState = 'armed' | 'playing' | 'done';

interface CrtScreenShutterProps {
  shutterState: ShutterState;
  onOpened: () => void;
}

/**
 * Terminal-scoped CRT Power-On shutter (~1.06s, GPU-only transform + opacity).
 * Stays dark inside the CRT bezel until the terminal scrolls near the viewport
 * center, then parts two scan-edge shutters to reveal the blinking start prompt.
 */
export function CrtScreenShutter({
  shutterState,
  onOpened,
}: CrtScreenShutterProps) {
  const firedRef = useRef(false);
  const onOpenedRef = useRef(onOpened);
  onOpenedRef.current = onOpened;

  useEffect(() => {
    if (shutterState !== 'playing') return;
    firedRef.current = false;

    const reduced = prefersReducedMotion();
    const fallbackDelay = reduced ? 600 : 1140;

    const fallbackTimer = window.setTimeout(() => {
      if (!firedRef.current) {
        firedRef.current = true;
        onOpenedRef.current();
      }
    }, fallbackDelay);

    return () => {
      window.clearTimeout(fallbackTimer);
    };
  }, [shutterState]);

  const handleStageAnimationEnd = (e: AnimationEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    if (!firedRef.current) {
      firedRef.current = true;
      onOpenedRef.current();
    }
  };

  if (shutterState === 'done') return null;

  if (shutterState === 'armed') {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center bg-[#030805]"
      >
        <span className="h-1.5 w-1.5 rounded-full bg-[#4ADE80]/35" />
      </div>
    );
  }

  return (
    <div
      aria-hidden="true"
      onAnimationEnd={handleStageAnimationEnd}
      className="crt-boot-stage pointer-events-auto absolute inset-0 z-40 overflow-hidden"
    >
      {/* Layer 0: Horizontal scanline phosphor flash masked strictly between parting shutters */}
      <div className="crt-boot-raster pointer-events-none absolute inset-0 z-0" />

      {/* Layer 1 (behind dark shutters): 44px green ionization trails visible only inside the open aperture */}
      <div className="crt-shutter-top pointer-events-none absolute top-0 right-0 left-0 z-10 h-1/2">
        <div
          className="crt-shutter-edge absolute top-full right-0 left-0 h-[44px]"
          style={{
            background:
              'linear-gradient(to bottom, rgba(34, 197, 94, 0.48) 0%, rgba(34, 197, 94, 0.14) 52%, rgba(34, 197, 94, 0) 100%)',
          }}
        />
      </div>
      <div className="crt-shutter-bottom pointer-events-none absolute right-0 bottom-0 left-0 z-10 h-1/2">
        <div
          className="crt-shutter-edge absolute right-0 bottom-full left-0 h-[44px]"
          style={{
            background:
              'linear-gradient(to top, rgba(34, 197, 94, 0.48) 0%, rgba(34, 197, 94, 0.14) 52%, rgba(34, 197, 94, 0) 100%)',
          }}
        />
      </div>

      {/* Layer 2: Parting dark obsidian veil masks */}
      <div className="crt-shutter-top pointer-events-none absolute top-0 right-0 left-0 z-20 h-1/2 bg-[#030805]" />
      <div className="crt-shutter-bottom pointer-events-none absolute right-0 bottom-0 left-0 z-20 h-1/2 bg-[#030805]" />

      {/* Layer 3: Crisp 2px #ECFFF2 parting scan-edges locked 1:1 to each shutter rim */}
      <div className="crt-shutter-top pointer-events-none absolute top-0 right-0 left-0 z-30 h-1/2">
        <div className="crt-shutter-edge crt-shutter-edge-line absolute right-0 -bottom-[1px] left-0 h-[2px] bg-[#ECFFF2]" />
      </div>
      <div className="crt-shutter-bottom pointer-events-none absolute right-0 bottom-0 left-0 z-30 h-1/2">
        <div className="crt-shutter-edge crt-shutter-edge-line absolute -top-[1px] right-0 left-0 h-[2px] bg-[#ECFFF2]" />
      </div>

      {/* Layer 4: Initial phosphor ignition spark dot (0-150ms) and horizontal razor beam (150-430ms) */}
      <div className="crt-boot-dot pointer-events-none absolute top-1/2 left-1/2 z-40 h-2.5 w-2.5 rounded-full bg-[#ECFFF2]" />
      <div className="crt-boot-line pointer-events-none absolute top-1/2 right-0 left-0 z-40 -mt-[1px] h-[2px] bg-[#ECFFF2]" />
    </div>
  );
}
