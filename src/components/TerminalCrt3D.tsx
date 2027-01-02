import {
  useEffect,
  useRef,
  useState,
  type MutableRefObject,
  type RefObject,
} from 'react';
import * as THREE from 'three';
import {
  CSS3DObject,
  CSS3DRenderer,
} from 'three/examples/jsm/renderers/CSS3DRenderer.js';
import type { TerminalStage } from './TerminalSim';
import {
  CRT_SCREEN_CENTER_Y,
  CRT_SCREEN_HEIGHT,
  CRT_SCREEN_PITCH_RAD,
  CRT_SCREEN_WIDTH,
  CRT_SCREEN_Z,
  loadCrtTerminalRig,
  type CrtTerminalRig,
} from '../three/crtChassis';
import { buildCrtGlassDome } from '../three/crtGlassShader';
import { createStudioEnvironment } from '../three/crtStudioEnv';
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

const CAMERA_FOV = 33;
const DEG2RAD = Math.PI / 180;

// Perspective-balanced fit between top bezel lip (+435, z=74) and front keyboard lip (-376, z=348)
const RIG_FIT_WIDTH = 1140;
const RIG_FIT_HEIGHT = 1010;
const RIG_TARGET_Y = -20;
const CAMERA_ELEVATION_OFFSET = 160;

/**
 * Computes responsive camera Z distance so the full 3D CRT mainframe + keyboard
 * fits cleanly without horizontal or bottom clipping across 360px mobile, tablets,
 * and 1440px+ desktop viewports while keeping CSS3D 1:1 aligned with WebGL.
 */
function computeCameraDistance(viewW: number, viewH: number): number {
  const aspect = Math.max(0.45, viewW / Math.max(1, viewH));
  const vFovRad = CAMERA_FOV * DEG2RAD;
  const tanHalfV = Math.tan(vFovRad / 2);
  const tanHalfH = tanHalfV * aspect;

  const isCompact = viewW < 640;
  const fitW = isCompact ? 1050 : RIG_FIT_WIDTH;
  const fitH = isCompact ? 960 : RIG_FIT_HEIGHT;
  const padW = isCompact ? 175 : 235;
  const padH = isCompact ? 175 : 215;

  const distForH = fitH / (2 * tanHalfV) + padH;
  const distForW = fitW / (2 * tanHalfH) + padW;
  return Math.max(distForH, distForW, 1480);
}

/**
 * Lazy-loaded lightweight Three.js 3D vintage CRT terminal stage.
 * Renders the Blender-sculpted, Cycles-AO-baked mainframe chassis (.glb) +
 * PBR studio softbox IBL + 1-draw-call sculpted labeled keyboard + convex 3D
 * glass dome in a transparent WebGLRenderer stacked over a 1:1 CSS3DRenderer
 * hosting the live interactive TerminalSim DOM.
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
  const [rigReady, setRigReady] = useState(false);

  useEffect(() => {
    const container = stageContainerRef.current;
    const cssHost = cssLayerRef.current;
    const glHost = glLayerRef.current;
    if (!container || !cssHost || !glHost) return;

    const abortController = new AbortController();
    let disposed = false;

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
    glRenderer.toneMappingExposure = 0.94;

    const glCanvas = glRenderer.domElement;
    glCanvas.style.position = 'absolute';
    glCanvas.style.inset = '0';
    glCanvas.style.width = '100%';
    glCanvas.style.height = '100%';
    glCanvas.style.pointerEvents = 'none';
    glCanvas.setAttribute('aria-hidden', 'true');
    glHost.appendChild(glCanvas);

    // 2. Create CSS3DRenderer behind the WebGL canvas (strict 1:1 CSS pixel scale)
    const cssRenderer = new CSS3DRenderer();
    const cssDom = cssRenderer.domElement;
    cssDom.style.position = 'absolute';
    cssDom.style.inset = '0';
    cssDom.style.width = '100%';
    cssDom.style.height = '100%';
    cssDom.style.pointerEvents = 'none';
    cssDom.style.overflow = 'hidden';
    cssHost.appendChild(cssDom);

    // 3. Build WebGL & CSS3D scenes with custom dark-studio softbox IBL
    const glScene = new THREE.Scene();
    const cssScene = new THREE.Scene();
    const studioEnv = createStudioEnvironment(glRenderer);
    glScene.environment = studioEnv;

    const camera = new THREE.PerspectiveCamera(CAMERA_FOV, 16 / 10, 80, 5200);
    camera.position.set(0, RIG_TARGET_Y + CAMERA_ELEVATION_OFFSET, 1540);
    camera.lookAt(0, RIG_TARGET_Y, 0);

    // Balanced studio rim lighting paired with PMREM IBL (zero shadow maps)
    const keyLight = new THREE.DirectionalLight(0xeef7f1, 1.45);
    keyLight.position.set(-620, 780, 840);
    glScene.add(keyLight);

    const leftRimLight = new THREE.DirectionalLight(0xbbe8cc, 1.1);
    leftRimLight.position.set(-900, 360, -240);
    glScene.add(leftRimLight);

    const rightRimLight = new THREE.DirectionalLight(0xa3d4b5, 0.85);
    rightRimLight.position.set(860, 300, -280);
    glScene.add(rightRimLight);

    const fillLight = new THREE.DirectionalLight(0xa3b8ab, 0.48);
    fillLight.position.set(340, -140, 740);
    glScene.add(fillLight);

    // 4. Mount single persistent TerminalSim portal host into CSS3DObject at 1:1 scale
    const prevHostStyle = {
      width: screenHostEl.style.width,
      height: screenHostEl.style.height,
      borderRadius: screenHostEl.style.borderRadius,
      overflow: screenHostEl.style.overflow,
      pointerEvents: screenHostEl.style.pointerEvents,
    };
    screenHostEl.style.width = `${CRT_SCREEN_WIDTH}px`;
    screenHostEl.style.height = `${CRT_SCREEN_HEIGHT}px`;
    screenHostEl.style.borderRadius = '28px';
    screenHostEl.style.overflow = 'hidden';
    screenHostEl.style.pointerEvents = 'auto';

    const cssRootGroup = new THREE.Group();
    const cssScreenObj = new CSS3DObject(screenHostEl);
    cssScreenObj.position.set(0, CRT_SCREEN_CENTER_Y, CRT_SCREEN_Z);
    cssScreenObj.rotation.x = CRT_SCREEN_PITCH_RAD;
    cssScreenObj.scale.set(1, 1, 1);
    cssRootGroup.add(cssScreenObj);
    cssScene.add(cssRootGroup);

    // 5. Measure stage exclusively via ResizeObserver (never getBoundingClientRect inside rAF)
    let stageWidth = Math.max(320, container.clientWidth);
    let stageHeight = Math.max(320, container.clientHeight);
    let stageRectCache = container.getBoundingClientRect();

    const applySize = (w: number, h: number) => {
      stageWidth = Math.max(320, w);
      stageHeight = Math.max(320, h);
      camera.aspect = stageWidth / stageHeight;
      camera.position.z = computeCameraDistance(stageWidth, stageHeight);
      camera.position.y = RIG_TARGET_Y + CAMERA_ELEVATION_OFFSET;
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

    const refreshRect = () => {
      stageRectCache = container.getBoundingClientRect();
    };
    window.addEventListener('scroll', refreshRect, { passive: true });
    window.addEventListener('resize', refreshRect, { passive: true });

    // 6. Pointer tracking (cursor right -> rotates right; cursor up -> tilts up)
    let pointerActive = false;
    let targetNormX = 0;
    let targetNormY = 0;
    // Gentle resting 3D studio presence (-3.2 deg yaw) so bulky rear depth reads even before hover
    const REST_YAW_RAD = -3.2 * DEG2RAD;
    let currentRotY = prefersReducedMotion() ? 0 : REST_YAW_RAD;
    let currentRotX = 0;
    let pulseEnergy = 0;

    const handlePointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const rect = stageRectCache;
      if (rect.width <= 0 || rect.height <= 0) return;
      pointerActive = true;
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
      targetNormX = Math.max(-1, Math.min(1, nx));
      targetNormY = Math.max(-1, Math.min(1, ny));
    };

    const handlePointerLeave = () => {
      pointerActive = false;
      targetNormX = 0;
      targetNormY = 0;
    };

    container.addEventListener('pointermove', handlePointerMove, { passive: true });
    container.addEventListener('pointerleave', handlePointerLeave, { passive: true });

    // 7. Handle WebGL context loss gracefully
    const handleContextLost = (e: Event) => {
      e.preventDefault();
      onFailureRef.current();
    };
    glCanvas.addEventListener('webglcontextlost', handleContextLost, false);

    // 8. Load Blender-sculpted GLB rig + mount bulging convex 3D glass dome
    let rig: CrtTerminalRig | null = null;
    const glassDome = buildCrtGlassDome(
      CRT_SCREEN_WIDTH - 4,
      CRT_SCREEN_HEIGHT - 4,
      22,
    );
    glassDome.mesh.position.set(0, CRT_SCREEN_CENTER_Y, CRT_SCREEN_Z + 2);
    glassDome.mesh.rotation.x = CRT_SCREEN_PITCH_RAD;

    let isVisible = true;
    let isTabHidden = document.hidden;
    let rafId = 0;
    let lastTime = performance.now();

    const startLoop = () => {
      if (rafId !== 0 || !isVisible || isTabHidden || !rig || disposed) return;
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
      if (!isVisible || isTabHidden || !rig || disposed) return;

      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const reduced = prefersReducedMotion();
      const stage = stageRef.current;
      const inputFocused = inputFocusedRef.current;

      // Gameplay comfort mode:
      // - Normal hover: ±16 deg yaw, ±5.8 deg pitch
      // - Focused input: ±2.5 deg yaw, ±1.5 deg pitch
      // - Active terminal game: smoothly centers near 0 deg (±0.8 deg max)
      let desiredRotY = 0;
      let desiredRotX = 0;
      if (reduced) {
        desiredRotY = 0;
        desiredRotX = 0;
      } else if (stage === 'game') {
        desiredRotY = pointerActive ? targetNormX * 0.8 * DEG2RAD : 0;
        desiredRotX = pointerActive ? targetNormY * 0.5 * DEG2RAD : 0;
      } else if (inputFocused) {
        desiredRotY = pointerActive ? targetNormX * 2.5 * DEG2RAD : 0;
        desiredRotX = pointerActive ? targetNormY * 1.5 * DEG2RAD : 0;
      } else if (pointerActive) {
        desiredRotY = targetNormX * 16.0 * DEG2RAD;
        desiredRotX = targetNormY * 5.8 * DEG2RAD;
      } else {
        desiredRotY = REST_YAW_RAD;
        desiredRotX = 0;
      }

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

      // Reactive emerald inner-bezel bounce light + power LED jewel glow
      const idleHum = reduced ? 0 : Math.sin(now * 0.0032) * 0.12;
      rig.bounceLight.intensity = 4.0 + idleHum + pulseEnergy * 2.8;
      for (const ledMat of rig.ledMaterials) {
        ledMat.emissiveIntensity = 2.2 + pulseEnergy * 2.4;
        ledMat.color.setHex(pulseEnergy > 0.35 ? 0xecfff2 : 0x4ade80);
      }

      // Smooth physical keycap spring depression on typing
      rig.updateKeyDips(dt);

      // Convex 3D CRT glass dome uniforms
      glassDome.uniforms.uTime.value = now * 0.001;
      glassDome.uniforms.uPulse.value = pulseEnergy;
      glassDome.uniforms.uReducedMotion.value = reduced ? 1 : 0;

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
      { rootMargin: '0px' },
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

    loadCrtTerminalRig(abortController.signal)
      .then((loadedRig) => {
        if (disposed) {
          loadedRig.dispose();
          return;
        }
        rig = loadedRig;
        rig.rootGroup.add(glassDome.mesh);
        rig.rootGroup.rotation.y = currentRotY;
        cssRootGroup.rotation.y = currentRotY;
        glScene.add(rig.rootGroup);

        bridgeRef.current = {
          pulse: (intensity: number) => {
            pulseEnergy = Math.min(1.15, Math.max(pulseEnergy, intensity));
          },
          dipKey: (code: string) => {
            rig?.triggerKeyDip(code);
          },
        };

        // First synchronous frame + reveal smoothly
        cssRenderer.render(cssScene, camera);
        glRenderer.render(glScene, camera);
        setRigReady(true);
        startLoop();
      })
      .catch((err) => {
        if (disposed || (err instanceof DOMException && err.name === 'AbortError')) {
          return;
        }
        onFailureRef.current();
      });

    return () => {
      disposed = true;
      abortController.abort();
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
      rig?.dispose();
      studioEnv.dispose();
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
      className={`relative mx-auto h-[410px] w-full max-w-[1140px] transition-opacity duration-300 sm:h-[580px] md:h-[660px] lg:h-[760px] ${
        rigReady ? 'opacity-100' : 'opacity-0'
      }`}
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
