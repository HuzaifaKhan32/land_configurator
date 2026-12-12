'use client';

import { useEffect, useMemo, useRef } from 'react';
import { Html, Text } from '@react-three/drei';
import * as THREE from 'three';
import {
  createCypressTreeGeometries,
  createOliveTreeGeometries,
} from '@/lib/foliageGeometries';
import { expandPolygonXZ } from '@/lib/plotDiscovery';
import { createAsphaltRoadMaterial } from '@/lib/roadMaterial';
import type { DiscoveredPlot, StatusFilter } from '@/types/plot';

interface EstateDetailsProps {
  plots: DiscoveredPlot[];
  statusFilter: StatusFilter;
  selectedPlotName: string | null;
}

const noopRaycast = () => null;

const STONE_PALETTE = [
  new THREE.Color('#b9b0a1'),
  new THREE.Color('#8f8b83'),
  new THREE.Color('#a79279'),
  new THREE.Color('#76726a'),
];

function createPlotRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface RoadLabelSpec {
  id: string;
  text: string;
  position: [number, number, number];
  dir: [number, number];
  fontSize: number;
}

const ROAD_LABELS: RoadLabelSpec[] = [
  {
    id: 'road-40-sw',
    text: '40\'-0" WIDE ROAD',
    position: [-146, 0.3, -137],
    dir: [115, -99.3],
    fontSize: 2.7,
  },
  {
    id: 'road-40-ne',
    text: '40\'-0" WIDE ROAD',
    position: [-92, 0.3, -184],
    dir: [115, -99.3],
    fontSize: 2.7,
  },
  {
    id: 'road-60-gate',
    text: '60\'-0" WIDE ROAD',
    position: [-62, 0.3, -137.5],
    dir: [-82, -50.5],
    fontSize: 2.9,
  },
  {
    id: 'road-60-north',
    text: '60\'-0" WIDE ROAD',
    position: [24, 0.3, -111.5],
    dir: [-88, 8.6],
    fontSize: 2.9,
  },
  {
    id: 'road-30-spine-1',
    text: '30\'-0" WIDE ROAD',
    position: [43.15, 0.3, -12],
    dir: [0, -1],
    fontSize: 2.35,
  },
  {
    id: 'road-30-spine-2',
    text: '30\'-0" WIDE ROAD',
    position: [43.15, 0.3, 108],
    dir: [0, -1],
    fontSize: 2.35,
  },
  {
    id: 'road-30-east-1',
    text: '30\'-0" WIDE ROAD',
    position: [136.2, 0.3, -15],
    dir: [0, -1],
    fontSize: 2.35,
  },
  {
    id: 'road-30-east-2',
    text: '30\'-0" WIDE ROAD',
    position: [136.2, 0.3, 95],
    dir: [0, -1],
    fontSize: 2.35,
  },
  {
    id: 'road-30-west-1',
    text: '30\'-0" WIDE ROAD',
    position: [-44.5, 0.3, -2],
    dir: [37.9, -226],
    fontSize: 2.35,
  },
  {
    id: 'road-30-west-2',
    text: '30\'-0" WIDE ROAD',
    position: [-58.0, 0.3, 82],
    dir: [37.9, -226],
    fontSize: 2.35,
  },
  {
    id: 'road-30-south-e',
    text: '30\'-0" WIDE ROAD',
    position: [72, 0.3, 185],
    dir: [-131, 25],
    fontSize: 2.35,
  },
  {
    id: 'road-30-south-w',
    text: '30\'-0" WIDE ROAD',
    position: [-46, 0.3, 218],
    dir: [-87, 36],
    fontSize: 2.35,
  },
  {
    id: 'road-30-sw-wing',
    text: '30\'-0" WIDE ROAD',
    position: [-114, 0.3, 179],
    dir: [-47.8, -119.8],
    fontSize: 2.35,
  },
];

function roadTextYaw(dx: number, dz: number): number {
  const len = Math.hypot(dx, dz) || 1;
  let vx = dx;
  let vz = dz;

  if (Math.abs(vz) > 0.22 * len) {
    // Screen-Right is -Z: keep horizontal/diagonal labels reading Left -> Right
    if (vz > 0) {
      vx = -vx;
      vz = -vz;
    }
  } else if (vx > 0) {
    // Screen-Up is -X: keep vertical labels reading Bottom -> Top
    vx = -vx;
    vz = -vz;
  }

  return Math.atan2(-vz, vx);
}

interface LandmarkPinSpec {
  id: 'gate' | 'mosque';
  label: string;
  base: [number, number, number];
  stemHeight: number;
  accent: string;
}

const LANDMARK_PINS: LandmarkPinSpec[] = [
  {
    id: 'gate',
    label: 'Main Gate',
    base: [-93.2, 7.4, -157.5],
    stemHeight: 7.0,
    accent: '#b45309',
  },
  {
    id: 'mosque',
    label: 'Mosque',
    base: [-51.7, 5.2, -99.1],
    stemHeight: 9.6,
    accent: '#245539',
  },
];

export function EstateDetails({
  plots,
  statusFilter,
  selectedPlotName,
}: EstateDetailsProps) {
  const postRef = useRef<THREE.InstancedMesh>(null);
  const railRef = useRef<THREE.InstancedMesh>(null);
  const avenueTrunkRef = useRef<THREE.InstancedMesh>(null);
  const avenueCrownRef = useRef<THREE.InstancedMesh>(null);
  const courtyardTrunkRef = useRef<THREE.InstancedMesh>(null);
  const courtyardCrownRef = useRef<THREE.InstancedMesh>(null);
  const dashRef = useRef<THREE.InstancedMesh>(null);
  const stoneRef = useRef<THREE.InstancedMesh>(null);

  const assets = useMemo(() => {
    const postGeo = new THREE.BoxGeometry(0.36, 1.15, 0.36);
    const railGeo = new THREE.BoxGeometry(1, 0.14, 0.14);
    const fenceMat = new THREE.MeshStandardMaterial({
      color: '#f1f5ef',
      roughness: 0.72,
      metalness: 0.02,
    });

    const approachRoadGeo = new THREE.BoxGeometry(160, 0.06, 12.6);
    const approachRoad = createAsphaltRoadMaterial(160 / 12, 12.6 / 12);

    const dashGeo = new THREE.BoxGeometry(3.4, 0.025, 0.24);
    const dashMat = new THREE.MeshStandardMaterial({
      color: '#d9a820',
      roughness: 0.72,
      metalness: 0.04,
    });

    const pinDiscGeo = new THREE.CylinderGeometry(1.15, 1.15, 0.18, 16);
    const pinFinialGeo = new THREE.SphereGeometry(0.55, 12, 12);
    const pinGateStemGeo = new THREE.CylinderGeometry(0.16, 0.16, 7.0, 8);
    const pinMosqueStemGeo = new THREE.CylinderGeometry(0.16, 0.16, 9.6, 8);
    const pinPoleMat = new THREE.MeshStandardMaterial({
      color: '#3c3328',
      roughness: 0.55,
      metalness: 0.18,
    });
    const pinGateMat = new THREE.MeshStandardMaterial({
      color: '#b45309',
      roughness: 0.35,
      metalness: 0.15,
    });
    const pinMosqueMat = new THREE.MeshStandardMaterial({
      color: '#245539',
      roughness: 0.35,
      metalness: 0.15,
    });

    const cypress = createCypressTreeGeometries();
    const olive = createOliveTreeGeometries();

    const trunkMat = new THREE.MeshStandardMaterial({
      color: '#5a4330',
      roughness: 0.92,
    });
    const avenueFoliageMat = new THREE.MeshStandardMaterial({
      color: '#346328',
      roughness: 0.85,
    });
    const courtyardFoliageMat = new THREE.MeshStandardMaterial({
      color: '#467a35',
      roughness: 0.84,
    });
    const stoneGeo = new THREE.DodecahedronGeometry(0.42, 0);
    const stoneMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.88,
      metalness: 0.02,
    });

    return {
      postGeo,
      railGeo,
      fenceMat,
      approachRoadGeo,
      approachRoadMat: approachRoad.material,
      approachRoadTex: approachRoad.texture,
      dashGeo,
      dashMat,
      pinDiscGeo,
      pinFinialGeo,
      pinGateStemGeo,
      pinMosqueStemGeo,
      pinPoleMat,
      pinGateMat,
      pinMosqueMat,
      cypressTrunkGeo: cypress.trunkGeo,
      cypressCrownGeo: cypress.crownGeo,
      oliveTrunkGeo: olive.trunkGeo,
      oliveCrownGeo: olive.crownGeo,
      trunkMat,
      avenueFoliageMat,
      courtyardFoliageMat,
      stoneGeo,
      stoneMat,
    };
  }, []);

  // Build shape-conforming white perimeter fence posts & double rails from each plot's exact footprint
  const fenceTransforms = useMemo(() => {
    const posts: THREE.Matrix4[] = [];
    const rails: THREE.Matrix4[] = [];
    const dummy = new THREE.Object3D();

    for (const plot of plots) {
      const footprint = plot.bounds.footprint;
      if (!footprint || footprint.length < 3) continue;

      const loop = expandPolygonXZ(footprint, -0.42);
      const baseY = plot.bounds.max[1];
      const count = loop.length;

      for (let i = 0; i < count; i++) {
        const [x0, z0] = loop[i];
        const [x1, z1] = loop[(i + 1) % count];
        const dx = x1 - x0;
        const dz = z1 - z0;
        const edgeLen = Math.hypot(dx, dz);
        if (edgeLen < 0.8) continue;

        // Three.js rotateY(yaw) aligns local +X with (cos(yaw), 0, -sin(yaw))
        const yaw = -Math.atan2(dz, dx);
        const steps = Math.max(1, Math.round(edgeLen / 9.2));

        // Corner post at loop[i] + evenly spaced intermediate posts along this edge
        for (let s = 0; s < steps; s++) {
          const t = s / steps;
          dummy.position.set(x0 + dx * t, baseY + 0.575, z0 + dz * t);
          dummy.rotation.set(0, yaw, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          posts.push(dummy.matrix.clone());
        }

        // Double horizontal rails spanning exact edge length & angle
        const midX = (x0 + x1) * 0.5;
        const midZ = (z0 + z1) * 0.5;
        for (const railY of [baseY + 0.42, baseY + 0.84]) {
          dummy.position.set(midX, railY, midZ);
          dummy.rotation.set(0, yaw, 0);
          dummy.scale.set(edgeLen, 1, 1);
          dummy.updateMatrix();
          rails.push(dummy.matrix.clone());
        }
      }
    }

    return { posts, rails };
  }, [plots]);

  // Central Spine Avenue Cypress Trees + Clubhouse Courtyard Olive Trees
  const treeTransforms = useMemo(() => {
    const avenue: THREE.Matrix4[] = [];
    const courtyard: THREE.Matrix4[] = [];
    const dummy = new THREE.Object3D();

    // Twin rows lining the central spine road (x = 39.8 & x = 46.4)
    for (let z = -56; z <= 178; z += 18) {
      for (const ax of [39.8, 46.4]) {
        dummy.position.set(ax, 0.24, z);
        dummy.rotation.set(0, (z + ax) * 0.35, 0);
        dummy.scale.set(0.75, 0.82, 0.75);
        dummy.updateMatrix();
        avenue.push(dummy.matrix.clone());
      }
    }

    // Main Boulevard edge trees (z = -106.2, clear of Gate Plot A, Plot 1, and spine junction)
    for (let x = -16; x <= 86; x += 22) {
      if (Math.abs(x - 43) < 7) continue;
      dummy.position.set(x, 0.24, -106.2);
      dummy.rotation.set(0, x * 0.25, 0);
      dummy.scale.set(0.85, 0.9, 0.85);
      dummy.updateMatrix();
      avenue.push(dummy.matrix.clone());
    }

    // Clubhouse manicured garden olive trees (open courtyard beside Cube.229)
    const gardenSpots: Array<[number, number, number]> = [
      [-63, -90, 0.78],
      [-63, -74, 0.82],
      [-40, -90, 0.8],
      [-40, -74, 0.76],
      [-51.5, -69, 0.85],
    ];
    for (const [tx, tz, sc] of gardenSpots) {
      dummy.position.set(tx, 0.26, tz);
      dummy.rotation.set(0, tx * 0.4, 0);
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      courtyard.push(dummy.matrix.clone());
    }

    return { avenue, courtyard };
  }, []);

  // Crisp yellow dashed road centerlines (skipping road text label zones)
  const dashTransforms = useMemo(() => {
    const dashes: THREE.Matrix4[] = [];
    const dummy = new THREE.Object3D();

    const addSegment = (
      x0: number,
      z0: number,
      x1: number,
      z1: number,
      y: number,
      spacing = 8.5
    ) => {
      const dx = x1 - x0;
      const dz = z1 - z0;
      const len = Math.hypot(dx, dz);
      if (len < 6) return;
      const yaw = -Math.atan2(dz, dx);
      const steps = Math.floor(len / spacing);

      for (let i = 1; i < steps; i++) {
        const t = i / steps;
        const px = x0 + dx * t;
        const pz = z0 + dz * t;
        const nearLabel = ROAD_LABELS.some(
          (lbl) => Math.hypot(px - lbl.position[0], pz - lbl.position[2]) < 16
        );
        if (nearLabel) continue;

        dummy.position.set(px, y, pz);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        dashes.push(dummy.matrix.clone());
      }
    };

    // 40'-0" external approach road
    addSegment(-178.5, -109.2, -64.7, -207.4, 0.285, 8.8);
    // 60'-0" entrance diagonal & north boulevard
    addSegment(-91, -155.5, -26, -116, 0.275, 8.5);
    addSegment(-12, -111, 80, -116, 0.275, 8.5);
    // 30'-0" central spine & east outer road
    addSegment(43.15, -90, 43.15, 176, 0.275, 8.8);
    addSegment(136.2, -78, 136.2, 165, 0.275, 8.8);

    return dashes;
  }, []);

  // Subtle 3D scattered surface stones around each plot's inset perimeter (clear of center text)
  const stoneInstances = useMemo(() => {
    const stones: Array<{ matrix: THREE.Matrix4; color: THREE.Color }> = [];
    const dummy = new THREE.Object3D();
    const rng = createPlotRng(552019);

    for (const plot of plots) {
      const footprint = plot.bounds.footprint;
      if (!footprint || footprint.length < 3) continue;

      const ring = expandPolygonXZ(footprint, -2.6);
      if (ring.length < 3) continue;

      const [cx, cz] = plot.bounds.centroid;
      const baseY = plot.bounds.max[1] + 0.04;
      const count = 5 + Math.floor(rng() * 3); // 5-7 stones per plot

      for (let s = 0; s < count; s++) {
        const edgeIdx = Math.floor(rng() * ring.length);
        const [x0, z0] = ring[edgeIdx];
        const [x1, z1] = ring[(edgeIdx + 1) % ring.length];
        const t = 0.1 + rng() * 0.8;
        const rx = x0 + (x1 - x0) * t;
        const rz = z0 + (z1 - z0) * t;
        const inward = 0.06 + rng() * 0.22;

        const sx = rx + (cx - rx) * inward;
        const sz = rz + (cz - rz) * inward;

        dummy.position.set(sx, baseY, sz);
        dummy.rotation.set(
          (rng() - 0.5) * 0.35,
          rng() * Math.PI * 2,
          (rng() - 0.5) * 0.35
        );
        dummy.scale.set(
          0.65 + rng() * 0.9,
          0.32 + rng() * 0.2,
          0.65 + rng() * 0.9
        );
        dummy.updateMatrix();
        stones.push({
          matrix: dummy.matrix.clone(),
          color: STONE_PALETTE[Math.floor(rng() * STONE_PALETTE.length)],
        });
      }
    }

    return stones;
  }, [plots]);

  useEffect(() => {
    if (postRef.current) {
      fenceTransforms.posts.forEach((m, i) => postRef.current!.setMatrixAt(i, m));
      postRef.current.instanceMatrix.needsUpdate = true;
      postRef.current.computeBoundingSphere();
    }
    if (railRef.current) {
      fenceTransforms.rails.forEach((m, i) => railRef.current!.setMatrixAt(i, m));
      railRef.current.instanceMatrix.needsUpdate = true;
      railRef.current.computeBoundingSphere();
    }
  }, [fenceTransforms]);

  useEffect(() => {
    if (avenueTrunkRef.current && avenueCrownRef.current) {
      treeTransforms.avenue.forEach((m, i) => {
        avenueTrunkRef.current!.setMatrixAt(i, m);
        avenueCrownRef.current!.setMatrixAt(i, m);
      });
      avenueTrunkRef.current.instanceMatrix.needsUpdate = true;
      avenueCrownRef.current.instanceMatrix.needsUpdate = true;
      avenueTrunkRef.current.computeBoundingSphere();
      avenueCrownRef.current.computeBoundingSphere();
    }

    if (courtyardTrunkRef.current && courtyardCrownRef.current) {
      treeTransforms.courtyard.forEach((m, i) => {
        courtyardTrunkRef.current!.setMatrixAt(i, m);
        courtyardCrownRef.current!.setMatrixAt(i, m);
      });
      courtyardTrunkRef.current.instanceMatrix.needsUpdate = true;
      courtyardCrownRef.current.instanceMatrix.needsUpdate = true;
      courtyardTrunkRef.current.computeBoundingSphere();
      courtyardCrownRef.current.computeBoundingSphere();
    }
  }, [treeTransforms]);

  useEffect(() => {
    if (dashRef.current) {
      dashTransforms.forEach((m, i) => dashRef.current!.setMatrixAt(i, m));
      dashRef.current.instanceMatrix.needsUpdate = true;
      dashRef.current.computeBoundingSphere();
    }
  }, [dashTransforms]);

  useEffect(() => {
    if (!stoneRef.current) return;
    stoneInstances.forEach((item, i) => {
      stoneRef.current!.setMatrixAt(i, item.matrix);
      stoneRef.current!.setColorAt(i, item.color);
    });
    stoneRef.current.instanceMatrix.needsUpdate = true;
    if (stoneRef.current.instanceColor) {
      stoneRef.current.instanceColor.needsUpdate = true;
    }
    stoneRef.current.computeBoundingSphere();
  }, [stoneInstances]);

  useEffect(() => {
    return () => {
      assets.postGeo.dispose();
      assets.railGeo.dispose();
      assets.fenceMat.dispose();
      assets.approachRoadGeo.dispose();
      assets.approachRoadMat.dispose();
      assets.approachRoadTex.dispose();
      assets.dashGeo.dispose();
      assets.dashMat.dispose();
      assets.pinDiscGeo.dispose();
      assets.pinFinialGeo.dispose();
      assets.pinGateStemGeo.dispose();
      assets.pinMosqueStemGeo.dispose();
      assets.pinPoleMat.dispose();
      assets.pinGateMat.dispose();
      assets.pinMosqueMat.dispose();
      assets.cypressTrunkGeo.dispose();
      assets.cypressCrownGeo.dispose();
      assets.oliveTrunkGeo.dispose();
      assets.oliveCrownGeo.dispose();
      assets.trunkMat.dispose();
      assets.avenueFoliageMat.dispose();
      assets.courtyardFoliageMat.dispose();
      assets.stoneGeo.dispose();
      assets.stoneMat.dispose();
    };
  }, [assets]);

  return (
    <group name="EstateDetails">
      {/* External 40'-0" Wide Approach Road */}
      <mesh
        geometry={assets.approachRoadGeo}
        material={assets.approachRoadMat}
        position={[-121.6, 0.245, -158.3]}
        rotation={[0, 0.7124, 0]}
        receiveShadow
        raycast={noopRaycast}
      />

      {/* Yellow Dashed Road Markings */}
      {dashTransforms.length > 0 && (
        <instancedMesh
          ref={dashRef}
          args={[assets.dashGeo, assets.dashMat, dashTransforms.length]}
          receiveShadow
          raycast={noopRaycast}
        />
      )}

      {/* White Perimeter Plot Fences */}
      {fenceTransforms.posts.length > 0 && (
        <instancedMesh
          ref={postRef}
          args={[assets.postGeo, assets.fenceMat, fenceTransforms.posts.length]}
          receiveShadow
          raycast={noopRaycast}
        />
      )}
      {fenceTransforms.rails.length > 0 && (
        <instancedMesh
          ref={railRef}
          args={[assets.railGeo, assets.fenceMat, fenceTransforms.rails.length]}
          receiveShadow
          raycast={noopRaycast}
        />
      )}

      {/* Scattered 3D Surface Stones on Plot Margins */}
      {stoneInstances.length > 0 && (
        <instancedMesh
          ref={stoneRef}
          args={[assets.stoneGeo, assets.stoneMat, stoneInstances.length]}
          receiveShadow
          raycast={noopRaycast}
        />
      )}

      {/* Avenue Cypress Trees */}
      {treeTransforms.avenue.length > 0 && (
        <>
          <instancedMesh
            ref={avenueTrunkRef}
            args={[assets.cypressTrunkGeo, assets.trunkMat, treeTransforms.avenue.length]}
            castShadow
            raycast={noopRaycast}
          />
          <instancedMesh
            ref={avenueCrownRef}
            args={[assets.cypressCrownGeo, assets.avenueFoliageMat, treeTransforms.avenue.length]}
            castShadow
            receiveShadow
            raycast={noopRaycast}
          />
        </>
      )}

      {/* Mosque Courtyard Garden & Travertine Plaza */}
      <group position={[-51.5, 0, -81]}>
        <mesh position={[0, 0.27, 0]} receiveShadow raycast={noopRaycast}>
          <boxGeometry args={[24, 0.08, 20]} />
          <meshStandardMaterial color="#4b7f38" roughness={0.88} />
        </mesh>
        <mesh position={[0, 0.295, 0]} receiveShadow raycast={noopRaycast}>
          <boxGeometry args={[15.2, 0.08, 12.2]} />
          <meshStandardMaterial color="#c9ba9e" roughness={0.8} />
        </mesh>
        <mesh position={[0, 0.32, 0]} receiveShadow raycast={noopRaycast}>
          <boxGeometry args={[14, 0.08, 11]} />
          <meshStandardMaterial color="#e2d6c0" roughness={0.72} />
        </mesh>
        <mesh position={[0, 0.315, -9.5]} receiveShadow raycast={noopRaycast}>
          <boxGeometry args={[4.2, 0.08, 9]} />
          <meshStandardMaterial color="#e2d6c0" roughness={0.72} />
        </mesh>
      </group>

      {treeTransforms.courtyard.length > 0 && (
        <>
          <instancedMesh
            ref={courtyardTrunkRef}
            args={[assets.oliveTrunkGeo, assets.trunkMat, treeTransforms.courtyard.length]}
            castShadow
            raycast={noopRaycast}
          />
          <instancedMesh
            ref={courtyardCrownRef}
            args={[assets.oliveCrownGeo, assets.courtyardFoliageMat, treeTransforms.courtyard.length]}
            castShadow
            receiveShadow
            raycast={noopRaycast}
          />
        </>
      )}

      {/* 3D Road Name Labels (Overview Only) */}
      {!selectedPlotName &&
        ROAD_LABELS.map((lbl) => (
          <Text
            key={lbl.id}
            position={lbl.position}
            rotation={[-Math.PI / 2, 0, roadTextYaw(lbl.dir[0], lbl.dir[1])]}
            fontSize={lbl.fontSize}
            fontWeight={700}
            letterSpacing={0.06}
            color="#faf3e0"
            fillOpacity={0.94}
            outlineWidth={0.34}
            outlineColor="#1a1e24"
            outlineOpacity={0.92}
            anchorX="center"
            anchorY="middle"
            raycast={noopRaycast}
          >
            {lbl.text}
          </Text>
        ))}

      {/* 3D Landmark Pointers for Main Gate & Mosque (Overview Only) */}
      {!selectedPlotName &&
        LANDMARK_PINS.map((pin) => {
          const [bx, by, bz] = pin.base;
          const topY = by + pin.stemHeight;
          const stemGeo =
            pin.id === 'gate' ? assets.pinGateStemGeo : assets.pinMosqueStemGeo;
          const accentMat =
            pin.id === 'gate' ? assets.pinGateMat : assets.pinMosqueMat;

          return (
            <group key={pin.id}>
              <mesh
                geometry={assets.pinDiscGeo}
                material={accentMat}
                position={[bx, by + 0.09, bz]}
                raycast={noopRaycast}
              />
              <mesh
                geometry={stemGeo}
                material={assets.pinPoleMat}
                position={[bx, by + pin.stemHeight * 0.5, bz]}
                raycast={noopRaycast}
              />
              <mesh
                geometry={assets.pinFinialGeo}
                material={accentMat}
                position={[bx, topY, bz]}
                raycast={noopRaycast}
              />
              <Html
                position={[bx, topY + 1.8, bz]}
                center
                zIndexRange={[15, 10]}
                pointerEvents="none"
              >
                <div className="pointer-events-none select-none flex items-center gap-1.5 whitespace-nowrap rounded-full border border-[#c5b69d] bg-[#f4ecdd]/95 px-3 py-1 text-[11px] font-bold tracking-tight text-[#262019] shadow-md">
                  {pin.id === 'gate' ? (
                    <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#b45309] text-[#fbf8f2]">
                      <svg
                        viewBox="0 0 16 16"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.6"
                        className="h-2.5 w-2.5"
                      >
                        <path d="M2.5 13V6.5a5.5 5.5 0 0 1 11 0V13M6 13V9a2 2 0 0 1 4 0v4" />
                      </svg>
                    </span>
                  ) : (
                    <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#245539] text-[#fbf8f2]">
                      <svg
                        viewBox="0 0 16 16"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.6"
                        className="h-2.5 w-2.5"
                      >
                        <path d="M8 2.5C5.6 4.2 4.5 6 4.5 8h7c0-2-1.1-3.8-3.5-5.5ZM3 8v5h10V8M2 13h12" />
                      </svg>
                    </span>
                  )}
                  <span>{pin.label}</span>
                </div>
              </Html>
            </group>
          );
        })}

      {/* Crisp On-Plot SDF Plot Number Labels */}
      {plots.map((plot) => {
          const isSelected = selectedPlotName === plot.meshName;
          const isOtherFocused = Boolean(selectedPlotName && !isSelected);
          const isDimmed = statusFilter !== 'all' && plot.status !== statusFilter && !isSelected;
          const minDim = Math.min(plot.bounds.size[0], plot.bounds.size[2]);
          const fontSize = Math.max(3.2, Math.min(5.2, minDim * 0.19));

          return (
            <Text
              key={plot.meshName}
              position={[plot.bounds.centroid[0], plot.bounds.max[1] + 0.22, plot.bounds.centroid[1]]}
              rotation={[-Math.PI / 2, 0, Math.PI / 2]}
              fontSize={fontSize}
              fontWeight={700}
              letterSpacing={0.03}
              color={isSelected ? '#064e3b' : isDimmed ? '#78716c' : '#1c1917'}
              fillOpacity={isDimmed ? 0.35 : isOtherFocused ? 0.65 : 0.94}
              outlineWidth={fontSize * 0.11}
              outlineColor="#faf7f0"
              outlineOpacity={isDimmed ? 0.3 : isOtherFocused ? 0.65 : 0.92}
              anchorX="center"
              anchorY="middle"
              raycast={noopRaycast}
            >
              {plot.code}
            </Text>
          );
        })}
    </group>
  );
}
