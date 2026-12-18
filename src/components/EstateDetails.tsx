'use client';

import { memo, useEffect, useMemo, useRef } from 'react';
import { Html, Text } from '@react-three/drei';
import * as THREE from 'three';
import { createCypressTreeGeometries } from '@/lib/foliageGeometries';
import { expandPolygonXZ } from '@/lib/plotDiscovery';
import type { DiscoveredPlot, StatusFilter } from '@/types/plot';

interface EstateDetailsProps {
  plots: DiscoveredPlot[];
  statusFilter: StatusFilter;
  selectedPlotName: string | null;
}

const noopRaycast = () => null;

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
  id: 'gate' | 'mosque' | 'admin' | 'village' | 'olive' | 'compound';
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
  {
    id: 'admin',
    label: 'Admin Office',
    base: [-35.97, 3.2, -96.42],
    stemHeight: 9.0,
    accent: '#1e40af',
  },
  {
    id: 'village',
    label: 'Al Jannat Village',
    base: [60.4, 0.4, -351.5],
    stemHeight: 12.0,
    accent: '#0f766e',
  },
  {
    id: 'olive',
    label: 'Olive Farmhouse',
    base: [64.2, 0.4, -405.0],
    stemHeight: 12.0,
    accent: '#4d7c0f',
  },
  {
    id: 'compound',
    label: 'Al Jannat Compound',
    base: [527.5, 0.8, -63.6],
    stemHeight: 14.0,
    accent: '#9a3412',
  },
];

export const EstateDetails = memo(function EstateDetails({
  plots,
  statusFilter,
  selectedPlotName,
}: EstateDetailsProps) {
  const postRef = useRef<THREE.InstancedMesh>(null);
  const railRef = useRef<THREE.InstancedMesh>(null);
  const avenueTrunkRef = useRef<THREE.InstancedMesh>(null);
  const avenueCrownRef = useRef<THREE.InstancedMesh>(null);
  const dashRef = useRef<THREE.InstancedMesh>(null);

  const assets = useMemo(() => {
    const postGeo = new THREE.BoxGeometry(0.32, 1.05, 0.32);
    const railGeo = new THREE.BoxGeometry(1, 0.12, 0.12);
    const fenceMat = new THREE.MeshStandardMaterial({
      color: '#f1f5ef',
      roughness: 0.78,
      metalness: 0.02,
    });

    const dashGeo = new THREE.BoxGeometry(3.4, 0.025, 0.24);
    const dashMat = new THREE.MeshStandardMaterial({
      color: '#d9a820',
      roughness: 0.72,
      metalness: 0.04,
    });

    const pinDiscGeo = new THREE.CylinderGeometry(1.15, 1.15, 0.18, 16);
    const pinFinialGeo = new THREE.SphereGeometry(0.55, 12, 12);
    const pinStemGeo = new THREE.CylinderGeometry(0.16, 0.16, 1, 8);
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
    const pinAdminMat = new THREE.MeshStandardMaterial({
      color: '#1e40af',
      roughness: 0.35,
      metalness: 0.15,
    });
    const pinVillageMat = new THREE.MeshStandardMaterial({
      color: '#0f766e',
      roughness: 0.35,
      metalness: 0.15,
    });
    const pinOliveMat = new THREE.MeshStandardMaterial({
      color: '#4d7c0f',
      roughness: 0.35,
      metalness: 0.15,
    });
    const pinCompoundMat = new THREE.MeshStandardMaterial({
      color: '#9a3412',
      roughness: 0.35,
      metalness: 0.15,
    });

    const cypress = createCypressTreeGeometries();

    const trunkMat = new THREE.MeshStandardMaterial({
      color: '#5a4330',
      roughness: 0.92,
    });
    const avenueFoliageMat = new THREE.MeshStandardMaterial({
      color: '#346328',
      roughness: 0.85,
    });

    return {
      postGeo,
      railGeo,
      fenceMat,
      dashGeo,
      dashMat,
      pinDiscGeo,
      pinFinialGeo,
      pinStemGeo,
      pinPoleMat,
      pinGateMat,
      pinMosqueMat,
      pinAdminMat,
      pinVillageMat,
      pinOliveMat,
      pinCompoundMat,
      cypressTrunkGeo: cypress.trunkGeo,
      cypressCrownGeo: cypress.crownGeo,
      trunkMat,
      avenueFoliageMat,
    };
  }, []);

  // Central Spine Avenue Cypress Trees
  const treeTransforms = useMemo(() => {
    const avenue: THREE.Matrix4[] = [];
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

    return { avenue };
  }, []);

  // Low-poly shape-conforming white perimeter fence posts & double rails from each plot's top-cap footprint
  const fenceTransforms = useMemo(() => {
    const posts: THREE.Matrix4[] = [];
    const rails: THREE.Matrix4[] = [];
    const dummy = new THREE.Object3D();

    for (const plot of plots) {
      const footprint = plot.bounds.footprint;
      if (!footprint || footprint.length < 3) continue;

      const loop = expandPolygonXZ(footprint, -0.3);
      const baseY = plot.bounds.max[1];
      const count = loop.length;

      for (let i = 0; i < count; i++) {
        const [x0, z0] = loop[i];
        const [x1, z1] = loop[(i + 1) % count];
        const dx = x1 - x0;
        const dz = z1 - z0;
        const edgeLen = Math.hypot(dx, dz);
        if (edgeLen < 0.5) continue;

        const yaw = -Math.atan2(dz, dx);
        const steps = Math.max(1, Math.round(edgeLen / 11));

        for (let s = 0; s < steps; s++) {
          const t = s / steps;
          dummy.position.set(x0 + dx * t, baseY + 0.525, z0 + dz * t);
          dummy.rotation.set(0, yaw, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          posts.push(dummy.matrix.clone());
        }

        const midX = (x0 + x1) * 0.5;
        const midZ = (z0 + z1) * 0.5;
        for (const railY of [baseY + 0.38, baseY + 0.78]) {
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

    // 60'-0" entrance diagonal & north boulevard
    addSegment(-91, -155.5, -26, -116, 0.275, 8.5);
    addSegment(-12, -111, 80, -116, 0.275, 8.5);
    // 30'-0" central spine & east outer road
    addSegment(43.15, -90, 43.15, 176, 0.275, 8.8);
    addSegment(136.2, -78, 136.2, 165, 0.275, 8.8);

    return dashes;
  }, []);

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
  }, [treeTransforms]);

  useEffect(() => {
    if (dashRef.current) {
      dashTransforms.forEach((m, i) => dashRef.current!.setMatrixAt(i, m));
      dashRef.current.instanceMatrix.needsUpdate = true;
      dashRef.current.computeBoundingSphere();
    }
  }, [dashTransforms]);

  useEffect(() => {
    return () => {
      assets.postGeo.dispose();
      assets.railGeo.dispose();
      assets.fenceMat.dispose();
      assets.dashGeo.dispose();
      assets.dashMat.dispose();
      assets.pinDiscGeo.dispose();
      assets.pinFinialGeo.dispose();
      assets.pinStemGeo.dispose();
      assets.pinPoleMat.dispose();
      assets.pinGateMat.dispose();
      assets.pinMosqueMat.dispose();
      assets.pinAdminMat.dispose();
      assets.pinVillageMat.dispose();
      assets.pinOliveMat.dispose();
      assets.pinCompoundMat.dispose();
      assets.cypressTrunkGeo.dispose();
      assets.cypressCrownGeo.dispose();
      assets.trunkMat.dispose();
      assets.avenueFoliageMat.dispose();
    };
  }, [assets]);

  return (
    <group name="EstateDetails">
      {/* Yellow Dashed Road Markings */}
      {dashTransforms.length > 0 && (
        <instancedMesh
          ref={dashRef}
          args={[assets.dashGeo, assets.dashMat, dashTransforms.length]}
          receiveShadow
          raycast={noopRaycast}
        />
      )}

      {/* Low-Poly Shape-Aligned Plot Perimeter Fences */}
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

      {/* 3D Road Name Labels (Overview Only) */}
      {!selectedPlotName &&
        ROAD_LABELS.map((lbl) => (
          <Text
            key={lbl.id}
            position={[lbl.position[0], lbl.position[1] + 0.12, lbl.position[2]]}
            rotation={[-Math.PI / 2, 0, roadTextYaw(lbl.dir[0], lbl.dir[1])]}
            fontSize={lbl.fontSize}
            fontWeight={700}
            letterSpacing={0.06}
            color="#faf3e0"
            fillOpacity={0.94}
            outlineWidth={0.34}
            outlineColor="#1a1e24"
            outlineOpacity={0.92}
            depthOffset={-4}
            renderOrder={5}
            frustumCulled={false}
            material-depthWrite={false}
            material-fog={false}
            material-toneMapped={false}
            anchorX="center"
            anchorY="middle"
            raycast={noopRaycast}
          >
            {lbl.text}
          </Text>
        ))}

      {/* 3D Landmark Pointers for Estate & Nearby Projects (Overview Only) */}
      {!selectedPlotName &&
        LANDMARK_PINS.map((pin) => {
          const [bx, by, bz] = pin.base;
          const topY = by + pin.stemHeight;
          const accentMat =
            pin.id === 'gate'
              ? assets.pinGateMat
              : pin.id === 'mosque'
                ? assets.pinMosqueMat
                : pin.id === 'admin'
                  ? assets.pinAdminMat
                  : pin.id === 'village'
                    ? assets.pinVillageMat
                    : pin.id === 'olive'
                      ? assets.pinOliveMat
                      : assets.pinCompoundMat;

          return (
            <group key={pin.id}>
              <mesh
                geometry={assets.pinDiscGeo}
                material={accentMat}
                position={[bx, by + 0.09, bz]}
                raycast={noopRaycast}
              />
              <mesh
                geometry={assets.pinStemGeo}
                material={assets.pinPoleMat}
                position={[bx, by + pin.stemHeight * 0.5, bz]}
                scale={[1, pin.stemHeight, 1]}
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
                  ) : pin.id === 'mosque' ? (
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
                  ) : pin.id === 'admin' ? (
                    <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#1e40af] text-[#fbf8f2]">
                      <svg
                        viewBox="0 0 16 16"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.6"
                        className="h-2.5 w-2.5"
                      >
                        <path d="M3 14V3.5A1.5 1.5 0 0 1 4.5 2h7A1.5 1.5 0 0 1 13 3.5V14M6 5.5h1M9 5.5h1M6 8.5h1M9 8.5h1M6.5 14v-3h3v3" />
                      </svg>
                    </span>
                  ) : pin.id === 'village' ? (
                    <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#0f766e] text-[#fbf8f2]">
                      <svg
                        viewBox="0 0 16 16"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.6"
                        className="h-2.5 w-2.5"
                      >
                        <path d="M2 7.5 8 3l6 4.5M4 6.5V13h8V6.5M6.5 13v-3.5h3V13" />
                      </svg>
                    </span>
                  ) : pin.id === 'olive' ? (
                    <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#4d7c0f] text-[#fbf8f2]">
                      <svg
                        viewBox="0 0 16 16"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.6"
                        className="h-2.5 w-2.5"
                      >
                        <path d="M8 13.5V7.5M8 7.5c0-2.6 2-4.5 4.8-4.5 0 2.7-1.9 4.5-4.8 4.5Zm0 1.5c0-2.2-1.8-3.8-4.2-3.8 0 2.2 1.6 3.8 4.2 3.8Z" />
                      </svg>
                    </span>
                  ) : (
                    <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#9a3412] text-[#fbf8f2]">
                      <svg
                        viewBox="0 0 16 16"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.6"
                        className="h-2.5 w-2.5"
                      >
                        <path d="M2.5 13.5h11M3.5 13.5V5.5l4.5-2.5 4.5 2.5v8M6 8h1.2M8.8 8H10M6 10.5h1.2M8.8 10.5H10" />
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
              position={[plot.bounds.centroid[0], plot.bounds.max[1] + 0.36, plot.bounds.centroid[1]]}
              rotation={[-Math.PI / 2, 0, Math.PI / 2]}
              fontSize={fontSize}
              fontWeight={700}
              letterSpacing={0.03}
              color={isSelected ? '#064e3b' : isDimmed ? '#78716c' : '#1c1917'}
              fillOpacity={isDimmed ? 0.35 : isOtherFocused ? 0.65 : 0.94}
              outlineWidth={fontSize * 0.11}
              outlineColor="#faf7f0"
              outlineOpacity={isDimmed ? 0.3 : isOtherFocused ? 0.65 : 0.92}
              depthOffset={-6}
              renderOrder={6}
              frustumCulled={false}
              material-depthWrite={false}
              material-fog={false}
              material-toneMapped={false}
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
});
