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
// Rotation and hover squeeze share matched silky springs so lock-in performs
// ONE smooth ~9.5% calibration inhale/exhale past target with negligible rebound.
const POS_SPRING = createSpring60(0.14, 0.60);
const LOCK_IN_SPRING = createZetaSpring(0.60, 0.28);
const LOCK_OUT_SPRING = createZetaSpring(0.72, 0.30);

const BASE_BRACKET_OFFSET = 19;
const HOVER_SQUEEZE_PX = 5.5;
const MIN_BRACKET_OFFSET = 10.5;

/**
 * Tactical Reticle — fine-pointer desktop only, native OS cursor stays visible.
 * Uses pure CSS DOM corner L-brackets and a 2-bar center + (zero nested
 * overflow-visible SVGs or path opacity transitions) to prevent Firefox/Zen
 * WebRender raster stutter during the smooth damped hover-lock overshoot.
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

      // Cap dt at 33ms so minor frame drops glide through overshoot instead of teleporting past it
      const dt = Math.min((now - lastTime) / 1000, 0.033);
      lastTime = now;
      const dt60 = Math.max(dt * 60, 0.001);

      [rx, rvx] = stepSpring(rx, rvx, tx, dt60, POS_SPRING);
      [ry, rvy] = stepSpring(ry, rvy, ty, dt60, POS_SPRING);

      const lockSpring = hovered ? LOCK_IN_SPRING : LOCK_OUT_SPRING;
      const targetAngle = hovered ? 45 : 0;
      [angle, angleVel] = stepSpring(
        angle,
        angleVel,
        targetAngle,
        dt60,
        lockSpring,
      );

      const targetHover = hovered ? 1 : 0;
      [hoverFactor, hoverVel] = stepSpring(
        hoverFactor,
        hoverVel,
        targetHover,
        dt60,
        lockSpring,
      );

      // Smoothstep falloff eliminates derivative kink right as hoverFactor passes 1.0 into overshoot
      const u = Math.min(1, Math.max(0, hoverFactor));
      const smoothFree = 1 - u * u * (3 - 2 * u);
      const springSpeedPerFrame = Math.hypot(rvx, rvy);
      const velSqueeze = Math.min(5.5, springSpeedPerFrame * 0.18) * smoothFree;
      const s = Math.max(
        MIN_BRACKET_OFFSET,
        BASE_BRACKET_OFFSET - velSqueeze - hoverFactor * HOVER_SQUEEZE_PX,
      );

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
        const finalS = Math.max(
          MIN_BRACKET_OFFSET,
          BASE_BRACKET_OFFSET - hoverFactor * HOVER_SQUEEZE_PX,
        );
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

    // Only hit-test via elementFromPoint during scroll/wheel (avoids synchronous flushes on clicks)
    const scheduleScrollRecheck = () => {
      if (!active || document.hidden || recheckRaf) return;
      recheckRaf = requestAnimationFrame(recheckHover);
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
        applyTransforms(
          rx,
          ry,
          angle,
          Math.max(
            MIN_BRACKET_OFFSET,
            BASE_BRACKET_OFFSET - hoverFactor * HOVER_SQUEEZE_PX,
          ),
        );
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
      }
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('scroll', scheduleScrollRecheck, {
      passive: true,
      capture: true,
    });
    window.addEventListener('wheel', scheduleScrollRecheck, { passive: true });
    document.addEventListener('pointerleave', handlePointerLeave);
    window.addEventListener('blur', handlePointerLeave);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      if (recheckRaf) cancelAnimationFrame(recheckRaf);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('scroll', scheduleScrollRecheck, {
        capture: true,
      });
      window.removeEventListener('wheel', scheduleScrollRecheck);
      document.removeEventListener('pointerleave', handlePointerLeave);
      window.removeEventListener('blur', handlePointerLeave);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  const legGlow =
    '0 0 calc(6px * var(--glow)) rgba(34, 197, 94, 0.72), 0 0 calc(12px * var(--glow)) rgba(34, 197, 94, 0.35)';
  const coreClass =
    'pointer-events-none absolute opacity-0 transition-opacity duration-150 group-data-[locked=true]:opacity-100 bg-[#ECFFF2]';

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
        className="group relative h-0 w-0"
      >
        {/* Top-left viewfinder corner bracket */}
        <div ref={tlRef} className="absolute top-0 left-0">
          <span
            className="absolute top-0 left-0 h-[1.75px] w-[7px] bg-[#4ADE80]"
            style={{ boxShadow: legGlow }}
          />
          <span
            className="absolute top-0 left-0 h-[7px] w-[1.75px] bg-[#4ADE80]"
            style={{ boxShadow: legGlow }}
          />
          <span className={`${coreClass} top-0 left-0 h-[1.75px] w-[7px]`} />
          <span className={`${coreClass} top-0 left-0 h-[7px] w-[1.75px]`} />
        </div>

        {/* Top-right viewfinder corner bracket */}
        <div ref={trRef} className="absolute top-0 left-0">
          <span
            className="absolute top-0 left-[-7px] h-[1.75px] w-[7px] bg-[#4ADE80]"
            style={{ boxShadow: legGlow }}
          />
          <span
            className="absolute top-0 left-[-1.75px] h-[7px] w-[1.75px] bg-[#4ADE80]"
            style={{ boxShadow: legGlow }}
          />
          <span className={`${coreClass} top-0 left-[-7px] h-[1.75px] w-[7px]`} />
          <span className={`${coreClass} top-0 left-[-1.75px] h-[7px] w-[1.75px]`} />
        </div>

        {/* Bottom-right viewfinder corner bracket */}
        <div ref={brRef} className="absolute top-0 left-0">
          <span
            className="absolute top-[-1.75px] left-[-7px] h-[1.75px] w-[7px] bg-[#4ADE80]"
            style={{ boxShadow: legGlow }}
          />
          <span
            className="absolute top-[-7px] left-[-1.75px] h-[7px] w-[1.75px] bg-[#4ADE80]"
            style={{ boxShadow: legGlow }}
          />
          <span className={`${coreClass} top-[-1.75px] left-[-7px] h-[1.75px] w-[7px]`} />
          <span className={`${coreClass} top-[-7px] left-[-1.75px] h-[7px] w-[1.75px]`} />
        </div>

        {/* Bottom-left viewfinder corner bracket */}
        <div ref={blRef} className="absolute top-0 left-0">
          <span
            className="absolute top-[-1.75px] left-0 h-[1.75px] w-[7px] bg-[#4ADE80]"
            style={{ boxShadow: legGlow }}
          />
          <span
            className="absolute top-[-7px] left-0 h-[7px] w-[1.75px] bg-[#4ADE80]"
            style={{ boxShadow: legGlow }}
          />
          <span className={`${coreClass} top-[-1.75px] left-0 h-[1.75px] w-[7px]`} />
          <span className={`${coreClass} top-[-7px] left-0 h-[7px] w-[1.75px]`} />
        </div>

        {/* Constant-size razor-sharp 7x7 center + (never squished) */}
        <div className="absolute top-0 left-0">
          <span
            className="absolute top-[-0.75px] left-[-3.5px] h-[1.5px] w-[7px] bg-[#4ADE80]"
            style={{ boxShadow: legGlow }}
          />
          <span
            className="absolute top-[-3.5px] left-[-0.75px] h-[7px] w-[1.5px] bg-[#4ADE80]"
            style={{ boxShadow: legGlow }}
          />
          <span className={`${coreClass} top-[-0.75px] left-[-3.5px] h-[1.5px] w-[7px]`} />
          <span className={`${coreClass} top-[-3.5px] left-[-0.75px] h-[7px] w-[1.5px]`} />
        </div>
      </div>
    </div>
  );
}
