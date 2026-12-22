'use client';

import { memo, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { NearbyFarmhouses } from '@/components/NearbyFarmhouses';
import {
  SOCIETY_CLEARANCE,
  buildRoadNetwork,
  createDirtTrackTexture,
  type RoadSegment2D,
} from '@/lib/desertRoads';
import {
  createDatePalmGeometries,
  createDesertAcaciaGeometries,
  createDesertRockGeometry,
  createDesertShrubGeometry,
  createRuralDesertHouseGeometries,
} from '@/lib/foliageGeometries';
import { createAsphaltRoadMaterial } from '@/lib/roadMaterial';
import type { SceneBoundsInfo } from '@/types/plot';

interface SurroundingLandscapeProps {
  sceneBounds: SceneBoundsInfo;
  sceneRoot: THREE.Object3D;
}

const noopRaycast = () => null;

const TERRAIN_CENTER_X = -20;
const TERRAIN_CENTER_Z = -95;
const SARENA_CITY_X = 10;
const SARENA_CITY_Z = 232;

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let cachedDesertSandTexture: THREE.CanvasTexture | null = null;

/**
 * Generates (once) a compact, seamless 512x512 wind-rippled Gadap desert sand
 * texture to keep mobile GPU memory and texture bandwidth lightweight.
 */
function createDesertSandTexture(maxAnisotropy: number): THREE.CanvasTexture {
  if (cachedDesertSandTexture) {
    const targetAniso = Math.min(maxAnisotropy, 8);
    if (cachedDesertSandTexture.anisotropy !== targetAniso) {
      cachedDesertSandTexture.anisotropy = targetAniso;
      cachedDesertSandTexture.needsUpdate = true;
    }
    return cachedDesertSandTexture;
  }

  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#DFBE8E';
  ctx.fillRect(0, 0, size, size);

  const rng = createRng(741953);

  const patchColors = [
    'rgba(204, 164, 110, 0.22)',
    'rgba(233, 207, 166, 0.24)',
    'rgba(195, 150, 96, 0.16)',
    'rgba(214, 177, 124, 0.20)',
  ];
  for (let i = 0; i < 120; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const rx = 18 + rng() * 52;
    const ry = 12 + rng() * 38;
    const rot = rng() * Math.PI;
    ctx.fillStyle = patchColors[Math.floor(rng() * patchColors.length)];
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        if (
          x + ox + rx < 0 ||
          x + ox - rx > size ||
          y + oy + ry < 0 ||
          y + oy - ry > size
        ) {
          continue;
        }
        ctx.beginPath();
        ctx.ellipse(x + ox, y + oy, rx, ry, rot, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  const rippleRows = 44;
  for (let r = 0; r < rippleRows; r++) {
    const baseY = (r / rippleRows) * size + (rng() - 0.5) * 4;
    const amp = 2.5 + rng() * 4.5;
    const freq = (2 + Math.floor(rng() * 3)) * ((Math.PI * 2) / size);
    const phase = rng() * Math.PI * 2;

    ctx.strokeStyle = `rgba(238, 216, 180, ${0.14 + rng() * 0.12})`;
    ctx.lineWidth = 1.2 + rng() * 1.0;
    ctx.beginPath();
    for (let x = 0; x <= size; x += 16) {
      const y = baseY + Math.sin(x * freq + phase) * amp;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    ctx.strokeStyle = `rgba(184, 143, 91, ${0.12 + rng() * 0.1})`;
    ctx.lineWidth = 1.0 + rng() * 0.8;
    ctx.beginPath();
    for (let x = 0; x <= size; x += 16) {
      const y = baseY + 1.8 + Math.sin(x * freq + phase) * amp;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  for (let i = 0; i < 1600; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 0.7 + rng() * 1.5;
    const tone = rng();
    ctx.fillStyle =
      tone < 0.45
        ? 'rgba(166, 124, 76, 0.24)'
        : tone < 0.8
          ? 'rgba(244, 224, 190, 0.26)'
          : 'rgba(138, 102, 62, 0.22)';
    ctx.fillRect(x, y, r, r);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(24, 24);
  tex.anisotropy = Math.min(maxAnisotropy, 8);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;

  cachedDesertSandTexture = tex;
  return tex;
}

let cachedSandstormPuffTexture: THREE.CanvasTexture | null = null;

/**
 * Generates (once) a soft, irregular 128x128 organic dust-cloud puff texture
 * with 7 overlapping radial-gradient lobes fading to alpha=0 well inside edges.
 */
function createSandstormPuffTexture(): THREE.CanvasTexture {
  if (cachedSandstormPuffTexture) {
    return cachedSandstormPuffTexture;
  }

  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const lobes = [
    { x: 64, y: 66, r: 44, a: 0.48 },
    { x: 42, y: 60, r: 34, a: 0.36 },
    { x: 86, y: 62, r: 35, a: 0.34 },
    { x: 56, y: 48, r: 32, a: 0.3 },
    { x: 76, y: 78, r: 32, a: 0.28 },
    { x: 48, y: 78, r: 28, a: 0.26 },
    { x: 74, y: 48, r: 28, a: 0.24 },
  ];

  for (const lobe of lobes) {
    const grad = ctx.createRadialGradient(lobe.x, lobe.y, 0, lobe.x, lobe.y, lobe.r);
    grad.addColorStop(0.0, `rgba(255, 250, 240, ${lobe.a})`);
    grad.addColorStop(0.45, `rgba(248, 236, 214, ${lobe.a * 0.58})`);
    grad.addColorStop(0.78, `rgba(240, 224, 196, ${lobe.a * 0.16})`);
    grad.addColorStop(1.0, 'rgba(240, 224, 196, 0.0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(lobe.x, lobe.y, lobe.r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;

  cachedSandstormPuffTexture = tex;
  return tex;
}

interface ClearanceField {
  getClearanceMeters: (x: number, z: number) => number;
}

/**
 * Compact 128x128 2D Chamfer distance grid over [-520..360] x [-600..400]
 * keeping roads, plots, Village & Olive strictly clear of desert props and dunes.
 */
function buildSceneClearanceField(
  sceneRoot: THREE.Object3D,
  extraRoadSegments: RoadSegment2D[] = []
): ClearanceField {
  const gridN = 128;
  const minX = -520;
  const maxX = 360;
  const minZ = -600;
  const maxZ = 400;
  const spanX = maxX - minX;
  const spanZ = maxZ - minZ;
  const cellW = spanX / gridN;
  const cellH = spanZ / gridN;
  const avgCell = (cellW + cellH) * 0.5;

  const INF = 60000;
  const distGrid = new Uint16Array(gridN * gridN);
  distGrid.fill(INF);

  const markCell = (gx: number, gz: number) => {
    if (gx >= 0 && gx < gridN && gz >= 0 && gz < gridN) {
      distGrid[gz * gridN + gx] = 0;
    }
  };

  const markDiskWorld = (wx: number, wz: number, radius: number) => {
    const gx0 = Math.max(0, Math.floor(((wx - radius - minX) / spanX) * gridN));
    const gx1 = Math.min(gridN - 1, Math.floor(((wx + radius - minX) / spanX) * gridN));
    const gz0 = Math.max(0, Math.floor(((wz - radius - minZ) / spanZ) * gridN));
    const gz1 = Math.min(gridN - 1, Math.floor(((wz + radius - minZ) / spanZ) * gridN));
    const rSq = radius * radius;
    for (let gz = gz0; gz <= gz1; gz++) {
      const cz = minZ + (gz + 0.5) * cellH;
      const dz = cz - wz;
      for (let gx = gx0; gx <= gx1; gx++) {
        const cx = minX + (gx + 0.5) * cellW;
        const dx = cx - wx;
        if (dx * dx + dz * dz <= rSq) {
          distGrid[gz * gridN + gx] = 0;
        }
      }
    }
  };

  const markRectWorld = (x0: number, z0: number, x1: number, z1: number) => {
    const gx0 = Math.max(0, Math.floor(((x0 - minX) / spanX) * gridN));
    const gx1 = Math.min(gridN - 1, Math.floor(((x1 - minX) / spanX) * gridN));
    const gz0 = Math.max(0, Math.floor(((z0 - minZ) / spanZ) * gridN));
    const gz1 = Math.min(gridN - 1, Math.floor(((z1 - minZ) / spanZ) * gridN));
    for (let gz = gz0; gz <= gz1; gz++) {
      for (let gx = gx0; gx <= gx1; gx++) {
        distGrid[gz * gridN + gx] = 0;
      }
    }
  };

  // Fast analytical estate & Cube.427 road clearance (< 2ms vs ~300ms per-triangle rasterization)
  void sceneRoot;
  markRectWorld(-178, -206, 146, 244);

  {
    const ax = -296;
    const az = -10;
    const bx = 220;
    const bz = -455;
    const len = Math.hypot(bx - ax, bz - az);
    const steps = Math.max(1, Math.ceil(len / (avgCell * 0.65)));
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      markDiskWorld(ax + (bx - ax) * t, az + (bz - az) * t, 10);
    }
  }

  // Flatten & reserve the compact rectangular Al Jannat Village box society footprint
  {
    const { origin, t, n, minU, maxU, minV, maxV } = SOCIETY_CLEARANCE;
    const maxAbsU = Math.max(Math.abs(minU), Math.abs(maxU));
    const maxAbsV = Math.max(Math.abs(minV), Math.abs(maxV));
    const boundR = Math.hypot(maxAbsU, maxAbsV);
    const gx0 = Math.max(0, Math.floor(((origin[0] - boundR - minX) / spanX) * gridN));
    const gx1 = Math.min(gridN - 1, Math.floor(((origin[0] + boundR - minX) / spanX) * gridN));
    const gz0 = Math.max(0, Math.floor(((origin[1] - boundR - minZ) / spanZ) * gridN));
    const gz1 = Math.min(gridN - 1, Math.floor(((origin[1] + boundR - minZ) / spanZ) * gridN));
    for (let gz = gz0; gz <= gz1; gz++) {
      const wz = minZ + (gz + 0.5) * cellH;
      const dz = wz - origin[1];
      for (let gx = gx0; gx <= gx1; gx++) {
        const wx = minX + (gx + 0.5) * cellW;
        const dx = wx - origin[0];
        const u = dx * t[0] + dz * t[1];
        const v = dx * n[0] + dz * n[1];
        if (u >= minU && u <= maxU && v >= minV && v <= maxV) {
          distGrid[gz * gridN + gx] = 0;
        }
      }
    }
  }

  // Keep Sarena City left-wall label area flat and free of rocks/trees/houses
  markDiskWorld(SARENA_CITY_X, SARENA_CITY_Z, 34);

  for (const seg of extraRoadSegments) {
    const len = Math.hypot(seg.bx - seg.ax, seg.bz - seg.az);
    const steps = Math.max(1, Math.ceil(len / (avgCell * 0.65)));
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      markDiskWorld(
        seg.ax + (seg.bx - seg.ax) * t,
        seg.az + (seg.bz - seg.az) * t,
        seg.halfWidth
      );
    }
  }

  for (let gz = 0; gz < gridN; gz++) {
    const row = gz * gridN;
    for (let gx = 0; gx < gridN; gx++) {
      const idx = row + gx;
      let d = distGrid[idx];
      if (d === 0) continue;
      if (gx > 0) d = Math.min(d, distGrid[idx - 1] + 10);
      if (gz > 0) {
        d = Math.min(d, distGrid[idx - gridN] + 10);
        if (gx > 0) d = Math.min(d, distGrid[idx - gridN - 1] + 14);
        if (gx < gridN - 1) d = Math.min(d, distGrid[idx - gridN + 1] + 14);
      }
      distGrid[idx] = d;
    }
  }

  for (let gz = gridN - 1; gz >= 0; gz--) {
    const row = gz * gridN;
    for (let gx = gridN - 1; gx >= 0; gx--) {
      const idx = row + gx;
      let d = distGrid[idx];
      if (d === 0) continue;
      if (gx < gridN - 1) d = Math.min(d, distGrid[idx + 1] + 10);
      if (gz < gridN - 1) {
        d = Math.min(d, distGrid[idx + gridN] + 10);
        if (gx < gridN - 1) d = Math.min(d, distGrid[idx + gridN + 1] + 14);
        if (gx > 0) d = Math.min(d, distGrid[idx + gridN - 1] + 14);
      }
      distGrid[idx] = d;
    }
  }

  const getClearanceMeters = (x: number, z: number): number => {
    const gx = Math.floor(((x - minX) / spanX) * gridN);
    const gz = Math.floor(((z - minZ) / spanZ) * gridN);
    if (gx < 0 || gx >= gridN || gz < 0 || gz >= gridN) {
      return 180;
    }
    return (distGrid[gz * gridN + gx] * avgCell) / 10;
  };

  return { getClearanceMeters };
}

/**
 * Compact desert sand dune & flat-topped mesa elevation around the estate.
 */
function getDesertHeight(x: number, z: number, clearance: number, baseY: number): number {
  if (clearance <= 14) {
    return baseY;
  }

  const padBlend = smoothstep(14, 72, clearance);
  const duneWaves =
    Math.sin(x * 0.014 + z * 0.009) * 1.35 +
    Math.cos(x * 0.008 - z * 0.014) * 0.95;

  const moundMask = smoothstep(45, 130, clearance);
  const rockyMounds =
    moundMask *
    Math.max(0, Math.sin(x * 0.007 - 0.8) * Math.cos(z * 0.008 + 0.4)) *
    5.5;

  const backHorizon = smoothstep(-320, -900, x);
  const farFlankZ = smoothstep(420, 960, Math.abs(z));
  const farEast = smoothstep(380, 920, x);
  const corridorPass = smoothstep(95, 240, Math.abs(z - (x * 0.65 - 120)));
  const mesaMask = Math.max(backHorizon * corridorPass, farFlankZ * 0.85, farEast * 0.72);

  const rawRidge =
    mesaMask *
    (28 +
      Math.abs(Math.sin(z * 0.006 + 0.9)) * 30 +
      Math.sin(x * 0.007 - z * 0.005) * 14);

  let mesa = rawRidge > 24 ? 24 + Math.tanh((rawRidge - 24) / 22) * 28 : rawRidge;
  if (mesa > 10) {
    const stepScale = 10;
    const t = mesa / stepScale;
    const frac = t - Math.floor(t);
    mesa = (Math.floor(t) + smoothstep(0.65, 1.0, frac)) * stepScale;
  }

  return baseY + padBlend * (duneWaves + rockyMounds + mesa * smoothstep(26, 110, clearance));
}

const SKY_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldDir;
  void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldDir = normalize(worldPos.xyz);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const SKY_FRAGMENT_SHADER = /* glsl */ `
  varying vec3 vWorldDir;
  uniform vec3 uSunDir;

  float hash21(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float noise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
      mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }

  float fbm3(vec2 p) {
    float v = 0.0;
    float a = 0.52;
    mat2 rot = mat2(0.86, -0.51, 0.51, 0.86);
    for (int i = 0; i < 3; i++) {
      v += a * noise2(p);
      p = rot * p * 2.08 + vec2(4.3, -2.7);
      a *= 0.48;
    }
    return v;
  }

  void main() {
    vec3 dir = normalize(vWorldDir);
    float h = clamp(dir.y, -0.15, 1.0);
    float az = atan(dir.z, dir.x);

    vec3 groundHaze = vec3(0.875, 0.753, 0.573);
    vec3 horizonWarm = vec3(0.92, 0.83, 0.68);
    vec3 midSky = vec3(0.85, 0.82, 0.75);
    vec3 zenithBlue = vec3(0.60, 0.72, 0.83);

    vec3 col = mix(groundHaze, horizonWarm, smoothstep(-0.08, 0.09, h));
    col = mix(col, midSky, smoothstep(0.08, 0.28, h));
    col = mix(col, zenithBlue, smoothstep(0.26, 0.74, h));

    // Wind-sheared golden desert sandstorm billows rising from horizon (h in [-0.10, 0.36])
    float stormBand = smoothstep(-0.10, 0.04, h) * (1.0 - smoothstep(0.11, 0.36, h));
    vec2 stormUv = vec2(az * 3.8 + h * 7.5, h * 11.5);
    float billow = fbm3(stormUv);
    float fineStreak = fbm3(vec2(az * 8.2 + h * 15.0, h * 18.0 + 3.1));
    float dustMask = clamp(stormBand * (0.42 + 0.58 * billow) + (1.0 - smoothstep(-0.05, 0.14, h)) * 0.45, 0.0, 0.92);

    vec3 stormDark = vec3(0.81, 0.65, 0.44);
    vec3 stormMid = vec3(0.875, 0.753, 0.573);
    vec3 stormLight = vec3(0.92, 0.83, 0.68);
    vec3 stormCol = mix(stormDark, stormMid, billow);
    stormCol = mix(stormCol, stormLight, smoothstep(0.35, 0.85, fineStreak) * (0.55 + 0.45 * clamp(h * 3.0, 0.0, 1.0)));

    col = mix(col, stormCol, dustMask);

    float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
    col += vec3(1.0, 0.85, 0.58) * pow(sunDot, 10.0) * 0.28;
    col += vec3(1.0, 0.96, 0.86) * pow(sunDot, 180.0) * 0.58;

    gl_FragColor = vec4(col, 1.0);
  }
`;

interface InstancePlacement {
  matrix: THREE.Matrix4;
  color: THREE.Color;
}

export const SurroundingLandscape = memo(function SurroundingLandscape({
  sceneBounds,
  sceneRoot,
}: SurroundingLandscapeProps) {
  const { gl, size, invalidate } = useThree();
  const isMobile = size.width < 640;

  const palmTrunkRef = useRef<THREE.InstancedMesh>(null);
  const palmCrownRef = useRef<THREE.InstancedMesh>(null);
  const acaciaTrunkRef = useRef<THREE.InstancedMesh>(null);
  const acaciaCrownRef = useRef<THREE.InstancedMesh>(null);
  const rockRef = useRef<THREE.InstancedMesh>(null);
  const shrubRef = useRef<THREE.InstancedMesh>(null);
  const houseWallRef = useRef<THREE.InstancedMesh>(null);
  const houseTrimRef = useRef<THREE.InstancedMesh>(null);

  const skyUniforms = useMemo(
    () => ({
      uSunDir: { value: new THREE.Vector3(180, 175, 130).normalize() },
    }),
    []
  );

  const baseY = Math.min(-0.22, sceneBounds.min[1] - 0.22);

  const roadNetwork = useMemo(() => buildRoadNetwork(baseY), [baseY]);

  const clearanceField = useMemo(
    () => buildSceneClearanceField(sceneRoot, roadNetwork.roadSegments),
    [sceneRoot, roadNetwork.roadSegments]
  );

  const roadMaterials = useMemo(() => {
    const maxAniso = isMobile ? 2 : Math.min(gl.capabilities.getMaxAnisotropy(), 8);

    let sourceAsphaltMat: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial | null = null;
    sceneRoot.traverse((obj) => {
      if (sourceAsphaltMat || !(obj instanceof THREE.Mesh)) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      const normName = (obj.name || '').replace(/[.\s_-]+/g, '').toLowerCase();
      for (const m of mats) {
        if (
          (m instanceof THREE.MeshStandardMaterial || m instanceof THREE.MeshPhysicalMaterial) &&
          (normName === 'cube427' || /^Asphalt Road/i.test(m.name || ''))
        ) {
          sourceAsphaltMat = m;
          break;
        }
      }
    });

    let asphaltMaterial: THREE.Material;
    let disposeAsphalt: () => void;

    if (sourceAsphaltMat) {
      const cloned = (sourceAsphaltMat as THREE.MeshStandardMaterial).clone();
      if (cloned.map) {
        cloned.map.wrapS = THREE.RepeatWrapping;
        cloned.map.wrapT = THREE.RepeatWrapping;
        cloned.map.anisotropy = maxAniso;
        cloned.map.needsUpdate = true;
      }
      cloned.polygonOffset = true;
      cloned.polygonOffsetFactor = -1;
      cloned.polygonOffsetUnits = -1;
      cloned.needsUpdate = true;
      asphaltMaterial = cloned;
      disposeAsphalt = () => cloned.dispose();
    } else {
      const fallback = createAsphaltRoadMaterial(1, 1);
      fallback.material.polygonOffset = true;
      fallback.material.polygonOffsetFactor = -1;
      fallback.material.polygonOffsetUnits = -1;
      asphaltMaterial = fallback.material;
      disposeAsphalt = () => fallback.dispose();
    }

    // Only the society's internal roads use the Main Plan's seamless /models/road.webp material
    const societyAsphalt = createAsphaltRoadMaterial(1, 1);
    societyAsphalt.material.polygonOffset = true;
    societyAsphalt.material.polygonOffsetFactor = -1;
    societyAsphalt.material.polygonOffsetUnits = -1;
    societyAsphalt.material.needsUpdate = true;

    const dirtTex = createDirtTrackTexture(maxAniso);
    const dirtTrackMat = new THREE.MeshStandardMaterial({
      map: dirtTex,
      transparent: true,
      depthWrite: false,
      roughness: 0.98,
      metalness: 0.0,
      envMapIntensity: 0.12,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });

    const societyDashMat = new THREE.MeshStandardMaterial({
      color: '#d9a820',
      roughness: 0.72,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });

    return {
      asphaltMaterial,
      disposeAsphalt,
      societyAsphaltMaterial: societyAsphalt.material,
      disposeSocietyAsphalt: () => societyAsphalt.dispose(),
      societyDashMat,
      dirtTrackMat,
    };
  }, [gl, sceneRoot, isMobile]);

  const { terrainGeo, terrainMat } = useMemo(() => {
    const sandTex = createDesertSandTexture(isMobile ? 2 : gl.capabilities.getMaxAnisotropy());
    const terrainSegs = isMobile ? 28 : 44;
    const geo = new THREE.PlaneGeometry(2400, 2400, terrainSegs, terrainSegs);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);

    const cFlatSand = new THREE.Color('#F7E8CF');
    const cDryWash = new THREE.Color('#EBD3B0');
    const cOasisGreen = new THREE.Color('#8AA060');
    const cLushRim = new THREE.Color('#6F8C4A');
    const cSandstone = new THREE.Color('#D4AE7A');
    const cMesa = new THREE.Color('#C29563');
    const cHorizonHaze = new THREE.Color('#DFC092');
    const tmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const wx = pos.getX(i) + TERRAIN_CENTER_X;
      const wz = pos.getZ(i) + TERRAIN_CENTER_Z;
      pos.setX(i, wx);
      pos.setZ(i, wz);

      const clearance = clearanceField.getClearanceMeters(wx, wz);
      const wy = getDesertHeight(wx, wz, clearance, baseY);
      pos.setY(i, wy);

      const washT = 0.5 + 0.5 * Math.sin(wx * 0.02 - wz * 0.016);
      const hillSlope = smoothstep(2.0, 15, wy - baseY);
      const mesaT = smoothstep(14, 40, wy - baseY);
      const radialDist = Math.hypot(wx - TERRAIN_CENTER_X, wz - TERRAIN_CENTER_Z);
      const horizonT = smoothstep(520, 1080, radialDist);

      // Subtle oasis greenery flanking the estate, Main Gate boulevard & Al Jannat Village society
      const greenNoise = 0.5 + 0.5 * Math.sin(wx * 0.016 + wz * 0.021);
      const nearEstate = 1.0 - smoothstep(16, 130, clearance);
      const socDx = wx - SOCIETY_CLEARANCE.origin[0];
      const socDz = wz - SOCIETY_CLEARANCE.origin[1];
      const socU = socDx * SOCIETY_CLEARANCE.t[0] + socDz * SOCIETY_CLEARANCE.t[1];
      const socV = socDx * SOCIETY_CLEARANCE.n[0] + socDz * SOCIETY_CLEARANCE.n[1];
      const du = Math.max(
        0,
        SOCIETY_CLEARANCE.minU + 6 - socU,
        socU - (SOCIETY_CLEARANCE.maxU - 6)
      );
      const dv = Math.max(0, socV - (SOCIETY_CLEARANCE.maxV - 6), -socV);
      const socDist = Math.hypot(du, dv);
      const nearSociety = 1.0 - smoothstep(0, 75, socDist);
      const greeneryT = Math.min(0.68, Math.max(nearEstate * 0.42 * greenNoise, nearSociety * 0.52));

      tmp.copy(cFlatSand).lerp(cDryWash, washT * 0.5);
      tmp.lerp(cOasisGreen, greeneryT * 0.8);
      tmp.lerp(cLushRim, nearSociety * greenNoise * 0.25);
      tmp.lerp(cSandstone, hillSlope * 0.72);
      tmp.lerp(cMesa, mesaT * 0.76);
      tmp.lerp(cHorizonHaze, horizonT * 0.85);

      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({
      map: sandTex,
      vertexColors: true,
      roughness: 0.96,
      metalness: 0.01,
      envMapIntensity: 0.2,
    });

    return { terrainGeo: geo, terrainMat: mat };
  }, [gl, baseY, clearanceField, isMobile]);

  const propAssets = useMemo(() => {
    const palm = createDatePalmGeometries();
    const acacia = createDesertAcaciaGeometries();
    const rockGeo = createDesertRockGeometry();
    const shrubGeo = createDesertShrubGeometry();
    const house = createRuralDesertHouseGeometries();

    const palmTrunkMat = new THREE.MeshStandardMaterial({
      color: '#85684A',
      roughness: 0.94,
      metalness: 0.01,
    });
    const palmCrownMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.82,
      metalness: 0.02,
      side: THREE.DoubleSide,
      envMapIntensity: 0.25,
    });
    const acaciaTrunkMat = new THREE.MeshStandardMaterial({
      color: '#6C533B',
      roughness: 0.94,
      metalness: 0.01,
    });
    const acaciaCrownMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.88,
      metalness: 0.01,
      envMapIntensity: 0.2,
    });
    const rockMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.95,
      metalness: 0.02,
      flatShading: true,
      envMapIntensity: 0.18,
    });
    const shrubMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.92,
      metalness: 0.01,
      envMapIntensity: 0.18,
    });
    const houseWallMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.88,
      metalness: 0.02,
      envMapIntensity: 0.2,
    });
    const houseTrimMat = new THREE.MeshStandardMaterial({
      color: '#5A4A3A',
      roughness: 0.8,
      metalness: 0.08,
    });

    return {
      palmTrunkGeo: palm.trunkGeo,
      palmCrownGeo: palm.crownGeo,
      acaciaTrunkGeo: acacia.trunkGeo,
      acaciaCrownGeo: acacia.crownGeo,
      rockGeo,
      shrubGeo,
      houseWallGeo: house.wallGeo,
      houseTrimGeo: house.trimGeo,
      palmTrunkMat,
      palmCrownMat,
      acaciaTrunkMat,
      acaciaCrownMat,
      rockMat,
      shrubMat,
      houseWallMat,
      houseTrimMat,
    };
  }, []);

  const placements = useMemo(() => {
    const rng = createRng(20261218);
    const dummy = new THREE.Object3D();

    const maxPalms = isMobile ? 42 : 72;
    const maxAcacias = isMobile ? 14 : 24;
    const maxRocks = isMobile ? 36 : 64;
    const maxShrubs = isMobile ? 52 : 85;
    const maxHouses = isMobile ? 8 : 16;

    const palms: InstancePlacement[] = [];
    const acacias: InstancePlacement[] = [];
    const rocks: InstancePlacement[] = [];
    const shrubs: InstancePlacement[] = [];
    const houses: InstancePlacement[] = [];

    const palmColors = ['#3D732B', '#4E8535', '#5C943E', '#336424'].map((c) => new THREE.Color(c));
    const acaciaColors = ['#3D732B', '#4E8535', '#5C943E', '#336424'].map((c) => new THREE.Color(c));
    const rockColors = ['#DFBE8E', '#D5B280', '#E4C79B', '#CCA774', '#D9B888'].map(
      (c) => new THREE.Color(c)
    );
    const shrubColors = ['#4B7C30', '#5C8F3B', '#3E6E28', '#6B9944'].map((c) => new THREE.Color(c));
    const houseColors = ['#E9DCC6', '#E1CEB2', '#D8C1A2', '#EFE4D1', '#DEC9AA'].map(
      (c) => new THREE.Color(c)
    );

    const palmSpots: Array<[number, number]> = [];
    const acaciaSpots: Array<[number, number]> = [];
    const rockClusterSpots: Array<[number, number]> = [];
    const houseSpots: Array<[number, number]> = [];

    const isFarEnough = (pts: Array<[number, number]>, x: number, z: number, minDist: number) => {
      const minSq = minDist * minDist;
      for (const [px, pz] of pts) {
        const dx = px - x;
        const dz = pz - z;
        if (dx * dx + dz * dz < minSq) return false;
      }
      return true;
    };

    // Compact spawn bounds strictly inside [-420..290] x [-510..325]
    // and clear of the Sarena City left-wall label area
    const inCompactBounds = (x: number, z: number) =>
      x >= -420 &&
      x <= 290 &&
      z >= -510 &&
      z <= 325 &&
      Math.hypot(x - SARENA_CITY_X, z - SARENA_CITY_Z) >= 38;

    // 0. Rural desert houses beside compact sub-roads & dirt tracks
    for (const anchor of roadNetwork.houseAnchors) {
      if (houses.length >= maxHouses) break;
      if (!inCompactBounds(anchor.x, anchor.z)) continue;
      const c = clearanceField.getClearanceMeters(anchor.x, anchor.z);
      if (c < 14) continue;
      const y = getDesertHeight(anchor.x, anchor.z, c, baseY);
      if (y - baseY > 12) continue;
      if (!isFarEnough(houseSpots, anchor.x, anchor.z, 30)) continue;

      const s = 0.85 + rng() * 0.3;
      dummy.position.set(anchor.x, y - 0.12, anchor.z);
      dummy.rotation.set(0, anchor.yaw + (rng() - 0.5) * 0.08, 0);
      dummy.scale.set(s, s * (0.94 + rng() * 0.12), s);
      dummy.updateMatrix();

      houses.push({
        matrix: dummy.matrix.clone(),
        color: houseColors[Math.floor(rng() * houseColors.length)],
      });
      houseSpots.push([anchor.x, anchor.z]);
    }

    // 1. Tall Date Palms clustered cleanly around estate & local roads
    let attempts = 0;
    while (palms.length < maxPalms && attempts < 1400) {
      attempts++;
      const cx = -410 + rng() * 690;
      const cz = -500 + rng() * 815;
      if (!inCompactBounds(cx, cz)) continue;
      const c = clearanceField.getClearanceMeters(cx, cz);
      if (c < 18 || c > 110) continue;
      if (getDesertHeight(cx, cz, c, baseY) - baseY > 18) continue;
      if (!isFarEnough(houseSpots, cx, cz, 12)) continue;

      const clusterSize = 2 + Math.floor(rng() * 3);
      for (let k = 0; k < clusterSize && palms.length < maxPalms; k++) {
        const px = cx + (rng() - 0.5) * 22;
        const pz = cz + (rng() - 0.5) * 22;
        if (!inCompactBounds(px, pz)) continue;
        const pc = clearanceField.getClearanceMeters(px, pz);
        if (pc < 16) continue;
        if (!isFarEnough(houseSpots, px, pz, 11)) continue;
        if (!isFarEnough(palmSpots, px, pz, 6.8)) continue;

        const y = getDesertHeight(px, pz, pc, baseY);
        const s = 0.92 + rng() * 0.42;
        dummy.position.set(px, y - 0.25, pz);
        dummy.rotation.set((rng() - 0.5) * 0.12, rng() * Math.PI * 2, (rng() - 0.5) * 0.12);
        dummy.scale.set(s, s * (0.94 + rng() * 0.14), s);
        dummy.updateMatrix();

        palms.push({
          matrix: dummy.matrix.clone(),
          color: palmColors[Math.floor(rng() * palmColors.length)],
        });
        palmSpots.push([px, pz]);
      }
    }

    // 2. Desert Acacia Umbrella Trees
    attempts = 0;
    while (acacias.length < maxAcacias && attempts < 1000) {
      attempts++;
      const x = -410 + rng() * 690;
      const z = -500 + rng() * 815;
      if (!inCompactBounds(x, z)) continue;
      const c = clearanceField.getClearanceMeters(x, z);
      if (c < 20) continue;
      const y = getDesertHeight(x, z, c, baseY);
      if (y - baseY > 20) continue;
      if (!isFarEnough(houseSpots, x, z, 14)) continue;
      if (!isFarEnough(acaciaSpots, x, z, 28)) continue;
      if (!isFarEnough(palmSpots, x, z, 10)) continue;

      const s = 0.8 + rng() * 0.55;
      dummy.position.set(x, y - 0.2, z);
      dummy.rotation.set((rng() - 0.5) * 0.08, rng() * Math.PI * 2, (rng() - 0.5) * 0.08);
      dummy.scale.set(s * (0.95 + rng() * 0.18), s * (0.9 + rng() * 0.15), s * (0.95 + rng() * 0.18));
      dummy.updateMatrix();

      acacias.push({
        matrix: dummy.matrix.clone(),
        color: acaciaColors[Math.floor(rng() * acaciaColors.length)],
      });
      acaciaSpots.push([x, z]);
    }

    // 3. Sand-matched Sandstone Boulders in compact natural clusters
    attempts = 0;
    while (rocks.length < maxRocks && attempts < 900) {
      attempts++;
      const cx = -410 + rng() * 690;
      const cz = -500 + rng() * 815;
      if (!inCompactBounds(cx, cz)) continue;
      const c = clearanceField.getClearanceMeters(cx, cz);
      if (c < 16) continue;
      if (!isFarEnough(houseSpots, cx, cz, 14)) continue;
      if (!isFarEnough(rockClusterSpots, cx, cz, 26)) continue;
      rockClusterSpots.push([cx, cz]);

      const countInCluster = 2 + Math.floor(rng() * 3);
      for (let r = 0; r < countInCluster && rocks.length < maxRocks; r++) {
        const isMain = r === 0;
        const ang = rng() * Math.PI * 2;
        const dist = isMain ? 0 : 2.6 + rng() * 6.5;
        const rx = cx + Math.cos(ang) * dist;
        const rz = cz + Math.sin(ang) * dist;
        if (!inCompactBounds(rx, rz)) continue;
        const rc = clearanceField.getClearanceMeters(rx, rz);
        if (rc < 15) continue;
        if (!isFarEnough(houseSpots, rx, rz, 11)) continue;

        const ry = getDesertHeight(rx, rz, rc, baseY);
        const baseScale = isMain ? 2.1 + rng() * 2.6 : 0.8 + rng() * 1.4;
        dummy.position.set(rx, ry - 0.15, rz);
        dummy.rotation.set((rng() - 0.5) * 0.22, rng() * Math.PI * 2, (rng() - 0.5) * 0.22);
        dummy.scale.set(
          baseScale * (1.05 + rng() * 0.3),
          baseScale * (0.55 + rng() * 0.25),
          baseScale * (0.95 + rng() * 0.3)
        );
        dummy.updateMatrix();

        rocks.push({
          matrix: dummy.matrix.clone(),
          color: rockColors[Math.floor(rng() * rockColors.length)],
        });
      }
    }

    // 4. Low Arid Desert Shrubs
    const anchorPool = [...rockClusterSpots, ...palmSpots];
    attempts = 0;
    while (shrubs.length < maxShrubs && attempts < 900) {
      attempts++;
      let sx: number;
      let sz: number;
      if (shrubs.length < maxShrubs * 0.55 && anchorPool.length > 0) {
        const [ax, az] = anchorPool[Math.floor(rng() * anchorPool.length)];
        const ang = rng() * Math.PI * 2;
        const dist = 2.4 + rng() * 8.5;
        sx = ax + Math.cos(ang) * dist;
        sz = az + Math.sin(ang) * dist;
      } else {
        sx = -410 + rng() * 690;
        sz = -500 + rng() * 815;
      }
      if (!inCompactBounds(sx, sz)) continue;
      const sc = clearanceField.getClearanceMeters(sx, sz);
      if (sc < 14) continue;
      if (!isFarEnough(houseSpots, sx, sz, 10)) continue;

      const sy = getDesertHeight(sx, sz, sc, baseY);
      const scale = 0.7 + rng() * 0.9;
      dummy.position.set(sx, sy - 0.1, sz);
      dummy.rotation.set((rng() - 0.5) * 0.12, rng() * Math.PI * 2, (rng() - 0.5) * 0.12);
      dummy.scale.set(scale * (1.0 + rng() * 0.25), scale * (0.75 + rng() * 0.3), scale);
      dummy.updateMatrix();

      shrubs.push({
        matrix: dummy.matrix.clone(),
        color: shrubColors[Math.floor(rng() * shrubColors.length)],
      });
    }

    return { palms, acacias, rocks, shrubs, houses };
  }, [clearanceField, roadNetwork.houseAnchors, baseY, isMobile]);

  const sandstormLayer = useMemo(() => {
    const puffTex = createSandstormPuffTexture();
    const count = isMobile ? 60 : 180;
    const rng = createRng(904517);

    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const palette = ['#E5C594', '#D9B27A', '#ECCFA4', '#CFA56B', '#DFBA84'].map(
      (c) => new THREE.Color(c)
    );

    const innerCount = Math.floor(count * 0.3);
    for (let i = 0; i < count; i++) {
      const isOuter = i >= innerCount;
      const baseAngle = rng() * Math.PI * 2;
      // Subtle diagonal wind-swept clustering around the terrain perimeter
      const bandShift = Math.sin(baseAngle * 3.0 + 0.6) * 0.14;
      const angle = baseAngle + bandShift;

      const r = isOuter ? 480 + rng() * 280 : 340 + rng() * 160;
      const wx = TERRAIN_CENTER_X + Math.cos(angle) * r;
      const wz = TERRAIN_CENTER_Z + Math.sin(angle) * r;
      const clearance = clearanceField.getClearanceMeters(wx, wz);
      const groundY = getDesertHeight(wx, wz, clearance, baseY);
      const wy = isOuter ? groundY + 12 + rng() * 54 : groundY + 5 + rng() * 19;

      positions[i * 3] = wx;
      positions[i * 3 + 1] = wy;
      positions[i * 3 + 2] = wz;

      const c = palette[Math.floor(rng() * palette.length)];
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const mat = new THREE.PointsMaterial({
      map: puffTex,
      size: isMobile ? 98 : 138,
      sizeAttenuation: true,
      transparent: true,
      opacity: isMobile ? 0.28 : 0.34,
      depthWrite: false,
      vertexColors: true,
      fog: true,
    });

    return { geo, mat };
  }, [clearanceField, baseY, isMobile]);

  useLayoutEffect(() => {
    const applyInstances = (
      mesh: THREE.InstancedMesh | null,
      items: InstancePlacement[],
      useColor: boolean
    ) => {
      if (!mesh) return;
      mesh.count = items.length;
      for (let i = 0; i < items.length; i++) {
        mesh.setMatrixAt(i, items[i].matrix);
        if (useColor) {
          mesh.setColorAt(i, items[i].color);
        }
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (useColor && mesh.instanceColor) {
        mesh.instanceColor.needsUpdate = true;
      }
    };

    applyInstances(palmTrunkRef.current, placements.palms, false);
    applyInstances(palmCrownRef.current, placements.palms, true);
    applyInstances(acaciaTrunkRef.current, placements.acacias, false);
    applyInstances(acaciaCrownRef.current, placements.acacias, true);
    applyInstances(rockRef.current, placements.rocks, true);
    applyInstances(shrubRef.current, placements.shrubs, true);
    applyInstances(houseWallRef.current, placements.houses, true);
    applyInstances(houseTrimRef.current, placements.houses, false);

    if (!isMobile) {
      gl.shadowMap.needsUpdate = true;
    }
    invalidate();
  }, [placements, gl, invalidate, isMobile]);

  useEffect(() => {
    return () => {
      terrainGeo.dispose();
      terrainMat.dispose();
      roadNetwork.asphaltGeo.dispose();
      roadNetwork.societyAsphaltGeo.dispose();
      roadNetwork.societyDashGeo.dispose();
      roadNetwork.dirtTrackGeo.dispose();
      roadMaterials.disposeAsphalt();
      roadMaterials.disposeSocietyAsphalt();
      roadMaterials.societyDashMat.dispose();
      roadMaterials.dirtTrackMat.dispose();
      propAssets.palmTrunkGeo.dispose();
      propAssets.palmCrownGeo.dispose();
      propAssets.acaciaTrunkGeo.dispose();
      propAssets.acaciaCrownGeo.dispose();
      propAssets.rockGeo.dispose();
      propAssets.shrubGeo.dispose();
      propAssets.houseWallGeo.dispose();
      propAssets.houseTrimGeo.dispose();
      propAssets.palmTrunkMat.dispose();
      propAssets.palmCrownMat.dispose();
      propAssets.acaciaTrunkMat.dispose();
      propAssets.acaciaCrownMat.dispose();
      propAssets.rockMat.dispose();
      propAssets.shrubMat.dispose();
      propAssets.houseWallMat.dispose();
      propAssets.houseTrimMat.dispose();
      sandstormLayer.geo.dispose();
      sandstormLayer.mat.dispose();
    };
  }, [terrainGeo, terrainMat, roadNetwork, roadMaterials, propAssets, sandstormLayer]);

  return (
    <group name="SurroundingLandscape">
      {/* Golden Desert Sky Dome with Sandstorm Horizon */}
      <mesh renderOrder={-10} raycast={noopRaycast}>
        <sphereGeometry args={[2200, 18, 12]} />
        <shaderMaterial
          side={THREE.BackSide}
          depthWrite={false}
          uniforms={skyUniforms}
          vertexShader={SKY_VERTEX_SHADER}
          fragmentShader={SKY_FRAGMENT_SHADER}
        />
      </mesh>

      {/* Wide Sculpted Gadap Desert Sand, Dunes & Mesas */}
      <mesh geometry={terrainGeo} material={terrainMat} receiveShadow raycast={noopRaycast} />

      {/* Outer Road Network (reusing Cube.427's exact Asphalt Road material) */}
      <mesh
        geometry={roadNetwork.asphaltGeo}
        material={roadMaterials.asphaltMaterial}
        receiveShadow
        raycast={noopRaycast}
      />
      {/* Seamless Mitered Society Roads (world-planar UVs, zero Z-fighting) */}
      <mesh
        geometry={roadNetwork.societyAsphaltGeo}
        material={roadMaterials.societyAsphaltMaterial}
        receiveShadow
        raycast={noopRaycast}
      />
      <mesh
        geometry={roadNetwork.societyDashGeo}
        material={roadMaterials.societyDashMat}
        receiveShadow
        raycast={noopRaycast}
      />
      <mesh
        geometry={roadNetwork.dirtTrackGeo}
        material={roadMaterials.dirtTrackMat}
        receiveShadow
        raycast={noopRaycast}
      />

      {/* Merged Farmhouse Oasis Compounds (Al Jannat Village & Olive Farmhouse only) */}
      <NearbyFarmhouses />

      {/* Compact Rural Desert Houses */}
      <instancedMesh
        ref={houseWallRef}
        args={[propAssets.houseWallGeo, propAssets.houseWallMat, Math.max(1, placements.houses.length)]}
        castShadow={!isMobile}
        receiveShadow
        frustumCulled={false}
        raycast={noopRaycast}
      />
      <instancedMesh
        ref={houseTrimRef}
        args={[propAssets.houseTrimGeo, propAssets.houseTrimMat, Math.max(1, placements.houses.length)]}
        castShadow={!isMobile}
        receiveShadow
        frustumCulled={false}
        raycast={noopRaycast}
      />

      {/* Tall Date Palm Trees */}
      <instancedMesh
        ref={palmTrunkRef}
        args={[propAssets.palmTrunkGeo, propAssets.palmTrunkMat, Math.max(1, placements.palms.length)]}
        castShadow={!isMobile}
        receiveShadow
        frustumCulled={false}
        raycast={noopRaycast}
      />
      <instancedMesh
        ref={palmCrownRef}
        args={[propAssets.palmCrownGeo, propAssets.palmCrownMat, Math.max(1, placements.palms.length)]}
        castShadow={!isMobile}
        receiveShadow
        frustumCulled={false}
        raycast={noopRaycast}
      />

      {/* Desert Acacia Umbrella Trees */}
      <instancedMesh
        ref={acaciaTrunkRef}
        args={[propAssets.acaciaTrunkGeo, propAssets.acaciaTrunkMat, Math.max(1, placements.acacias.length)]}
        castShadow={!isMobile}
        receiveShadow
        frustumCulled={false}
        raycast={noopRaycast}
      />
      <instancedMesh
        ref={acaciaCrownRef}
        args={[propAssets.acaciaCrownGeo, propAssets.acaciaCrownMat, Math.max(1, placements.acacias.length)]}
        castShadow={!isMobile}
        receiveShadow
        frustumCulled={false}
        raycast={noopRaycast}
      />

      {/* Sand-Matched Sandstone Rocks & Boulders */}
      <instancedMesh
        ref={rockRef}
        args={[propAssets.rockGeo, propAssets.rockMat, Math.max(1, placements.rocks.length)]}
        receiveShadow
        frustumCulled={false}
        raycast={noopRaycast}
      />

      {/* Low Arid Desert Shrubs */}
      <instancedMesh
        ref={shrubRef}
        args={[propAssets.shrubGeo, propAssets.shrubMat, Math.max(1, placements.shrubs.length)]}
        receiveShadow
        frustumCulled={false}
        raycast={noopRaycast}
      />

      {/* Volumetric 1-Draw-Call Desert Sandstorm Dust Clouds */}
      <points
        geometry={sandstormLayer.geo}
        material={sandstormLayer.mat}
        renderOrder={4}
        frustumCulled={false}
        raycast={noopRaycast}
      />
    </group>
  );
});
