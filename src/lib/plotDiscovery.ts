import * as THREE from 'three';
import {
  ENVIRONMENT_EXCLUDE_PATTERNS,
  PLOT_NAME_PATTERNS,
  findPlotMetadataByName,
  resolvePlotMetadata,
} from '@/data/plots';
import { formatFeetInches } from '@/lib/plotDimensions';
import type {
  DiscoveredPlot,
  HotspotPin,
  MeshInspectionRecord,
  PlotBoundsInfo,
  SceneBoundsInfo,
} from '@/types/plot';

export interface SceneDiscoveryResult {
  plots: DiscoveredPlot[];
  plotMeshMap: Map<string, THREE.Mesh[]>;
  meshToPlotName: Map<string, string>;
  inspectionRecords: MeshInspectionRecord[];
  sceneBounds: SceneBoundsInfo;
}

/**
 * Resolves the logical object name for a mesh.
 * Handles Blender exports that split multi-material meshes into `<PlotName>_1`,
 * `<PlotName>_2` under a parent Group/Object3D named `<PlotName>`.
 */
export function resolveLogicalMeshName(mesh: THREE.Mesh): string {
  const ownName = (mesh.name || '').trim();
  const parentName = (mesh.parent?.name || '').trim();

  if (ownName && findPlotMetadataByName(ownName)) {
    return ownName;
  }

  if (parentName && findPlotMetadataByName(parentName)) {
    return parentName;
  }

  if (
    parentName &&
    ownName.startsWith(parentName) &&
    parentName !== 'Plots_Group' &&
    parentName !== 'Environment_Group' &&
    parentName !== 'Scene'
  ) {
    return parentName;
  }

  return ownName || parentName || `Unnamed_${mesh.uuid.slice(0, 6)}`;
}

/**
 * Determines whether a logical mesh name represents an interactive land plot.
 */
export function isPlotMeshName(
  name: string,
  overrides?: Record<string, boolean>
): boolean {
  if (overrides && name in overrides) {
    return overrides[name];
  }

  if (findPlotMetadataByName(name)) {
    return true;
  }

  if (ENVIRONMENT_EXCLUDE_PATTERNS.some((pattern) => pattern.test(name))) {
    return false;
  }

  return PLOT_NAME_PATTERNS.some((pattern) => pattern.test(name));
}

function countTriangles(geometry: THREE.BufferGeometry): number {
  if (geometry.index) {
    return Math.round(geometry.index.count / 3);
  }
  const pos = geometry.getAttribute('position');
  return pos ? Math.round(pos.count / 3) : 0;
}

function signedAreaXZ(pts: Array<[number, number]>): number {
  let sum = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x0, z0] = pts[i];
    const [x1, z1] = pts[(i + 1) % pts.length];
    sum += x0 * z1 - x1 * z0;
  }
  return sum * 0.5;
}

function polygonCentroidXZ(pts: Array<[number, number]>): [number, number] {
  const area = signedAreaXZ(pts);
  if (Math.abs(area) < 1e-4) {
    let sx = 0;
    let sz = 0;
    for (const [x, z] of pts) {
      sx += x;
      sz += z;
    }
    return [sx / Math.max(1, pts.length), sz / Math.max(1, pts.length)];
  }
  let cx = 0;
  let cz = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x0, z0] = pts[i];
    const [x1, z1] = pts[(i + 1) % pts.length];
    const cross = x0 * z1 - x1 * z0;
    cx += (x0 + x1) * cross;
    cz += (z0 + z1) * cross;
  }
  const factor = 1 / (6 * area);
  return [cx * factor, cz * factor];
}

function simplifyCollinearXZ(pts: Array<[number, number]>): Array<[number, number]> {
  if (pts.length <= 3) return pts;
  const out: Array<[number, number]> = [];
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

/**
 * Extracts the exact top-cap perimeter polygon in world XZ from a plot's meshes
 * so fences and labels match trapezoidal, triangular, and angled corner parcels.
 */
function extractTopFootprintPolygon(
  meshes: THREE.Mesh[],
  fallbackBox: THREE.Box3
): { footprint: Array<[number, number]>; centroid: [number, number] } {
  const ptMap = new Map<string, [number, number]>();
  const edgeCount = new Map<string, { count: number; from: string; to: string }>();

  const v0 = new THREE.Vector3();
  const v1 = new THREE.Vector3();
  const v2 = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const faceNormal = new THREE.Vector3();
  const keyOf = (x: number, z: number) => `${Math.round(x * 50)},${Math.round(z * 50)}`;

  // Pass 1: compute world maxY so we strictly isolate the top cap (never the bottom face)
  let maxY = -Infinity;
  for (const mesh of meshes) {
    const pos = mesh.geometry.getAttribute('position');
    if (!pos) continue;
    for (let i = 0; i < pos.count; i++) {
      v0.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
      if (v0.y > maxY) maxY = v0.y;
    }
  }

  for (const mesh of meshes) {
    const pos = mesh.geometry.getAttribute('position');
    if (!pos) continue;
    const idx = mesh.geometry.getIndex();
    const triCount = idx ? Math.floor(idx.count / 3) : Math.floor(pos.count / 3);

    for (let t = 0; t < triCount; t++) {
      const i0 = idx ? idx.getX(t * 3) : t * 3;
      const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;

      v0.fromBufferAttribute(pos, i0).applyMatrix4(mesh.matrixWorld);
      v1.fromBufferAttribute(pos, i1).applyMatrix4(mesh.matrixWorld);
      v2.fromBufferAttribute(pos, i2).applyMatrix4(mesh.matrixWorld);

      e1.subVectors(v1, v0);
      e2.subVectors(v2, v0);
      faceNormal.crossVectors(e1, e2);
      const nLen = faceNormal.length();
      if (nLen < 1e-6) continue;

      const avgY = (v0.y + v1.y + v2.y) / 3;
      if (Math.abs(faceNormal.y / nLen) <= 0.65 || avgY < maxY - 0.12) continue;

      let p0: [number, number] = [v0.x, v0.z];
      let p1: [number, number] = [v1.x, v1.z];
      let p2: [number, number] = [v2.x, v2.z];

      const area2 = (p1[0] - p0[0]) * (p2[1] - p0[1]) - (p1[1] - p0[1]) * (p2[0] - p0[0]);
      if (Math.abs(area2) < 1e-4) continue;
      if (area2 < 0) {
        const tmp = p1;
        p1 = p2;
        p2 = tmp;
      }

      const tri: Array<[number, number]> = [p0, p1, p2];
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

  const nextMap = new Map<string, string>();
  for (const entry of edgeCount.values()) {
    if (entry.count === 1) {
      nextMap.set(entry.from, entry.to);
    }
  }

  // Pick the largest closed boundary loop
  let bestLoop: Array<[number, number]> = [];
  let bestArea = 0;
  const visited = new Set<string>();

  for (const start of nextMap.keys()) {
    if (visited.has(start)) continue;
    const loop: Array<[number, number]> = [];
    const localSeen = new Set<string>();
    let curr: string | undefined = start;

    while (curr && !localSeen.has(curr)) {
      localSeen.add(curr);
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
    if (signedAreaXZ(clean) < 0) {
      clean = [...clean].reverse();
    }
    return {
      footprint: clean,
      centroid: polygonCentroidXZ(clean),
    };
  }

  // Fallback to axis-aligned bounding box rectangle
  const rect: Array<[number, number]> = [
    [fallbackBox.min.x, fallbackBox.min.z],
    [fallbackBox.max.x, fallbackBox.min.z],
    [fallbackBox.max.x, fallbackBox.max.z],
    [fallbackBox.min.x, fallbackBox.max.z],
  ];
  return {
    footprint: rect,
    centroid: [(fallbackBox.min.x + fallbackBox.max.x) * 0.5, (fallbackBox.min.z + fallbackBox.max.z) * 0.5],
  };
}

function boxToPlotBounds(box: THREE.Box3, meshes: THREE.Mesh[]): PlotBoundsInfo {
  const center = new THREE.Vector3();
  const size = new THREE.Vector3();
  box.getCenter(center);
  box.getSize(size);

  const width = Math.max(0.1, size.x);
  const depth = Math.max(0.1, size.z);
  const radius = Math.max(1, size.length() * 0.5);

  const { footprint, centroid } = extractTopFootprintPolygon(meshes, box);
  const polygonArea = Math.abs(signedAreaXZ(footprint));
  const measuredAreaSqm = Math.max(1, Math.round(polygonArea > 1 ? polygonArea : width * depth));
  const measuredDimensions = `${formatFeetInches(width)} × ${formatFeetInches(depth)}`;

  return {
    center: [center.x, center.y, center.z],
    size: [size.x, size.y, size.z],
    min: [box.min.x, box.min.y, box.min.z],
    max: [box.max.x, box.max.y, box.max.z],
    radius,
    measuredAreaSqm,
    measuredDimensions,
    footprint,
    centroid,
  };
}

function boxToSceneBounds(box: THREE.Box3): SceneBoundsInfo {
  const center = new THREE.Vector3();
  const size = new THREE.Vector3();
  box.getCenter(center);
  box.getSize(size);
  const radius = Math.max(10, size.length() * 0.5);

  return {
    center: [center.x, center.y, center.z],
    size: [size.x, size.y, size.z],
    min: [box.min.x, box.min.y, box.min.z],
    max: [box.max.x, box.max.y, box.max.z],
    radius,
  };
}

/**
 * Traverses the loaded .glb scene graph, measures every mesh's world bounds,
 * dynamically detects all interactive plot meshes, and attaches metadata or fallbacks.
 */
export function discoverScenePlots(
  root: THREE.Object3D,
  overrides?: Record<string, boolean>
): SceneDiscoveryResult {
  root.updateMatrixWorld(true);

  const plotMeshMap = new Map<string, THREE.Mesh[]>();
  const meshToPlotName = new Map<string, string>();
  const inspectionRecords: MeshInspectionRecord[] = [];
  const totalSceneBox = new THREE.Box3();
  const tempBox = new THREE.Box3();

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || !obj.geometry) return;

    const mesh = obj;
    const logicalName = resolveLogicalMeshName(mesh);
    const isPlot = isPlotMeshName(logicalName, overrides);
    const hasExplicitMetadata = Boolean(findPlotMetadataByName(logicalName));
    const isOverridden = Boolean(overrides && logicalName in overrides);

    tempBox.setFromObject(mesh);
    if (!tempBox.isEmpty()) {
      totalSceneBox.union(tempBox);
    }
    const meshSize = new THREE.Vector3();
    tempBox.getSize(meshSize);

    inspectionRecords.push({
      name: logicalName,
      uuid: mesh.uuid,
      triangles: countTriangles(mesh.geometry),
      boundsSize: [
        Number(meshSize.x.toFixed(2)),
        Number(meshSize.y.toFixed(2)),
        Number(meshSize.z.toFixed(2)),
      ],
      isPlot,
      hasExplicitMetadata,
      isOverridden,
      parentName: mesh.parent?.name || null,
    });

    if (isPlot) {
      const existing = plotMeshMap.get(logicalName) ?? [];
      existing.push(mesh);
      plotMeshMap.set(logicalName, existing);
      meshToPlotName.set(mesh.uuid, logicalName);
    }
  });

  if (totalSceneBox.isEmpty()) {
    totalSceneBox.setFromCenterAndSize(new THREE.Vector3(0, 0, 0), new THREE.Vector3(320, 20, 440));
  }

  const plots: DiscoveredPlot[] = [];
  for (const [plotName, meshes] of plotMeshMap.entries()) {
    const groupBox = new THREE.Box3();
    for (const m of meshes) {
      tempBox.setFromObject(m);
      if (!tempBox.isEmpty()) {
        groupBox.union(tempBox);
      }
    }

    const bounds = boxToPlotBounds(groupBox, meshes);
    const { metadata, isFallback } = resolvePlotMetadata(plotName, bounds);

    plots.push({
      ...metadata,
      bounds,
      isFallback,
      meshUuids: meshes.map((m) => m.uuid),
    });
  }

  plots.sort((a, b) => {
    if (a.isFallback !== b.isFallback) return a.isFallback ? 1 : -1;
    return a.code.localeCompare(b.code, undefined, { numeric: true });
  });

  inspectionRecords.sort((a, b) => {
    if (a.isPlot !== b.isPlot) return a.isPlot ? -1 : 1;
    return a.name.localeCompare(b.name);
  });

  return {
    plots,
    plotMeshMap,
    meshToPlotName,
    inspectionRecords,
    sceneBounds: boxToSceneBounds(totalSceneBox),
  };
}

export function computeOverviewCamera(
  sceneBounds: SceneBoundsInfo,
  aspect = 16 / 9
): {
  position: THREE.Vector3;
  target: THREE.Vector3;
  minDistance: number;
  maxDistance: number;
} {
  const safeAspect = Math.max(0.45, aspect);
  // Keep default target anchored on the main Al Jannat estate while allowing wide pan/zoom to Village, Olive & Compound
  const targetX = sceneBounds.size[0] > 500 ? -34 : sceneBounds.center[0] - 18;
  const targetZ =
    sceneBounds.size[2] > 500
      ? -15
      : Math.min(sceneBounds.max[2] - 210, Math.max(sceneBounds.min[2] + 210, -15));
  const target = new THREE.Vector3(
    targetX,
    sceneBounds.min[1] + 4,
    Number.isFinite(targetZ) ? targetZ : sceneBounds.center[2]
  );

  const elevRad = THREE.MathUtils.degToRad(40);
  const fovHalfRad = THREE.MathUtils.degToRad(24); // half of Canvas fov=48
  const tanHalfH = Math.tan(fovHalfRad) * safeAspect;

  const effectiveWidth = Math.min(sceneBounds.size[2], 420);
  const minDistForWidth = (effectiveWidth * 0.52) / tanHalfH;
  const maxHorizDist = safeAspect < 1.0 ? 420 : 335;
  const horizDist = Math.min(maxHorizDist, Math.max(315, minDistForWidth * Math.cos(elevRad)));
  const height = horizDist * Math.tan(elevRad);

  // Straight plot-side view (+X looking straight toward -X, position.z === target.z)
  const position = new THREE.Vector3(target.x + horizDist, target.y + height, target.z);
  const totalDist = Math.hypot(horizDist, height);

  const maxDistance = Math.round(totalDist + (safeAspect < 1.0 ? 75 : 20));

  return {
    position,
    target,
    minDistance: 55,
    maxDistance,
  };
}

/**
 * Computes a strict 90° top-down orthographic-like overview camera centered on
 * the masterplan (facing North up with a tiny +0.35 X offset to prevent gimbal flip).
 */
export function computeTopOverviewCamera(
  sceneBounds: SceneBoundsInfo,
  aspect = 16 / 9
): {
  position: THREE.Vector3;
  target: THREE.Vector3;
  minDistance: number;
  maxDistance: number;
} {
  const safeAspect = Math.max(0.45, aspect);
  const targetX = sceneBounds.size[0] > 500 ? -34 : sceneBounds.center[0] - 18;
  const targetZ =
    sceneBounds.size[2] > 500
      ? -15
      : Math.min(sceneBounds.max[2] - 210, Math.max(sceneBounds.min[2] + 210, -15));
  const target = new THREE.Vector3(
    targetX,
    sceneBounds.min[1] + 4,
    Number.isFinite(targetZ) ? targetZ : sceneBounds.center[2]
  );

  const fovHalfRad = THREE.MathUtils.degToRad(24);
  const tanHalfH = Math.tan(fovHalfRad) * safeAspect;
  const fitHeight = Math.max(
    (Math.min(sceneBounds.size[2], 440) * 0.54) / tanHalfH,
    375
  );
  const height = safeAspect < 1.0 ? Math.min(520, fitHeight) : Math.min(430, Math.max(375, fitHeight));
  const position = new THREE.Vector3(target.x + 0.35, target.y + height, target.z);

  return {
    position,
    target,
    minDistance: 55,
    maxDistance: Math.round(height + 90),
  };
}

/**
 * Offsets a CCW (signedAreaXZ > 0) polygon outward (positive offset) or inward
 * (negative offset) along each vertex's mitered edge bisector.
 */
export function expandPolygonXZ(
  polygon: Array<[number, number]>,
  offset: number
): Array<[number, number]> {
  const n = polygon.length;
  if (n < 3) return polygon;

  return polygon.map((curr, i) => {
    const prev = polygon[(i - 1 + n) % n];
    const next = polygon[(i + 1) % n];

    const dx1 = curr[0] - prev[0];
    const dz1 = curr[1] - prev[1];
    const len1 = Math.hypot(dx1, dz1) || 1;
    // Outward normal for signedAreaXZ > 0 is (+dz/len, -dx/len)
    const n1x = dz1 / len1;
    const n1z = -dx1 / len1;

    const dx2 = next[0] - curr[0];
    const dz2 = next[1] - curr[1];
    const len2 = Math.hypot(dx2, dz2) || 1;
    const n2x = dz2 / len2;
    const n2z = -dx2 / len2;

    let bx = n1x + n2x;
    let bz = n1z + n2z;
    const bLen = Math.hypot(bx, bz);
    if (bLen < 1e-4) {
      return [curr[0] + n2x * offset, curr[1] + n2z * offset];
    }
    bx /= bLen;
    bz /= bLen;

    const dot = Math.max(0.45, bx * n2x + bz * n2z);
    const miter = Math.min(Math.abs(offset) * 1.85, Math.abs(offset) / dot) * Math.sign(offset);
    return [curr[0] + bx * miter, curr[1] + bz * miter];
  });
}

/**
 * Computes the dominant 4-fold alignment angle (in [-pi/4, +pi/4]) of a plot's
 * footprint edges so tilted parcels rotate upright when focused.
 */
export function computePlotAlignmentAngle(footprint: Array<[number, number]>): number {
  const n = footprint?.length ?? 0;
  if (n < 3) return 0;

  let sx = 0;
  let sy = 0;
  for (let i = 0; i < n; i++) {
    const a = footprint[i];
    const b = footprint[(i + 1) % n];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const len = Math.hypot(dx, dz);
    if (len < 0.5) continue;
    const ang = Math.atan2(dz, dx);
    sx += len * Math.cos(4 * ang);
    sy += len * Math.sin(4 * ang);
  }

  if (sx * sx + sy * sy < 1e-6) return 0;
  const theta = Math.atan2(sy, sx) / 4;
  return Math.abs(theta) < THREE.MathUtils.degToRad(6) ? 0 : theta;
}

/**
 * Computes a strict 90° top-down view rotated to align with the clicked plot's
 * orientation, zoomed and shifted so the plot stays centered with clear room
 * beside the desktop sidebar or above the mobile details card.
 */
export function computePlotTopViewCamera(
  plotBounds: PlotBoundsInfo,
  aspect = 16 / 9,
  viewportWidth?: number,
  _signboardPosition?: [number, number, number]
): { position: THREE.Vector3; target: THREE.Vector3 } {
  const safeAspect = Math.max(0.45, aspect);
  const isMobileLayout = viewportWidth !== undefined ? viewportWidth < 768 : aspect < 1.0;

  let theta = computePlotAlignmentAngle(plotBounds.footprint);
  const pts = plotBounds.footprint;
  const cx = plotBounds.centroid[0];
  const cz = plotBounds.centroid[1];

  const measureProjected = (angle: number) => {
    const cosT = Math.cos(angle);
    const sinT = Math.sin(angle);
    const downX = cosT;
    const downZ = sinT;
    const rightX = sinT;
    const rightZ = -cosT;

    if (pts && pts.length >= 3) {
      let minRX = Infinity;
      let maxRX = -Infinity;
      let minRY = Infinity;
      let maxRY = -Infinity;
      for (const [px, pz] of pts) {
        const dx = px - cx;
        const dz = pz - cz;
        const rx = dx * rightX + dz * rightZ;
        const ry = dx * -downX + dz * -downZ;
        if (rx < minRX) minRX = rx;
        if (rx > maxRX) maxRX = rx;
        if (ry < minRY) minRY = ry;
        if (ry > maxRY) maxRY = ry;
      }
      return {
        cosT,
        sinT,
        downX,
        downZ,
        rightX,
        rightZ,
        spanX: Math.max(12, maxRX - minRX),
        spanY: Math.max(12, maxRY - minRY),
        midRX: (minRX + maxRX) * 0.5,
        midRY: (minRY + maxRY) * 0.5,
      };
    }

    return {
      cosT,
      sinT,
      downX,
      downZ,
      rightX,
      rightZ,
      spanX: Math.max(12, plotBounds.size[2]),
      spanY: Math.max(12, plotBounds.size[0]),
      midRX: 0,
      midRY: 0,
    };
  };

  let proj = measureProjected(theta);

  // For very elongated parcels (e.g. Agriculture Land) on landscape desktop,
  // align the long axis horizontally so the camera zooms in tightly to fill the frame.
  if (!isMobileLayout && proj.spanY > proj.spanX * 1.65) {
    const altA = theta - Math.PI / 2;
    const altB = theta + Math.PI / 2;
    theta = Math.cos(altA) >= 0 ? altA : altB;
    proj = measureProjected(theta);
  }

  const tanHalfFov = Math.tan(THREE.MathUtils.degToRad(24)); // half of Canvas fov=48

  let height: number;
  let shiftRight = 0;
  let shiftDown = 0;

  if (isMobileLayout) {
    const hY = proj.spanY / (0.62 * 2 * tanHalfFov);
    const hX = proj.spanX / (0.9 * 2 * tanHalfFov * safeAspect);
    height = Math.min(620, Math.max(hX, hY, 38));
    const visH = 2 * height * tanHalfFov;
    // Shift camera target Screen-DOWN so the plot sits cleanly above the bottom card & tooltip
    shiftDown = 0.14 * visH;
  } else {
    const drawerPx = (viewportWidth ?? 1280) >= 1024 ? 380 : 340;
    const sidebarFrac = THREE.MathUtils.clamp(
      drawerPx / Math.max(768, viewportWidth ?? 1280),
      0.22,
      0.44
    );
    const hX = proj.spanX / (0.88 * (1 - sidebarFrac) * 2 * tanHalfFov * safeAspect);
    const hY = proj.spanY / (0.9 * 2 * tanHalfFov);
    height = Math.min(520, Math.max(hX, hY, 32));
    const visW = 2 * height * tanHalfFov * safeAspect;
    // Shift camera target Screen-RIGHT so the plot sits centered left of the right-hand drawer
    shiftRight = sidebarFrac * 0.5 * visW;
  }

  // Exact oriented bounding-box midpoint centers irregular & tapered parcels perfectly
  const anchorX = cx + proj.rightX * proj.midRX - proj.downX * proj.midRY;
  const anchorZ = cz + proj.rightZ * proj.midRX - proj.downZ * proj.midRY;

  const target = new THREE.Vector3(
    anchorX + proj.rightX * shiftRight + proj.downX * shiftDown,
    plotBounds.max[1],
    anchorZ + proj.rightZ * shiftRight + proj.downZ * shiftDown
  );

  // Tiny aligned horizontal offset preserves plot rotation with zero gimbal flip at ~89.8°
  const position = new THREE.Vector3(
    target.x + proj.cosT * 0.35,
    plotBounds.max[1] + height,
    target.z + proj.sinT * 0.35
  );

  return { position, target };
}

export function computeHotspotWorldPosition(
  plotBounds: PlotBoundsInfo,
  hotspot: HotspotPin
): [number, number, number] {
  const [rx, ry, rz] = hotspot.relativeOffset;
  const wx = plotBounds.center[0] + rx * plotBounds.size[0];
  const wy = plotBounds.max[1] + 2.2 + Math.max(0, ry) * 2.5;
  const wz = plotBounds.center[2] + rz * plotBounds.size[2];
  return [wx, wy, wz];
}

export function computeHotspotCamera(
  plotBounds: PlotBoundsInfo,
  hotspot: HotspotPin
): { position: THREE.Vector3; target: THREE.Vector3 } {
  const pinWorld = computeHotspotWorldPosition(plotBounds, hotspot);
  const target = new THREE.Vector3(
    (pinWorld[0] + plotBounds.centroid[0]) * 0.55,
    plotBounds.max[1],
    (pinWorld[2] + plotBounds.centroid[1]) * 0.55
  );

  const span = Math.max(plotBounds.size[0], plotBounds.size[2], 22);
  const height = Math.max(span * 1.25, 58);

  const position = new THREE.Vector3(target.x + 0.2, plotBounds.max[1] + height, target.z);

  return { position, target };
}
