import fs from 'node:fs';
import path from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';

const ROOT_DIR = path.resolve(process.cwd());
const GLB_PATH = path.join(ROOT_DIR, 'public', 'models', 'land_4.glb');
const OUT_PATH = path.join(ROOT_DIR, 'src', 'data', 'masterplanSvg.ts');

const SVG_WIDTH = 560;
const SVG_HEIGHT = 440;
const PADDING = 26;

const normalizeKey = (s) => (s || '').replace(/[.\s_-]+/g, '').toLowerCase();

const PLOT_ENTRIES = [
  ['Cube.013', 1, 'Plot 1', true],
  ['Cube.014', 2, 'Plot 2', false],
  ['Cube.015', 3, 'Plot 3', false],
  ['Cube.016', 4, 'Plot 4', false],
  ['Cube.505', 5, 'Plot 5', false],
  ['Cube.504', 6, 'Plot 6', false],
  ['Cube.020', 7, 'Plot 7', false],
  ['Cube.021', 8, 'Plot 8', false],
  ['Cube.022', 9, 'Plot 9', false],
  ['Cube.025', 10, 'Plot 10', true],
  ['Cube.024', 11, 'Plot 11', false],
  ['Cube.044', 12, 'Plot 12', false],
  ['Plot.013', 13, 'Plot 13', true],
  ['Cube.023', 14, 'Plot 14', false],
  ['Cube.011', 15, 'Plot 15', false],
  ['Cube.010', 16, 'Plot 16', false],
  ['Cube.009', 17, 'Plot 17', false],
  ['Cube.008', 18, 'Plot 18', false],
  ['Cube.007', 19, 'Plot 19', false],
  ['Cube.006', 20, 'Plot 20', true],
  ['Cube.005', 21, 'Plot 21', false],
  ['Cube.001', 22, 'Plot 22', false],
  ['Cube.003', 23, 'Plot 23', false],
  ['Cube.004', 24, 'Plot 24', false],
  ['Cube.012', 25, 'Plot 25', false],
  ['Plane.004', 26, 'Plot 26', true],
  ['Cube.032', 27, 'Plot 27', false],
  ['Cube.030', 28, 'Plot 28', false],
  ['Cube.028', 29, 'Plot 29', false],
  ['Cube.029', 30, 'Plot 30', false],
  ['Cube.320', 31, 'Plot 31', false],
  ['Cube.034', 32, 'Plot 32', true],
  ['Cube.035', 33, 'Plot 33', false],
  ['Cube.036', 34, 'Plot 34', false],
  ['Cube.019', 35, 'Plot 35', false],
  ['Cube.037', 36, 'Plot 36', false],
  ['Cube.039', 37, 'Plot 37', true],
  ['Cube.040', 38, 'Plot 38', false],
  ['Cube.038', 39, 'Plot 39', false],
  ['Cube.506', 40, 'Plot 40', false],
  ['Cube.048', 41, 'Plot 41', false],
  ['Cube.046', 42, 'Plot 42', false],
  ['Cube.045', 43, 'Plot 43', false],
  ['Cube.043', 44, 'Plot 44', false],
  ['Cube.042', 45, 'Plot 45', false],
  ['Cube.041', 46, 'Plot 46', false],
  ['Cube.047', 47, 'Plot 47', false],
  ['Cube.033', 48, 'Plot 48', false],
  ['Plane.002', 49, 'Agriculture Land 1', true],
  ['Plane.001', 50, 'Agriculture Land 2', true],
];

const ESTATE_POLYGON = [
  [141.2, -90.0],
  [141.2, 174.0],
  [1.0, 204.2],
  [-94.2, 241.7],
  [-142.3, 118.6],
  [-70.2, 131.3],
  [-33.8, -94.6],
  [-80.4, -97.4],
  [-174.5, -103.2],
  [-137.5, -135.0],
  [-111.0, -158.0],
  [-97.1, -170.0],
  [-59.6, -203.6],
];

const ROAD_POLYLINES_WORLD = [
  { id: 'main-gate-approach', width: 'wide', pts: [[-195, -96], [-64.6, -208.8]] },
  { id: 'boulevard-gate', width: 'wide', pts: [[-90.8, -156.4], [-34.0, -121.0]] },
  { id: 'boulevard-north', width: 'wide', pts: [[-6.2, -105.0], [88.0, -114.7]] },
  { id: 'central-spine', width: 'inner', pts: [[43.1, -100.0], [43.1, 181.0]] },
  { id: 'east-perimeter', width: 'inner', pts: [[136.4, -85.0], [136.4, 166.0]] },
  { id: 'ne-link', width: 'inner', pts: [[91.1, -111.8], [135.6, -87.0]] },
  { id: 'south-east', width: 'inner', pts: [[133.5, 170.2], [3.0, 197.6]] },
  { id: 'south-west', width: 'inner', pts: [[3.0, 197.6], [-86.0, 232.6]] },
  { id: 'sw-wing', width: 'inner', pts: [[-92.8, 229.8], [-126.8, 142.0]] },
  { id: 'sw-notch', width: 'inner', pts: [[-116.9, 129.3], [-70.5, 137.1]] },
  { id: 'west-perimeter', width: 'inner', pts: [[-64.6, 133.1], [-28.8, -90.0]] },
];

const LANDMARKS_WORLD = [
  { id: 'gate', label: 'Main Gate', xz: [-93.2, -157.5] },
  { id: 'mosque', label: 'Mosque', xz: [-51.7, -99.1] },
  { id: 'admin', label: 'Admin Office', xz: [-35.97, -96.42] },
];

function applyMat4(m, v) {
  const x = v[0], y = v[1], z = v[2];
  return [
    m[0] * x + m[4] * y + m[8] * z + m[12],
    m[1] * x + m[5] * y + m[9] * z + m[13],
    m[2] * x + m[6] * y + m[10] * z + m[14],
  ];
}

function signedAreaXZ(pts) {
  let sum = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x0, z0] = pts[i];
    const [x1, z1] = pts[(i + 1) % pts.length];
    sum += x0 * z1 - x1 * z0;
  }
  return sum * 0.5;
}

function simplifyCollinearXZ(pts) {
  if (pts.length <= 3) return pts;
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const prev = pts[(i - 1 + pts.length) % pts.length];
    const curr = pts[i];
    const next = pts[(i + 1) % pts.length];
    const dx1 = curr[0] - prev[0];
    const dz1 = curr[1] - prev[1];
    const dx2 = next[0] - curr[0];
    const dz2 = next[1] - curr[1];
    const l1 = Math.hypot(dx1, dz1);
    const l2 = Math.hypot(dx2, dz2);
    if (l1 < 1e-4 || l2 < 1e-4) continue;
    const cross = Math.abs((dx1 * dz2 - dz1 * dx2) / (l1 * l2));
    const dot = (dx1 * dx2 + dz1 * dz2) / (l1 * l2);
    if (cross < 0.025 && dot > 0.9) continue;
    out.push(curr);
  }
  return out.length >= 3 ? out : pts;
}

function extractTopFootprintWorld(prims) {
  const ptMap = new Map();
  const edgeCount = new Map();
  const keyOf = (x, z) => `${Math.round(x * 50)},${Math.round(z * 50)}`;

  let maxY = -Infinity;
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;

  for (const { positions, matrix } of prims) {
    for (let i = 0; i < positions.length; i += 3) {
      const w = applyMat4(matrix, [positions[i], positions[i + 1], positions[i + 2]]);
      if (w[1] > maxY) maxY = w[1];
      if (w[0] < minX) minX = w[0];
      if (w[0] > maxX) maxX = w[0];
      if (w[2] < minZ) minZ = w[2];
      if (w[2] > maxZ) maxZ = w[2];
    }
  }

  for (const { positions, indices, matrix } of prims) {
    const triCount = indices ? Math.floor(indices.length / 3) : Math.floor(positions.length / 9);
    for (let t = 0; t < triCount; t++) {
      const i0 = (indices ? indices[t * 3] : t * 3) * 3;
      const i1 = (indices ? indices[t * 3 + 1] : t * 3 + 1) * 3;
      const i2 = (indices ? indices[t * 3 + 2] : t * 3 + 2) * 3;

      const v0 = applyMat4(matrix, [positions[i0], positions[i0 + 1], positions[i0 + 2]]);
      const v1 = applyMat4(matrix, [positions[i1], positions[i1 + 1], positions[i1 + 2]]);
      const v2 = applyMat4(matrix, [positions[i2], positions[i2 + 1], positions[i2 + 2]]);

      const e1x = v1[0] - v0[0], e1y = v1[1] - v0[1], e1z = v1[2] - v0[2];
      const e2x = v2[0] - v0[0], e2y = v2[1] - v0[1], e2z = v2[2] - v0[2];
      const nx = e1y * e2z - e1z * e2y;
      const ny = e1z * e2x - e1x * e2z;
      const nz = e1x * e2y - e1y * e2x;
      const nLen = Math.hypot(nx, ny, nz);
      if (nLen < 1e-6) continue;

      const avgY = (v0[1] + v1[1] + v2[1]) / 3;
      if (Math.abs(ny / nLen) <= 0.65 || avgY < maxY - 0.14) continue;

      let p0 = [v0[0], v0[2]];
      let p1 = [v1[0], v1[2]];
      let p2 = [v2[0], v2[2]];

      const area2 = (p1[0] - p0[0]) * (p2[1] - p0[1]) - (p1[1] - p0[1]) * (p2[0] - p0[0]);
      if (Math.abs(area2) < 1e-4) continue;
      if (area2 < 0) [p1, p2] = [p2, p1];

      const tri = [p0, p1, p2];
      for (let e = 0; e < 3; e++) {
        const a = tri[e];
        const b = tri[(e + 1) % 3];
        const ka = keyOf(a[0], a[1]);
        const kb = keyOf(b[0], b[1]);
        if (ka === kb) continue;
        ptMap.set(ka, a);
        ptMap.set(kb, b);
        const undir = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
        const prev = edgeCount.get(undir);
        edgeCount.set(undir, { count: (prev?.count ?? 0) + 1, from: ka, to: kb });
      }
    }
  }

  const nextMap = new Map();
  for (const entry of edgeCount.values()) {
    if (entry.count === 1) nextMap.set(entry.from, entry.to);
  }

  let bestLoop = [];
  let bestArea = 0;
  const visited = new Set();

  for (const start of nextMap.keys()) {
    if (visited.has(start)) continue;
    const loop = [];
    const seen = new Set();
    let curr = start;
    while (curr && !seen.has(curr)) {
      seen.add(curr);
      visited.add(curr);
      const pt = ptMap.get(curr);
      if (pt) loop.push(pt);
      curr = nextMap.get(curr);
    }
    if (curr === start && loop.length >= 3) {
      const area = Math.abs(signedAreaXZ(loop));
      if (area > bestArea) {
        bestArea = area;
        bestLoop = loop;
      }
    }
  }

  if (bestLoop.length >= 3) {
    let clean = simplifyCollinearXZ(bestLoop);
    if (signedAreaXZ(clean) < 0) clean = [...clean].reverse();
    return clean;
  }

  return [
    [minX, minZ],
    [maxX, minZ],
    [maxX, maxZ],
    [minX, maxZ],
  ];
}

function round1(n) {
  return Math.round(n * 10) / 10;
}

function polylineLength(pts) {
  let len = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    len += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
  }
  return len;
}

function polygonPerimeter(pts) {
  let len = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    len += Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  return len;
}

async function main() {
  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule() });

  const doc = await io.read(GLB_PATH);
  const root = doc.getRoot();
  const plotKeys = new Map(PLOT_ENTRIES.map((e) => [normalizeKey(e[0]), e]));
  const plotPrims = new Map();

  for (const node of root.listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const nodeName = node.getName() || '';
    const parentName = node.getParentNode()?.getName?.() || '';
    let entry = plotKeys.get(normalizeKey(nodeName)) || plotKeys.get(normalizeKey(parentName));
    if (!entry) continue;

    const matrix = node.getWorldMatrix();
    const list = plotPrims.get(entry[0]) || [];
    for (const prim of mesh.listPrimitives()) {
      const posAcc = prim.getAttribute('POSITION');
      if (!posAcc) continue;
      const idxAcc = prim.getIndices();
      list.push({
        positions: posAcc.getArray(),
        indices: idxAcc ? idxAcc.getArray() : null,
        matrix,
      });
    }
    plotPrims.set(entry[0], list);
  }

  const rawPlots = [];
  for (const [meshName, plotNumber, label, highlight] of PLOT_ENTRIES) {
    const prims = plotPrims.get(meshName);
    if (!prims || prims.length === 0) {
      console.warn(`[extract-masterplan-svg] Missing mesh: ${meshName} (${label})`);
      continue;
    }
    const footprint = extractTopFootprintWorld(prims);
    rawPlots.push({ meshName, plotNumber, label, highlight, footprint });
  }

  // Project world (x, z) to match exact 3D Aerial Overview / 90° Top View (screenX = -z, screenY = x)
  const toRawScreen = ([x, z]) => [-z, x];
  let sMinX = Infinity, sMaxX = -Infinity, sMinY = Infinity, sMaxY = -Infinity;
  const expand = (pt) => {
    const [sx, sy] = toRawScreen(pt);
    if (sx < sMinX) sMinX = sx;
    if (sx > sMaxX) sMaxX = sx;
    if (sy < sMinY) sMinY = sy;
    if (sy > sMaxY) sMaxY = sy;
  };

  ESTATE_POLYGON.forEach(expand);
  rawPlots.forEach((p) => p.footprint.forEach(expand));
  ROAD_POLYLINES_WORLD.forEach((r) => r.pts.forEach(expand));

  const spanX = sMaxX - sMinX;
  const spanY = sMaxY - sMinY;
  const scale = Math.min(
    (SVG_WIDTH - PADDING * 2) / spanX,
    (SVG_HEIGHT - PADDING * 2) / spanY
  );
  const offsetX = (SVG_WIDTH - spanX * scale) * 0.5;
  const offsetY = (SVG_HEIGHT - spanY * scale) * 0.5;

  const project = (xz) => {
    const [sx, sy] = toRawScreen(xz);
    return [
      round1(offsetX + (sx - sMinX) * scale),
      round1(offsetY + (sy - sMinY) * scale),
    ];
  };

  const toClosedPath = (pts) =>
    pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p[0]} ${p[1]}`).join(' ') + ' Z';
  const toOpenPath = (pts) =>
    pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p[0]} ${p[1]}`).join(' ');

  const boundaryPts = ESTATE_POLYGON.map(project);
  const boundaryD = toClosedPath(boundaryPts);
  const boundaryPerim = Math.ceil(polygonPerimeter(boundaryPts));

  const roads = ROAD_POLYLINES_WORLD.map((r) => {
    const pts = r.pts.map(project);
    return {
      id: r.id,
      width: r.width,
      d: toOpenPath(pts),
      length: Math.ceil(polylineLength(pts)),
    };
  });

  const landmarks = LANDMARKS_WORLD.map((lm) => {
    const [cx, cy] = project(lm.xz);
    return { id: lm.id, label: lm.label, cx, cy };
  });

  const gateWorld = LANDMARKS_WORLD[0].xz;
  let maxDist = 1;
  const plotRecords = rawPlots.map((p) => {
    const pts = p.footprint.map(project);
    const cx = round1(pts.reduce((s, v) => s + v[0], 0) / pts.length);
    const cy = round1(pts.reduce((s, v) => s + v[1], 0) / pts.length);
    const wCx = p.footprint.reduce((s, v) => s + v[0], 0) / p.footprint.length;
    const wCz = p.footprint.reduce((s, v) => s + v[1], 0) / p.footprint.length;
    const distFromGate = Math.hypot(wCx - gateWorld[0], wCz - gateWorld[1]);
    if (distFromGate > maxDist) maxDist = distFromGate;
    return {
      id: `p-${p.plotNumber}`,
      plotNumber: p.plotNumber,
      label: p.label,
      d: toClosedPath(pts),
      cx,
      cy,
      perimeter: Math.ceil(polygonPerimeter(pts)),
      distFromGate,
      highlight: p.highlight,
    };
  });

  const plots = plotRecords
    .map(({ distFromGate, ...rest }) => ({
      ...rest,
      delayOrder: Math.round((distFromGate / maxDist) * 1000) / 1000,
    }))
    .sort((a, b) => a.delayOrder - b.delayOrder);

  const fileContent = `// Auto-generated by scripts/extract-masterplan-svg.mjs from public/models/land_4.glb
// Do not hand-edit plot paths; re-run the script whenever land_4.glb changes.

export interface MasterplanSvgPlot {
  id: string;
  plotNumber: number;
  label: string;
  d: string;
  cx: number;
  cy: number;
  perimeter: number;
  delayOrder: number;
  highlight: boolean;
}

export interface MasterplanSvgRoad {
  id: string;
  width: 'wide' | 'inner';
  d: string;
  length: number;
}

export interface MasterplanSvgLandmark {
  id: string;
  label: string;
  cx: number;
  cy: number;
}

export const MASTERPLAN_SVG_VIEWBOX = '0 0 ${SVG_WIDTH} ${SVG_HEIGHT}';

export const MASTERPLAN_SVG_BOUNDARY = {
  d: ${JSON.stringify(boundaryD)},
  perimeter: ${boundaryPerim},
} as const;

export const MASTERPLAN_SVG_ROADS: MasterplanSvgRoad[] = ${JSON.stringify(roads, null, 2)};

export const MASTERPLAN_SVG_LANDMARKS: MasterplanSvgLandmark[] = ${JSON.stringify(landmarks, null, 2)};

export const MASTERPLAN_SVG_PLOTS: MasterplanSvgPlot[] = ${JSON.stringify(plots, null, 2)};
`;

  fs.writeFileSync(OUT_PATH, fileContent, 'utf8');
  console.log(`[extract-masterplan-svg] Wrote ${plots.length} plots, ${roads.length} roads, ${landmarks.length} landmarks to ${OUT_PATH}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
