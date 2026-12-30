import { useEffect, useRef, type MutableRefObject, type RefObject } from 'react';
import * as THREE from 'three';
import {
  CSS3DObject,
  CSS3DRenderer,
} from 'three/examples/jsm/renderers/CSS3DRenderer.js';
import type { TerminalStage } from './TerminalSim';
import {
  buildCrtTerminalRig,
  CRT_SCREEN_CENTER_Y,
  CRT_SCREEN_HEIGHT,
  CRT_SCREEN_WIDTH,
  CRT_SCREEN_Z,
} from '../three/crtChassis';
import { buildCrtGlassDome } from '../three/crtGlassShader';
import { prefersReducedMotion } from '../utils/scramble';

export interface CrtHardwareBridge {
  pulse: (intensity: number) => void;
  dipKey: (code: string) => void;
}

export interface TerminalCrt3DProps {
  screenHostEl: HTMLDivElement;
  stageRef: RefObject<TerminalStage>;
  inputFocusedRef: RefObject<boolean>;
  bridgeRef: MutableRefObject<CrtHardwareBridge | null>;
  onWebGLFailure: () => void;
}

const CAMERA_FOV = 34;
const DEG2RAD = Math.PI / 180;

// Visual bounding extent of the full VT100 terminal + keyboard + ±9deg yaw clearance
const RIG_FIT_WIDTH = 1040;
const RIG_FIT_HEIGHT = 860;
const RIG_TARGET_Y = 38;

/**
 * Computes camera Z distance so the full 3D CRT chassis + keyboard fits cleanly
 * inside the viewport width & height without horizontal clipping on 768px-1440px+,
 * while sitting near 1:1 CSS pixel scale on >= 1100px desktops.
 */
function computeCameraDistance(viewW: number, viewH: number): number {
  const aspect = Math.max(0.5, viewW / Math.max(1, viewH));
  const vFovRad = CAMERA_FOV * DEG2RAD;
  const tanHalfV = Math.tan(vFovRad / 2);
  const tanHalfH = tanHalfV * aspect;

  // Distance needed to fit full rig height and full rig width (with keyboard front at z=+290)
  const distForH = RIG_FIT_HEIGHT / (2 * tanHalfV) + 190;
  const distForW = RIG_FIT_WIDTH / (2 * tanHalfH) + 210;
  return Math.max(distForH, distForW, 1320);
}

/**
 * Lazy-loaded lightweight Three.js 3D vintage CRT terminal stage.
 * Stacks a transparent WebGLRenderer (pointer-events: none) over a 1:1-scaled
 * CSS3DRenderer so the live interactive TerminalSim DOM shines through the
 * depth-tested bezel aperture behind a convex 3D glass dome.
 */
export default function TerminalCrt3D({
  screenHostEl,
  stageRef,
  inputFocusedRef,
  bridgeRef,
  onWebGLFailure,
}: TerminalCrt3DProps) {
  const stageContainerRef = useRef<HTMLDivElement | null>(null);
  const cssLayerRef = useRef<HTMLDivElement | null>(null);
  const glLayerRef = useRef<HTMLDivElement | null>(null);
  const onFailureRef = useRef(onWebGLFailure);
  onFailureRef.current = onWebGLFailure;

  useEffect(() => {
    const container = stageContainerRef.current;
    const cssHost = cssLayerRef.current;
    const glHost = glLayerRef.current;
    if (!container || !cssHost || !glHost) return;

    // 1. Create WebGLRenderer safely (automatic fallback if unavailable)
    let glRenderer: THREE.WebGLRenderer;
    try {
      glRenderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'default',
        premultipliedAlpha: true,
      });
    } catch {
      onFailureRef.current();
      return;
    }

    glRenderer.shadowMap.enabled = false;
    glRenderer.setClearColor(0x000000, 0);
    glRenderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    glRenderer.toneMapping = THREE.ACESFilmicToneMapping;
    glRenderer.toneMappingExposure = 1.12;

    const glCanvas = glRenderer.domElement;
    glCanvas.style.position = 'absolute';
    glCanvas.style.inset = '0';
    glCanvas.style.width = '100%';
    glCanvas.style.height = '100%';
    glCanvas.style.pointerEvents = 'none';
    glCanvas.setAttribute('aria-hidden', 'true');
    glHost.appendChild(glCanvas);

    // 2. Create CSS3DRenderer behind the WebGL canvas (1:1 CSS pixel scale)
    const cssRenderer = new CSS3DRenderer();
    const cssDom = cssRenderer.domElement;
    cssDom.style.position = 'absolute';
    cssDom.style.inset = '0';
    cssDom.style.width = '100%';
    cssDom.style.height = '100%';
    cssDom.style.pointerEvents = 'none';
    cssDom.style.overflow = 'hidden';
    cssHost.appendChild(cssDom);

    // 3. Build WebGL & CSS3D scenes sharing the exact same camera & root transform
    const glScene = new THREE.Scene();
    const cssScene = new THREE.Scene();

    const camera = new THREE.PerspectiveCamera(CAMERA_FOV, 16 / 10, 80, 4800);
    camera.position.set(0, RIG_TARGET_Y + 34, 1520);
    camera.lookAt(0, RIG_TARGET_Y, 0);

    // Lightweight 3-point + dual-edge rim studio lighting (zero shadow maps)
    const hemiLight = new THREE.HemisphereLight(0xe4f2e8, 0x0e1a12, 1.15);
    glScene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xf3faf5, 1.75);
    keyLight.position.set(-560, 740, 880);
    glScene.add(keyLight);

    const rightRimLight = new THREE.DirectionalLight(0x9be2b6, 1.15);
    rightRimLight.position.set(820, 340, -280);
    glScene.add(rightRimLight);

    const leftRimLight = new THREE.DirectionalLight(0x88cba2, 0.95);
    leftRimLight.position.set(-820, 280, -220);
    glScene.add(leftRimLight);

    const fillLight = new THREE.DirectionalLight(0xb2c8ba, 0.52);
    fillLight.position.set(360, -200, 680);
    glScene.add(fillLight);

    // 4. Procedural 3D CRT terminal chassis + convex 3D glass dome
    const rig = buildCrtTerminalRig();
    const glassDome = buildCrtGlassDome(
      CRT_SCREEN_WIDTH - 4,
      CRT_SCREEN_HEIGHT - 4,
      26,
    );
    glassDome.mesh.position.set(0, CRT_SCREEN_CENTER_Y, CRT_SCREEN_Z + 2);
    rig.rootGroup.add(glassDome.mesh);
    glScene.add(rig.rootGroup);

    // 5. Mount the single persistent TerminalSim portal host into CSS3DObject at 1:1 scale
    const prevHostStyle = {
      width: screenHostEl.style.width,
      height: screenHostEl.style.height,
      borderRadius: screenHostEl.style.borderRadius,
      overflow: screenHostEl.style.overflow,
      pointerEvents: screenHostEl.style.pointerEvents,
    };
    screenHostEl.style.width = `${CRT_SCREEN_WIDTH}px`;
    screenHostEl.style.height = `${CRT_SCREEN_HEIGHT}px`;
    screenHostEl.style.borderRadius = '24px';
    screenHostEl.style.overflow = 'hidden';
    screenHostEl.style.pointerEvents = 'auto';

    const cssRootGroup = new THREE.Group();
    const cssScreenObj = new CSS3DObject(screenHostEl);
    cssScreenObj.position.copy(rig.screenCenter);
    cssScreenObj.scale.set(1, 1, 1);
    cssRootGroup.add(cssScreenObj);
    cssScene.add(cssRootGroup);

    // 6. Measure stage exclusively via ResizeObserver (never getBoundingClientRect inside rAF)
    let stageWidth = Math.max(320, container.clientWidth);
    let stageHeight = Math.max(320, container.clientHeight);
    let stageRectCache = container.getBoundingClientRect();

    const applySize = (w: number, h: number) => {
      stageWidth = Math.max(320, w);
      stageHeight = Math.max(320, h);
      camera.aspect = stageWidth / stageHeight;
      camera.position.z = computeCameraDistance(stageWidth, stageHeight);
      camera.position.y = RIG_TARGET_Y + 34;
      camera.lookAt(0, RIG_TARGET_Y, 0);
      camera.updateProjectionMatrix();

      glRenderer.setSize(stageWidth, stageHeight, false);
      cssRenderer.setSize(stageWidth, stageHeight);
    };
    applySize(stageWidth, stageHeight);

    const ro = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      applySize(entry.contentRect.width, entry.contentRect.height);
      stageRectCache = container.getBoundingClientRect();
    });
    ro.observe(container);

    // Keep cached rect fresh on scroll/resize for pointer normalization without reading layout in rAF
    const refreshRect = () => {
      stageRectCache = container.getBoundingClientRect();
    };
    window.addEventListener('scroll', refreshRect, { passive: true });
    window.addEventListener('resize', refreshRect, { passive: true });

    // 7. Pointer tracking (cursor right -> rotate right; cursor up -> tilt up)
    let targetNormX = 0;
    let targetNormY = 0;
    let currentRotY = 0;
    let currentRotX = 0;
    let pulseEnergy = 0;

    const handlePointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const rect = stageRectCache;
      if (rect.width <= 0 || rect.height <= 0) return;
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
      targetNormX = Math.max(-1, Math.min(1, nx));
      targetNormY = Math.max(-1, Math.min(1, ny));
    };

    const handlePointerLeave = () => {
      targetNormX = 0;
      targetNormY = 0;
    };

    container.addEventListener('pointermove', handlePointerMove, { passive: true });
    container.addEventListener('pointerleave', handlePointerLeave, { passive: true });

    // Expose zero-re-render imperative bridge for TerminalSim hardware reactions
    bridgeRef.current = {
      pulse: (intensity: number) => {
        pulseEnergy = Math.min(1.15, Math.max(pulseEnergy, intensity));
      },
      dipKey: (code: string) => {
        rig.triggerKeyDip(code);
      },
    };

    // 8. Handle WebGL context loss gracefully by falling back to Flat CRT mode
    const handleContextLost = (e: Event) => {
      e.preventDefault();
      onFailureRef.current();
    };
    glCanvas.addEventListener('webglcontextlost', handleContextLost, false);

    // 9. Lifecycle guards: IntersectionObserver + visibilitychange + reduced motion
    let isVisible = true;
    let isTabHidden = document.hidden;
    let rafId = 0;
    let lastTime = performance.now();

    const startLoop = () => {
      if (rafId !== 0 || !isVisible || isTabHidden) return;
      lastTime = performance.now();
      rafId = requestAnimationFrame(tick);
    };

    const stopLoop = () => {
      if (rafId !== 0) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const tick = (now: number) => {
      rafId = 0;
      if (!isVisible || isTabHidden) return;

      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const reduced = prefersReducedMotion();
      const stage = stageRef.current;
      const inputFocused = inputFocusedRef.current;

      // Gameplay comfort mode:
      // - Normal hover: ±11 deg yaw, ±5.2 deg pitch
      // - Focused input: ±2.5 deg yaw, ±1.5 deg pitch
      // - Active Timing Lock: smoothly centers near 0 deg (±1 deg max)
      let maxYawDeg = 11.0;
      let maxPitchDeg = 5.2;
      if (reduced) {
        maxYawDeg = 0;
        maxPitchDeg = 0;
      } else if (stage === 'timing') {
        maxYawDeg = 1.0;
        maxPitchDeg = 0.6;
      } else if (inputFocused) {
        maxYawDeg = 2.5;
        maxPitchDeg = 1.5;
      }

      // Cursor right (+targetNormX) -> positive Y rotation (turns right cleanly)
      // Cursor up (-targetNormY) -> slight negative X rotation (tilts upward)
      const desiredRotY = targetNormX * maxYawDeg * DEG2RAD;
      const desiredRotX = targetNormY * maxPitchDeg * DEG2RAD;

      const damp = 1 - Math.exp(-6.5 * dt);
      currentRotY += (desiredRotY - currentRotY) * damp;
      currentRotX += (desiredRotX - currentRotX) * damp;

      rig.rootGroup.rotation.y = currentRotY;
      rig.rootGroup.rotation.x = currentRotX;
      cssRootGroup.rotation.y = currentRotY;
      cssRootGroup.rotation.x = currentRotX;

      // Decay hardware phosphor bounce pulse
      if (pulseEnergy > 0.001) {
        pulseEnergy *= Math.exp(-4.2 * dt);
        if (pulseEnergy < 0.003) pulseEnergy = 0;
      }

      // Update green inner-bezel phosphor bounce light + power LED glow
      const idleHum = reduced ? 0 : Math.sin(now * 0.0032) * 0.08;
      rig.bounceLight.intensity = 2.6 + idleHum + pulseEnergy * 2.2;
      rig.ledMaterial.color.setHex(pulseEnergy > 0.35 ? 0xecfff2 : 0x4ade80);

      // Update 3D keycap spring depression
      rig.updateKeyDips(dt);

      // Update convex CRT glass dome shader uniforms
      glassDome.uniforms.uTime.value = now * 0.001;
      glassDome.uniforms.uPulse.value = pulseEnergy;
      glassDome.uniforms.uReducedMotion.value = reduced ? 1 : 0;

      // Render both synchronized layers
      cssRenderer.render(cssScene, camera);
      glRenderer.render(glScene, camera);

      rafId = requestAnimationFrame(tick);
    };

    const io = new IntersectionObserver(
      (entries) => {
        isVisible = entries[0]?.isIntersecting ?? false;
        if (isVisible && !isTabHidden) {
          refreshRect();
          startLoop();
        } else {
          stopLoop();
        }
      },
      { rootMargin: '120px' },
    );
    io.observe(container);

    const handleVisibilityChange = () => {
      isTabHidden = document.hidden;
      if (isTabHidden) {
        stopLoop();
      } else if (isVisible) {
        startLoop();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    // Initial synchronous frame + loop start
    cssRenderer.render(cssScene, camera);
    glRenderer.render(glScene, camera);
    startLoop();

    return () => {
      stopLoop();
      bridgeRef.current = null;

      io.disconnect();
      ro.disconnect();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('scroll', refreshRect);
      window.removeEventListener('resize', refreshRect);
      container.removeEventListener('pointermove', handlePointerMove);
      container.removeEventListener('pointerleave', handlePointerLeave);
      glCanvas.removeEventListener('webglcontextlost', handleContextLost);

      // Detach persistent screenHostEl cleanly before removing CSS3DRenderer DOM
      cssRootGroup.remove(cssScreenObj);
      if (screenHostEl.parentNode) {
        screenHostEl.parentNode.removeChild(screenHostEl);
      }
      screenHostEl.style.width = prevHostStyle.width;
      screenHostEl.style.height = prevHostStyle.height;
      screenHostEl.style.borderRadius = prevHostStyle.borderRadius;
      screenHostEl.style.overflow = prevHostStyle.overflow;
      screenHostEl.style.pointerEvents = prevHostStyle.pointerEvents;
      screenHostEl.style.transform = '';
      screenHostEl.style.position = '';

      glassDome.dispose();
      rig.dispose();
      glRenderer.dispose();

      if (glCanvas.parentNode === glHost) {
        glHost.removeChild(glCanvas);
      }
      if (cssDom.parentNode === cssHost) {
        cssHost.removeChild(cssDom);
      }
    };
  }, [bridgeRef, inputFocusedRef, screenHostEl, stageRef]);

  return (
    <div
      ref={stageContainerRef}
      className="relative mx-auto h-[620px] w-full max-w-[1140px] sm:h-[670px] lg:h-[740px]"
    >
      {/* Layer 1: 1:1 CSS3DRenderer hosting the live interactive TerminalSim DOM */}
      <div ref={cssLayerRef} className="absolute inset-0 z-10" />
      {/* Layer 2: Transparent WebGLRenderer (pointer-events: none) with depth-tested bezel & convex glass */}
      <div
        ref={glLayerRef}
        className="pointer-events-none absolute inset-0 z-20"
      />
    </div>
  );
}
