import { useEffect, useRef } from 'react';
import { prefersReducedMotion } from '../utils/scramble';

const INTERACTIVE_SELECTOR =
  'a, button:not(:disabled), [data-interactive="true"]:not(:disabled), [role="button"]:not([aria-disabled="true"])';

interface SpringParams {
  alpha: number;
  omegaD: number;
  omegaSq: number;
}

/**
 * Exact continuous-time underdamped spring parameters matching the 60Hz recurrence:
 *   v = (v + (target - x) * k) * damp;  x += v;
 * Guarantees identical chase, overshoot, and snap across 60Hz, 120Hz, and 144Hz monitors.
 */
function createSpring60(k: number, damp: number): SpringParams {
  const alpha = -0.5 * Math.log(damp);
  const cosWd = (1 + damp * (1 - k)) / (2 * Math.sqrt(damp));
  const omegaD = Math.acos(Math.max(-1, Math.min(1, cosWd)));
  return {
    alpha,
    omegaD,
    omegaSq: alpha * alpha + omegaD * omegaD,
  };
}

function stepSpring(
  x: number,
  v: number,
  target: number,
  dt60: number,
  p: SpringParams,
): [number, number] {
  const e0 = x - target;
  const decay = Math.exp(-p.alpha * dt60);
  const theta = p.omegaD * dt60;
  const cosT = Math.cos(theta);
  const sinT = Math.sin(theta);

  const nextE = decay * (e0 * cosT + ((v + p.alpha * e0) / p.omegaD) * sinT);
  const nextV =
    decay * (v * cosT - ((p.alpha * v + p.omegaSq * e0) / p.omegaD) * sinT);

  return [target + nextE, nextV];
}

/**
 * Exact continuous-time underdamped spring specified directly by damping ratio
 * zeta (0 < zeta < 1) and natural frequency omegaN (rad per 60Hz frame).
 */
function createZetaSpring(zeta: number, omegaN: number): SpringParams {
  return {
    alpha: zeta * omegaN,
    omegaD: omegaN * Math.sqrt(1 - zeta * zeta),
    omegaSq: omegaN * omegaN,
  };
}

// Position keeps responsive inertia with subtle controlled overshoot (~6%).
// Angle and hover squeeze perform ONE silky calibration overshoot-and-relax
// with negligible second rebound (no multi-bounce jitter).
const POS_SPRING = createSpring60(0.14, 0.60);
const ANGLE_SPRING = createZetaSpring(0.66, 0.38); // ~2.7 deg single kiss past 45 deg
const HOVER_IN_SPRING = createZetaSpring(0.52, 0.33); // ~0.8px over-squeeze, relaxes smoothly to 13.5px
const HOVER_OUT_SPRING = createZetaSpring(0.72, 0.36); // soft crisp release back to 19px

/**
 * Tactical Reticle — fine-pointer desktop only, native OS cursor stays visible.
 * Four crisp corner L-brackets translate independently around a constant-size
 * razor-sharp 6x6 center +, driven by dt-normalized spring physics, velocity
 * squeeze, and a one-shot calibrated 45deg diamond lock on interactive elements.
 */
export function TacticalReticle() {
  const outerRef = useRef<HTMLDivElement | null>(null);
  const rotRef = useRef<HTMLDivElement | null>(null);
  const tlRef = useRef<HTMLDivElement | null>(null);
  const trRef = useRef<HTMLDivElement | null>(null);
  const brRef = useRef<HTMLDivElement | null>(null);
  const blRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const finePointer = window.matchMedia('(pointer: fine)').matches;
    if (!finePointer || prefersReducedMotion()) return;

    const outer = outerRef.current;
    const rotEl = rotRef.current;
    const tl = tlRef.current;
    const tr = trRef.current;
    const br = brRef.current;
    const bl = blRef.current;
    if (!outer || !rotEl || !tl || !tr || !br || !bl) return;

    let active = false;
    let rafId = 0;
    let recheckRaf = 0;
    let trailingRecheckTimer = 0;
    let lastTime = 0;

    // Target cursor state
    let tx = -120;
    let ty = -120;
    let lastClientX = -120;
    let lastClientY = -120;
    let hovered = false;

    // Spring-driven state (velocities are in units per 60Hz frame)
    let rx = -120;
    let ry = -120;
    let rvx = 0;
    let rvy = 0;

    let angle = 0;
    let angleVel = 0;

    let hoverFactor = 0;
    let hoverVel = 0;

    const applyTransforms = (x: number, y: number, deg: number, s: number) => {
      const sp = s.toFixed(2);
      const sn = (-s).toFixed(2);
      outer.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0)`;
      rotEl.style.transform = `rotate(${deg.toFixed(2)}deg)`;
      tl.style.transform = `translate3d(${sn}px, ${sn}px, 0)`;
      tr.style.transform = `translate3d(${sp}px, ${sn}px, 0)`;
      br.style.transform = `translate3d(${sp}px, ${sp}px, 0)`;
      bl.style.transform = `translate3d(${sn}px, ${sp}px, 0)`;
    };

    const startLoop = () => {
      if (rafId || document.hidden) return;
      lastTime = performance.now();
      rafId = requestAnimationFrame(tick);
    };

    const tick = (now: number) => {
      rafId = 0;
      if (document.hidden) return;

      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      const dt60 = Math.max(dt * 60, 0.001);

      [rx, rvx] = stepSpring(rx, rvx, tx, dt60, POS_SPRING);
      [ry, rvy] = stepSpring(ry, rvy, ty, dt60, POS_SPRING);

      const targetAngle = hovered ? 45 : 0;
      [angle, angleVel] = stepSpring(
        angle,
        angleVel,
        targetAngle,
        dt60,
        ANGLE_SPRING,
      );

      const targetHover = hovered ? 1 : 0;
      const hoverSpring = hovered ? HOVER_IN_SPRING : HOVER_OUT_SPRING;
      [hoverFactor, hoverVel] = stepSpring(
        hoverFactor,
        hoverVel,
        targetHover,
        dt60,
        hoverSpring,
      );

      // Smoothly yield velocity squeeze as magnetic hover lock engages so
      // position settling never pumps the locked brackets up and down.
      const springSpeedPerFrame = Math.hypot(rvx, rvy);
      const freeWeight = Math.max(0, 1 - hoverFactor);
      const velSqueeze =
        Math.min(5.5, springSpeedPerFrame * 0.18) * freeWeight * freeWeight;
      const s = Math.max(10.5, 19 - velSqueeze - hoverFactor * 5.5);

      const settled =
        Math.abs(tx - rx) < 0.06 &&
        Math.abs(ty - ry) < 0.06 &&
        Math.abs(rvx) < 0.04 &&
        Math.abs(rvy) < 0.04 &&
        Math.abs(targetAngle - angle) < 0.05 &&
        Math.abs(angleVel) < 0.04 &&
        Math.abs(targetHover - hoverFactor) < 0.002 &&
        Math.abs(hoverVel) < 0.004;

      if (settled) {
        rx = tx;
        ry = ty;
        rvx = 0;
        rvy = 0;
        angle = targetAngle;
        angleVel = 0;
        hoverFactor = targetHover;
        hoverVel = 0;
        const finalS = Math.max(10.5, 19 - hoverFactor * 5.5);
        applyTransforms(rx, ry, angle, finalS);
        return;
      }

      applyTransforms(rx, ry, angle, s);

      if (active) {
        rafId = requestAnimationFrame(tick);
      }
    };

    const setHoverState = (isHovering: boolean) => {
      if (hovered === isHovering) return;
      hovered = isHovering;
      rotEl.dataset.locked = isHovering ? 'true' : 'false';
      startLoop();
    };

    const recheckHover = () => {
      recheckRaf = 0;
      if (!active || document.hidden) return;
      const hit = document.elementFromPoint(lastClientX, lastClientY);
      const el = hit ? hit.closest(INTERACTIVE_SELECTOR) : null;
      setHoverState(Boolean(el));
    };

    const scheduleRecheck = () => {
      if (!active || document.hidden) return;
      if (!recheckRaf) {
        recheckRaf = requestAnimationFrame(recheckHover);
      }
      if (trailingRecheckTimer) {
        window.clearTimeout(trailingRecheckTimer);
      }
      trailingRecheckTimer = window.setTimeout(() => {
        trailingRecheckTimer = 0;
        recheckHover();
      }, 120);
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;

      const x = e.clientX;
      const y = e.clientY;
      lastClientX = x;
      lastClientY = y;

      const el =
        e.target instanceof Element ? e.target.closest(INTERACTIVE_SELECTOR) : null;
      const isHovering = Boolean(el);

      if (!active) {
        active = true;
        rx = x;
        ry = y;
        rvx = 0;
        rvy = 0;
        hovered = isHovering;
        angle = isHovering ? 45 : 0;
        angleVel = 0;
        hoverFactor = isHovering ? 1 : 0;
        hoverVel = 0;
        rotEl.dataset.locked = isHovering ? 'true' : 'false';
        applyTransforms(rx, ry, angle, Math.max(10.5, 19 - hoverFactor * 5.5));
        outer.style.opacity = '1';
      } else {
        setHoverState(isHovering);
      }

      tx = x;
      ty = y;
      startLoop();
    };

    const handlePointerLeave = () => {
      active = false;
      rvx = 0;
      rvy = 0;
      angleVel = 0;
      hoverVel = 0;
      outer.style.opacity = '0';
      if (hovered) {
        hovered = false;
        rotEl.dataset.locked = 'false';
      }
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const handleVisibility = () => {
      if (document.hidden) {
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
        if (recheckRaf) {
          cancelAnimationFrame(recheckRaf);
          recheckRaf = 0;
        }
        if (trailingRecheckTimer) {
          window.clearTimeout(trailingRecheckTimer);
          trailingRecheckTimer = 0;
        }
      }
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('scroll', scheduleRecheck, { passive: true, capture: true });
    window.addEventListener('wheel', scheduleRecheck, { passive: true });
    window.addEventListener('pointerdown', scheduleRecheck, { passive: true });
    window.addEventListener('pointerup', scheduleRecheck, { passive: true });
    window.addEventListener('click', scheduleRecheck, { passive: true });
    document.addEventListener('pointerleave', handlePointerLeave);
    window.addEventListener('blur', handlePointerLeave);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      if (recheckRaf) cancelAnimationFrame(recheckRaf);
      if (trailingRecheckTimer) window.clearTimeout(trailingRecheckTimer);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('scroll', scheduleRecheck, { capture: true });
      window.removeEventListener('wheel', scheduleRecheck);
      window.removeEventListener('pointerdown', scheduleRecheck);
      window.removeEventListener('pointerup', scheduleRecheck);
      window.removeEventListener('click', scheduleRecheck);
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
        ref={rotRef}
        data-locked="false"
        className="group relative h-0 w-0 text-[#4ADE80] transition-colors duration-150 data-[locked=true]:text-[#ECFFF2]"
        style={{ willChange: 'transform' }}
      >
        {/* Top-left viewfinder corner bracket */}
        <div
          ref={tlRef}
          className="absolute top-0 left-0"
          style={{ willChange: 'transform' }}
        >
          <svg
            width="18"
            height="18"
            viewBox="-6 -6 18 18"
            fill="none"
            className="-mt-[6px] -ml-[6px] block overflow-visible"
            aria-hidden="true"
          >
            <path
              d="M0 6V0H6"
              stroke="rgba(34, 197, 94, 0.24)"
              strokeWidth="7"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="opacity-70 transition-opacity duration-150 group-data-[locked=true]:opacity-100"
            />
            <path
              d="M0 6V0H6"
              stroke="rgba(34, 197, 94, 0.45)"
              strokeWidth="3.6"
              strokeLinecap="square"
              strokeLinejoin="miter"
              className="opacity-80 transition-opacity duration-150 group-data-[locked=true]:opacity-100"
            />
            <path
              d="M0 6V0H6"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeLinecap="square"
              strokeLinejoin="miter"
            />
          </svg>
        </div>

        {/* Top-right viewfinder corner bracket */}
        <div
          ref={trRef}
          className="absolute top-0 left-0"
          style={{ willChange: 'transform' }}
        >
          <svg
            width="18"
            height="18"
            viewBox="-12 -6 18 18"
            fill="none"
            className="-mt-[6px] -ml-[12px] block overflow-visible"
            aria-hidden="true"
          >
            <path
              d="M-6 0H0V6"
              stroke="rgba(34, 197, 94, 0.24)"
              strokeWidth="7"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="opacity-70 transition-opacity duration-150 group-data-[locked=true]:opacity-100"
            />
            <path
              d="M-6 0H0V6"
              stroke="rgba(34, 197, 94, 0.45)"
              strokeWidth="3.6"
              strokeLinecap="square"
              strokeLinejoin="miter"
              className="opacity-80 transition-opacity duration-150 group-data-[locked=true]:opacity-100"
            />
            <path
              d="M-6 0H0V6"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeLinecap="square"
              strokeLinejoin="miter"
            />
          </svg>
        </div>

        {/* Bottom-right viewfinder corner bracket */}
        <div
          ref={brRef}
          className="absolute top-0 left-0"
          style={{ willChange: 'transform' }}
        >
          <svg
            width="18"
            height="18"
            viewBox="-12 -12 18 18"
            fill="none"
            className="-mt-[12px] -ml-[12px] block overflow-visible"
            aria-hidden="true"
          >
            <path
              d="M0 -6V0H-6"
              stroke="rgba(34, 197, 94, 0.24)"
              strokeWidth="7"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="opacity-70 transition-opacity duration-150 group-data-[locked=true]:opacity-100"
            />
            <path
              d="M0 -6V0H-6"
              stroke="rgba(34, 197, 94, 0.45)"
              strokeWidth="3.6"
              strokeLinecap="square"
              strokeLinejoin="miter"
              className="opacity-80 transition-opacity duration-150 group-data-[locked=true]:opacity-100"
            />
            <path
              d="M0 -6V0H-6"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeLinecap="square"
              strokeLinejoin="miter"
            />
          </svg>
        </div>

        {/* Bottom-left viewfinder corner bracket */}
        <div
          ref={blRef}
          className="absolute top-0 left-0"
          style={{ willChange: 'transform' }}
        >
          <svg
            width="18"
            height="18"
            viewBox="-6 -12 18 18"
            fill="none"
            className="-mt-[12px] -ml-[6px] block overflow-visible"
            aria-hidden="true"
          >
            <path
              d="M6 0H0V-6"
              stroke="rgba(34, 197, 94, 0.24)"
              strokeWidth="7"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="opacity-70 transition-opacity duration-150 group-data-[locked=true]:opacity-100"
            />
            <path
              d="M6 0H0V-6"
              stroke="rgba(34, 197, 94, 0.45)"
              strokeWidth="3.6"
              strokeLinecap="square"
              strokeLinejoin="miter"
              className="opacity-80 transition-opacity duration-150 group-data-[locked=true]:opacity-100"
            />
            <path
              d="M6 0H0V-6"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeLinecap="square"
              strokeLinejoin="miter"
            />
          </svg>
        </div>

        {/* Constant-size razor-sharp 6x6 center + (never squished) */}
        <svg
          width="18"
          height="18"
          viewBox="-9 -9 18 18"
          fill="none"
          className="absolute top-0 left-0 -mt-[9px] -ml-[9px] block overflow-visible"
          aria-hidden="true"
        >
          <path
            d="M-3 0H3M0 -3V3"
            stroke="rgba(34, 197, 94, 0.26)"
            strokeWidth="5.8"
            strokeLinecap="round"
            className="opacity-75 transition-opacity duration-150 group-data-[locked=true]:opacity-100"
          />
          <path
            d="M-3 0H3M0 -3V3"
            stroke="rgba(34, 197, 94, 0.48)"
            strokeWidth="3.2"
            strokeLinecap="square"
            className="opacity-85 transition-opacity duration-150 group-data-[locked=true]:opacity-100"
          />
          <path
            d="M-3 0H3M0 -3V3"
            stroke="currentColor"
            strokeWidth="1.55"
            strokeLinecap="square"
          />
        </svg>
      </div>
    </div>
  );
}
