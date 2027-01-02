import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import type { ShutterState } from './CrtBoot';
import { TerminalSim, type TerminalStage as SimStage } from './TerminalSim';
import type { CrtHardwareBridge } from './TerminalCrt3D';

const LazyTerminalCrt3D = lazy(() => import('./TerminalCrt3D'));

function detectWebGLSupport(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return false;
  }
  try {
    const canvas = document.createElement('canvas');
    const gl =
      canvas.getContext('webgl2') ||
      canvas.getContext('webgl') ||
      canvas.getContext('experimental-webgl');
    return Boolean(gl);
  } catch {
    return false;
  }
}

function FlatCrtChassis({
  screenHostEl,
  loadingLabel,
}: {
  screenHostEl: HTMLDivElement;
  loadingLabel?: string;
}) {
  const slotRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const slot = slotRef.current;
    if (!slot) return;
    screenHostEl.style.width = '100%';
    screenHostEl.style.height = '100%';
    screenHostEl.style.borderRadius = '12px';
    screenHostEl.style.overflow = 'hidden';
    screenHostEl.style.pointerEvents = 'auto';
    screenHostEl.style.transform = '';
    screenHostEl.style.position = '';
    slot.appendChild(screenHostEl);
    return () => {
      if (screenHostEl.parentNode === slot) {
        slot.removeChild(screenHostEl);
      }
    };
  }, [screenHostEl]);

  return (
    <div className="zd-crt-flat-chassis mx-auto w-full max-w-[920px] p-3.5 sm:p-5">
      <div className="zd-crt-flat-recess relative p-2 sm:p-3">
        {/* Persistent TerminalSim screen mount */}
        <div
          ref={slotRef}
          className="relative min-h-[460px] w-full overflow-hidden rounded-[12px] sm:min-h-[510px]"
        />
        {/* Subtle convex glass highlight + edge vignette overlay (pointer-events none) */}
        <div
          aria-hidden="true"
          className="zd-crt-flat-glass pointer-events-none absolute inset-2 rounded-[12px] sm:inset-3"
        />
      </div>

      {/* Tactile lower hardware chin matching the 3D VT100 chassis */}
      <div className="mt-3 flex items-center justify-between px-2 font-mono text-[11px] text-[#96AD9E]/80">
        <div className="flex items-center gap-2.5">
          <span
            aria-hidden="true"
            className="inline-block h-2.5 w-1 bg-[#4ADE80]/75"
          />
          <span translate="no" className="tracking-widest text-[#EBF4EE]/70">
            ZERO DAY // OPS-84
          </span>
        </div>
        <div className="flex items-center gap-3">
          {loadingLabel && (
            <span className="text-[#4ADE80]/80">{loadingLabel}</span>
          )}
          <span className="flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="h-2 w-2 rounded-full bg-[#4ADE80]"
              style={{
                boxShadow:
                  '0 0 calc(8px * var(--glow)) rgba(74, 222, 128, 0.9)',
              }}
            />
            <span className="text-[10px] tracking-wider uppercase">PWR</span>
          </span>
        </div>
      </div>
    </div>
  );
}

/**
 * Orchestrates the 3D vintage CRT mainframe terminal and its lightweight Flat CRT fallback.
 * Mounts ONE persistent TerminalSim instance via React portal and fires the one-shot
 * CrtScreenShutter reveal inside the monitor once scrolled near viewport center.
 */
export function TerminalStage({
  shutterReplayKey = 0,
}: {
  shutterReplayKey?: number;
} = {}) {
  const [screenHostEl] = useState<HTMLDivElement>(() => {
    const el = document.createElement('div');
    el.className = 'h-full w-full';
    return el;
  });

  const [isDesktopViewport, setIsDesktopViewport] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return (
      window.matchMedia('(min-width: 768px)').matches &&
      window.matchMedia('(pointer: fine)').matches
    );
  });
  const [webglAvailable, setWebglAvailable] = useState<boolean>(() =>
    detectWebGLSupport(),
  );
  const [userPrefers3D, setUserPrefers3D] = useState<boolean>(true);
  const [shutterState, setShutterState] = useState<ShutterState>('armed');

  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<SimStage>('start');
  const inputFocusedRef = useRef<boolean>(false);
  const bridgeRef = useRef<CrtHardwareBridge | null>(null);
  const triggeredRef = useRef<boolean>(false);

  useEffect(() => {
    if (shutterReplayKey === 0) return;
    triggeredRef.current = true;
    setShutterState('playing');
    bridgeRef.current?.pulse(0.42);
  }, [shutterReplayKey]);

  useEffect(() => {
    const widthMq = window.matchMedia('(min-width: 768px)');
    const pointerMq = window.matchMedia('(pointer: fine)');
    const sync = () => {
      setIsDesktopViewport(widthMq.matches && pointerMq.matches);
    };
    sync();
    widthMq.addEventListener('change', sync);
    pointerMq.addEventListener('change', sync);
    return () => {
      widthMq.removeEventListener('change', sync);
      pointerMq.removeEventListener('change', sync);
    };
  }, []);

  // One-shot CRT shutter ignition when terminal scrolls into roughly the center of viewport
  useEffect(() => {
    const el = wrapperRef.current;
    if (!el || triggeredRef.current) return;

    const triggerOnce = () => {
      if (triggeredRef.current) return;
      triggeredRef.current = true;
      setShutterState('playing');
      bridgeRef.current?.pulse(0.42);
      io.disconnect();
      window.removeEventListener('scroll', checkCenterFallback);
      window.removeEventListener('resize', checkCenterFallback);
    };

    const checkCenterFallback = () => {
      if (triggeredRef.current) return;
      const rect = el.getBoundingClientRect();
      if (rect.height <= 0) return;
      const vh = window.innerHeight || document.documentElement.clientHeight;
      const center = vh * 0.5;
      const visibleTop = Math.max(0, rect.top);
      const visibleBottom = Math.min(vh, rect.bottom);
      const visibleRatio = Math.max(0, visibleBottom - visibleTop) / rect.height;

      // Handles short viewports (< 640px) and anchor jumps (#terminal)
      if ((rect.top <= center && rect.bottom >= center) || visibleRatio >= 0.55) {
        triggerOnce();
      }
    };

    const io = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        if (entry.isIntersecting && entry.intersectionRatio >= 0.35) {
          triggerOnce();
        }
      },
      {
        rootMargin: '-22% 0px -22% 0px',
        threshold: [0.35, 0.55],
      },
    );
    io.observe(el);

    window.addEventListener('scroll', checkCenterFallback, { passive: true });
    window.addEventListener('resize', checkCenterFallback, { passive: true });
    checkCenterFallback();

    return () => {
      io.disconnect();
      window.removeEventListener('scroll', checkCenterFallback);
      window.removeEventListener('resize', checkCenterFallback);
    };
  }, []);

  const handleShutterOpened = useCallback(() => {
    setShutterState('done');
    bridgeRef.current?.pulse(0.68);
  }, []);

  const handleStageChange = useCallback((next: SimStage) => {
    stageRef.current = next;
  }, []);

  const handleInputFocusChange = useCallback((focused: boolean) => {
    inputFocusedRef.current = focused;
  }, []);

  const handleActivityPulse = useCallback((intensity: number) => {
    bridgeRef.current?.pulse(intensity);
  }, []);

  const handleKeyPress = useCallback((code: string) => {
    bridgeRef.current?.dipKey(code);
  }, []);

  const handleWebGLFailure = useCallback(() => {
    setWebglAvailable(false);
  }, []);

  const canUse3D = isDesktopViewport && webglAvailable;
  const show3D = canUse3D && userPrefers3D;

  return (
    <div ref={wrapperRef} className="relative z-[31] space-y-4">
      {show3D ? (
        <Suspense
          fallback={
            <FlatCrtChassis
              screenHostEl={screenHostEl}
              loadingLabel="Initializing 3D CRT…"
            />
          }
        >
          <LazyTerminalCrt3D
            screenHostEl={screenHostEl}
            stageRef={stageRef}
            inputFocusedRef={inputFocusedRef}
            bridgeRef={bridgeRef}
            onWebGLFailure={handleWebGLFailure}
          />
        </Suspense>
      ) : (
        <FlatCrtChassis screenHostEl={screenHostEl} />
      )}

      {/* Quiet desktop mode switch & subtle interaction hint */}
      {canUse3D && (
        <div className="mx-auto flex max-w-[920px] flex-wrap items-center justify-between gap-3 px-1 font-mono text-xs text-[#96AD9E]">
          <span>
            {show3D
              ? 'Move cursor to tilt 3D terminal · auto-stabilizes while typing or breaching'
              : 'Flat CRT mode active · zero WebGL overhead'}
          </span>
          <button
            type="button"
            data-interactive="true"
            onClick={() => setUserPrefers3D((v) => !v)}
            className="zd-btn-ghost inline-flex min-h-[36px] cursor-pointer items-center px-3 text-xs text-[#EBF4EE]"
          >
            {show3D ? '[ Flat view ]' : '[ 3D view ]'}
          </button>
        </div>
      )}

      {/* Single persistent TerminalSim instance portaled into active 3D or Flat screen slot */}
      {createPortal(
        <TerminalSim
          embedded
          shutterState={shutterState}
          shutterReplayKey={shutterReplayKey}
          onShutterOpened={handleShutterOpened}
          onStageChange={handleStageChange}
          onInputFocusChange={handleInputFocusChange}
          onActivityPulse={handleActivityPulse}
          onKeyPress={handleKeyPress}
        />,
        screenHostEl,
      )}
    </div>
  );
}
