'use client';

import { memo, useEffect, useMemo, useRef } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { PlotSignboards } from '@/components/PlotSignboards';
import {
  AL_JANNAT_VILLAGE_CENTER,
  AL_JANNAT_VILLAGE_FARMHOUSES,
  BEHIND_BOUNDARY_LABEL_POS,
  SARENA_CITY_CENTER,
} from '@/data/nearbyProjects';
import { buildLabelAtlas, type LabelQuadSpec } from '@/lib/labelAtlas';
import type { DiscoveredPlot, StatusFilter, ViewMode } from '@/types/plot';

interface EstateDetailsProps {
  plots: DiscoveredPlot[];
  statusFilter: StatusFilter;
  selectedPlotName: string | null;
  hoveredPlotName: string | null;
  isMobile?: boolean;
  viewMode?: ViewMode;
  onSelectPlot?: (meshName: string) => void;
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
    position: [24, 0.3, -108.2],
    dir: [-0.9953, 0.0970],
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
  id: 'gate' | 'mosque' | 'admin' | 'village' | 'arham' | 'olive' | 'sarena' | 'behind';
  label: string;
  base: [number, number, number];
  stemHeight: number;
  accent: string;
  isParent?: boolean;
}

export const PLOT_PIN_HEIGHT = 6.2;

const ARHAM_FH = AL_JANNAT_VILLAGE_FARMHOUSES.find((f) => f.id === 'fh-01')!;
const OLIVE_FH = AL_JANNAT_VILLAGE_FARMHOUSES.find((f) => f.id === 'fh-07')!;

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
    base: [AL_JANNAT_VILLAGE_CENTER[0], 0.4, AL_JANNAT_VILLAGE_CENTER[1]],
    stemHeight: 22.0,
    accent: '#0f766e',
    isParent: true,
  },
  {
    id: 'arham',
    label: ARHAM_FH.name,
    base: [ARHAM_FH.worldPos[0], 0.4, ARHAM_FH.worldPos[1]],
    stemHeight: 11.5,
    accent: '#15803d',
  },
  {
    id: 'olive',
    label: OLIVE_FH.name,
    base: [OLIVE_FH.worldPos[0], 0.4, OLIVE_FH.worldPos[1]],
    stemHeight: 11.5,
    accent: '#4d7c0f',
  },
  {
    id: 'sarena',
    label: 'Sarina City',
    base: [SARENA_CITY_CENTER[0], 0.4, SARENA_CITY_CENTER[1]],
    stemHeight: 20.0,
    accent: '#9F7450',
    isParent: true,
  },
  {
    id: 'behind',
    label: 'Rear Boundary',
    base: [BEHIND_BOUNDARY_LABEL_POS[0], 0.4, BEHIND_BOUNDARY_LABEL_POS[2]],
    stemHeight: 16.0,
    accent: '#6E492D',
    isParent: true,
  },
];

export const EstateDetails = memo(function EstateDetails({
  plots,
  statusFilter,
  selectedPlotName,
  hoveredPlotName,
  isMobile: isMobileProp,
  viewMode = '3d',
  onSelectPlot,
}: EstateDetailsProps) {
  const { gl, invalidate } = useThree();
  const isMobile =
    isMobileProp ??
    (typeof window !== 'undefined' &&
      Math.min(window.innerWidth, window.innerHeight) < 640);

  const wallRef = useRef<THREE.InstancedMesh>(null);
  const pillarRef = useRef<THREE.InstancedMesh>(null);

  const assets = useMemo(() => {
    // Crisp white shared plot boundary walls & corner pillars (slightly thicker on mobile to stop sub-pixel shimmer)
    const wallWidth = isMobile ? 0.82 : 0.56;
    const pillarSize = isMobile ? 0.92 : 0.68;
    const wallGeo = new THREE.BoxGeometry(1, 0.96, wallWidth);
    const pillarGeo = new THREE.BoxGeometry(pillarSize, 1.18, pillarSize);
    const wallMat = isMobile
      ? new THREE.MeshLambertMaterial({
          color: '#efeae0',
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        })
      : new THREE.MeshStandardMaterial({
          color: '#efeae0',
          roughness: 0.88,
          metalness: 0.01,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        });
    const pillarMat = isMobile
      ? new THREE.MeshLambertMaterial({
          color: '#e3ddd0',
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        })
      : new THREE.MeshStandardMaterial({
          color: '#e3ddd0',
          roughness: 0.86,
          metalness: 0.01,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        });

    const pinDiscGeo = new THREE.CylinderGeometry(1.15, 1.15, 0.18, 16);
    const pinFinialGeo = new THREE.SphereGeometry(0.55, 12, 12);
    const pinStemGeo = new THREE.CylinderGeometry(0.16, 0.16, 1, 8);
    const makePinMat = (color: string, roughness: number, metalness: number) =>
      isMobile
        ? new THREE.MeshLambertMaterial({ color })
        : new THREE.MeshStandardMaterial({ color, roughness, metalness });
    const pinPoleMat = makePinMat('#3c3328', 0.55, 0.18);
    const pinGateMat = makePinMat('#b45309', 0.35, 0.15);
    const pinMosqueMat = makePinMat('#245539', 0.35, 0.15);
    const pinAdminMat = makePinMat('#1e40af', 0.35, 0.15);
    const pinVillageMat = makePinMat('#0f766e', 0.35, 0.15);
    const pinOliveMat = makePinMat('#4d7c0f', 0.35, 0.15);
    const pinSarenaMat = makePinMat('#9F7450', 0.35, 0.15);

    const seedbedMat = isMobile
      ? new THREE.MeshLambertMaterial({ color: '#3f5e2c' })
      : new THREE.MeshStandardMaterial({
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
      pinSarenaMat,
      seedbedMat,
    };
  }, [isMobile]);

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
        if (dx * dx + dz * dz < 0.3025) return;
      }
      emittedPillars.push([x, z]);
      dummy.position.set(x, baseY + 0.6, z);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      pillars.push(dummy.matrix.clone());
    };

    const hasNearbyPillar = (x: number, z: number) => {
      for (const [px, pz] of emittedPillars) {
        const dx = px - x;
        const dz = pz - z;
        if (dx * dx + dz * dz < 0.5625) return true;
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
          if (perp >= 0.65) continue;

          const p0 = (s.ax - x0) * tx + (s.az - z0) * tz;
          const p1 = (s.bx - x0) * tx + (s.bz - z0) * tz;
          const c0 = Math.min(p0, p1);
          const c1 = Math.max(p0, p1);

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
          if (segLen < 0.2) continue;
          const ax = x0 + tx * u0;
          const az = z0 + tz * u0;
          const bx = x0 + tx * u1;
          const bz = z0 + tz * u1;
          emittedSegs.push({ ax, az, bx, bz, tx, tz, len: segLen });

          const startInset = hasNearbyPillar(ax, az) ? 0.14 : 0.0;
          const endInset = hasNearbyPillar(bx, bz) ? 0.14 : 0.0;
          const trimmedLen = segLen - startInset - endInset;
          if (trimmedLen < 0.1) continue;

          const sx = ax + tx * startInset;
          const sz = az + tz * startInset;
          const ex = bx - tx * endInset;
          const ez = bz - tz * endInset;

          dummy.position.set((sx + ex) * 0.5, baseY + 0.49, (sz + ez) * 0.5);
          dummy.rotation.set(0, yaw, 0);
          dummy.scale.set(trimmedLen, 1, 1);
          dummy.updateMatrix();
          walls.push(dummy.matrix.clone());
        }
      }
    }

    return { walls, pillars };
  }, [plots]);

  // Single continuous mitered green perimeter seedbed ribbon closing all 6 wall corners
  const perimeterSeedbedGeo = useMemo(() => {
    const wallPts: Array<[number, number]> = [
      [-58.1, -203.5],
      [141.2, -90.0],
      [141.2, 174.0],
      [1.0, 204.2],
      [-94.2, 241.7],
      [-142.3, 118.6],
      [-70.2, 131.3],
      [-33.8, -94.6],
    ];
    const widths = [1.42, 0.98, 1.42, 1.42, 1.38, 1.56, 1.48];
    const inNorms: Array<[number, number]> = [
      [-0.495, 0.869],
      [-1, 0],
      [-0.211, -0.978],
      [-0.366, -0.931],
      [0.931, -0.366],
      [0.174, 0.985],
      [0.987, 0.159],
    ];

    const outerPts: Array<[number, number]> = wallPts.map(([x, z]) => [x, z]);
    // Trim 0.3m at start (P0) and 3.5m at Admin Office end (P7)
    {
      const dx = wallPts[1][0] - wallPts[0][0];
      const dz = wallPts[1][1] - wallPts[0][1];
      const len = Math.hypot(dx, dz) || 1;
      outerPts[0] = [wallPts[0][0] + (dx / len) * 0.3, wallPts[0][1] + (dz / len) * 0.3];
    }
    {
      const last = wallPts.length - 1;
      const dx = wallPts[last][0] - wallPts[last - 1][0];
      const dz = wallPts[last][1] - wallPts[last - 1][1];
      const len = Math.hypot(dx, dz) || 1;
      outerPts[last] = [wallPts[last][0] - (dx / len) * 3.5, wallPts[last][1] - (dz / len) * 3.5];
    }

    const innerPts: Array<[number, number]> = [];
    innerPts.push([
      outerPts[0][0] + inNorms[0][0] * widths[0],
      outerPts[0][1] + inNorms[0][1] * widths[0],
    ]);

    for (let i = 1; i < wallPts.length - 1; i++) {
      const a0 = wallPts[i - 1];
      const b0 = wallPts[i];
      const n0 = inNorms[i - 1];
      const w0 = widths[i - 1];
      const a1 = wallPts[i];
      const b1 = wallPts[i + 1];
      const n1 = inNorms[i];
      const w1 = widths[i];

      const p0x = a0[0] + n0[0] * w0;
      const p0z = a0[1] + n0[1] * w0;
      const d0x = b0[0] - a0[0];
      const d0z = b0[1] - a0[1];
      const p1x = a1[0] + n1[0] * w1;
      const p1z = a1[1] + n1[1] * w1;
      const d1x = b1[0] - a1[0];
      const d1z = b1[1] - a1[1];
      const det = d0x * -d1z - d0z * -d1x;

      if (Math.abs(det) < 1e-4) {
        innerPts.push([wallPts[i][0] + n1[0] * w1, wallPts[i][1] + n1[1] * w1]);
      } else {
        const t = ((p1x - p0x) * -d1z - (p1z - p0z) * -d1x) / det;
        innerPts.push([p0x + t * d0x, p0z + t * d0z]);
      }
    }

    const lastIdx = wallPts.length - 1;
    innerPts.push([
      outerPts[lastIdx][0] + inNorms[lastIdx - 1][0] * widths[lastIdx - 1],
      outerPts[lastIdx][1] + inNorms[lastIdx - 1][1] * widths[lastIdx - 1],
    ]);

    const topY = 0.32;
    const botY = 0.02;
    const positions: number[] = [];
    const normals: number[] = [];

    const pushTri = (
      ax: number, ay: number, az: number,
      bx: number, by: number, bz: number,
      cx: number, cy: number, cz: number,
      nx: number, ny: number, nz: number
    ) => {
      positions.push(ax, ay, az, bx, by, bz, cx, cy, cz);
      normals.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
    };

    const pushTopQuad = (
      a: [number, number],
      b: [number, number],
      c: [number, number],
      d: [number, number]
    ) => {
      // Ensure +Y winding: ((b-a) x (c-a)).y = (b.z-a.z)*(c.x-a.x) - (b.x-a.x)*(c.z-a.z)
      const crossY = (b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]);
      if (crossY >= 0) {
        pushTri(a[0], topY, a[1], b[0], topY, b[1], c[0], topY, c[1], 0, 1, 0);
        pushTri(a[0], topY, a[1], c[0], topY, c[1], d[0], topY, d[1], 0, 1, 0);
      } else {
        pushTri(a[0], topY, a[1], c[0], topY, c[1], b[0], topY, b[1], 0, 1, 0);
        pushTri(a[0], topY, a[1], d[0], topY, d[1], c[0], topY, c[1], 0, 1, 0);
      }
    };

    const pushVerticalFace = (
      a: [number, number],
      b: [number, number],
      wantNx: number,
      wantNz: number
    ) => {
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const len = Math.hypot(dx, dz) || 1;
      // Normal of (b - a, 0) x (0, botY - topY, 0): (dz * -h, 0, -dx * -h) = (-dz, 0, dx)
      const fNx = -dz / len;
      const fNz = dx / len;
      if (fNx * wantNx + fNz * wantNz >= 0) {
        pushTri(a[0], topY, a[1], b[0], topY, b[1], b[0], botY, b[1], wantNx, 0, wantNz);
        pushTri(a[0], topY, a[1], b[0], botY, b[1], a[0], botY, a[1], wantNx, 0, wantNz);
      } else {
        pushTri(a[0], topY, a[1], b[0], botY, b[1], b[0], topY, b[1], wantNx, 0, wantNz);
        pushTri(a[0], topY, a[1], a[0], botY, a[1], b[0], botY, b[1], wantNx, 0, wantNz);
      }
    };

    for (let i = 0; i < widths.length; i++) {
      const o0 = outerPts[i];
      const o1 = outerPts[i + 1];
      const i0 = innerPts[i];
      const i1 = innerPts[i + 1];
      const [inX, inZ] = inNorms[i];
      pushTopQuad(o0, o1, i1, i0);
      pushVerticalFace(o0, o1, -inX, -inZ);
      pushVerticalFace(i0, i1, inX, inZ);
    }

    // Start & end caps
    {
      const dx = outerPts[1][0] - outerPts[0][0];
      const dz = outerPts[1][1] - outerPts[0][1];
      const len = Math.hypot(dx, dz) || 1;
      pushVerticalFace(outerPts[0], innerPts[0], -dx / len, -dz / len);
    }
    {
      const last = wallPts.length - 1;
      const dx = outerPts[last][0] - outerPts[last - 1][0];
      const dz = outerPts[last][1] - outerPts[last - 1][1];
      const len = Math.hypot(dx, dz) || 1;
      pushVerticalFace(outerPts[last], innerPts[last], dx / len, dz / len);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    return geo;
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
    return () => {
      perimeterSeedbedGeo.dispose();
    };
  }, [perimeterSeedbedGeo]);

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
      assets.pinSarenaMat.dispose();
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

  // Single CanvasTexture atlas for Sarena City & 13 road labels (plot numbers are 3D wooden signboards)
  const labelAtlas = useMemo(() => {
    const plotSpecs: LabelQuadSpec[] = [
      // Ground label centered inside exact red-lined Sarina City boundary
      {
        text: 'Sarina City',
        position: [SARENA_CITY_CENTER[0], 0.45, SARENA_CITY_CENTER[1]],
        yaw: Math.PI,
        fontSize: 16,
        style: 'plot',
        alpha: 0.96,
      },
    ];

    const roadSpecs: LabelQuadSpec[] = ROAD_LABELS.map((lbl) => ({
      text: lbl.text,
      position: [lbl.position[0], lbl.position[1] + 0.12, lbl.position[2]],
      yaw: roadTextYaw(lbl.dir[0], lbl.dir[1]),
      fontSize: lbl.fontSize,
      style: 'road',
      alpha: 0.96,
    }));

    const maxAniso = isMobile ? 4 : Math.min(gl.capabilities.getMaxAnisotropy(), 8);
    const atlas = buildLabelAtlas(plotSpecs, roadSpecs, maxAniso);
    atlas.material.polygonOffset = true;
    atlas.material.polygonOffsetFactor = -3;
    atlas.material.polygonOffsetUnits = -3;
    return atlas;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plotGeometryKey, gl, isMobile]);

  useEffect(() => {
    // Sarena City label alpha (only quad in plotGeo)
    labelAtlas.updatePlotAlphas([selectedPlotName ? 0.55 : 0.96]);
    invalidate();
  }, [labelAtlas, selectedPlotName, invalidate]);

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
          receiveShadow={!isMobile}
          frustumCulled={false}
          raycast={noopRaycast}
        />
      )}
      {wallTransforms.pillars.length > 0 && (
        <instancedMesh
          ref={pillarRef}
          args={[assets.pillarGeo, assets.pillarMat, wallTransforms.pillars.length]}
          receiveShadow={!isMobile}
          frustumCulled={false}
          raycast={noopRaycast}
        />
      )}

      {/* Continuous Mitered Green Perimeter Seedbed along Boundary Wall */}
      <mesh
        geometry={perimeterSeedbedGeo}
        material={assets.seedbedMat}
        receiveShadow={!isMobile}
        raycast={noopRaycast}
      />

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
                    : pin.id === 'sarena'
                      ? assets.pinSarenaMat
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

      {/* Physical 3D Wooden Plot Number Signboards (all 50 parcels) */}
      <PlotSignboards
        plots={plots}
        isMobile={isMobile}
        isTopDown={viewMode === 'top' || Boolean(selectedPlotName)}
        selectedPlotName={selectedPlotName}
        onSelectPlot={onSelectPlot}
      />

      {/* 1-Draw-Call Sarena City Label */}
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
