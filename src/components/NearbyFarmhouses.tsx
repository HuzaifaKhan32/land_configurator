'use client';

import { memo, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  AL_JANNAT_VILLAGE_BOUNDARY_UV,
  AL_JANNAT_VILLAGE_FARMHOUSES,
  SOCIETY_ORIGIN,
  SOCIETY_T,
  societyToWorld,
} from '@/data/nearbyProjects';
import {
  createDatePalmGeometries,
  createOliveTreeGeometries,
} from '@/lib/foliageGeometries';
import type { SceneAnimUniforms } from '@/lib/alphaFoliage';

const noopRaycast = () => null;
const SOCIETY_YAW = Math.atan2(-SOCIETY_T[1], SOCIETY_T[0]);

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

function buildMergedFarmhouses(isMobile: boolean) {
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

  // 1. Exact Multi-Vertex Polygon Boundary Wall, Pillars, Grand Entrance Gate & Guard Room
  //    Society local coords: +X = u (along SOCIETY_T), -Z = v (along SOCIETY_N)
  eRot.set(0, SOCIETY_YAW, 0);
  qTemp.setFromEuler(eRot);
  vPos.set(SOCIETY_ORIGIN[0], 0, SOCIETY_ORIGIN[1]);
  vScale.set(1, 1, 1);
  mSite.compose(vPos, qTemp, vScale);

  const wallH = 2.15;
  const wallT = 0.56;

  const pushWallSpan = (u0: number, v0: number, u1: number, v1: number, height = wallH) => {
    const du = u1 - u0;
    const dv = v1 - v0;
    const len = Math.hypot(du, dv);
    if (len < 0.2) return;
    const midU = (u0 + u1) * 0.5;
    const midV = (v0 + v1) * 0.5;
    const ry = Math.atan2(dv, du);
    pushBox(buckets.stucco, len + 0.16, height, wallT, midU, height * 0.5, -midV, 0, ry);
    pushBox(buckets.terracotta, len + 0.26, 0.24, wallT + 0.2, midU, height + 0.12, -midV, 0, ry);
  };

  const pushPillar = (u: number, v: number, h = 2.7) => {
    pushBox(buckets.terracotta, 0.96, h, 0.96, u, h * 0.5, -v);
    pushBox(buckets.stucco, 1.16, 0.24, 1.16, u, h + 0.12, -v);
  };

  const polyUV = AL_JANNAT_VILLAGE_BOUNDARY_UV;
  for (let i = 0; i < polyUV.length; i++) {
    const [u0, v0] = polyUV[i];
    const [u1, v1] = polyUV[(i + 1) % polyUV.length];

    // Split the front edge (v = 0) cleanly for the 9m Grand Entrance Gate centered at u = 0
    if (i === 0 && v0 === 0 && v1 === 0) {
      pushWallSpan(u0, 0, -4.5, 0);
      pushWallSpan(4.5, 0, u1, 0);
    } else {
      pushWallSpan(u0, v0, u1, v1);
    }

    // Corner pillar + evenly spaced interval pillars every ~24m
    pushPillar(u0, v0);
    const segLen = Math.hypot(u1 - u0, v1 - v0);
    const divisions = Math.max(1, Math.round(segLen / 24));
    for (let s = 1; s < divisions; s++) {
      const t = s / divisions;
      const pu = u0 + (u1 - u0) * t;
      const pv = v0 + (v1 - v0) * t;
      if (i === 0 && Math.abs(pu) < 6.5) continue;
      pushPillar(pu, pv, 2.55);
    }
  }

  // Grand Entrance Gate Arch centered at u = 0, v = 0
  pushBox(buckets.terracotta, 1.65, 5.2, 1.65, -4.5, 2.6, 0);
  pushBox(buckets.terracotta, 1.65, 5.2, 1.65, 4.5, 2.6, 0);
  pushBox(buckets.stucco, 11.4, 1.25, 1.5, 0, 4.85, 0);
  pushBox(buckets.terracotta, 12.0, 0.28, 1.85, 0, 5.6, 0);
  // Step 10: Warm glowing entrance gate lantern glass boxes
  pushBox(buckets.glass, 0.68, 0.72, 0.68, -4.5, 5.56, 0);
  pushBox(buckets.glass, 0.68, 0.72, 0.68, 4.5, 5.56, 0);
  // Guard room flanking gate
  pushBox(buckets.stucco, 3.2, 2.35, 2.6, -6.5, 1.18, -1.8);
  pushBox(buckets.terracotta, 3.5, 0.22, 2.9, -6.5, 2.46, -1.8);

  // Subtle green belt accent trees along the perimeter
  const edgeTreeUVs: Array<[number, number, 'palm' | 'olive', number]> = [
    [-68, 10, 'palm', 0.34],
    [72, 10, 'palm', 0.34],
    [78, 52, 'olive', 0.38],
    [66, 104, 'palm', 0.35],
    [48, 134, 'olive', 0.39],
    [-4, 134, 'palm', 0.36],
    [-54, 132, 'olive', 0.38],
    [-74, 82, 'palm', 0.35],
  ];
  edgeTreeUVs.forEach(([tu, tv, kind, sc], idx) => {
    if (kind === 'palm') {
      pushTree(palmSrc.trunkGeo, palmSrc.crownGeo, buckets.palmTrunk, buckets.palmCrown, tu, -tv, sc, idx * 1.35);
    } else {
      pushTree(oliveSrc.trunkGeo, oliveSrc.crownGeo, buckets.oliveTrunk, buckets.oliveCrown, tu, -tv, sc, idx * 1.85);
    }
  });

  // 2. All 22 Luxury Farmhouse Compounds inside Al Jannat Village
  for (let idx = 0; idx < AL_JANNAT_VILLAGE_FARMHOUSES.length; idx++) {
    const fh = AL_JANNAT_VILLAGE_FARMHOUSES[idx];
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

    // Irrigated green lawn, bright patch & stone entrance walkway
    pushBox(buckets.lawn, lotW, 0.1, lotD, 0, 0.05, 0);
    if (fh.isFeatured) {
      pushBox(buckets.lawnLight, lotW * 0.42, 0.04, lotD * 0.34, -lotW * 0.18 * vSide, 0.12, lotD * 0.18);
    }
    pushBox(buckets.stone, 1.8, 0.05, lotD * 0.25, 0, 0.12, halfD - lotD * 0.13);

    // Low terracotta compound perimeter wall with front entrance gap
    pushBox(buckets.terracotta, lotW + 0.12, 0.56, 0.24, 0, 0.28, -halfD + 0.12);
    pushBox(buckets.terracotta, 0.24, 0.56, lotD, -halfW + 0.12, 0.28, 0);
    pushBox(buckets.terracotta, 0.24, 0.56, lotD, halfW - 0.12, 0.28, 0);
    const frontSegW = Math.max(1.2, (lotW - 2.6) * 0.5);
    pushBox(buckets.terracotta, frontSegW, 0.56, 0.24, -halfW + frontSegW * 0.5, 0.28, halfD - 0.12);
    pushBox(buckets.terracotta, frontSegW, 0.56, 0.24, halfW - frontSegW * 0.5, 0.28, halfD - 0.12);

    // Modern stucco villa + terracotta parapet roof, accent tower & reflective glass band
    const villaW = lotW * (fh.isFeatured ? 0.58 : 0.54);
    const villaD = lotD * 0.34;
    const villaH = fh.isFeatured ? 2.25 : fh.variant === 0 ? 1.95 : 1.75;
    const villaZ = -lotD * 0.22;
    pushBox(buckets.stucco, villaW, villaH, villaD, 0, villaH * 0.5 + 0.1, villaZ);
    pushBox(buckets.terracotta, villaW + 0.24, 0.24, villaD + 0.24, 0, villaH + 0.22, villaZ);
    pushBox(
      buckets.terracotta,
      villaW * 0.28,
      villaH + 0.48,
      villaD * 0.54,
      -villaW * 0.34 * vSide,
      (villaH + 0.48) * 0.5 + 0.1,
      villaZ + villaD * 0.22
    );
    pushBox(
      buckets.glass,
      villaW * 0.5,
      1.0,
      0.1,
      villaW * 0.14 * vSide,
      0.92,
      villaZ + villaD * 0.5 + 0.04
    );

    // Turquoise swimming pool + stone deck
    if (fh.hasPool) {
      const poolW = Math.min(4.8, lotW * 0.3);
      const poolD = Math.min(2.6, lotD * 0.2);
      const poolX = lotW * 0.16 * vSide;
      const poolZ = lotD * 0.18;
      pushBox(buckets.poolDeck, poolW + 1.0, 0.1, poolD + 0.85, poolX, 0.15, poolZ);
      pushBox(buckets.water, poolW, 0.04, poolD, poolX, 0.21, poolZ);

      if (fh.isFeatured) {
        for (const lx of [-0.85, 0.85]) {
          pushBox(buckets.lounger, 0.46, 0.12, 0.95, poolX + lx, 0.28, poolZ + poolD * 0.5 + 0.42);
          pushBox(buckets.lounger, 0.44, 0.1, 0.36, poolX + lx, 0.36, poolZ + poolD * 0.5 + 0.72, -0.45);
        }
      }
    }

    // Shaded timber pergola opposite the pool
    const cabX = -lotW * 0.22 * vSide;
    const cabSize = Math.min(2.2, lotD * 0.22);
    const cabZ = lotD * 0.18;
    pushBox(buckets.poolDeck, cabSize + 0.3, 0.1, cabSize + 0.3, cabX, 0.15, cabZ);
    pushBox(buckets.fabric, cabSize, 0.09, cabSize, cabX, 1.38, cabZ);
    pushBox(buckets.timber, 0.11, 1.25, 0.11, cabX - cabSize * 0.4, 0.72, cabZ - cabSize * 0.4);
    pushBox(buckets.timber, 0.11, 1.25, 0.11, cabX + cabSize * 0.4, 0.72, cabZ - cabSize * 0.4);
    pushBox(buckets.timber, 0.11, 1.25, 0.11, cabX - cabSize * 0.4, 0.72, cabZ + cabSize * 0.4);
    pushBox(buckets.timber, 0.11, 1.25, 0.11, cabX + cabSize * 0.4, 0.72, cabZ + cabSize * 0.4);

    // Date palms & olive trees framing each compound
    pushTree(palmSrc.trunkGeo, palmSrc.crownGeo, buckets.palmTrunk, buckets.palmCrown, -halfW + 1.2, -halfD + 1.2, fh.isFeatured ? 0.34 : 0.28, idx * 1.1);
    pushTree(oliveSrc.trunkGeo, oliveSrc.crownGeo, buckets.oliveTrunk, buckets.oliveCrown, halfW - 1.2, halfD - 1.3, fh.isFeatured ? 0.36 : 0.3, idx * 1.7);
    if (fh.isFeatured || lotW >= 18) {
      pushTree(palmSrc.trunkGeo, palmSrc.crownGeo, buckets.palmTrunk, buckets.palmCrown, halfW - 1.3, -halfD + 1.4, 0.3, idx * 2.1);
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
    materials: isMobile
      ? {
          lawn: new THREE.MeshLambertMaterial({ color: '#5d8d3b' }),
          lawnLight: new THREE.MeshLambertMaterial({ color: '#6c9b46' }),
          stone: new THREE.MeshLambertMaterial({ color: '#dfd3bd' }),
          poolDeck: new THREE.MeshLambertMaterial({ color: '#EAE0CC' }),
          water: new THREE.MeshLambertMaterial({ color: '#29C4C8' }),
          stucco: new THREE.MeshLambertMaterial({ color: '#EFE4D0' }),
          terracotta: new THREE.MeshLambertMaterial({ color: '#A87B56' }),
          glass: new THREE.MeshLambertMaterial({
            color: '#2c3d46',
            emissive: new THREE.Color('#ffb84d'),
            emissiveIntensity: 1.35,
            toneMapped: true,
          }),
          timber: new THREE.MeshLambertMaterial({ color: '#8B6443' }),
          fabric: new THREE.MeshLambertMaterial({ color: '#F4EBDC' }),
          lounger: new THREE.MeshLambertMaterial({ color: '#F6F2E9' }),
          palmTrunk: new THREE.MeshLambertMaterial({ color: '#85684A' }),
          palmCrown: new THREE.MeshLambertMaterial({ color: '#4F7B32', side: THREE.DoubleSide }),
          oliveTrunk: new THREE.MeshLambertMaterial({ color: '#69513B' }),
          oliveCrown: new THREE.MeshLambertMaterial({ color: '#5E7C41' }),
        }
      : {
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
            color: '#2c3d46',
            emissive: new THREE.Color('#ffb84d'),
            emissiveIntensity: 1.35,
            roughness: 0.16,
            metalness: 0.35,
            envMapIntensity: 0.9,
            toneMapped: true,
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
 * Renders the expanded gated Al Jannat Village exact polygon society containing
 * perimeter walls, entrance gate arch, guard room, and 22 named luxury farmhouses
 * merged into minimal static draw calls for smooth mobile performance.
 */
export const NearbyFarmhouses = memo(function NearbyFarmhouses({
  isMobile = false,
  animUniforms,
}: {
  isMobile?: boolean;
  animUniforms?: SceneAnimUniforms;
}) {
  const assets = useMemo(() => {
    const built = buildMergedFarmhouses(isMobile);
    if (animUniforms && built.materials.water instanceof THREE.MeshStandardMaterial) {
      const wm = built.materials.water;
      wm.customProgramCacheKey = () => 'pool-water-animated-v1';
      wm.onBeforeCompile = (shader) => {
        shader.uniforms.uTime = animUniforms.uTime;
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vPoolWp;')
          .replace(
            '#include <worldpos_vertex>',
            '#include <worldpos_vertex>\nvPoolWp = (modelMatrix * vec4(transformed, 1.0)).xyz;'
          );
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nuniform float uTime;\nvarying vec3 vPoolWp;')
          .replace(
            '#include <color_fragment>',
            `#include <color_fragment>
float pWave = sin(vPoolWp.x * 1.4 + uTime * 2.1) * cos(vPoolWp.z * 1.7 - uTime * 1.7);
float pWave2 = sin((vPoolWp.x - vPoolWp.z) * 2.3 + uTime * 2.6);
float shimmer = smoothstep(0.35, 0.95, pWave * 0.55 + pWave2 * 0.45);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.55, 0.95, 0.98), shimmer * 0.32);`
          );
      };
      wm.needsUpdate = true;
    }
    return built;
  }, [isMobile, animUniforms]);

  useEffect(() => {
    return () => {
      Object.values(assets.geometries).forEach((g) => g?.dispose());
      Object.values(assets.materials).forEach((m) => m.dispose());
    };
  }, [assets]);

  const groupRef = useRef<THREE.Group>(null);
  const lastCamPosRef = useRef(new THREE.Vector3(Infinity, Infinity, Infinity));
  const lastCamQuatRef = useRef(new THREE.Quaternion());
  const frustumRef = useRef(new THREE.Frustum());
  const projScreenRef = useRef(new THREE.Matrix4());

  const boundsSphere = useMemo(() => {
    const box = new THREE.Box3();
    for (const geo of Object.values(assets.geometries)) {
      if (!geo) continue;
      if (!geo.boundingBox) geo.computeBoundingBox();
      if (geo.boundingBox) box.union(geo.boundingBox);
    }
    const sphere = new THREE.Sphere();
    if (!box.isEmpty()) {
      box.getBoundingSphere(sphere);
      sphere.radius += 6;
    }
    return sphere;
  }, [assets.geometries]);

  useFrame(({ camera }) => {
    if (!isMobile || !groupRef.current) return;
    const grp = groupRef.current;
    if (boundsSphere.radius <= 0) return;
    if (
      camera.position.distanceToSquared(lastCamPosRef.current) <= 4 &&
      camera.quaternion.angleTo(lastCamQuatRef.current) <= 0.015
    ) {
      return;
    }
    lastCamPosRef.current.copy(camera.position);
    lastCamQuatRef.current.copy(camera.quaternion);
    camera.updateMatrixWorld();
    projScreenRef.current.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    frustumRef.current.setFromProjectionMatrix(projScreenRef.current);
    grp.visible = frustumRef.current.intersectsSphere(boundsSphere);
  });

  const { geometries: g, materials: m } = assets;

  return (
    <group ref={groupRef} name="NearbyFarmhouses" visible={!isMobile}>
      {g.lawn && <mesh geometry={g.lawn} material={m.lawn} receiveShadow={!isMobile} raycast={noopRaycast} />}
      {g.lawnLight && <mesh geometry={g.lawnLight} material={m.lawnLight} receiveShadow={!isMobile} raycast={noopRaycast} />}
      {g.stone && <mesh geometry={g.stone} material={m.stone} receiveShadow={!isMobile} raycast={noopRaycast} />}
      {!isMobile && g.poolDeck && <mesh geometry={g.poolDeck} material={m.poolDeck} receiveShadow raycast={noopRaycast} />}
      {g.water && <mesh geometry={g.water} material={m.water} receiveShadow={!isMobile} raycast={noopRaycast} />}
      {g.stucco && <mesh geometry={g.stucco} material={m.stucco} castShadow={!isMobile} receiveShadow={!isMobile} raycast={noopRaycast} />}
      {g.terracotta && <mesh geometry={g.terracotta} material={m.terracotta} castShadow={!isMobile} receiveShadow={!isMobile} raycast={noopRaycast} />}
      {g.glass && <mesh geometry={g.glass} material={m.glass} raycast={noopRaycast} />}
      {g.timber && <mesh geometry={g.timber} material={m.timber} castShadow={!isMobile} raycast={noopRaycast} />}
      {!isMobile && g.fabric && <mesh geometry={g.fabric} material={m.fabric} castShadow receiveShadow raycast={noopRaycast} />}
      {!isMobile && g.lounger && <mesh geometry={g.lounger} material={m.lounger} raycast={noopRaycast} />}
      {g.palmTrunk && <mesh geometry={g.palmTrunk} material={m.palmTrunk} castShadow={!isMobile} receiveShadow={!isMobile} raycast={noopRaycast} />}
      {g.palmCrown && <mesh geometry={g.palmCrown} material={m.palmCrown} castShadow={!isMobile} receiveShadow={!isMobile} raycast={noopRaycast} />}
      {g.oliveTrunk && <mesh geometry={g.oliveTrunk} material={m.oliveTrunk} castShadow={!isMobile} receiveShadow={!isMobile} raycast={noopRaycast} />}
      {g.oliveCrown && <mesh geometry={g.oliveCrown} material={m.oliveCrown} castShadow={!isMobile} receiveShadow={!isMobile} raycast={noopRaycast} />}
    </group>
  );
});
