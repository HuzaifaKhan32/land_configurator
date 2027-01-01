import * as THREE from 'three';
import {
  AL_JANNAT_VILLAGE_POLYGON_WORLD,
  BEHIND_COMPOUND_POLYGON,
  SARENA_CITY_BOUNDARY_POLYGON,
} from '@/data/nearbyProjects';
import type { RoadSegment2D } from '@/lib/desertRoads';
import { GOLDEN_SUN_DIR } from '@/lib/skyHdri';

export const TERRAIN_CENTER_X = -20;
export const TERRAIN_CENTER_Z = -95;
export const TERRAIN_HALF_SPAN = 4200; // Total 8400 x 8400 m

export const HERO_CLIFF_CENTER: [number, number] = [-445, 450];

export const PLANT_MASK_MIN_X = -1200;
export const PLANT_MASK_MAX_X = 1150;
export const PLANT_MASK_MIN_Z = -1200;
export const PLANT_MASK_MAX_Z = 1200;
export const PLANT_MASK_SPAN_X = PLANT_MASK_MAX_X - PLANT_MASK_MIN_X;
export const PLANT_MASK_SPAN_Z = PLANT_MASK_MAX_Z - PLANT_MASK_MIN_Z;

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function pointToSegDist(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number
): number {
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-6) return Math.hypot(px - ax, pz - az);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / lenSq));
  return Math.hypot(px - (ax + t * dx), pz - (az + t * dz));
}

function isPointInPolygon(x: number, z: number, poly: Array<[number, number]>): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i];
    const [xj, zj] = poly[j];
    const intersect = zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function isInsidePolygonWithMargin(
  x: number,
  z: number,
  poly: Array<[number, number]>,
  margin = 0
): boolean {
  if (isPointInPolygon(x, z, poly)) return true;
  if (margin <= 0) return false;
  for (let i = 0; i < poly.length; i++) {
    const [ax, az] = poly[i];
    const [bx, bz] = poly[(i + 1) % poly.length];
    if (pointToSegDist(x, z, ax, az, bx, bz) < margin) return true;
  }
  return false;
}

// Fast deterministic 2D noise helpers for mountain displacement
function hash2(ix: number, iz: number, seed: number): number {
  let n =
    Math.imul(ix, 374761393) +
    Math.imul(iz, 668265263) +
    Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function vNoise2(x: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const u = fx * fx * (3 - 2 * fx);
  const v = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz, seed);
  const b = hash2(ix + 1, iz, seed);
  const c = hash2(ix, iz + 1, seed);
  const d = hash2(ix + 1, iz + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm3(x: number, z: number, seed: number): number {
  return (
    vNoise2(x, z, seed) * 0.56 +
    vNoise2(x * 2.07 + 11.3, z * 2.07 - 5.7, seed + 17) * 0.29 +
    vNoise2(x * 4.21 - 3.9, z * 4.21 + 8.1, seed + 53) * 0.15
  );
}

/**
 * 4-octave ridged multifractal turning smooth hills into jagged mountain ridges.
 */
function ridgedMultifractal(x: number, z: number, seed: number): number {
  let sum = 0;
  let amp = 0.52;
  let freq = 1.0;
  let weight = 1.0;
  for (let i = 0; i < 4; i++) {
    const n = vNoise2(x * freq + i * 7.3, z * freq - i * 4.9, seed + i * 31);
    let signal = 1.0 - Math.abs(n * 2.0 - 1.0);
    signal = signal * signal * weight;
    weight = Math.max(0.22, Math.min(1.0, signal * 1.75));
    sum += signal * amp;
    freq *= 2.08;
    amp *= 0.48;
  }
  return sum;
}

/**
 * Step 1: Unified height function with:
 *  - Flat playable estate, Village, Sarina City, Behind Compound & highway corridors
 *  - Hero Sun-Blocking Cliff at [-445, 450] (100-120m craggy ridge)
 *  - 360-degree encircling mountain ranges rising from foothills to 140-360m peaks
 */
export function getTerrainHeight(
  x: number,
  z: number,
  clearance: number,
  baseY: number,
  outerRoadSegments: RoadSegment2D[]
): number {
  // Strictly keep playable plots and neighboring compounds flat at baseY
  if (
    isInsidePolygonWithMargin(x, z, SARENA_CITY_BOUNDARY_POLYGON, 20) ||
    isInsidePolygonWithMargin(x, z, AL_JANNAT_VILLAGE_POLYGON_WORLD, 20) ||
    isInsidePolygonWithMargin(x, z, BEHIND_COMPOUND_POLYGON, 20)
  ) {
    return baseY;
  }

  // Highway corridor pass so roads never clip into hills or mountains
  let minRoadEdge = Infinity;
  for (let i = 0; i < outerRoadSegments.length; i++) {
    const s = outerRoadSegments[i];
    const d = pointToSegDist(x, z, s.ax, s.az, s.bx, s.bz) - s.halfWidth;
    if (d < minRoadEdge) minRoadEdge = d;
  }
  if (minRoadEdge <= 70) {
    return baseY;
  }
  const roadFade = smoothstep(70, 155, minRoadEdge);

  const effectiveClearance = Math.min(clearance, Math.max(0, minRoadEdge - 6));
  if (effectiveClearance <= 14) {
    return baseY;
  }

  const padBlend = smoothstep(14, 72, effectiveClearance) * roadFade;

  // 1) Hero Sun-Blocking Cliff at [-445, 450] (elongated perpendicular to sun direction)
  let cliffHeight = 0;
  {
    const cdx = x - HERO_CLIFF_CENTER[0];
    const cdz = z - HERO_CLIFF_CENTER[1];
    // Ridge axis roughly perpendicular to GOLDEN_SUN_DIR (-0.62, 0.72)
    const u = cdx * 0.75 + cdz * 0.66;
    const v = -cdx * 0.66 + cdz * 0.75;
    const ellipDist = Math.hypot(u / 170.0, v / 92.0);
    if (ellipDist < 1.35) {
      const cliffEnv = Math.pow(Math.max(0, 1.0 - ellipDist / 1.32), 1.45);
      const warp = (fbm3(x * 0.0085, z * 0.0085, 223) - 0.5) * 28.0;
      const ridge = ridgedMultifractal(x * 0.0072 + warp * 0.015, z * 0.0072 - warp * 0.012, 313);
      let h = cliffEnv * (68 + ridge * 64);
      // Terraced cliff ledges for dramatic golden-hour sunlight & shadow strata
      if (h > 14) {
        const terrace = 14;
        const tf = h / terrace;
        const frac = tf - Math.floor(tf);
        h = (Math.floor(tf) + smoothstep(0.58, 1.0, frac)) * terrace;
      }
      cliffHeight = h * roadFade;
    }
  }

  // 2) Rolling valley dunes & foothills
  const duneWaves =
    Math.sin(x * 0.011 + z * 0.008) * 1.15 +
    Math.cos(x * 0.007 - z * 0.012) * 0.85;
  const valleyMicro = (fbm3(x * 0.0038, z * 0.0038, 107) - 0.45) * 9.0;

  // 3) 360-degree encircling mountain ranges (foothills 520..1200m, tall peaks 1200..3900m)
  const rad = Math.hypot(x - TERRAIN_CENTER_X, z - TERRAIN_CENTER_Z);
  const foothillMask = smoothstep(520, 1220, rad);
  const mountainMask = smoothstep(1050, 2550, rad);
  const outerRangeMask = smoothstep(1950, 3850, rad);

  // Domain-warped coordinates for organic alpine ridgelines
  const wx = x * 0.00082 + (fbm3(x * 0.00045, z * 0.00045, 41) - 0.5) * 0.72;
  const wz = z * 0.00082 + (fbm3(x * 0.00045 + 19.3, z * 0.00045 - 11.7, 73) - 0.5) * 0.72;
  const primaryRidge = ridgedMultifractal(wx, wz, 157);
  const secondaryRidge = ridgedMultifractal(wx * 2.15 + 5.2, wz * 2.15 - 3.8, 281);

  const foothillH = foothillMask * (18 + primaryRidge * 68);
  const alpineH = mountainMask * (58 + primaryRidge * 195 + secondaryRidge * 82);
  const skylineH = outerRangeMask * (38 + primaryRidge * 125);

  const combinedRange = (foothillH * 0.65 + alpineH * 0.92 + skylineH * 0.45) * padBlend;
  const rawTotal = padBlend * (duneWaves + valleyMicro * smoothstep(32, 160, effectiveClearance)) + combinedRange;

  // Blend Hero Cliff cleanly with the mountain range so it always peaks strongly at ~105-120m
  return baseY + Math.max(rawTotal, cliffHeight);
}

/**
 * Maps normalized grid axis t in [-1, 1] non-uniformly so vertices are dense
 * around the estate, Oasis Lake, and Hero Cliff (~15-28m) while stretching
 * seamlessly out to +-4200m (8400x8400 total).
 */
function mapRadialAxis(t: number): number {
  const s = Math.sign(t);
  const a = Math.abs(t);
  return s * (0.28 * a + 0.72 * Math.pow(a, 2.15)) * TERRAIN_HALF_SPAN;
}

export function buildExpandedTerrainGeometry(
  baseY: number,
  clearanceField: { getClearanceMeters: (x: number, z: number) => number },
  outerRoadSegments: RoadSegment2D[],
  isMobile: boolean
): THREE.BufferGeometry {
  const segs = isMobile ? 56 : 112;
  const geo = new THREE.PlaneGeometry(2, 2, segs, segs);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute;

  for (let i = 0; i < pos.count; i++) {
    const nx = pos.getX(i); // [-1..1]
    const nz = pos.getZ(i); // [-1..1]
    const wx = TERRAIN_CENTER_X + mapRadialAxis(nx);
    const wz = TERRAIN_CENTER_Z + mapRadialAxis(nz);

    const clearance = clearanceField.getClearanceMeters(wx, wz);
    const wy = getTerrainHeight(wx, wz, clearance, baseY, outerRoadSegments);

    pos.setXYZ(i, wx, wy, wz);
    // World-space planar UVs for consistent sand ripple scale everywhere
    uv.setXY(i, wx / 115.0, wz / 115.0);
  }

  pos.needsUpdate = true;
  uv.needsUpdate = true;
  geo.computeVertexNormals();

  if (isMobile) {
    // Bake rock/moss/snow/valley-sand biomes into linear vertex colors on mobile
    // to eliminate all per-pixel FBM/sin/pow/exp terrain noise ALU on phone GPUs.
    const normalAttr = geo.getAttribute('normal') as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const sunLen = Math.hypot(GOLDEN_SUN_DIR.x, GOLDEN_SUN_DIR.y, GOLDEN_SUN_DIR.z) || 1;
    const sx = GOLDEN_SUN_DIR.x / sunLen;
    const sy = GOLDEN_SUN_DIR.y / sunLen;
    const sz = GOLDEN_SUN_DIR.z / sunLen;
    const mixVal = (a: number, b: number, t: number) => a + (b - a) * t;
    const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

    for (let i = 0; i < pos.count; i++) {
      const wx = pos.getX(i);
      const wy = pos.getY(i);
      const wz = pos.getZ(i);
      const nx = normalAttr.getX(i);
      const ny = clamp01(normalAttr.getY(i));
      const nz = normalAttr.getZ(i);

      const alt = wy - baseY;
      const slope = 1.0 - ny;
      const macroN = fbm3(wx * 0.0045, wz * 0.0045, 193);
      const medN = fbm3(wx * 0.018, wz * 0.018, 251);
      const sunDot = nx * sx + ny * sy + nz * sz;

      // 1) Base warm valley sand (linearized to match desktop sandTex * sandTint)
      const sandT = clamp01(macroN * 0.7 + medN * 0.3);
      let r = mixVal(0.58, 0.46, sandT);
      let g = mixVal(0.44, 0.34, sandT);
      let b = mixVal(0.26, 0.19, sandT);

      // 2) Broad lush valley & foothill olive-emerald greenery (alt 0..145m, gentle slopes)
      const valleyGreenAlt = (1.0 - smoothstep(95.0, 155.0, alt)) * smoothstep(-2.0, 1.5, alt);
      const valleyGreenSlope = 1.0 - smoothstep(0.24, 0.50, slope);
      const shadeFace = clamp01(0.55 - sunDot * 0.55);
      const valleyPatch = smoothstep(0.32, 0.76, macroN * 0.58 + medN * 0.42 + shadeFace * 0.14);
      const mossMask = clamp01(valleyGreenAlt * valleyGreenSlope * (0.34 + 0.66 * valleyPatch));
      const mossT = clamp01(medN);
      const mossW = mossMask * 0.76;
      r = mixVal(r, mixVal(0.075, 0.20, mossT), mossW);
      g = mixVal(g, mixVal(0.145, 0.29, mossT), mossW);
      b = mixVal(b, mixVal(0.042, 0.085, mossT), mossW);

      // 3) Stratified sandstone/slate rock on steeper slopes, cliffs & higher elevations
      const strata = Math.sin(wy * 0.36 + medN * 4.2 + macroN * 2.4) * 0.5 + 0.5;
      const rockSlope = smoothstep(0.14, 0.40, slope);
      const rockAlt = smoothstep(18.0, 82.0, alt) * 0.65;
      const rockMask = clamp01(
        Math.max(rockSlope, rockAlt * smoothstep(0.05, 0.24, slope + medN * 0.12))
      );
      const rockMix = clamp01(strata * 0.68 + macroN * 0.24);
      const rockDarkW = smoothstep(0.42, 0.78, slope) * 0.25;
      const rr = mixVal(mixVal(0.21, 0.38, rockMix), 0.11, rockDarkW);
      const rg = mixVal(mixVal(0.18, 0.26, rockMix), 0.09, rockDarkW);
      const rb = mixVal(mixVal(0.16, 0.16, rockMix), 0.085, rockDarkW);
      const rockW = rockMask * 0.94;
      r = mixVal(r, rr, rockW);
      g = mixVal(g, rg, rockW);
      b = mixVal(b, rb, rockW);

      // 4) High-altitude sunlit snow on peaks & gentler alpine shelves
      const snowAlt = smoothstep(145.0 + macroN * 42.0, 215.0 + medN * 36.0, alt);
      const snowSlope = smoothstep(0.36, 0.64, ny + (medN - 0.5) * 0.22);
      const snowMask = clamp01(snowAlt * snowSlope) * 0.96;
      const snowSun = clamp01(0.45 + sunDot * 0.55);
      r = mixVal(r, mixVal(0.76, 0.98, snowSun), snowMask);
      g = mixVal(g, mixVal(0.80, 0.95, snowSun), snowMask);
      b = mixVal(b, mixVal(0.86, 0.90, snowSun), snowMask);

      colors[i * 3] = r;
      colors[i * 3 + 1] = g;
      colors[i * 3 + 2] = b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }

  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

export interface ProceduralTerrainMaterialOptions {
  sandTex: THREE.CanvasTexture;
  normalTex: THREE.CanvasTexture | null;
  roughnessTex: THREE.CanvasTexture | null;
  grassTex: THREE.CanvasTexture;
  maskTex: THREE.DataTexture;
  baseY: number;
  isMobile: boolean;
}

/**
 * Step 2: Procedural world-space Rock, Moss, Snow, Wet Lake Shoreline &
 * Golden-Hour Valley Mist shader injected into Three.js PBR lighting.
 */
export function createProceduralTerrainMaterial(
  opts: ProceduralTerrainMaterialOptions
): THREE.MeshStandardMaterial | THREE.MeshLambertMaterial {
  const { sandTex, normalTex, roughnessTex, grassTex, maskTex, baseY, isMobile } = opts;

  if (isMobile) {
    const mobileMat = new THREE.MeshLambertMaterial({
      map: sandTex,
      vertexColors: true,
    });

    mobileMat.customProgramCacheKey = () => 'terrain-rock-moss-snow-v3-mobile';

    mobileMat.onBeforeCompile = (shader) => {
      shader.uniforms.uPlantMask = { value: maskTex };
      shader.uniforms.uPlantGrass = { value: grassTex };
      shader.uniforms.uPlantBounds = {
        value: new THREE.Vector4(
          PLANT_MASK_MIN_X,
          PLANT_MASK_MIN_Z,
          1 / PLANT_MASK_SPAN_X,
          1 / PLANT_MASK_SPAN_Z
        ),
      };

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
varying vec3 vTerrainWorldPos;`
        )
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
vTerrainWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
uniform sampler2D uPlantMask;
uniform sampler2D uPlantGrass;
uniform vec4 uPlantBounds;
varying vec3 vTerrainWorldPos;`
        )
        .replace(
          '#include <color_fragment>',
          `vec3 twp = vTerrainWorldPos;
float sandDetail = clamp(dot(diffuseColor.rgb, vec3(0.333)) * 1.45, 0.0, 1.0);
vec3 col = vColor * mix(0.86, 1.14, sandDetail);
vec2 plantUv = (twp.xz - uPlantBounds.xy) * uPlantBounds.zw;
if (plantUv.x >= 0.0 && plantUv.x <= 1.0 && plantUv.y >= 0.0 && plantUv.y <= 1.0) {
  vec2 masks = texture2D(uPlantMask, plantUv).rg;
  float combinedMask = max(masks.g, masks.r * 0.94);
  if (combinedMask > 0.015) {
    vec4 gSample = texture2D(uPlantGrass, twp.xz * 0.042);
    vec3 gLin = gSample.rgb * gSample.rgb;
    vec3 meadowCol = mix(gLin, vec3(0.14, 0.23, 0.07), 0.28);
    float greenBlend = smoothstep(0.08, 0.62, combinedMask + (gSample.a - 0.5) * 0.30) * 0.78;
    col = mix(col, meadowCol, greenBlend);
  }
}
diffuseColor.rgb = col;`
        );
    };

    return mobileMat;
  }

  const mat = new THREE.MeshStandardMaterial({
    map: sandTex,
    normalMap: normalTex,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughness: 1.0,
    roughnessMap: roughnessTex,
    metalness: 0.01,
    envMapIntensity: 0.28,
  });

  mat.customProgramCacheKey = () =>
    `terrain-rock-moss-snow-v2-${isMobile ? 'mobile' : 'desktop'}`;

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uPlantMask = { value: maskTex };
    shader.uniforms.uPlantGrass = { value: grassTex };
    shader.uniforms.uPlantBounds = {
      value: new THREE.Vector4(
        PLANT_MASK_MIN_X,
        PLANT_MASK_MIN_Z,
        1 / PLANT_MASK_SPAN_X,
        1 / PLANT_MASK_SPAN_Z
      ),
    };
    shader.uniforms.uSunDir = { value: GOLDEN_SUN_DIR.clone() };
    shader.uniforms.uBaseY = { value: baseY };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vTerrainWorldPos;
varying vec3 vTerrainWorldNormal;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
vec4 tWp = modelMatrix * vec4(transformed, 1.0);
vTerrainWorldPos = tWp.xyz;
vTerrainWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform sampler2D uPlantMask;
uniform sampler2D uPlantGrass;
uniform vec4 uPlantBounds;
uniform vec3 uSunDir;
uniform float uBaseY;
varying vec3 vTerrainWorldPos;
varying vec3 vTerrainWorldNormal;

float terrHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float terrNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(terrHash(i), terrHash(i + vec2(1.0, 0.0)), f.x),
    mix(terrHash(i + vec2(0.0, 1.0)), terrHash(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

float terrFbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < ${isMobile ? 2 : 3}; i++) {
    v += a * terrNoise(p);
    p *= 2.13;
    a *= 0.48;
  }
  return v;
}`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
vec3 twp = vTerrainWorldPos;
vec3 twn = normalize(vTerrainWorldNormal);
float alt = twp.y - uBaseY;
float slope = 1.0 - clamp(twn.y, 0.0, 1.0);

float macroN = terrFbm(twp.xz * 0.0045);
float medN = terrFbm(twp.xz * 0.022);
float fineN = terrNoise(twp.xz * 0.095);

// 1) Base warm valley desert sand (linearized from existing sandTex)
vec3 sandTint = mix(vec3(0.95, 0.87, 0.72), vec3(0.84, 0.72, 0.54), macroN * 0.7 + medN * 0.3);
vec3 col = diffuseColor.rgb * sandTint;
float terrainRough = 0.92;

// 2) Plant understory & lush natural valley meadow patches from mask texture
vec2 plantUv = (twp.xz - uPlantBounds.xy) * uPlantBounds.zw;
if (plantUv.x >= 0.0 && plantUv.x <= 1.0 && plantUv.y >= 0.0 && plantUv.y <= 1.0) {
  vec2 masks = texture2D(uPlantMask, plantUv).rg;
  float combinedMask = max(masks.g, masks.r * 0.94);
  if (combinedMask > 0.015) {
    vec4 gSample = texture2D(uPlantGrass, twp.xz * 0.042);
    vec3 gLin = pow(gSample.rgb, vec3(2.2));
    vec3 orchardOlive = vec3(0.14, 0.23, 0.07);
    vec3 meadowCol = mix(gLin, orchardOlive, 0.28);
    float greenBlend = smoothstep(0.08, 0.62, combinedMask + (gSample.a - 0.5) * 0.30) * 0.78;
    col = mix(col, meadowCol, greenBlend);
    terrainRough = mix(terrainRough, 0.80, greenBlend);
  }
}

// 3) Broad lush valley & foothill olive-emerald greenery (alt 0..145m, gentle slopes)
float valleyGreenAlt = (1.0 - smoothstep(95.0, 155.0, alt)) * smoothstep(-2.0, 1.5, alt);
float valleyGreenSlope = 1.0 - smoothstep(0.24, 0.50, slope);
float shadeFace = clamp(0.55 - dot(twn, normalize(uSunDir)) * 0.55, 0.0, 1.0);
float valleyPatch = smoothstep(0.32, 0.76, macroN * 0.58 + medN * 0.42 + shadeFace * 0.14);
float mossMask = clamp(valleyGreenAlt * valleyGreenSlope * (0.34 + 0.66 * valleyPatch), 0.0, 0.88);
vec3 mossDark = vec3(0.075, 0.145, 0.042);
vec3 mossLight = vec3(0.20, 0.29, 0.085);
vec3 mossCol = mix(mossDark, mossLight, clamp(medN * 0.62 + fineN * 0.38, 0.0, 1.0));
col = mix(col, mossCol, mossMask * 0.76);
terrainRough = mix(terrainRough, 0.79, mossMask * 0.68);

// 5) Stratified craggy rock on steeper slopes, cliffs & higher elevations
float strata = sin(twp.y * 0.36 + medN * 4.2 + macroN * 2.4) * 0.5 + 0.5;
float fineStrata = sin(twp.y * 1.15 + fineN * 2.8) * 0.5 + 0.5;
float rockSlope = smoothstep(0.14, 0.40, slope);
float rockAlt = smoothstep(18.0, 82.0, alt) * 0.65;
float rockMask = clamp(max(rockSlope, rockAlt * smoothstep(0.05, 0.24, slope + medN * 0.12)), 0.0, 1.0);
vec3 rockSandstone = vec3(0.38, 0.26, 0.16);
vec3 rockSlate = vec3(0.21, 0.18, 0.16);
vec3 rockDark = vec3(0.11, 0.09, 0.085);
vec3 rockCol = mix(rockSlate, rockSandstone, strata * 0.68 + macroN * 0.24);
rockCol = mix(rockCol, rockDark, (1.0 - fineStrata) * 0.28 + smoothstep(0.42, 0.78, slope) * 0.25);
col = mix(col, rockCol, rockMask * 0.94);
terrainRough = mix(terrainRough, 0.89, rockMask);

// 6) High-altitude sunlit snow on peaks & gentler alpine shelves
float snowAlt = smoothstep(145.0 + macroN * 42.0, 215.0 + medN * 36.0, alt);
float snowSlope = smoothstep(0.36, 0.64, twn.y + (medN - 0.5) * 0.22);
float snowMask = clamp(snowAlt * snowSlope, 0.0, 0.96);
vec3 snowCol = mix(vec3(0.76, 0.80, 0.86), vec3(0.98, 0.95, 0.90), clamp(0.45 + dot(twn, normalize(uSunDir)) * 0.55, 0.0, 1.0));
col = mix(col, snowCol, snowMask);
terrainRough = mix(terrainRough, 0.42, snowMask);

// 7) Subtle height-stratified golden valley mist so distant mountain ranges layer cleanly
float camDist = length(twp - cameraPosition);
float distHaze = smoothstep(460.0, 3200.0, camDist);
float heightDecay = exp(-max(0.0, alt) * 0.011);
float mistFactor = clamp(distHaze * heightDecay * 0.68, 0.0, 0.68);
float sunAlign = max(dot(normalize(twp - cameraPosition), normalize(uSunDir)), 0.0);
vec3 valleyMist = mix(vec3(0.78, 0.66, 0.52), vec3(1.02, 0.78, 0.48), pow(sunAlign, 4.0) * 0.75);
col = mix(col, valleyMist, mistFactor);

diffuseColor.rgb = col;
float procDetailBump = (strata * 0.5 + fineStrata * 0.5) * rockMask + fineN * 0.25;`
      );

    if (!isMobile) {
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
roughnessFactor = mix(roughnessFactor, terrainRough, 0.85);`
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
float dBx = dFdx(procDetailBump);
float dBy = dFdy(procDetailBump);
normal = normalize(normal - vec3(dBx, dBy, 0.0) * (0.28 + 0.55 * rockMask));`
        );
    }
  };

  return mat;
}
