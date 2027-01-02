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
import type { CrtHardwareBridge } from './TerminalCrt3D';
import { TerminalSim, type TerminalStage as SimStage } from './TerminalSim';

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

/**
 * Silent emergency fallback strictly while the 3D CRT chunk loads or if WebGL is
 * completely unsupported by the device/browser. Never exposed as a manual toggle.
 */
function FallbackCrtMount({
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
        <div
          ref={slotRef}
          className="relative min-h-[380px] w-full overflow-hidden rounded-[12px] sm:min-h-[510px]"
        />
        <div
          aria-hidden="true"
          className="zd-crt-flat-glass pointer-events-none absolute inset-2 rounded-[12px] sm:inset-3"
        />
      </div>
      {loadingLabel && (
        <div className="mt-3 px-2 text-right font-mono text-[11px] text-[#4ADE80]/80">
          {loadingLabel}
        </div>
      )}
    </div>
  );
}

/**
 * Orchestrates the 3D vintage CRT mainframe terminal across desktop, tablet, and mobile.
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

  const [webglAvailable, setWebglAvailable] = useState<boolean>(() =>
    detectWebGLSupport(),
  );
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

      if ((rect.top <= center && rect.bottom >= center) || visibleRatio >= 0.55) {
        triggerOnce();
      }
    };

    const io = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        if (entry.isIntersecting && entry.intersectionRatio >= 0.3) {
          triggerOnce();
        }
      },
      {
        rootMargin: '-18% 0px -18% 0px',
        threshold: [0.3, 0.55],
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

  return (
    <div ref={wrapperRef} className="relative z-[31]">
      {webglAvailable ? (
        <Suspense
          fallback={
            <FallbackCrtMount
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
        <FallbackCrtMount screenHostEl={screenHostEl} />
      )}

      {/* Single persistent TerminalSim instance portaled into active 3D screen slot */}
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
