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

function applyVertexColorGradient(
  geo: THREE.BufferGeometry,
  colorFn: (x: number, y: number, z: number, out: THREE.Color) => void
): THREE.BufferGeometry {
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    colorFn(pos.getX(i), pos.getY(i), pos.getZ(i), tmp);
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

function mergeColored(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const prepared = parts.map((geo) => {
    const nonIndexed = geo.index ? geo.toNonIndexed() : geo.clone();
    nonIndexed.deleteAttribute('uv');
    if (!nonIndexed.getAttribute('normal')) {
      nonIndexed.computeVertexNormals();
    }
    if (!nonIndexed.getAttribute('color')) {
      const count = nonIndexed.getAttribute('position').count;
      const white = new Float32Array(count * 3).fill(1);
      nonIndexed.setAttribute('color', new THREE.BufferAttribute(white, 3));
    }
    geo.dispose();
    return nonIndexed;
  });
  const merged = mergeGeometries(prepared, false);
  for (const g of prepared) g.dispose();
  if (!merged) {
    throw new Error('Failed to merge colored foliage geometries');
  }
  merged.computeBoundingBox();
  const minY = merged.boundingBox ? merged.boundingBox.min.y : 0;
  if (Math.abs(minY) > 1e-5) {
    merged.translate(0, -minY, 0);
  }
  merged.computeVertexNormals();
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

function displaceOrganicPuff(geo: THREE.BufferGeometry, seed: number, amp = 0.12): void {
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const wobble =
      0.94 +
      amp * Math.sin(x * 3.1 + seed) * Math.cos(z * 2.7 - seed * 0.7) +
      amp * 0.65 * Math.cos(y * 3.9 + x * 2.2 + seed * 1.3);
    pos.setXYZ(i, x * wobble, y * wobble, z * wobble);
  }
  geo.computeVertexNormals();
}

/**
 * Custom Asset 1 — Lush Shade Tree (~8.5m tall, ~6.8m wide, minY = 0).
 * Tapered trunk + 4 diverging upper limbs + 8 overlapping organically displaced puffs
 * in natural desaturated Mediterranean/Pakistani greens (no cartoon parrot green).
 */
export function createCustomShadeTreeGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const cBark = new THREE.Color('#614c38');
  const cBarkDark = new THREE.Color('#473626');
  const cUnder = new THREE.Color('#2c4420');
  const cCore = new THREE.Color('#3d5a2b');
  const cMid = new THREE.Color('#527238');
  const cTop = new THREE.Color('#688444');

  const trunk = new THREE.CylinderGeometry(0.3, 0.54, 2.9, 5);
  trunk.translate(0, 1.45, 0);
  applyVertexColorGradient(trunk, (_x, y, _z, out) => {
    const t = Math.max(0, Math.min(1, y / 2.9));
    out.copy(cBarkDark).lerp(cBark, 0.3 + 0.65 * t);
    if (t > 0.78) out.lerp(cBarkDark, (t - 0.78) * 1.8);
  });
  parts.push(trunk);

  const limbs: Array<{ rx: number; rz: number; tx: number; tz: number; h: number }> = [
    { rx: 0.45, rz: 0.3, tx: -0.52, tz: 0.38, h: 2.0 },
    { rx: -0.38, rz: 0.44, tx: 0.54, tz: -0.32, h: 1.95 },
    { rx: 0.25, rz: -0.46, tx: 0.32, tz: 0.48, h: 1.85 },
  ];
  for (const b of limbs) {
    const limb = new THREE.CylinderGeometry(0.14, 0.25, b.h, 4);
    limb.rotateX(b.rx);
    limb.rotateZ(b.rz);
    limb.translate(b.tx, 3.05, b.tz);
    applyVertexColorGradient(limb, (_x, y, _z, out) => {
      const t = Math.max(0, Math.min(1, (y - 2.0) / 2.0));
      out.copy(cBark).lerp(cBarkDark, 0.22 + t * 0.42);
    });
    parts.push(limb);
  }

  const puffs: Array<[number, number, number, number, number, number, number]> = [
    [0.0, 5.75, 0.0, 2.42, 1.58, 2.32, 0.4],
    [-1.78, 4.95, 0.96, 1.82, 1.24, 1.72, 1.6],
    [1.76, 5.08, -0.84, 1.76, 1.22, 1.8, 2.8],
    [0.88, 4.82, 1.65, 1.68, 1.18, 1.62, 4.0],
    [-1.12, 5.2, -1.48, 1.72, 1.22, 1.68, 5.2],
    [0.24, 6.95, -0.18, 1.76, 1.18, 1.68, 6.4],
  ];

  for (const [cx, cy, cz, sx, sy, sz, seed] of puffs) {
    const puff = new THREE.OctahedronGeometry(1, 1);
    displaceOrganicPuff(puff, seed, 0.12);
    puff.scale(sx, sy, sz);
    puff.rotateY(seed * 0.55);
    puff.translate(cx, cy, cz);
    applyVertexColorGradient(puff, (x, y, z, out) => {
      const h = Math.max(0, Math.min(1, (y - 3.6) / 4.7));
      const r = Math.hypot(x, z) / 3.5;
      const shade = Math.max(0, Math.min(1, h * 0.74 + r * 0.18 + (x * 0.08 + z * 0.06)));
      if (shade < 0.3) {
        out.copy(cUnder).lerp(cCore, shade / 0.3);
      } else if (shade < 0.65) {
        out.copy(cCore).lerp(cMid, (shade - 0.3) / 0.35);
      } else {
        out.copy(cMid).lerp(cTop, (shade - 0.65) / 0.35);
      }
      if (y < 4.9 && r < 0.45) out.lerp(cUnder, 0.42);
    });
    parts.push(puff);
  }

  return mergeColored(parts);
}

/**
 * Custom Asset 2 — Spreading Acacia Tree (~7.2m tall, ~8.2m wide, minY = 0).
 * Gnarled multi-branch trunk + 4 spreading boughs + 7 flattened umbrella lobes
 * suited for authentic Pakistani semi-jungle silhouettes.
 */
export function createCustomAcaciaTreeGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const cBark = new THREE.Color('#594532');
  const cBarkDark = new THREE.Color('#423223');
  const cUnder = new THREE.Color('#2f4722');
  const cMid = new THREE.Color('#466130');
  const cTop = new THREE.Color('#5f7840');

  const mainTrunk = new THREE.CylinderGeometry(0.24, 0.44, 3.0, 5);
  mainTrunk.rotateZ(0.08);
  mainTrunk.translate(0.12, 1.5, 0);
  applyVertexColorGradient(mainTrunk, (_x, y, _z, out) => {
    const t = Math.max(0, Math.min(1, y / 3.0));
    out.copy(cBarkDark).lerp(cBark, 0.3 + 0.65 * t);
  });
  parts.push(mainTrunk);

  const boughs: Array<{ rx: number; rz: number; tx: number; ty: number; tz: number; h: number }> = [
    { rx: 0.58, rz: 0.32, tx: -0.78, ty: 3.45, tz: 0.62, h: 2.5 },
    { rx: -0.45, rz: -0.58, tx: 0.92, ty: 3.55, tz: -0.48, h: 2.65 },
    { rx: -0.26, rz: 0.62, tx: -0.82, ty: 3.6, tz: -0.64, h: 2.45 },
  ];
  for (const b of boughs) {
    const limb = new THREE.CylinderGeometry(0.11, 0.2, b.h, 4);
    limb.rotateX(b.rx);
    limb.rotateZ(b.rz);
    limb.translate(b.tx, b.ty, b.tz);
    applyVertexColorGradient(limb, (_x, y, _z, out) => {
      const t = Math.max(0, Math.min(1, (y - 2.4) / 2.6));
      out.copy(cBark).lerp(cBarkDark, 0.2 + t * 0.35);
    });
    parts.push(limb);
  }

  const lobes: Array<[number, number, number, number, number, number, number]> = [
    [0.0, 5.5, 0.0, 2.95, 0.94, 2.75, 0.5],
    [-2.1, 5.15, 1.15, 2.28, 0.8, 2.08, 1.7],
    [2.18, 5.25, -0.95, 2.38, 0.84, 2.15, 2.9],
    [-1.4, 5.3, -1.6, 2.08, 0.76, 1.98, 4.1],
    [0.35, 6.2, 0.45, 2.2, 0.78, 2.08, 6.5],
  ];

  for (const [cx, cy, cz, sx, sy, sz, seed] of lobes) {
    const lobe = new THREE.OctahedronGeometry(1, 1);
    displaceOrganicPuff(lobe, seed, 0.14);
    lobe.scale(sx, sy, sz);
    lobe.rotateY(seed * 0.45);
    lobe.translate(cx, cy, cz);
    applyVertexColorGradient(lobe, (x, y, z, out) => {
      const h = Math.max(0, Math.min(1, (y - 4.4) / 2.6));
      const r = Math.hypot(x, z) / 4.2;
      const shade = Math.max(0, Math.min(1, h * 0.78 + r * 0.16));
      if (shade < 0.45) {
        out.copy(cUnder).lerp(cMid, shade / 0.45);
      } else {
        out.copy(cMid).lerp(cTop, (shade - 0.45) / 0.55);
      }
    });
    parts.push(lobe);
  }

  return mergeColored(parts);
}

/**
 * Custom Asset 3 — Lush Ground-Hugging Bush (~2.8m wide x 1.35m tall, minY = 0).
 * 6 overlapping displaced organic lobes in natural muted forest greens.
 */
export function createCustomLushBushGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const cBase = new THREE.Color('#28401d');
  const cMid = new THREE.Color('#3f5c2c');
  const cTop = new THREE.Color('#59753c');

  const lobes: Array<[number, number, number, number, number, number, number]> = [
    [0.0, 0.52, 0.0, 1.08, 0.7, 1.02, 0.4],
    [-0.78, 0.44, 0.4, 0.82, 0.6, 0.78, 1.5],
    [0.76, 0.46, -0.34, 0.84, 0.64, 0.8, 2.7],
    [0.12, 0.6, 0.62, 0.76, 0.68, 0.74, 3.9],
  ];

  for (const [cx, cy, cz, sx, sy, sz, seed] of lobes) {
    const lobe = new THREE.IcosahedronGeometry(1, 0);
    displaceOrganicPuff(lobe, seed, 0.13);
    lobe.scale(sx, sy, sz);
    lobe.rotateY(seed * 0.65);
    lobe.translate(cx, cy, cz);
    applyVertexColorGradient(lobe, (_x, y, _z, out) => {
      const h = Math.max(0, Math.min(1, y / 1.32));
      if (h < 0.42) {
        out.copy(cBase).lerp(cMid, h / 0.42);
      } else {
        out.copy(cMid).lerp(cTop, (h - 0.42) / 0.58);
      }
    });
    parts.push(lobe);
  }

  return mergeColored(parts);
}

/**
 * Custom Asset 4 — Wild Self-Grown Accidental Plant (~2.2m wide x 1.15m tall, minY = 0).
 * 13 radiating arched wild reed/grass blades + 3 low ragged wild scrub tufts in
 * drier natural wild olive-sage-khaki tones for authentic semi-jungle edges.
 */
export function createWildAccidentalPlantGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const cBase = new THREE.Color('#455828');
  const cMid = new THREE.Color('#5e6e38');
  const cTip = new THREE.Color('#7a8046');

  const bladeCount = 7;
  for (let i = 0; i < bladeCount; i++) {
    const yaw = (i / bladeCount) * Math.PI * 2 + (i % 2) * 0.16;
    const len = 0.72 + ((i * 37) % 10) * 0.045;
    const bend = 0.44 + (i % 3) * 0.14;
    const w0 = 0.135 + (i % 2) * 0.03;
    const w1 = w0 * 0.58;
    const rStart = 0.08 + (i % 3) * 0.07;

    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const sideX = -sinY;
    const sideZ = cosY;

    const p0x = cosY * rStart;
    const p0z = sinY * rStart;
    const p1x = cosY * (rStart + len * 0.48);
    const p1y = len * 0.64;
    const p1z = sinY * (rStart + len * 0.48);
    const p2x = cosY * (rStart + len * (0.72 + bend * 0.42));
    const p2y = len * (1.02 - bend * 0.25);
    const p2z = sinY * (rStart + len * (0.72 + bend * 0.42));

    const verts = new Float32Array([
      // Lower quad
      p0x - sideX * w0, 0.0, p0z - sideZ * w0,
      p0x + sideX * w0, 0.0, p0z + sideZ * w0,
      p1x + sideX * w1, p1y, p1z + sideZ * w1,
      p0x - sideX * w0, 0.0, p0z - sideZ * w0,
      p1x + sideX * w1, p1y, p1z + sideZ * w1,
      p1x - sideX * w1, p1y, p1z - sideZ * w1,
      // Upper tapered tip triangle
      p1x - sideX * w1, p1y, p1z - sideZ * w1,
      p1x + sideX * w1, p1y, p1z + sideZ * w1,
      p2x, p2y, p2z,
    ]);
    const colors = new Float32Array([
      cBase.r, cBase.g, cBase.b,
      cBase.r, cBase.g, cBase.b,
      cMid.r, cMid.g, cMid.b,
      cBase.r, cBase.g, cBase.b,
      cMid.r, cMid.g, cMid.b,
      cMid.r, cMid.g, cMid.b,
      cMid.r, cMid.g, cMid.b,
      cMid.r, cMid.g, cMid.b,
      cTip.r, cTip.g, cTip.b,
    ]);

    const bladeGeo = new THREE.BufferGeometry();
    bladeGeo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    bladeGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    bladeGeo.computeVertexNormals();
    parts.push(bladeGeo);
  }

  const tufts: Array<[number, number, number, number, number, number, number]> = [
    [0.0, 0.2, 0.0, 0.56, 0.3, 0.52, 0.8],
    [-0.34, 0.16, 0.24, 0.44, 0.24, 0.4, 2.1],
  ];
  for (const [cx, cy, cz, sx, sy, sz, seed] of tufts) {
    const t = new THREE.OctahedronGeometry(1, 0);
    displaceOrganicPuff(t, seed, 0.16);
    t.scale(sx, sy, sz);
    t.rotateY(seed);
    t.translate(cx, cy, cz);
    applyVertexColorGradient(t, (_x, y, _z, out) => {
      const h = Math.max(0, Math.min(1, y / 0.5));
      if (h < 0.5) out.copy(cBase).lerp(cMid, h / 0.5);
      else out.copy(cMid).lerp(cTip, (h - 0.5) / 0.5);
    });
    parts.push(t);
  }

  return mergeColored(parts);
}

function mergeCleanKeepUv(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const prepared = parts.map((geo) => {
    const nonIndexed = geo.index ? geo.toNonIndexed() : geo.clone();
    if (!nonIndexed.getAttribute('normal')) {
      nonIndexed.computeVertexNormals();
    }
    geo.dispose();
    return nonIndexed;
  });
  const merged = mergeGeometries(prepared, false);
  for (const g of prepared) g.dispose();
  if (!merged) {
    throw new Error('Failed to merge UV foliage geometries');
  }
  merged.computeBoundingBox();
  const minY = merged.boundingBox ? merged.boundingBox.min.y : 0;
  if (Math.abs(minY) > 1e-5) {
    merged.translate(0, -minY, 0);
  }
  merged.computeVertexNormals();
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Builds a lush 6-card domed alpha-cutout leafy bush (~2.4m wide x 1.45m tall,
 * minY = 0, full [0..1] UVs, 48 triangles max) so bushes look full from both
 * 3D View and 90° Top View.
 */
export function createAlphaBushGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const specs: Array<{ yaw: number; tiltX: number; shiftY: number; w: number; h: number }> = [
    { yaw: 0.0, tiltX: 0.22, shiftY: 0.0, w: 2.4, h: 1.45 },
    { yaw: Math.PI / 6, tiltX: -0.24, shiftY: 0.02, w: 2.3, h: 1.4 },
    { yaw: Math.PI / 3, tiltX: 0.26, shiftY: 0.0, w: 2.35, h: 1.42 },
    { yaw: Math.PI / 2, tiltX: -0.22, shiftY: 0.03, w: 2.3, h: 1.38 },
    { yaw: (Math.PI * 2) / 3, tiltX: 0.24, shiftY: 0.0, w: 2.25, h: 1.36 },
    { yaw: (Math.PI * 5) / 6, tiltX: -0.2, shiftY: 0.02, w: 2.2, h: 1.32 },
  ];

  for (const s of specs) {
    const plane = new THREE.PlaneGeometry(s.w, s.h, 2, 2);
    const pos = plane.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const nx = x / (s.w * 0.5);
      const ny = y / (s.h * 0.5);
      const zCurve = (1 - nx * nx * 0.65 - ny * ny * 0.45) * 0.34;
      pos.setZ(i, zCurve);
    }
    plane.translate(0, s.h * 0.5 + s.shiftY, 0);
    plane.rotateX(s.tiltX);
    plane.rotateY(s.yaw);
    parts.push(plane);
  }

  return mergeCleanKeepUv(parts);
}

/**
 * Builds a 3-card crossed curved wild grass tuft (~2.2m wide x 0.95m tall,
 * minY = 0, full [0..1] UVs, 12 triangles) for lush roadside & meadow ground plants.
 */
export function createGrassTuftGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 3; i++) {
    const plane = new THREE.PlaneGeometry(2.2, 0.95, 2, 1);
    const pos = plane.getAttribute('position') as THREE.BufferAttribute;
    for (let v = 0; v < pos.count; v++) {
      const x = pos.getX(v);
      const y = pos.getY(v);
      const nx = x / 1.1;
      const topT = (y + 0.475) / 0.95;
      // Gentle outward bend at top tips so blades catch sunlight naturally
      pos.setZ(v, (1 - nx * nx * 0.7) * 0.14 + topT * topT * 0.12);
    }
    plane.translate(0, 0.475, 0);
    plane.rotateY((i / 3) * Math.PI);
    parts.push(plane);
  }
  return mergeCleanKeepUv(parts);
}

/**
 * Builds a minimal 2-quad crossed upright billboard (12m wide x 9m tall, minY = 0,
 * full [0..1] UVs, 4 triangles) for distant Zone F hill ridge canopy silhouettes.
 */
export function createHillBillboardGeometry(): THREE.BufferGeometry {
  const q1 = new THREE.PlaneGeometry(12, 9, 1, 1);
  q1.translate(0, 4.5, 0);

  const q2 = new THREE.PlaneGeometry(12, 9, 1, 1);
  q2.translate(0, 4.5, 0);
  q2.rotateY(Math.PI * 0.5);

  return mergeCleanKeepUv([q1, q2]);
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

  const mainTrunk = new THREE.CylinderGeometry(0.32, 0.58, 3.1, 5);
  mainTrunk.translate(0, 1.55, 0);
  trunkParts.push(mainTrunk);

  const branches: Array<{ rx: number; rz: number; tx: number; tz: number; h: number }> = [
    { rx: 0.45, rz: 0.3, tx: -0.45, tz: 0.35, h: 1.9 },
    { rx: -0.4, rz: 0.38, tx: 0.5, tz: -0.3, h: 1.8 },
    { rx: 0.25, rz: -0.48, tx: 0.3, tz: 0.45, h: 1.75 },
  ];

  for (const b of branches) {
    const limb = new THREE.CylinderGeometry(0.14, 0.26, b.h, 5);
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
  ];

  for (const [cx, cy, cz, sx, sy, sz] of clumps) {
    const puff = new THREE.IcosahedronGeometry(1, 0);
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
 * Builds a tall, lush low-poly Date Palm trunk + 11-frond 2-tier V-ribbon crown
 * tailored for fast mobile instancing.
 */
export function createDatePalmGeometries(): {
  trunkGeo: THREE.BufferGeometry;
  crownGeo: THREE.BufferGeometry;
} {
  const height = 12.2;
  const trunkCyl = new THREE.CylinderGeometry(0.2, 0.44, height, 6, 6);
  trunkCyl.translate(0, height * 0.5, 0);

  const trunkPos = trunkCyl.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < trunkPos.count; i++) {
    const y = trunkPos.getY(i);
    const t = Math.max(0, Math.min(1, y / height));
    const archX = Math.sin(t * Math.PI * 0.72) * 0.98 + t * t * 0.6;
    trunkPos.setX(i, trunkPos.getX(i) + archX);
  }
  trunkCyl.computeVertexNormals();

  const tipX = Math.sin(Math.PI * 0.72) * 0.98 + 0.6;
  const heartBulb = new THREE.DodecahedronGeometry(0.56, 0);
  heartBulb.translate(tipX, 12.05, 0);

  const trunkGeo = mergeClean([trunkCyl, heartBulb]);

  // Build 11 fuller arched V-folded palm fronds across 2 balanced tiers
  const crownParts: THREE.BufferGeometry[] = [];
  const frondSpecs: Array<{ yaw: number; pitch: number; length: number; droop: number; width: number }> = [
    // Lower tier: 6 wide arching fronds
    ...Array.from({ length: 6 }, (_, i) => ({
      yaw: (i / 6) * Math.PI * 2 + 0.08,
      pitch: 0.12 + (i % 2) * 0.08,
      length: 4.85 + (i % 3) * 0.2,
      droop: 2.25,
      width: 0.88,
    })),
    // Upper/mid tier: 5 fuller sunlit fronds
    ...Array.from({ length: 5 }, (_, i) => ({
      yaw: (i / 5) * Math.PI * 2 + 0.38,
      pitch: 0.58 + (i % 2) * 0.16,
      length: 3.95 + (i % 2) * 0.28,
      droop: 1.15,
      width: 0.78,
    })),
  ];

  const origin = new THREE.Vector3(tipX, 12.1, 0);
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
    const lobe = new THREE.IcosahedronGeometry(1, 0);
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
  const base = new THREE.DodecahedronGeometry(1, 0);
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

export interface MountainClusterSpec {
  x: number;
  z: number;
  wx: number;
  wz: number;
  height: number;
  segs: number;
  mobileSegs: number;
  yaw: number;
  seed: number;
}

const SCULPTED_MOUNTAIN_CLUSTERS: MountainClusterSpec[] = [
  // Top-Left range behind logo & NW road
  { x: -495, z: 455, wx: 440, wz: 420, height: 76, segs: 64, mobileSegs: 36, yaw: 0.35, seed: 11.3 },
  // Top-Center-Left/North range between NW highway & W/NW collector
  { x: -595, z: -75, wx: 420, wz: 580, height: 72, segs: 64, mobileSegs: 36, yaw: -0.18, seed: 27.9 },
  // Top-Right range above Al Jannat Village & Reset View
  { x: -275, z: -575, wx: 520, wz: 460, height: 78, segs: 64, mobileSegs: 36, yaw: -0.52, seed: 43.1 },
  // Far-East distant ridge
  { x: 115, z: -760, wx: 420, wz: 320, height: 60, segs: 48, mobileSegs: 28, yaw: 0.22, seed: 61.7 },
  // Mid-distance sculpted foothills
  { x: -255, z: 375, wx: 180, wz: 170, height: 22, segs: 32, mobileSegs: 20, yaw: 0.4, seed: 79.4 },
  { x: -215, z: -345, wx: 165, wz: 155, height: 18, segs: 32, mobileSegs: 20, yaw: -0.45, seed: 95.8 },
];

// Fast deterministic 2D gradient noise + multi-octave fBM & ridged multifractal noise
function hashGrad2(ix: number, iz: number, seed: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(seed | 0, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return (n ^ (n >>> 16)) & 7;
}

const GRAD_2D: Array<[number, number]> = [
  [1, 0], [-1, 0], [0, 1], [0, -1],
  [0.7071, 0.7071], [-0.7071, 0.7071], [0.7071, -0.7071], [-0.7071, -0.7071],
];

function noise2D(x: number, z: number, seed = 17): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const v = fz * fz * fz * (fz * (fz * 6 - 15) + 10);

  const g00 = GRAD_2D[hashGrad2(ix, iz, seed)];
  const g10 = GRAD_2D[hashGrad2(ix + 1, iz, seed)];
  const g01 = GRAD_2D[hashGrad2(ix, iz + 1, seed)];
  const g11 = GRAD_2D[hashGrad2(ix + 1, iz + 1, seed)];

  const n00 = g00[0] * fx + g00[1] * fz;
  const n10 = g10[0] * (fx - 1) + g10[1] * fz;
  const n01 = g01[0] * fx + g01[1] * (fz - 1);
  const n11 = g11[0] * (fx - 1) + g11[1] * (fz - 1);

  const nx0 = n00 + (n10 - n00) * u;
  const nx1 = n01 + (n11 - n01) * u;
  return nx0 + (nx1 - nx0) * v;
}

function fbm2D(x: number, z: number, octaves = 5, seed = 17): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1.0;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += noise2D(x * freq, z * freq, seed + i * 31) * amp;
    norm += amp;
    freq *= 2.04;
    amp *= 0.49;
  }
  return sum / Math.max(1e-5, norm);
}

function ridgedMultifractal2D(x: number, z: number, octaves = 4, seed = 53): number {
  let sum = 0;
  let freq = 1.0;
  let amp = 0.55;
  let weight = 1.0;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    const n = noise2D(x * freq, z * freq, seed + i * 47);
    let signal = 1.0 - Math.abs(n * 1.15);
    signal = Math.max(0, signal);
    signal *= signal;
    signal *= weight;
    weight = Math.max(0.25, Math.min(1.0, signal * 1.9));
    sum += signal * amp;
    norm += amp;
    freq *= 2.12;
    amp *= 0.46;
  }
  return sum / Math.max(1e-5, norm);
}

function pointToSegDist2D(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number
): number {
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-6) return Math.hypot(px - ax, pz - az);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / lenSq));
  return Math.hypot(px - (ax + t * dx), pz - (az + t * dz));
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function smooth01(e0: number, e1: number, x: number): number {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

/**
 * Generates sculpted multi-cluster mountain ranges on subdivided PlaneGeometry grids
 * displaced with 5-octave fBM + 4-octave ridged multifractal noise, smooth radial
 * skirt falloff into baseY, smooth/semi-smooth indexed normals, valley/base AO,
 * and height + slope-based vertex colors (strictly cleared from all roads & estate).
 */
export function createLowPolyMountainRangeGeometry(
  baseY: number,
  roadSegments: Array<{ ax: number; az: number; bx: number; bz: number; halfWidth: number }>,
  isMobile = false
): { geometry: THREE.BufferGeometry; sampleHeight: (x: number, z: number) => number } {
  const getRoadClearanceFactor = (x: number, z: number): number => {
    let minClear = Infinity;
    for (let i = 0; i < roadSegments.length; i++) {
      const s = roadSegments[i];
      const clear = pointToSegDist2D(x, z, s.ax, s.az, s.bx, s.bz) - s.halfWidth;
      if (clear < minClear) minClear = clear;
    }
    if (minClear <= 18) return 0;
    return smooth01(18, 62, minClear);
  };

  // Keep mountains well clear of the central masterplan, Al Jannat Village, and Sarena City
  const getEstateClearanceFactor = (x: number, z: number): number => {
    // Masterplan envelope
    const ex = Math.max(-178, Math.min(146, x));
    const ez = Math.max(-208, Math.min(246, z));
    const dEstate = Math.hypot(x - ex, z - ez);
    // Village envelope
    const dVillage = Math.hypot(x - 10, z - -315) - 58;
    // Sarena City envelope
    const dSarena = Math.hypot(x - 10, z - 232) - 42;
    const minDist = Math.min(dEstate, dVillage, dSarena);
    if (minDist <= 26) return 0;
    return smooth01(26, 75, minDist);
  };

  const evalClusterHeight = (cluster: MountainClusterSpec, wx: number, wz: number): number => {
    const dx = wx - cluster.x;
    const dz = wz - cluster.z;
    const cosY = Math.cos(cluster.yaw);
    const sinY = Math.sin(cluster.yaw);
    const lx = dx * cosY - dz * sinY;
    const lz = dx * sinY + dz * cosY;

    const nx = lx / (cluster.wx * 0.5);
    const nz = lz / (cluster.wz * 0.5);
    const edgeWarp = fbm2D(wx * 0.0055, wz * 0.0055, 3, Math.floor(cluster.seed) + 7) * 0.16;
    const distNorm = Math.hypot(nx, nz) + edgeWarp;
    if (distNorm >= 0.98) return 0;

    const radial = 1.0 - smooth01(0.32, 0.96, distNorm);
    if (radial <= 0.001) return 0;

    const ridged = ridgedMultifractal2D(
      lx * 0.0072 + cluster.seed * 0.1,
      lz * 0.0072 - cluster.seed * 0.08,
      4,
      Math.floor(cluster.seed * 3) + 19
    );
    const fbm = fbm2D(
      lx * 0.0062 - cluster.seed * 0.05,
      lz * 0.0062 + cluster.seed * 0.11,
      5,
      Math.floor(cluster.seed * 2) + 71
    ) * 0.5 + 0.5;

    const erosion = ridgedMultifractal2D(wx * 0.018, wz * 0.018, 2, 193);
    const sculpted = Math.max(0, ridged * 0.68 + fbm * 0.32) * (0.86 + erosion * 0.22);

    const clearance = getRoadClearanceFactor(wx, wz) * getEstateClearanceFactor(wx, wz);
    if (clearance <= 0.001) return 0;

    return sculpted * radial * clearance * cluster.height;
  };

  const cSandBase = new THREE.Color('#E8CFA3');
  const cOchreLow = new THREE.Color('#CCA978');
  const cTanSlope = new THREE.Color('#B69262');
  const cOliveScrub = new THREE.Color('#737C4D');
  const cRockSlate = new THREE.Color('#72685E');
  const cRockDark = new THREE.Color('#5B534B');
  const cSandstoneGray = new THREE.Color('#8C8072');
  const cRidgeOchre = new THREE.Color('#B99E7C');
  const cLimestone = new THREE.Color('#9E9282');
  const tmpColor = new THREE.Color();

  const parts: THREE.BufferGeometry[] = [];

  for (const cluster of SCULPTED_MOUNTAIN_CLUSTERS) {
    const segs = isMobile ? cluster.mobileSegs : cluster.segs;
    const stride = segs + 1;
    const geo = new THREE.PlaneGeometry(cluster.wx, cluster.wz, segs, segs);
    geo.rotateX(-Math.PI / 2);
    geo.translate(cluster.x, 0, cluster.z);

    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    const uvs = geo.getAttribute('uv') as THREE.BufferAttribute;
    const heights = new Float32Array(pos.count);

    for (let i = 0; i < pos.count; i++) {
      const wx = pos.getX(i);
      const wz = pos.getZ(i);
      const h = evalClusterHeight(cluster, wx, wz);
      heights[i] = h;
      pos.setY(i, h > 0.02 ? baseY + h : baseY - 0.14);
      uvs.setXY(i, wx / 28, wz / 28);
    }

    // Smooth/semi-smooth indexed normals following sculpted ridges & gullies
    geo.computeVertexNormals();
    const norm = geo.getAttribute('normal') as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);

    for (let gz = 0; gz < stride; gz++) {
      for (let gx = 0; gx < stride; gx++) {
        const idx = gz * stride + gx;
        const h = heights[idx];
        const hNorm = clamp01(h / Math.max(12, cluster.height * 0.85));
        const ny = norm.getY(idx);
        const wx = pos.getX(idx);
        const wz = pos.getZ(idx);

        // Concavity / valley & base ambient occlusion
        let nSum = 0;
        let nCnt = 0;
        if (gx > 0) { nSum += heights[idx - 1]; nCnt++; }
        if (gx < segs) { nSum += heights[idx + 1]; nCnt++; }
        if (gz > 0) { nSum += heights[idx - stride]; nCnt++; }
        if (gz < segs) { nSum += heights[idx + stride]; nCnt++; }
        const avgNbr = nCnt > 0 ? nSum / nCnt : h;
        const concavity = clamp01((avgNbr - h) * 0.18);
        const baseAO = smooth01(0.0, 0.18, hNorm);
        const ao = clamp01(1.0 - concavity * 0.22 - (1.0 - baseAO) * 0.08);

        // Low-frequency scrub & mineral mottling
        const mottle = fbm2D(wx * 0.025, wz * 0.025, 3, 307) * 0.5 + 0.5;

        if (hNorm < 0.12) {
          tmpColor.copy(cSandBase).lerp(cOchreLow, hNorm / 0.12);
        } else if (hNorm < 0.48) {
          const t = (hNorm - 0.12) / 0.36;
          tmpColor.copy(cOchreLow).lerp(cTanSlope, t);
          if (ny > 0.78) {
            const scrubMask = smooth01(0.46, 0.76, mottle) * (1.0 - smooth01(0.32, 0.48, hNorm));
            tmpColor.lerp(cOliveScrub, scrubMask * 0.48);
          }
        } else {
          const t = clamp01((hNorm - 0.48) / 0.52);
          tmpColor.copy(cTanSlope).lerp(ny >= 0.72 ? cRidgeOchre : cSandstoneGray, t * 0.8);
          if (hNorm > 0.62 && ny >= 0.7) {
            tmpColor.lerp(cLimestone, clamp01((hNorm - 0.62) * 1.4) * 0.45);
          }
        }

        // Steep mountain faces: cool rocky slate-brown / dark crevices
        if (ny < 0.72) {
          const steepT = smooth01(0.72, 0.46, ny);
          const rockCol = ny < 0.54 ? cRockDark : cRockSlate;
          tmpColor.lerp(rockCol, steepT * 0.86);
        } else if (ny < 0.82 && hNorm > 0.2) {
          tmpColor.lerp(cSandstoneGray, smooth01(0.82, 0.72, ny) * 0.4);
        }

        tmpColor.multiplyScalar(ao);
        colors[idx * 3] = tmpColor.r;
        colors[idx * 3 + 1] = tmpColor.g;
        colors[idx * 3 + 2] = tmpColor.b;
      }
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    // Prune completely flat zero-height outer triangles to avoid desert plane Z-fighting
    const srcIdx = geo.getIndex();
    if (srcIdx) {
      const kept: number[] = [];
      for (let t = 0; t < srcIdx.count; t += 3) {
        const i0 = srcIdx.getX(t);
        const i1 = srcIdx.getX(t + 1);
        const i2 = srcIdx.getX(t + 2);
        if (heights[i0] > 0.02 || heights[i1] > 0.02 || heights[i2] > 0.02) {
          kept.push(i0, i1, i2);
        }
      }
      if (kept.length > 0) {
        geo.setIndex(kept);
        parts.push(geo);
      } else {
        geo.dispose();
      }
    } else {
      parts.push(geo);
    }
  }

  const merged = mergeGeometries(parts, false);
  for (const g of parts) g.dispose();
  if (!merged) {
    throw new Error('Failed to merge sculpted mountain range geometries');
  }
  merged.computeBoundingSphere();

  const sampleHeight = (x: number, z: number): number => {
    let maxH = 0;
    for (let i = 0; i < SCULPTED_MOUNTAIN_CLUSTERS.length; i++) {
      const c = SCULPTED_MOUNTAIN_CLUSTERS[i];
      if (Math.abs(x - c.x) > c.wx * 0.55 || Math.abs(z - c.z) > c.wz * 0.55) continue;
      const h = evalClusterHeight(c, x, z);
      if (h > maxH) maxH = h;
    }
    return maxH > 0 ? baseY + maxH : baseY;
  };

  return { geometry: merged, sampleHeight };
}
