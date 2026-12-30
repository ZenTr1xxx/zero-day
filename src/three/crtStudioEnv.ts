import * as THREE from 'three';

/**
 * Generates a lightweight dark-studio softbox IBL environment map using PMREMGenerator.
 * Gives MeshStandardMaterial molded ABS plastic, beveled edges, knurled metal, and
 * sculpted keycaps photorealistic studio specular reflections with zero external HDRI downloads.
 */
export function createStudioEnvironment(
  renderer: THREE.WebGLRenderer,
): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x060a08);

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const addPanel = (
    w: number,
    h: number,
    pos: [number, number, number],
    lookAt: [number, number, number],
    colorHex: number,
    intensity: number,
  ) => {
    const geo = new THREE.PlaneGeometry(w, h);
    const col = new THREE.Color(colorHex).multiplyScalar(intensity);
    const mat = new THREE.MeshBasicMaterial({
      color: col,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(...pos);
    mesh.lookAt(...lookAt);
    envScene.add(mesh);
    geometries.push(geo);
    materials.push(mat);
  };

  // Overhead wide softbox diffuser (catches top bezel bevel, monitor shoulder, and keycap scoops)
  addPanel(14, 9, [-1.5, 10, 2.5], [0, 0, 0], 0xe8f3ec, 2.4);

  // Left hero rim strip light (sculpts the left silhouette edge like studio product photography)
  addPanel(5.5, 11, [-11, 3.2, 3.0], [0, 0, 0], 0xd9eee1, 2.8);

  // Upper-back left rim kicker (defines rear CRT bulge contour when tilted)
  addPanel(6, 7, [-8, 5.5, -8], [0, 0, 0], 0xbfe0cb, 1.9);

  // Right cool-neutral edge fill strip
  addPanel(4.5, 10, [11, 2.5, 2.2], [0, 0, 0], 0xb8d4c3, 1.65);

  // Subtle front-low emerald bounce card (tints specular edges softly with CRT phosphor light)
  addPanel(5.5, 4.2, [0, 0.8, 7.5], [0, 0, 0], 0x22c55e, 0.85);

  // Subtle dark floor bounce card so underside of keyboard isn't pitch-void black
  addPanel(16, 16, [0, -8, 1], [0, 0, 0], 0x1a261f, 0.55);

  const renderTarget = pmrem.fromScene(envScene, 0.045);

  for (const g of geometries) g.dispose();
  for (const m of materials) m.dispose();
  pmrem.dispose();

  return renderTarget.texture;
}

/**
 * Generates a tileable 512x512 tangent-space Normal Map + Roughness Map pair
 * reproducing fine injection-molded matte ABS plastic grain plus ultra-subtle
 * industrial surface smudges and micro-wear.
 */
export function createPlasticPbrMaps(): {
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 512;
  const height = new Float32Array(size * size);

  // Fast deterministic hash for fine injection-molded ABS pebble texture
  let seed = 48271;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed & 0xffff) / 65536;
  };

  for (let i = 0; i < height.length; i++) {
    height[i] = rand();
  }

  // Soft low-frequency blotchiness for natural satin-matte ABS sheen breakup
  const coarse = 32;
  const coarseGrid = new Float32Array(coarse * coarse);
  for (let i = 0; i < coarseGrid.length; i++) {
    coarseGrid[i] = rand();
  }

  const sampleCoarse = (u: number, v: number) => {
    const gx = u * coarse;
    const gy = v * coarse;
    const x0 = Math.floor(gx) % coarse;
    const y0 = Math.floor(gy) % coarse;
    const x1 = (x0 + 1) % coarse;
    const y1 = (y0 + 1) % coarse;
    const tx = gx - Math.floor(gx);
    const ty = gy - Math.floor(gy);
    const sx = tx * tx * (3 - 2 * tx);
    const sy = ty * ty * (3 - 2 * ty);
    const a = coarseGrid[y0 * coarse + x0];
    const b = coarseGrid[y0 * coarse + x1];
    const c = coarseGrid[y1 * coarse + x0];
    const d = coarseGrid[y1 * coarse + x1];
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  };

  // Add subtle hairline micro-scratches into height field (authentic vintage hardware feel)
  for (let s = 0; s < 42; s++) {
    const x0 = rand() * size;
    const y0 = rand() * size;
    const ang = rand() * Math.PI * 2;
    const len = 18 + rand() * 56;
    const depth = 0.28 + rand() * 0.22;
    const steps = Math.ceil(len);
    for (let k = 0; k < steps; k++) {
      const px = ((Math.round(x0 + Math.cos(ang) * k) % size) + size) % size;
      const py = ((Math.round(y0 + Math.sin(ang) * k) % size) + size) % size;
      const fade = Math.sin((k / steps) * Math.PI);
      height[py * size + px] = Math.max(0, height[py * size + px] - depth * fade);
    }
  }

  // Build tangent-space normal map + roughness map canvases
  const normCanvas = document.createElement('canvas');
  normCanvas.width = size;
  normCanvas.height = size;
  const normCtx = normCanvas.getContext('2d')!;
  const normImg = normCtx.createImageData(size, size);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const roughCtx = roughCanvas.getContext('2d')!;
  const roughImg = roughCtx.createImageData(size, size);

  const strength = 0.28;
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;

      const hL = height[y * size + xm];
      const hR = height[y * size + xp];
      const hD = height[ym * size + x];
      const hU = height[yp * size + x];

      const dx = (hL - hR) * strength;
      const dy = (hD - hU) * strength;
      const dz = 1.0;
      const invLen = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);

      const idx = (y * size + x) * 4;
      normImg.data[idx] = Math.round((dx * invLen * 0.5 + 0.5) * 255);
      normImg.data[idx + 1] = Math.round((dy * invLen * 0.5 + 0.5) * 255);
      normImg.data[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      normImg.data[idx + 3] = 255;

      // Roughness value in [0.46, 0.70] modulated by subtle satin sheen blotches
      const blotch = sampleCoarse(x / size, y / size);
      const rVal = Math.min(
        1,
        Math.max(0.4, 0.54 + (blotch - 0.5) * 0.2 + (height[y * size + x] - 0.5) * 0.04),
      );
      const rByte = Math.round(rVal * 255);
      roughImg.data[idx] = rByte;
      roughImg.data[idx + 1] = rByte;
      roughImg.data[idx + 2] = rByte;
      roughImg.data[idx + 3] = 255;
    }
  }

  normCtx.putImageData(normImg, 0, 0);
  roughCtx.putImageData(roughImg, 0, 0);

  const normalMap = new THREE.CanvasTexture(normCanvas);
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.repeat.set(16, 16);
  normalMap.needsUpdate = true;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(6, 6);
  roughnessMap.needsUpdate = true;

  return { normalMap, roughnessMap };
}
