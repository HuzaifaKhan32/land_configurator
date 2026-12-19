'use client';

import { memo, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { NearbyFarmhouses } from '@/components/NearbyFarmhouses';
import {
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
 * Generates (once) a seamless 1024x1024 wind-rippled Gadap desert sand & gravel
 * texture so the terrain looks rich and tactile both at estate scale and up close.
 */
function createDesertSandTexture(maxAnisotropy: number): THREE.CanvasTexture {
  if (cachedDesertSandTexture) {
    const targetAniso = Math.min(maxAnisotropy, 16);
    if (cachedDesertSandTexture.anisotropy !== targetAniso) {
      cachedDesertSandTexture.anisotropy = targetAniso;
      cachedDesertSandTexture.needsUpdate = true;
    }
    return cachedDesertSandTexture;
  }

  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#DFBE8E';
  ctx.fillRect(0, 0, size, size);

  const rng = createRng(741953);

  // Broad warm sandy and dusty ochre patches wrapped across edges for seamless tiling
  const patchColors = [
    'rgba(204, 164, 110, 0.22)',
    'rgba(233, 207, 166, 0.24)',
    'rgba(195, 150, 96, 0.16)',
    'rgba(214, 177, 124, 0.20)',
  ];
  for (let i = 0; i < 220; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const rx = 28 + rng() * 90;
    const ry = 20 + rng() * 64;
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

  // Subtle wind-blown desert sand ripples (wrapped seamlessly along X)
  const rippleRows = 78;
  for (let r = 0; r < rippleRows; r++) {
    const baseY = (r / rippleRows) * size + (rng() - 0.5) * 6;
    const amp = 4 + rng() * 7;
    const freq = (2 + Math.floor(rng() * 3)) * ((Math.PI * 2) / size);
    const phase = rng() * Math.PI * 2;

    // Sunlit ripple crest
    ctx.strokeStyle = `rgba(238, 216, 180, ${0.14 + rng() * 0.12})`;
    ctx.lineWidth = 1.6 + rng() * 1.4;
    ctx.beginPath();
    for (let x = 0; x <= size; x += 16) {
      const y = baseY + Math.sin(x * freq + phase) * amp;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Warm leeward ripple shadow
    ctx.strokeStyle = `rgba(184, 143, 91, ${0.12 + rng() * 0.1})`;
    ctx.lineWidth = 1.2 + rng() * 1.0;
    ctx.beginPath();
    for (let x = 0; x <= size; x += 16) {
      const y = baseY + 2.4 + Math.sin(x * freq + phase) * amp;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  // Fine desert gravel, sandstone grains, and faint washes
  for (let i = 0; i < 4200; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 0.7 + rng() * 1.9;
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
  tex.anisotropy = Math.min(maxAnisotropy, 16);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;

  cachedDesertSandTexture = tex;
  return tex;
}

let cachedSmokeTexture: THREE.CanvasTexture | null = null;

/**
 * Generates (once) a soft 256x256 multi-lobe radial smoke/dust puff texture
 * with fully transparent edges for lightweight atmospheric haze wisps.
 */
function createSmokeWispTexture(): THREE.CanvasTexture {
  if (cachedSmokeTexture) {
    return cachedSmokeTexture;
  }

  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const lobes: Array<[number, number, number, number]> = [
    [128, 128, 92, 0.42],
    [82, 134, 62, 0.34],
    [174, 130, 66, 0.34],
    [114, 104, 58, 0.26],
    [152, 146, 54, 0.24],
    [98, 152, 48, 0.22],
  ];

  for (const [cx, cy, radius, alpha] of lobes) {
    const grad = ctx.createRadialGradient(cx, cy, radius * 0.08, cx, cy, radius);
    grad.addColorStop(0.0, `rgba(244, 230, 206, ${alpha})`);
    grad.addColorStop(0.45, `rgba(240, 224, 196, ${alpha * 0.55})`);
    grad.addColorStop(1.0, 'rgba(240, 224, 196, 0.0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;

  cachedSmokeTexture = tex;
  return tex;
}

interface ClearanceField {
  getClearanceMeters: (x: number, z: number) => number;
}

/**
 * Builds a fast 256x256 2D Chamfer distance grid from every mesh in land_4.glb
 * plus all generated road & dirt track segments so dunes, palms, acacias, rocks,
 * shrubs, and houses strictly keep clear of roads, plots, and walls.
 */
function buildSceneClearanceField(
  sceneRoot: THREE.Object3D,
  extraRoadSegments: RoadSegment2D[] = []
): ClearanceField {
  const gridN = 256;
  const minX = -1000;
  const maxX = 1200;
  const minZ = -1100;
  const maxZ = 1100;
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

  const markPointWorld = (wx: number, wz: number) => {
    const gx = Math.floor(((wx - minX) / spanX) * gridN);
    const gz = Math.floor(((wz - minZ) / spanZ) * gridN);
    markCell(gx, gz);
  };

  const markSegmentWorld = (ax: number, az: number, bx: number, bz: number) => {
    const dist = Math.hypot(bx - ax, bz - az);
    const steps = Math.max(1, Math.ceil(dist / (avgCell * 0.5)));
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      markPointWorld(ax + (bx - ax) * t, az + (bz - az) * t);
    }
  };

  sceneRoot.updateMatrixWorld(true);

  const meshBox = new THREE.Box3();
  const boxSize = new THREE.Vector3();
  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();

  sceneRoot.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || !obj.geometry) return;
    meshBox.setFromObject(obj);
    if (meshBox.isEmpty() || !Number.isFinite(meshBox.min.x)) return;

    meshBox.getSize(boxSize);

    if (boxSize.x < 40 && boxSize.z < 40) {
      const gx0 = Math.max(0, Math.floor(((meshBox.min.x - minX) / spanX) * gridN));
      const gx1 = Math.min(gridN - 1, Math.floor(((meshBox.max.x - minX) / spanX) * gridN));
      const gz0 = Math.max(0, Math.floor(((meshBox.min.z - minZ) / spanZ) * gridN));
      const gz1 = Math.min(gridN - 1, Math.floor(((meshBox.max.z - minZ) / spanZ) * gridN));
      for (let gz = gz0; gz <= gz1; gz++) {
        for (let gx = gx0; gx <= gx1; gx++) {
          distGrid[gz * gridN + gx] = 0;
        }
      }
      return;
    }

    const posAttr = obj.geometry.getAttribute('position');
    if (!posAttr) return;

    const indexAttr = obj.geometry.getIndex();
    const triCount = indexAttr
      ? Math.floor(indexAttr.count / 3)
      : Math.floor(posAttr.count / 3);
    const mw = obj.matrixWorld;

    for (let t = 0; t < triCount; t++) {
      const i0 = indexAttr ? indexAttr.getX(t * 3) : t * 3;
      const i1 = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2;

      vA.fromBufferAttribute(posAttr, i0).applyMatrix4(mw);
      vB.fromBufferAttribute(posAttr, i1).applyMatrix4(mw);
      vC.fromBufferAttribute(posAttr, i2).applyMatrix4(mw);

      markSegmentWorld(vA.x, vA.z, vB.x, vB.z);
      markSegmentWorld(vB.x, vB.z, vC.x, vC.z);
      markSegmentWorld(vC.x, vC.z, vA.x, vA.z);

      const tMinX = Math.min(vA.x, vB.x, vC.x);
      const tMaxX = Math.max(vA.x, vB.x, vC.x);
      const tMinZ = Math.min(vA.z, vB.z, vC.z);
      const tMaxZ = Math.max(vA.z, vB.z, vC.z);

      const gx0 = Math.max(0, Math.floor(((tMinX - minX) / spanX) * gridN));
      const gx1 = Math.min(gridN - 1, Math.floor(((tMaxX - minX) / spanX) * gridN));
      const gz0 = Math.max(0, Math.floor(((tMinZ - minZ) / spanZ) * gridN));
      const gz1 = Math.min(gridN - 1, Math.floor(((tMaxZ - minZ) / spanZ) * gridN));

      if (gx0 > gx1 || gz0 > gz1) continue;

      const d00 = (vB.x - vA.x) * (vC.z - vA.z) - (vC.x - vA.x) * (vB.z - vA.z);
      if (Math.abs(d00) < 1e-6) continue;

      for (let gz = gz0; gz <= gz1; gz++) {
        const cz = minZ + (gz + 0.5) * cellH;
        for (let gx = gx0; gx <= gx1; gx++) {
          const cx = minX + (gx + 0.5) * cellW;
          const e1 = (vB.x - vA.x) * (cz - vA.z) - (cx - vA.x) * (vB.z - vA.z);
          const e2 = (vC.x - vB.x) * (cz - vB.z) - (cx - vB.x) * (vC.z - vB.z);
          const e3 = (vA.x - vC.x) * (cz - vC.z) - (cx - vC.x) * (vA.z - vC.z);
          if ((e1 >= 0 && e2 >= 0 && e3 >= 0) || (e1 <= 0 && e2 <= 0 && e3 <= 0)) {
            distGrid[gz * gridN + gx] = 0;
          }
        }
      }
    }
  });

  // Rasterize generated road & dirt track segments with their halfWidth clearance
  for (const seg of extraRoadSegments) {
    const len = Math.hypot(seg.bx - seg.ax, seg.bz - seg.az);
    const steps = Math.max(1, Math.ceil(len / (avgCell * 0.6)));
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const wx = seg.ax + (seg.bx - seg.ax) * t;
      const wz = seg.az + (seg.bz - seg.az) * t;
      markDiskWorld(wx, wz, seg.halfWidth);
    }
  }

  // Two-pass Chamfer 10/14 distance transform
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
      return 320;
    }
    return (distGrid[gz * gridN + gx] * avgCell) / 10;
  };

  return { getClearanceMeters };
}

/**
 * Computes desert sand dune & distant flat-topped sandstone mesa elevation in world meters.
 * Keeps a flat recessed pad wherever clearance <= 14m so roads, plots, and walls never clip.
 */
function getDesertHeight(x: number, z: number, clearance: number, baseY: number): number {
  if (clearance <= 14) {
    return baseY;
  }

  const padBlend = smoothstep(14, 88, clearance);
  const duneWaves =
    Math.sin(x * 0.011 + z * 0.007) * 1.45 +
    Math.cos(x * 0.0065 - z * 0.012) * 1.05;

  const moundMask = smoothstep(55, 160, clearance);
  const rockyMounds =
    moundMask *
    Math.max(0, Math.sin(x * 0.0055 - 0.8) * Math.cos(z * 0.006 + 0.4)) *
    6.2;

  // Flat-topped desert mesas on the back horizon & far flanking edges, leaving a soft corridor pass
  const backHorizon = smoothstep(-420, -1350, x);
  const farFlankZ = smoothstep(640, 1380, Math.abs(z));
  const farEast = smoothstep(820, 1520, x);
  const corridorPass = smoothstep(110, 360, Math.abs(z - (x * 0.55 - 120)));
  const mesaMask = Math.max(backHorizon * corridorPass, farFlankZ * 0.85, farEast * 0.78);

  const rawRidge =
    mesaMask *
    (36 +
      Math.abs(Math.sin(z * 0.0038 + 0.9)) * 42 +
      Math.sin(x * 0.0045 - z * 0.0032) * 18 +
      Math.cos(x * 0.009 + z * 0.006) * 12);

  // Clamp upper peaks into flat-topped desert mesas with subtle stratified terraces
  let mesa = rawRidge > 28 ? 28 + Math.tanh((rawRidge - 28) / 28) * 38 : rawRidge;
  if (mesa > 10) {
    const stepScale = 12;
    const t = mesa / stepScale;
    const frac = t - Math.floor(t);
    mesa = (Math.floor(t) + smoothstep(0.65, 1.0, frac)) * stepScale;
  }

  return baseY + padBlend * (duneWaves + rockyMounds + mesa * smoothstep(30, 140, clearance));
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

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash(i);
    float b = hash(i + vec2(1.0, 0.0));
    float c = hash(i + vec2(0.0, 1.0));
    float d = hash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p *= 2.04;
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 dir = normalize(vWorldDir);
    float h = clamp(dir.y, -0.15, 1.0);

    vec3 groundHaze = vec3(0.886, 0.796, 0.647);
    vec3 horizonWarm = vec3(0.95, 0.87, 0.74);
    vec3 midSky = vec3(0.86, 0.85, 0.81);
    vec3 zenithBlue = vec3(0.60, 0.72, 0.83);

    vec3 col = mix(groundHaze, horizonWarm, smoothstep(-0.06, 0.07, h));
    col = mix(col, midSky, smoothstep(0.06, 0.25, h));
    col = mix(col, zenithBlue, smoothstep(0.24, 0.72, h));

    if (h > 0.03) {
      vec2 cloudUv = dir.xz / (dir.y + 0.20) * 1.25 + vec2(1.2, -0.6);
      float c = smoothstep(0.54, 0.80, fbm(cloudUv));
      float cloudMask = c * smoothstep(0.03, 0.16, h) * (1.0 - smoothstep(0.35, 0.85, h));
      vec3 cloudColor = mix(vec3(0.97, 0.93, 0.86), vec3(1.0, 0.90, 0.74), pow(max(dot(dir, normalize(uSunDir)), 0.0), 3.0));
      col = mix(col, cloudColor, cloudMask * 0.42);
    }

    float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
    col += vec3(1.0, 0.85, 0.58) * pow(sunDot, 10.0) * 0.34;
    col += vec3(1.0, 0.96, 0.86) * pow(sunDot, 180.0) * 0.75;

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
  const { gl, invalidate } = useThree();

  const palmTrunkRef = useRef<THREE.InstancedMesh>(null);
  const palmCrownRef = useRef<THREE.InstancedMesh>(null);
  const acaciaTrunkRef = useRef<THREE.InstancedMesh>(null);
  const acaciaCrownRef = useRef<THREE.InstancedMesh>(null);
  const rockRef = useRef<THREE.InstancedMesh>(null);
  const shrubRef = useRef<THREE.InstancedMesh>(null);
  const houseWallRef = useRef<THREE.InstancedMesh>(null);
  const houseTrimRef = useRef<THREE.InstancedMesh>(null);
  const smokeRef = useRef<THREE.InstancedMesh>(null);

  const skyUniforms = useMemo(
    () => ({
      uSunDir: { value: new THREE.Vector3(180, 175, 130).normalize() },
    }),
    []
  );

  const baseY = Math.min(-0.22, sceneBounds.min[1] - 0.22);
  const centerX = sceneBounds.center[0];
  const centerZ = sceneBounds.center[2];

  const roadNetwork = useMemo(() => buildRoadNetwork(baseY), [baseY]);

  const clearanceField = useMemo(
    () => buildSceneClearanceField(sceneRoot, roadNetwork.roadSegments),
    [sceneRoot, roadNetwork.roadSegments]
  );

  const roadMaterials = useMemo(() => {
    const roadAsphalt = createAsphaltRoadMaterial(1, 1);
    roadAsphalt.material.polygonOffset = true;
    roadAsphalt.material.polygonOffsetFactor = -1;
    roadAsphalt.material.polygonOffsetUnits = -1;

    const highwayDashMat = new THREE.MeshStandardMaterial({
      color: '#e3b432',
      roughness: 0.72,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });

    const dirtTex = createDirtTrackTexture(gl.capabilities.getMaxAnisotropy());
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

    return {
      roadAsphalt,
      highwayDashMat,
      dirtTrackMat,
    };
  }, [gl]);

  const { terrainGeo, terrainMat } = useMemo(() => {
    const sandTex = createDesertSandTexture(gl.capabilities.getMaxAnisotropy());
    const geo = new THREE.PlaneGeometry(3600, 3600, 96, 96);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);

    const cFlatSand = new THREE.Color('#F7E8CF');
    const cDryWash = new THREE.Color('#EBD3B0');
    const cSandstone = new THREE.Color('#D4AE7A');
    const cMesa = new THREE.Color('#C29563');
    const cHorizonHaze = new THREE.Color('#E8D4B2');
    const tmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const wx = pos.getX(i) + centerX;
      const wz = pos.getZ(i) + centerZ;
      pos.setX(i, wx);
      pos.setZ(i, wz);

      const clearance = clearanceField.getClearanceMeters(wx, wz);
      const wy = getDesertHeight(wx, wz, clearance, baseY);
      pos.setY(i, wy);

      const washT = 0.5 + 0.5 * Math.sin(wx * 0.018 - wz * 0.014);
      const hillSlope = smoothstep(2.5, 18, wy - baseY);
      const mesaT = smoothstep(16, 48, wy - baseY);
      const radialDist = Math.hypot(wx - centerX, wz - centerZ);
      const horizonT = smoothstep(1350, 1780, radialDist);

      tmp.copy(cFlatSand).lerp(cDryWash, washT * 0.55);
      tmp.lerp(cSandstone, hillSlope * 0.72);
      tmp.lerp(cMesa, mesaT * 0.78);
      tmp.lerp(cHorizonHaze, horizonT * 0.8);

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
      envMapIntensity: 0.22,
    });

    return { terrainGeo: geo, terrainMat: mat };
  }, [gl, centerX, centerZ, baseY, clearanceField]);

  const propAssets = useMemo(() => {
    const palm = createDatePalmGeometries();
    const acacia = createDesertAcaciaGeometries();
    const rockGeo = createDesertRockGeometry();
    const shrubGeo = createDesertShrubGeometry();
    const house = createRuralDesertHouseGeometries();
    const smokeGeo = new THREE.PlaneGeometry(1, 1);
    const smokeTex = createSmokeWispTexture();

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
      envMapIntensity: 0.3,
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
      envMapIntensity: 0.25,
    });
    const rockMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.95,
      metalness: 0.02,
      flatShading: true,
      envMapIntensity: 0.2,
    });
    const shrubMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.92,
      metalness: 0.01,
      envMapIntensity: 0.2,
    });
    const houseWallMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.88,
      metalness: 0.02,
      envMapIntensity: 0.24,
    });
    const houseTrimMat = new THREE.MeshStandardMaterial({
      color: '#5A4A3A',
      roughness: 0.8,
      metalness: 0.08,
    });
    const smokeMat = new THREE.MeshBasicMaterial({
      map: smokeTex,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
      side: THREE.DoubleSide,
      color: '#F0DEC0',
      fog: true,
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
      smokeGeo,
      palmTrunkMat,
      palmCrownMat,
      acaciaTrunkMat,
      acaciaCrownMat,
      rockMat,
      shrubMat,
      houseWallMat,
      houseTrimMat,
      smokeMat,
    };
  }, []);

  const placements = useMemo(() => {
    const rng = createRng(20261218);
    const dummy = new THREE.Object3D();

    const palms: InstancePlacement[] = [];
    const acacias: InstancePlacement[] = [];
    const rocks: InstancePlacement[] = [];
    const shrubs: InstancePlacement[] = [];
    const houses: InstancePlacement[] = [];
    const smokes: InstancePlacement[] = [];

    const palmColors = ['#46732D', '#548036', '#628D3F', '#416B29'].map((c) => new THREE.Color(c));
    const acaciaColors = ['#4B682C', '#5C7838', '#6A813E', '#455E27'].map((c) => new THREE.Color(c));
    // Sand-matched desert sandstone stone colors
    const rockColors = ['#DFBE8E', '#D5B280', '#E4C79B', '#CCA774', '#D9B888'].map(
      (c) => new THREE.Color(c)
    );
    const shrubColors = ['#6A7C3E', '#7E8949', '#5B6D36', '#8E8A52'].map((c) => new THREE.Color(c));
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

    // 0. ~45 Rural Desert Houses placed neatly alongside sub-roads & dirt tracks
    for (const anchor of roadNetwork.houseAnchors) {
      if (houses.length >= 45) break;
      const c = clearanceField.getClearanceMeters(anchor.x, anchor.z);
      if (c < 14) continue;
      const y = getDesertHeight(anchor.x, anchor.z, c, baseY);
      if (y - baseY > 12) continue;
      if (!isFarEnough(houseSpots, anchor.x, anchor.z, 26)) continue;

      const s = 0.85 + rng() * 0.37;
      dummy.position.set(anchor.x, y - 0.12, anchor.z);
      dummy.rotation.set(0, anchor.yaw + (rng() - 0.5) * 0.08, 0);
      dummy.scale.set(s, s * (0.94 + rng() * 0.14), s);
      dummy.updateMatrix();

      houses.push({
        matrix: dummy.matrix.clone(),
        color: houseColors[Math.floor(rng() * houseColors.length)],
      });
      houseSpots.push([anchor.x, anchor.z]);
    }

    const addPalm = (x: number, z: number) => {
      const clearance = clearanceField.getClearanceMeters(x, z);
      const y = getDesertHeight(x, z, clearance, baseY);
      const s = 0.95 + rng() * 0.5;
      dummy.position.set(x, y - 0.25, z);
      dummy.rotation.set((rng() - 0.5) * 0.14, rng() * Math.PI * 2, (rng() - 0.5) * 0.14);
      dummy.scale.set(s, s * (0.94 + rng() * 0.16), s);
      dummy.updateMatrix();
      palms.push({
        matrix: dummy.matrix.clone(),
        color: palmColors[Math.floor(rng() * palmColors.length)],
      });
      palmSpots.push([x, z]);
    };

    // 1a. ~55 tall Date Palms in dense clusters of 3-5 near roads & estate outer flanks
    let attempts = 0;
    while (palms.length < 55 && attempts < 1800) {
      attempts++;
      const cx = (rng() * 2 - 1) * 680 + centerX * 0.3;
      const cz = (rng() * 2 - 1) * 680 + centerZ * 0.3;
      if (Math.hypot(cx - centerX, cz - centerZ) > 740) continue;
      const c = clearanceField.getClearanceMeters(cx, cz);
      if (c < 18 || c > 62) continue;
      if (!isFarEnough(houseSpots, cx, cz, 12)) continue;

      const clusterSize = 3 + Math.floor(rng() * 3);
      for (let k = 0; k < clusterSize && palms.length < 55; k++) {
        const px = cx + (rng() - 0.5) * 24;
        const pz = cz + (rng() - 0.5) * 24;
        const pc = clearanceField.getClearanceMeters(px, pz);
        if (pc < 16 || pc > 74) continue;
        if (!isFarEnough(houseSpots, px, pz, 11)) continue;
        if (!isFarEnough(palmSpots, px, pz, 6.2)) continue;
        addPalm(px, pz);
      }
    }

    // 1b. ~120 Date Palms in dense desert oasis clusters of 2-4
    attempts = 0;
    while (palms.length < 175 && attempts < 2800) {
      attempts++;
      const cx = -880 + rng() * 1820;
      const cz = -880 + rng() * 1760;
      const c = clearanceField.getClearanceMeters(cx, cz);
      if (c < 24) continue;
      const groundH = getDesertHeight(cx, cz, c, baseY) - baseY;
      if (groundH > 22) continue;
      if (!isFarEnough(houseSpots, cx, cz, 12)) continue;

      const clusterSize = 2 + Math.floor(rng() * 3);
      for (let k = 0; k < clusterSize && palms.length < 175; k++) {
        const px = cx + (rng() - 0.5) * 26;
        const pz = cz + (rng() - 0.5) * 26;
        const pc = clearanceField.getClearanceMeters(px, pz);
        if (pc < 20) continue;
        if (!isFarEnough(houseSpots, px, pz, 11)) continue;
        if (!isFarEnough(palmSpots, px, pz, 7.0)) continue;
        addPalm(px, pz);
      }
    }

    // 2. ~60 Umbrella Acacia Trees spaced >= 22m apart
    attempts = 0;
    while (acacias.length < 60 && attempts < 2200) {
      attempts++;
      const x = -780 + rng() * 1600;
      const z = -780 + rng() * 1560;
      const c = clearanceField.getClearanceMeters(x, z);
      if (c < 22) continue;
      const y = getDesertHeight(x, z, c, baseY);
      if (y - baseY > 24) continue;
      if (!isFarEnough(houseSpots, x, z, 14)) continue;
      if (!isFarEnough(acaciaSpots, x, z, 22)) continue;
      if (!isFarEnough(palmSpots, x, z, 9)) continue;

      const s = 0.8 + rng() * 0.65;
      dummy.position.set(x, y - 0.2, z);
      dummy.rotation.set((rng() - 0.5) * 0.08, rng() * Math.PI * 2, (rng() - 0.5) * 0.08);
      dummy.scale.set(s * (0.95 + rng() * 0.2), s * (0.9 + rng() * 0.18), s * (0.95 + rng() * 0.2));
      dummy.updateMatrix();

      acacias.push({
        matrix: dummy.matrix.clone(),
        color: acaciaColors[Math.floor(rng() * acaciaColors.length)],
      });
      acaciaSpots.push([x, z]);
    }

    // 3. ~210 Sand-Matched Sandstone Boulders in ~52 natural clusters of 3-5
    attempts = 0;
    while (rocks.length < 210 && attempts < 2100) {
      attempts++;
      const cx = -850 + rng() * 1750;
      const cz = -850 + rng() * 1700;
      const c = clearanceField.getClearanceMeters(cx, cz);
      if (c < 16) continue;
      if (!isFarEnough(houseSpots, cx, cz, 14)) continue;
      if (!isFarEnough(rockClusterSpots, cx, cz, 24)) continue;
      rockClusterSpots.push([cx, cz]);

      const countInCluster = 3 + Math.floor(rng() * 3);
      for (let r = 0; r < countInCluster && rocks.length < 210; r++) {
        const isMain = r === 0;
        const offsetAngle = rng() * Math.PI * 2;
        const offsetDist = isMain ? 0 : 2.8 + rng() * 7.5;
        const rx = cx + Math.cos(offsetAngle) * offsetDist;
        const rz = cz + Math.sin(offsetAngle) * offsetDist;
        const rc = clearanceField.getClearanceMeters(rx, rz);
        if (rc < 15) continue;
        if (!isFarEnough(houseSpots, rx, rz, 11)) continue;

        const ry = getDesertHeight(rx, rz, rc, baseY);
        const baseScale = isMain ? 2.2 + rng() * 3.0 : 0.8 + rng() * 1.5;
        dummy.position.set(rx, ry - 0.15, rz);
        dummy.rotation.set((rng() - 0.5) * 0.25, rng() * Math.PI * 2, (rng() - 0.5) * 0.25);
        dummy.scale.set(
          baseScale * (1.05 + rng() * 0.35),
          baseScale * (0.58 + rng() * 0.28),
          baseScale * (0.95 + rng() * 0.35)
        );
        dummy.updateMatrix();

        rocks.push({
          matrix: dummy.matrix.clone(),
          color: rockColors[Math.floor(rng() * rockColors.length)],
        });
      }
    }

    // 4a. ~120 Arid Shrubs near rock clusters and palm bases
    const anchorPool = [...rockClusterSpots, ...palmSpots];
    let shrubAttempts = 0;
    while (shrubs.length < 120 && shrubAttempts < 1200 && anchorPool.length > 0) {
      shrubAttempts++;
      const [ax, az] = anchorPool[Math.floor(rng() * anchorPool.length)];
      const ang = rng() * Math.PI * 2;
      const dist = 2.5 + rng() * 9.5;
      const sx = ax + Math.cos(ang) * dist;
      const sz = az + Math.sin(ang) * dist;
      const sc = clearanceField.getClearanceMeters(sx, sz);
      if (sc < 14) continue;
      if (!isFarEnough(houseSpots, sx, sz, 10)) continue;

      const sy = getDesertHeight(sx, sz, sc, baseY);
      const scale = 0.7 + rng() * 1.0;
      dummy.position.set(sx, sy - 0.1, sz);
      dummy.rotation.set((rng() - 0.5) * 0.12, rng() * Math.PI * 2, (rng() - 0.5) * 0.12);
      dummy.scale.set(scale * (1.0 + rng() * 0.25), scale * (0.75 + rng() * 0.3), scale);
      dummy.updateMatrix();

      shrubs.push({
        matrix: dummy.matrix.clone(),
        color: shrubColors[Math.floor(rng() * shrubColors.length)],
      });
    }

    // 4b. ~120 Arid Shrubs lightly scattered across open desert sand
    shrubAttempts = 0;
    while (shrubs.length < 240 && shrubAttempts < 1600) {
      shrubAttempts++;
      const sx = -840 + rng() * 1700;
      const sz = -840 + rng() * 1680;
      const sc = clearanceField.getClearanceMeters(sx, sz);
      if (sc < 14) continue;
      if (!isFarEnough(houseSpots, sx, sz, 10)) continue;

      const sy = getDesertHeight(sx, sz, sc, baseY);
      const scale = 0.7 + rng() * 1.0;
      dummy.position.set(sx, sy - 0.1, sz);
      dummy.rotation.set((rng() - 0.5) * 0.12, rng() * Math.PI * 2, (rng() - 0.5) * 0.12);
      dummy.scale.set(scale * (1.0 + rng() * 0.25), scale * (0.75 + rng() * 0.3), scale);
      dummy.updateMatrix();

      shrubs.push({
        matrix: dummy.matrix.clone(),
        color: shrubColors[Math.floor(rng() * shrubColors.length)],
      });
    }

    // 5. ~26 Atmospheric Smoke / Desert Dust Wisps drifting around outer outskirts
    const estateCenterX = -34;
    const estateCenterZ = -15;
    for (let i = 0; i < 26; i++) {
      const ang = (i / 26) * Math.PI * 2 + (rng() - 0.5) * 0.28;
      const dist = 360 + rng() * 790;
      const wx = estateCenterX + Math.cos(ang) * dist;
      const wz = estateCenterZ + Math.sin(ang) * dist;
      const c = clearanceField.getClearanceMeters(wx, wz);
      const groundY = getDesertHeight(wx, wz, c, baseY);
      const wy = groundY + 12 + rng() * 34;

      const w = 140 + rng() * 180;
      const h = 45 + rng() * 50;
      dummy.position.set(wx, wy, wz);
      // Orient softly toward overview camera (+X side) with gentle random yaw/pitch variation
      dummy.rotation.set(
        (rng() - 0.5) * 0.22,
        Math.PI * 0.5 + (rng() - 0.5) * 0.9,
        (rng() - 0.5) * 0.08
      );
      dummy.scale.set(w, h, 1);
      dummy.updateMatrix();

      smokes.push({
        matrix: dummy.matrix.clone(),
        color: new THREE.Color('#F0DEC0'),
      });
    }

    return { palms, acacias, rocks, shrubs, houses, smokes };
  }, [clearanceField, roadNetwork.houseAnchors, baseY, centerX, centerZ]);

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
    applyInstances(smokeRef.current, placements.smokes, false);

    gl.shadowMap.needsUpdate = true;
    invalidate();
  }, [placements, gl, invalidate]);

  useEffect(() => {
    return () => {
      terrainGeo.dispose();
      terrainMat.dispose();
      roadNetwork.asphaltGeo.dispose();
      roadNetwork.highwayDashGeo.dispose();
      roadNetwork.dirtTrackGeo.dispose();
      roadMaterials.roadAsphalt.dispose();
      roadMaterials.highwayDashMat.dispose();
      roadMaterials.dirtTrackMat.dispose();
      propAssets.palmTrunkGeo.dispose();
      propAssets.palmCrownGeo.dispose();
      propAssets.acaciaTrunkGeo.dispose();
      propAssets.acaciaCrownGeo.dispose();
      propAssets.rockGeo.dispose();
      propAssets.shrubGeo.dispose();
      propAssets.houseWallGeo.dispose();
      propAssets.houseTrimGeo.dispose();
      propAssets.smokeGeo.dispose();
      propAssets.palmTrunkMat.dispose();
      propAssets.palmCrownMat.dispose();
      propAssets.acaciaTrunkMat.dispose();
      propAssets.acaciaCrownMat.dispose();
      propAssets.rockMat.dispose();
      propAssets.shrubMat.dispose();
      propAssets.houseWallMat.dispose();
      propAssets.houseTrimMat.dispose();
      propAssets.smokeMat.dispose();
    };
  }, [terrainGeo, terrainMat, roadNetwork, roadMaterials, propAssets]);

  return (
    <group name="SurroundingLandscape">
      {/* Golden Desert Sky Dome */}
      <mesh renderOrder={-10} raycast={noopRaycast}>
        <sphereGeometry args={[3800, 24, 16]} />
        <shaderMaterial
          side={THREE.BackSide}
          depthWrite={false}
          uniforms={skyUniforms}
          vertexShader={SKY_VERTEX_SHADER}
          fragmentShader={SKY_FRAGMENT_SHADER}
        />
      </mesh>

      {/* Sculpted Gadap Desert Sand, Dunes & Flat-Topped Mesas */}
      <mesh geometry={terrainGeo} material={terrainMat} receiveShadow raycast={noopRaycast} />

      {/* Extended Interconnected Road Network (Same texture as main road) */}
      <mesh
        geometry={roadNetwork.asphaltGeo}
        material={roadMaterials.roadAsphalt.material}
        receiveShadow
        raycast={noopRaycast}
      />
      <mesh
        geometry={roadNetwork.highwayDashGeo}
        material={roadMaterials.highwayDashMat}
        raycast={noopRaycast}
      />
      <mesh
        geometry={roadNetwork.dirtTrackGeo}
        material={roadMaterials.dirtTrackMat}
        receiveShadow
        raycast={noopRaycast}
      />

      {/* Full Farmhouse & Swimming Pool Oasis Layouts on the 3 Pointed Sites */}
      <NearbyFarmhouses />

      {/* Rural Desert Houses & Walled Compounds along Sub-Roads */}
      <instancedMesh
        ref={houseWallRef}
        args={[propAssets.houseWallGeo, propAssets.houseWallMat, Math.max(1, placements.houses.length)]}
        castShadow
        receiveShadow
        frustumCulled={false}
        raycast={noopRaycast}
      />
      <instancedMesh
        ref={houseTrimRef}
        args={[propAssets.houseTrimGeo, propAssets.houseTrimMat, Math.max(1, placements.houses.length)]}
        castShadow
        receiveShadow
        frustumCulled={false}
        raycast={noopRaycast}
      />

      {/* Tall Dense Date Palm Trees */}
      <instancedMesh
        ref={palmTrunkRef}
        args={[propAssets.palmTrunkGeo, propAssets.palmTrunkMat, Math.max(1, placements.palms.length)]}
        castShadow
        receiveShadow
        frustumCulled={false}
        raycast={noopRaycast}
      />
      <instancedMesh
        ref={palmCrownRef}
        args={[propAssets.palmCrownGeo, propAssets.palmCrownMat, Math.max(1, placements.palms.length)]}
        castShadow
        receiveShadow
        frustumCulled={false}
        raycast={noopRaycast}
      />

      {/* Desert Acacia Umbrella Trees */}
      <instancedMesh
        ref={acaciaTrunkRef}
        args={[propAssets.acaciaTrunkGeo, propAssets.acaciaTrunkMat, Math.max(1, placements.acacias.length)]}
        castShadow
        receiveShadow
        frustumCulled={false}
        raycast={noopRaycast}
      />
      <instancedMesh
        ref={acaciaCrownRef}
        args={[propAssets.acaciaCrownGeo, propAssets.acaciaCrownMat, Math.max(1, placements.acacias.length)]}
        castShadow
        receiveShadow
        frustumCulled={false}
        raycast={noopRaycast}
      />

      {/* Sand-Matched Weathered Sandstone Rocks & Boulders */}
      <instancedMesh
        ref={rockRef}
        args={[propAssets.rockGeo, propAssets.rockMat, Math.max(1, placements.rocks.length)]}
        castShadow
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

      {/* Soft Atmospheric Smoke / Desert Dust Wisps */}
      <instancedMesh
        ref={smokeRef}
        args={[propAssets.smokeGeo, propAssets.smokeMat, Math.max(1, placements.smokes.length)]}
        renderOrder={2}
        frustumCulled={false}
        raycast={noopRaycast}
      />
    </group>
  );
});
