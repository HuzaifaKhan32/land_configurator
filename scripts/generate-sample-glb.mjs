/**
 * Generates a sculpted, production-ready sample 3D land & plot showcase model
 * at public/models/land.glb using @gltf-transform/core.
 *
 * Includes:
 * - Rolling terrain mesh (Terrain_Landscape)
 * - Winding road loop (Road_Main_Loop)
 * - Pond basin (Water_Pond)
 * - Stylized low-poly tree clusters (Trees_North, Trees_South, Trees_West)
 * - 9 uniquely named interactive plot meshes conforming to terrain height
 *   (8 matching src/data/plots.ts + 1 unlisted Plot_Unlisted_Parcel to verify
 *    automatic discovery & fallback metadata)
 */

import fs from 'node:fs';
import path from 'node:path';
import { Document, NodeIO } from '@gltf-transform/core';

const OUTPUT_PATH = path.resolve(process.cwd(), 'public', 'models', 'land.glb');

/**
 * Deterministic rolling hill heightfield over [-60, 60] x [-60, 60].
 */
function terrainHeight(x, z) {
  const ridgeNorth = 6.2 * Math.exp(-((x + 6) ** 2 / 900 + (z + 32) ** 2 / 480));
  const westHill = 4.6 * Math.exp(-((x + 36) ** 2 / 550 + (z + 4) ** 2 / 650));
  const eastKnoll = 3.5 * Math.exp(-((x - 32) ** 2 / 600 + (z + 18) ** 2 / 620));
  const pondBasin = -2.4 * Math.exp(-((x + 4) ** 2 / 240 + (z - 22) ** 2 / 210));
  const gentleWaves =
    Math.sin(x * 0.065) * Math.cos(z * 0.055) * 0.85 +
    Math.sin((x + z) * 0.04) * 0.45;

  return ridgeNorth + westHill + eastKnoll + pondBasin + gentleWaves;
}

/**
 * Computes per-vertex smoothed normals from positions & triangle indices.
 */
function computeVertexNormals(positions, indices) {
  const normals = new Float32Array(positions.length);

  for (let i = 0; i < indices.length; i += 3) {
    const i0 = indices[i] * 3;
    const i1 = indices[i + 1] * 3;
    const i2 = indices[i + 2] * 3;

    const ax = positions[i0];
    const ay = positions[i0 + 1];
    const az = positions[i0 + 2];

    const bx = positions[i1];
    const by = positions[i1 + 1];
    const bz = positions[i1 + 2];

    const cx = positions[i2];
    const cy = positions[i2 + 1];
    const cz = positions[i2 + 2];

    const abx = bx - ax;
    const aby = by - ay;
    const abz = bz - az;

    const acx = cx - ax;
    const acy = cy - ay;
    const acz = cz - az;

    const nx = aby * acz - abz * acy;
    const ny = abz * acx - abx * acz;
    const nz = abx * acy - aby * acx;

    normals[i0] += nx;
    normals[i0 + 1] += ny;
    normals[i0 + 2] += nz;

    normals[i1] += nx;
    normals[i1 + 1] += ny;
    normals[i1 + 2] += nz;

    normals[i2] += nx;
    normals[i2 + 1] += ny;
    normals[i2 + 2] += nz;
  }

  for (let i = 0; i < normals.length; i += 3) {
    const x = normals[i];
    const y = normals[i + 1];
    const z = normals[i + 2];
    const len = Math.hypot(x, y, z) || 1;
    normals[i] = x / len;
    normals[i + 1] = y / len;
    normals[i + 2] = z / len;
  }

  return normals;
}

function createMeshFromArrays(doc, buffer, name, positions, indices, material, colors = null) {
  const normals = computeVertexNormals(positions, indices);

  const posAccessor = doc
    .createAccessor(`${name}_pos`)
    .setType('VEC3')
    .setArray(positions)
    .setBuffer(buffer);

  const normAccessor = doc
    .createAccessor(`${name}_norm`)
    .setType('VEC3')
    .setArray(normals)
    .setBuffer(buffer);

  const idxAccessor = doc
    .createAccessor(`${name}_idx`)
    .setType('SCALAR')
    .setArray(indices)
    .setBuffer(buffer);

  const prim = doc
    .createPrimitive()
    .setAttribute('POSITION', posAccessor)
    .setAttribute('NORMAL', normAccessor)
    .setIndices(idxAccessor)
    .setMaterial(material);

  if (colors) {
    const colorAccessor = doc
      .createAccessor(`${name}_col`)
      .setType('VEC3')
      .setArray(colors)
      .setBuffer(buffer);
    prim.setAttribute('COLOR_0', colorAccessor);
  }

  return doc.createMesh(name).addPrimitive(prim);
}

function createTerrainMesh(doc, buffer, material) {
  const size = 120;
  const segs = 60;
  const half = size / 2;
  const vertCount = (segs + 1) * (segs + 1);
  const positions = new Float32Array(vertCount * 3);
  const colors = new Float32Array(vertCount * 3);
  const indices = new Uint32Array(segs * segs * 6);

  let vIdx = 0;
  for (let iz = 0; iz <= segs; iz++) {
    const z = -half + (iz / segs) * size;
    for (let ix = 0; ix <= segs; ix++) {
      const x = -half + (ix / segs) * size;
      const y = terrainHeight(x, z);

      positions[vIdx * 3] = x;
      positions[vIdx * 3 + 1] = y;
      positions[vIdx * 3 + 2] = z;

      // Subtle elevation-based vertex tinting (rich valley grass to rocky ridge)
      const t = Math.max(0, Math.min(1, (y + 2.5) / 9.5));
      colors[vIdx * 3] = 0.14 + t * 0.16;
      colors[vIdx * 3 + 1] = 0.25 + t * 0.12;
      colors[vIdx * 3 + 2] = 0.16 + t * 0.11;

      vIdx++;
    }
  }

  let iIdx = 0;
  const row = segs + 1;
  for (let iz = 0; iz < segs; iz++) {
    for (let ix = 0; ix < segs; ix++) {
      const a = iz * row + ix;
      const b = a + 1;
      const c = a + row;
      const d = c + 1;

      indices[iIdx++] = a;
      indices[iIdx++] = c;
      indices[iIdx++] = b;

      indices[iIdx++] = b;
      indices[iIdx++] = c;
      indices[iIdx++] = d;
    }
  }

  return createMeshFromArrays(doc, buffer, 'Terrain_Landscape', positions, indices, material, colors);
}

/**
 * Builds a terrain-conforming plot block with a raised top cap (+topOffset)
 * and side skirts extending below terrain (-skirtDepth) to eliminate z-fighting.
 */
function createPlotMesh(doc, buffer, material, spec) {
  const { name, cx, cz, width, depth, yawDeg = 0, segs = 6, topOffset = 0.24, skirtDepth = 0.45 } = spec;
  const yaw = (yawDeg * Math.PI) / 180;
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);

  const toWorld = (lx, lz) => [cx + lx * cos - lz * sin, cz + lx * sin + lz * cos];

  const posList = [];
  const idxList = [];

  const row = segs + 1;

  // 1. Top surface grid
  for (let iz = 0; iz <= segs; iz++) {
    const lz = -depth / 2 + (iz / segs) * depth;
    for (let ix = 0; ix <= segs; ix++) {
      const lx = -width / 2 + (ix / segs) * width;
      const [wx, wz] = toWorld(lx, lz);
      const wy = terrainHeight(wx, wz) + topOffset;
      posList.push(wx, wy, wz);
    }
  }

  for (let iz = 0; iz < segs; iz++) {
    for (let ix = 0; ix < segs; ix++) {
      const a = iz * row + ix;
      const b = a + 1;
      const c = a + row;
      const d = c + 1;
      idxList.push(a, c, b, b, c, d);
    }
  }

  // 2. Perimeter side skirts (for clean silhouette & zero floating edges)
  const perimeter = [];
  for (let ix = 0; ix < segs; ix++) perimeter.push([-width / 2 + (ix / segs) * width, -depth / 2]);
  for (let iz = 0; iz < segs; iz++) perimeter.push([width / 2, -depth / 2 + (iz / segs) * depth]);
  for (let ix = segs; ix > 0; ix--) perimeter.push([-width / 2 + (ix / segs) * width, depth / 2]);
  for (let iz = segs; iz > 0; iz--) perimeter.push([-width / 2, -depth / 2 + (iz / segs) * depth]);

  const baseIdx = posList.length / 3;
  for (const [lx, lz] of perimeter) {
    const [wx, wz] = toWorld(lx, lz);
    const groundY = terrainHeight(wx, wz);
    posList.push(wx, groundY + topOffset, wz);
    posList.push(wx, groundY - skirtDepth, wz);
  }

  const pCount = perimeter.length;
  for (let i = 0; i < pCount; i++) {
    const next = (i + 1) % pCount;
    const t0 = baseIdx + i * 2;
    const b0 = t0 + 1;
    const t1 = baseIdx + next * 2;
    const b1 = t1 + 1;
    // Outward winding around clockwise perimeter
    idxList.push(t0, t1, b0, t1, b1, b0);
  }

  return createMeshFromArrays(
    doc,
    buffer,
    name,
    new Float32Array(posList),
    new Uint16Array(idxList),
    material
  );
}

/**
 * Builds a curved boulevard loop ribbon sitting +0.08m above terrain.
 */
function createRoadMesh(doc, buffer, material) {
  const segments = 96;
  const roadHalfWidth = 2.0;
  const posList = [];
  const idxList = [];

  const getCenter = (t) => {
    const angle = t * Math.PI * 2;
    const rx = 25 + 4 * Math.sin(angle * 2);
    const rz = 23 + 3 * Math.cos(angle * 3);
    return [Math.cos(angle) * rx, Math.sin(angle) * rz];
  };

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const tNext = (i + 0.5) / segments;
    const [cx, cz] = getCenter(t);
    const [nx, nz] = getCenter(tNext);
    const dx = nx - cx;
    const dz = nz - cz;
    const len = Math.hypot(dx, dz) || 1;
    const perpX = -dz / len;
    const perpZ = dx / len;

    const lx = cx - perpX * roadHalfWidth;
    const lz = cz - perpZ * roadHalfWidth;
    const rx = cx + perpX * roadHalfWidth;
    const rz = cz + perpZ * roadHalfWidth;

    posList.push(lx, terrainHeight(lx, lz) + 0.08, lz);
    posList.push(rx, terrainHeight(rx, rz) + 0.08, rz);
  }

  for (let i = 0; i < segments; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    idxList.push(a, b, c, b, d, c);
  }

  return createMeshFromArrays(
    doc,
    buffer,
    'Road_Main_Loop',
    new Float32Array(posList),
    new Uint16Array(idxList),
    material
  );
}

/**
 * Builds a flat reflective pond disk in the south-central basin.
 */
function createPondMesh(doc, buffer, material) {
  const cx = -4;
  const cz = 22;
  const rx = 10.5;
  const rz = 8.2;
  const waterY = -0.95;
  const steps = 28;

  const posList = [cx, waterY, cz];
  const idxList = [];

  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    posList.push(cx + Math.cos(a) * rx, waterY, cz + Math.sin(a) * rz);
  }

  for (let i = 1; i <= steps; i++) {
    idxList.push(0, i + 1, i);
  }

  return createMeshFromArrays(
    doc,
    buffer,
    'Water_Pond',
    new Float32Array(posList),
    new Uint16Array(idxList),
    material
  );
}

/**
 * Builds a single merged mesh of low-poly stylized trees for background scenery.
 */
function createTreeClusterMesh(doc, buffer, name, centers, material) {
  const posList = [];
  const idxList = [];
  const radial = 6;

  for (const [tx, tz, scale] of centers) {
    const baseY = terrainHeight(tx, tz) - 0.1;
    const baseOffset = posList.length / 3;

    // 2 stacked foliage cones per tree
    const tiers = [
      { y0: baseY + 1.0 * scale, y1: baseY + 3.4 * scale, r: 1.45 * scale },
      { y0: baseY + 2.3 * scale, y1: baseY + 4.8 * scale, r: 1.05 * scale },
    ];

    for (const tier of tiers) {
      const tipIdx = posList.length / 3;
      posList.push(tx, tier.y1, tz);

      const ringStart = posList.length / 3;
      for (let i = 0; i < radial; i++) {
        const a = (i / radial) * Math.PI * 2;
        posList.push(tx + Math.cos(a) * tier.r, tier.y0, tz + Math.sin(a) * tier.r);
      }

      for (let i = 0; i < radial; i++) {
        const next = (i + 1) % radial;
        idxList.push(tipIdx, ringStart + next, ringStart + i);
      }

      // Cap bottom of cone
      const centerBot = posList.length / 3;
      posList.push(tx, tier.y0, tz);
      for (let i = 0; i < radial; i++) {
        const next = (i + 1) % radial;
        idxList.push(centerBot, ringStart + i, ringStart + next);
      }
    }

    void baseOffset;
  }

  return createMeshFromArrays(
    doc,
    buffer,
    name,
    new Float32Array(posList),
    new Uint16Array(idxList),
    material
  );
}

async function main() {
  const doc = new Document();
  const buffer = doc.createBuffer('main_buffer');

  const terrainMat = doc
    .createMaterial('TerrainMat')
    .setBaseColorFactor([1, 1, 1, 1])
    .setRoughnessFactor(0.92)
    .setMetallicFactor(0.02);

  const roadMat = doc
    .createMaterial('RoadMat')
    .setBaseColorFactor([0.2, 0.22, 0.27, 1])
    .setRoughnessFactor(0.82)
    .setMetallicFactor(0.05);

  const waterMat = doc
    .createMaterial('WaterMat')
    .setBaseColorFactor([0.09, 0.36, 0.52, 1])
    .setRoughnessFactor(0.18)
    .setMetallicFactor(0.15);

  const treeMat = doc
    .createMaterial('TreeMat')
    .setBaseColorFactor([0.11, 0.27, 0.17, 1])
    .setRoughnessFactor(0.88)
    .setMetallicFactor(0.0);

  const plotBaseMat = doc
    .createMaterial('PlotBaseMat')
    .setBaseColorFactor([0.85, 0.9, 0.88, 1])
    .setRoughnessFactor(0.55)
    .setMetallicFactor(0.06);

  const scene = doc.createScene('Masterplan_Scene');
  const rootEnv = doc.createNode('Environment_Group');
  const rootPlots = doc.createNode('Plots_Group');

  // Environment meshes
  rootEnv.addChild(
    doc.createNode('Terrain_Landscape').setMesh(createTerrainMesh(doc, buffer, terrainMat))
  );
  rootEnv.addChild(
    doc.createNode('Road_Main_Loop').setMesh(createRoadMesh(doc, buffer, roadMat))
  );
  rootEnv.addChild(
    doc.createNode('Water_Pond').setMesh(createPondMesh(doc, buffer, waterMat))
  );

  rootEnv.addChild(
    doc.createNode('Trees_North').setMesh(
      createTreeClusterMesh(
        doc,
        buffer,
        'Trees_North',
        [
          [-28, -46, 1.2],
          [-23, -48, 1.0],
          [16, -47, 1.3],
          [22, -45, 0.95],
          [38, -40, 1.25],
        ],
        treeMat
      )
    )
  );

  rootEnv.addChild(
    doc.createNode('Trees_West').setMesh(
      createTreeClusterMesh(
        doc,
        buffer,
        'Trees_West',
        [
          [-49, -18, 1.15],
          [-51, -11, 1.3],
          [-48, 8, 1.1],
          [-47, 26, 1.25],
          [-42, 34, 1.0],
        ],
        treeMat
      )
    )
  );

  rootEnv.addChild(
    doc.createNode('Trees_South').setMesh(
      createTreeClusterMesh(
        doc,
        buffer,
        'Trees_South',
        [
          [-18, 43, 1.1],
          [12, 46, 1.3],
          [18, 44, 1.0],
          [41, 34, 1.2],
          [46, 22, 1.1],
        ],
        treeMat
      )
    )
  );

  // 9 Interactive plot meshes (varied positions, sizes, and rotations)
  const plotSpecs = [
    { name: 'Ridge_Crest_North', cx: -8, cz: -34, width: 16, depth: 12, yawDeg: -6 },
    { name: 'Summit_Reserve', cx: 12, cz: -32, width: 15, depth: 13, yawDeg: 8 },
    { name: 'Sunset_Terrace_West', cx: -35, cz: -6, width: 14, depth: 17, yawDeg: 10 },
    { name: 'Valley_Meadow_A', cx: -12, cz: -4, width: 13, depth: 12, yawDeg: 0 },
    { name: 'Pine_Overlook_B', cx: 10, cz: -6, width: 13, depth: 12, yawDeg: -5 },
    { name: 'Lakeside_Point', cx: -21, cz: 15, width: 13, depth: 11, yawDeg: -14 },
    { name: 'Boulevard_Corner', cx: 15, cz: 14, width: 14, depth: 12, yawDeg: 12 },
    { name: 'Orchard_Slope_East', cx: 35, cz: -14, width: 14, depth: 16, yawDeg: -8 },
    // Intentionally omitted from src/data/plots.ts to demonstrate dynamic fallback binding
    { name: 'Plot_Unlisted_Parcel', cx: 34, cz: 12, width: 12, depth: 13, yawDeg: 6 },
  ];

  for (const spec of plotSpecs) {
    const plotMesh = createPlotMesh(doc, buffer, plotBaseMat, spec);
    rootPlots.addChild(doc.createNode(spec.name).setMesh(plotMesh));
  }

  scene.addChild(rootEnv);
  scene.addChild(rootPlots);

  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  const io = new NodeIO();
  await io.write(OUTPUT_PATH, doc);

  const stats = fs.statSync(OUTPUT_PATH);
  console.log(`Generated ${OUTPUT_PATH} (${(stats.size / 1024).toFixed(1)} KB) with ${plotSpecs.length} plot meshes.`);
}

main().catch((err) => {
  console.error('Failed to generate sample GLB:', err);
  process.exit(1);
});
