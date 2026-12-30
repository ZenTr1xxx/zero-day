import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { createPlasticPbrMaps } from './crtStudioEnv';

export const CRT_SCREEN_WIDTH = 680;
export const CRT_SCREEN_HEIGHT = 510;
export const CRT_SCREEN_CENTER_Y = 108;
export const CRT_SCREEN_Z = 0;

const MODEL_SCALE = 1000; // Blender meters -> 1:1 Three.js CSS pixel world units
const KB_SLOPE_ANGLE = Math.atan2(324 - 278, 296 - 36); // ~10.03 deg forward tilt

export interface CrtTerminalRig {
  rootGroup: THREE.Group;
  screenCenter: THREE.Vector3;
  bounceLight: THREE.PointLight;
  ledMaterials: THREE.MeshStandardMaterial[];
  triggerKeyDip: (code: string) => void;
  updateKeyDips: (dt: number) => boolean;
  dispose: () => void;
}

type KeyTone = 'dark' | 'mid' | 'taupe';

interface KeyDef {
  x: number;
  y: number;
  z: number;
  w: number;
  d: number;
  h: number;
  tone: KeyTone;
  label: string;
  subLabel?: string;
  codes: string[];
}

function createRoundedRectShape(
  width: number,
  height: number,
  radius: number,
  cx = 0,
  cy = 0,
): THREE.Shape {
  const hw = width / 2;
  const hh = height / 2;
  const r = Math.min(radius, hw, hh);
  const shape = new THREE.Shape();
  shape.moveTo(cx - hw + r, cy - hh);
  shape.lineTo(cx + hw - r, cy - hh);
  shape.quadraticCurveTo(cx + hw, cy - hh, cx + hw, cy - hh + r);
  shape.lineTo(cx + hw, cy + hh - r);
  shape.quadraticCurveTo(cx + hw, cy + hh, cx + hw - r, cy + hh);
  shape.lineTo(cx - hw + r, cy + hh);
  shape.quadraticCurveTo(cx - hw, cy + hh, cx - hw, cy + hh - r);
  shape.lineTo(cx - hw, cy - hh + r);
  shape.quadraticCurveTo(cx - hw, cy - hh, cx - hw + r, cy - hh);
  return shape;
}

/**
 * Generates a crisp high-DPI brushed-dark hardware nameplate texture for the lower-left chin.
 */
function createNameplateTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Dark brushed anodized aluminum plate
    const grad = ctx.createLinearGradient(0, 0, 512, 128);
    grad.addColorStop(0, '#181d1a');
    grad.addColorStop(0.5, '#111513');
    grad.addColorStop(1, '#1a201d');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 128);

    // Subtle horizontal brushed-metal lines
    ctx.fillStyle = 'rgba(235, 244, 238, 0.03)';
    for (let y = 0; y < 128; y += 3) {
      ctx.fillRect(0, y, 512, 1);
    }

    // Engraved hairline frame
    ctx.strokeStyle = 'rgba(170, 195, 178, 0.28)';
    ctx.lineWidth = 3;
    ctx.strokeRect(8, 8, 496, 112);

    // Phosphor emerald accent pip
    ctx.fillStyle = '#4ADE80';
    ctx.fillRect(28, 34, 14, 60);

    // Crisp silkscreen typography
    ctx.fillStyle = 'rgba(230, 242, 234, 0.86)';
    ctx.font = '700 38px "JetBrains Mono", monospace';
    ctx.textBaseline = 'middle';
    ctx.fillText('ZERO DAY', 64, 52);

    ctx.fillStyle = 'rgba(150, 173, 158, 0.65)';
    ctx.font = '500 20px "JetBrains Mono", monospace';
    ctx.fillText('OPS-84 CRT TERMINAL', 66, 92);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = false;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates the exact 5-row 1980s DEC VT100 / IBM 3278 keyboard layout seated
 * flush inside the recessed switch-well of zeroday-crt.glb.
 */
function buildKeyboardLayout(): KeyDef[] {
  const keys: KeyDef[] = [];
  const pitch = 36.4;
  const rowZ = [99, 135.5, 172, 208.5, 245];

  const deckYAt = (z: number) => -278 - ((z - 36) / (296 - 36)) * (324 - 278);

  const addRow = (
    rowIndex: number,
    startX: number,
    items: Array<{
      u: number;
      tone: KeyTone;
      label: string;
      sub?: string;
      codes: string[];
    }>,
  ) => {
    const z = rowZ[rowIndex];
    const y = deckYAt(z) + 4.0;
    // Slight vintage stepped row sculpt profile (top & bottom rows slightly taller)
    const rowHeight = rowIndex === 0 ? 17.5 : rowIndex === 4 ? 15.5 : 16.0;
    let cursorX = startX;
    for (const item of items) {
      const w = item.u * pitch - 3.6;
      const d = 31.5;
      keys.push({
        x: cursorX + (item.u * pitch) / 2,
        y,
        z,
        w,
        d,
        h: rowHeight,
        tone: item.tone,
        label: item.label,
        subLabel: item.sub,
        codes: item.codes,
      });
      cursorX += item.u * pitch;
    }
  };

  // Main QWERTY well spans X = -408..+157 (15u * 36.4 = 546px, centered at -126 -> starts at -399)
  const mainX = -399;
  // Right nav + numpad cluster sits cleanly inside X = +179..+390 (5u * 36.4 = 182px -> starts at +192)
  const numX = 192;

  // Row 0: Esc + Numbers + Backspace | PF/Nav + Numpad top
  addRow(0, mainX, [
    { u: 1.0, tone: 'taupe', label: 'ESC', codes: ['Escape'] },
    { u: 1.0, tone: 'dark', label: '1', sub: '!', codes: ['Digit1'] },
    { u: 1.0, tone: 'dark', label: '2', sub: '@', codes: ['Digit2'] },
    { u: 1.0, tone: 'dark', label: '3', sub: '#', codes: ['Digit3'] },
    { u: 1.0, tone: 'dark', label: '4', sub: '$', codes: ['Digit4'] },
    { u: 1.0, tone: 'dark', label: '5', sub: '%', codes: ['Digit5'] },
    { u: 1.0, tone: 'dark', label: '6', sub: '^', codes: ['Digit6'] },
    { u: 1.0, tone: 'dark', label: '7', sub: '&', codes: ['Digit7'] },
    { u: 1.0, tone: 'dark', label: '8', sub: '*', codes: ['Digit8'] },
    { u: 1.0, tone: 'dark', label: '9', sub: '(', codes: ['Digit9'] },
    { u: 1.0, tone: 'dark', label: '0', sub: ')', codes: ['Digit0'] },
    { u: 1.0, tone: 'dark', label: '-', sub: '_', codes: ['Minus'] },
    { u: 1.0, tone: 'dark', label: '=', sub: '+', codes: ['Equal'] },
    { u: 2.0, tone: 'taupe', label: 'BKSP', codes: ['Backspace'] },
  ]);
  addRow(0, numX, [
    { u: 1.0, tone: 'taupe', label: 'PF1', codes: ['F1'] },
    { u: 1.0, tone: 'taupe', label: 'PF2', codes: ['F2', 'NumLock'] },
    { u: 1.0, tone: 'taupe', label: 'PF3', codes: ['F3', 'NumpadDivide'] },
    { u: 1.0, tone: 'taupe', label: 'PF4', codes: ['F4', 'NumpadMultiply'] },
    { u: 1.0, tone: 'mid', label: 'CLR', codes: ['NumpadSubtract'] },
  ]);

  // Row 1: Tab + QWERTY + Brackets | Nav + 7 8 9 -
  addRow(1, mainX, [
    { u: 1.4, tone: 'mid', label: 'TAB', codes: ['Tab'] },
    { u: 1.0, tone: 'dark', label: 'Q', codes: ['KeyQ'] },
    { u: 1.0, tone: 'dark', label: 'W', codes: ['KeyW'] },
    { u: 1.0, tone: 'dark', label: 'E', codes: ['KeyE'] },
    { u: 1.0, tone: 'dark', label: 'R', codes: ['KeyR'] },
    { u: 1.0, tone: 'dark', label: 'T', codes: ['KeyT'] },
    { u: 1.0, tone: 'dark', label: 'Y', codes: ['KeyY'] },
    { u: 1.0, tone: 'dark', label: 'U', codes: ['KeyU'] },
    { u: 1.0, tone: 'dark', label: 'I', codes: ['KeyI'] },
    { u: 1.0, tone: 'dark', label: 'O', codes: ['KeyO'] },
    { u: 1.0, tone: 'dark', label: 'P', codes: ['KeyP'] },
    { u: 1.0, tone: 'taupe', label: '[', codes: ['BracketLeft'] },
    { u: 1.0, tone: 'taupe', label: ']', codes: ['BracketRight'] },
    { u: 1.6, tone: 'taupe', label: '\\', codes: ['Backslash'] },
  ]);
  addRow(1, numX, [
    { u: 1.0, tone: 'mid', label: 'INS', codes: ['Insert'] },
    { u: 1.0, tone: 'dark', label: '7', codes: ['Numpad7'] },
    { u: 1.0, tone: 'dark', label: '8', codes: ['Numpad8'] },
    { u: 1.0, tone: 'dark', label: '9', codes: ['Numpad9'] },
    { u: 1.0, tone: 'mid', label: '+', codes: ['NumpadAdd'] },
  ]);

  // Row 2: Ctrl + ASDF + Return | Home + 4 5 6
  addRow(2, mainX, [
    { u: 1.75, tone: 'mid', label: 'CTRL', codes: ['CapsLock', 'ControlLeft'] },
    { u: 1.0, tone: 'dark', label: 'A', codes: ['KeyA'] },
    { u: 1.0, tone: 'dark', label: 'S', codes: ['KeyS'] },
    { u: 1.0, tone: 'dark', label: 'D', codes: ['KeyD'] },
    { u: 1.0, tone: 'dark', label: 'F', codes: ['KeyF'] },
    { u: 1.0, tone: 'dark', label: 'G', codes: ['KeyG'] },
    { u: 1.0, tone: 'dark', label: 'H', codes: ['KeyH'] },
    { u: 1.0, tone: 'dark', label: 'J', codes: ['KeyJ'] },
    { u: 1.0, tone: 'dark', label: 'K', codes: ['KeyK'] },
    { u: 1.0, tone: 'dark', label: 'L', codes: ['KeyL'] },
    { u: 1.0, tone: 'dark', label: ';', codes: ['Semicolon'] },
    { u: 1.0, tone: 'dark', label: "'", codes: ['Quote'] },
    { u: 2.25, tone: 'taupe', label: 'RETURN', codes: ['Enter'] },
  ]);
  addRow(2, numX, [
    { u: 1.0, tone: 'mid', label: 'DEL', codes: ['Delete'] },
    { u: 1.0, tone: 'dark', label: '4', codes: ['Numpad4'] },
    { u: 1.0, tone: 'dark', label: '5', codes: ['Numpad5'] },
    { u: 1.0, tone: 'dark', label: '6', codes: ['Numpad6'] },
    { u: 1.0, tone: 'mid', label: 'PGU', codes: ['PageUp'] },
  ]);

  // Row 3: Shift + ZXCV + Shift | Up + 1 2 3 + Ent
  addRow(3, mainX, [
    { u: 2.2, tone: 'taupe', label: 'SHIFT', codes: ['ShiftLeft'] },
    { u: 1.0, tone: 'dark', label: 'Z', codes: ['KeyZ'] },
    { u: 1.0, tone: 'dark', label: 'X', codes: ['KeyX'] },
    { u: 1.0, tone: 'dark', label: 'C', codes: ['KeyC'] },
    { u: 1.0, tone: 'dark', label: 'V', codes: ['KeyV'] },
    { u: 1.0, tone: 'dark', label: 'B', codes: ['KeyB'] },
    { u: 1.0, tone: 'dark', label: 'N', codes: ['KeyN'] },
    { u: 1.0, tone: 'dark', label: 'M', codes: ['KeyM'] },
    { u: 1.0, tone: 'dark', label: ',', codes: ['Comma'] },
    { u: 1.0, tone: 'dark', label: '.', codes: ['Period'] },
    { u: 1.0, tone: 'dark', label: '/', codes: ['Slash'] },
    { u: 2.8, tone: 'taupe', label: 'SHIFT', codes: ['ShiftRight'] },
  ]);
  addRow(3, numX, [
    { u: 1.0, tone: 'mid', label: '▲', codes: ['ArrowUp'] },
    { u: 1.0, tone: 'dark', label: '1', codes: ['Numpad1'] },
    { u: 1.0, tone: 'dark', label: '2', codes: ['Numpad2'] },
    { u: 1.0, tone: 'dark', label: '3', codes: ['Numpad3'] },
    { u: 1.0, tone: 'taupe', label: 'ENT', codes: ['NumpadEnter'] },
  ]);

  // Row 4: Modifiers + Spacebar | Arrows + 0 .
  addRow(4, mainX, [
    { u: 1.5, tone: 'mid', label: 'ALT', codes: ['AltLeft'] },
    { u: 1.5, tone: 'mid', label: 'SYS', codes: ['MetaLeft'] },
    { u: 7.0, tone: 'dark', label: '', codes: ['Space'] },
    { u: 1.5, tone: 'mid', label: 'ALT', codes: ['AltRight'] },
    { u: 1.5, tone: 'mid', label: 'FN', codes: ['ControlRight'] },
    { u: 2.0, tone: 'taupe', label: '◀ ▶', codes: ['ArrowLeft', 'ArrowRight'] },
  ]);
  addRow(4, numX, [
    { u: 1.0, tone: 'mid', label: '▼', codes: ['ArrowDown'] },
    { u: 2.0, tone: 'dark', label: '0', codes: ['Numpad0'] },
    { u: 1.0, tone: 'dark', label: '.', codes: ['NumpadDecimal'] },
    { u: 1.0, tone: 'taupe', label: 'EXE', codes: ['PageDown'] },
  ]);

  return keys;
}

const ATLAS_COLS = 12;
const ATLAS_ROWS = 8;

/**
 * Generates a single 2048x1024 crisp keycap legend atlas texture for ALL keys
 * so the entire 85-key mechanical keyboard renders in ONE single InstancedMesh draw call
 * with authentic double-shot legends and subtle concave top-dish shading!
 */
function createKeycapLegendAtlas(keys: KeyDef[]): THREE.CanvasTexture {
  const width = 2048;
  const height = 1024;
  const cellW = width / ATLAS_COLS;
  const cellH = height / ATLAS_ROWS;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#242926';
  ctx.fillRect(0, 0, width, height);

  const palettes: Record<
    KeyTone,
    { skirt: string; topOuter: string; topInner: string; ink: string; subInk: string }
  > = {
    dark: {
      skirt: '#202522',
      topOuter: '#2c322e',
      topInner: '#212623',
      ink: 'rgba(218, 228, 221, 0.84)',
      subInk: 'rgba(170, 186, 175, 0.60)',
    },
    mid: {
      skirt: '#373a35',
      topOuter: '#474a44',
      topInner: '#393c37',
      ink: 'rgba(226, 232, 226, 0.82)',
      subInk: 'rgba(186, 194, 186, 0.58)',
    },
    taupe: {
      skirt: '#585549',
      topOuter: '#716d5e',
      topInner: '#605c4f',
      ink: 'rgba(24, 27, 25, 0.88)',
      subInk: 'rgba(34, 38, 35, 0.68)',
    },
  };

  keys.forEach((key, idx) => {
    const col = idx % ATLAS_COLS;
    const row = Math.floor(idx / ATLAS_COLS);
    const x0 = col * cellW;
    const y0 = row * cellH;
    const pal = palettes[key.tone];

    // Base skirt/edge fill (sampled by keycap sides at cell corner 0.02, 0.02)
    ctx.fillStyle = pal.skirt;
    ctx.fillRect(x0, y0, cellW, cellH);

    // Subtle concave dish top-face radial shading inside safe inset
    const cx = x0 + cellW * 0.5;
    const cy = y0 + cellH * 0.5;
    const grad = ctx.createRadialGradient(cx, cy - cellH * 0.04, cellW * 0.06, cx, cy, cellW * 0.55);
    grad.addColorStop(0, pal.topInner);
    grad.addColorStop(0.75, pal.topOuter);
    grad.addColorStop(1, pal.skirt);
    ctx.fillStyle = grad;
    ctx.fillRect(x0 + 6, y0 + 6, cellW - 12, cellH - 12);

    // Very subtle inner rim highlight along upper top lip
    ctx.strokeStyle = 'rgba(240, 248, 242, 0.08)';
    ctx.lineWidth = 3;
    ctx.strokeRect(x0 + 9, y0 + 9, cellW - 18, cellH - 18);

    // Crisp silkscreen key legend
    if (key.label) {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const isLong = key.label.length >= 3;
      const fontSize = key.label.length >= 5 ? 30 : isLong ? 34 : 46;
      ctx.font = `700 ${fontSize}px "JetBrains Mono", monospace`;
      ctx.fillStyle = pal.ink;
      const labelY = key.subLabel ? cy + 14 : cy + 2;
      ctx.fillText(key.label, cx, labelY);

      if (key.subLabel) {
        ctx.font = '600 26px "JetBrains Mono", monospace';
        ctx.fillStyle = pal.subInk;
        ctx.fillText(key.subLabel, cx - 26, cy - 28);
      }
    } else {
      // Spacebar subtle wear sheen line
      ctx.fillStyle = 'rgba(235, 244, 238, 0.05)';
      ctx.fillRect(x0 + 28, cy - 4, cellW - 56, 8);
    }
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = false;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Fallback unit keycap geometry if UnitKeycap wasn't found in GLB.
 */
function createFallbackKeycapGeometry(): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(0.55, 0.707, 1, 4, 1);
  g.rotateY(Math.PI / 4);
  g.translate(0, 0.5, 0);
  return g;
}

/**
 * Loads the Blender-sculpted, Cycles-AO-baked vintage mainframe CRT terminal (.glb),
 * enriches all molded ABS surfaces with fine PBR stipple normal & micro-wear roughness maps,
 * instances ~85 concave labeled mechanical keycaps in a single draw call, and adds the
 * depth-tested NoBlending screen cutout plane + reactive emerald phosphor bounce light.
 */
export async function loadCrtTerminalRig(
  signal?: AbortSignal,
): Promise<CrtTerminalRig> {
  const rootGroup = new THREE.Group();
  const extraGeometries: THREE.BufferGeometry[] = [];
  const extraMaterials: THREE.Material[] = [];
  const extraTextures: THREE.Texture[] = [];

  const loader = new GLTFLoader();
  const modelUrl = `${import.meta.env.BASE_URL}models/zeroday-crt.glb`;
  const gltf = await loader.loadAsync(modelUrl);

  if (signal?.aborted) {
    gltf.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry?.dispose();
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) m?.dispose();
      }
    });
    throw new DOMException('Aborted', 'AbortError');
  }

  const pbrMaps = createPlasticPbrMaps();
  extraTextures.push(pbrMaps.normalMap, pbrMaps.roughnessMap);

  const nameplateTex = createNameplateTexture();
  extraTextures.push(nameplateTex);

  const ledMaterials: THREE.MeshStandardMaterial[] = [];
  let sculptedKeycapGeo: THREE.BufferGeometry | null = null;
  const toRemove: THREE.Object3D[] = [];

  gltf.scene.scale.setScalar(MODEL_SCALE);
  gltf.scene.updateMatrixWorld(true);

  gltf.scene.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;

    if (obj.name === 'UnitKeycap') {
      sculptedKeycapGeo = obj.geometry.clone();
      toRemove.push(obj);
      return;
    }

    obj.renderOrder = 0;

    if (obj.name === 'CRT_NameplatePlate') {
      const mat = new THREE.MeshStandardMaterial({
        map: nameplateTex,
        roughness: 0.44,
        metalness: 0.24,
        envMapIntensity: 1.15,
      });
      if (obj.material instanceof THREE.Material) obj.material.dispose();
      obj.material = mat;
      extraMaterials.push(mat);
      return;
    }

    if (obj.name === 'CRT_PowerLed' || obj.name === 'KB_StatusLed') {
      const mat = new THREE.MeshStandardMaterial({
        color: 0x4ade80,
        emissive: 0x22c55e,
        emissiveIntensity: 2.2,
        roughness: 0.16,
        metalness: 0.05,
      });
      if (obj.material instanceof THREE.Material) obj.material.dispose();
      obj.material = mat;
      extraMaterials.push(mat);
      ledMaterials.push(mat);
      return;
    }

    // Upgrade Cycles-AO-baked chassis materials with fine ABS stipple normal + micro-wear roughness
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const m of mats) {
      if (!(m instanceof THREE.MeshStandardMaterial)) continue;
      const matName = m.name || '';
      if (matName.includes('VentBlack')) {
        m.roughness = 0.92;
        m.metalness = 0.02;
        m.envMapIntensity = 0.35;
      } else if (matName.includes('KnobMetal')) {
        m.roughness = 0.34;
        m.metalness = 0.42;
        m.envMapIntensity = 1.45;
      } else if (matName.includes('InnerBezel')) {
        m.normalMap = pbrMaps.normalMap;
        m.normalScale.set(0.09, 0.09);
        m.roughnessMap = pbrMaps.roughnessMap;
        m.roughness = 0.72;
        m.metalness = 0.1;
        m.envMapIntensity = 1.0;
      } else {
        // Main molded charcoal-graphite ABS shell & dark trim (silky satin matte)
        m.normalMap = pbrMaps.normalMap;
        m.normalScale.set(0.13, 0.13);
        m.roughnessMap = pbrMaps.roughnessMap;
        m.roughness = 0.86;
        m.metalness = 0.06;
        m.envMapIntensity = 0.92;
      }
      m.needsUpdate = true;
    }
  });

  for (const obj of toRemove) {
    obj.parent?.remove(obj);
  }
  rootGroup.add(gltf.scene);

  // =========================================================================
  // 1-DRAW-CALL SCULPTED LABELED MECHANICAL KEYBOARD (InstancedMesh + Atlas)
  // =========================================================================
  const keyDefs = buildKeyboardLayout();
  const keyGeo = sculptedKeycapGeo ?? createFallbackKeycapGeometry();
  extraGeometries.push(keyGeo);

  const keyAtlas = createKeycapLegendAtlas(keyDefs);
  extraTextures.push(keyAtlas);

  // Attach per-instance UV cell offset so every key samples its exact legend cell in 1 draw call
  const cellOffsets = new Float32Array(keyDefs.length * 2);
  for (let i = 0; i < keyDefs.length; i++) {
    const col = i % ATLAS_COLS;
    const row = Math.floor(i / ATLAS_COLS);
    cellOffsets[i * 2] = col / ATLAS_COLS;
    cellOffsets[i * 2 + 1] = row / ATLAS_ROWS;
  }
  keyGeo.setAttribute(
    'aCellUv',
    new THREE.InstancedBufferAttribute(cellOffsets, 2),
  );

  const keyMat = new THREE.MeshStandardMaterial({
    map: keyAtlas,
    normalMap: pbrMaps.normalMap,
    normalScale: new THREE.Vector2(0.06, 0.06),
    roughness: 0.48,
    metalness: 0.04,
    envMapIntensity: 0.95,
  });
  keyMat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec2 aCellUv;
        varying vec2 vAtlasUv;`,
      )
      .replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
        vAtlasUv = aCellUv + vec2(uv.x, 1.0 - uv.y) * vec2(${(1 / ATLAS_COLS).toFixed(6)}, ${(1 / ATLAS_ROWS).toFixed(6)});`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec2 vAtlasUv;`,
      )
      .replace(
        '#include <map_fragment>',
        `#ifdef USE_MAP
          vec4 sampledDiffuseColor = texture2D( map, vAtlasUv );
          diffuseColor *= sampledDiffuseColor;
        #endif`,
      );
  };
  keyMat.customProgramCacheKey = () => 'zd-crt-keycap-atlas-v2';
  extraMaterials.push(keyMat);

  const keyMesh = new THREE.InstancedMesh(keyGeo, keyMat, keyDefs.length);
  keyMesh.renderOrder = 0;

  const dummy = new THREE.Object3D();
  const codeToIndex = new Map<string, number>();
  const keyDip = new Float32Array(keyDefs.length);

  for (let i = 0; i < keyDefs.length; i++) {
    const k = keyDefs[i];
    dummy.position.set(k.x, k.y, k.z);
    dummy.rotation.set(KB_SLOPE_ANGLE, 0, 0);
    dummy.scale.set(k.w, k.h, k.d);
    dummy.updateMatrix();
    keyMesh.setMatrixAt(i, dummy.matrix);
    for (const c of k.codes) {
      codeToIndex.set(c, i);
    }
  }
  keyMesh.instanceMatrix.needsUpdate = true;
  rootGroup.add(keyMesh);

  // =========================================================================
  // DEPTH-TESTED ALPHA-CUTOUT SCREEN APERTURE (renderOrder = 1)
  // Punches a crisp rounded-rectangle window inside the recessed CRT bezel so
  // rear CRT housing is erased behind the screen while front bezel & keyboard
  // naturally occlude the live CSS3DRenderer TerminalSim at every tilt angle.
  // =========================================================================
  const cutoutShape = createRoundedRectShape(
    CRT_SCREEN_WIDTH - 4,
    CRT_SCREEN_HEIGHT - 4,
    30,
    0,
    CRT_SCREEN_CENTER_Y,
  );
  const cutoutGeo = new THREE.ShapeGeometry(cutoutShape, 12);
  extraGeometries.push(cutoutGeo);

  const cutoutMat = new THREE.MeshBasicMaterial({
    color: 0x000000,
    opacity: 0,
    blending: THREE.NoBlending,
    side: THREE.FrontSide,
    depthTest: true,
    depthWrite: true,
  });
  extraMaterials.push(cutoutMat);

  const cutoutMesh = new THREE.Mesh(cutoutGeo, cutoutMat);
  cutoutMesh.position.z = CRT_SCREEN_Z;
  cutoutMesh.renderOrder = 1;
  rootGroup.add(cutoutMesh);

  // =========================================================================
  // REACTIVE EMERALD PHOSPHOR BOUNCE LIGHT (illuminates concave inner bezel!)
  // =========================================================================
  const bounceLight = new THREE.PointLight(0x22c55e, 3.2, 1100, 1.45);
  bounceLight.position.set(0, CRT_SCREEN_CENTER_Y, 138);
  rootGroup.add(bounceLight);

  let fallbackCursor = 16;
  const triggerKeyDip = (code: string) => {
    let idx = codeToIndex.get(code);
    if (idx === undefined) {
      idx = 16 + (fallbackCursor++ % 36);
    }
    keyDip[idx] = 1.0;
  };

  const updateKeyDips = (dt: number): boolean => {
    let anyActive = false;
    const decay = Math.exp(-15 * dt);
    for (let i = 0; i < keyDefs.length; i++) {
      const v = keyDip[i];
      if (v <= 0.002) continue;
      const next = v * decay < 0.005 ? 0 : v * decay;
      keyDip[i] = next;
      anyActive = true;

      const k = keyDefs[i];
      const travel = next * 6.5;
      dummy.position.set(k.x, k.y - travel, k.z - travel * Math.sin(KB_SLOPE_ANGLE));
      dummy.rotation.set(KB_SLOPE_ANGLE, 0, 0);
      dummy.scale.set(k.w, k.h, k.d);
      dummy.updateMatrix();
      keyMesh.setMatrixAt(i, dummy.matrix);
    }
    if (anyActive) {
      keyMesh.instanceMatrix.needsUpdate = true;
    }
    return anyActive;
  };

  const dispose = () => {
    gltf.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry?.dispose();
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (m instanceof THREE.MeshStandardMaterial) {
            m.map?.dispose();
            m.aoMap?.dispose();
          }
          m?.dispose();
        }
      }
    });
    for (const g of extraGeometries) g.dispose();
    for (const m of extraMaterials) m.dispose();
    for (const t of extraTextures) t.dispose();
  };

  return {
    rootGroup,
    screenCenter: new THREE.Vector3(0, CRT_SCREEN_CENTER_Y, CRT_SCREEN_Z),
    bounceLight,
    ledMaterials,
    triggerKeyDip,
    updateKeyDips,
    dispose,
  };
}
