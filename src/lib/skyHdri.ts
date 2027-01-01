import * as THREE from 'three';

/**
 * Shared golden-hour sun position (~18.6 deg elevation in the WSW sky).
 * Cross-lights the estate plots, backlights wildflowers/grass for SSS,
 * positions the Hero Cliff between the sun and Oasis Lake, and drives
 * forward-scattered golden mist over the water.
 */
export const GOLDEN_SUN_POSITION: [number, number, number] = [-390, 200, 450];

export const GOLDEN_SUN_DIR = new THREE.Vector3(
  GOLDEN_SUN_POSITION[0],
  GOLDEN_SUN_POSITION[1],
  GOLDEN_SUN_POSITION[2]
).normalize();

const HDRI_SKY_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const HDRI_SKY_FRAG = /* glsl */ `
  uniform vec3 uSunDir;
  varying vec3 vDir;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float valueNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
    for (int i = 0; i < 4; i++) {
      v += a * valueNoise(p);
      p = rot * p * 2.04 + vec2(3.7, -1.9);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 d = normalize(vDir);
    vec3 sun = normalize(uSunDir);
    float h = clamp(d.y, -1.0, 1.0);
    float sunDot = max(dot(d, sun), 0.0);

    // Physical golden-hour Rayleigh gradient (linear HDR)
    vec3 zenithCol = vec3(0.09, 0.23, 0.48);
    vec3 midSkyCol = vec3(0.42, 0.52, 0.66);
    vec3 peachCol = vec3(0.95, 0.62, 0.36);
    vec3 horizonCol = vec3(1.18, 0.80, 0.46);
    vec3 groundBounce = vec3(0.36, 0.25, 0.14);

    vec3 sky = mix(horizonCol, peachCol, smoothstep(0.0, 0.16, max(h, 0.0)));
    sky = mix(sky, midSkyCol, smoothstep(0.10, 0.42, max(h, 0.0)));
    sky = mix(sky, zenithCol, smoothstep(0.32, 0.88, max(h, 0.0)));

    // Azimuthal warm scatter glow toward the setting sun
    float warmBand = pow(sunDot, 3.0) * (1.0 - smoothstep(0.0, 0.55, max(h, 0.0)));
    sky += vec3(0.75, 0.38, 0.14) * warmBand * 0.65;

    // Wispy sunlit cirrus & golden-hour cumulus clouds above horizon
    if (h > 0.015) {
      vec2 cloudUv = d.xz / (h + 0.18) * 1.15;
      float c1 = fbm(cloudUv + vec2(2.4, -1.2));
      float c2 = fbm(cloudUv * 2.3 + vec2(-5.1, 3.4) + c1 * 0.45);
      float wispy = smoothstep(0.48, 0.82, c1 * 0.68 + c2 * 0.32);
      float altFade = smoothstep(0.015, 0.12, h) * (1.0 - smoothstep(0.68, 0.96, h));
      float cloudAlpha = wispy * altFade * 0.62;

      vec3 cloudShadow = vec3(0.46, 0.42, 0.46);
      vec3 cloudLit = vec3(1.45, 0.98, 0.62);
      float rimLight = pow(sunDot, 5.0) * 1.35 + smoothstep(0.28, 0.8, c2) * 0.45;
      vec3 cloudCol = mix(cloudShadow, cloudLit, clamp(0.42 + rimLight, 0.0, 1.0));
      cloudCol += vec3(1.6, 0.95, 0.48) * pow(sunDot, 12.0) * 0.65;

      sky = mix(sky, cloudCol, cloudAlpha);
    }

    // Ground bounce hemisphere for accurate PBR underside lighting
    if (h < 0.0) {
      float gT = smoothstep(0.0, -0.22, h);
      sky = mix(horizonCol * 0.82, groundBounce, gT);
    }

    // Mie golden aureole + true HDR sun disc (values > 1.0 trigger selective bloom & crisp speculars)
    float aureole = pow(sunDot, 48.0) * 1.85 + pow(sunDot, 18.0) * 0.42;
    float sunDisc = smoothstep(0.9986, 0.99965, sunDot) * 15.5;
    vec3 sunTint = vec3(1.0, 0.86, 0.62);
    sky += sunTint * (aureole + sunDisc) * smoothstep(-0.08, 0.02, h);

    gl_FragColor = vec4(sky, 1.0);
  }
`;

export interface GoldenHourSkyHdriResult {
  backgroundTexture: THREE.CubeTexture;
  environmentTexture: THREE.Texture | null;
  dispose: () => void;
}

/**
 * Generates a procedural golden-hour HDRI cubemap (+ PMREM environment map on desktop)
 * on startup. Mobile skips PMREM (uses Lambert materials) and uses 128px cube faces
 * for 4x lower VRAM and faster startup.
 */
export function createGoldenHourSkyHdri(
  gl: THREE.WebGLRenderer,
  isMobile: boolean
): GoldenHourSkyHdriResult {
  const cubeSize = isMobile ? 256 : 512;
  const cubeRT = new THREE.WebGLCubeRenderTarget(cubeSize, {
    type: THREE.HalfFloatType,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
  });

  const skyScene = new THREE.Scene();
  const skyGeo = new THREE.SphereGeometry(50, 32, 24);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    toneMapped: false,
    uniforms: {
      uSunDir: { value: GOLDEN_SUN_DIR.clone() },
    },
    vertexShader: HDRI_SKY_VERT,
    fragmentShader: HDRI_SKY_FRAG,
  });
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  skyScene.add(skyMesh);

  const cubeCamera = new THREE.CubeCamera(0.1, 100, cubeRT);
  const prevTarget = gl.getRenderTarget();
  const prevToneMapping = gl.toneMapping;
  const prevAutoClear = gl.autoClear;

  gl.toneMapping = THREE.NoToneMapping;
  gl.autoClear = true;
  cubeCamera.update(gl, skyScene);
  gl.setRenderTarget(prevTarget);
  gl.toneMapping = prevToneMapping;
  gl.autoClear = prevAutoClear;

  let environmentTexture: THREE.Texture | null = null;
  let envRT: THREE.WebGLRenderTarget | null = null;
  if (!isMobile) {
    const pmrem = new THREE.PMREMGenerator(gl);
    pmrem.compileCubemapShader();
    envRT = pmrem.fromCubemap(cubeRT.texture);
    environmentTexture = envRT.texture;
    pmrem.dispose();
  }

  // Clean up temporary geometry/material immediately
  skyScene.remove(skyMesh);
  skyGeo.dispose();
  skyMat.dispose();

  return {
    backgroundTexture: cubeRT.texture,
    environmentTexture,
    dispose: () => {
      cubeRT.dispose();
      envRT?.dispose();
    },
  };
}
