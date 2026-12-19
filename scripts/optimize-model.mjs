/**
 * Optimizes a Blender-exported .glb while preserving individual plot mesh names,
 * eliminating z-fighting on plot pads, selectively decimating dense decorative props,
 * and compressing textures to WebP + geometry to Draco.
 *
 * Usage:
 *   node scripts/optimize-model.mjs [inputPath] [outputPath]
 *
 * Defaults:
 *   inputPath  = model/Farmhoouse plan.glb
 *   outputPath = public/models/land.glb
 */

import fs from 'node:fs';
import path from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import {
  dedup,
  draco,
  getMeshVertexCount,
  prune,
  simplifyPrimitive,
  textureCompress,
  VertexCountMethod,
  weldPrimitive,
} from '@gltf-transform/functions';
import draco3d from 'draco3dgltf';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

const defaultInput = fs.existsSync(path.resolve(process.cwd(), 'model', 'Farmhoouse plan.glb'))
  ? 'model/Farmhoouse plan.glb'
  : 'public/models/land.raw.glb';

const workspaceRoot = path.resolve(process.cwd());
const inputPath = path.resolve(workspaceRoot, process.argv[2] || defaultInput);
const outputPath = path.resolve(workspaceRoot, process.argv[3] || 'public/models/land.glb');

if (!outputPath.startsWith(workspaceRoot + path.sep) || !outputPath.endsWith('.glb')) {
  console.error('Refusing to write outside workspace or to non-.glb path.');
  process.exit(1);
}

const TARGET_PLOT_TOP_Y = 0.34; // +0.083m above Plane (maxY = 0.257) to eliminate z-fighting
const GATE_PLOT_NAMES = new Set(['Plane.001', 'Plane.002']);
const DENSE_PROP_VERTEX_THRESHOLD = 4000;

function isPlotNode(node) {
  const name = node.getName() || '';
  if (/^Cube\.0(?:0[1-9]|[1-4]\d)$/.test(name) || GATE_PLOT_NAMES.has(name)) {
    return true;
  }
  const mesh = node.getMesh();
  if (!mesh) return false;
  return mesh.listPrimitives().some((prim) => {
    const matName = prim.getMaterial()?.getName() || '';
    return /^Sand With Rocks/i.test(matName);
  });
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

/**
 * Converts a flat 2D gate plane (Plane.001 / Plane.002) into a solid extruded 3D
 * sand-textured plot slab at y = targetTopY with perimeter skirts down to bottomY.
 */
function extrudeFlatPlotNode(doc, buffer, node, sandMat, targetTopY = TARGET_PLOT_TOP_Y, bottomY = -0.1) {
  const mesh = node.getMesh();
  if (!mesh) return false;

  const worldMat = node.getWorldMatrix();
  const worldVerts = [];
  const topTris = [];
  const ptMap = new Map();
  const edgeCount = new Map();
  const keyOf = (x, z) => `${Math.round(x * 50)},${Math.round(z * 50)}`;

  for (const prim of mesh.listPrimitives()) {
    const pos = prim.getAttribute('POSITION');
    if (!pos) continue;
    const idx = prim.getIndices();
    const baseOffset = worldVerts.length;

    for (let i = 0; i < pos.getCount(); i++) {
      const v = pos.getElement(i, []);
      const wx = worldMat[0] * v[0] + worldMat[4] * v[1] + worldMat[8] * v[2] + worldMat[12];
      const wz = worldMat[2] * v[0] + worldMat[6] * v[1] + worldMat[10] * v[2] + worldMat[14];
      worldVerts.push([wx, wz]);
    }

    const triCount = idx ? Math.floor(idx.getCount() / 3) : Math.floor(pos.getCount() / 3);
    for (let ti = 0; ti < triCount; ti++) {
      const i0 = baseOffset + (idx ? idx.getScalar(ti * 3) : ti * 3);
      const i1 = baseOffset + (idx ? idx.getScalar(ti * 3 + 1) : ti * 3 + 1);
      const i2 = baseOffset + (idx ? idx.getScalar(ti * 3 + 2) : ti * 3 + 2);

      let p0 = worldVerts[i0];
      let p1 = worldVerts[i1];
      let p2 = worldVerts[i2];
      const area2 = (p1[0] - p0[0]) * (p2[1] - p0[1]) - (p1[1] - p0[1]) * (p2[0] - p0[0]);
      if (Math.abs(area2) < 1e-4) continue;
      if (area2 < 0) {
        const tmp = p1;
        p1 = p2;
        p2 = tmp;
      }

      // Signed area2 > 0 in XZ => [p0, p2, p1] gives upward +Y normal
      topTris.push([p0, p2, p1]);

      const tri = [p0, p1, p2];
      for (let e = 0; e < 3; e++) {
        const u = tri[e];
        const v = tri[(e + 1) % 3];
        const ku = keyOf(u[0], u[1]);
        const kv = keyOf(v[0], v[1]);
        if (ku === kv) continue;
        ptMap.set(ku, u);
        ptMap.set(kv, v);
        const undir = ku < kv ? `${ku}|${kv}` : `${kv}|${ku}`;
        const prev = edgeCount.get(undir);
        edgeCount.set(undir, { count: (prev?.count ?? 0) + 1, from: ku, to: kv });
      }
    }
  }

  const nextMap = new Map();
  for (const entry of edgeCount.values()) {
    if (entry.count === 1) nextMap.set(entry.from, entry.to);
  }

  const start = nextMap.keys().next().value;
  let loop = [];
  let curr = start;
  const seen = new Set();
  while (curr && !seen.has(curr)) {
    seen.add(curr);
    const pt = ptMap.get(curr);
    if (pt) loop.push(pt);
    curr = nextMap.get(curr);
  }
  if (loop.length < 3) return false;
  if (signedAreaXZ(loop) < 0) loop = [...loop].reverse();

  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];

  // 1. Top cap
  for (const [a, b, c] of topTris) {
    const base = positions.length / 3;
    for (const [wx, wz] of [a, b, c]) {
      positions.push(wx, targetTopY, wz);
      normals.push(0, 1, 0);
      uvs.push(wx / 25, wz / 25);
    }
    indices.push(base, base + 1, base + 2);
  }

  // 2. Perimeter side skirts (outward-facing for signedAreaXZ > 0)
  for (let i = 0; i < loop.length; i++) {
    const [x0, z0] = loop[i];
    const [x1, z1] = loop[(i + 1) % loop.length];
    const dx = x1 - x0;
    const dz = z1 - z0;
    const len = Math.hypot(dx, dz) || 1;
    const nx = dz / len;
    const nz = -dx / len;

    const base = positions.length / 3;
    positions.push(
      x0, targetTopY, z0,
      x1, targetTopY, z1,
      x0, bottomY, z0,
      x1, bottomY, z1
    );
    for (let k = 0; k < 4; k++) normals.push(nx, 0, nz);
    uvs.push(0, 1, len / 25, 1, 0, 0, len / 25, 0);
    indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
  }

  const name = node.getName();
  const newPrim = doc
    .createPrimitive()
    .setAttribute(
      'POSITION',
      doc.createAccessor(`${name}_pos`).setType('VEC3').setArray(new Float32Array(positions)).setBuffer(buffer)
    )
    .setAttribute(
      'NORMAL',
      doc.createAccessor(`${name}_norm`).setType('VEC3').setArray(new Float32Array(normals)).setBuffer(buffer)
    )
    .setAttribute(
      'TEXCOORD_0',
      doc.createAccessor(`${name}_uv`).setType('VEC2').setArray(new Float32Array(uvs)).setBuffer(buffer)
    )
    .setIndices(
      doc.createAccessor(`${name}_idx`).setType('SCALAR').setArray(new Uint16Array(indices)).setBuffer(buffer)
    );

  if (sandMat) newPrim.setMaterial(sandMat);

  const newMesh = doc.createMesh(name).addPrimitive(newPrim);
  node.setMesh(newMesh);
  node.setTranslation([0, 0, 0]);
  node.setScale([1, 1, 1]);
  node.setRotation([0, 0, 0, 1]);
  return true;
}

function getMeshLocalBoundsY(mesh) {
  let minY = Infinity;
  let maxY = -Infinity;
  for (const prim of mesh.listPrimitives()) {
    const pos = prim.getAttribute('POSITION');
    if (!pos) continue;
    const min = pos.getMin([]);
    const max = pos.getMax([]);
    minY = Math.min(minY, min[1]);
    maxY = Math.max(maxY, max[1]);
  }
  return { minY, maxY };
}

async function main() {
  if (!fs.existsSync(inputPath)) {
    console.error(`Input file not found: ${inputPath}`);
    process.exit(1);
  }

  const beforeSize = fs.statSync(inputPath).size;

  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
    'draco3d.decoder': await draco3d.createDecoderModule(),
    'draco3d.encoder': await draco3d.createEncoderModule(),
  });

  const doc = await io.read(inputPath);
  const root = doc.getRoot();
  const mainBuffer = root.listBuffers()[0] || doc.createBuffer('main_buffer');
  const sandMat =
    root.listMaterials().find((m) => /^Sand With Rocks$/i.test(m.getName())) ||
    root.listMaterials().find((m) => /^Sand With Rocks/i.test(m.getName())) ||
    null;

  // 0. Extrude flat gate entrance planes (Plane.001 & Plane.002) into 3D sand plot slabs
  let extrudedGatePlots = 0;
  for (const node of root.listNodes()) {
    if (!GATE_PLOT_NAMES.has(node.getName() || '')) continue;
    if (extrudeFlatPlotNode(doc, mainBuffer, node, sandMat)) {
      extrudedGatePlots++;
    }
  }

  // 1. Lift plot meshes slightly above ground plane to eliminate z-fighting
  let liftedPlots = 0;
  for (const node of root.listNodes()) {
    if (!isPlotNode(node) || GATE_PLOT_NAMES.has(node.getName() || '')) continue;
    const mesh = node.getMesh();
    if (!mesh) continue;

    const { maxY: localMaxY } = getMeshLocalBoundsY(mesh);
    if (!Number.isFinite(localMaxY)) continue;

    const t = node.getTranslation();
    const s = node.getScale();
    const worldMaxY = localMaxY * s[1] + t[1];
    const deltaY = TARGET_PLOT_TOP_Y - worldMaxY;

    if (Math.abs(deltaY) > 0.001) {
      node.setTranslation([t[0], t[1] + deltaY, t[2]]);
      liftedPlots++;
    }
  }

  // 2. Selectively decimate ultra-dense decorative props (> 4,000 verts),
  //    never touching plot pads, terrain planes, or low-poly structures.
  await MeshoptSimplifier.ready;
  let totalVertsBefore = 0;
  let totalVertsAfter = 0;
  let simplifiedMeshes = 0;

  const plotMeshes = new Set();
  for (const node of root.listNodes()) {
    if (isPlotNode(node) && node.getMesh()) {
      plotMeshes.add(node.getMesh());
    }
  }

  for (const mesh of root.listMeshes()) {
    const vertsBefore = getMeshVertexCount(mesh, VertexCountMethod.UPLOAD);
    totalVertsBefore += vertsBefore;

    if (!plotMeshes.has(mesh) && vertsBefore > DENSE_PROP_VERTEX_THRESHOLD) {
      // Target ~2,000 verts per decorative prop (minimum 5% ratio)
      const targetRatio = Math.max(0.04, Math.min(0.35, 2200 / vertsBefore));
      for (const prim of mesh.listPrimitives()) {
        try {
          weldPrimitive(prim, { tolerance: 0.0001 });
          simplifyPrimitive(prim, {
            simplifier: MeshoptSimplifier,
            ratio: targetRatio,
            error: 0.02,
            lockBorder: false,
          });
        } catch (err) {
          console.warn(`Skipped simplify on ${mesh.getName()}: ${err.message}`);
        }
      }
      simplifiedMeshes++;
    }

    totalVertsAfter += getMeshVertexCount(mesh, VertexCountMethod.UPLOAD);
  }

  // 3. Compress textures to lightweight WebP (512px for roughness/AO, 1024px for color/normal)
  await doc.transform(
    textureCompress({
      encoder: sharp,
      targetFormat: 'webp',
      slots: /roughness|occlusion/i,
      resize: [512, 512],
      quality: 72,
    }),
    textureCompress({
      encoder: sharp,
      targetFormat: 'webp',
      resize: [1024, 1024],
      quality: 78,
    }),
    dedup(),
    prune(),
    draco({ method: 'edgebreaker' })
  );

  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  await io.write(outputPath, doc);

  const afterSize = fs.statSync(outputPath).size;
  const savedPct = (((beforeSize - afterSize) / beforeSize) * 100).toFixed(1);

  console.log(`Optimized: ${inputPath} -> ${outputPath}`);
  console.log(
    `File size: ${(beforeSize / (1024 * 1024)).toFixed(2)} MB -> ${(afterSize / (1024 * 1024)).toFixed(2)} MB (${savedPct}% smaller)`
  );
  console.log(`Extruded gate plots to y=${TARGET_PLOT_TOP_Y}m: ${extrudedGatePlots}`);
  console.log(`Lifted plots to y=${TARGET_PLOT_TOP_Y}m: ${liftedPlots}`);
  console.log(
    `Decimated ${simplifiedMeshes} dense decorative props: ${totalVertsBefore.toLocaleString()} -> ${totalVertsAfter.toLocaleString()} verts`
  );
}

main().catch((err) => {
  console.error('Model optimization failed:', err);
  process.exit(1);
});
