'use client';

import { memo, useEffect, useMemo, useRef } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { createDatePalmGeometries, createOliveTreeGeometries } from '@/lib/foliageGeometries';
import { buildLabelAtlas, type LabelQuadSpec } from '@/lib/labelAtlas';
import { expandPolygonXZ } from '@/lib/plotDiscovery';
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
  const avenueTrunkRef = useRef<THREE.InstancedMesh>(null);
  const avenueCrownRef = useRef<THREE.InstancedMesh>(null);
  const dashRef = useRef<THREE.InstancedMesh>(null);
  const seedbedRef = useRef<THREE.InstancedMesh>(null);
  const borderTrunkRef = useRef<THREE.InstancedMesh>(null);
  const borderCrownRef = useRef<THREE.InstancedMesh>(null);

  const assets = useMemo(() => {
    // Solid thick low-poly plot boundary walls & corner pillars (zero mobile shivering/aliasing)
    const wallGeo = new THREE.BoxGeometry(1, 1.15, 0.68);
    const pillarGeo = new THREE.BoxGeometry(0.88, 1.38, 0.88);
    const wallMat = new THREE.MeshStandardMaterial({
      color: '#e6dcc8',
      roughness: 0.92,
      metalness: 0.01,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const pillarMat = new THREE.MeshStandardMaterial({
      color: '#bda382',
      roughness: 0.88,
      metalness: 0.01,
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

    const palm = createDatePalmGeometries();
    const olive = createOliveTreeGeometries();

    const seedbedGeo = new THREE.BoxGeometry(1, 0.36, 1);
    const seedbedMat = new THREE.MeshStandardMaterial({
      color: '#4c7e34',
      roughness: 0.92,
      metalness: 0.0,
      envMapIntensity: 0.2,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });

    const palmTrunkMat = new THREE.MeshStandardMaterial({
      color: '#85684A',
      roughness: 0.94,
      metalness: 0.01,
    });
    const palmCrownMat = new THREE.MeshStandardMaterial({
      color: '#4b7e31',
      roughness: 0.82,
      metalness: 0.02,
      side: THREE.DoubleSide,
      envMapIntensity: 0.25,
    });
    const oliveTrunkMat = new THREE.MeshStandardMaterial({
      color: '#6c533c',
      roughness: 0.94,
      metalness: 0.01,
    });
    const oliveCrownMat = new THREE.MeshStandardMaterial({
      color: '#4e7f34',
      roughness: 0.86,
      metalness: 0.01,
      envMapIntensity: 0.22,
    });

    return {
      wallGeo,
      pillarGeo,
      wallMat,
      pillarMat,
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
      seedbedGeo,
      seedbedMat,
      palmTrunkGeo: palm.trunkGeo,
      palmCrownGeo: palm.crownGeo,
      palmTrunkMat,
      palmCrownMat,
      oliveTrunkGeo: olive.trunkGeo,
      oliveCrownGeo: olive.crownGeo,
      oliveTrunkMat,
      oliveCrownMat,
    };
  }, []);

  // Spaced Date Palm Trees along the main boulevard corner seedbeds & central spine avenue
  const treeTransforms = useMemo(() => {
    const palms: THREE.Matrix4[] = [];
    const dummy = new THREE.Object3D();

    const addPalm = (x: number, y: number, z: number, scale: number, yaw: number) => {
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(scale, scale, scale);
      dummy.updateMatrix();
      palms.push(dummy.matrix.clone());
    };

    const addAlongLine = (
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
        addPalm(px, y, pz, baseScale + (idx % 2) * 0.06, phase + idx * 1.9);
      });
    };

    // 4 Main-plan corner/boulevard seedbeds (Plane.914 & Plane.022)
    addAlongLine(-89.3, -155.1, -64.6, -140.0, 0.34, [0.18, 0.5, 0.82], 0.58, 0.4);
    addAlongLine(-55.5, -133.8, -30.9, -118.7, 0.34, [0.18, 0.5, 0.82], 0.58, 1.3);
    addAlongLine(-2.2, -104.8, 35.6, -108.4, 0.34, [0.16, 0.5, 0.84], 0.6, 2.2);
    addAlongLine(49.8, -109.7, 79.2, -113.2, 0.34, [0.18, 0.5, 0.82], 0.58, 3.1);

    // Central spine avenue (replacing former cypress/Christmas trees with spaced palms)
    for (let z = -50; z <= 158; z += 26) {
      addPalm(39.8, 0.24, z, 0.56 + ((Math.abs(z) % 52) === 0 ? 0.05 : 0), z * 0.23);
      addPalm(46.4, 0.24, z + 13 <= 171 ? z + 13 : z, 0.58, z * 0.37 + 1.4);
    }

    return { palms };
  }, []);

  // Solid low-poly shape-conforming plot boundary walls & corner pillars (rock-steady on mobile)
  const wallTransforms = useMemo(() => {
    const walls: THREE.Matrix4[] = [];
    const pillars: THREE.Matrix4[] = [];
    const dummy = new THREE.Object3D();

    for (const plot of plots) {
      const footprint = plot.bounds.footprint;
      if (!footprint || footprint.length < 3) continue;

      const loop = expandPolygonXZ(footprint, -0.45);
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

        // Corner pillar at vertex i
        dummy.position.set(x0, baseY + 0.69, z0);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        pillars.push(dummy.matrix.clone());

        // Single continuous solid wall segment per edge
        const midX = (x0 + x1) * 0.5;
        const midZ = (z0 + z1) * 0.5;
        dummy.position.set(midX, baseY + 0.575, midZ);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(edgeLen + 0.12, 1, 1);
        dummy.updateMatrix();
        walls.push(dummy.matrix.clone());
      }
    }

    return { walls, pillars };
  }, [plots]);

  // Green perimeter seedbeds & small ornamental trees filling the empty wall-to-road strips
  const perimeterLandscaping = useMemo(() => {
    const BOUNDARY_STRIPS: Array<{
      a: [number, number];
      b: [number, number];
      inN: [number, number];
      width: number;
      trimStart: number;
      trimEnd: number;
      treeScale: number;
      treeSpacing: number;
      treeInsetEnd?: number;
    }> = [
      // East boundary wall (1.0m wall-to-road gap)
      { a: [141.2, -90.0], b: [141.2, 174.0], inN: [-1, 0], width: 1.05, trimStart: 0.6, trimEnd: 0.6, treeScale: 0.38, treeSpacing: 19 },
      // Continuous NE boundary wall along Agri 1 & NE corner road (1.5m gap)
      { a: [-58.1, -203.5], b: [141.2, -90.0], inN: [-0.495, 0.869], width: 1.5, trimStart: 0.8, trimEnd: 0.8, treeScale: 0.44, treeSpacing: 19 },
      // South-East boundary wall (1.5m gap)
      { a: [141.2, 174.0], b: [1.0, 204.2], inN: [-0.211, -0.978], width: 1.5, trimStart: 0.8, trimEnd: 0.8, treeScale: 0.44, treeSpacing: 19 },
      // South-West boundary wall (1.5m gap)
      { a: [1.0, 204.2], b: [-94.2, 241.7], inN: [-0.366, -0.931], width: 1.5, trimStart: 0.8, trimEnd: 0.8, treeScale: 0.44, treeSpacing: 19 },
      // SW wing outer boundary wall (1.4-1.8m gap)
      { a: [-94.2, 241.7], b: [-142.3, 118.6], inN: [0.931, -0.366], width: 1.45, trimStart: 0.8, trimEnd: 0.8, treeScale: 0.43, treeSpacing: 19 },
      // SW notch boundary wall (1.7-2.1m gap)
      { a: [-142.3, 118.6], b: [-70.2, 131.3], inN: [0.174, 0.985], width: 1.65, trimStart: 0.8, trimEnd: 0.8, treeScale: 0.44, treeSpacing: 18 },
      // West main boundary wall up to Admin Office (1.6m gap; extra north trim for Admin Office clearance)
      { a: [-70.2, 131.3], b: [-33.8, -94.6], inN: [0.987, 0.159], width: 1.55, trimStart: 0.8, trimEnd: 3.5, treeScale: 0.44, treeSpacing: 19, treeInsetEnd: 10 },
    ];

    const seedbeds: THREE.Matrix4[] = [];
    const trees: THREE.Matrix4[] = [];
    const dummy = new THREE.Object3D();

    BOUNDARY_STRIPS.forEach((strip, stripIdx) => {
      const dx = strip.b[0] - strip.a[0];
      const dz = strip.b[1] - strip.a[1];
      const len = Math.hypot(dx, dz);
      if (len <= strip.trimStart + strip.trimEnd + 1) return;

      const tx = dx / len;
      const tz = dz / len;
      const yaw = -Math.atan2(dz, dx);
      const halfW = strip.width * 0.5;
      const sx0 = strip.a[0] + tx * strip.trimStart + strip.inN[0] * halfW;
      const sz0 = strip.a[1] + tz * strip.trimStart + strip.inN[1] * halfW;
      const trimmedLen = len - strip.trimStart - strip.trimEnd;

      const midX = sx0 + tx * (trimmedLen * 0.5);
      const midZ = sz0 + tz * (trimmedLen * 0.5);
      dummy.position.set(midX, 0.16, midZ);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(trimmedLen, 1, strip.width);
      dummy.updateMatrix();
      seedbeds.push(dummy.matrix.clone());

      const startInset = 7;
      const endInset = strip.treeInsetEnd ?? 7;
      let k = 0;
      for (let d = startInset; d <= len - endInset; d += strip.treeSpacing) {
        const px = strip.a[0] + tx * d + strip.inN[0] * halfW;
        const pz = strip.a[1] + tz * d + strip.inN[1] * halfW;
        const sc = strip.treeScale + ((k % 3) - 1) * 0.03;
        dummy.position.set(px, 0.32, pz);
        dummy.rotation.set(0, k * 1.67 + stripIdx * 0.9, 0);
        dummy.scale.set(sc, sc, sc);
        dummy.updateMatrix();
        trees.push(dummy.matrix.clone());
        k++;
      }
    });

    return { seedbeds, trees };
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

    // 60'-0" entrance diagonal & north boulevard
    addSegment(-91, -155.5, -26, -116, 0.275, 8.5);
    addSegment(-12, -111, 80, -116, 0.275, 8.5);
    // 30'-0" central spine & east outer road
    addSegment(43.15, -90, 43.15, 176, 0.275, 8.8);
    addSegment(136.2, -78, 136.2, 165, 0.275, 8.8);

    return dashes;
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
    if (avenueTrunkRef.current && avenueCrownRef.current) {
      treeTransforms.palms.forEach((m, i) => {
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
    if (seedbedRef.current) {
      perimeterLandscaping.seedbeds.forEach((m, i) => seedbedRef.current!.setMatrixAt(i, m));
      seedbedRef.current.instanceMatrix.needsUpdate = true;
      seedbedRef.current.computeBoundingSphere();
    }
    if (borderTrunkRef.current && borderCrownRef.current) {
      perimeterLandscaping.trees.forEach((m, i) => {
        borderTrunkRef.current!.setMatrixAt(i, m);
        borderCrownRef.current!.setMatrixAt(i, m);
      });
      borderTrunkRef.current.instanceMatrix.needsUpdate = true;
      borderCrownRef.current.instanceMatrix.needsUpdate = true;
      borderTrunkRef.current.computeBoundingSphere();
      borderCrownRef.current.computeBoundingSphere();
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
      assets.seedbedGeo.dispose();
      assets.seedbedMat.dispose();
      assets.palmTrunkGeo.dispose();
      assets.palmCrownGeo.dispose();
      assets.palmTrunkMat.dispose();
      assets.palmCrownMat.dispose();
      assets.oliveTrunkGeo.dispose();
      assets.oliveCrownGeo.dispose();
      assets.oliveTrunkMat.dispose();
      assets.oliveCrownMat.dispose();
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

    const maxAniso = isMobile ? 2 : Math.min(gl.capabilities.getMaxAnisotropy(), 8);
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
      {/* Yellow Dashed Road Markings */}
      {dashTransforms.length > 0 && (
        <instancedMesh
          ref={dashRef}
          args={[assets.dashGeo, assets.dashMat, dashTransforms.length]}
          receiveShadow
          raycast={noopRaycast}
        />
      )}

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

      {/* Perimeter Green Seedbeds & Small Ornamental Trees along Boundary Wall */}
      {perimeterLandscaping.seedbeds.length > 0 && (
        <instancedMesh
          ref={seedbedRef}
          args={[assets.seedbedGeo, assets.seedbedMat, perimeterLandscaping.seedbeds.length]}
          receiveShadow
          frustumCulled={false}
          raycast={noopRaycast}
        />
      )}
      {perimeterLandscaping.trees.length > 0 && (
        <>
          <instancedMesh
            ref={borderTrunkRef}
            args={[assets.oliveTrunkGeo, assets.oliveTrunkMat, perimeterLandscaping.trees.length]}
            castShadow={!isMobile}
            frustumCulled={false}
            raycast={noopRaycast}
          />
          <instancedMesh
            ref={borderCrownRef}
            args={[assets.oliveCrownGeo, assets.oliveCrownMat, perimeterLandscaping.trees.length]}
            castShadow={!isMobile}
            receiveShadow
            frustumCulled={false}
            raycast={noopRaycast}
          />
        </>
      )}

      {/* Spaced Date Palm Trees (boulevard seedbeds + central spine avenue) */}
      {treeTransforms.palms.length > 0 && (
        <>
          <instancedMesh
            ref={avenueTrunkRef}
            args={[assets.palmTrunkGeo, assets.palmTrunkMat, treeTransforms.palms.length]}
            castShadow={!isMobile}
            frustumCulled={false}
            raycast={noopRaycast}
          />
          <instancedMesh
            ref={avenueCrownRef}
            args={[assets.palmCrownGeo, assets.palmCrownMat, treeTransforms.palms.length]}
            castShadow={!isMobile}
            receiveShadow
            frustumCulled={false}
            raycast={noopRaycast}
          />
        </>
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
