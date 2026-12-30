import { useEffect, useRef } from 'react';
import { prefersReducedMotion } from '../utils/scramble';

const INTERACTIVE_SELECTOR =
  'a, button, input, select, textarea, [data-interactive="true"], [role="button"]';

/**
 * Tactical Reticle [ ┼ ] — fine-pointer desktop only, native OS cursor stays visible.
 * GPU-composited DOM/SVG updated solely via transform: translate3d() rotate() scale().
 * Physics: damped spring inertia + overshoot, velocity squeeze, and one-shot 45° hover lock.
 */
export function TacticalReticle() {
  const outerRef = useRef<HTMLDivElement | null>(null);
  const innerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const finePointer = window.matchMedia('(pointer: fine)').matches;
    if (!finePointer || prefersReducedMotion()) return;

    const outer = outerRef.current;
    const inner = innerRef.current;
    if (!outer || !inner) return;

    let active = false;
    let rafId = 0;
    let lastTime = 0;

    // Target cursor state
    let tx = -120;
    let ty = -120;
    let hovered = false;

    // Spring-driven reticle state
    let rx = -120;
    let ry = -120;
    let vx = 0;
    let vy = 0;

    let scale = 1;
    let scaleVel = 0;

    let rot = 0;
    let rotVel = 0;

    // Cursor speed estimator for velocity squeeze
    let prevPointerX = -120;
    let prevPointerY = -120;
    let pointerSpeed = 0;

    const startLoop = () => {
      if (rafId || document.hidden) return;
      lastTime = performance.now();
      rafId = requestAnimationFrame(tick);
    };

    const tick = (now: number) => {
      rafId = 0;
      if (document.hidden) return;

      const dt = Math.min((now - lastTime) / 1000, 0.032);
      lastTime = now;

      // Underdamped position spring -> natural lag + crisp overshoot on stop
      const posK = 220;
      const posC = 19.5;
      const ax = (tx - rx) * posK - vx * posC;
      const ay = (ty - ry) * posK - vy * posC;
      vx += ax * dt;
      vy += ay * dt;
      rx += vx * dt;
      ry += vy * dt;

      // Decay instantaneous pointer speed smoothly
      pointerSpeed *= Math.exp(-14 * dt);

      // Combine velocity squeeze + tight hover lock squeeze
      const springSpeed = Math.hypot(vx, vy);
      const combinedSpeed = Math.max(pointerSpeed, springSpeed);
      const velocitySqueeze = Math.min(combinedSpeed / 2600, 0.28);
      const targetScale = hovered ? 0.72 : Math.max(0.72, 1 - velocitySqueeze);

      // Scale spring
      const scaleK = 280;
      const scaleC = 24;
      scaleVel += ((targetScale - scale) * scaleK - scaleVel * scaleC) * dt;
      scale += scaleVel * dt;

      // One-shot 45° diamond lock rotation on interactive hover (no idle spin)
      const targetRot = hovered ? 45 : 0;
      const rotK = 320;
      const rotC = 25;
      rotVel += ((targetRot - rot) * rotK - rotVel * rotC) * dt;
      rot += rotVel * dt;

      outer.style.transform = `translate3d(${rx.toFixed(2)}px, ${ry.toFixed(2)}px, 0)`;
      inner.style.transform = `rotate(${rot.toFixed(2)}deg) scale(${scale.toFixed(3)})`;

      const settled =
        Math.abs(tx - rx) < 0.08 &&
        Math.abs(ty - ry) < 0.08 &&
        Math.abs(vx) < 0.2 &&
        Math.abs(vy) < 0.2 &&
        Math.abs(targetRot - rot) < 0.08 &&
        Math.abs(rotVel) < 0.2 &&
        Math.abs(targetScale - scale) < 0.002 &&
        pointerSpeed < 4;

      if (!settled && active) {
        rafId = requestAnimationFrame(tick);
      }
    };

    const setHoverState = (isHovering: boolean) => {
      if (hovered === isHovering) return;
      hovered = isHovering;
      inner.dataset.locked = isHovering ? 'true' : 'false';
      startLoop();
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;

      const x = e.clientX;
      const y = e.clientY;

      if (!active) {
        active = true;
        rx = x;
        ry = y;
        prevPointerX = x;
        prevPointerY = y;
        outer.style.opacity = '1';
      } else {
        const moveDist = Math.hypot(x - prevPointerX, y - prevPointerY);
        pointerSpeed = Math.min(2800, pointerSpeed * 0.45 + moveDist * 55);
        prevPointerX = x;
        prevPointerY = y;
      }

      tx = x;
      ty = y;

      const el = e.target instanceof Element ? e.target.closest(INTERACTIVE_SELECTOR) : null;
      setHoverState(Boolean(el));
      startLoop();
    };

    const handlePointerLeave = () => {
      active = false;
      outer.style.opacity = '0';
      setHoverState(false);
    };

    const handleVisibility = () => {
      if (document.hidden && rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    document.addEventListener('pointerleave', handlePointerLeave);
    window.addEventListener('blur', handlePointerLeave);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', handlePointerMove);
      document.removeEventListener('pointerleave', handlePointerLeave);
      window.removeEventListener('blur', handlePointerLeave);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  return (
    <div
      ref={outerRef}
      aria-hidden="true"
      className="pointer-events-none fixed top-0 left-0 z-40 hidden opacity-0 transition-opacity duration-150 [@media(pointer:fine)]:block"
      style={{ willChange: 'transform, opacity' }}
    >
      <div
        ref={innerRef}
        data-locked="false"
        className="group -ml-5 -mt-5 h-10 w-10 origin-center text-[#C084FC] transition-colors duration-150 data-[locked=true]:text-[#F5ECFF]"
        style={{
          willChange: 'transform',
          filter:
            'drop-shadow(0 0 calc(6px * var(--glow)) rgba(168, 85, 247, 0.8))',
        }}
      >
        <svg
          viewBox="0 0 40 40"
          fill="none"
          className="h-full w-full"
          aria-hidden="true"
        >
          {/* Left bracket [ */}
          <path
            d="M12 7H6V33H12"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="square"
          />
          {/* Right bracket ] */}
          <path
            d="M28 7H34V33H28"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="square"
          />
          {/* Subtle split center reticle ┼ leaving center clear for OS cursor */}
          <path
            d="M20 12V16.5M20 23.5V28M12 20H16.5M23.5 20H28"
            stroke="#F5ECFF"
            strokeWidth="1.35"
            strokeLinecap="square"
            strokeOpacity="0.88"
          />
        </svg>
      </div>
    </div>
  );
}
