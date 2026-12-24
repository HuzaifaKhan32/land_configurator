'use client';

import { memo, useEffect, useMemo, useRef } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { buildLabelAtlas, type LabelQuadSpec } from '@/lib/labelAtlas';
import type { DiscoveredPlot, StatusFilter } from '@/types/plot';

interface EstateDetailsProps {
  plots: DiscoveredPlot[];
  statusFilter: StatusFilter;
  selectedPlotName: string | null;
  hoveredPlotName: string | null;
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

export interface LandmarkPinSpec {
  id: 'gate' | 'mosque' | 'admin' | 'village' | 'olive';
  label: string;
  base: [number, number, number];
  stemHeight: number;
  accent: string;
  isParent?: boolean;
}

export const PLOT_PIN_HEIGHT = 6.2;

export const LANDMARK_PINS: LandmarkPinSpec[] = [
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
    stemHeight: 18.5,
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
    base: [-8.7, 0.4, -329.2],
    stemHeight: 17.5,
    accent: '#0f766e',
    isParent: true,
  },
  {
    id: 'olive',
    label: 'Olive Farmhouse',
    base: [15.3, 0.4, -327.4],
    stemHeight: 10.5,
    accent: '#4d7c0f',
  },
];

export const EstateDetails = memo(function EstateDetails({
  plots,
  statusFilter,
  selectedPlotName,
  hoveredPlotName,
}: EstateDetailsProps) {
  const { gl, size, invalidate } = useThree();
  const isMobile = size.width < 640;

  const wallRef = useRef<THREE.InstancedMesh>(null);
  const pillarRef = useRef<THREE.InstancedMesh>(null);
  const seedbedRef = useRef<THREE.InstancedMesh>(null);

  const assets = useMemo(() => {
    // Crisp white shared plot boundary walls & corner pillars popping cleanly against plots
    const wallGeo = new THREE.BoxGeometry(1, 0.96, 0.56);
    const pillarGeo = new THREE.BoxGeometry(0.68, 1.18, 0.68);
    const wallMat = new THREE.MeshStandardMaterial({
      color: '#efeae0',
      roughness: 0.88,
      metalness: 0.01,
    });
    const pillarMat = new THREE.MeshStandardMaterial({
      color: '#e3ddd0',
      roughness: 0.86,
      metalness: 0.01,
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

    const seedbedGeo = new THREE.BoxGeometry(1, 0.30, 1);
    const seedbedMat = new THREE.MeshStandardMaterial({
      color: '#3f5e2c',
      roughness: 0.92,
      metalness: 0.0,
      envMapIntensity: 0.16,
    });

    return {
      wallGeo,
      pillarGeo,
      wallMat,
      pillarMat,
      pinDiscGeo,
      pinFinialGeo,
      pinStemGeo,
      pinPoleMat,
      pinGateMat,
      pinMosqueMat,
      pinAdminMat,
      pinVillageMat,
      pinOliveMat,
      seedbedGeo,
      seedbedMat,
    };
  }, []);

  // Single deduplicated shared plot boundary walls & corner pillars (only 1 wall between neighbors)
  const wallTransforms = useMemo(() => {
    const walls: THREE.Matrix4[] = [];
    const pillars: THREE.Matrix4[] = [];
    const emittedSegs: Array<{
      ax: number;
      az: number;
      bx: number;
      bz: number;
      tx: number;
      tz: number;
      len: number;
    }> = [];
    const emittedPillars: Array<[number, number]> = [];
    const dummy = new THREE.Object3D();

    const addPillarIfUnique = (x: number, z: number, baseY: number, yaw: number) => {
      for (const [px, pz] of emittedPillars) {
        const dx = px - x;
        const dz = pz - z;
        if (dx * dx + dz * dz < 1.96) return;
      }
      emittedPillars.push([x, z]);
      dummy.position.set(x, baseY + 0.53, z);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      pillars.push(dummy.matrix.clone());
    };

    const hasNearbyPillar = (x: number, z: number) => {
      for (const [px, pz] of emittedPillars) {
        const dx = px - x;
        const dz = pz - z;
        if (dx * dx + dz * dz < 2.25) return true;
      }
      return false;
    };

    // Pass 1: collect all unique corner pillars so Pass 2 wall trims see every pillar
    for (const plot of plots) {
      const footprint = plot.bounds.footprint;
      if (!footprint || footprint.length < 3) continue;
      const baseY = plot.bounds.max[1];
      const count = footprint.length;

      for (let i = 0; i < count; i++) {
        const [x0, z0] = footprint[i];
        const [x1, z1] = footprint[(i + 1) % count];
        const dx = x1 - x0;
        const dz = z1 - z0;
        if (Math.hypot(dx, dz) < 0.5) continue;
        addPillarIfUnique(x0, z0, baseY, -Math.atan2(dz, dx));
      }
    }

    // Pass 2: emit deduplicated walls inset cleanly inside pillars (zero corner overlap)
    for (const plot of plots) {
      const footprint = plot.bounds.footprint;
      if (!footprint || footprint.length < 3) continue;

      const baseY = plot.bounds.max[1];
      const count = footprint.length;

      for (let i = 0; i < count; i++) {
        const [x0, z0] = footprint[i];
        const [x1, z1] = footprint[(i + 1) % count];
        const dx = x1 - x0;
        const dz = z1 - z0;
        const edgeLen = Math.hypot(dx, dz);
        if (edgeLen < 0.5) continue;

        const tx = dx / edgeLen;
        const tz = dz / edgeLen;
        const nx = -tz;
        const nz = tx;
        const yaw = -Math.atan2(dz, dx);

        let remaining: Array<[number, number]> = [[0, edgeLen]];
        for (const s of emittedSegs) {
          if (Math.abs(s.tx * tx + s.tz * tz) <= 0.985) continue;
          const smx = (s.ax + s.bx) * 0.5;
          const smz = (s.az + s.bz) * 0.5;
          const perp = Math.abs((smx - x0) * nx + (smz - z0) * nz);
          if (perp >= 1.6) continue;

          const p0 = (s.ax - x0) * tx + (s.az - z0) * tz;
          const p1 = (s.bx - x0) * tx + (s.bz - z0) * tz;
          const c0 = Math.min(p0, p1) - 0.35;
          const c1 = Math.max(p0, p1) + 0.35;

          const next: Array<[number, number]> = [];
          for (const [r0, r1] of remaining) {
            if (c1 <= r0 || c0 >= r1) {
              next.push([r0, r1]);
            } else {
              if (c0 > r0) next.push([r0, c0]);
              if (c1 < r1) next.push([c1, r1]);
            }
          }
          remaining = next;
          if (remaining.length === 0) break;
        }

        for (const [u0, u1] of remaining) {
          const segLen = u1 - u0;
          if (segLen < 1.0) continue;
          const ax = x0 + tx * u0;
          const az = z0 + tz * u0;
          const bx = x0 + tx * u1;
          const bz = z0 + tz * u1;
          emittedSegs.push({ ax, az, bx, bz, tx, tz, len: segLen });

          const startInset = hasNearbyPillar(ax, az) ? 0.30 : 0.28;
          const endInset = hasNearbyPillar(bx, bz) ? 0.30 : 0.28;
          const trimmedLen = segLen - startInset - endInset;
          if (trimmedLen < 0.35) continue;

          const sx = ax + tx * startInset;
          const sz = az + tz * startInset;
          const ex = bx - tx * endInset;
          const ez = bz - tz * endInset;

          dummy.position.set((sx + ex) * 0.5, baseY + 0.42, (sz + ez) * 0.5);
          dummy.rotation.set(0, yaw, 0);
          dummy.scale.set(trimmedLen, 1, 1);
          dummy.updateMatrix();
          walls.push(dummy.matrix.clone());
        }
      }
    }

    return { walls, pillars };
  }, [plots]);

  // Green perimeter seedbeds filling the empty wall-to-road strips
  const perimeterLandscaping = useMemo(() => {
    const BOUNDARY_STRIPS: Array<{
      a: [number, number];
      b: [number, number];
      inN: [number, number];
      width: number;
      trimStart: number;
      trimEnd: number;
    }> = [
        // East boundary wall (1.0m wall-to-road gap)
        { a: [141.2, -90.0], b: [141.2, 174.0], inN: [-1, 0], width: 1.05, trimStart: 1.6, trimEnd: 1.6 },
        // Continuous NE boundary wall along Agri 1 & NE corner road (1.5m gap)
        { a: [-58.1, -203.5], b: [141.2, -90.0], inN: [-0.495, 0.869], width: 1.5, trimStart: 1.6, trimEnd: 1.6 },
        // South-East boundary wall (1.5m gap)
        { a: [141.2, 174.0], b: [1.0, 204.2], inN: [-0.211, -0.978], width: 1.5, trimStart: 1.6, trimEnd: 1.6 },
        // South-West boundary wall (1.5m gap)
        { a: [1.0, 204.2], b: [-94.2, 241.7], inN: [-0.366, -0.931], width: 1.5, trimStart: 1.6, trimEnd: 1.6 },
        // SW wing outer boundary wall (1.4-1.8m gap)
        { a: [-94.2, 241.7], b: [-142.3, 118.6], inN: [0.931, -0.366], width: 1.45, trimStart: 1.6, trimEnd: 1.6 },
        // SW notch boundary wall (1.7-2.1m gap)
        { a: [-142.3, 118.6], b: [-70.2, 131.3], inN: [0.174, 0.985], width: 1.65, trimStart: 1.6, trimEnd: 1.6 },
        // West main boundary wall up to Admin Office (1.6m gap; extra north trim for Admin Office clearance)
        { a: [-70.2, 131.3], b: [-33.8, -94.6], inN: [0.987, 0.159], width: 1.55, trimStart: 1.6, trimEnd: 3.5 },
      ];

    const seedbeds: THREE.Matrix4[] = [];
    const dummy = new THREE.Object3D();

    BOUNDARY_STRIPS.forEach((strip) => {
      const dx = strip.b[0] - strip.a[0];
      const dz = strip.b[1] - strip.a[1];
      const len = Math.hypot(dx, dz);
      if (len <= strip.trimStart + strip.trimEnd + 1) return;

      const tx = dx / len;
      const tz = dz / len;
      const yaw = -Math.atan2(dz, dx);
      const effectiveW = Math.max(0.7, strip.width - 0.08);
      const halfW = effectiveW * 0.5;
      const sx0 = strip.a[0] + tx * strip.trimStart + strip.inN[0] * halfW;
      const sz0 = strip.a[1] + tz * strip.trimStart + strip.inN[1] * halfW;
      const trimmedLen = len - strip.trimStart - strip.trimEnd;

      const midX = sx0 + tx * (trimmedLen * 0.5);
      const midZ = sz0 + tz * (trimmedLen * 0.5);
      dummy.position.set(midX, 0.17, midZ);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(trimmedLen, 1, effectiveW);
      dummy.updateMatrix();
      seedbeds.push(dummy.matrix.clone());
    });

    return { seedbeds };
  }, []);

  useEffect(() => {
    if (wallRef.current) {
      wallTransforms.walls.forEach((m, i) => wallRef.current!.setMatrixAt(i, m));
      wallRef.current.instanceMatrix.needsUpdate = true;
      wallRef.current.computeBoundingSphere();
    }
    if (pillarRef.current) {
      wallTransforms.pillars.forEach((m, i) => pillarRef.current!.setMatrixAt(i, m));
      pillarRef.current.instanceMatrix.needsUpdate = true;
      pillarRef.current.computeBoundingSphere();
    }
  }, [wallTransforms]);

  useEffect(() => {
    if (seedbedRef.current) {
      perimeterLandscaping.seedbeds.forEach((m, i) => seedbedRef.current!.setMatrixAt(i, m));
      seedbedRef.current.instanceMatrix.needsUpdate = true;
      seedbedRef.current.computeBoundingSphere();
    }
  }, [perimeterLandscaping]);

  const hoveredPlot = useMemo(() => {
    if (selectedPlotName || !hoveredPlotName) return null;
    const found = plots.find((p) => p.meshName === hoveredPlotName) ?? null;
    if (!found) return null;
    if (statusFilter !== 'all' && found.status !== statusFilter) return null;
    return found;
  }, [plots, hoveredPlotName, selectedPlotName, statusFilter]);

  useEffect(() => {
    return () => {
      assets.wallGeo.dispose();
      assets.pillarGeo.dispose();
      assets.wallMat.dispose();
      assets.pillarMat.dispose();
      assets.pinDiscGeo.dispose();
      assets.pinFinialGeo.dispose();
      assets.pinStemGeo.dispose();
      assets.pinPoleMat.dispose();
      assets.pinGateMat.dispose();
      assets.pinMosqueMat.dispose();
      assets.pinAdminMat.dispose();
      assets.pinVillageMat.dispose();
      assets.pinOliveMat.dispose();
      assets.seedbedGeo.dispose();
      assets.seedbedMat.dispose();
    };
  }, [assets]);

  const plotGeometryKey = useMemo(
    () =>
      plots
        .map(
          (p) =>
            `${p.meshName}:${p.code}:${Math.round(p.bounds.centroid[0])},${Math.round(p.bounds.centroid[1])}`
        )
        .join('|'),
    [plots]
  );

  // Single 1024x1024 CanvasTexture atlas + 2 merged geometries for ALL 50 plots, Sarena City & 13 roads
  const labelAtlas = useMemo(() => {
    const plotSpecs: LabelQuadSpec[] = plots.map((plot) => {
      const minDim = Math.min(plot.bounds.size[0], plot.bounds.size[2]);
      const fontSize = Math.max(3.2, Math.min(5.2, minDim * 0.19));
      return {
        text: plot.code,
        position: [plot.bounds.centroid[0], plot.bounds.max[1] + 0.62, plot.bounds.centroid[1]],
        yaw: Math.PI / 2,
        fontSize,
        style: 'plot',
        alpha: 0.96,
      };
    });

    // Vertical Sarena City label outside left-side (+Z) boundary wall
    plotSpecs.push({
      text: 'Sarena City',
      position: [10, 0.45, 232],
      yaw: Math.PI,
      fontSize: 11,
      style: 'plot',
      alpha: 0.96,
    });

    const roadSpecs: LabelQuadSpec[] = ROAD_LABELS.map((lbl) => ({
      text: lbl.text,
      position: [lbl.position[0], lbl.position[1] + 0.12, lbl.position[2]],
      yaw: roadTextYaw(lbl.dir[0], lbl.dir[1]),
      fontSize: lbl.fontSize,
      style: 'road',
      alpha: 0.96,
    }));

    const maxAniso = isMobile ? 4 : Math.min(gl.capabilities.getMaxAnisotropy(), 8);
    return buildLabelAtlas(plotSpecs, roadSpecs, maxAniso);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plotGeometryKey, gl, isMobile]);

  useEffect(() => {
    const alphas: number[] = plots.map((plot) => {
      const isSelected = selectedPlotName === plot.meshName;
      const isOtherFocused = Boolean(selectedPlotName && !isSelected);
      const isDimmed = statusFilter !== 'all' && plot.status !== statusFilter && !isSelected;
      return isDimmed ? 0.34 : isOtherFocused ? 0.62 : 0.96;
    });
    // Sarena City label alpha (last quad in plotGeo)
    alphas.push(selectedPlotName ? 0.55 : 0.96);
    labelAtlas.updatePlotAlphas(alphas);
    invalidate();
  }, [labelAtlas, plots, selectedPlotName, statusFilter, invalidate]);

  useEffect(() => {
    return () => {
      labelAtlas.texture.dispose();
      labelAtlas.plotGeo.dispose();
      labelAtlas.roadGeo.dispose();
      labelAtlas.material.dispose();
    };
  }, [labelAtlas]);

  return (
    <group name="EstateDetails">
      {/* Solid Low-Poly Plot Boundary Walls & Corner Pillars (anti-shimmer on mobile) */}
      {wallTransforms.walls.length > 0 && (
        <instancedMesh
          ref={wallRef}
          args={[assets.wallGeo, assets.wallMat, wallTransforms.walls.length]}
          receiveShadow
          frustumCulled={false}
          raycast={noopRaycast}
        />
      )}
      {wallTransforms.pillars.length > 0 && (
        <instancedMesh
          ref={pillarRef}
          args={[assets.pillarGeo, assets.pillarMat, wallTransforms.pillars.length]}
          receiveShadow
          frustumCulled={false}
          raycast={noopRaycast}
        />
      )}

      {/* Perimeter Green Seedbeds along Boundary Wall (trees/bushes placed centrally in SurroundingLandscape) */}
      {perimeterLandscaping.seedbeds.length > 0 && (
        <instancedMesh
          ref={seedbedRef}
          args={[assets.seedbedGeo, assets.seedbedMat, perimeterLandscaping.seedbeds.length]}
          receiveShadow
          frustumCulled={false}
          raycast={noopRaycast}
        />
      )}

      {/* 1-Draw-Call Road Name Labels (Overview Only) */}
      {!selectedPlotName && (
        <mesh
          geometry={labelAtlas.roadGeo}
          material={labelAtlas.material}
          renderOrder={5}
          frustumCulled={false}
          raycast={noopRaycast}
        />
      )}

      {/* 3D Landmark Pointers for Estate & Nearby Projects (Overview Only — badges projected in 2D HUD) */}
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
                    : assets.pinOliveMat;

          const isParent = Boolean(pin.isParent);

          return (
            <group key={pin.id}>
              <mesh
                geometry={assets.pinDiscGeo}
                material={accentMat}
                position={[bx, by + 0.09, bz]}
                scale={isParent ? [1.45, 1.25, 1.45] : [1, 1, 1]}
                raycast={noopRaycast}
              />
              <mesh
                geometry={assets.pinStemGeo}
                material={assets.pinPoleMat}
                position={[bx, by + pin.stemHeight * 0.5, bz]}
                scale={isParent ? [1.35, pin.stemHeight, 1.35] : [1, pin.stemHeight, 1]}
                raycast={noopRaycast}
              />
              <mesh
                geometry={assets.pinFinialGeo}
                material={accentMat}
                position={[bx, topY, bz]}
                scale={isParent ? [1.4, 1.4, 1.4] : [1, 1, 1]}
                raycast={noopRaycast}
              />
            </group>
          );
        })}

      {/* 1-Draw-Call On-Plot Number Labels + Sarena City */}
      <mesh
        geometry={labelAtlas.plotGeo}
        material={labelAtlas.material}
        renderOrder={6}
        frustumCulled={false}
        raycast={noopRaycast}
      />

      {/* Single Styled 3D Pointer Pin on Plot Hover */}
      {hoveredPlot && (() => {
        const cx = hoveredPlot.bounds.centroid[0];
        const cz = hoveredPlot.bounds.centroid[1];
        const maxY = hoveredPlot.bounds.max[1];
        const accentMat =
          hoveredPlot.status === 'available' ? assets.pinMosqueMat : assets.pinGateMat;
        return (
          <group name="HoveredPlotPin">
            <mesh
              geometry={assets.pinDiscGeo}
              material={accentMat}
              position={[cx, maxY + 0.08, cz]}
              scale={[0.85, 0.9, 0.85]}
              raycast={noopRaycast}
            />
            <mesh
              geometry={assets.pinStemGeo}
              material={assets.pinPoleMat}
              position={[cx, maxY + PLOT_PIN_HEIGHT * 0.5, cz]}
              scale={[0.88, PLOT_PIN_HEIGHT, 0.88]}
              raycast={noopRaycast}
            />
            <mesh
              geometry={assets.pinFinialGeo}
              material={accentMat}
              position={[cx, maxY + PLOT_PIN_HEIGHT, cz]}
              scale={[0.88, 0.88, 0.88]}
              raycast={noopRaycast}
            />
          </group>
        );
      })()}
    </group>
  );
});
