import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

function prepareForMerge(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const nonIndexed = geo.index ? geo.toNonIndexed() : geo.clone();
  nonIndexed.deleteAttribute('uv');
  if (!nonIndexed.getAttribute('normal')) {
    nonIndexed.computeVertexNormals();
  }
  geo.dispose();
  return nonIndexed;
}

function mergeClean(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const prepared = parts.map(prepareForMerge);
  const merged = mergeGeometries(prepared, false);
  for (const g of prepared) g.dispose();
  if (!merged) {
    throw new Error('Failed to merge foliage geometries');
  }
  merged.computeVertexNormals();
  return merged;
}

/**
 * Builds a realistic multi-branch trunk + 7-clump asymmetrical leafy canopy
 * for Mediterranean Olive / Oak trees.
 */
export function createOliveTreeGeometries(): {
  trunkGeo: THREE.BufferGeometry;
  crownGeo: THREE.BufferGeometry;
} {
  const trunkParts: THREE.BufferGeometry[] = [];

  const mainTrunk = new THREE.CylinderGeometry(0.32, 0.58, 3.1, 7);
  mainTrunk.translate(0, 1.55, 0);
  trunkParts.push(mainTrunk);

  const branches: Array<{ rx: number; rz: number; tx: number; tz: number; h: number }> = [
    { rx: 0.45, rz: 0.3, tx: -0.45, tz: 0.35, h: 1.9 },
    { rx: -0.4, rz: 0.38, tx: 0.5, tz: -0.3, h: 1.8 },
    { rx: 0.25, rz: -0.48, tx: 0.3, tz: 0.45, h: 1.75 },
  ];

  for (const b of branches) {
    const limb = new THREE.CylinderGeometry(0.14, 0.26, b.h, 6);
    limb.rotateX(b.rx);
    limb.rotateZ(b.rz);
    limb.translate(b.tx, 2.7, b.tz);
    trunkParts.push(limb);
  }

  const crownParts: THREE.BufferGeometry[] = [];
  const clumps: Array<[number, number, number, number, number, number]> = [
    [0, 5.1, 0, 2.35, 1.45, 2.35],
    [-1.45, 4.45, 0.85, 1.65, 1.2, 1.6],
    [1.4, 4.55, -0.75, 1.6, 1.15, 1.65],
    [0.75, 4.35, 1.35, 1.5, 1.15, 1.45],
    [-0.95, 4.65, -1.25, 1.55, 1.2, 1.5],
    [0.25, 5.85, -0.2, 1.45, 1.05, 1.45],
    [-0.45, 5.55, 0.45, 1.25, 0.95, 1.25],
  ];

  for (const [cx, cy, cz, sx, sy, sz] of clumps) {
    const puff = new THREE.IcosahedronGeometry(1, 1);
    puff.scale(sx, sy, sz);
    puff.rotateY(cx * 0.7 + cz * 0.4);
    puff.translate(cx, cy, cz);
    crownParts.push(puff);
  }

  return {
    trunkGeo: mergeClean(trunkParts),
    crownGeo: mergeClean(crownParts),
  };
}

/**
 * Builds a slender trunk + 4-tier tapering flame-shaped Italian Cypress canopy.
 */
export function createCypressTreeGeometries(): {
  trunkGeo: THREE.BufferGeometry;
  crownGeo: THREE.BufferGeometry;
} {
  const trunk = new THREE.CylinderGeometry(0.18, 0.34, 2.1, 6);
  trunk.translate(0, 1.05, 0);

  const crownParts: THREE.BufferGeometry[] = [];
  const tiers: Array<[number, number, number, number]> = [
    [1.45, 2.8, 3.0, 7],
    [1.35, 3.4, 4.9, 7],
    [1.05, 3.6, 6.9, 7],
    [0.68, 3.2, 8.9, 7],
  ];

  for (const [radius, height, cy, segs] of tiers) {
    const cone = new THREE.ConeGeometry(radius, height, segs);
    cone.translate(0, cy, 0);
    crownParts.push(cone);
  }

  return {
    trunkGeo: trunk,
    crownGeo: mergeClean(crownParts),
  };
}

/**
 * Builds a 3-blade crossed grass tuft with base-to-tip vertex shading
 * (dark emerald roots -> sunlit meadow green tips).
 */
export function createGrassTuftGeometry(): THREE.BufferGeometry {
  const bladeCount = 3;
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];

  const rootColor = new THREE.Color('#2c521d');
  const tipColor = new THREE.Color('#7db546');

  for (let i = 0; i < bladeCount; i++) {
    const angle = (i / bladeCount) * Math.PI;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);

    const halfBase = 0.48;
    const halfTop = 0.08;
    const height = 1.25 + (i % 2) * 0.25;
    const leanZ = 0.22;

    const p0: [number, number, number] = [-halfBase * cos, 0, -halfBase * sin];
    const p1: [number, number, number] = [halfBase * cos, 0, halfBase * sin];
    const p2: [number, number, number] = [
      halfTop * cos - leanZ * sin,
      height,
      halfTop * sin + leanZ * cos,
    ];
    const p3: [number, number, number] = [
      -halfTop * cos - leanZ * sin,
      height,
      -halfTop * sin + leanZ * cos,
    ];

    const nx = -sin;
    const ny = 0.3;
    const nz = cos;
    const nLen = Math.hypot(nx, ny, nz) || 1;
    const n: [number, number, number] = [nx / nLen, ny / nLen, nz / nLen];

    // Triangle 1: p0, p1, p2
    positions.push(...p0, ...p1, ...p2);
    normals.push(...n, ...n, ...n);
    colors.push(
      rootColor.r, rootColor.g, rootColor.b,
      rootColor.r, rootColor.g, rootColor.b,
      tipColor.r, tipColor.g, tipColor.b
    );

    // Triangle 2: p0, p2, p3
    positions.push(...p0, ...p2, ...p3);
    normals.push(...n, ...n, ...n);
    colors.push(
      rootColor.r, rootColor.g, rootColor.b,
      tipColor.r, tipColor.g, tipColor.b,
      tipColor.r, tipColor.g, tipColor.b
    );
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return geo;
}
