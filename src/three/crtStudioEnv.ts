import * as THREE from 'three';

/**
 * Generates a lightweight dark-studio softbox IBL environment map using PMREMGenerator.
 * Gives satin-matte powder-coated ABS plastic, crisp chamfers, knurled anodized metal,
 * and sculpted PBT keycaps restrained studio specular highlights with zero HDRI downloads.
 */
export function createStudioEnvironment(
  renderer: THREE.WebGLRenderer,
): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x050907);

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

  // Overhead wide softbox diffuser (catches top bezel bevel and sculpted keycap rims)
  addPanel(14, 8.5, [-1.5, 10.5, 3.0], [0, 0, 0], 0xeaf4ed, 2.35);

  // Left hero rim strip light (draws razor-sharp vertical silhouette edge against void)
  addPanel(5.0, 11.5, [-11.5, 3.0, 2.8], [0, 0, 0], 0xd8eee0, 2.9);

  // Upper-back left kicker (separates rear chamfered taper on yaw)
  addPanel(5.5, 6.5, [-8.5, 5.2, -7.5], [0, 0, 0], 0xbfe0cb, 1.85);

  // Right cool-neutral edge fill strip
  addPanel(4.5, 10.5, [11.5, 2.8, 2.4], [0, 0, 0], 0xb8d4c3, 1.75);

  // Subtle front-low emerald bounce card (soft CRT phosphor edge tint)
  addPanel(5.5, 4.0, [0, 0.8, 7.5], [0, 0, 0], 0x22c55e, 0.72);

  // Restrained low fill card so front wrist lip reads cleanly without pitch-black dropoff
  addPanel(16, 16, [0, -7.5, 2.5], [0, 0, 0], 0x212e26, 0.65);

  const renderTarget = pmrem.fromScene(envScene, 0.04);

  for (const g of geometries) g.dispose();
  for (const m of materials) m.dispose();
  pmrem.dispose();

  return renderTarget.texture;
}

/**
 * Generates a tileable 512x512 tangent-space Normal Map + Roughness Map pair
 * reproducing fine satin-matte powder-coated industrial ABS pebble texture.
 *
 * Roughness values are calibrated to [0.80, 0.96] (mean ~0.88) so multiplying by
 * material.roughness ~0.94 yields an effective roughness of ~0.75–0.90 — zero plasticine shine.
 */
export function createPlasticPbrMaps(): {
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 512;
  const height = new Float32Array(size * size);

  let seed = 48271;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed & 0xffff) / 65536;
  };

  for (let i = 0; i < height.length; i++) {
    height[i] = rand();
  }

  // Subtle low-frequency sheen breakup (authentic bead-blasted molded ABS finish)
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

  // Very subtle micro-scuffs so flat faces never read sterile CG without looking weathered/dirty
  for (let s = 0; s < 16; s++) {
    const x0 = rand() * size;
    const y0 = rand() * size;
    const ang = rand() * Math.PI * 2;
    const len = 14 + rand() * 42;
    const depth = 0.16 + rand() * 0.14;
    const steps = Math.ceil(len);
    for (let k = 0; k < steps; k++) {
      const px = ((Math.round(x0 + Math.cos(ang) * k) % size) + size) % size;
      const py = ((Math.round(y0 + Math.sin(ang) * k) % size) + size) % size;
      const fade = Math.sin((k / steps) * Math.PI);
      height[py * size + px] = Math.max(0, height[py * size + px] - depth * fade);
    }
  }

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

  const strength = 0.19;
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

      // Calibrated satin-matte roughness band [0.80, 0.96]
      const blotch = sampleCoarse(x / size, y / size);
      const rVal = Math.min(
        0.96,
        Math.max(0.8, 0.88 + (blotch - 0.5) * 0.12 + (height[y * size + x] - 0.5) * 0.04),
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
  normalMap.repeat.set(14, 14);
  normalMap.needsUpdate = true;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(6, 6);
  roughnessMap.needsUpdate = true;

  return { normalMap, roughnessMap };
}
