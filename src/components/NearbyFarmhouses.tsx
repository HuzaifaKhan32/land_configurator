'use client';

import { memo, useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  SOCIETY_DEPTH_V,
  SOCIETY_MAX_U,
  SOCIETY_MIN_U,
  SOCIETY_ORIGIN,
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
    position: [7.9, 0.16, -294.6],
    rotationY: SOCIETY_YAW,
    poolSize: [3.8, 2.0],
    palmCoords: [
      [-5.0, -4.9, 0.36],
      [-5.3, -1.1, 0.34],
      [5.0, -4.8, 0.35],
      [5.2, 3.8, 0.35],
      [-4.9, 4.8, 0.32],
    ],
    oliveCoords: [
      [-2.8, 4.4, 0.38],
      [4.8, -0.7, 0.36],
    ],
  },
  {
    id: 'olive',
    position: [15.3, 0.14, -327.4],
    rotationY: SOCIETY_YAW,
    poolSize: [3.6, 1.9],
    palmCoords: [
      [-5.0, -5.0, 0.35],
      [5.0, -4.8, 0.34],
    ],
    oliveCoords: [
      [-4.9, -1.8, 0.38],
      [-4.8, 1.8, 0.37],
      [-4.6, 4.6, 0.39],
      [-1.5, 4.9, 0.36],
      [4.9, -2.0, 0.38],
      [5.0, 1.4, 0.37],
      [4.6, 4.5, 0.38],
    ],
  },
];

// 13 collision-free tiny luxury farmhouses inside the compact 72m x 58m box society (u in [-36..36], v in [0..58])
const SOCIETY_FARMHOUSES: Array<{
  u: number;
  v: number;
  hw: number;
  hd: number;
  faceYaw: number;
  variant: number;
}> = [
  // 3 South-row tiny farmhouses (v = 9.2)
  { u: -29.8, v: 9.2,  hw: 4.6, hd: 5.5, faceYaw: Math.PI,        variant: 0 },
  { u: 13.0,  v: 9.2,  hw: 6.2, hd: 5.5, faceYaw: Math.PI,        variant: 1 },
  { u: 30.2,  v: 9.2,  hw: 4.2, hd: 5.5, faceYaw: Math.PI,        variant: 0 },
  // 1 West-outer mid farmhouse (hd along u, hw along v)
  { u: -30.5, v: 29.4, hw: 6.2, hd: 4.0, faceYaw: -Math.PI * 0.5, variant: 1 },
  // 4 West-inner mid tiny farmhouses
  { u: -15.5, v: 22.2, hw: 4.8, hd: 4.2, faceYaw: Math.PI,        variant: 0 },
  { u: -5.6,  v: 22.2, hw: 4.2, hd: 4.2, faceYaw: Math.PI,        variant: 1 },
  { u: -15.5, v: 34.4, hw: 4.8, hd: 3.1, faceYaw: 0,              variant: 1 },
  { u: -5.6,  v: 34.4, hw: 4.2, hd: 3.1, faceYaw: 0,              variant: 0 },
  // 1 East-outer mid farmhouse (hd along u, hw along v)
  { u: 30.5,  v: 29.4, hw: 6.2, hd: 4.0, faceYaw: Math.PI * 0.5,  variant: 0 },
  // 4 North-row compact farmhouses (v = 47.4)
  { u: -30.5, v: 47.4, hw: 4.2, hd: 4.5, faceYaw: 0,              variant: 0 },
  { u: -11.6, v: 47.4, hw: 7.5, hd: 4.5, faceYaw: 0,              variant: 1 },
  { u: 11.6,  v: 47.4, hw: 7.5, hd: 4.5, faceYaw: 0,              variant: 0 },
  { u: 30.5,  v: 47.4, hw: 4.2, hd: 4.5, faceYaw: 0,              variant: 1 },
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

  // 1. Al Jannat Village & Olive Farmhouse centerpiece oasis compounds (compact 14m x 14m)
  for (const site of FARMHOUSE_SITES) {
    eRot.set(0, site.rotationY, 0);
    qTemp.setFromEuler(eRot);
    vPos.set(site.position[0], site.position[1], site.position[2]);
    vScale.set(1, 1, 1);
    mSite.compose(vPos, qTemp, vScale);

    const [pw, pd] = site.poolSize;
    const deckW = pw + 1.5;
    const deckD = pd + 1.3;

    pushBox(buckets.lawn, 13.8, 0.12, 13.8, 0, 0.06, 0);
    pushBox(buckets.lawnLight, 5.4, 0.04, 4.4, -2.2, 0.13, 2.6);
    pushBox(buckets.stone, 2.7, 0.05, 3.5, 0, 0.14, 5.15);
    pushBox(buckets.stone, 7.0, 0.05, 1.25, 0, 0.14, 0.8);

    pushBox(buckets.terracotta, 14.0, 0.7, 0.28, 0, 0.35, -6.86);
    pushBox(buckets.terracotta, 0.28, 0.7, 13.8, -6.86, 0.35, 0);
    pushBox(buckets.terracotta, 0.28, 0.7, 13.8, 6.86, 0.35, 0);
    pushBox(buckets.terracotta, 5.5, 0.7, 0.28, -4.15, 0.35, 6.86);
    pushBox(buckets.terracotta, 5.5, 0.7, 0.28, 4.15, 0.35, 6.86);

    pushBox(buckets.stucco, 6.8, 2.2, 3.8, 0, 1.2, -3.1);
    pushBox(buckets.terracotta, 7.1, 0.28, 4.1, 0, 2.44, -3.1);
    pushBox(buckets.terracotta, 2.0, 2.65, 1.9, -2.1, 1.42, -2.05);
    pushBox(buckets.glass, 3.6, 1.25, 0.1, 0.77, 0.95, -1.18);
    pushBox(buckets.glass, 1.25, 0.7, 0.1, -2.1, 1.85, -1.08);

    pushBox(buckets.stucco, 4.5, 0.18, 1.4, 0.77, 1.72, -0.55);
    for (const cx of [-1.2, 0.77, 2.74]) {
      pushBox(buckets.terracotta, 0.18, 1.6, 0.18, cx, 0.92, 0.05);
    }

    for (const px of [-1.4, 1.4]) {
      for (const pz of [-0.85, 0.85]) {
        pushBox(buckets.timber, 0.12, 1.15, 0.12, 0.95 + px, 3.12, -3.2 + pz);
      }
    }
    for (const pz of [-0.85, -0.28, 0.28, 0.85]) {
      pushBox(buckets.timber, 3.2, 0.1, 0.14, 0.95, 3.72, -3.2 + pz);
    }

    pushBox(buckets.poolDeck, deckW, 0.12, deckD, 1.4, 0.18, 2.1);
    pushBox(buckets.water, pw, 0.04, pd, 1.4, 0.25, 2.1);
    for (const lx of [-0.68, 0.68]) {
      pushBox(buckets.lounger, 0.42, 0.12, 0.9, 1.4 + lx, 0.3, 2.1 + pd * 0.5 + 0.38);
      pushBox(buckets.lounger, 0.4, 0.1, 0.34, 1.4 + lx, 0.38, 2.1 + pd * 0.5 + 0.68, -0.45);
    }

    pushBox(buckets.poolDeck, 2.4, 0.12, 2.4, -3.2, 0.18, 2.1);
    for (const px of [-0.95, 0.95]) {
      for (const pz of [-0.95, 0.95]) {
        pushBox(buckets.timber, 0.12, 1.35, 0.12, -3.2 + px, 0.9, 2.1 + pz);
      }
    }
    pushBox(buckets.fabric, 2.2, 0.1, 2.2, -3.2, 1.62, 2.1);

    site.palmCoords.forEach(([tx, tz, sc], idx) => {
      pushTree(palmSrc.trunkGeo, palmSrc.crownGeo, buckets.palmTrunk, buckets.palmCrown, tx, tz, sc, idx * 1.45);
    });
    site.oliveCoords.forEach(([tx, tz, sc], idx) => {
      pushTree(oliveSrc.trunkGeo, oliveSrc.crownGeo, buckets.oliveTrunk, buckets.oliveCrown, tx, tz, sc, idx * 1.9);
    });
  }

  // 2. Compact Rectangular Box Al Jannat Village Society (72m x 58m), Gate Arch & 13 Tiny Farmhouses
  //    Society local coords: +X = u (along SOCIETY_T), -Z = v (along SOCIETY_N)
  eRot.set(0, SOCIETY_YAW, 0);
  qTemp.setFromEuler(eRot);
  vPos.set(SOCIETY_ORIGIN[0], 0, SOCIETY_ORIGIN[1]);
  vScale.set(1, 1, 1);
  mSite.compose(vPos, qTemp, vScale);

  const wallH = 1.9;
  const wallT = 0.48;
  const pushWallSpan = (u0: number, v0: number, u1: number, v1: number, height = wallH) => {
    const du = u1 - u0;
    const dv = v1 - v0;
    const len = Math.hypot(du, dv);
    if (len < 0.2) return;
    const midU = (u0 + u1) * 0.5;
    const midV = (v0 + v1) * 0.5;
    const ry = Math.atan2(dv, du);
    pushBox(buckets.stucco, len + 0.12, height, wallT, midU, height * 0.5, -midV, 0, ry);
    pushBox(buckets.terracotta, len + 0.2, 0.2, wallT + 0.16, midU, height + 0.1, -midV, 0, ry);
  };

  const pushPillar = (u: number, v: number, h = 2.35) => {
    pushBox(buckets.terracotta, 0.82, h, 0.82, u, h * 0.5, -v);
    pushBox(buckets.stucco, 0.98, 0.2, 0.98, u, h + 0.1, -v);
  };

  // Front frontage wall along v = 0 split at u = [-2.0..6.0] for the 8m entrance gate centered at u = 2.0
  pushWallSpan(SOCIETY_MIN_U, 0, -2.0, 0);
  pushWallSpan(6.0, 0, SOCIETY_MAX_U, 0);
  // Back wall along v = 58
  pushWallSpan(SOCIETY_MIN_U, SOCIETY_DEPTH_V, SOCIETY_MAX_U, SOCIETY_DEPTH_V);
  // West & East walls
  pushWallSpan(SOCIETY_MIN_U, 0, SOCIETY_MIN_U, SOCIETY_DEPTH_V);
  pushWallSpan(SOCIETY_MAX_U, 0, SOCIETY_MAX_U, SOCIETY_DEPTH_V);

  // Evenly spaced terracotta pillars along all 4 perimeter walls & 4 corners
  for (const pu of [-36, -18, 18, 36]) {
    pushPillar(pu, 0);
  }
  for (const pu of [-36, -18, 0, 18, 36]) {
    pushPillar(pu, SOCIETY_DEPTH_V);
  }
  for (const pv of [20, 40]) {
    pushPillar(SOCIETY_MIN_U, pv);
    pushPillar(SOCIETY_MAX_U, pv);
  }

  // Compact Grand Entrance Gate Arch at u = 2.0, v = 0
  pushBox(buckets.terracotta, 1.4, 4.4, 1.4, -2.0, 2.2, 0);
  pushBox(buckets.terracotta, 1.4, 4.4, 1.4, 6.0, 2.2, 0);
  pushBox(buckets.stucco, 9.8, 1.05, 1.3, 2.0, 4.15, 0);
  pushBox(buckets.terracotta, 10.3, 0.24, 1.65, 2.0, 4.78, 0);
  // Guard room flanking gate
  pushBox(buckets.stucco, 2.6, 2.0, 2.2, -3.6, 1.0, -1.5);
  pushBox(buckets.terracotta, 2.85, 0.2, 2.45, -3.6, 2.1, -1.5);

  // Slim back park strip & side accent trees
  const boxWidth = SOCIETY_MAX_U - SOCIETY_MIN_U;
  pushBox(buckets.lawn, boxWidth - 2.0, 0.05, 1.6, 0, 0.04, -56.9);
  for (let i = 0; i < 5; i++) {
    const gu = -28 + i * 14;
    if (i % 2 === 0) {
      pushTree(palmSrc.trunkGeo, palmSrc.crownGeo, buckets.palmTrunk, buckets.palmCrown, gu, -56.9, 0.34, i * 1.2);
    } else {
      pushTree(oliveSrc.trunkGeo, oliveSrc.crownGeo, buckets.oliveTrunk, buckets.oliveCrown, gu, -56.9, 0.38, i * 1.7);
    }
  }
  pushTree(oliveSrc.trunkGeo, oliveSrc.crownGeo, buckets.oliveTrunk, buckets.oliveCrown, -34.6, -29, 0.34, 0.8);
  pushTree(palmSrc.trunkGeo, palmSrc.crownGeo, buckets.palmTrunk, buckets.palmCrown, 34.6, -29, 0.34, 2.1);

  // 13 Tiny Luxury Farmhouse Compounds (miniature Al Jannat Village / Olive Farmhouse style)
  for (let idx = 0; idx < SOCIETY_FARMHOUSES.length; idx++) {
    const fh = SOCIETY_FARMHOUSES[idx];
    const wxz = societyToWorld(fh.u, fh.v);
    eRot.set(0, SOCIETY_YAW + fh.faceYaw, 0);
    qTemp.setFromEuler(eRot);
    vPos.set(wxz[0], 0.14, wxz[1]);
    vScale.set(1, 1, 1);
    mSite.compose(vPos, qTemp, vScale);

    const lotW = fh.hw * 1.86;
    const lotD = fh.hd * 1.86;
    const halfW = lotW * 0.5;
    const halfD = lotD * 0.5;
    const vSide = fh.variant === 0 ? 1 : -1;

    // Irrigated green lawn & stone entrance path
    pushBox(buckets.lawn, lotW, 0.1, lotD, 0, 0.05, 0);
    pushBox(buckets.stone, 1.5, 0.04, lotD * 0.24, 0, 0.12, halfD - lotD * 0.13);

    // Low terracotta compound perimeter wall with front entrance gap
    pushBox(buckets.terracotta, lotW + 0.1, 0.48, 0.2, 0, 0.24, -halfD + 0.1);
    pushBox(buckets.terracotta, 0.2, 0.48, lotD, -halfW + 0.1, 0.24, 0);
    pushBox(buckets.terracotta, 0.2, 0.48, lotD, halfW - 0.1, 0.24, 0);
    const frontSegW = Math.max(1.2, (lotW - 2.2) * 0.5);
    pushBox(buckets.terracotta, frontSegW, 0.48, 0.2, -halfW + frontSegW * 0.5, 0.24, halfD - 0.1);
    pushBox(buckets.terracotta, frontSegW, 0.48, 0.2, halfW - frontSegW * 0.5, 0.24, halfD - 0.1);

    // Tiny modern stucco villa + terracotta parapet roof & dark glass window band
    const villaW = lotW * 0.56;
    const villaD = lotD * 0.34;
    const villaH = fh.variant === 0 ? 1.8 : 1.65;
    const villaZ = -lotD * 0.22;
    pushBox(buckets.stucco, villaW, villaH, villaD, 0, villaH * 0.5 + 0.1, villaZ);
    pushBox(buckets.terracotta, villaW + 0.22, 0.22, villaD + 0.22, 0, villaH + 0.21, villaZ);
    pushBox(buckets.terracotta, villaW * 0.28, villaH + 0.4, villaD * 0.52, -villaW * 0.34 * vSide, (villaH + 0.4) * 0.5 + 0.1, villaZ + villaD * 0.22);
    pushBox(buckets.glass, villaW * 0.48, 0.9, 0.08, villaW * 0.14 * vSide, 0.85, villaZ + villaD * 0.5 + 0.03);

    // Turquoise mini swimming pool + stone deck
    const poolW = lotW * 0.3;
    const poolD = lotD * 0.2;
    const poolX = lotW * 0.15 * vSide;
    const poolZ = lotD * 0.18;
    pushBox(buckets.poolDeck, poolW + 0.75, 0.1, poolD + 0.65, poolX, 0.15, poolZ);
    pushBox(buckets.water, poolW, 0.04, poolD, poolX, 0.21, poolZ);

    // Tiny shaded timber pergola opposite the pool
    const cabX = -lotW * 0.22 * vSide;
    const cabSize = Math.min(1.5, lotD * 0.22);
    pushBox(buckets.poolDeck, cabSize + 0.25, 0.1, cabSize + 0.25, cabX, 0.15, poolZ);
    pushBox(buckets.fabric, cabSize, 0.08, cabSize, cabX, 1.25, poolZ);
    pushBox(buckets.timber, 0.1, 1.12, 0.1, cabX - cabSize * 0.4, 0.66, poolZ - cabSize * 0.4);
    pushBox(buckets.timber, 0.1, 1.12, 0.1, cabX + cabSize * 0.4, 0.66, poolZ + cabSize * 0.4);

    // 1 small corner palm, plus alternating olive on wider lots
    pushTree(palmSrc.trunkGeo, palmSrc.crownGeo, buckets.palmTrunk, buckets.palmCrown, -halfW + 1.0, -halfD + 1.0, 0.26, idx * 1.1);
    if (lotW >= 11 && idx % 2 === 0) {
      pushTree(oliveSrc.trunkGeo, oliveSrc.crownGeo, buckets.oliveTrunk, buckets.oliveCrown, halfW - 1.0, halfD - 1.1, 0.28, idx * 1.7);
    }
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
    },
  };
}

/**
 * Renders the compact 72m x 58m gated Al Jannat Village box society (enclosing
 * Al Jannat Village, Olive Farmhouse, perimeter boundary wall, entrance gate, and
 * 13 tiny farmhouses) merged into minimal draw calls for smooth mobile performance.
 */
export const NearbyFarmhouses = memo(function NearbyFarmhouses({
  isMobile = false,
}: {
  isMobile?: boolean;
}) {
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
      {g.lawn && <mesh geometry={g.lawn} material={m.lawn} receiveShadow={!isMobile} raycast={noopRaycast} />}
      {g.lawnLight && <mesh geometry={g.lawnLight} material={m.lawnLight} receiveShadow={!isMobile} raycast={noopRaycast} />}
      {g.stone && <mesh geometry={g.stone} material={m.stone} receiveShadow={!isMobile} raycast={noopRaycast} />}
      {g.poolDeck && <mesh geometry={g.poolDeck} material={m.poolDeck} receiveShadow={!isMobile} raycast={noopRaycast} />}
      {g.water && <mesh geometry={g.water} material={m.water} receiveShadow={!isMobile} raycast={noopRaycast} />}
      {g.stucco && <mesh geometry={g.stucco} material={m.stucco} castShadow={!isMobile} receiveShadow={!isMobile} raycast={noopRaycast} />}
      {g.terracotta && <mesh geometry={g.terracotta} material={m.terracotta} castShadow={!isMobile} receiveShadow={!isMobile} raycast={noopRaycast} />}
      {g.glass && <mesh geometry={g.glass} material={m.glass} raycast={noopRaycast} />}
      {g.timber && <mesh geometry={g.timber} material={m.timber} castShadow={!isMobile} raycast={noopRaycast} />}
      {g.fabric && <mesh geometry={g.fabric} material={m.fabric} castShadow={!isMobile} receiveShadow={!isMobile} raycast={noopRaycast} />}
      {g.lounger && <mesh geometry={g.lounger} material={m.lounger} raycast={noopRaycast} />}
      {g.palmTrunk && <mesh geometry={g.palmTrunk} material={m.palmTrunk} castShadow={!isMobile} receiveShadow={!isMobile} raycast={noopRaycast} />}
      {g.palmCrown && <mesh geometry={g.palmCrown} material={m.palmCrown} castShadow={!isMobile} receiveShadow={!isMobile} raycast={noopRaycast} />}
      {g.oliveTrunk && <mesh geometry={g.oliveTrunk} material={m.oliveTrunk} castShadow={!isMobile} receiveShadow={!isMobile} raycast={noopRaycast} />}
      {g.oliveCrown && <mesh geometry={g.oliveCrown} material={m.oliveCrown} castShadow={!isMobile} receiveShadow={!isMobile} raycast={noopRaycast} />}
    </group>
  );
});
