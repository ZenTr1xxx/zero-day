import * as THREE from 'three';

export interface CrtGlassUniforms {
  [uniform: string]: THREE.IUniform<unknown>;
  uTime: THREE.IUniform<number>;
  uPulse: THREE.IUniform<number>;
  uReducedMotion: THREE.IUniform<number>;
  uAccentColor: THREE.IUniform<THREE.Color>;
  uCoreColor: THREE.IUniform<THREE.Color>;
}

export interface CrtGlassDome {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  uniforms: CrtGlassUniforms;
  dispose: () => void;
}

const VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewDir;

  void main() {
    vUv = uv;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vNormalView = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  precision mediump float;

  uniform float uTime;
  uniform float uPulse;
  uniform float uReducedMotion;
  uniform vec3 uAccentColor;
  uniform vec3 uCoreColor;

  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewDir;

  // Rounded-box signed distance in normalized [-1, 1] screen space
  float roundedBoxMask(vec2 p, vec2 b, float r) {
    vec2 q = abs(p) - b + vec2(r);
    return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
  }

  void main() {
    vec2 p = vUv * 2.0 - 1.0;

    // Smooth clip inside rounded CRT tube rim
    float dist = roundedBoxMask(p, vec2(0.995, 0.995), 0.085);
    if (dist > 0.008) discard;

    vec3 N = normalize(vNormalView);
    vec3 V = normalize(vViewDir);
    float ndotv = clamp(dot(N, V), 0.0, 1.0);

    // 1. Curved glass Fresnel & dual crisp studio specular reflections across the convex dome
    float fresnel = pow(1.0 - ndotv, 2.4);

    vec3 L1 = normalize(vec3(-0.42, 0.58, 0.72));
    vec3 H1 = normalize(L1 + V);
    float spec1 = pow(max(dot(N, H1), 0.0), 28.0);
    float broadSheen = pow(max(dot(N, H1), 0.0), 5.0);

    vec3 L2 = normalize(vec3(0.58, 0.34, 0.74));
    vec3 H2 = normalize(L2 + V);
    float spec2 = pow(max(dot(N, H2), 0.0), 24.0);

    // Sweeping convex upper-dome reflection band that glides as the monitor tilts
    float domeArc = smoothstep(0.18, 0.88, vUv.y) * smoothstep(0.96, 0.42, abs(p.x));
    float specTotal = spec1 * 0.34 + broadSheen * 0.13 * domeArc + spec2 * 0.16;

    // 2. Tighter curved CRT glass-edge dark vignette (thick tube edge without dimming header corners)
    float edgeDark = smoothstep(-0.13, 0.0, dist);
    float radialDark = smoothstep(0.74, 1.32, length(p * vec2(0.94, 1.02)));
    float vignette = clamp(edgeDark * 0.66 + radialDark * 0.26, 0.0, 0.78);

    // 3. Subtle CRT phosphor scanlines + faint slow vertical refresh sweep
    float motion = 1.0 - uReducedMotion;
    float scanWave = 0.5 + 0.5 * sin(vUv.y * 510.0 * 3.14159);
    float scanDark = scanWave * 0.08;

    // Gentle rolling CRT refresh band (~6.2s period)
    float sweepPos = fract(uTime * 0.16);
    float sweepDist = abs(fract(vUv.y + sweepPos) - 0.5);
    float refreshBand = exp(-sweepDist * 24.0) * 0.065 * motion;

    // Very gentle organic phosphor hum (<= 2% alpha shift, never harsh flickering)
    float hum = (0.5 + 0.5 * sin(uTime * 11.5) * cos(uTime * 4.7)) * 0.018 * motion;

    // 4. Inner rim green phosphor glow (reacts to Timing Lock hits / patch seals via uPulse)
    float rimGlow = fresnel * (0.18 + uPulse * 0.26);
    float pulseWash = uPulse * 0.09 * (1.0 - radialDark * 0.5);

    // Combine reflective/phosphor highlights and darkening glass-edge vignette
    vec3 sheenTint = mix(uAccentColor, uCoreColor, 0.76);
    vec3 darkCol = vec3(0.01, 0.03, 0.016);
    float darkWeight = vignette + scanDark * (1.0 - vignette * 0.5);
    float lightWeight = clamp(specTotal + refreshBand + rimGlow + pulseWash + hum, 0.0, 0.62);

    float blendRatio = clamp(lightWeight / max(darkWeight + lightWeight, 0.001), 0.0, 1.0);
    vec3 outRgb = mix(darkCol, sheenTint, blendRatio);
    float outAlpha = clamp(darkWeight * 0.82 + lightWeight, 0.0, 0.88);

    // Feather outer rounded rim smoothly into the bezel collar
    float rimFeather = 1.0 - smoothstep(-0.018, 0.008, dist);
    gl_FragColor = vec4(outRgb, outAlpha * rimFeather);
  }
`;

/**
 * Builds a physically convex 3D CRT glass dome (24x18 subdivided surface)
 * that bulges smoothly forward toward the viewer, rendering dynamic curved
 * studio reflections, thick tube-edge vignette, faint scanlines, and a subtle
 * phosphor refresh sweep at renderOrder = 2.
 */
export function buildCrtGlassDome(
  width: number,
  height: number,
  bulgeDepth = 28,
): CrtGlassDome {
  const segX = 24;
  const segY = 18;
  const geom = new THREE.PlaneGeometry(width, height, segX, segY);
  const pos = geom.attributes.position as THREE.BufferAttribute;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const u = x / (width * 0.5); // -1..1
    const v = y / (height * 0.5); // -1..1
    // Smooth convex pillow curvature matching real glass cathode-ray tubes
    const u2 = Math.min(1, u * u);
    const v2 = Math.min(1, v * v);
    const pillow = (1 - u2 * 0.86) * (1 - v2 * 0.86);
    // Slight smooth falloff at corners so dome tucks seamlessly behind the inner bezel rim
    const z = Math.max(0, bulgeDepth * pillow - 1.5);
    pos.setZ(i, z);
  }
  pos.needsUpdate = true;
  geom.computeVertexNormals();

  const uniforms: CrtGlassUniforms = {
    uTime: { value: 0 },
    uPulse: { value: 0 },
    uReducedMotion: { value: 0 },
    uAccentColor: { value: new THREE.Color('#22C55E') },
    uCoreColor: { value: new THREE.Color('#ECFFF2') },
  };

  const mat = new THREE.ShaderMaterial({
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    uniforms,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.FrontSide,
  });

  const mesh = new THREE.Mesh(geom, mat);
  mesh.renderOrder = 2;

  const dispose = () => {
    geom.dispose();
    mat.dispose();
  };

  return { mesh, uniforms, dispose };
}
