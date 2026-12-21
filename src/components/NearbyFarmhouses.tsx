'use client';

import { memo, useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  SOCIETY_ORIGIN,
  SOCIETY_RADIUS,
  SOCIETY_T,
  societyToWorld,
} from '@/lib/desertRoads';
import {
  createDatePalmGeometries,
  createOliveTreeGeometries,
} from '@/lib/foliageGeometries';

const noopRaycast = () => null;
const SOCIETY_YAW = Math.atan2(-SOCIETY_T[1], SOCIETY_T[0]);

type FarmhouseVariant = 'village' | 'olive';

interface FarmhouseSiteSpec {
  id: FarmhouseVariant;
  position: [number, number, number];
  rotationY: number;
  poolSize: [number, number];
  palmCoords: Array<[number, number, number]>;
  oliveCoords: Array<[number, number, number]>;
}

const FARMHOUSE_SITES: FarmhouseSiteSpec[] = [
  {
    id: 'village',
    position: [60.4, 0.16, -351.5],
    rotationY: 0.713,
    poolSize: [9.0, 4.6],
    palmCoords: [
      [-11.8, -11.5, 0.76],
      [-12.5, -2.5, 0.68],
      [11.8, -11.2, 0.74],
      [12.2, 8.8, 0.72],
      [-11.5, 11.2, 0.66],
    ],
    oliveCoords: [
      [-6.5, 10.2, 0.78],
      [11.2, -1.5, 0.75],
    ],
  },
  {
    id: 'olive',
    position: [64.25, 0.14, -404.9],
    rotationY: 0.713,
    poolSize: [8.5, 4.5],
    palmCoords: [
      [-12.0, -11.8, 0.72],
      [12.0, -11.4, 0.7],
    ],
    oliveCoords: [
      [-11.6, -4.2, 0.86],
      [-11.4, 4.0, 0.82],
      [-10.8, 10.8, 0.88],
      [-3.5, 11.4, 0.78],
      [11.5, -4.6, 0.84],
      [11.8, 3.2, 0.8],
      [10.8, 10.6, 0.86],
    ],
  },
];

// 11 collision-free society villas strictly clear of R=90 ring road, all internal roads, Village, Olive & R=126 wall
const SOCIETY_HOUSES: Array<{ u: number; v: number; faceYaw: number; variant: number }> = [
  // 7 outer-arc villas between R=90 ring road & R=126 wall (at R ~109)
  { u: -102, v: 36,  faceYaw: Math.PI * 0.38,  variant: 2 },
  { u: -82,  v: 72,  faceYaw: Math.PI * 0.65,  variant: 0 },
  { u: -46,  v: 99,  faceYaw: Math.PI * 0.85,  variant: 1 },
  { u: -4,   v: 109, faceYaw: Math.PI,         variant: 2 },
  { u: 40,   v: 102, faceYaw: -Math.PI * 0.86, variant: 0 },
  { u: 78,   v: 76,  faceYaw: -Math.PI * 0.68, variant: 1 },
  { u: 101,  v: 40,  faceYaw: -Math.PI * 0.42, variant: 2 },
  // 4 inner villas with verified clearance from all roads & farmhouses
  { u: -62,  v: 20,  faceYaw: 0,               variant: 0 },
  { u: -42,  v: 62,  faceYaw: Math.PI,         variant: 1 },
  { u: 56,   v: 14,  faceYaw: 0,               variant: 2 },
  { u: 56,   v: 50,  faceYaw: Math.PI,         variant: 0 },
];

function normalizeForMerge(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const nonIndexed = geo.index ? geo.toNonIndexed() : geo.clone();
  nonIndexed.deleteAttribute('uv');
  if (!nonIndexed.getAttribute('normal')) {
    nonIndexed.computeVertexNormals();
  }
  geo.dispose();
  return nonIndexed;
}

function mergeList(parts: THREE.BufferGeometry[]): THREE.BufferGeometry | null {
  if (parts.length === 0) return null;
  const prepared = parts.map(normalizeForMerge);
  const merged = mergeGeometries(prepared, false);
  for (const g of prepared) g.dispose();
  if (merged) {
    merged.computeVertexNormals();
  }
  return merged;
}

function buildMergedFarmhouses() {
  const buckets = {
    lawn: [] as THREE.BufferGeometry[],
    lawnLight: [] as THREE.BufferGeometry[],
    stone: [] as THREE.BufferGeometry[],
    poolDeck: [] as THREE.BufferGeometry[],
    water: [] as THREE.BufferGeometry[],
    stucco: [] as THREE.BufferGeometry[],
    terracotta: [] as THREE.BufferGeometry[],
    glass: [] as THREE.BufferGeometry[],
    timber: [] as THREE.BufferGeometry[],
    fabric: [] as THREE.BufferGeometry[],
    lounger: [] as THREE.BufferGeometry[],
    palmTrunk: [] as THREE.BufferGeometry[],
    palmCrown: [] as THREE.BufferGeometry[],
    oliveTrunk: [] as THREE.BufferGeometry[],
    oliveCrown: [] as THREE.BufferGeometry[],
    hay: [] as THREE.BufferGeometry[],
    cattleDark: [] as THREE.BufferGeometry[],
    ranchFence: [] as THREE.BufferGeometry[],
  };

  const palmSrc = createDatePalmGeometries();
  const oliveSrc = createOliveTreeGeometries();

  const mSite = new THREE.Matrix4();
  const mLocal = new THREE.Matrix4();
  const qTemp = new THREE.Quaternion();
  const vPos = new THREE.Vector3();
  const vScale = new THREE.Vector3();
  const eRot = new THREE.Euler();

  const pushBox = (
    target: THREE.BufferGeometry[],
    w: number,
    h: number,
    d: number,
    lx: number,
    ly: number,
    lz: number,
    rx = 0,
    ry = 0
  ) => {
    const g = new THREE.BoxGeometry(w, h, d);
    eRot.set(rx, ry, 0);
    qTemp.setFromEuler(eRot);
    vPos.set(lx, ly, lz);
    vScale.set(1, 1, 1);
    mLocal.compose(vPos, qTemp, vScale);
    g.applyMatrix4(mLocal);
    g.applyMatrix4(mSite);
    target.push(g);
  };

  const pushTree = (
    srcTrunk: THREE.BufferGeometry,
    srcCrown: THREE.BufferGeometry,
    targetTrunk: THREE.BufferGeometry[],
    targetCrown: THREE.BufferGeometry[],
    tx: number,
    tz: number,
    sc: number,
    yaw: number
  ) => {
    eRot.set(0, yaw, 0);
    qTemp.setFromEuler(eRot);
    vPos.set(tx, 0.14, tz);
    vScale.set(sc, sc, sc);
    mLocal.compose(vPos, qTemp, vScale);

    const tClone = srcTrunk.clone();
    tClone.applyMatrix4(mLocal);
    tClone.applyMatrix4(mSite);
    targetTrunk.push(tClone);

    const cClone = srcCrown.clone();
    cClone.applyMatrix4(mLocal);
    cClone.applyMatrix4(mSite);
    targetCrown.push(cClone);
  };

  // 1. Al Jannat Village & Olive Farmhouse centerpiece oasis compounds
  for (const site of FARMHOUSE_SITES) {
    eRot.set(0, site.rotationY, 0);
    qTemp.setFromEuler(eRot);
    vPos.set(site.position[0], site.position[1], site.position[2]);
    vScale.set(1, 1, 1);
    mSite.compose(vPos, qTemp, vScale);

    const [pw, pd] = site.poolSize;
    const deckW = pw + 3.4;
    const deckD = pd + 3.0;

    pushBox(buckets.lawn, 32.8, 0.16, 32.8, 0, 0.08, 0);
    pushBox(buckets.lawnLight, 12.5, 0.04, 10.0, -5.2, 0.17, 6.2);
    pushBox(buckets.stone, 6.2, 0.06, 8.2, 0, 0.18, 12.2);
    pushBox(buckets.stone, 16.5, 0.06, 2.8, 0, 0.18, 1.8);

    pushBox(buckets.terracotta, 33.0, 1.1, 0.45, 0, 0.55, -16.2);
    pushBox(buckets.terracotta, 0.45, 1.1, 32.8, -16.25, 0.55, 0);
    pushBox(buckets.terracotta, 0.45, 1.1, 32.8, 16.25, 0.55, 0);
    pushBox(buckets.terracotta, 13.2, 1.1, 0.45, -9.8, 0.55, 16.2);
    pushBox(buckets.terracotta, 13.2, 1.1, 0.45, 9.8, 0.55, 16.2);

    pushBox(buckets.stucco, 15.6, 4.3, 8.6, 0, 2.31, -7.2);
    pushBox(buckets.terracotta, 16.2, 0.52, 9.2, 0, 4.64, -7.2);
    pushBox(buckets.terracotta, 4.4, 5.2, 4.2, -5.0, 2.76, -4.8);
    pushBox(buckets.glass, 8.4, 2.75, 0.14, 1.8, 1.81, -2.86);
    pushBox(buckets.glass, 2.8, 1.5, 0.14, -5.0, 3.81, -2.66);

    pushBox(buckets.stucco, 10.4, 0.34, 3.2, 1.8, 3.56, -1.3);
    for (const cx of [-2.8, 1.8, 6.4]) {
      pushBox(buckets.terracotta, 0.36, 3.4, 0.36, cx, 1.86, 0.05);
    }

    for (const px of [-3.2, 3.2]) {
      for (const pz of [-2.0, 2.0]) {
        pushBox(buckets.timber, 0.24, 2.5, 0.24, 2.2 + px, 6.15, -7.6 + pz);
      }
    }
    for (const pz of [-2.0, -1.0, 0.0, 1.0, 2.0]) {
      pushBox(buckets.timber, 7.2, 0.18, 0.26, 2.2, 7.42, -7.6 + pz);
    }

    pushBox(buckets.poolDeck, deckW, 0.18, deckD, 3.2, 0.25, 4.8);
    pushBox(buckets.water, pw, 0.05, pd, 3.2, 0.35, 4.8);
    for (const lx of [-1.5, 1.5]) {
      pushBox(buckets.lounger, 0.95, 0.22, 2.05, 3.2 + lx, 0.46, 4.8 + pd * 0.5 + 0.85);
      pushBox(buckets.lounger, 0.92, 0.14, 0.72, 3.2 + lx, 0.68, 4.8 + pd * 0.5 + 1.5, -0.45);
    }

    pushBox(buckets.poolDeck, 5.4, 0.18, 5.4, -7.6, 0.25, 4.8);
    for (const px of [-2.2, 2.2]) {
      for (const pz of [-2.2, 2.2]) {
        pushBox(buckets.timber, 0.24, 3.0, 0.24, -7.6 + px, 1.66, 4.8 + pz);
      }
    }
    pushBox(buckets.fabric, 4.95, 0.18, 4.95, -7.6, 3.24, 4.8);

    site.palmCoords.forEach(([tx, tz, sc], idx) => {
      pushTree(palmSrc.trunkGeo, palmSrc.crownGeo, buckets.palmTrunk, buckets.palmCrown, tx, tz, sc, idx * 1.45);
    });
    site.oliveCoords.forEach(([tx, tz, sc], idx) => {
      pushTree(oliveSrc.trunkGeo, oliveSrc.crownGeo, buckets.oliveTrunk, buckets.oliveCrown, tx, tz, sc, idx * 1.9);
    });
  }

  // 2. Semi-Circle Al Jannat Village Society Boundary Wall, Gate Arch, Houses & Greenery
  //    Society local coords: +X = u (along SOCIETY_T), -Z = v (along SOCIETY_N)
  eRot.set(0, SOCIETY_YAW, 0);
  qTemp.setFromEuler(eRot);
  vPos.set(SOCIETY_ORIGIN[0], 0, SOCIETY_ORIGIN[1]);
  vScale.set(1, 1, 1);
  mSite.compose(vPos, qTemp, vScale);

  const wallH = 2.6;
  const wallT = 0.65;
  const pushWallSpan = (u0: number, v0: number, u1: number, v1: number, height = wallH) => {
    const du = u1 - u0;
    const dv = v1 - v0;
    const len = Math.hypot(du, dv);
    if (len < 0.2) return;
    const midU = (u0 + u1) * 0.5;
    const midV = (v0 + v1) * 0.5;
    // In local coords: x = u, z = -v
    const ry = Math.atan2(dv, du);
    pushBox(buckets.stucco, len + 0.15, height, wallT, midU, height * 0.5, -midV, 0, ry);
    pushBox(buckets.terracotta, len + 0.25, 0.26, wallT + 0.22, midU, height + 0.13, -midV, 0, ry);
  };

  const pushPillar = (u: number, v: number, h = 3.25) => {
    pushBox(buckets.terracotta, 1.15, h, 1.15, u, h * 0.5, -v);
    pushBox(buckets.stucco, 1.38, 0.28, 1.38, u, h + 0.14, -v);
  };

  // Straight frontage wall along v = 0 split at u = [7..25] for the 18m entrance gate
  pushWallSpan(-SOCIETY_RADIUS, 0, 7, 0);
  pushWallSpan(25, 0, SOCIETY_RADIUS, 0);
  for (const pu of [-126, -100, -72, -44, -18, 48, 76, 102, 126]) {
    pushPillar(pu, 0);
  }

  // Grand Entrance Gate Arch at u = 16, v = 0
  pushBox(buckets.terracotta, 2.4, 7.6, 2.4, 7.0, 3.8, 0);
  pushBox(buckets.terracotta, 2.4, 7.6, 2.4, 25.0, 3.8, 0);
  pushBox(buckets.stucco, 20.6, 1.75, 2.1, 16.0, 6.9, 0);
  pushBox(buckets.terracotta, 21.4, 0.4, 2.6, 16.0, 7.95, 0);
  // Guard room flanking gate
  pushBox(buckets.stucco, 4.4, 3.1, 3.8, 3.8, 1.55, -2.5);
  pushBox(buckets.terracotta, 4.8, 0.3, 4.2, 3.8, 3.25, -2.5);

  // 24-segment curved Semi-Circle Perimeter Wall (R = 126m, θ = 0..π)
  const arcSegs = 24;
  for (let i = 0; i < arcSegs; i++) {
    const a0 = (i / arcSegs) * Math.PI;
    const a1 = ((i + 1) / arcSegs) * Math.PI;
    const u0 = Math.cos(a0) * SOCIETY_RADIUS;
    const v0 = Math.sin(a0) * SOCIETY_RADIUS;
    const u1 = Math.cos(a1) * SOCIETY_RADIUS;
    const v1 = Math.sin(a1) * SOCIETY_RADIUS;
    pushWallSpan(u0, v0, u1, v1);
    if (i > 0 && i % 2 === 0) {
      pushPillar(u0, v0);
    }
  }

  // Society inner perimeter green park strips & entrance spine greenery
  pushBox(buckets.lawn, 3.6, 0.08, 28, 9.2, 0.06, -15.5);
  pushBox(buckets.lawn, 3.6, 0.08, 28, 22.8, 0.06, -15.5);
  for (let i = 0; i < 12; i++) {
    const a = 0.14 + (i / 11) * (Math.PI - 0.28);
    const gu = Math.cos(a) * 116;
    const gv = Math.sin(a) * 116;
    if (i % 2 === 0) {
      pushTree(palmSrc.trunkGeo, palmSrc.crownGeo, buckets.palmTrunk, buckets.palmCrown, gu, -gv, 0.72 + (i % 3) * 0.08, i * 1.3);
    } else {
      pushTree(oliveSrc.trunkGeo, oliveSrc.crownGeo, buckets.oliveTrunk, buckets.oliveCrown, gu, -gv, 0.85, i * 1.7);
    }
  }

  // Entrance boulevard avenue palms
  for (const pv of [6, 16, 26]) {
    pushTree(palmSrc.trunkGeo, palmSrc.crownGeo, buckets.palmTrunk, buckets.palmCrown, 8.8, -pv, 0.68, pv * 0.9);
    pushTree(palmSrc.trunkGeo, palmSrc.crownGeo, buckets.palmTrunk, buckets.palmCrown, 23.2, -pv, 0.68, pv * 1.1);
  }

  // 10 Spaced Society Houses / Villas inside the semi-circle
  for (let idx = 0; idx < SOCIETY_HOUSES.length; idx++) {
    const h = SOCIETY_HOUSES[idx];
    // Transform into house's local rotated frame inside the society
    const wxz = societyToWorld(h.u, h.v);
    eRot.set(0, SOCIETY_YAW + h.faceYaw, 0);
    qTemp.setFromEuler(eRot);
    vPos.set(wxz[0], 0.12, wxz[1]);
    vScale.set(1, 1, 1);
    mSite.compose(vPos, qTemp, vScale);

    const wMain = h.variant === 1 ? 11.4 : 9.8;
    const dMain = h.variant === 2 ? 8.2 : 7.0;
    const hMain = h.variant === 0 ? 4.4 : 3.9;

    // Courtyard green lawn & paved path
    pushBox(buckets.lawn, 17.5, 0.1, 15.5, 0, 0.05, 0);
    pushBox(buckets.stone, 4.2, 0.08, 6.4, 0, 0.08, 4.6);

    // Main villa mass + terracotta roof parapet & accent wing
    pushBox(buckets.stucco, wMain, hMain, dMain, 0, hMain * 0.5 + 0.08, -1.8);
    pushBox(buckets.terracotta, wMain + 0.55, 0.45, dMain + 0.55, 0, hMain + 0.3, -1.8);
    if (h.variant !== 2) {
      pushBox(buckets.terracotta, 3.6, hMain + 0.85, 3.6, -wMain * 0.38, (hMain + 0.85) * 0.5 + 0.08, -0.4);
    } else {
      pushBox(buckets.stucco, 5.2, 2.8, 3.8, 2.4, hMain + 1.48, -2.8);
      pushBox(buckets.terracotta, 5.6, 0.35, 4.2, 2.4, hMain + 3.05, -2.8);
    }

    // Dark reflective window bands
    pushBox(buckets.glass, wMain * 0.52, 1.5, 0.14, 1.0, 2.0, -1.8 + dMain * 0.5 + 0.05);
    pushBox(buckets.glass, 0.14, 1.4, dMain * 0.42, wMain * 0.5 + 0.05, 2.0, -1.8);

    // Courtyard tree(s)
    if (idx % 2 === 0) {
      pushTree(palmSrc.trunkGeo, palmSrc.crownGeo, buckets.palmTrunk, buckets.palmCrown, 6.6, 4.8, 0.62, idx * 1.1);
    } else {
      pushTree(oliveSrc.trunkGeo, oliveSrc.crownGeo, buckets.oliveTrunk, buckets.oliveCrown, -6.2, 4.6, 0.72, idx * 1.5);
    }
  }

  // 3. Plot 13 Farmhouse (Plot.013) — strictly inside 24m x 46m centered at [-44, 0.35, 172]
  {
    eRot.set(0, 0, 0);
    qTemp.setFromEuler(eRot);
    vPos.set(-44, 0.35, 172);
    vScale.set(1, 1, 1);
    mSite.compose(vPos, qTemp, vScale);

    // Irrigated green lawn compound & central stepping-stone garden path (clear center for "Plot 13" label)
    pushBox(buckets.lawn, 23.2, 0.12, 45.2, 0, 0.06, 0);
    pushBox(buckets.lawnLight, 18.0, 0.03, 14.0, 0, 0.125, -0.5);
    pushBox(buckets.stone, 2.8, 0.05, 13.5, 0, 0.135, 2.5);

    // Modern 2-wing villa at rear (lz = -14)
    pushBox(buckets.stucco, 16.4, 4.2, 8.2, 0, 2.22, -14.2);
    pushBox(buckets.terracotta, 17.0, 0.48, 8.8, 0, 4.54, -14.2);
    pushBox(buckets.terracotta, 5.2, 5.1, 4.4, -5.6, 2.67, -12.6);
    pushBox(buckets.glass, 8.4, 2.5, 0.14, 2.2, 1.85, -10.05);
    pushBox(buckets.glass, 3.0, 1.5, 0.14, -5.6, 3.65, -10.35);

    // Front verandah & rooftop timber pergola
    pushBox(buckets.stucco, 9.6, 0.32, 3.0, 2.2, 3.42, -8.8);
    for (const cx of [-2.2, 2.2, 6.6]) {
      pushBox(buckets.terracotta, 0.34, 3.2, 0.34, cx, 1.8, -7.55);
    }
    for (const px of [-2.8, 2.8]) {
      for (const pz of [-1.8, 1.8]) {
        pushBox(buckets.timber, 0.22, 2.3, 0.22, 2.4 + px, 5.9, -14.4 + pz);
      }
    }
    for (const pz of [-1.6, -0.5, 0.6, 1.7]) {
      pushBox(buckets.timber, 6.4, 0.16, 0.24, 2.4, 7.08, -14.4 + pz);
    }

    // Front turquoise pool, travertine deck, loungers & shaded cabana (lz = +13.5)
    pushBox(buckets.poolDeck, 12.2, 0.16, 7.6, 1.4, 0.18, 13.5);
    pushBox(buckets.water, 8.5, 0.05, 4.4, 1.4, 0.27, 13.5);
    for (const lx of [-1.4, 1.6]) {
      pushBox(buckets.lounger, 0.9, 0.22, 1.95, 1.4 + lx, 0.38, 16.45);
      pushBox(buckets.lounger, 0.88, 0.14, 0.68, 1.4 + lx, 0.58, 17.1, -0.45);
    }
    pushBox(buckets.poolDeck, 4.8, 0.16, 4.8, -7.8, 0.18, 13.5);
    for (const px of [-1.95, 1.95]) {
      for (const pz of [-1.95, 1.95]) {
        pushBox(buckets.timber, 0.22, 2.8, 0.22, -7.8 + px, 1.58, 13.5 + pz);
      }
    }
    pushBox(buckets.fabric, 4.4, 0.16, 4.4, -7.8, 3.04, 13.5);

    // Corner courtyard palms & olive trees
    pushTree(palmSrc.trunkGeo, palmSrc.crownGeo, buckets.palmTrunk, buckets.palmCrown, -9.2, -19.2, 0.68, 0.6);
    pushTree(palmSrc.trunkGeo, palmSrc.crownGeo, buckets.palmTrunk, buckets.palmCrown, 9.2, -19.0, 0.72, 2.1);
    pushTree(oliveSrc.trunkGeo, oliveSrc.crownGeo, buckets.oliveTrunk, buckets.oliveCrown, 8.8, 19.2, 0.78, 1.3);
    pushTree(palmSrc.trunkGeo, palmSrc.crownGeo, buckets.palmTrunk, buckets.palmCrown, -8.8, 19.4, 0.64, 3.8);
  }

  // 4. Plot 14 Farmhouse (Cube.023) — strictly inside 22m x 46m centered at [-13.5, 0.35, 165]
  {
    eRot.set(0, 0, 0);
    qTemp.setFromEuler(eRot);
    vPos.set(-13.5, 0.35, 165);
    vScale.set(1, 1, 1);
    mSite.compose(vPos, qTemp, vScale);

    pushBox(buckets.lawn, 21.2, 0.12, 45.2, 0, 0.06, 0);
    pushBox(buckets.lawnLight, 16.0, 0.03, 14.0, 0, 0.125, -0.5);
    pushBox(buckets.stone, 2.6, 0.05, 13.5, 0, 0.135, 2.5);

    // Sleek stucco villa + terracotta overhang & timber verandah (lz = -14.5)
    pushBox(buckets.stucco, 14.8, 4.0, 7.8, 0, 2.12, -14.5);
    pushBox(buckets.terracotta, 15.6, 0.48, 8.6, 0, 4.34, -14.5);
    pushBox(buckets.glass, 7.8, 2.35, 0.14, 0, 1.75, -10.55);
    pushBox(buckets.stucco, 12.6, 0.28, 2.8, 0, 3.3, -9.2);
    for (const cx of [-5.2, -1.8, 1.8, 5.2]) {
      pushBox(buckets.timber, 0.26, 3.1, 0.26, cx, 1.72, -8.05);
    }

    // Front turquoise pool, stone deck, sun loungers & timber pergola (lz = +13.5)
    pushBox(buckets.poolDeck, 11.2, 0.16, 7.4, -1.2, 0.18, 13.5);
    pushBox(buckets.water, 7.5, 0.05, 4.2, -1.2, 0.27, 13.5);
    for (const lx of [-1.3, 1.3]) {
      pushBox(buckets.lounger, 0.88, 0.22, 1.9, -1.2 + lx, 0.38, 16.35);
      pushBox(buckets.lounger, 0.86, 0.14, 0.65, -1.2 + lx, 0.58, 17.0, -0.45);
    }
    for (const px of [-1.75, 1.75]) {
      for (const pz of [-1.75, 1.75]) {
        pushBox(buckets.timber, 0.2, 2.75, 0.2, 6.8 + px, 1.54, 13.5 + pz);
      }
    }
    for (const pz of [-1.5, -0.5, 0.5, 1.5]) {
      pushBox(buckets.timber, 4.2, 0.15, 0.22, 6.8, 2.94, 13.5 + pz);
    }

    // Corner courtyard palms & olive trees
    pushTree(oliveSrc.trunkGeo, oliveSrc.crownGeo, buckets.oliveTrunk, buckets.oliveCrown, -8.0, -19.2, 0.72, 0.4);
    pushTree(palmSrc.trunkGeo, palmSrc.crownGeo, buckets.palmTrunk, buckets.palmCrown, 8.0, -19.4, 0.66, 2.9);
    pushTree(palmSrc.trunkGeo, palmSrc.crownGeo, buckets.palmTrunk, buckets.palmCrown, -8.0, 19.4, 0.68, 1.7);
    pushTree(oliveSrc.trunkGeo, oliveSrc.crownGeo, buckets.oliveTrunk, buckets.oliveCrown, 8.0, 19.2, 0.74, 4.1);
  }

  // 5. Fish Farm on Agriculture Land 1 (Plane.002) — strictly inside 66m x 36m centered at [-24, 0.35, -152], rotY=-0.52
  {
    eRot.set(0, -0.52, 0);
    qTemp.setFromEuler(eRot);
    vPos.set(-24, 0.35, -152);
    vScale.set(1, 1, 1);
    mSite.compose(vPos, qTemp, vScale);

    // Irrigated green aquaculture compound pad
    pushBox(buckets.lawn, 64.0, 0.12, 34.0, 0, 0.06, 0);
    pushBox(buckets.lawnLight, 60.0, 0.03, 30.0, 0, 0.125, 0);

    // 3 parallel aquaculture fish ponds with stone embankments, timber piers & aerator floats
    for (const px of [-17, 1, 19]) {
      pushBox(buckets.stone, 16.2, 0.24, 24.0, px, 0.22, 1.5);
      pushBox(buckets.water, 14.5, 0.06, 22.0, px, 0.34, 1.5);
      // Timber feeding pier extending over pond edge
      pushBox(buckets.timber, 2.0, 0.14, 5.2, px, 0.44, -7.8);
      pushBox(buckets.timber, 0.22, 0.7, 0.22, px - 0.85, 0.55, -5.4);
      pushBox(buckets.timber, 0.22, 0.7, 0.22, px + 0.85, 0.55, -5.4);
      // White paddlewheel aerator markers on water
      pushBox(buckets.fabric, 2.2, 0.22, 0.85, px - 2.6, 0.46, 3.2);
      pushBox(buckets.fabric, 2.2, 0.22, 0.85, px + 2.6, 0.46, -1.2);
    }

    // Compact stucco + terracotta feed/pump house on west end
    pushBox(buckets.stucco, 8.5, 3.2, 5.2, -25.0, 1.72, -11.5);
    pushBox(buckets.terracotta, 9.1, 0.42, 5.8, -25.0, 3.52, -11.5);
    pushBox(buckets.glass, 2.6, 1.4, 0.14, -25.0, 1.75, -8.85);

    // 6 lining palms & olive trees along compound banks
    pushTree(palmSrc.trunkGeo, palmSrc.crownGeo, buckets.palmTrunk, buckets.palmCrown, -29.2, 13.0, 0.76, 0.5);
    pushTree(palmSrc.trunkGeo, palmSrc.crownGeo, buckets.palmTrunk, buckets.palmCrown, -9.0, -13.5, 0.72, 1.8);
    pushTree(oliveSrc.trunkGeo, oliveSrc.crownGeo, buckets.oliveTrunk, buckets.oliveCrown, 10.0, -13.2, 0.82, 2.4);
    pushTree(palmSrc.trunkGeo, palmSrc.crownGeo, buckets.palmTrunk, buckets.palmCrown, 29.0, -12.5, 0.74, 3.1);
    pushTree(oliveSrc.trunkGeo, oliveSrc.crownGeo, buckets.oliveTrunk, buckets.oliveCrown, 29.2, 12.8, 0.78, 0.9);
    pushTree(palmSrc.trunkGeo, palmSrc.crownGeo, buckets.palmTrunk, buckets.palmCrown, -8.2, 14.5, 0.68, 4.2);
  }

  // 6. Cattle Farm on Agriculture Land 2 (Plane.001) — strictly inside 48m x 25m centered at [-112, 0.35, -119], rotY=0.06
  {
    eRot.set(0, 0.06, 0);
    qTemp.setFromEuler(eRot);
    vPos.set(-112, 0.35, -119);
    vScale.set(1, 1, 1);
    mSite.compose(vPos, qTemp, vScale);

    // Lush two-tone green pasture paddock
    pushBox(buckets.lawn, 46.5, 0.12, 23.5, 0, 0.06, 0);
    pushBox(buckets.lawnLight, 20.5, 0.03, 19.5, 11.2, 0.125, 0.6);

    // White wooden ranch paddock fencing dividing 2 grazing pens
    const pushFenceSpan = (x0: number, z0: number, x1: number, z1: number) => {
      const dx = x1 - x0;
      const dz = z1 - z0;
      const len = Math.hypot(dx, dz);
      const yaw = -Math.atan2(dz, dx);
      const steps = Math.max(1, Math.round(len / 5.5));
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        pushBox(buckets.ranchFence, 0.24, 1.15, 0.24, x0 + dx * t, 0.68, z0 + dz * t, 0, yaw);
      }
      const mx = (x0 + x1) * 0.5;
      const mz = (z0 + z1) * 0.5;
      pushBox(buckets.ranchFence, len, 0.12, 0.12, mx, 0.55, mz, 0, yaw);
      pushBox(buckets.ranchFence, len, 0.12, 0.12, mx, 0.98, mz, 0, yaw);
    };
    pushFenceSpan(-22.2, -10.8, 22.2, -10.8);
    pushFenceSpan(-22.2, 10.8, 22.2, 10.8);
    pushFenceSpan(-22.2, -10.8, -22.2, 10.8);
    pushFenceSpan(22.2, -10.8, 22.2, 10.8);
    pushFenceSpan(0.5, -10.8, 0.5, 10.8);

    // Long open-sided shaded cattle barn along back (lx = -9, lz = -7)
    pushBox(buckets.stone, 18.6, 0.16, 6.8, -9.0, 0.18, -7.0);
    for (const bx of [-17.6, -11.9, -6.1, -0.4]) {
      pushBox(buckets.timber, 0.28, 3.3, 0.28, bx, 1.85, -9.8);
      pushBox(buckets.timber, 0.28, 3.8, 0.28, bx, 2.1, -4.2);
    }
    pushBox(buckets.terracotta, 19.4, 0.26, 7.6, -9.0, 3.82, -7.0, 0.08);

    // Concrete feed trough & turquoise water trough
    pushBox(buckets.stone, 11.0, 0.62, 1.3, -9.0, 0.42, -1.6);
    pushBox(buckets.hay, 10.2, 0.22, 0.92, -9.0, 0.72, -1.6);
    pushBox(buckets.stone, 4.4, 0.68, 2.0, 8.2, 0.46, -7.2);
    pushBox(buckets.water, 3.8, 0.12, 1.45, 8.2, 0.76, -7.2);

    // Stacked golden hay bales
    const haySpots: Array<[number, number, number]> = [
      [15.8, 0.62, -7.2],
      [17.8, 0.62, -7.2],
      [19.8, 0.62, -7.2],
      [16.8, 1.56, -7.2],
      [18.8, 1.56, -7.2],
      [17.8, 2.5, -7.2],
    ];
    for (const [hx, hy, hz] of haySpots) {
      pushBox(buckets.hay, 1.85, 0.92, 1.25, hx, hy, hz, 0, 0.08);
    }

    // 10 stylized low-poly grazing cattle spread across both pasture pens
    const cattleSpots: Array<{ x: number; z: number; yaw: number; dark: boolean }> = [
      { x: -16.5, z: 3.4, yaw: 0.4, dark: false },
      { x: -12.0, z: 6.8, yaw: -0.9, dark: true },
      { x: -7.5, z: 3.8, yaw: 1.7, dark: false },
      { x: -3.6, z: 6.4, yaw: -0.3, dark: true },
      { x: -15.2, z: 7.8, yaw: 2.3, dark: true },
      { x: 5.5, z: 1.8, yaw: 0.7, dark: false },
      { x: 10.2, z: 5.4, yaw: -1.3, dark: true },
      { x: 15.0, z: 2.2, yaw: 2.1, dark: false },
      { x: 18.6, z: 6.8, yaw: -0.6, dark: true },
      { x: 8.6, z: 8.0, yaw: 0.2, dark: false },
    ];
    for (const cow of cattleSpots) {
      const target = cow.dark ? buckets.cattleDark : buckets.stucco;
      const cs = Math.cos(cow.yaw);
      const sn = Math.sin(cow.yaw);
      pushBox(target, 1.9, 1.05, 0.92, cow.x, 0.85, cow.z, 0, cow.yaw);
      pushBox(target, 0.68, 0.62, 0.6, cow.x + 1.05 * cs, 1.15, cow.z - 1.05 * sn, 0, cow.yaw);
    }

    // 4 olive shade trees along pasture corners
    pushTree(oliveSrc.trunkGeo, oliveSrc.crownGeo, buckets.oliveTrunk, buckets.oliveCrown, -20.2, 8.8, 0.72, 0.8);
    pushTree(oliveSrc.trunkGeo, oliveSrc.crownGeo, buckets.oliveTrunk, buckets.oliveCrown, 20.4, 8.6, 0.76, 2.2);
    pushTree(oliveSrc.trunkGeo, oliveSrc.crownGeo, buckets.oliveTrunk, buckets.oliveCrown, 2.6, -8.8, 0.7, 1.4);
    pushTree(oliveSrc.trunkGeo, oliveSrc.crownGeo, buckets.oliveTrunk, buckets.oliveCrown, -20.0, -2.5, 0.68, 3.6);
  }

  palmSrc.trunkGeo.dispose();
  palmSrc.crownGeo.dispose();
  oliveSrc.trunkGeo.dispose();
  oliveSrc.crownGeo.dispose();

  return {
    geometries: {
      lawn: mergeList(buckets.lawn),
      lawnLight: mergeList(buckets.lawnLight),
      stone: mergeList(buckets.stone),
      poolDeck: mergeList(buckets.poolDeck),
      water: mergeList(buckets.water),
      stucco: mergeList(buckets.stucco),
      terracotta: mergeList(buckets.terracotta),
      glass: mergeList(buckets.glass),
      timber: mergeList(buckets.timber),
      fabric: mergeList(buckets.fabric),
      lounger: mergeList(buckets.lounger),
      palmTrunk: mergeList(buckets.palmTrunk),
      palmCrown: mergeList(buckets.palmCrown),
      oliveTrunk: mergeList(buckets.oliveTrunk),
      oliveCrown: mergeList(buckets.oliveCrown),
      hay: mergeList(buckets.hay),
      cattleDark: mergeList(buckets.cattleDark),
      ranchFence: mergeList(buckets.ranchFence),
    },
    materials: {
      lawn: new THREE.MeshStandardMaterial({ color: '#5d8d3b', roughness: 0.94, metalness: 0 }),
      lawnLight: new THREE.MeshStandardMaterial({ color: '#6c9b46', roughness: 0.94, metalness: 0 }),
      stone: new THREE.MeshStandardMaterial({ color: '#dfd3bd', roughness: 0.88, metalness: 0.02 }),
      poolDeck: new THREE.MeshStandardMaterial({ color: '#EAE0CC', roughness: 0.82, metalness: 0.02 }),
      water: new THREE.MeshStandardMaterial({
        color: '#29C4C8',
        roughness: 0.15,
        metalness: 0.1,
        envMapIntensity: 0.8,
      }),
      stucco: new THREE.MeshStandardMaterial({ color: '#EFE4D0', roughness: 0.86, metalness: 0.02 }),
      terracotta: new THREE.MeshStandardMaterial({ color: '#A87B56', roughness: 0.84, metalness: 0.02 }),
      glass: new THREE.MeshStandardMaterial({
        color: '#294652',
        roughness: 0.18,
        metalness: 0.45,
        envMapIntensity: 0.9,
      }),
      timber: new THREE.MeshStandardMaterial({ color: '#8B6443', roughness: 0.86, metalness: 0.02 }),
      fabric: new THREE.MeshStandardMaterial({ color: '#F4EBDC', roughness: 0.9, metalness: 0 }),
      lounger: new THREE.MeshStandardMaterial({ color: '#F6F2E9', roughness: 0.72, metalness: 0.04 }),
      palmTrunk: new THREE.MeshStandardMaterial({ color: '#85684A', roughness: 0.94, metalness: 0.01 }),
      palmCrown: new THREE.MeshStandardMaterial({
        color: '#4F7B32',
        roughness: 0.82,
        metalness: 0.02,
        side: THREE.DoubleSide,
      }),
      oliveTrunk: new THREE.MeshStandardMaterial({ color: '#69513B', roughness: 0.94, metalness: 0.01 }),
      oliveCrown: new THREE.MeshStandardMaterial({ color: '#5E7C41', roughness: 0.88, metalness: 0.01 }),
      hay: new THREE.MeshStandardMaterial({ color: '#d8b25a', roughness: 0.95, metalness: 0 }),
      cattleDark: new THREE.MeshStandardMaterial({ color: '#4a3525', roughness: 0.9, metalness: 0 }),
      ranchFence: new THREE.MeshStandardMaterial({ color: '#f1ece0', roughness: 0.8, metalness: 0.02 }),
    },
  };
}

/**
 * Renders the semi-circle gated Al Jannat Village society (enclosing Al Jannat Village,
 * Olive Farmhouse, curved boundary wall, entrance gate, and 10 society houses) merged
 * into ~15 draw calls total for smooth mobile performance.
 */
export const NearbyFarmhouses = memo(function NearbyFarmhouses() {
  const assets = useMemo(() => buildMergedFarmhouses(), []);

  useEffect(() => {
    return () => {
      Object.values(assets.geometries).forEach((g) => g?.dispose());
      Object.values(assets.materials).forEach((m) => m.dispose());
    };
  }, [assets]);

  const { geometries: g, materials: m } = assets;

  return (
    <group name="NearbyFarmhouses">
      {g.lawn && <mesh geometry={g.lawn} material={m.lawn} receiveShadow raycast={noopRaycast} />}
      {g.lawnLight && <mesh geometry={g.lawnLight} material={m.lawnLight} receiveShadow raycast={noopRaycast} />}
      {g.stone && <mesh geometry={g.stone} material={m.stone} receiveShadow raycast={noopRaycast} />}
      {g.poolDeck && <mesh geometry={g.poolDeck} material={m.poolDeck} receiveShadow raycast={noopRaycast} />}
      {g.water && <mesh geometry={g.water} material={m.water} receiveShadow raycast={noopRaycast} />}
      {g.stucco && <mesh geometry={g.stucco} material={m.stucco} castShadow receiveShadow raycast={noopRaycast} />}
      {g.terracotta && <mesh geometry={g.terracotta} material={m.terracotta} castShadow receiveShadow raycast={noopRaycast} />}
      {g.glass && <mesh geometry={g.glass} material={m.glass} raycast={noopRaycast} />}
      {g.timber && <mesh geometry={g.timber} material={m.timber} castShadow raycast={noopRaycast} />}
      {g.fabric && <mesh geometry={g.fabric} material={m.fabric} castShadow receiveShadow raycast={noopRaycast} />}
      {g.lounger && <mesh geometry={g.lounger} material={m.lounger} raycast={noopRaycast} />}
      {g.palmTrunk && <mesh geometry={g.palmTrunk} material={m.palmTrunk} castShadow receiveShadow raycast={noopRaycast} />}
      {g.palmCrown && <mesh geometry={g.palmCrown} material={m.palmCrown} castShadow receiveShadow raycast={noopRaycast} />}
      {g.oliveTrunk && <mesh geometry={g.oliveTrunk} material={m.oliveTrunk} castShadow receiveShadow raycast={noopRaycast} />}
      {g.oliveCrown && <mesh geometry={g.oliveCrown} material={m.oliveCrown} castShadow receiveShadow raycast={noopRaycast} />}
      {g.hay && <mesh geometry={g.hay} material={m.hay} receiveShadow raycast={noopRaycast} />}
      {g.cattleDark && <mesh geometry={g.cattleDark} material={m.cattleDark} castShadow receiveShadow raycast={noopRaycast} />}
      {g.ranchFence && <mesh geometry={g.ranchFence} material={m.ranchFence} receiveShadow raycast={noopRaycast} />}
    </group>
  );
});
