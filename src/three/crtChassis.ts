import * as THREE from 'three';

export const CRT_SCREEN_WIDTH = 680;
export const CRT_SCREEN_HEIGHT = 510;
export const CRT_SCREEN_CENTER_Y = 108;
export const CRT_SCREEN_Z = 0;

export interface CrtTerminalRig {
  rootGroup: THREE.Group;
  screenCenter: THREE.Vector3;
  bounceLight: THREE.PointLight;
  ledMaterial: THREE.MeshBasicMaterial;
  triggerKeyDip: (code: string) => void;
  updateKeyDips: (dt: number) => boolean;
  dispose: () => void;
}

interface KeyDef {
  x: number;
  y: number;
  z: number;
  w: number;
  d: number;
  h: number;
  color: number;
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

function createRoundedRectPath(
  width: number,
  height: number,
  radius: number,
  cx = 0,
  cy = 0,
): THREE.Path {
  const hw = width / 2;
  const hh = height / 2;
  const r = Math.min(radius, hw, hh);
  const path = new THREE.Path();
  path.moveTo(cx - hw + r, cy - hh);
  path.lineTo(cx + hw - r, cy - hh);
  path.quadraticCurveTo(cx + hw, cy - hh, cx + hw, cy - hh + r);
  path.lineTo(cx + hw, cy + hh - r);
  path.quadraticCurveTo(cx + hw, cy + hh, cx + hw - r, cy + hh);
  path.lineTo(cx - hw + r, cy + hh);
  path.quadraticCurveTo(cx - hw, cy + hh, cx - hw, cy + hh - r);
  path.lineTo(cx - hw, cy - hh + r);
  path.quadraticCurveTo(cx - hw, cy - hh, cx - hw + r, cy - hh);
  return path;
}

/**
 * Generates a lightweight 256x256 tileable fine matte plastic grain texture
 * used as bump/roughness variation on the vintage molded chassis.
 */
function createPlasticGrainTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const img = ctx.createImageData(size, size);
    const data = img.data;
    // Deterministic PRNG so grain is consistent and zero-allocation
    let seed = 1337;
    for (let i = 0; i < data.length; i += 4) {
      seed = (seed * 16807) % 2147483647;
      const n = 114 + ((seed % 28) | 0);
      data[i] = n;
      data[i + 1] = n;
      data[i + 2] = n;
      data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a subtle low-contrast embossed nameplate texture for the lower-left chin.
 */
function createNameplateTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#141816';
    ctx.fillRect(0, 0, 256, 64);
    ctx.strokeStyle = 'rgba(150, 173, 158, 0.22)';
    ctx.lineWidth = 2;
    ctx.strokeRect(4, 4, 248, 56);

    ctx.fillStyle = 'rgba(74, 222, 128, 0.65)';
    ctx.fillRect(14, 18, 8, 28);

    ctx.fillStyle = 'rgba(210, 224, 215, 0.65)';
    ctx.font = '600 18px "JetBrains Mono", monospace';
    ctx.textBaseline = 'middle';
    ctx.fillText('ZERO DAY', 34, 27);

    ctx.fillStyle = 'rgba(150, 173, 158, 0.45)';
    ctx.font = '500 11px "JetBrains Mono", monospace';
    ctx.fillText('OPS-84 CRT TERMINAL', 34, 46);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds the 4 angled inner bezel funnel walls sloping from the front faceplate lip
 * back toward the CRT tube perimeter so green screen light bounces visibly off them.
 */
function buildInnerBezelFunnelGeometry(
  outerW: number,
  outerH: number,
  innerW: number,
  innerH: number,
  frontZ: number,
  backZ: number,
  centerY: number,
): THREE.BufferGeometry {
  const oHw = outerW / 2;
  const oHh = outerH / 2;
  const iHw = innerW / 2;
  const iHh = innerH / 2;

  // 4 trapezoidal quads (top, bottom, left, right) facing inward toward viewer/screen
  const positions: number[] = [];
  const pushQuad = (
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number],
    d: [number, number, number],
  ) => {
    positions.push(...a, ...b, ...c, ...a, ...c, ...d);
  };

  // Top inner slope (faces downward + forward)
  pushQuad(
    [-oHw, centerY + oHh, frontZ],
    [-iHw, centerY + iHh, backZ],
    [iHw, centerY + iHh, backZ],
    [oHw, centerY + oHh, frontZ],
  );
  // Bottom inner slope (faces upward + forward)
  pushQuad(
    [-iHw, centerY - iHh, backZ],
    [-oHw, centerY - oHh, frontZ],
    [oHw, centerY - oHh, frontZ],
    [iHw, centerY - iHh, backZ],
  );
  // Left inner slope (faces right + forward)
  pushQuad(
    [-oHw, centerY - oHh, frontZ],
    [-iHw, centerY - iHh, backZ],
    [-iHw, centerY + iHh, backZ],
    [-oHw, centerY + oHh, frontZ],
  );
  // Right inner slope (faces left + forward)
  pushQuad(
    [iHw, centerY - iHh, backZ],
    [oHw, centerY - oHh, frontZ],
    [oHw, centerY + oHh, frontZ],
    [iHw, centerY + iHh, backZ],
  );

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.computeVertexNormals();
  return geom;
}

/**
 * Generates the retro mainframe keycap layout (main QWERTY block + right numpad),
 * matching the dark charcoal alphas + muted warm-grey modifier/accent keys from the reference render.
 */
function buildKeyboardLayout(): KeyDef[] {
  const keys: KeyDef[] = [];
  const darkKey = 0x2f3632;
  const accentKey = 0x6e6a5d;
  const midAccentKey = 0x4e524c;

  const pitch = 36;
  const rowPitch = 36;
  const startZ = 62;
  const slopeAngle = 0.165; // ~9.5 deg forward tilt matching keyboard deck
  const baseY = -258;

  const addRow = (
    rowIndex: number,
    startX: number,
    items: Array<{ u: number; color: number; codes: string[] }>,
  ) => {
    const z = startZ + rowIndex * rowPitch;
    const y = baseY - (z - startZ) * Math.tan(slopeAngle);
    let cursorX = startX;
    for (const item of items) {
      const w = item.u * pitch - 4;
      const d = 29;
      keys.push({
        x: cursorX + (item.u * pitch) / 2,
        y,
        z,
        w,
        d,
        h: 15,
        color: item.color,
        codes: item.codes,
      });
      cursorX += item.u * pitch;
    }
  };

  // Main typing block starts at x = -396 (15u wide = 540px -> ends at +144)
  const mainX = -396;
  const numpadX = 176;

  // Row 0: Esc + Numbers + Backspace
  addRow(0, mainX, [
    { u: 1.0, color: accentKey, codes: ['Escape'] },
    { u: 1.0, color: darkKey, codes: ['Digit1'] },
    { u: 1.0, color: darkKey, codes: ['Digit2'] },
    { u: 1.0, color: darkKey, codes: ['Digit3'] },
    { u: 1.0, color: darkKey, codes: ['Digit4'] },
    { u: 1.0, color: darkKey, codes: ['Digit5'] },
    { u: 1.0, color: darkKey, codes: ['Digit6'] },
    { u: 1.0, color: darkKey, codes: ['Digit7'] },
    { u: 1.0, color: darkKey, codes: ['Digit8'] },
    { u: 1.0, color: darkKey, codes: ['Digit9'] },
    { u: 1.0, color: darkKey, codes: ['Digit0'] },
    { u: 1.0, color: darkKey, codes: ['Minus'] },
    { u: 1.0, color: darkKey, codes: ['Equal'] },
    { u: 2.0, color: accentKey, codes: ['Backspace'] },
  ]);
  addRow(0, numpadX, [
    { u: 1.0, color: accentKey, codes: ['NumLock'] },
    { u: 1.0, color: accentKey, codes: ['NumpadDivide'] },
    { u: 1.0, color: accentKey, codes: ['NumpadMultiply'] },
    { u: 1.0, color: accentKey, codes: ['NumpadSubtract'] },
  ]);

  // Row 1: Tab + QWERTY
  addRow(1, mainX, [
    { u: 1.4, color: midAccentKey, codes: ['Tab'] },
    { u: 1.0, color: darkKey, codes: ['KeyQ'] },
    { u: 1.0, color: darkKey, codes: ['KeyW'] },
    { u: 1.0, color: darkKey, codes: ['KeyE'] },
    { u: 1.0, color: darkKey, codes: ['KeyR'] },
    { u: 1.0, color: darkKey, codes: ['KeyT'] },
    { u: 1.0, color: darkKey, codes: ['KeyY'] },
    { u: 1.0, color: darkKey, codes: ['KeyU'] },
    { u: 1.0, color: darkKey, codes: ['KeyI'] },
    { u: 1.0, color: darkKey, codes: ['KeyO'] },
    { u: 1.0, color: darkKey, codes: ['KeyP'] },
    { u: 1.0, color: accentKey, codes: ['BracketLeft'] },
    { u: 1.0, color: accentKey, codes: ['BracketRight'] },
    { u: 1.6, color: accentKey, codes: ['Backslash'] },
  ]);
  addRow(1, numpadX, [
    { u: 1.0, color: darkKey, codes: ['Numpad7'] },
    { u: 1.0, color: darkKey, codes: ['Numpad8'] },
    { u: 1.0, color: darkKey, codes: ['Numpad9'] },
    { u: 1.0, color: midAccentKey, codes: ['NumpadAdd'] },
  ]);

  // Row 2: Ctrl + ASDF + Return
  addRow(2, mainX, [
    { u: 1.75, color: midAccentKey, codes: ['CapsLock', 'ControlLeft'] },
    { u: 1.0, color: darkKey, codes: ['KeyA'] },
    { u: 1.0, color: darkKey, codes: ['KeyS'] },
    { u: 1.0, color: darkKey, codes: ['KeyD'] },
    { u: 1.0, color: darkKey, codes: ['KeyF'] },
    { u: 1.0, color: darkKey, codes: ['KeyG'] },
    { u: 1.0, color: darkKey, codes: ['KeyH'] },
    { u: 1.0, color: darkKey, codes: ['KeyJ'] },
    { u: 1.0, color: darkKey, codes: ['KeyK'] },
    { u: 1.0, color: darkKey, codes: ['KeyL'] },
    { u: 1.0, color: darkKey, codes: ['Semicolon'] },
    { u: 1.0, color: darkKey, codes: ['Quote'] },
    { u: 2.25, color: accentKey, codes: ['Enter'] },
  ]);
  addRow(2, numpadX, [
    { u: 1.0, color: darkKey, codes: ['Numpad4'] },
    { u: 1.0, color: darkKey, codes: ['Numpad5'] },
    { u: 1.0, color: darkKey, codes: ['Numpad6'] },
    { u: 1.0, color: midAccentKey, codes: ['PageUp'] },
  ]);

  // Row 3: Shift + ZXCV + Shift
  addRow(3, mainX, [
    { u: 2.2, color: midAccentKey, codes: ['ShiftLeft'] },
    { u: 1.0, color: darkKey, codes: ['KeyZ'] },
    { u: 1.0, color: darkKey, codes: ['KeyX'] },
    { u: 1.0, color: darkKey, codes: ['KeyC'] },
    { u: 1.0, color: darkKey, codes: ['KeyV'] },
    { u: 1.0, color: darkKey, codes: ['KeyB'] },
    { u: 1.0, color: darkKey, codes: ['KeyN'] },
    { u: 1.0, color: darkKey, codes: ['KeyM'] },
    { u: 1.0, color: darkKey, codes: ['Comma'] },
    { u: 1.0, color: darkKey, codes: ['Period'] },
    { u: 1.0, color: darkKey, codes: ['Slash'] },
    { u: 2.8, color: midAccentKey, codes: ['ShiftRight'] },
  ]);
  addRow(3, numpadX, [
    { u: 1.0, color: darkKey, codes: ['Numpad1'] },
    { u: 1.0, color: darkKey, codes: ['Numpad2'] },
    { u: 1.0, color: darkKey, codes: ['Numpad3'] },
    { u: 1.0, color: accentKey, codes: ['NumpadEnter'] },
  ]);

  // Row 4: Modifiers + Spacebar + Arrows/Numpad 0
  addRow(4, mainX, [
    { u: 1.5, color: midAccentKey, codes: ['AltLeft'] },
    { u: 1.5, color: midAccentKey, codes: ['MetaLeft'] },
    { u: 7.0, color: darkKey, codes: ['Space'] },
    { u: 1.5, color: midAccentKey, codes: ['AltRight'] },
    { u: 1.5, color: midAccentKey, codes: ['ControlRight'] },
    { u: 2.0, color: accentKey, codes: ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'] },
  ]);
  addRow(4, numpadX, [
    { u: 2.0, color: darkKey, codes: ['Numpad0'] },
    { u: 1.0, color: darkKey, codes: ['NumpadDecimal'] },
    { u: 1.0, color: accentKey, codes: ['Delete'] },
  ]);

  return keys;
}

/**
 * Builds the procedural 1980s DEC VT100 / IBM 3278 inspired bulky CRT terminal
 * with integrated mechanical keyboard in 1:1 CSS-pixel world space.
 */
export function buildCrtTerminalRig(): CrtTerminalRig {
  const rootGroup = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const grainTex = createPlasticGrainTexture();
  textures.push(grainTex);

  const nameplateTex = createNameplateTexture();
  textures.push(nameplateTex);

  // Core dark charcoal-graphite molded plastic materials (matches approved VT100 render)
  const chassisMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x353c38,
      roughness: 0.66,
      metalness: 0.1,
      bumpMap: grainTex,
      bumpScale: 1.5,
    }),
  );

  const chassisDarkMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x222824,
      roughness: 0.72,
      metalness: 0.08,
      bumpMap: grainTex,
      bumpScale: 1.1,
    }),
  );

  const innerBezelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x26332b,
      roughness: 0.46,
      metalness: 0.14,
      bumpMap: grainTex,
      bumpScale: 0.6,
    }),
  );

  const ventMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x0b0e0c,
      roughness: 0.92,
      metalness: 0.02,
    }),
  );

  const dialMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x353b38,
      roughness: 0.45,
      metalness: 0.35,
    }),
  );

  const ledMaterial = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x4ade80,
    }),
  );

  const nameplateMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: nameplateTex,
      roughness: 0.65,
      metalness: 0.15,
    }),
  );

  // =========================================================================
  // 1. FRONT MONITOR FACEPLATE (with recessed rounded-corner screen aperture)
  // =========================================================================
  const bezelOuterW = 816;
  const bezelOuterH = 650;
  // Slightly taller lower chin: shift bezel center slightly below screen center
  const bezelCenterY = CRT_SCREEN_CENTER_Y - 14;
  const apertureW = CRT_SCREEN_WIDTH - 6; // 674 — tucks DOM edge 3px behind lip
  const apertureH = CRT_SCREEN_HEIGHT - 6; // 504

  const frontFaceShape = createRoundedRectShape(
    bezelOuterW,
    bezelOuterH,
    28,
    0,
    bezelCenterY,
  );
  // Outer bevel lip opening slightly wider than inner screen aperture so funnel slopes inward
  const lipOpenW = apertureW + 34;
  const lipOpenH = apertureH + 34;
  frontFaceShape.holes.push(
    createRoundedRectPath(lipOpenW, lipOpenH, 26, 0, CRT_SCREEN_CENTER_Y),
  );

  const frontFaceGeo = trackGeo(
    new THREE.ExtrudeGeometry(frontFaceShape, {
      depth: 44,
      bevelEnabled: true,
      bevelThickness: 12,
      bevelSize: 10,
      bevelSegments: 3,
      curveSegments: 10,
    }),
  );
  const frontFaceMesh = new THREE.Mesh(frontFaceGeo, chassisMat);
  frontFaceMesh.position.z = 2;
  frontFaceMesh.renderOrder = 0;
  rootGroup.add(frontFaceMesh);

  // Deep angled inner bezel funnel sloping from front lip (z = +54) back to screen rim (z = -2)
  const funnelGeo = trackGeo(
    buildInnerBezelFunnelGeometry(
      lipOpenW + 6,
      lipOpenH + 6,
      apertureW - 2,
      apertureH - 2,
      54,
      -2,
      CRT_SCREEN_CENTER_Y,
    ),
  );
  const funnelMesh = new THREE.Mesh(funnelGeo, innerBezelMat);
  funnelMesh.renderOrder = 0;
  rootGroup.add(funnelMesh);

  // Thin crisp inner dark frame collar framing the tube edge tightly at z = +1
  const collarShape = createRoundedRectShape(
    lipOpenW + 10,
    lipOpenH + 10,
    24,
    0,
    CRT_SCREEN_CENTER_Y,
  );
  collarShape.holes.push(
    createRoundedRectPath(apertureW, apertureH, 24, 0, CRT_SCREEN_CENTER_Y),
  );
  const collarGeo = trackGeo(
    new THREE.ExtrudeGeometry(collarShape, {
      depth: 8,
      bevelEnabled: false,
      curveSegments: 10,
    }),
  );
  const collarMesh = new THREE.Mesh(collarGeo, chassisDarkMat);
  collarMesh.position.z = -3;
  collarMesh.renderOrder = 0;
  rootGroup.add(collarMesh);

  // =========================================================================
  // 2. MONITOR MAIN SHELL & STEPPED REAR BULKY CRT HOUSING ("ПУЗО")
  // =========================================================================
  const midBodyShape = createRoundedRectShape(
    bezelOuterW - 4,
    bezelOuterH - 4,
    26,
    0,
    bezelCenterY,
  );
  const midBodyGeo = trackGeo(
    new THREE.ExtrudeGeometry(midBodyShape, {
      depth: 175,
      bevelEnabled: true,
      bevelThickness: 8,
      bevelSize: 6,
      bevelSegments: 2,
      curveSegments: 8,
    }),
  );
  const midBodyMesh = new THREE.Mesh(midBodyGeo, chassisMat);
  midBodyMesh.position.z = -190;
  midBodyMesh.renderOrder = 0;
  rootGroup.add(midBodyMesh);

  // Rear stepped CRT neck bulge ("пузо" — clearly visible when tilted ±9 deg!)
  const rearStepShape = createRoundedRectShape(
    672,
    525,
    24,
    0,
    bezelCenterY + 6,
  );
  const rearStepGeo = trackGeo(
    new THREE.ExtrudeGeometry(rearStepShape, {
      depth: 155,
      bevelEnabled: true,
      bevelThickness: 10,
      bevelSize: 10,
      bevelSegments: 2,
      curveSegments: 8,
    }),
  );
  const rearStepMesh = new THREE.Mesh(rearStepGeo, chassisDarkMat);
  rearStepMesh.position.z = -332;
  rearStepMesh.renderOrder = 0;
  rootGroup.add(rearStepMesh);

  // Rear cathode-ray tube cap
  const rearCapShape = createRoundedRectShape(
    490,
    375,
    22,
    0,
    bezelCenterY + 10,
  );
  const rearCapGeo = trackGeo(
    new THREE.ExtrudeGeometry(rearCapShape, {
      depth: 78,
      bevelEnabled: true,
      bevelThickness: 8,
      bevelSize: 8,
      bevelSegments: 2,
      curveSegments: 6,
    }),
  );
  const rearCapMesh = new THREE.Mesh(rearCapGeo, chassisDarkMat);
  rearCapMesh.position.z = -410;
  rearCapMesh.renderOrder = 0;
  rootGroup.add(rearCapMesh);

  // Side ventilation louver banks (left & right flanks of monitor housing)
  const ventSlotGeo = trackGeo(new THREE.BoxGeometry(6, 8, 92));
  for (const side of [-1, 1] as const) {
    const xPos = side * (bezelOuterW / 2 + 3);
    for (let i = 0; i < 8; i++) {
      const slot = new THREE.Mesh(ventSlotGeo, ventMat);
      slot.position.set(xPos, bezelCenterY - 120 + i * 18, -86);
      slot.renderOrder = 0;
      rootGroup.add(slot);
    }
    // Upper rear vent slots
    for (let i = 0; i < 6; i++) {
      const upperSlot = new THREE.Mesh(ventSlotGeo, ventMat);
      upperSlot.scale.set(1, 0.9, 0.72);
      upperSlot.position.set(side * (672 / 2 + 7), bezelCenterY + 110 + i * 16, -248);
      upperSlot.renderOrder = 0;
      rootGroup.add(upperSlot);
    }
  }

  // =========================================================================
  // 3. LOWER CHIN HARDWARE DETAILS (Nameplate, Green Power LED, Decorative Dial)
  // =========================================================================
  const chinY = bezelCenterY - bezelOuterH / 2 + 38;

  // Embossed nameplate (bottom-left)
  const nameplateGeo = trackGeo(new THREE.BoxGeometry(132, 28, 6));
  const nameplateMesh = new THREE.Mesh(nameplateGeo, nameplateMat);
  nameplateMesh.position.set(-285, chinY, 56);
  nameplateMesh.renderOrder = 0;
  rootGroup.add(nameplateMesh);

  // Glowing green power LED + dark collar (bottom-right)
  const ledCollarGeo = trackGeo(new THREE.CylinderGeometry(8, 8, 6, 14));
  const ledCollar = new THREE.Mesh(ledCollarGeo, chassisDarkMat);
  ledCollar.rotation.x = Math.PI / 2;
  ledCollar.position.set(272, chinY, 57);
  ledCollar.renderOrder = 0;
  rootGroup.add(ledCollar);

  const ledGeo = trackGeo(new THREE.SphereGeometry(5, 12, 10));
  const ledMesh = new THREE.Mesh(ledGeo, ledMaterial);
  ledMesh.position.set(272, chinY, 60);
  ledMesh.renderOrder = 0;
  rootGroup.add(ledMesh);

  // Decorative ridged cylindrical brightness knob next to the LED
  const knobGeo = trackGeo(new THREE.CylinderGeometry(16, 18, 22, 18));
  const knobMesh = new THREE.Mesh(knobGeo, dialMat);
  knobMesh.rotation.x = Math.PI / 2;
  knobMesh.position.set(324, chinY, 62);
  knobMesh.renderOrder = 0;
  rootGroup.add(knobMesh);

  const knobCapGeo = trackGeo(new THREE.CylinderGeometry(11, 11, 4, 14));
  const knobCap = new THREE.Mesh(knobCapGeo, chassisDarkMat);
  knobCap.rotation.x = Math.PI / 2;
  knobCap.position.set(324, chinY, 73);
  knobCap.renderOrder = 0;
  rootGroup.add(knobCap);

  // =========================================================================
  // 4. NECK COLLAR & INTEGRATED ANGLED MECHANICAL KEYBOARD BASE
  // =========================================================================
  // Recessed dark neck plinth connecting monitor head to keyboard chassis
  const plinthGeo = trackGeo(new THREE.BoxGeometry(690, 26, 260));
  const plinthMesh = new THREE.Mesh(plinthGeo, chassisDarkMat);
  plinthMesh.position.set(0, -238, -58);
  plinthMesh.renderOrder = 0;
  rootGroup.add(plinthMesh);

  // Angled wedge keyboard base (side profile extruded across width = 890)
  const kbWidth = 886;
  const kbProfile = new THREE.Shape();
  // Coordinates in (z, y) before rotating +90deg around Y
  kbProfile.moveTo(-210, -338); // rear bottom
  kbProfile.lineTo(276, -338); // front bottom
  kbProfile.lineTo(286, -310); // front wrist edge top
  kbProfile.lineTo(260, -296); // front slope lip
  kbProfile.lineTo(28, -252); // upper deck front under monitor
  kbProfile.lineTo(-206, -248); // rear top behind monitor
  kbProfile.closePath();

  const kbBaseGeo = trackGeo(
    new THREE.ExtrudeGeometry(kbProfile, {
      depth: kbWidth,
      bevelEnabled: true,
      bevelThickness: 10,
      bevelSize: 8,
      bevelSegments: 2,
    }),
  );
  // ExtrudeGeometry extrudes along +Z from 0..kbWidth; rotate so profile X->Z and extrusion Z->X
  kbBaseGeo.translate(0, 0, -kbWidth / 2);
  kbBaseGeo.rotateY(-Math.PI / 2);
  const kbBaseMesh = new THREE.Mesh(kbBaseGeo, chassisMat);
  kbBaseMesh.renderOrder = 0;
  rootGroup.add(kbBaseMesh);

  // Dark recessed key-well tray sitting flush on the sloped keyboard top
  const keyWellGeo = trackGeo(new THREE.BoxGeometry(790, 12, 198));
  const keyWellMesh = new THREE.Mesh(keyWellGeo, ventMat);
  keyWellMesh.position.set(-16, -280, 134);
  keyWellMesh.rotation.x = 0.165;
  keyWellMesh.renderOrder = 0;
  rootGroup.add(keyWellMesh);

  // Side vents on keyboard deck flanks
  const kbVentGeo = trackGeo(new THREE.BoxGeometry(6, 7, 54));
  for (const side of [-1, 1] as const) {
    for (let i = 0; i < 4; i++) {
      const slot = new THREE.Mesh(kbVentGeo, ventMat);
      slot.position.set(side * (kbWidth / 2 + 8), -298 + i * 11, -30);
      slot.renderOrder = 0;
      rootGroup.add(slot);
    }
  }

  // Sculpted tapered retro keycaps — ALL ~78 keys in 1 single InstancedMesh!
  const keyDefs = buildKeyboardLayout();
  // 4-sided tapered frustum rotated 45deg -> genuine sculpted mechanical keycap (16 tris/key)
  const unitKeyGeo = trackGeo(new THREE.CylinderGeometry(0.54, 0.707, 1, 4, 1));
  unitKeyGeo.rotateY(Math.PI / 4);
  const keyMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.58,
      metalness: 0.08,
    }),
  );

  const keyMesh = new THREE.InstancedMesh(unitKeyGeo, keyMat, keyDefs.length);
  keyMesh.renderOrder = 0;

  const dummy = new THREE.Object3D();
  const colorObj = new THREE.Color();
  const codeToIndex = new Map<string, number>();
  const keyDip = new Float32Array(keyDefs.length); // 0 = resting, 1 = fully pressed

  for (let i = 0; i < keyDefs.length; i++) {
    const k = keyDefs[i];
    dummy.position.set(k.x, k.y, k.z);
    dummy.rotation.set(0.165, 0, 0);
    dummy.scale.set(k.w, k.h, k.d);
    dummy.updateMatrix();
    keyMesh.setMatrixAt(i, dummy.matrix);

    colorObj.setHex(k.color);
    keyMesh.setColorAt(i, colorObj);

    for (const c of k.codes) {
      codeToIndex.set(c, i);
    }
  }
  keyMesh.instanceMatrix.needsUpdate = true;
  if (keyMesh.instanceColor) {
    keyMesh.instanceColor.needsUpdate = true;
  }
  rootGroup.add(keyMesh);

  // =========================================================================
  // 5. ALPHA-CUTOUT SCREEN APERTURE PLANE (renderOrder = 1)
  // Punches an exact depth-tested transparent window through the WebGL canvas
  // so rear CRT housing is erased inside the bezel while front bezel + keyboard
  // naturally occlude the live CSS3DRenderer TerminalSim underneath!
  // =========================================================================
  const cutoutShape = createRoundedRectShape(
    apertureW + 2,
    apertureH + 2,
    24,
    0,
    CRT_SCREEN_CENTER_Y,
  );
  const cutoutGeo = trackGeo(new THREE.ShapeGeometry(cutoutShape, 10));
  const cutoutMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x000000,
      opacity: 0,
      blending: THREE.NoBlending,
      side: THREE.FrontSide,
      depthTest: true,
      depthWrite: true,
    }),
  );
  const cutoutMesh = new THREE.Mesh(cutoutGeo, cutoutMat);
  cutoutMesh.position.z = CRT_SCREEN_Z;
  cutoutMesh.renderOrder = 1;
  rootGroup.add(cutoutMesh);

  // =========================================================================
  // 6. GREEN PHOSPHOR BOUNCE LIGHT (illuminates inner bezel funnel & keyboard lip)
  // =========================================================================
  const bounceLight = new THREE.PointLight(0x22c55e, 1.35, 950, 1.55);
  bounceLight.position.set(0, CRT_SCREEN_CENTER_Y, 130);
  rootGroup.add(bounceLight);

  let fallbackCursor = 16;
  const triggerKeyDip = (code: string) => {
    let idx = codeToIndex.get(code);
    if (idx === undefined) {
      // Deterministic gentle fallback inside alpha block for non-US / IME keys
      idx = 16 + (fallbackCursor++ % 36);
    }
    keyDip[idx] = 1.0;
  };

  const updateKeyDips = (dt: number): boolean => {
    let anyActive = false;
    const decay = Math.exp(-14 * dt);
    for (let i = 0; i < keyDefs.length; i++) {
      const v = keyDip[i];
      if (v <= 0.002) continue;
      const next = v * decay < 0.005 ? 0 : v * decay;
      keyDip[i] = next;
      anyActive = true;

      const k = keyDefs[i];
      const travel = next * 7.5;
      dummy.position.set(k.x, k.y - travel, k.z - travel * 0.16);
      dummy.rotation.set(0.165, 0, 0);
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
    for (const g of geometries) g.dispose();
    for (const m of materials) m.dispose();
    for (const t of textures) t.dispose();
  };

  return {
    rootGroup,
    screenCenter: new THREE.Vector3(0, CRT_SCREEN_CENTER_Y, CRT_SCREEN_Z),
    bounceLight,
    ledMaterial,
    triggerKeyDip,
    updateKeyDips,
    dispose,
  };
}
