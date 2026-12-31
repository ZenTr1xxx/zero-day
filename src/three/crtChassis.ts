import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { createPlasticPbrMaps } from './crtStudioEnv';

export const CRT_SCREEN_WIDTH = 680;
export const CRT_SCREEN_HEIGHT = 510;
export const CRT_SCREEN_CENTER_Y = -6;
export const CRT_SCREEN_Z = 18;
// Matches the fitted backward ergonomic tilt of the sculpted Tripo CRT bezel plane
export const CRT_SCREEN_PITCH_RAD = -8.16 * (Math.PI / 180);

// Scales the centered normalized Tripo mesh (cavity ~0.492 x 0.372) snugly around 680 x 510
const MODEL_SCALE = 1390;

export interface CrtTerminalRig {
  rootGroup: THREE.Group;
  screenCenter: THREE.Vector3;
  bounceLight: THREE.PointLight;
  ledMaterials: THREE.MeshStandardMaterial[];
  triggerKeyDip: (code: string) => void;
  updateKeyDips: (dt: number) => boolean;
  dispose: () => void;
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
 * Loads the optimized, screen-excised vintage Tripo CRT terminal (.glb),
 * enriches its satin-matte shell with subtle micro-grain PBR maps, adds the
 * depth-tested NoBlending screen aperture aligned to the bezel's -8.16deg tilt,
 * and mounts a reactive emerald phosphor bounce light + power LED jewel.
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

  gltf.scene.scale.setScalar(MODEL_SCALE);
  gltf.scene.updateMatrixWorld(true);

  gltf.scene.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    obj.renderOrder = 0;

    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const m of mats) {
      if (!(m instanceof THREE.MeshStandardMaterial)) continue;
      // Preserve baked Tripo weathering texture while tuning satin studio response
      m.normalMap = pbrMaps.normalMap;
      m.normalScale.set(0.08, 0.08);
      m.roughnessMap = pbrMaps.roughnessMap;
      m.roughness = 0.78;
      m.metalness = 0.14;
      m.envMapIntensity = 1.05;
      m.needsUpdate = true;
    }
  });

  rootGroup.add(gltf.scene);

  // Subtle reactive emerald LED jewel aligned over the lower-right bezel indicator dot
  const ledMaterials: THREE.MeshStandardMaterial[] = [];
  const ledGeo = new THREE.SphereGeometry(5.0, 12, 10);
  const ledMat = new THREE.MeshStandardMaterial({
    color: 0x4ade80,
    emissive: 0x22c55e,
    emissiveIntensity: 2.2,
    roughness: 0.15,
    metalness: 0.05,
  });
  const ledMesh = new THREE.Mesh(ledGeo, ledMat);
  ledMesh.position.set(
    0.2145 * MODEL_SCALE,
    -0.2705 * MODEL_SCALE,
    0.068 * MODEL_SCALE,
  );
  ledMesh.scale.set(1, 1, 0.55);
  ledMesh.renderOrder = 2;
  rootGroup.add(ledMesh);
  extraGeometries.push(ledGeo);
  extraMaterials.push(ledMat);
  ledMaterials.push(ledMat);

  // =========================================================================
  // DEPTH-TESTED ALPHA-CUTOUT SCREEN APERTURE (renderOrder = 1)
  // Erases the dark interior back-wall behind the excised screen opening so
  // the live CSS3DRenderer TerminalSim shows cleanly through while the solid
  // sculpted front bezel naturally occludes screen edges at every tilt angle.
  // =========================================================================
  const cutoutShape = createRoundedRectShape(
    CRT_SCREEN_WIDTH - 2,
    CRT_SCREEN_HEIGHT - 2,
    26,
    0,
    0,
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
  cutoutMesh.position.set(0, CRT_SCREEN_CENTER_Y, CRT_SCREEN_Z);
  cutoutMesh.rotation.x = CRT_SCREEN_PITCH_RAD;
  cutoutMesh.renderOrder = 1;
  rootGroup.add(cutoutMesh);

  // Matte inner rubber CRT tube gasket sealing the excised mesh seam cleanly
  const gasketOuter = createRoundedRectShape(
    CRT_SCREEN_WIDTH + 34,
    CRT_SCREEN_HEIGHT + 34,
    34,
    0,
    0,
  );
  const gasketHole = new THREE.Path(
    createRoundedRectShape(
      CRT_SCREEN_WIDTH - 4,
      CRT_SCREEN_HEIGHT - 4,
      26,
      0,
      0,
    ).getPoints(16),
  );
  gasketOuter.holes.push(gasketHole);
  const gasketGeo = new THREE.ShapeGeometry(gasketOuter, 12);
  const gasketMat = new THREE.MeshStandardMaterial({
    color: 0x070c09,
    roughness: 0.92,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });
  const gasketMesh = new THREE.Mesh(gasketGeo, gasketMat);
  gasketMesh.position.set(0, CRT_SCREEN_CENTER_Y, CRT_SCREEN_Z + 1);
  gasketMesh.rotation.x = CRT_SCREEN_PITCH_RAD;
  gasketMesh.renderOrder = 2;
  rootGroup.add(gasketMesh);
  extraGeometries.push(gasketGeo);
  extraMaterials.push(gasketMat);

  // =========================================================================
  // REACTIVE EMERALD PHOSPHOR BOUNCE LIGHT (illuminates sculpted inner bezel)
  // =========================================================================
  const bounceLight = new THREE.PointLight(0x22c55e, 3.2, 1200, 1.4);
  bounceLight.position.set(0, CRT_SCREEN_CENTER_Y + 20, 190);
  rootGroup.add(bounceLight);

  // Unified sculpted chassis keyboard (no separate keycap meshes to dip)
  const triggerKeyDip = (_code: string) => {};
  const updateKeyDips = (_dt: number): boolean => false;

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
