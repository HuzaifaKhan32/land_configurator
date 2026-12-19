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

/**
 * Builds a tall, lush low-poly Date Palm trunk + 18-frond 3-tier V-ribbon crown
 * tailored for mobile instancing.
 */
export function createDatePalmGeometries(): {
  trunkGeo: THREE.BufferGeometry;
  crownGeo: THREE.BufferGeometry;
} {
  const height = 12.8;
  const trunkCyl = new THREE.CylinderGeometry(0.2, 0.44, height, 6, 7);
  trunkCyl.translate(0, height * 0.5, 0);

  const trunkPos = trunkCyl.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < trunkPos.count; i++) {
    const y = trunkPos.getY(i);
    const t = Math.max(0, Math.min(1, y / height));
    const archX = Math.sin(t * Math.PI * 0.72) * 1.05 + t * t * 0.65;
    trunkPos.setX(i, trunkPos.getX(i) + archX);
  }
  trunkCyl.computeVertexNormals();

  const tipX = Math.sin(Math.PI * 0.72) * 1.05 + 0.65;
  const heartBulb = new THREE.DodecahedronGeometry(0.58, 0);
  heartBulb.translate(tipX, 12.65, 0);

  const trunkGeo = mergeClean([trunkCyl, heartBulb]);

  // Build 18 lush arched V-folded palm fronds across 3 radiating tiers
  const crownParts: THREE.BufferGeometry[] = [];
  const frondSpecs: Array<{ yaw: number; pitch: number; length: number; droop: number; width: number }> = [
    // Lower skirt: 7 wide arching fronds
    ...Array.from({ length: 7 }, (_, i) => ({
      yaw: (i / 7) * Math.PI * 2 + 0.08,
      pitch: 0.08 + (i % 2) * 0.08,
      length: 4.7 + (i % 3) * 0.2,
      droop: 2.35,
      width: 0.78,
    })),
    // Mid crown: 7 balanced fronds
    ...Array.from({ length: 7 }, (_, i) => ({
      yaw: (i / 7) * Math.PI * 2 + 0.48,
      pitch: 0.42 + (i % 2) * 0.1,
      length: 4.2 + (i % 3) * 0.175,
      droop: 1.45,
      width: 0.72,
    })),
    // Upper tuft: 4 steep sunlit fronds
    ...Array.from({ length: 4 }, (_, i) => ({
      yaw: (i / 4) * Math.PI * 2 + 0.34,
      pitch: 0.88 + (i % 2) * 0.1,
      length: 3.2 + (i % 2) * 0.2,
      droop: 0.68,
      width: 0.58,
    })),
  ];

  const origin = new THREE.Vector3(tipX, 12.7, 0);
  const segCount = 3;

  for (const spec of frondSpecs) {
    const cosY = Math.cos(spec.yaw);
    const sinY = Math.sin(spec.yaw);
    const verts: number[] = [];

    const evalSpine = (t: number): THREE.Vector3 => {
      const horiz = t * spec.length;
      const vert = Math.sin(t * Math.PI * 0.5) * (spec.length * Math.sin(spec.pitch)) - t * t * spec.droop;
      return new THREE.Vector3(
        origin.x + horiz * cosY,
        origin.y + vert,
        origin.z + horiz * sinY
      );
    };

    const sideDir = new THREE.Vector3(-sinY, 0, cosY);

    for (let s = 0; s < segCount; s++) {
      const t0 = s / segCount;
      const t1 = (s + 1) / segCount;

      const c0 = evalSpine(t0);
      const c1 = evalSpine(t1);

      const w0 = spec.width * (1 - t0 * 0.72) * (t0 === 0 ? 0.45 : 1);
      const w1 = spec.width * (1 - t1 * 0.92);
      const drop0 = 0.18 * w0;
      const drop1 = 0.18 * w1;

      const l0 = c0.clone().addScaledVector(sideDir, w0);
      l0.y -= drop0;
      const r0 = c0.clone().addScaledVector(sideDir, -w0);
      r0.y -= drop0;

      const l1 = c1.clone().addScaledVector(sideDir, w1);
      l1.y -= drop1;
      const r1 = c1.clone().addScaledVector(sideDir, -w1);
      r1.y -= drop1;

      // Left wing (2 triangles)
      verts.push(c0.x, c0.y, c0.z, l0.x, l0.y, l0.z, l1.x, l1.y, l1.z);
      verts.push(c0.x, c0.y, c0.z, l1.x, l1.y, l1.z, c1.x, c1.y, c1.z);

      // Right wing (2 triangles)
      verts.push(c0.x, c0.y, c0.z, r1.x, r1.y, r1.z, r0.x, r0.y, r0.z);
      verts.push(c0.x, c0.y, c0.z, c1.x, c1.y, c1.z, r1.x, r1.y, r1.z);
    }

    const frondGeo = new THREE.BufferGeometry();
    frondGeo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    frondGeo.computeVertexNormals();
    crownParts.push(frondGeo);
  }

  return {
    trunkGeo,
    crownGeo: mergeClean(crownParts),
  };
}

/**
 * Builds a gnarled desert Acacia / Prosopis tree with crooked branching limbs
 * and a wide, flat-topped asymmetric umbrella canopy.
 */
export function createDesertAcaciaGeometries(): {
  trunkGeo: THREE.BufferGeometry;
  crownGeo: THREE.BufferGeometry;
} {
  const trunkParts: THREE.BufferGeometry[] = [];

  const mainTrunk = new THREE.CylinderGeometry(0.22, 0.38, 2.5, 5);
  mainTrunk.translate(0, 1.25, 0);
  trunkParts.push(mainTrunk);

  const branches: Array<{ rx: number; rz: number; ry: number; tx: number; tz: number }> = [
    { rx: 0.56, rz: 0.25, ry: 0.2, tx: -0.35, tz: 0.42 },
    { rx: -0.42, rz: -0.52, ry: 1.9, tx: 0.48, tz: -0.32 },
    { rx: -0.24, rz: 0.58, ry: 3.8, tx: -0.42, tz: -0.38 },
  ];

  for (const b of branches) {
    const limb = new THREE.CylinderGeometry(0.11, 0.19, 1.9, 5);
    limb.rotateX(b.rx);
    limb.rotateZ(b.rz);
    limb.rotateY(b.ry);
    limb.translate(b.tx, 2.85, b.tz);
    trunkParts.push(limb);
  }

  const crownParts: THREE.BufferGeometry[] = [];
  const lobes: Array<[number, number, number, number, number, number, number]> = [
    [0, 3.72, 0, 2.5, 0.72, 2.35, 0.2],
    [-1.45, 3.55, 0.75, 1.95, 0.62, 1.8, 0.9],
    [1.5, 3.6, -0.65, 2.05, 0.65, 1.85, 1.7],
    [0.45, 3.92, 1.15, 1.75, 0.58, 1.7, 2.4],
    [-0.6, 3.85, -1.2, 1.85, 0.6, 1.75, 3.1],
  ];

  for (const [cx, cy, cz, sx, sy, sz, rot] of lobes) {
    const lobe = new THREE.IcosahedronGeometry(1, 1);
    lobe.scale(sx, sy, sz);
    lobe.rotateY(rot);
    lobe.translate(cx, cy, cz);
    crownParts.push(lobe);
  }

  return {
    trunkGeo: mergeClean(trunkParts),
    crownGeo: mergeClean(crownParts),
  };
}

/**
 * Builds a faceted, weathered sandstone boulder with flattened base so rocks sit
 * firmly embedded in desert dunes.
 */
export function createDesertRockGeometry(): THREE.BufferGeometry {
  const base = new THREE.DodecahedronGeometry(1, 1);
  const geo = base.toNonIndexed();
  base.dispose();
  geo.deleteAttribute('uv');

  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const strata =
      0.86 +
      0.16 * Math.sin(x * 3.1 + z * 2.3) +
      0.12 * Math.cos(y * 4.2 - x * 1.9);

    x *= strata * 1.15;
    y *= strata * 0.58;
    z *= strata * 0.95;

    if (y < -0.18) {
      y = -0.18;
    }

    pos.setXYZ(i, x, y, z);
  }

  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a low arid desert scrub cluster (~0.75m tall, ~1.4m wide) from
 * 4 overlapping irregular tufts.
 */
export function createDesertShrubGeometry(): THREE.BufferGeometry {
  const tufts: Array<[number, number, number, number, number, number, number]> = [
    [0, 0.38, 0, 0.72, 0.48, 0.68, 0.1],
    [-0.36, 0.3, 0.22, 0.54, 0.38, 0.52, 1.1],
    [0.34, 0.32, -0.18, 0.56, 0.4, 0.5, 2.2],
    [0.08, 0.46, 0.26, 0.48, 0.42, 0.46, 0.7],
  ];

  const parts: THREE.BufferGeometry[] = [];
  for (const [cx, cy, cz, sx, sy, sz, rot] of tufts) {
    const tuft = new THREE.IcosahedronGeometry(0.6, 0);
    tuft.scale(sx / 0.6, sy / 0.6, sz / 0.6);
    tuft.rotateY(rot);
    tuft.translate(cx, cy, cz);
    parts.push(tuft);
  }

  return mergeClean(parts);
}

/**
 * Builds a low-poly walled rural desert house compound (`16m x 13m` courtyard
 * with front gate gap, modern flat-roofed main volume, secondary wing, roof
 * parapet walls, dark trim/frames, shade pergola beams, and rooftop water tank).
 */
export function createRuralDesertHouseGeometries(): {
  wallGeo: THREE.BufferGeometry;
  trimGeo: THREE.BufferGeometry;
} {
  const wallParts: THREE.BufferGeometry[] = [];
  const trimParts: THREE.BufferGeometry[] = [];

  const addBox = (
    target: THREE.BufferGeometry[],
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number
  ) => {
    const b = new THREE.BoxGeometry(w, h, d);
    b.translate(x, y, z);
    target.push(b);
  };

  // Perimeter boundary walls (16m wide X, 13m deep Z, 2.1m tall, 0.45m thick)
  const wallH = 2.1;
  const wallT = 0.45;
  // Back wall (-Z)
  addBox(wallParts, 16, wallH, wallT, 0, wallH * 0.5, -6.5 + wallT * 0.5);
  // Left wall (-X)
  addBox(wallParts, wallT, wallH, 13, -8 + wallT * 0.5, wallH * 0.5, 0);
  // Right wall (+X)
  addBox(wallParts, wallT, wallH, 13, 8 - wallT * 0.5, wallH * 0.5, 0);
  // Front wall (+Z) split with a 4m wide gate opening centered at x = 2
  // Left front segment: x from -8 to 0 (width 8)
  addBox(wallParts, 8, wallH, wallT, -4, wallH * 0.5, 6.5 - wallT * 0.5);
  // Right front segment: x from 4 to 8 (width 4)
  addBox(wallParts, 4, wallH, wallT, 6, wallH * 0.5, 6.5 - wallT * 0.5);

  // Main flat-roofed house (10.5m x 6.8m x 4.0m) anchored near back-left corner
  addBox(wallParts, 10.5, 4.0, 6.8, -2.0, 2.0, -2.5);
  // Roof parapet rim (+0.65m)
  addBox(wallParts, 10.5, 0.65, 0.4, -2.0, 4.325, -5.7);
  addBox(wallParts, 10.5, 0.65, 0.4, -2.0, 4.325, 0.7);
  addBox(wallParts, 0.4, 0.65, 6.8, -7.05, 4.325, -2.5);
  addBox(wallParts, 0.4, 0.65, 6.8, 3.05, 4.325, -2.5);

  // Secondary side wing (4.8m x 4.2m x 3.2m)
  addBox(wallParts, 4.8, 3.2, 4.2, 5.1, 1.6, -3.7);
  // Secondary parapet rim
  addBox(wallParts, 4.8, 0.5, 0.35, 5.1, 3.45, -5.625);
  addBox(wallParts, 4.8, 0.5, 0.35, 5.1, 3.45, -1.775);
  addBox(wallParts, 0.35, 0.5, 4.2, 7.325, 3.45, -3.7);

  // Dark trim: front door & window frames/lintels
  addBox(trimParts, 2.4, 2.2, 0.2, -1.6, 1.1, 0.96);
  addBox(trimParts, 2.2, 1.25, 0.2, -4.9, 2.15, 0.96);
  addBox(trimParts, 1.8, 1.25, 0.2, 1.3, 2.15, 0.96);
  addBox(trimParts, 1.9, 1.15, 0.2, 5.1, 1.8, -1.55);
  addBox(trimParts, 0.2, 1.15, 2.2, 3.3, 2.15, -2.6);

  // Front gate posts & dark metal cross-bars
  addBox(trimParts, 0.62, 2.55, 0.62, 0.0, 1.275, 6.27);
  addBox(trimParts, 0.62, 2.55, 0.62, 4.0, 1.275, 6.27);
  addBox(trimParts, 3.8, 0.16, 0.16, 2.0, 1.75, 6.27);
  addBox(trimParts, 3.8, 0.16, 0.16, 2.0, 0.95, 6.27);

  // Rooftop shade pergola beams
  addBox(trimParts, 0.22, 1.9, 0.22, -5.8, 4.95, -4.8);
  addBox(trimParts, 0.22, 1.9, 0.22, -1.2, 4.95, -4.8);
  addBox(trimParts, 0.22, 1.9, 0.22, -5.8, 4.95, -0.8);
  addBox(trimParts, 0.22, 1.9, 0.22, -1.2, 4.95, -0.8);
  for (let i = 0; i < 4; i++) {
    addBox(trimParts, 5.1, 0.16, 0.24, -3.5, 5.92, -4.6 + i * 1.2);
  }

  // Rooftop water tank on secondary wing
  const tank = new THREE.CylinderGeometry(0.65, 0.65, 1.15, 8);
  tank.translate(5.8, 3.775, -4.4);
  trimParts.push(tank);

  return {
    wallGeo: mergeClean(wallParts),
    trimGeo: mergeClean(trimParts),
  };
}
