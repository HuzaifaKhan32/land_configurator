'use client';

import { memo, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { NearbyFarmhouses } from '@/components/NearbyFarmhouses';
import { NeighborBoundaries } from '@/components/NeighborBoundaries';
import type { TreeInstanceItem } from '@/components/TreeInstances';
import type { PalmTreeModel } from '@/lib/natureKit';
import {
  applyFoliageSssAndWind,
  createAcaciaLeafCardTexture,
  createAlphaAcaciaTreeGeometries,
  createAlphaBushCardGeometry,
  createAlphaNeedleTreeGeometries,
  createBushLeafCardTexture,
  createGrassTuftTexture,
  createInstancedGrassTuftGeometry,
  createPineNeedleCardTexture,
  createWildflowerClusterGeometry,
  type SceneAnimUniforms,
} from '@/lib/alphaFoliage';
import {
  PLANT_MASK_MIN_X,
  PLANT_MASK_MIN_Z,
  PLANT_MASK_SPAN_X,
  PLANT_MASK_SPAN_Z,
  buildExpandedTerrainGeometry,
  createProceduralTerrainMaterial,
  getTerrainHeight,
} from '@/lib/terrainEngine';
import {
  AL_JANNAT_VILLAGE_POLYGON_WORLD,
  BEHIND_COMPOUND_POLYGON,
  SARENA_CITY_BOUNDARY_POLYGON,
  SARENA_CITY_CENTER,
} from '@/data/nearbyProjects';
import {
  HIGHWAY_POLYLINES,
  SOCIETY_CLEARANCE,
  SUBROAD_POLYLINES,
  buildRoadNetwork,
  type RoadSegment2D,
} from '@/lib/desertRoads';
import {
  createCustomAcaciaTreeGeometry,
  createCustomLushBushGeometry,
  createCustomShadeTreeGeometry,
  createDesertRockGeometry,
  createRuralDesertHouseGeometries,
  createWildAccidentalPlantGeometry,
} from '@/lib/foliageGeometries';
import { useTreeKit } from '@/lib/natureKit';
import { normalizeMeshKey } from '@/data/plots';
import { resolveLogicalMeshName } from '@/lib/plotDiscovery';
import { createAsphaltRoadMaterial, createMarkedAsphaltRoadMaterial } from '@/lib/roadMaterial';
import type { DiscoveredPlot, SceneBoundsInfo } from '@/types/plot';

interface SurroundingLandscapeProps {
  sceneBounds: SceneBoundsInfo;
  sceneRoot: THREE.Object3D;
  plots: DiscoveredPlot[];
  isMobile?: boolean;
  animUniforms: SceneAnimUniforms;
}

const noopRaycast = () => null;

const SARENA_CITY_X = SARENA_CITY_CENTER[0];
const SARENA_CITY_Z = SARENA_CITY_CENTER[1];

// Exact polygon matching Plane.020 walls + Mosque + Main Gate + full Agriculture Land 1 & 2
const ESTATE_POLYGON: Array<[number, number]> = [
  [141.2, -90.0],
  [141.2, 174.0],
  [1.0, 204.2],
  [-94.2, 241.7],
  [-142.3, 118.6],
  [-70.2, 131.3],
  [-33.8, -94.6],
  [-80.4, -97.4],
  [-174.5, -103.2],
  [-137.5, -135.0],
  [-111.0, -158.0],
  [-97.1, -170.0],
  [-59.6, -203.6],
];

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

function isInsideEstateFootprint(x: number, z: number, margin = 3.8): boolean {
  if (isPointInPolygon(x, z, ESTATE_POLYGON)) return true;
  if (margin <= 0) return false;
  for (let i = 0; i < ESTATE_POLYGON.length; i++) {
    const [ax, az] = ESTATE_POLYGON[i];
    const [bx, bz] = ESTATE_POLYGON[(i + 1) % ESTATE_POLYGON.length];
    if (pointToSegDist(x, z, ax, az, bx, bz) < margin) return true;
  }
  return false;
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

function distOutsidePolygon(x: number, z: number, poly: Array<[number, number]>): number {
  if (isPointInPolygon(x, z, poly)) return 0;
  let minD = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const [ax, az] = poly[i];
    const [bx, bz] = poly[(i + 1) % poly.length];
    const d = pointToSegDist(x, z, ax, az, bx, bz);
    if (d < minD) minD = d;
  }
  return minD;
}

function isInsideSarenaPolygon(x: number, z: number, margin = 0): boolean {
  return isInsidePolygonWithMargin(x, z, SARENA_CITY_BOUNDARY_POLYGON, margin);
}

function isInsideVillagePolygon(x: number, z: number, margin = 0): boolean {
  return isInsidePolygonWithMargin(x, z, AL_JANNAT_VILLAGE_POLYGON_WORLD, margin);
}

function isInsideBehindCompound(x: number, z: number, margin = 0): boolean {
  return isInsidePolygonWithMargin(x, z, BEHIND_COMPOUND_POLYGON, margin);
}

function distOutsideEstate(x: number, z: number): number {
  if (isPointInPolygon(x, z, ESTATE_POLYGON)) return 0;
  let minD = Infinity;
  for (let i = 0; i < ESTATE_POLYGON.length; i++) {
    const [ax, az] = ESTATE_POLYGON[i];
    const [bx, bz] = ESTATE_POLYGON[(i + 1) % ESTATE_POLYGON.length];
    const d = pointToSegDist(x, z, ax, az, bx, bz);
    if (d < minD) minD = d;
  }
  return minD;
}

// Exact GLB Plane.020 boundary wall segments (for palms, interior seedbed bushes & clearance)
const BOUNDARY_WALL_SEGMENTS: Array<{
  a: [number, number];
  b: [number, number];
  outN: [number, number];
  inN: [number, number];
  inW: number;
}> = [
    { a: [141.2, -90.0], b: [141.2, 174.0], outN: [1, 0], inN: [-1, 0], inW: 0.55 },
    { a: [-58.1, -203.5], b: [141.2, -90.0], outN: [0.495, -0.869], inN: [-0.495, 0.869], inW: 0.75 },
    { a: [141.2, 174.0], b: [1.0, 204.2], outN: [0.211, 0.978], inN: [-0.211, -0.978], inW: 0.75 },
    { a: [1.0, 204.2], b: [-94.2, 241.7], outN: [0.366, 0.931], inN: [-0.366, -0.931], inW: 0.75 },
    { a: [-94.2, 241.7], b: [-142.3, 118.6], outN: [-0.931, 0.366], inN: [0.931, -0.366], inW: 0.72 },
    { a: [-142.3, 118.6], b: [-70.2, 131.3], outN: [-0.174, -0.985], inN: [0.174, 0.985], inW: 0.82 },
    { a: [-70.2, 131.3], b: [-33.8, -94.6], outN: [-0.987, -0.159], inN: [0.987, 0.159], inW: 0.78 },
  ];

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

let cachedDesertSandTexture: THREE.CanvasTexture | null = null;
let cachedTerrainNormalTexture: THREE.CanvasTexture | null = null;
let cachedTerrainRoughnessTexture: THREE.CanvasTexture | null = null;

/**
 * Generates (once) a seamless 256x256 tangent-space normal map combining
 * gentle wind-rippled sand waves and micro-grit using a periodic Sobel filter.
 */
function createTerrainNormalMap(maxAnisotropy: number): THREE.CanvasTexture {
  if (cachedTerrainNormalTexture) {
    const targetAniso = Math.min(maxAnisotropy, 8);
    if (cachedTerrainNormalTexture.anisotropy !== targetAniso) {
      cachedTerrainNormalTexture.anisotropy = targetAniso;
      cachedTerrainNormalTexture.needsUpdate = true;
    }
    return cachedTerrainNormalTexture;
  }

  const size = 256;
  const hField = new Float32Array(size * size);
  const hash = (ix: number, iy: number, seed: number) => {
    let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
    n = (n ^ (n >>> 13)) >>> 0;
    n = Math.imul(n, 1274126177) >>> 0;
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
  };
  const pNoise = (x: number, y: number, fx: number, fy: number, seed: number) => {
    const px = (x / size) * fx;
    const py = (y / size) * fy;
    const x0 = Math.floor(px);
    const y0 = Math.floor(py);
    const tx = px - x0;
    const ty = py - y0;
    const sx = tx * tx * (3 - 2 * tx);
    const sy = ty * ty * (3 - 2 * ty);
    const ix0 = ((x0 % fx) + fx) % fx;
    const iy0 = ((y0 % fy) + fy) % fy;
    const ix1 = (ix0 + 1) % fx;
    const iy1 = (iy0 + 1) % fy;
    const v00 = hash(ix0, iy0, seed);
    const v10 = hash(ix1, iy0, seed);
    const v01 = hash(ix0, iy1, seed);
    const v11 = hash(ix1, iy1, seed);
    return (v00 + (v10 - v00) * sx) + ((v01 + (v11 - v01) * sx) - (v00 + (v10 - v00) * sx)) * sy;
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n1 = pNoise(x, y, 4, 4, 31);
      const n2 = pNoise(x, y, 12, 12, 79);
      const n3 = pNoise(x, y, 32, 32, 149);
      const grit = pNoise(x, y, 96, 96, 223);
      const ripple = Math.sin(((y / size) * 14 + (n1 - 0.5) * 2.0) * Math.PI * 2) * 0.5 + 0.5;
      hField[y * size + x] = 0.28 * n1 + 0.26 * n2 + 0.18 * n3 + 0.12 * grit + 0.16 * ripple;
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const data = img.data;
  const strength = 2.4;

  const sample = (x: number, y: number) =>
    hField[(((y % size) + size) % size) * size + (((x % size) + size) % size)];

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1.0;
      const invLen = 1 / Math.hypot(dx, dy, dz);

      const idx = (y * size + x) * 4;
      data[idx] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = Math.min(maxAnisotropy, 8);
  tex.colorSpace = THREE.NoColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  cachedTerrainNormalTexture = tex;
  return tex;
}

/**
 * Generates (once) a seamless 256x256 grayscale roughness map in [0.86..0.96]
 * so desert sand and mountain rock scatter light naturally without plastic sheen.
 */
function createTerrainRoughnessMap(maxAnisotropy: number): THREE.CanvasTexture {
  if (cachedTerrainRoughnessTexture) {
    const targetAniso = Math.min(maxAnisotropy, 8);
    if (cachedTerrainRoughnessTexture.anisotropy !== targetAniso) {
      cachedTerrainRoughnessTexture.anisotropy = targetAniso;
      cachedTerrainRoughnessTexture.needsUpdate = true;
    }
    return cachedTerrainRoughnessTexture;
  }

  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const data = img.data;

  const hash = (ix: number, iy: number, seed: number) => {
    let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
    n = (n ^ (n >>> 13)) >>> 0;
    n = Math.imul(n, 1274126177) >>> 0;
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
  };
  const pNoise = (x: number, y: number, fx: number, fy: number, seed: number) => {
    const px = (x / size) * fx;
    const py = (y / size) * fy;
    const x0 = Math.floor(px);
    const y0 = Math.floor(py);
    const tx = px - x0;
    const ty = py - y0;
    const sx = tx * tx * (3 - 2 * tx);
    const sy = ty * ty * (3 - 2 * ty);
    const ix0 = ((x0 % fx) + fx) % fx;
    const iy0 = ((y0 % fy) + fy) % fy;
    const ix1 = (ix0 + 1) % fx;
    const iy1 = (iy0 + 1) % fy;
    const v00 = hash(ix0, iy0, seed);
    const v10 = hash(ix1, iy0, seed);
    const v01 = hash(ix0, iy1, seed);
    const v11 = hash(ix1, iy1, seed);
    return (v00 + (v10 - v00) * sx) + ((v01 + (v11 - v01) * sx) - (v00 + (v10 - v00) * sx)) * sy;
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n1 = pNoise(x, y, 6, 6, 113);
      const n2 = pNoise(x, y, 18, 18, 257);
      const n3 = pNoise(x, y, 48, 48, 389);
      const val = Math.round(220 + (n1 * 0.45 + n2 * 0.35 + n3 * 0.2) * 26); // 0.86..0.96
      const idx = (y * size + x) * 4;
      data[idx] = val;
      data[idx + 1] = val;
      data[idx + 2] = val;
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = Math.min(maxAnisotropy, 8);
  tex.colorSpace = THREE.NoColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  cachedTerrainRoughnessTexture = tex;
  return tex;
}

/**
 * Restored previous seamless 512x512 wind-rippled Gadap desert sand texture.
 */
function createDesertSandTexture(maxAnisotropy: number, isMobile = false): THREE.CanvasTexture {
  if (cachedDesertSandTexture) {
    const targetAniso = Math.min(maxAnisotropy, 8);
    if (cachedDesertSandTexture.anisotropy !== targetAniso) {
      cachedDesertSandTexture.anisotropy = targetAniso;
      cachedDesertSandTexture.needsUpdate = true;
    }
    return cachedDesertSandTexture;
  }

  const size = isMobile ? 256 : 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const data = img.data;

  const hash = (ix: number, iy: number, seed: number) => {
    let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
    n = (n ^ (n >>> 13)) >>> 0;
    n = Math.imul(n, 1274126177) >>> 0;
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
  };
  const pNoise = (x: number, y: number, fx: number, fy: number, seed: number) => {
    const px = (x / size) * fx;
    const py = (y / size) * fy;
    const x0 = Math.floor(px);
    const y0 = Math.floor(py);
    const tx = px - x0;
    const ty = py - y0;
    const sx = tx * tx * (3 - 2 * tx);
    const sy = ty * ty * (3 - 2 * ty);
    const ix0 = ((x0 % fx) + fx) % fx;
    const iy0 = ((y0 % fy) + fy) % fy;
    const ix1 = (ix0 + 1) % fx;
    const iy1 = (iy0 + 1) % fy;
    const v00 = hash(ix0, iy0, seed);
    const v10 = hash(ix1, iy0, seed);
    const v01 = hash(ix0, iy1, seed);
    const v11 = hash(ix1, iy1, seed);
    const a = v00 + (v10 - v00) * sx;
    const b = v01 + (v11 - v01) * sx;
    return a + (b - a) * sy;
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n1 = pNoise(x, y, 4, 4, 17);
      const n2 = pNoise(x, y, 10, 10, 43);
      const n3 = pNoise(x, y, 24, 24, 89);
      const grit = pNoise(x, y, 128, 128, 151);

      const ripple =
        Math.sin(((y / size) * 20 + (n1 - 0.5) * 2.2) * Math.PI * 2) * 0.5 + 0.5;
      const base = 0.36 * n1 + 0.28 * n2 + 0.2 * n3 + 0.16 * ripple;
      const micro = (grit - 0.5) * 18;

      const r = Math.max(0, Math.min(255, Math.round(202 + base * 28 + micro)));
      const g = Math.max(0, Math.min(255, Math.round(174 + base * 25 + micro * 0.9)));
      const b = Math.max(0, Math.min(255, Math.round(132 + base * 20 + micro * 0.8)));

      const i4 = (y * size + x) * 4;
      data[i4] = r;
      data[i4 + 1] = g;
      data[i4 + 2] = b;
      data[i4 + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 1);
  tex.anisotropy = Math.min(maxAnisotropy, 8);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;

  cachedDesertSandTexture = tex;
  return tex;
}

/**
 * Seamless 256x256 olive-meadow grass texture used ONLY beneath placed foliage.
 * RGB is sRGB olive-meadow (decoded in GLSL); Alpha holds organic tuft breakup noise.
 */
function createPlantGrassTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const data = img.data;

  const hash = (ix: number, iy: number, seed: number) => {
    let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
    n = (n ^ (n >>> 13)) >>> 0;
    n = Math.imul(n, 1274126177) >>> 0;
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
  };
  const pNoise = (x: number, y: number, fx: number, fy: number, seed: number) => {
    const px = (x / size) * fx;
    const py = (y / size) * fy;
    const x0 = Math.floor(px);
    const y0 = Math.floor(py);
    const tx = px - x0;
    const ty = py - y0;
    const ux = tx * tx * (3 - 2 * tx);
    const uy = ty * ty * (3 - 2 * ty);
    const ix0 = ((x0 % fx) + fx) % fx;
    const ix1 = (ix0 + 1) % fx;
    const iy0 = ((y0 % fy) + fy) % fy;
    const iy1 = (iy0 + 1) % fy;
    const a = hash(ix0, iy0, seed);
    const b = hash(ix1, iy0, seed);
    const c = hash(ix0, iy1, seed);
    const d = hash(ix1, iy1, seed);
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nMacro = pNoise(x, y, 4, 4, 101);
      const nMid = pNoise(x, y, 10, 10, 211);
      const nFine = pNoise(x, y, 28, 28, 307);
      const nBlade = pNoise(x, y, 52, 52, 401);

      const gMix = nMacro * 0.5 + nMid * 0.32 + nFine * 0.18;
      // Olive-meadow gradient: #4c6b31 (76,107,49) -> #5e803c (94,128,60) -> #709148 (112,145,72)
      let r: number;
      let g: number;
      let b: number;
      if (gMix < 0.5) {
        const t = gMix * 2;
        r = 76 + (94 - 76) * t;
        g = 107 + (128 - 107) * t;
        b = 49 + (60 - 49) * t;
      } else {
        const t = (gMix - 0.5) * 2;
        r = 94 + (112 - 94) * t;
        g = 128 + (145 - 128) * t;
        b = 60 + (72 - 60) * t;
      }

      // Subtle #7fa053 (127,160,83) sunlit blade highlights
      if (nBlade > 0.68) {
        const ht = ((nBlade - 0.68) / 0.32) * 0.55;
        r = r + (127 - r) * ht;
        g = g + (160 - g) * ht;
        b = b + (83 - b) * ht;
      }

      // Periodic multi-octave organic edge-breakup noise in Alpha
      const edgeNoise = Math.max(
        0,
        Math.min(
          1,
          pNoise(x, y, 6, 6, 509) * 0.48 +
            pNoise(x, y, 14, 14, 617) * 0.34 +
            pNoise(x, y, 30, 30, 733) * 0.18
        )
      );

      const idx = (y * size + x) * 4;
      data[idx] = Math.round(Math.max(0, Math.min(255, r)));
      data[idx + 1] = Math.round(Math.max(0, Math.min(255, g)));
      data[idx + 2] = Math.round(Math.max(0, Math.min(255, b)));
      data[idx + 3] = Math.round(edgeNoise * 255);
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = Math.min(maxAnisotropy, 8);
  tex.colorSpace = THREE.NoColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Linear 512x512 ground mask splatted strictly at the exact placed coordinates
 * of trees, bushes, wild plants, and outer palms (zeros out estate, roads, Village, Sarena City).
 */
function createPlantGroundMaskTexture(
  placements: {
    palms: TreeInstanceItem[];
    shadeTrees: InstancePlacement[];
    acaciaTrees: InstancePlacement[];
    bushes: InstancePlacement[];
    wildPlants: InstancePlacement[];
    grassTufts?: InstancePlacement[];
  },
  roadSegments: RoadSegment2D[],
  isMobile = false
): THREE.DataTexture {
  const size = isMobile ? 256 : 512;
  const mask = new Float32Array(size * size);
  const invSpanX = size / PLANT_MASK_SPAN_X;
  const invSpanZ = size / PLANT_MASK_SPAN_Z;

  const splat = (wx: number, wz: number, radius: number, peak: number) => {
    const px0 = Math.max(0, Math.floor((wx - radius - PLANT_MASK_MIN_X) * invSpanX));
    const px1 = Math.min(size - 1, Math.ceil((wx + radius - PLANT_MASK_MIN_X) * invSpanX));
    const pz0 = Math.max(0, Math.floor((wz - radius - PLANT_MASK_MIN_Z) * invSpanZ));
    const pz1 = Math.min(size - 1, Math.ceil((wz + radius - PLANT_MASK_MIN_Z) * invSpanZ));
    const invR = 1 / Math.max(0.01, radius);

    for (let pz = pz0; pz <= pz1; pz++) {
      const cz = PLANT_MASK_MIN_Z + ((pz + 0.5) / size) * PLANT_MASK_SPAN_Z;
      const dz = (cz - wz) * invR;
      const dzSq = dz * dz;
      if (dzSq >= 1) continue;
      const row = pz * size;
      for (let px = px0; px <= px1; px++) {
        const cx = PLANT_MASK_MIN_X + ((px + 0.5) / size) * PLANT_MASK_SPAN_X;
        const dx = (cx - wx) * invR;
        const dSq = dx * dx + dzSq;
        if (dSq >= 1) continue;
        const t = 1 - dSq;
        const w = t * t * peak;
        const idx = row + px;
        mask[idx] = 1 - (1 - mask[idx]) * (1 - w);
      }
    }
  };

  const splatList = (items: Array<{ matrix: THREE.Matrix4 }>, radiusMult: number, peak: number, skipEstate = false) => {
    for (let i = 0; i < items.length; i++) {
      const e = items[i].matrix.elements;
      const wx = e[12];
      const wz = e[14];
      if (skipEstate && isInsideEstateFootprint(wx, wz, 0)) continue;
      const scale = Math.max(0.25, Math.hypot(e[0], e[2]));
      splat(wx, wz, radiusMult * scale, peak);
    }
  };

  splatList(placements.shadeTrees, 6.8, 0.92);
  splatList(placements.acaciaTrees, 7.6, 0.88);
  splatList(placements.bushes, 3.8, 0.95);
  splatList(placements.wildPlants, 2.9, 0.78);
  splatList(placements.palms, 4.2, 0.72, true);

  // Smooth low-frequency 2D noise helper for broad organic green land/scrub patches
  const hash2 = (ix: number, iz: number, seed: number) => {
    let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(seed, 1442695041);
    n = (n ^ (n >>> 13)) >>> 0;
    n = Math.imul(n, 1274126177) >>> 0;
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
  };
  const vNoise2 = (x: number, z: number, seed: number) => {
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
  };
  const patchFbm = (wx: number, wz: number) =>
    vNoise2(wx * 0.0085, wz * 0.0085, 61) * 0.52 +
    vNoise2(wx * 0.019, wz * 0.019, 127) * 0.31 +
    vNoise2(wx * 0.041, wz * 0.041, 211) * 0.17;

  // R = tight foliage understory grass; G = broad organic green agricultural/scrub patches
  // Exact zero-margin interiors excluded (estate, Al Jannat Village); zero outer cut bands; soft far-edge fade
  const data = new Uint8Array(size * size * 4);
  for (let pz = 0; pz < size; pz++) {
    const wz = PLANT_MASK_MIN_Z + ((pz + 0.5) / size) * PLANT_MASK_SPAN_Z;
    const vNorm = (pz + 0.5) / size;
    const vFade = smoothstep(0.0, 0.14, vNorm) * smoothstep(1.0, 0.86, vNorm);
    const row = pz * size;
    for (let px = 0; px < size; px++) {
      const idx = row + px;
      const wx = PLANT_MASK_MIN_X + ((px + 0.5) / size) * PLANT_MASK_SPAN_X;
      const uNorm = (px + 0.5) / size;
      const outerFade = smoothstep(0.0, 0.14, uNorm) * smoothstep(1.0, 0.86, uNorm) * vFade;
      let valR = mask[idx];
      let valG = 0;

      let blocked = false;
      if (
        isPointInPolygon(wx, wz, ESTATE_POLYGON) ||
        isInsideVillagePolygon(wx, wz, 2) ||
        isInsideSarenaPolygon(wx, wz, 2) ||
        isInsideBehindCompound(wx, wz, 0.5)
      ) {
        blocked = true;
      }

      if (!blocked) {
        let minRoadDist = Infinity;
        for (let i = 0; i < roadSegments.length; i++) {
          const s = roadSegments[i];
          const d = pointToSegDist(wx, wz, s.ax, s.az, s.bx, s.bz) - s.halfWidth;
          if (d < minRoadDist) minRoadDist = d;
        }
        // Enriched organic meadow patches framing estate, roads & village
        const roadProx = 1 - smoothstep(4, 115, Math.max(0, minRoadDist));
        const vProx = 1 - smoothstep(35, 220, Math.hypot(wx - 10, wz - -315));
        const nVal = patchFbm(wx, wz);
        const threshold = 0.46 - roadProx * 0.14 - vProx * 0.16;
        valG = smoothstep(threshold, threshold + 0.24, nVal) * 0.84;
      }

      if (blocked) {
        valR = 0;
        valG = 0;
      } else {
        valR *= outerFade;
        valG *= outerFade;
      }

      const o = idx * 4;
      data[o] = Math.min(255, Math.round(valR * 255));
      data[o + 1] = Math.min(255, Math.round(valG * 255));
      data[o + 2] = 0;
      data[o + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.flipY = false;
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

interface ClearanceField {
  getClearanceMeters: (x: number, z: number) => number;
}

function buildSceneClearanceField(
  sceneRoot: THREE.Object3D,
  extraRoadSegments: RoadSegment2D[] = []
): ClearanceField {
  const gridN = 128;
  const minX = -1250;
  const maxX = 1200;
  const minZ = -1250;
  const maxZ = 1250;
  const spanX = maxX - minX;
  const spanZ = maxZ - minZ;
  const cellW = spanX / gridN;
  const cellH = spanZ / gridN;
  const avgCell = (cellW + cellH) * 0.5;

  const INF = 60000;
  const distGrid = new Uint16Array(gridN * gridN);
  distGrid.fill(INF);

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

  void sceneRoot;
  // Rasterize exact 10-vertex estate polygon (so outside concave pockets stay open for greenery!)
  {
    const gx0 = Math.max(0, Math.floor(((-148 - minX) / spanX) * gridN));
    const gx1 = Math.min(gridN - 1, Math.floor(((148 - minX) / spanX) * gridN));
    const gz0 = Math.max(0, Math.floor(((-210 - minZ) / spanZ) * gridN));
    const gz1 = Math.min(gridN - 1, Math.floor(((248 - minZ) / spanZ) * gridN));
    for (let gz = gz0; gz <= gz1; gz++) {
      const wz = minZ + (gz + 0.5) * cellH;
      for (let gx = gx0; gx <= gx1; gx++) {
        const wx = minX + (gx + 0.5) * cellW;
        if (isPointInPolygon(wx, wz, ESTATE_POLYGON)) {
          distGrid[gz * gridN + gx] = 0;
        }
      }
    }
  }

  {
    const { origin, minU, maxU, minV, maxV } = SOCIETY_CLEARANCE;
    const maxAbsU = Math.max(Math.abs(minU), Math.abs(maxU));
    const maxAbsV = Math.max(Math.abs(minV), Math.abs(maxV));
    const boundR = Math.hypot(maxAbsU, maxAbsV);
    const gx0 = Math.max(0, Math.floor(((origin[0] - boundR - minX) / spanX) * gridN));
    const gx1 = Math.min(gridN - 1, Math.floor(((origin[0] + boundR - minX) / spanX) * gridN));
    const gz0 = Math.max(0, Math.floor(((origin[1] - boundR - minZ) / spanZ) * gridN));
    const gz1 = Math.min(gridN - 1, Math.floor(((origin[1] + boundR - minZ) / spanZ) * gridN));
    for (let gz = gz0; gz <= gz1; gz++) {
      const wz = minZ + (gz + 0.5) * cellH;
      for (let gx = gx0; gx <= gx1; gx++) {
        const wx = minX + (gx + 0.5) * cellW;
        if (isInsideVillagePolygon(wx, wz, 4)) {
          distGrid[gz * gridN + gx] = 0;
        }
      }
    }
  }

  // Clear full Sarina City wrap-around polygon & closed Behind ("Other Area") compound
  {
    const gx0 = Math.max(0, Math.floor(((-105 - minX) / spanX) * gridN));
    const gx1 = Math.min(gridN - 1, Math.floor(((570 - minX) / spanX) * gridN));
    const gz0 = Math.max(0, Math.floor(((-175 - minZ) / spanZ) * gridN));
    const gz1 = Math.min(gridN - 1, Math.floor(((625 - minZ) / spanZ) * gridN));
    for (let gz = gz0; gz <= gz1; gz++) {
      const wz = minZ + (gz + 0.5) * cellH;
      for (let gx = gx0; gx <= gx1; gx++) {
        const wx = minX + (gx + 0.5) * cellW;
        if (isInsideSarenaPolygon(wx, wz, 4)) {
          distGrid[gz * gridN + gx] = 0;
        }
      }
    }
  }

  {
    const gx0 = Math.max(0, Math.floor(((-215 - minX) / spanX) * gridN));
    const gx1 = Math.min(gridN - 1, Math.floor(((-30 - minX) / spanX) * gridN));
    const gz0 = Math.max(0, Math.floor(((-110 - minZ) / spanZ) * gridN));
    const gz1 = Math.min(gridN - 1, Math.floor(((138 - minZ) / spanZ) * gridN));
    for (let gz = gz0; gz <= gz1; gz++) {
      const wz = minZ + (gz + 0.5) * cellH;
      for (let gx = gx0; gx <= gx1; gx++) {
        const wx = minX + (gx + 0.5) * cellW;
        if (isInsideBehindCompound(wx, wz, 1.0)) {
          distGrid[gz * gridN + gx] = 0;
        }
      }
    }
  }

  for (const seg of extraRoadSegments) {
    const len = Math.hypot(seg.bx - seg.ax, seg.bz - seg.az);
    const steps = Math.min(280, Math.max(1, Math.ceil(len / (avgCell * 0.65))));
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const wx = seg.ax + (seg.bx - seg.ax) * t;
      const wz = seg.az + (seg.bz - seg.az) * t;
      if (wx < minX - 20 || wx > maxX + 20 || wz < minZ - 20 || wz > maxZ + 20) continue;
      markDiskWorld(wx, wz, seg.halfWidth);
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
      return 320;
    }
    return (distGrid[gz * gridN + gx] * avgCell) / 10;
  };

  return { getClearanceMeters };
}

interface InstancePlacement {
  matrix: THREE.Matrix4;
  color: THREE.Color;
}

interface SpatialChunk<T extends { matrix: THREE.Matrix4 }> {
  key: string;
  items: T[];
  cx: number;
  cz: number;
  inShadowFrustum: boolean;
}

const CHUNK_MIN_X = -1250;
const CHUNK_MAX_X = 1200;
const CHUNK_MIN_Z = -1250;
const CHUNK_MAX_Z = 1250;

function partitionIntoSpatialChunks<T extends { matrix: THREE.Matrix4 }>(
  items: T[],
  gridCols = 4,
  gridRows = 4
): SpatialChunk<T>[] {
  const buckets = new Map<string, { items: T[]; sumX: number; sumZ: number }>();
  const spanX = CHUNK_MAX_X - CHUNK_MIN_X;
  const spanZ = CHUNK_MAX_Z - CHUNK_MIN_Z;

  for (let i = 0; i < items.length; i++) {
    const e = items[i].matrix.elements;
    const x = e[12];
    const z = e[14];
    const gx = Math.max(0, Math.min(gridCols - 1, Math.floor(((x - CHUNK_MIN_X) / spanX) * gridCols)));
    const gz = Math.max(0, Math.min(gridRows - 1, Math.floor(((z - CHUNK_MIN_Z) / spanZ) * gridRows)));
    const key = `${gx}_${gz}`;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { items: [], sumX: 0, sumZ: 0 };
      buckets.set(key, bucket);
    }
    bucket.items.push(items[i]);
    bucket.sumX += x;
    bucket.sumZ += z;
  }

  const chunks: SpatialChunk<T>[] = [];
  for (const [key, b] of buckets.entries()) {
    const cx = b.sumX / b.items.length;
    const cz = b.sumZ / b.items.length;
    chunks.push({
      key,
      items: b.items,
      cx,
      cz,
      inShadowFrustum: Math.abs(cx) < 620 && Math.abs(cz) < 620,
    });
  }
  return chunks;
}

const SpatialInstancedChunks = memo(function SpatialInstancedChunks({
  geometry,
  material,
  items,
  isMobile,
  allowShadow = false,
  allowReceiveShadow = true,
  maxDistance,
}: {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  items: InstancePlacement[];
  isMobile: boolean;
  allowShadow?: boolean;
  allowReceiveShadow?: boolean;
  maxDistance?: number;
}) {
  const grid = isMobile ? 2 : 4;
  const chunks = useMemo(() => partitionIntoSpatialChunks(items, grid, grid), [items, grid]);
  const meshRefs = useRef<Array<THREE.InstancedMesh | null>>([]);
  const lastCamRef = useRef(new THREE.Vector3(Infinity, Infinity, Infinity));

  useLayoutEffect(() => {
    lastCamRef.current.set(Infinity, Infinity, Infinity);
    for (let c = 0; c < chunks.length; c++) {
      const mesh = meshRefs.current[c];
      const list = chunks[c].items;
      if (!mesh) continue;
      mesh.count = list.length;
      for (let i = 0; i < list.length; i++) {
        mesh.setMatrixAt(i, list[i].matrix);
        mesh.setColorAt(i, list[i].color);
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
      if (mesh.boundingSphere && Number.isFinite(mesh.boundingSphere.radius)) {
        mesh.boundingSphere.radius += 2;
      }
    }
  }, [chunks]);

  useEffect(() => {
    lastCamRef.current.set(Infinity, Infinity, Infinity);
    if (!maxDistance) {
      for (let c = 0; c < chunks.length; c++) {
        const mesh = meshRefs.current[c];
        if (mesh) mesh.visible = true;
      }
    }
  }, [maxDistance, chunks]);

  useFrame(({ camera }) => {
    if (!maxDistance) return;
    if (camera.position.distanceToSquared(lastCamRef.current) <= 16) return;
    lastCamRef.current.copy(camera.position);

    for (let c = 0; c < chunks.length; c++) {
      const mesh = meshRefs.current[c];
      if (!mesh || !mesh.boundingSphere) continue;
      const distToCenter = camera.position.distanceTo(mesh.boundingSphere.center);
      mesh.visible = distToCenter - mesh.boundingSphere.radius <= maxDistance;
    }
  });

  return (
    <>
      {chunks.map((chunk, idx) => (
        <instancedMesh
          key={chunk.key}
          ref={(el) => {
            meshRefs.current[idx] = el;
          }}
          args={[geometry, material, chunk.items.length]}
          castShadow={!isMobile && allowShadow && chunk.inShadowFrustum}
          receiveShadow={!isMobile && allowReceiveShadow}
          frustumCulled={true}
          raycast={noopRaycast}
        />
      ))}
    </>
  );
});

const SpatialPalmChunks = memo(function SpatialPalmChunks({
  model,
  items,
  isMobile,
  maxDistance,
}: {
  model: PalmTreeModel;
  items: TreeInstanceItem[];
  isMobile: boolean;
  maxDistance?: number;
}) {
  const grid = isMobile ? 2 : 4;
  const chunks = useMemo(() => partitionIntoSpatialChunks(items, grid, grid), [items, grid]);
  const barkRefs = useRef<Array<THREE.InstancedMesh | null>>([]);
  const l1Refs = useRef<Array<THREE.InstancedMesh | null>>([]);
  const l2Refs = useRef<Array<THREE.InstancedMesh | null>>([]);
  const l3Refs = useRef<Array<THREE.InstancedMesh | null>>([]);
  const groupRefs = useRef<Array<THREE.Group | null>>([]);
  const lastCamRef = useRef(new THREE.Vector3(Infinity, Infinity, Infinity));

  useLayoutEffect(() => {
    const setup = (
      mesh: THREE.InstancedMesh | null,
      list: TreeInstanceItem[],
      tint: boolean
    ) => {
      if (!mesh) return;
      mesh.count = list.length;
      for (let i = 0; i < list.length; i++) {
        mesh.setMatrixAt(i, list[i].matrix);
        if (tint && list[i].color) {
          mesh.setColorAt(i, list[i].color!);
        }
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (tint && mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
      if (mesh.boundingSphere && Number.isFinite(mesh.boundingSphere.radius)) {
        mesh.boundingSphere.radius += 2;
      }
    };

    for (let c = 0; c < chunks.length; c++) {
      const list = chunks[c].items;
      setup(barkRefs.current[c], list, false);
      setup(l1Refs.current[c], list, true);
      setup(l2Refs.current[c], list, true);
      setup(l3Refs.current[c], list, true);
    }
  }, [chunks]);

  useEffect(() => {
    lastCamRef.current.set(Infinity, Infinity, Infinity);
    if (!maxDistance) {
      for (let c = 0; c < chunks.length; c++) {
        const grp = groupRefs.current[c];
        if (grp) grp.visible = true;
      }
    }
  }, [maxDistance, chunks]);

  useFrame(({ camera }) => {
    if (!maxDistance) return;
    if (camera.position.distanceToSquared(lastCamRef.current) <= 16) return;
    lastCamRef.current.copy(camera.position);

    for (let c = 0; c < chunks.length; c++) {
      const grp = groupRefs.current[c];
      const bark = barkRefs.current[c];
      if (!grp || !bark || !bark.boundingSphere) continue;
      const distToCenter = camera.position.distanceTo(bark.boundingSphere.center);
      grp.visible = distToCenter - bark.boundingSphere.radius <= maxDistance;
    }
  });

  return (
    <>
      {chunks.map((chunk, idx) => {
        const cast = !isMobile && chunk.inShadowFrustum;
        return (
          <group
            key={chunk.key}
            ref={(el) => {
              groupRefs.current[idx] = el;
            }}
          >
            <instancedMesh
              ref={(el) => {
                barkRefs.current[idx] = el;
              }}
              args={[model.bark.geometry, model.bark.material, chunk.items.length]}
              castShadow={cast}
              receiveShadow={!isMobile}
              frustumCulled={true}
              raycast={noopRaycast}
            />
            <instancedMesh
              ref={(el) => {
                l1Refs.current[idx] = el;
              }}
              args={[model.leaf1.geometry, model.leaf1.material, chunk.items.length]}
              castShadow={cast}
              receiveShadow={!isMobile}
              frustumCulled={true}
              raycast={noopRaycast}
            />
            <instancedMesh
              ref={(el) => {
                l2Refs.current[idx] = el;
              }}
              args={[model.leaf2.geometry, model.leaf2.material, chunk.items.length]}
              castShadow={cast}
              receiveShadow={!isMobile}
              frustumCulled={true}
              raycast={noopRaycast}
            />
            <instancedMesh
              ref={(el) => {
                l3Refs.current[idx] = el;
              }}
              args={[model.leaf3.geometry, model.leaf3.material, chunk.items.length]}
              castShadow={cast}
              receiveShadow={!isMobile}
              frustumCulled={true}
              raycast={noopRaycast}
            />
          </group>
        );
      })}
    </>
  );
});

export const SurroundingLandscape = memo(function SurroundingLandscape({
  sceneBounds,
  sceneRoot,
  plots,
  isMobile: isMobileProp,
  animUniforms,
}: SurroundingLandscapeProps) {
  const { gl, invalidate } = useThree();
  const isMobile =
    isMobileProp ??
    (typeof window !== 'undefined' &&
      Math.min(window.innerWidth, window.innerHeight) < 640);
  const treeKit = useTreeKit();

  // Apply gentle wind sway & backlit translucency to GLB Palm2 leaf tiers (desktop only)
  useEffect(() => {
    if (isMobile) return;
    const mats = [
      treeKit.palm2.leaf1.material,
      treeKit.palm2.leaf2.material,
      treeKit.palm2.leaf3.material,
    ];
    mats.forEach((m, idx) => {
      if (m.userData.__sssApplied) return;
      m.userData.__sssApplied = true;
      applyFoliageSssAndWind(m, animUniforms, {
        windStrength: 0.24,
        sssStrength: 0.52,
        sssPower: 4.0,
        sssDistortion: 0.35,
        sssTint: new THREE.Color('#c8e878'),
        isMobile,
        cacheKeySuffix: `palm-leaf-${idx}`,
      });
      m.needsUpdate = true;
    });
  }, [treeKit, animUniforms, isMobile]);

  const rockRef = useRef<THREE.InstancedMesh>(null);
  const houseWallRef = useRef<THREE.InstancedMesh>(null);
  const houseTrimRef = useRef<THREE.InstancedMesh>(null);

  const baseY = Math.min(-0.22, sceneBounds.min[1] - 0.22);
  const roadNetwork = useMemo(() => buildRoadNetwork(baseY), [baseY]);

  const clearanceField = useMemo(
    () => buildSceneClearanceField(sceneRoot, roadNetwork.roadSegments),
    [sceneRoot, roadNetwork.roadSegments]
  );

  // Unified realistic dark asphalt roads with shader-baked anti-aliased markings
  const roadMaterials = useMemo(() => {
    const outerAsphalt = createMarkedAsphaltRoadMaterial('outer', isMobile);
    const societyAsphalt = createMarkedAsphaltRoadMaterial('society', isMobile);
    const gateApron = createAsphaltRoadMaterial(1, 1, isMobile);

    return {
      outerAsphaltMaterial: outerAsphalt.material,
      disposeOuterAsphalt: () => outerAsphalt.dispose(),
      societyAsphaltMaterial: societyAsphalt.material,
      disposeSocietyAsphalt: () => societyAsphalt.dispose(),
      gateApronMaterial: gateApron.material,
      disposeGateApron: () => gateApron.dispose(),
    };
  }, [isMobile]);

  // Step 3, 4, 6: Opaque low-poly vertex-colored foliage on mobile (zero alphaTest overdraw),
  // alpha-cut needle/acacia trees, alpha-cut bushes, instanced grass tufts & SSS wildflowers on desktop.
  const customFoliageAssets = useMemo(() => {
    if (isMobile) {
      const mobileShadeGeo = createCustomShadeTreeGeometry();
      const mobileAcaciaGeo = createCustomAcaciaTreeGeometry();
      const bushGeo = createCustomLushBushGeometry();
      const wildGeo = createWildAccidentalPlantGeometry();
      const mobileFoliageMat = new THREE.MeshLambertMaterial({
        vertexColors: true,
        flatShading: true,
      });
      const wildMat = new THREE.MeshLambertMaterial({
        vertexColors: true,
        side: THREE.DoubleSide,
      });

      return {
        pineTex: null as THREE.CanvasTexture | null,
        acaciaTex: null as THREE.CanvasTexture | null,
        bushTex: null as THREE.CanvasTexture | null,
        grassTex: null as THREE.CanvasTexture | null,
        mobileShadeGeo: mobileShadeGeo as THREE.BufferGeometry | null,
        mobileAcaciaGeo: mobileAcaciaGeo as THREE.BufferGeometry | null,
        mobileFoliageMat: mobileFoliageMat as THREE.MeshLambertMaterial | null,
        shadeTrunkGeo: null as THREE.BufferGeometry | null,
        shadeLeafGeo: null as THREE.BufferGeometry | null,
        acaciaTrunkGeo: null as THREE.BufferGeometry | null,
        acaciaLeafGeo: null as THREE.BufferGeometry | null,
        bushGeo,
        grassGeo: null as THREE.BufferGeometry | null,
        flowerGeo: null as THREE.BufferGeometry | null,
        wildGeo,
        shadeTrunkMat: null as THREE.MeshStandardMaterial | THREE.MeshLambertMaterial | null,
        shadeLeafMat: null as THREE.MeshStandardMaterial | THREE.MeshLambertMaterial | null,
        acaciaTrunkMat: null as THREE.MeshStandardMaterial | THREE.MeshLambertMaterial | null,
        acaciaLeafMat: null as THREE.MeshStandardMaterial | THREE.MeshLambertMaterial | null,
        bushMat: null as THREE.MeshStandardMaterial | THREE.MeshLambertMaterial | null,
        grassMat: null as THREE.MeshStandardMaterial | THREE.MeshLambertMaterial | null,
        flowerMat: null as THREE.MeshStandardMaterial | THREE.MeshLambertMaterial | null,
        wildMat,
      };
    }

    const maxAniso = Math.min(gl.capabilities.getMaxAnisotropy(), 8);
    const pineTex = createPineNeedleCardTexture(maxAniso, false);
    const acaciaTex = createAcaciaLeafCardTexture(maxAniso, false);
    const bushTex = createBushLeafCardTexture(maxAniso, false);
    const grassTex = createGrassTuftTexture(maxAniso, false);

    const needleTree = createAlphaNeedleTreeGeometries();
    const acaciaTree = createAlphaAcaciaTreeGeometries();
    const bushGeo = createAlphaBushCardGeometry();
    const grassGeo = createInstancedGrassTuftGeometry();
    const flowerGeo = createWildflowerClusterGeometry();
    const wildGeo = createWildAccidentalPlantGeometry();

    const makeBarkMat = (color: string) =>
      new THREE.MeshStandardMaterial({
        color,
        roughness: 0.94,
        metalness: 0.0,
        envMapIntensity: 0.16,
      });

    const shadeTrunkMat = makeBarkMat('#5c4632');
    const acaciaTrunkMat = makeBarkMat('#54402e');

    const makeAlphaLeafMat = (
      map: THREE.CanvasTexture,
      key: string,
      windStrength: number,
      sssStrength: number,
      sssTintHex: string
    ) => {
      const m = new THREE.MeshStandardMaterial({
        map,
        alphaTest: 0.42,
        transparent: false,
        side: THREE.DoubleSide,
        roughness: 0.84,
        metalness: 0.0,
        envMapIntensity: 0.22,
      });
      applyFoliageSssAndWind(m, animUniforms, {
        windStrength,
        sssStrength,
        sssPower: 4.0,
        sssDistortion: 0.35,
        sssTint: new THREE.Color(sssTintHex),
        isMobile: false,
        cacheKeySuffix: key,
      });
      return m;
    };

    const shadeLeafMat = makeAlphaLeafMat(pineTex, 'pine-needles', 0.18, 0.55, '#b8df6e');
    const acaciaLeafMat = makeAlphaLeafMat(acaciaTex, 'acacia-leaves', 0.20, 0.58, '#c8e06c');
    const bushMat = makeAlphaLeafMat(bushTex, 'bush-leaves', 0.12, 0.48, '#b4dc64');
    const grassMat = makeAlphaLeafMat(grassTex, 'grass-tufts', 0.28, 0.65, '#d4e26a');

    // Step 6: Subsurface-scattering wildflower material (strong warm golden backlight glow)
    const flowerMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      side: THREE.DoubleSide,
      roughness: 0.68,
      metalness: 0.0,
      envMapIntensity: 0.24,
    });
    applyFoliageSssAndWind(flowerMat, animUniforms, {
      windStrength: 0.24,
      sssStrength: 1.55,
      sssPower: 2.8,
      sssDistortion: 0.42,
      sssTint: new THREE.Color('#ffd074'),
      isFlower: true,
      isMobile: false,
      cacheKeySuffix: 'wildflowers-sss',
    });

    const wildMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.9,
      metalness: 0.0,
      side: THREE.DoubleSide,
      envMapIntensity: 0.18,
    });

    return {
      pineTex: pineTex as THREE.CanvasTexture | null,
      acaciaTex: acaciaTex as THREE.CanvasTexture | null,
      bushTex: bushTex as THREE.CanvasTexture | null,
      grassTex: grassTex as THREE.CanvasTexture | null,
      mobileShadeGeo: null as THREE.BufferGeometry | null,
      mobileAcaciaGeo: null as THREE.BufferGeometry | null,
      mobileFoliageMat: null as THREE.MeshLambertMaterial | null,
      shadeTrunkGeo: needleTree.trunkGeo as THREE.BufferGeometry | null,
      shadeLeafGeo: needleTree.foliageGeo as THREE.BufferGeometry | null,
      acaciaTrunkGeo: acaciaTree.trunkGeo as THREE.BufferGeometry | null,
      acaciaLeafGeo: acaciaTree.foliageGeo as THREE.BufferGeometry | null,
      bushGeo,
      grassGeo: grassGeo as THREE.BufferGeometry | null,
      flowerGeo: flowerGeo as THREE.BufferGeometry | null,
      wildGeo,
      shadeTrunkMat: shadeTrunkMat as THREE.MeshStandardMaterial | THREE.MeshLambertMaterial | null,
      shadeLeafMat: shadeLeafMat as THREE.MeshStandardMaterial | THREE.MeshLambertMaterial | null,
      acaciaTrunkMat: acaciaTrunkMat as THREE.MeshStandardMaterial | THREE.MeshLambertMaterial | null,
      acaciaLeafMat: acaciaLeafMat as THREE.MeshStandardMaterial | THREE.MeshLambertMaterial | null,
      bushMat: bushMat as THREE.MeshStandardMaterial | THREE.MeshLambertMaterial | null,
      grassMat: grassMat as THREE.MeshStandardMaterial | THREE.MeshLambertMaterial | null,
      flowerMat: flowerMat as THREE.MeshStandardMaterial | THREE.MeshLambertMaterial | null,
      wildMat,
    };
  }, [isMobile, gl, animUniforms]);

  const propAssets = useMemo(() => {
    const rockGeo = createDesertRockGeometry();
    const house = createRuralDesertHouseGeometries();

    const rockMat = isMobile
      ? new THREE.MeshLambertMaterial({ color: '#ffffff', flatShading: true })
      : new THREE.MeshStandardMaterial({
          color: '#ffffff',
          roughness: 0.95,
          metalness: 0.02,
          flatShading: true,
          envMapIntensity: 0.16,
        });
    const houseWallMat = isMobile
      ? new THREE.MeshLambertMaterial({ color: '#ffffff' })
      : new THREE.MeshStandardMaterial({
          color: '#ffffff',
          roughness: 0.88,
          metalness: 0.02,
          envMapIntensity: 0.18,
        });
    const houseTrimMat = isMobile
      ? new THREE.MeshLambertMaterial({ color: '#5A4A3A' })
      : new THREE.MeshStandardMaterial({
          color: '#5A4A3A',
          roughness: 0.8,
          metalness: 0.08,
        });

    return {
      rockGeo,
      houseWallGeo: house.wallGeo,
      houseTrimGeo: house.trimGeo,
      rockMat,
      houseWallMat,
      houseTrimMat,
    };
  }, [isMobile]);

  // Zone-specific foliage placement (standard Three.js (x, y, z) ordering — ZERO swapped axes!)
  const placements = useMemo(() => {
    const rng = createRng(20261226);
    const dummy = new THREE.Object3D();

    const palms: TreeInstanceItem[] = [];
    const shadeTrees: InstancePlacement[] = [];
    const acaciaTrees: InstancePlacement[] = [];
    const bushes: InstancePlacement[] = [];
    const wildPlants: InstancePlacement[] = [];
    const grassTufts: InstancePlacement[] = [];
    const flowers: InstancePlacement[] = [];
    const rocks: InstancePlacement[] = [];
    const houses: InstancePlacement[] = [];

    const foliageMults = ['#ffffff', '#f2f5ea', '#e6ecda', '#f7f3e2', '#dce4ce'].map(
      (c) => new THREE.Color(c)
    );
    const rockColors = ['#D8BE94', '#CEB185', '#DFC79E', '#C3A272'].map((c) => new THREE.Color(c));
    const houseColors = ['#E9DCC6', '#E1CEB2', '#D8C1A2', '#EFE4D1', '#DEC9AA'].map(
      (c) => new THREE.Color(c)
    );

    const occupiedTrees: Array<[number, number]> = [];
    const houseSpots: Array<[number, number]> = [];

    const isFarEnough = (pts: Array<[number, number]>, x: number, z: number, minDist: number) => {
      const minSq = minDist * minDist;
      for (let i = 0; i < pts.length; i++) {
        const dx = pts[i][0] - x;
        const dz = pts[i][1] - z;
        if (dx * dx + dz * dz < minSq) return false;
      }
      return true;
    };

    const isInsideEstateOrAgri = (x: number, z: number) => isInsideEstateFootprint(x, z, 14.0);

    const isInsideVillageBox = (x: number, z: number) =>
      isInsideVillagePolygon(x, z, 10) || isInsideBehindCompound(x, z, 6);

    const distOutsideVillage = (x: number, z: number) =>
      distOutsidePolygon(x, z, AL_JANNAT_VILLAGE_POLYGON_WORLD);

    const shouldSkipBoundaryScatter = (x: number, z: number, isTree: boolean) => {
      const dEstate = distOutsideEstate(x, z);
      const dVillage = distOutsideVillage(x, z);
      const dSarena = distOutsidePolygon(x, z, SARENA_CITY_BOUNDARY_POLYGON);
      if (dEstate < 36 || dVillage < 26 || dSarena < 20) {
        if (rng() < 0.58) return true;
        if (isTree && !isFarEnough(occupiedTrees, x, z, 14.0)) return true;
      }
      return false;
    };

    const isOnAnyRoad = (x: number, z: number, pad = 2.0) => {
      for (let i = 0; i < roadNetwork.roadSegments.length; i++) {
        const s = roadNetwork.roadSegments[i];
        if (pointToSegDist(x, z, s.ax, s.az, s.bx, s.bz) < s.halfWidth + pad) return true;
      }
      return false;
    };

    const isNearSarena = (x: number, z: number) =>
      isInsideSarenaPolygon(x, z, 10) ||
      (Math.abs(x - SARENA_CITY_X) < 34 && Math.abs(z - SARENA_CITY_Z) < 18);

    const randMult = () => foliageMults[Math.floor(rng() * foliageMults.length)];

    // Strict standard Three.js (x, y, z) parameter order — NEVER swap y and z!
    const pushItem = (
      target: InstancePlacement[],
      x: number,
      y: number,
      z: number,
      scale: number,
      yaw: number,
      trackSpacing = true
    ) => {
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(scale, scale * (0.93 + rng() * 0.14), scale);
      dummy.updateMatrix();
      target.push({ matrix: dummy.matrix.clone(), color: randMult() });
      if (trackSpacing) occupiedTrees.push([x, z]);
    };

    const pushPalm = (
      x: number,
      y: number,
      z: number,
      scale: number,
      yaw: number,
      trackSpacing = true
    ) => {
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(scale, scale * (0.94 + rng() * 0.12), scale);
      dummy.updateMatrix();
      palms.push({ matrix: dummy.matrix.clone(), color: randMult() });
      if (trackSpacing) occupiedTrees.push([x, z]);
    };

    const groundYAt = (x: number, z: number) => {
      const c = clearanceField.getClearanceMeters(x, z);
      return getTerrainHeight(x, z, c, baseY, roadNetwork.outerRoadSegments);
    };

    // Collect Agriculture Land footprints (Plane.001 & Plane.002) so zero trees/plants spawn on them
    const agriFootprints: Array<Array<[number, number]>> = [];
    for (const plot of plots) {
      const normKey = normalizeMeshKey(plot.meshName);
      if ((normKey === 'plane001' || normKey === 'plane002') && plot.bounds.footprint.length >= 3) {
        agriFootprints.push(plot.bounds.footprint);
      }
    }
    const isNearAgriLand = (x: number, z: number, margin = 2.5) => {
      for (const poly of agriFootprints) {
        if (isPointInPolygon(x, z, poly)) return true;
        if (margin > 0) {
          for (let i = 0; i < poly.length; i++) {
            const [ax, az] = poly[i];
            const [bx, bz] = poly[(i + 1) % poly.length];
            if (pointToSegDist(x, z, ax, az, bx, bz) < margin) return true;
          }
        }
      }
      return false;
    };

    // 0. Rural houses along collector / Sarena roads
    const maxHouses = isMobile ? 6 : 11;
    for (const anchor of roadNetwork.houseAnchors) {
      if (houses.length >= maxHouses) break;
      const c = clearanceField.getClearanceMeters(anchor.x, anchor.z);
      if (c < 14 || isNearSarena(anchor.x, anchor.z) || isOnAnyRoad(anchor.x, anchor.z, 10)) continue;
      if (isInsideVillageBox(anchor.x, anchor.z)) continue;
      const y = groundYAt(anchor.x, anchor.z);
      if (y - baseY > 10) continue;
      if (!isFarEnough(houseSpots, anchor.x, anchor.z, 38)) continue;

      const s = 0.85 + rng() * 0.25;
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

    // 1. Inner Zone B Palms (exact 22 compact GLB Palm2 along sidewalks & entrance seedbeds — FIXED (x, y, z)!)
    {
      const addSeedbedLine = (
        x0: number,
        z0: number,
        x1: number,
        z1: number,
        y: number,
        ts: number[],
        baseScale: number,
        phase: number
      ) => {
        ts.forEach((t, idx) => {
          const px = x0 + (x1 - x0) * t;
          const pz = z0 + (z1 - z0) * t;
          pushPalm(px, y, pz, baseScale + (idx % 2) * 0.05, phase + idx * 1.9, false);
        });
      };

      // First Main-Gate entrance boulevard seedbeds (Plane.914 — kept untouched, 4 palms)
      addSeedbedLine(-89.3, -155.1, -64.6, -140.0, 0.32, [0.28, 0.72], 0.58, 0.4);
      addSeedbedLine(-55.5, -133.8, -30.9, -118.7, 0.32, [0.28, 0.72], 0.58, 1.3);

      // Road-side corner palms on plots connected to internal plan roads (Plane / Plane.024)
      sceneRoot.updateMatrixWorld(true);
      type Tri2D = [number, number, number, number, number, number];
      const planeTris: Tri2D[] = [];
      const sidewalkTris: Tri2D[] = [];
      const tv0 = new THREE.Vector3();
      const tv1 = new THREE.Vector3();
      const tv2 = new THREE.Vector3();

      sceneRoot.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh) || !obj.geometry) return;
        const key = normalizeMeshKey(resolveLogicalMeshName(obj));
        if (key !== 'plane' && key !== 'plane024') return;
        const targetArr = key === 'plane' ? planeTris : sidewalkTris;
        const posAttr = obj.geometry.getAttribute('position');
        if (!posAttr) return;
        const idxAttr = obj.geometry.getIndex();
        const triCount = idxAttr ? Math.floor(idxAttr.count / 3) : Math.floor(posAttr.count / 3);
        const wm = obj.matrixWorld;
        for (let t = 0; t < triCount; t++) {
          const i0 = idxAttr ? idxAttr.getX(t * 3) : t * 3;
          const i1 = idxAttr ? idxAttr.getX(t * 3 + 1) : t * 3 + 1;
          const i2 = idxAttr ? idxAttr.getX(t * 3 + 2) : t * 3 + 2;
          tv0.fromBufferAttribute(posAttr, i0).applyMatrix4(wm);
          tv1.fromBufferAttribute(posAttr, i1).applyMatrix4(wm);
          tv2.fromBufferAttribute(posAttr, i2).applyMatrix4(wm);
          if ((tv0.y + tv1.y + tv2.y) / 3 > 0.2) {
            targetArr.push([tv0.x, tv0.z, tv1.x, tv1.z, tv2.x, tv2.z]);
          }
        }
      });

      const ptInTri2D = (px: number, pz: number, tr: Tri2D) => {
        const [ax, az, bx, bz, cx, cz] = tr;
        const d1 = (px - bx) * (az - bz) - (ax - bx) * (pz - bz);
        const d2 = (px - cx) * (bz - cz) - (bx - cx) * (pz - cz);
        const d3 = (px - ax) * (cz - az) - (cx - ax) * (pz - az);
        const hasNeg = d1 < 0 || d2 < 0 || d3 < 0;
        const hasPos = d1 > 0 || d2 > 0 || d3 > 0;
        return !(hasNeg && hasPos);
      };

      const isOnPlanRoad = (x: number, z: number) => {
        for (let i = 0; i < planeTris.length; i++) {
          if (ptInTri2D(x, z, planeTris[i])) return true;
        }
        return false;
      };

      const isOnPlanRoadOrSidewalk = (x: number, z: number) => {
        if (isOnPlanRoad(x, z)) return true;
        for (let i = 0; i < sidewalkTris.length; i++) {
          if (ptInTri2D(x, z, sidewalkTris[i])) return true;
        }
        return false;
      };

      const usedCornerVertices: Array<[number, number]> = [];
      const plotCornerPalms: Array<[number, number]> = [];
      let cornerIdx = 0;
      for (const plot of plots) {
        const normKey = normalizeMeshKey(plot.meshName);
        if (normKey === 'plane001' || normKey === 'plane002') continue;

        const pts = plot.bounds.footprint;
        const n = pts?.length ?? 0;
        if (n < 3) continue;

        const edgeIsRoad: boolean[] = new Array(n).fill(false);
        const edgeOut: Array<[number, number]> = new Array(n);
        let anyRoadEdge = false;

        for (let i = 0; i < n; i++) {
          const a = pts[i];
          const b = pts[(i + 1) % n];
          const dx = b[0] - a[0];
          const dz = b[1] - a[1];
          const len = Math.hypot(dx, dz) || 1;
          // Outward normal for CCW polygon (signedAreaXZ > 0)
          const outX = dz / len;
          const outZ = -dx / len;
          edgeOut[i] = [outX, outZ];
          if (len < 1e-4) continue;
          let hits = 0;
          for (const f of [0.25, 0.5, 0.75]) {
            const sx = a[0] + dx * f + outX * 2.8;
            const sz = a[1] + dz * f + outZ * 2.8;
            if (isOnPlanRoadOrSidewalk(sx, sz)) hits++;
          }
          if (hits >= 2) {
            edgeIsRoad[i] = true;
            anyRoadEdge = true;
          }
        }

        if (!anyRoadEdge) continue;

        for (let i = 0; i < n; i++) {
          const rCurr = edgeIsRoad[i];
          const rPrev = edgeIsRoad[(i - 1 + n) % n];
          if (!rCurr && !rPrev) continue;

          const curr = pts[i];
          // Deduplicate shared corners between adjacent plots (1 palm per corner)
          if (!isFarEnough(usedCornerVertices, curr[0], curr[1], 2.5)) continue;
          usedCornerVertices.push([curr[0], curr[1]]);

          let ox = 0;
          let oz = 0;
          if (rPrev) {
            ox += edgeOut[(i - 1 + n) % n][0];
            oz += edgeOut[(i - 1 + n) % n][1];
          }
          if (rCurr) {
            ox += edgeOut[i][0];
            oz += edgeOut[i][1];
          }
          const oLen = Math.hypot(ox, oz) || 1;
          ox /= oLen;
          oz /= oLen;

          const px = curr[0] + ox * 0.95;
          const pz = curr[1] + oz * 0.95;

          if (isNearAgriLand(px, pz, 1.5)) continue;
          if (!isFarEnough(plotCornerPalms, px, pz, 3.0)) continue;

          pushPalm(
            px,
            0.25,
            pz,
            0.56 + (cornerIdx % 3) * 0.03,
            (px * 0.31 + pz * 0.19) % (Math.PI * 2),
            false
          );
          plotCornerPalms.push([px, pz]);
          cornerIdx++;
        }
      }
    }

    // 2. Outer Palms along Main Gate 40' highway shoulders (both sides — decoupled budget)
    const maxHighwayPalms = isMobile ? 64 : 260;
    let highwayPalmsAdded = 0;

    // Main Gate 40' highway (Cube.427 span + NW + NE continuations) lined with palms + medium bushes
    const highwayAvenuePolys = [
      { points: [[-295.92, -9.85] as [number, number], [-64.63, -208.82] as [number, number]], width: 14.5 },
      ...HIGHWAY_POLYLINES,
    ];
    for (const poly of highwayAvenuePolys) {
      const step = isMobile ? 34 : 20;
      const offset = poly.width * 0.5 + 5.8;
      for (let i = 0; i < poly.points.length - 1; i++) {
        const [ax, az] = poly.points[i];
        const [bx, bz] = poly.points[i + 1];
        const dx = bx - ax;
        const dz = bz - az;
        const len = Math.hypot(dx, dz);
        if (len < 16) continue;
        const tx = dx / len;
        const tz = dz / len;
        const nx = -tz;
        const nz = tx;
        const maxD = Math.min(len - 8, 1200);
        for (let d = 10; d <= maxD; d += step) {
          for (const side of [-1, 1]) {
            const px = ax + tx * d + nx * side * offset;
            const pz = az + tz * d + nz * side * offset;
            if (isNearSarena(px, pz) || isInsideEstateOrAgri(px, pz) || isInsideVillageBox(px, pz)) continue;
            if (isOnAnyRoad(px, pz, 2.0) || !isFarEnough(houseSpots, px, pz, 11)) continue;
            if (highwayPalmsAdded < maxHighwayPalms && isFarEnough(occupiedTrees, px, pz, 8.8)) {
              pushPalm(px, groundYAt(px, pz) - 0.14, pz, 0.82 + rng() * 0.34, rng() * Math.PI * 2);
              highwayPalmsAdded++;
            }
            // Medium roadside bush tucked midway between palms
            const bMidX = ax + tx * (d + step * 0.5) + nx * side * (offset - 1.2);
            const bMidZ = az + tz * (d + step * 0.5) + nz * side * (offset - 1.2);
            if (
              !isNearSarena(bMidX, bMidZ) &&
              !isInsideEstateOrAgri(bMidX, bMidZ) &&
              !isInsideVillageBox(bMidX, bMidZ) &&
              !isOnAnyRoad(bMidX, bMidZ, 1.5) &&
              isFarEnough(houseSpots, bMidX, bMidZ, 9)
            ) {
              pushItem(bushes, bMidX, groundYAt(bMidX, bMidZ) - 0.08, bMidZ, 1.15 + rng() * 0.55, rng() * Math.PI * 2, false);
            }
          }
        }
      }
    }

    // 2b. West/Sarena City Road & W/NW Collector Road lined with CUSTOM Shade & Acacia trees + medium bushes
    for (const poly of SUBROAD_POLYLINES) {
      const step = isMobile ? 32 : 18;
      const offset = poly.width * 0.5 + 5.8;
      let toggle = 0;
      for (let i = 0; i < poly.points.length - 1; i++) {
        const [ax, az] = poly.points[i];
        const [bx, bz] = poly.points[i + 1];
        const dx = bx - ax;
        const dz = bz - az;
        const len = Math.hypot(dx, dz);
        if (len < 16) continue;
        const tx = dx / len;
        const tz = dz / len;
        const nx = -tz;
        const nz = tx;
        const maxD = Math.min(len - 8, 650);
        for (let d = 10; d <= maxD; d += step) {
          for (const side of [-1, 1]) {
            const px = ax + tx * d + nx * side * offset;
            const pz = az + tz * d + nz * side * offset;
            if (isNearSarena(px, pz) || isInsideEstateOrAgri(px, pz) || isInsideVillageBox(px, pz)) continue;
            if (isOnAnyRoad(px, pz, 2.0) || !isFarEnough(houseSpots, px, pz, 11)) continue;
            if (isFarEnough(occupiedTrees, px, pz, 8.2)) {
              const target = toggle % 2 === 0 ? shadeTrees : acaciaTrees;
              toggle++;
              pushItem(target, px, groundYAt(px, pz) - 0.16, pz, 0.9 + rng() * 0.38, rng() * Math.PI * 2, true);
            }
            // Medium bush midway between roadside custom trees
            const bMidX = ax + tx * (d + step * 0.5) + nx * side * (offset - 1.1);
            const bMidZ = az + tz * (d + step * 0.5) + nz * side * (offset - 1.1);
            if (
              !isNearSarena(bMidX, bMidZ) &&
              !isInsideEstateOrAgri(bMidX, bMidZ) &&
              !isInsideVillageBox(bMidX, bMidZ) &&
              !isOnAnyRoad(bMidX, bMidZ, 1.5) &&
              isFarEnough(houseSpots, bMidX, bMidZ, 9)
            ) {
              pushItem(bushes, bMidX, groundYAt(bMidX, bMidZ) - 0.08, bMidZ, 1.15 + rng() * 0.65, rng() * Math.PI * 2, false);
            }
          }
        }
      }
    }

    // Helper to populate a region with custom Shade/Acacia trees, medium bushes & wild accidental plants
    const populateZone = (cfg: {
      xMin: number;
      xMax: number;
      zMin: number;
      zMax: number;
      treeGoal: number;
      shadeRatio: number;
      groveCount: number;
      groveRadius: number;
      minTreeSpacing: number;
      bushGoal: number;
      wildGoal: number;
      bushSpread: number;
      wildFromTreesRatio: number;
    }) => {
      const zoneTrees: Array<[number, number]> = [];
      const centers: Array<[number, number]> = [];

      let tries = 0;
      while (centers.length < cfg.groveCount && tries < cfg.groveCount * 80) {
        tries++;
        const cx = cfg.xMin + rng() * (cfg.xMax - cfg.xMin);
        const cz = cfg.zMin + rng() * (cfg.zMax - cfg.zMin);
        if (isNearSarena(cx, cz) || isInsideEstateOrAgri(cx, cz) || isInsideVillageBox(cx, cz)) continue;
        if (shouldSkipBoundaryScatter(cx, cz, true)) continue;
        if (isOnAnyRoad(cx, cz, 4.5) || !isFarEnough(houseSpots, cx, cz, 13)) continue;
        if (!isFarEnough(centers, cx, cz, cfg.groveRadius * 1.1)) continue;
        centers.push([cx, cz]);
      }

      let tAdded = 0;
      const perGrove = Math.max(5, Math.ceil(cfg.treeGoal / Math.max(1, centers.length)));
      for (const [cx, cz] of centers) {
        for (let k = 0; k < perGrove * 2 && tAdded < cfg.treeGoal; k++) {
          const ang = rng() * Math.PI * 2;
          const dist = k === 0 ? 0 : 4 + rng() * cfg.groveRadius;
          const px = cx + Math.cos(ang) * dist;
          const pz = cz + Math.sin(ang) * dist;
          if (px < cfg.xMin || px > cfg.xMax || pz < cfg.zMin || pz > cfg.zMax) continue;
          if (isNearSarena(px, pz) || isInsideEstateOrAgri(px, pz) || isInsideVillageBox(px, pz)) continue;
          if (shouldSkipBoundaryScatter(px, pz, true)) continue;
          if (isOnAnyRoad(px, pz, 2.2) || !isFarEnough(houseSpots, px, pz, 10)) continue;
          if (!isFarEnough(occupiedTrees, px, pz, cfg.minTreeSpacing)) continue;
          const target = rng() < cfg.shadeRatio ? shadeTrees : acaciaTrees;
          pushItem(target, px, groundYAt(px, pz) - 0.16, pz, 0.84 + rng() * 0.46, rng() * Math.PI * 2, true);
          zoneTrees.push([px, pz]);
          tAdded++;
        }
      }
      tries = 0;
      while (tAdded < cfg.treeGoal && tries < cfg.treeGoal * 35) {
        tries++;
        const px = cfg.xMin + rng() * (cfg.xMax - cfg.xMin);
        const pz = cfg.zMin + rng() * (cfg.zMax - cfg.zMin);
        if (isNearSarena(px, pz) || isInsideEstateOrAgri(px, pz) || isInsideVillageBox(px, pz)) continue;
        if (shouldSkipBoundaryScatter(px, pz, true)) continue;
        if (isOnAnyRoad(px, pz, 2.2) || !isFarEnough(houseSpots, px, pz, 10)) continue;
        if (!isFarEnough(occupiedTrees, px, pz, cfg.minTreeSpacing)) continue;
        const target = rng() < cfg.shadeRatio ? shadeTrees : acaciaTrees;
        pushItem(target, px, groundYAt(px, pz) - 0.16, pz, 0.82 + rng() * 0.46, rng() * Math.PI * 2, true);
        zoneTrees.push([px, pz]);
        tAdded++;
      }

      // Medium clustered bushes under and between trees
      let bAdded = 0;
      tries = 0;
      while (bAdded < cfg.bushGoal && tries < cfg.bushGoal * 18) {
        tries++;
        let bx: number;
        let bz: number;
        if (zoneTrees.length > 0 && rng() < 0.78) {
          const [tx, tz] = zoneTrees[Math.floor(rng() * zoneTrees.length)];
          const ang = rng() * Math.PI * 2;
          const dist = 2.4 + rng() * cfg.bushSpread;
          bx = tx + Math.cos(ang) * dist;
          bz = tz + Math.sin(ang) * dist;
        } else {
          bx = cfg.xMin + rng() * (cfg.xMax - cfg.xMin);
          bz = cfg.zMin + rng() * (cfg.zMax - cfg.zMin);
        }
        if (isNearSarena(bx, bz) || isInsideEstateOrAgri(bx, bz) || isInsideVillageBox(bx, bz)) continue;
        if (shouldSkipBoundaryScatter(bx, bz, false)) continue;
        if (isOnAnyRoad(bx, bz, 1.5) || !isFarEnough(houseSpots, bx, bz, 9)) continue;
        pushItem(bushes, bx, groundYAt(bx, bz) - 0.08, bz, 1.15 + rng() * 0.65, rng() * Math.PI * 2, false);
        bAdded++;
      }

      // Self-grown wild accidental plants (medium-full scale 0.95 - 1.90)
      let wAdded = 0;
      tries = 0;
      while (wAdded < cfg.wildGoal && tries < cfg.wildGoal * 16) {
        tries++;
        let wx: number;
        let wz: number;
        if (zoneTrees.length > 0 && rng() < cfg.wildFromTreesRatio) {
          const [tx, tz] = zoneTrees[Math.floor(rng() * zoneTrees.length)];
          const ang = rng() * Math.PI * 2;
          const dist = 3.0 + rng() * 18;
          wx = tx + Math.cos(ang) * dist;
          wz = tz + Math.sin(ang) * dist;
        } else {
          wx = cfg.xMin + rng() * (cfg.xMax - cfg.xMin);
          wz = cfg.zMin + rng() * (cfg.zMax - cfg.zMin);
        }
        if (isNearSarena(wx, wz) || isInsideEstateOrAgri(wx, wz) || isInsideVillageBox(wx, wz)) continue;
        if (shouldSkipBoundaryScatter(wx, wz, false)) continue;
        if (isOnAnyRoad(wx, wz, 1.0) || !isFarEnough(houseSpots, wx, wz, 8)) continue;
        pushItem(wildPlants, wx, groundYAt(wx, wz) - 0.04, wz, 0.95 + rng() * 0.95, rng() * Math.PI * 2, false);
        wAdded++;
      }
    };

    // 3. NORTH / BEHIND THE PLAN (-X): Heavy bulk trees + medium bushes + wild plants
    populateZone({
      xMin: -660,
      xMax: -55,
      zMin: -480,
      zMax: 220,
      treeGoal: isMobile ? 75 : 175,
      shadeRatio: 0.6,
      groveCount: isMobile ? 8 : 14,
      groveRadius: 34,
      minTreeSpacing: 7.4,
      bushGoal: isMobile ? 90 : 225,
      wildGoal: isMobile ? 65 : 160,
      bushSpread: 11.5,
      wildFromTreesRatio: 0.65,
    });

    // 4. NORTH-EAST / RIGHT SIDE (-Z, Village, Olive Farmhouse, Agri & NE highway)
    populateZone({
      xMin: -260,
      xMax: 520,
      zMin: -640,
      zMax: -135,
      treeGoal: isMobile ? 60 : 140,
      shadeRatio: 0.55,
      groveCount: isMobile ? 6 : 11,
      groveRadius: 32,
      minTreeSpacing: 7.8,
      bushGoal: isMobile ? 75 : 180,
      wildGoal: isMobile ? 55 : 135,
      bushSpread: 11.0,
      wildFromTreesRatio: 0.6,
    });

    // 5. SOUTH / LEFT SIDE (+Z, around Sarena City road, keeping [10, 232] clear)
    populateZone({
      xMin: -480,
      xMax: 500,
      zMin: 190,
      zMax: 540,
      treeGoal: isMobile ? 48 : 112,
      shadeRatio: 0.5,
      groveCount: isMobile ? 5 : 10,
      groveRadius: 30,
      minTreeSpacing: 8.2,
      bushGoal: isMobile ? 65 : 155,
      wildGoal: isMobile ? 70 : 175,
      bushSpread: 10.5,
      wildFromTreesRatio: 0.52,
    });

    // 6. EAST / FRONT / BOTTOM SIDE (+X)
    populateZone({
      xMin: 148,
      xMax: 540,
      zMin: -220,
      zMax: 280,
      treeGoal: isMobile ? 45 : 105,
      shadeRatio: 0.55,
      groveCount: isMobile ? 5 : 9,
      groveRadius: 30,
      minTreeSpacing: 8.2,
      bushGoal: isMobile ? 60 : 145,
      wildGoal: isMobile ? 60 : 145,
      bushSpread: 10.5,
      wildFromTreesRatio: 0.52,
    });

    // 6a. Targeted Dense Foliage for All 4 Red-Circled Open Pockets
    // Red Circle 1 — Center-Top Pocket (behind Mosque, Admin, Plots 2-9 & SW notch)
    populateZone({
      xMin: -265,
      xMax: -36,
      zMin: -155,
      zMax: 135,
      treeGoal: isMobile ? 40 : 95,
      shadeRatio: 0.6,
      groveCount: isMobile ? 5 : 9,
      groveRadius: 24,
      minTreeSpacing: 7.0,
      bushGoal: isMobile ? 55 : 135,
      wildGoal: isMobile ? 45 : 105,
      bushSpread: 10.5,
      wildFromTreesRatio: 0.62,
    });

    // Red Circle 2 — Bottom-Right Triangle (outside NE wall / Agri & below Village highway)
    populateZone({
      xMin: 15,
      xMax: 420,
      zMin: -480,
      zMax: -92,
      treeGoal: isMobile ? 48 : 112,
      shadeRatio: 0.55,
      groveCount: isMobile ? 5 : 10,
      groveRadius: 26,
      minTreeSpacing: 7.2,
      bushGoal: isMobile ? 65 : 155,
      wildGoal: isMobile ? 50 : 125,
      bushSpread: 11.0,
      wildFromTreesRatio: 0.6,
    });

    // Red Circle 3 — Left/South Strip (between SE/SW walls & Sarena City road)
    populateZone({
      xMin: -150,
      xMax: 320,
      zMin: 178,
      zMax: 286,
      treeGoal: isMobile ? 28 : 62,
      shadeRatio: 0.55,
      groveCount: isMobile ? 4 : 8,
      groveRadius: 20,
      minTreeSpacing: 7.4,
      bushGoal: isMobile ? 40 : 100,
      wildGoal: isMobile ? 40 : 98,
      bushSpread: 9.5,
      wildFromTreesRatio: 0.55,
    });

    // Red Circle 4 — Far Top-Left Corner (under Al Jannat Discovery logo, outside Sarena/NW roads)
    populateZone({
      xMin: -820,
      xMax: -150,
      zMin: 180,
      zMax: 720,
      treeGoal: isMobile ? 55 : 130,
      shadeRatio: 0.55,
      groveCount: isMobile ? 6 : 11,
      groveRadius: 34,
      minTreeSpacing: 8.0,
      bushGoal: isMobile ? 70 : 175,
      wildGoal: isMobile ? 65 : 170,
      bushSpread: 11.5,
      wildFromTreesRatio: 0.58,
    });

    // 6b. Vacant Sand Filler Pass across [-680..540] x [-660..540] (desktop only to keep mobile smooth)
    if (!isMobile) {
      const extraTrees = 65;
      let addedT = 0;
      let fTries = 0;
      while (addedT < extraTrees && fTries < extraTrees * 40) {
        fTries++;
        const px = -680 + rng() * 1220;
        const pz = -660 + rng() * 1200;
        if (isNearSarena(px, pz) || isInsideEstateOrAgri(px, pz) || isInsideVillageBox(px, pz)) continue;
        if (shouldSkipBoundaryScatter(px, pz, true)) continue;
        if (isOnAnyRoad(px, pz, 2.2) || !isFarEnough(houseSpots, px, pz, 10)) continue;
        const c = clearanceField.getClearanceMeters(px, pz);
        if (c <= 12) continue;
        if (!isFarEnough(occupiedTrees, px, pz, 7.8)) continue;
        const target = rng() < 0.55 ? shadeTrees : acaciaTrees;
        pushItem(target, px, groundYAt(px, pz) - 0.16, pz, 0.85 + rng() * 0.48, rng() * Math.PI * 2, true);
        addedT++;
      }

      const extraBushes = 110;
      let addedB = 0;
      fTries = 0;
      while (addedB < extraBushes && fTries < extraBushes * 25) {
        fTries++;
        const bx = -680 + rng() * 1220;
        const bz = -660 + rng() * 1200;
        if (isNearSarena(bx, bz) || isInsideEstateOrAgri(bx, bz) || isInsideVillageBox(bx, bz)) continue;
        if (shouldSkipBoundaryScatter(bx, bz, false)) continue;
        if (isOnAnyRoad(bx, bz, 1.5) || !isFarEnough(houseSpots, bx, bz, 9)) continue;
        const c = clearanceField.getClearanceMeters(bx, bz);
        if (c <= 12) continue;
        pushItem(bushes, bx, groundYAt(bx, bz) - 0.08, bz, 1.15 + rng() * 0.65, rng() * Math.PI * 2, false);
        addedB++;
      }

      const extraWild = 145;
      let addedW = 0;
      fTries = 0;
      while (addedW < extraWild && fTries < extraWild * 20) {
        fTries++;
        const wx = -680 + rng() * 1220;
        const wz = -660 + rng() * 1200;
        if (isNearSarena(wx, wz) || isInsideEstateOrAgri(wx, wz) || isInsideVillageBox(wx, wz)) continue;
        if (shouldSkipBoundaryScatter(wx, wz, false)) continue;
        if (isOnAnyRoad(wx, wz, 1.0) || !isFarEnough(houseSpots, wx, wz, 8)) continue;
        const c = clearanceField.getClearanceMeters(wx, wz);
        if (c <= 12) continue;
        pushItem(wildPlants, wx, groundYAt(wx, wz) - 0.04, wz, 0.95 + rng() * 0.95, rng() * Math.PI * 2, false);
        addedW++;
      }
    }

    // 7. Compact medium-small bushes tucked cleanly inside the 7 perimeter green seedbeds
    for (const s of BOUNDARY_WALL_SEGMENTS) {
      const dx = s.b[0] - s.a[0];
      const dz = s.b[1] - s.a[1];
      const len = Math.hypot(dx, dz);
      const tx = dx / len;
      const tz = dz / len;
      const step = isMobile ? 26 : 20;
      for (let d = 14; d <= len - 14; d += step) {
        const bx = s.a[0] + tx * d + s.inN[0] * s.inW;
        const bz = s.a[1] + tz * d + s.inN[1] * s.inW;
        if (isNearAgriLand(bx, bz, 2.5)) continue;
        pushItem(bushes, bx, 0.22, bz, 0.55 + rng() * 0.18, rng() * Math.PI * 2, false);
      }
    }

    // 8. Sandstone rock clusters matched to warm sand
    const maxRocks = isMobile ? 24 : 42;
    let tries = 0;
    while (rocks.length < maxRocks && tries < 800) {
      tries++;
      const rx = -760 + rng() * 1480;
      const rz = -760 + rng() * 1500;
      if (isNearSarena(rx, rz) || isInsideEstateOrAgri(rx, rz) || isInsideVillageBox(rx, rz) || isOnAnyRoad(rx, rz, 10)) continue;
      const c = clearanceField.getClearanceMeters(rx, rz);
      if (c < 22) continue;
      if (!isFarEnough(houseSpots, rx, rz, 16)) continue;
      const ry = groundYAt(rx, rz);
      const baseScale = 1.4 + rng() * 1.9;
      dummy.position.set(rx, ry - 0.14, rz);
      dummy.rotation.set((rng() - 0.5) * 0.16, rng() * Math.PI * 2, (rng() - 0.5) * 0.16);
      dummy.scale.set(
        baseScale * (1.05 + rng() * 0.25),
        baseScale * (0.55 + rng() * 0.22),
        baseScale * (0.95 + rng() * 0.25)
      );
      dummy.updateMatrix();
      rocks.push({
        matrix: dummy.matrix.clone(),
        color: rockColors[Math.floor(rng() * rockColors.length)],
      });
    }

    // 9. Expanded outer valley zones (lush greenery across all camera views!)
    populateZone({
      xMin: 520,
      xMax: 1050,
      zMin: -680,
      zMax: 680,
      treeGoal: isMobile ? 20 : 112,
      shadeRatio: 0.58,
      groveCount: isMobile ? 5 : 11,
      groveRadius: 42,
      minTreeSpacing: 9.0,
      bushGoal: isMobile ? 22 : 138,
      wildGoal: isMobile ? 18 : 118,
      bushSpread: 13.0,
      wildFromTreesRatio: 0.5,
    });
    populateZone({
      xMin: -680,
      xMax: 920,
      zMin: -1050,
      zMax: -580,
      treeGoal: isMobile ? 20 : 108,
      shadeRatio: 0.55,
      groveCount: isMobile ? 5 : 11,
      groveRadius: 42,
      minTreeSpacing: 9.0,
      bushGoal: isMobile ? 22 : 135,
      wildGoal: isMobile ? 18 : 115,
      bushSpread: 13.0,
      wildFromTreesRatio: 0.5,
    });
    populateZone({
      xMin: -680,
      xMax: 920,
      zMin: 520,
      zMax: 1050,
      treeGoal: isMobile ? 20 : 108,
      shadeRatio: 0.58,
      groveCount: isMobile ? 5 : 11,
      groveRadius: 42,
      minTreeSpacing: 9.0,
      bushGoal: isMobile ? 22 : 135,
      wildGoal: isMobile ? 18 : 115,
      bushSpread: 13.0,
      wildFromTreesRatio: 0.5,
    });
    populateZone({
      xMin: -1050,
      xMax: -600,
      zMin: -680,
      zMax: 680,
      treeGoal: isMobile ? 20 : 108,
      shadeRatio: 0.62,
      groveCount: isMobile ? 5 : 11,
      groveRadius: 42,
      minTreeSpacing: 9.0,
      bushGoal: isMobile ? 22 : 135,
      wildGoal: isMobile ? 18 : 115,
      bushSpread: 13.0,
      wildFromTreesRatio: 0.5,
    });

    // 10. West-Southwest Lush Orchard Grove (replaces removed pond & pavilion with rich greenery)
    populateZone({
      xMin: -480,
      xMax: -170,
      zMin: 150,
      zMax: 420,
      treeGoal: isMobile ? 20 : 95,
      shadeRatio: 0.64,
      groveCount: isMobile ? 5 : 10,
      groveRadius: 34,
      minTreeSpacing: 7.5,
      bushGoal: isMobile ? 22 : 140,
      wildGoal: isMobile ? 18 : 105,
      bushSpread: 12.0,
      wildFromTreesRatio: 0.65,
    });

    // 11. Instanced grass tufts (desktop only — mobile relies on lush meadow terrain shader + bushes)
    const grassGoal = isMobile ? 0 : 4800;
    const grassTints = ['#ffffff', '#e4ecc8', '#d2deb0', '#e6e8b8', '#c4d89e'].map((c) => new THREE.Color(c));
    let gTries = 0;
    while (grassTufts.length < grassGoal && gTries < grassGoal * 6) {
      gTries++;
      let gx: number;
      let gz: number;
      const roll = rng();
      if (roll < 0.25) {
        // Lush meadow floor across the West-Southwest orchard grove
        gx = -480 + rng() * 310;
        gz = 150 + rng() * 270;
      } else if (roll < 0.68 && (shadeTrees.length > 0 || acaciaTrees.length > 0)) {
        // Natural tufts clustered around trees
        const src = rng() < 0.55 && shadeTrees.length > 0 ? shadeTrees : acaciaTrees;
        const pick = src[Math.floor(rng() * src.length)].matrix.elements;
        const ang = rng() * Math.PI * 2;
        const dist = 2.0 + rng() * 19.0;
        gx = pick[12] + Math.cos(ang) * dist;
        gz = pick[14] + Math.sin(ang) * dist;
      } else {
        // Broad valley & foothill coverage across [-950..900]
        gx = -950 + rng() * 1850;
        gz = -950 + rng() * 1900;
      }
      if (isNearSarena(gx, gz) || isInsideEstateOrAgri(gx, gz) || isInsideVillageBox(gx, gz)) continue;
      if (isOnAnyRoad(gx, gz, 2.2)) continue;
      const gy = groundYAt(gx, gz);
      if (gy - baseY > 42) continue;
      const gs = isMobile ? 1.05 + rng() * 0.9 : 0.88 + rng() * 0.96;
      dummy.position.set(gx, gy - 0.05, gz);
      dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      dummy.scale.set(gs, gs * (0.78 + rng() * 0.48), gs);
      dummy.updateMatrix();
      grassTufts.push({
        matrix: dummy.matrix.clone(),
        color: grassTints[Math.floor(rng() * grassTints.length)],
      });
    }

    // 12. Subsurface-scattering wildflower clusters (desktop only)
    const flowerGoal = isMobile ? 0 : 900;
    const flowerTints = ['#ffffff', '#fff0d4', '#ffdce4', '#ffe8aa'].map((c) => new THREE.Color(c));
    let flTries = 0;
    while (flowers.length < flowerGoal && flTries < flowerGoal * 8) {
      flTries++;
      let fx: number;
      let fz: number;
      if (rng() < 0.35) {
        fx = -460 + rng() * 280;
        fz = 165 + rng() * 240;
      } else if (rng() < 0.78 && grassTufts.length > 0) {
        const gPick = grassTufts[Math.floor(rng() * grassTufts.length)].matrix.elements;
        fx = gPick[12] + (rng() - 0.5) * 8;
        fz = gPick[14] + (rng() - 0.5) * 8;
      } else {
        fx = -680 + rng() * 1300;
        fz = -680 + rng() * 1300;
      }
      if (isNearSarena(fx, fz) || isInsideEstateOrAgri(fx, fz) || isInsideVillageBox(fx, fz)) continue;
      if (isOnAnyRoad(fx, fz, 2.5)) continue;
      const fy = groundYAt(fx, fz);
      if (fy - baseY > 28) continue;
      const fs = 1.05 + rng() * 0.85;
      dummy.position.set(fx, fy - 0.03, fz);
      dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      dummy.scale.set(fs, fs * (0.9 + rng() * 0.35), fs);
      dummy.updateMatrix();
      flowers.push({
        matrix: dummy.matrix.clone(),
        color: flowerTints[Math.floor(rng() * flowerTints.length)],
      });
    }

    return { palms, shadeTrees, acaciaTrees, bushes, wildPlants, grassTufts, flowers, rocks, houses };
  }, [
    clearanceField,
    roadNetwork.houseAnchors,
    roadNetwork.roadSegments,
    roadNetwork.outerRoadSegments,
    baseY,
    isMobile,
    plots,
    sceneRoot,
  ]);

  // Step 1 & 2: Expanded 8400x8400 radial mountain terrain with procedural rock/moss/snow
  const { terrainGeo, terrainMat, plantGrassTex, plantMaskTex, terrainNormalClone } = useMemo(() => {
    const maxAniso = isMobile ? 4 : gl.capabilities.getMaxAnisotropy();
    const sandTex = createDesertSandTexture(maxAniso, isMobile);
    let normalClone: THREE.CanvasTexture | null = null;
    let roughnessTex: THREE.CanvasTexture | null = null;
    if (!isMobile) {
      const baseNormalTex = createTerrainNormalMap(maxAniso);
      normalClone = baseNormalTex.clone();
      normalClone.wrapS = THREE.RepeatWrapping;
      normalClone.wrapT = THREE.RepeatWrapping;
      normalClone.repeat.set(1, 1);
      normalClone.anisotropy = Math.min(maxAniso, 8);
      normalClone.colorSpace = THREE.NoColorSpace;
      normalClone.needsUpdate = true;
      roughnessTex = createTerrainRoughnessMap(maxAniso);
    }
    const grassTex = createPlantGrassTexture(maxAniso);
    const maskTex = createPlantGroundMaskTexture(placements, roadNetwork.roadSegments, isMobile);
    const geo = buildExpandedTerrainGeometry(
      baseY,
      clearanceField,
      roadNetwork.outerRoadSegments,
      isMobile
    );
    const mat = createProceduralTerrainMaterial({
      sandTex,
      normalTex: normalClone,
      roughnessTex,
      grassTex,
      maskTex,
      baseY,
      isMobile,
    });

    return {
      terrainGeo: geo,
      terrainMat: mat,
      plantGrassTex: grassTex,
      plantMaskTex: maskTex,
      terrainNormalClone: normalClone,
    };
  }, [
    gl,
    baseY,
    clearanceField,
    roadNetwork.outerRoadSegments,
    roadNetwork.roadSegments,
    placements,
    isMobile,
  ]);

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

    applyInstances(rockRef.current, placements.rocks, true);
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
      plantGrassTex.dispose();
      plantMaskTex.dispose();
      terrainNormalClone?.dispose();
      roadNetwork.asphaltGeo.dispose();
      roadNetwork.societyAsphaltGeo.dispose();
      roadNetwork.gateApronGeo.dispose();
      roadMaterials.disposeOuterAsphalt();
      roadMaterials.disposeSocietyAsphalt();
      roadMaterials.disposeGateApron();
      customFoliageAssets.pineTex?.dispose();
      customFoliageAssets.acaciaTex?.dispose();
      customFoliageAssets.bushTex?.dispose();
      customFoliageAssets.grassTex?.dispose();
      customFoliageAssets.mobileShadeGeo?.dispose();
      customFoliageAssets.mobileAcaciaGeo?.dispose();
      customFoliageAssets.mobileFoliageMat?.dispose();
      customFoliageAssets.shadeTrunkGeo?.dispose();
      customFoliageAssets.shadeLeafGeo?.dispose();
      customFoliageAssets.acaciaTrunkGeo?.dispose();
      customFoliageAssets.acaciaLeafGeo?.dispose();
      customFoliageAssets.bushGeo.dispose();
      customFoliageAssets.grassGeo?.dispose();
      customFoliageAssets.flowerGeo?.dispose();
      customFoliageAssets.wildGeo.dispose();
      customFoliageAssets.shadeTrunkMat?.dispose();
      customFoliageAssets.shadeLeafMat?.dispose();
      customFoliageAssets.acaciaTrunkMat?.dispose();
      customFoliageAssets.acaciaLeafMat?.dispose();
      customFoliageAssets.bushMat?.dispose();
      customFoliageAssets.grassMat?.dispose();
      customFoliageAssets.flowerMat?.dispose();
      customFoliageAssets.wildMat.dispose();
      propAssets.rockGeo.dispose();
      propAssets.houseWallGeo.dispose();
      propAssets.houseTrimGeo.dispose();
      propAssets.rockMat.dispose();
      propAssets.houseWallMat.dispose();
      propAssets.houseTrimMat.dispose();
    };
  }, [terrainGeo, terrainMat, plantGrassTex, plantMaskTex, terrainNormalClone, roadNetwork, roadMaterials, customFoliageAssets, propAssets]);

  return (
    <group name="SurroundingLandscape">
      {/* Expanded 8400x8400 Displaced Mountain Terrain with Lush Valley Greenery */}
      <mesh
        geometry={terrainGeo}
        material={terrainMat}
        castShadow={!isMobile}
        receiveShadow={!isMobile}
        raycast={noopRaycast}
      />

      {/* Unified Realistic Dark Asphalt Roads Extended Past ±1400m */}
      <mesh
        geometry={roadNetwork.asphaltGeo}
        material={roadMaterials.outerAsphaltMaterial}
        receiveShadow={!isMobile}
        raycast={noopRaycast}
      />
      <mesh
        geometry={roadNetwork.societyAsphaltGeo}
        material={roadMaterials.societyAsphaltMaterial}
        receiveShadow={!isMobile}
        raycast={noopRaycast}
      />
      <mesh
        geometry={roadNetwork.gateApronGeo}
        material={roadMaterials.gateApronMaterial}
        receiveShadow={!isMobile}
        raycast={noopRaycast}
      />

      {/* Distant off-estate compounds */}
      <NearbyFarmhouses isMobile={isMobile} animUniforms={animUniforms} />
      <NeighborBoundaries isMobile={isMobile} />

      {/* Rural Houses beside outer collector/Sarena roads (hidden when sub-roads removed) */}
      {placements.houses.length > 0 && (
        <>
          <instancedMesh
            ref={houseWallRef}
            args={[propAssets.houseWallGeo, propAssets.houseWallMat, placements.houses.length]}
            castShadow={!isMobile}
            receiveShadow={!isMobile}
            frustumCulled={false}
            raycast={noopRaycast}
          />
          <instancedMesh
            ref={houseTrimRef}
            args={[propAssets.houseTrimGeo, propAssets.houseTrimMat, placements.houses.length]}
            castShadow={!isMobile}
            receiveShadow={!isMobile}
            frustumCulled={false}
            raycast={noopRaycast}
          />
        </>
      )}

      {/* 4x4 Frustum-Culled GLB Palm2 Palms (inner spine + all 7 walls + road shoulders) */}
      <SpatialPalmChunks
        model={treeKit.palm2}
        items={placements.palms}
        isMobile={isMobile}
        maxDistance={isMobile ? 460 : undefined}
      />

      {/* Mobile: 1-draw-call opaque low-poly trees; Desktop: alpha-cut needle pine & acacia trees */}
      {isMobile &&
      customFoliageAssets.mobileShadeGeo &&
      customFoliageAssets.mobileAcaciaGeo &&
      customFoliageAssets.mobileFoliageMat ? (
        <>
          <SpatialInstancedChunks
            geometry={customFoliageAssets.mobileShadeGeo}
            material={customFoliageAssets.mobileFoliageMat}
            items={placements.shadeTrees}
            isMobile={true}
            allowShadow={false}
            allowReceiveShadow={false}
            maxDistance={560}
          />
          <SpatialInstancedChunks
            geometry={customFoliageAssets.mobileAcaciaGeo}
            material={customFoliageAssets.mobileFoliageMat}
            items={placements.acaciaTrees}
            isMobile={true}
            allowShadow={false}
            allowReceiveShadow={false}
            maxDistance={560}
          />
        </>
      ) : (
        customFoliageAssets.shadeTrunkGeo &&
        customFoliageAssets.shadeTrunkMat &&
        customFoliageAssets.shadeLeafGeo &&
        customFoliageAssets.shadeLeafMat &&
        customFoliageAssets.acaciaTrunkGeo &&
        customFoliageAssets.acaciaTrunkMat &&
        customFoliageAssets.acaciaLeafGeo &&
        customFoliageAssets.acaciaLeafMat && (
          <>
            <SpatialInstancedChunks
              geometry={customFoliageAssets.shadeTrunkGeo}
              material={customFoliageAssets.shadeTrunkMat}
              items={placements.shadeTrees}
              isMobile={false}
              allowShadow
            />
            <SpatialInstancedChunks
              geometry={customFoliageAssets.shadeLeafGeo}
              material={customFoliageAssets.shadeLeafMat}
              items={placements.shadeTrees}
              isMobile={false}
              allowShadow
            />
            <SpatialInstancedChunks
              geometry={customFoliageAssets.acaciaTrunkGeo}
              material={customFoliageAssets.acaciaTrunkMat}
              items={placements.acaciaTrees}
              isMobile={false}
              allowShadow
            />
            <SpatialInstancedChunks
              geometry={customFoliageAssets.acaciaLeafGeo}
              material={customFoliageAssets.acaciaLeafMat}
              items={placements.acaciaTrees}
              isMobile={false}
              allowShadow
            />
          </>
        )
      )}
      <SpatialInstancedChunks
        geometry={customFoliageAssets.bushGeo}
        material={
          isMobile && customFoliageAssets.mobileFoliageMat
            ? customFoliageAssets.mobileFoliageMat
            : customFoliageAssets.bushMat!
        }
        items={placements.bushes}
        isMobile={isMobile}
        allowReceiveShadow={false}
        maxDistance={isMobile ? 320 : 880}
      />
      <SpatialInstancedChunks
        geometry={customFoliageAssets.wildGeo}
        material={customFoliageAssets.wildMat}
        items={placements.wildPlants}
        isMobile={isMobile}
        allowReceiveShadow={false}
        maxDistance={isMobile ? 220 : 620}
      />

      {/* Instanced Grass Tufts (desktop only, distance-culled) */}
      {!isMobile &&
        customFoliageAssets.grassGeo &&
        customFoliageAssets.grassMat &&
        placements.grassTufts.length > 0 && (
          <SpatialInstancedChunks
            geometry={customFoliageAssets.grassGeo}
            material={customFoliageAssets.grassMat}
            items={placements.grassTufts}
            isMobile={false}
            allowShadow={false}
            allowReceiveShadow={true}
            maxDistance={440}
          />
        )}

      {/* Subsurface-Scattering Wildflowers (desktop only, distance-culled) */}
      {!isMobile &&
        customFoliageAssets.flowerGeo &&
        customFoliageAssets.flowerMat &&
        placements.flowers.length > 0 && (
          <SpatialInstancedChunks
            geometry={customFoliageAssets.flowerGeo}
            material={customFoliageAssets.flowerMat}
            items={placements.flowers}
            isMobile={false}
            allowShadow={false}
            allowReceiveShadow={false}
            maxDistance={400}
          />
        )}

      {/* Sandstone Rocks & Boulders */}
      {placements.rocks.length > 0 && (
        <instancedMesh
          ref={rockRef}
          args={[propAssets.rockGeo, propAssets.rockMat, placements.rocks.length]}
          receiveShadow={!isMobile}
          frustumCulled={false}
          raycast={noopRaycast}
        />
      )}
    </group>
  );
});
