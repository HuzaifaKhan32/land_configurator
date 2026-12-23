import * as THREE from 'three';

export type Point2D = [number, number];

export interface RoadPolyline {
  points: Point2D[];
  width: number;
  topY?: number;
  uStart?: number;
  uDir?: 1 | -1;
  isHighway?: boolean;
}

export interface RoadSegment2D {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  halfWidth: number;
}

export interface HouseAnchor {
  x: number;
  z: number;
  yaw: number;
}

export const SOCIETY_ORIGIN: Point2D = [24.39, -296.98];
export const SOCIETY_T: Point2D = [0.7567, -0.6538];
export const SOCIETY_N: Point2D = [-0.6538, -0.7567];
export const SOCIETY_MIN_U = -36;
export const SOCIETY_MAX_U = 36;
export const SOCIETY_DEPTH_V = 58;

export function societyToWorld(u: number, v: number): Point2D {
  return [
    SOCIETY_ORIGIN[0] + u * SOCIETY_T[0] + v * SOCIETY_N[0],
    SOCIETY_ORIGIN[1] + u * SOCIETY_T[1] + v * SOCIETY_N[1],
  ];
}

export const SOCIETY_CLEARANCE = {
  origin: SOCIETY_ORIGIN,
  t: SOCIETY_T,
  n: SOCIETY_N,
  minU: -41,
  maxU: 41,
  minV: -8,
  maxV: 64,
};

function buildSocietyRoadPolylines(): RoadPolyline[] {
  return [
    // Main entrance spine from Main Gate NE road edge through gate arch at u = 2.0
    {
      points: [societyToWorld(2.0, -0.85), societyToWorld(2.0, 20.6)],
      width: 4.2,
      topY: 0.300,
    },
    // Al Jannat Village short driveway connecting spine west edge to Village east gate
    {
      points: [societyToWorld(-7.0, 9.0), societyToWorld(-0.1, 9.0)],
      width: 3.0,
      topY: 0.296,
    },
    // Lower cross-roads (trimmed cleanly to spine & boulevard edges — zero overlap)
    {
      points: [societyToWorld(4.1, 19.1), societyToWorld(21.8, 19.1)],
      width: 3.0,
      topY: 0.296,
    },
    {
      points: [societyToWorld(25.4, 19.1), societyToWorld(33.5, 19.1)],
      width: 3.0,
      topY: 0.296,
    },
    {
      points: [societyToWorld(-33.5, 19.1), societyToWorld(-25.4, 19.1)],
      width: 3.0,
      topY: 0.296,
    },
    // East straight boulevard (south & north segments trimmed to Mid Cross-Avenue edges)
    {
      points: [societyToWorld(23.6, 3.0), societyToWorld(23.6, 38.2)],
      width: 3.6,
      topY: 0.298,
    },
    {
      points: [societyToWorld(23.6, 41.8), societyToWorld(23.6, 53.0)],
      width: 3.6,
      topY: 0.298,
    },
    // West straight boulevard (south & north segments trimmed to Mid Cross-Avenue edges)
    {
      points: [societyToWorld(-23.6, 17.6), societyToWorld(-23.6, 38.2)],
      width: 3.6,
      topY: 0.298,
    },
    {
      points: [societyToWorld(-23.6, 41.8), societyToWorld(-23.6, 53.0)],
      width: 3.6,
      topY: 0.298,
    },
    // Mid straight cross-avenue running full compact width (clear north of Olive Farmhouse)
    {
      points: [societyToWorld(-33.5, 40.0), societyToWorld(33.5, 40.0)],
      width: 3.6,
      topY: 0.300,
    },
    // Upper straight cross-avenue
    {
      points: [societyToWorld(-33.5, 54.5), societyToWorld(33.5, 54.5)],
      width: 3.0,
      topY: 0.296,
    },
    // West-mid sub-road serving West-inner tiny farmhouses
    {
      points: [societyToWorld(-21.8, 29.0), societyToWorld(2.0, 29.0)],
      width: 2.8,
      topY: 0.296,
    },
    // Center-north sub-road separating North-row blocks
    {
      points: [societyToWorld(0.0, 41.8), societyToWorld(0.0, 53.0)],
      width: 3.0,
      topY: 0.296,
    },
  ];
}

export const HIGHWAY_POLYLINES: RoadPolyline[] = [
  // Exact Main Gate north/NW road continuation extended past ±1400m
  {
    points: [
      [-295.92, -9.85],
      [-1340, 886],
    ],
    width: 13.89,
    topY: 0.291,
    isHighway: true,
  },
  // Main Gate NE continuation past Al Jannat Village extended past ±1400m
  {
    points: [
      [-64.63, -208.82],
      [1050, -1172],
    ],
    width: 15.1,
    topY: 0.291,
    isHighway: true,
  },
];

export const SUBROAD_POLYLINES: RoadPolyline[] = [
  // W/NW Collector Road (T-junction at [-255, -45] on Cube.427, +0.005m avoids Z-fighting)
  {
    points: [
      [-255, -45],
      [-345, -150],
      [-310, -280],
      [-430, -1420],
    ],
    width: 10.5,
    topY: 0.296,
  },
  // SW / Sarena City Road (T-junction at [-350, 36.5] on NW Highway, +0.005m avoids Z-fighting)
  {
    points: [
      [-350, 36.5],
      [-255, 215],
      [-90, 290],
      [120, 275],
      [1420, 180],
    ],
    width: 10.5,
    topY: 0.296,
  },
];

const CUBE427_MARKING_POLYLINE: RoadPolyline = {
  points: [
    [-295.92, -9.85],
    [-64.63, -208.82],
  ],
  width: 14.5,
  topY: 0.291,
};

const OUTER_DASH_SKIP_ZONES: Array<[number, number, number]> = [
  [-146, -137, 16],
  [-92, -184, 16],
  [-93.2, -157.5, 16],
];

let cachedDirtTrackTexture: THREE.CanvasTexture | null = null;

/**
 * Generates (once) a seamless 256x256 unpaved desert dirt track texture with
 * soft alpha-feathered edges and two parallel compacted tyre-mark ruts.
 */
export function createDirtTrackTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  if (cachedDirtTrackTexture) {
    const targetAniso = Math.min(maxAnisotropy, 16);
    if (cachedDirtTrackTexture.anisotropy !== targetAniso) {
      cachedDirtTrackTexture.anisotropy = targetAniso;
      cachedDirtTrackTexture.needsUpdate = true;
    }
    return cachedDirtTrackTexture;
  }

  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, size, size);

  // Soft compacted sandy track bed feathered at left/right edges
  const bedGrad = ctx.createLinearGradient(0, 0, size, 0);
  bedGrad.addColorStop(0.0, 'rgba(182, 146, 98, 0.0)');
  bedGrad.addColorStop(0.14, 'rgba(182, 146, 98, 0.42)');
  bedGrad.addColorStop(0.5, 'rgba(202, 168, 120, 0.56)');
  bedGrad.addColorStop(0.86, 'rgba(182, 146, 98, 0.42)');
  bedGrad.addColorStop(1.0, 'rgba(182, 146, 98, 0.0)');
  ctx.fillStyle = bedGrad;
  ctx.fillRect(0, 0, size, size);

  // Two parallel darker tyre-mark ruts
  const drawRut = (centerX: number) => {
    const rutGrad = ctx.createLinearGradient(centerX - 24, 0, centerX + 24, 0);
    rutGrad.addColorStop(0.0, 'rgba(130, 96, 56, 0.0)');
    rutGrad.addColorStop(0.5, 'rgba(124, 90, 50, 0.62)');
    rutGrad.addColorStop(1.0, 'rgba(130, 96, 56, 0.0)');
    ctx.fillStyle = rutGrad;
    ctx.fillRect(centerX - 24, 0, 48, size);
  };
  drawRut(size * 0.31);
  drawRut(size * 0.69);

  // Deterministic grit speckles & subtle tread ticks
  let seed = 44291;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 650; i++) {
    const x = 18 + rand() * (size - 36);
    const y = rand() * size;
    const edgeFade = Math.min(x, size - x) / 36;
    const alpha = Math.min(1, edgeFade) * (0.14 + rand() * 0.22);
    ctx.fillStyle =
      rand() > 0.45 ? `rgba(116, 84, 48, ${alpha})` : `rgba(222, 192, 148, ${alpha})`;
    ctx.fillRect(x, y, 1.4 + rand() * 2.2, 2 + rand() * 4);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = Math.min(maxAnisotropy, 16);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;

  cachedDirtTrackTexture = tex;
  return tex;
}

/**
 * Builds a single merged low-poly BufferGeometry from road polylines.
 * - `'asphaltSlab'`: raised 3D road slab with side skirts down to `bottomY` and
 *   UV scaling matched to Cube.427's Main Gate road (`1/5.272` along length,
 *   width centered at `v = 0.49` spanning `-0.53..1.51` at `width = 13.89m`).
 * - `'alongTrack'`: flat ribbon strip with edge-feathered dirt track UVs.
 */
function buildRibbonGeometry(
  polylines: RoadPolyline[],
  yHeight: number,
  uvMode: 'asphaltSlab' | 'alongTrack',
  tileMeters: number,
  bottomY = yHeight
): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];

  const pushTri = (
    topY: number,
    ax: number,
    az: number,
    au: number,
    av: number,
    bx: number,
    bz: number,
    bu: number,
    bv: number,
    cx: number,
    cz: number,
    cu: number,
    cv: number
  ) => {
    positions.push(ax, topY, az, bx, topY, bz, cx, topY, cz);
    normals.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
    uvs.push(au, av, bu, bv, cu, cv);
  };

  const pushSkirtQuad = (
    ax: number,
    az: number,
    bx: number,
    bz: number,
    topY: number,
    botY: number,
    nx: number,
    nz: number
  ) => {
    positions.push(
      ax, topY, az,
      ax, botY, az,
      bx, botY, bz,
      ax, topY, az,
      bx, botY, bz,
      bx, topY, bz
    );
    normals.push(nx, 0, nz, nx, 0, nz, nx, 0, nz, nx, 0, nz, nx, 0, nz, nx, 0, nz);
    uvs.push(0.07, 1.03, 0.07, 0.91, 0.07, 0.91, 0.07, 1.03, 0.07, 0.91, 0.07, 1.03);
  };

  const ASPHALT_U_METERS = 5.272;
  const MAIN_GATE_WIDTH = 13.89;

  for (const poly of polylines) {
    const pts = poly.points;
    if (pts.length < 2) continue;
    const hw = poly.width * 0.5;
    const topY = uvMode === 'asphaltSlab' ? (poly.topY ?? yHeight) : yHeight;
    const uStart = poly.uStart ?? 0;
    const uDir = poly.uDir ?? 1;
    const vHalf = 1.02 * (poly.width / MAIN_GATE_WIDTH);
    const vLeft = 0.49 - vHalf;
    const vRight = 0.49 + vHalf;
    let cumDist = 0;

    if (uvMode === 'asphaltSlab') {
      // Build continuous mitered left/right vertex pairs so bends have zero overlapping quads or cracks
      const leftPts: Point2D[] = [];
      const rightPts: Point2D[] = [];
      const segNormals: Point2D[] = [];
      const cumDists: number[] = [0];

      for (let i = 0; i < pts.length - 1; i++) {
        const dx = pts[i + 1][0] - pts[i][0];
        const dz = pts[i + 1][1] - pts[i][1];
        const len = Math.hypot(dx, dz) || 1;
        segNormals.push([-dz / len, dx / len]);
        cumDists.push(cumDists[i] + len);
      }

      for (let i = 0; i < pts.length; i++) {
        let mx: number;
        let mz: number;
        let scale = hw;
        if (i === 0) {
          mx = segNormals[0][0];
          mz = segNormals[0][1];
        } else if (i === pts.length - 1) {
          mx = segNormals[segNormals.length - 1][0];
          mz = segNormals[segNormals.length - 1][1];
        } else {
          const n0 = segNormals[i - 1];
          const n1 = segNormals[i];
          const sx = n0[0] + n1[0];
          const sz = n0[1] + n1[1];
          const sl = Math.hypot(sx, sz);
          if (sl < 1e-4) {
            mx = n1[0];
            mz = n1[1];
          } else {
            mx = sx / sl;
            mz = sz / sl;
            const dot = Math.max(0.45, mx * n1[0] + mz * n1[1]);
            scale = Math.min(hw * 1.6, hw / dot);
          }
        }
        leftPts.push([pts[i][0] + mx * scale, pts[i][1] + mz * scale]);
        rightPts.push([pts[i][0] - mx * scale, pts[i][1] - mz * scale]);
      }

      for (let i = 0; i < pts.length - 1; i++) {
        const [l0x, l0z] = leftPts[i];
        const [r0x, r0z] = rightPts[i];
        const [l1x, l1z] = leftPts[i + 1];
        const [r1x, r1z] = rightPts[i + 1];
        const [nx, nz] = segNormals[i];
        const u0 = uStart + uDir * (cumDists[i] / ASPHALT_U_METERS);
        const u1 = uStart + uDir * (cumDists[i + 1] / ASPHALT_U_METERS);

        pushTri(topY, l0x, l0z, u0, vLeft, l1x, l1z, u1, vLeft, r1x, r1z, u1, vRight);
        pushTri(topY, l0x, l0z, u0, vLeft, r1x, r1z, u1, vRight, r0x, r0z, u0, vRight);

        if (topY > bottomY) {
          pushSkirtQuad(l0x, l0z, l1x, l1z, topY, bottomY, nx, nz);
          pushSkirtQuad(r1x, r1z, r0x, r0z, topY, bottomY, -nx, -nz);
        }
      }
      continue;
    }

    for (let i = 0; i < pts.length - 1; i++) {
      const [x0, z0] = pts[i];
      const [x1, z1] = pts[i + 1];
      const dx = x1 - x0;
      const dz = z1 - z0;
      const len = Math.hypot(dx, dz);
      if (len < 1e-3) continue;

      const tx = dx / len;
      const tz = dz / len;
      const nx = -tz;
      const nz = tx;

      const extStart = i > 0 ? Math.min(hw * 0.35, 3.0) : 0;
      const extEnd = i < pts.length - 2 ? Math.min(hw * 0.35, 3.0) : 0;

      const sx = x0 - tx * extStart;
      const sz = z0 - tz * extStart;
      const ex = x1 + tx * extEnd;
      const ez = z1 + tz * extEnd;

      const l0x = sx + nx * hw;
      const l0z = sz + nz * hw;
      const r0x = sx - nx * hw;
      const r0z = sz - nz * hw;

      const l1x = ex + nx * hw;
      const l1z = ez + nz * hw;
      const r1x = ex - nx * hw;
      const r1z = ez - nz * hw;

      const v0 = (cumDist - extStart) / tileMeters;
      const v1 = (cumDist + len + extEnd) / tileMeters;

      // Upward-facing winding (+Y normal)
      pushTri(topY, l0x, l0z, 0, v0, l1x, l1z, 0, v1, r1x, r1z, 1, v1);
      pushTri(topY, l0x, l0z, 0, v0, r1x, r1z, 1, v1, r0x, r0z, 1, v0);

      if (i < pts.length - 2) {
        const capSegs = 6;
        const capR = hw * 0.99;
        for (let s = 0; s < capSegs; s++) {
          const a0 = (s / capSegs) * Math.PI * 2;
          const a1 = ((s + 1) / capSegs) * Math.PI * 2;
          const px0 = x1 + Math.cos(a0) * capR;
          const pz0 = z1 + Math.sin(a0) * capR;
          const px1 = x1 + Math.cos(a1) * capR;
          const pz1 = z1 + Math.sin(a1) * capR;

          const vc = (cumDist + len) / tileMeters;
          pushTri(topY, x1, z1, 0.5, vc, px1, pz1, 0.5 + Math.cos(a1) * 0.35, vc, px0, pz0, 0.5 + Math.cos(a0) * 0.35, vc);
        }
      }

      cumDist += len;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  return geo;
}

/**
 * Generates candidate roadside house placement anchors offset 20-34m off sub-roads
 * and dirt tracks, oriented parallel to each road segment.
 */
function buildHouseAnchors(polylines: RoadPolyline[]): HouseAnchor[] {
  const anchors: HouseAnchor[] = [];
  let seed = 88213;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (const poly of polylines) {
    const pts = poly.points;
    for (let i = 0; i < pts.length - 1; i++) {
      const [x0, z0] = pts[i];
      const [x1, z1] = pts[i + 1];
      const dx = x1 - x0;
      const dz = z1 - z0;
      const len = Math.hypot(dx, dz);
      if (len < 65) continue;

      const tx = dx / len;
      const tz = dz / len;
      const nx = -tz;
      const nz = tx;
      const baseYaw = Math.atan2(tx, tz);

      const step = 46;
      for (let d = 28; d < len - 24; d += step) {
        for (const side of [-1, 1]) {
          if (rand() < 0.22) continue;
          const offset = 21 + rand() * 13;
          const px = x0 + tx * d + nx * side * offset;
          const pz = z0 + tz * d + nz * side * offset;
          // Face the front gate (+Z local) toward the road
          const yaw = side > 0 ? baseYaw + Math.PI * 0.5 : baseYaw - Math.PI * 0.5;
          anchors.push({ x: px, z: pz, yaw });
        }
      }
    }
  }

  return anchors;
}

/**
 * Builds continuous mitered road ribbons with seamless world-space planar XZ UVs
 * (`u = x / tileMeters, v = z / tileMeters`) and solid side skirts — eliminating
 * overlapping quads, corner cracks, UV seams, and Z-fighting on curves & T-junctions.
 */
function buildMiteredRibbonGeometry(
  polylines: RoadPolyline[],
  defaultTopY: number,
  bottomY: number,
  tileMeters = 12
): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];

  const pushTri = (
    y: number,
    ax: number,
    az: number,
    bx: number,
    bz: number,
    cx: number,
    cz: number
  ) => {
    positions.push(ax, y, az, bx, y, bz, cx, y, cz);
    normals.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
    uvs.push(
      ax / tileMeters,
      az / tileMeters,
      bx / tileMeters,
      bz / tileMeters,
      cx / tileMeters,
      cz / tileMeters
    );
  };

  const pushSkirt = (
    ax: number,
    az: number,
    bx: number,
    bz: number,
    topY: number,
    botY: number,
    nx: number,
    nz: number
  ) => {
    if (topY <= botY) return;
    positions.push(
      ax, topY, az,
      ax, botY, az,
      bx, botY, bz,
      ax, topY, az,
      bx, botY, bz,
      bx, topY, bz
    );
    normals.push(nx, 0, nz, nx, 0, nz, nx, 0, nz, nx, 0, nz, nx, 0, nz, nx, 0, nz);
    uvs.push(
      ax / tileMeters, az / tileMeters,
      ax / tileMeters, az / tileMeters,
      bx / tileMeters, bz / tileMeters,
      ax / tileMeters, az / tileMeters,
      bx / tileMeters, bz / tileMeters,
      bx / tileMeters, bz / tileMeters
    );
  };

  for (const poly of polylines) {
    const pts = poly.points;
    if (pts.length < 2) continue;

    const hw = poly.width * 0.5;
    const topY = poly.topY ?? defaultTopY;
    const segNormals: Point2D[] = [];

    for (let i = 0; i < pts.length - 1; i++) {
      const dx = pts[i + 1][0] - pts[i][0];
      const dz = pts[i + 1][1] - pts[i][1];
      const len = Math.hypot(dx, dz) || 1;
      segNormals.push([-dz / len, dx / len]);
    }

    const leftPts: Point2D[] = [];
    const rightPts: Point2D[] = [];

    for (let i = 0; i < pts.length; i++) {
      let mx: number;
      let mz: number;
      let scale = hw;

      if (i === 0) {
        mx = segNormals[0][0];
        mz = segNormals[0][1];
      } else if (i === pts.length - 1) {
        mx = segNormals[segNormals.length - 1][0];
        mz = segNormals[segNormals.length - 1][1];
      } else {
        const n0 = segNormals[i - 1];
        const n1 = segNormals[i];
        const sx = n0[0] + n1[0];
        const sz = n0[1] + n1[1];
        const sl = Math.hypot(sx, sz);
        if (sl < 1e-4) {
          mx = n1[0];
          mz = n1[1];
        } else {
          mx = sx / sl;
          mz = sz / sl;
          const dot = Math.max(0.45, mx * n1[0] + mz * n1[1]);
          scale = Math.min(hw * 1.6, hw / dot);
        }
      }

      leftPts.push([pts[i][0] + mx * scale, pts[i][1] + mz * scale]);
      rightPts.push([pts[i][0] - mx * scale, pts[i][1] - mz * scale]);
    }

    for (let i = 0; i < pts.length - 1; i++) {
      const [l0x, l0z] = leftPts[i];
      const [r0x, r0z] = rightPts[i];
      const [l1x, l1z] = leftPts[i + 1];
      const [r1x, r1z] = rightPts[i + 1];
      const [nx, nz] = segNormals[i];

      pushTri(topY, l0x, l0z, l1x, l1z, r1x, r1z);
      pushTri(topY, l0x, l0z, r1x, r1z, r0x, r0z);
      pushSkirt(l0x, l0z, l1x, l1z, topY, bottomY, nx, nz);
      pushSkirt(r1x, r1z, r0x, r0z, topY, bottomY, -nx, -nz);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  return geo;
}

/**
 * Builds a single merged low-poly BufferGeometry of yellow dashed road centerlines
 * matching the Main Plan's internal road markings, strictly for society roads.
 */
function buildSocietyDashGeometry(
  polylines: RoadPolyline[],
  defaultTopY: number
): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];

  const dashLen = 2.2;
  const gapLen = 2.8;
  const halfW = 0.095;

  for (const poly of polylines) {
    const pts = poly.points;
    if (pts.length < 2) continue;
    const y = (poly.topY ?? defaultTopY) + 0.028;

    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i];
      const [bx, bz] = pts[i + 1];
      const dx = bx - ax;
      const dz = bz - az;
      const len = Math.hypot(dx, dz);
      const inset = Math.min(1.8, len * 0.2);
      const usableLen = len - 2 * inset;
      if (usableLen < dashLen) continue;

      const count = Math.floor((usableLen + gapLen) / (dashLen + gapLen));
      if (count <= 0) continue;

      const patternLen = count * dashLen + (count - 1) * gapLen;
      const startD = (len - patternLen) * 0.5;
      const tx = dx / len;
      const tz = dz / len;
      const nx = -tz;
      const nz = tx;

      for (let k = 0; k < count; k++) {
        const d0 = startD + k * (dashLen + gapLen);
        const d1 = d0 + dashLen;

        const p0x = ax + tx * d0;
        const p0z = az + tz * d0;
        const p1x = ax + tx * d1;
        const p1z = az + tz * d1;

        const l0x = p0x + nx * halfW;
        const l0z = p0z + nz * halfW;
        const r0x = p0x - nx * halfW;
        const r0z = p0z - nz * halfW;
        const l1x = p1x + nx * halfW;
        const l1z = p1z + nz * halfW;
        const r1x = p1x - nx * halfW;
        const r1z = p1z - nz * halfW;

        positions.push(
          l0x, y, l0z,
          l1x, y, l1z,
          r1x, y, r1z,
          l0x, y, l0z,
          r1x, y, r1z,
          r0x, y, r0z
        );
        normals.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  return geo;
}

function buildOuterDashGeometry(
  polylines: RoadPolyline[],
  defaultTopY: number
): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const dashLen = 3.4;
  const gapLen = 5.0;
  const halfW = 0.12;

  const shouldSkip = (x: number, z: number) => {
    for (const [sx, sz, r] of OUTER_DASH_SKIP_ZONES) {
      if (Math.hypot(x - sx, z - sz) < r) return true;
    }
    return false;
  };

  for (const poly of polylines) {
    const pts = poly.points;
    if (pts.length < 2) continue;
    const y = (poly.topY ?? defaultTopY) + 0.027;
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i];
      const [bx, bz] = pts[i + 1];
      const dx = bx - ax;
      const dz = bz - az;
      const len = Math.hypot(dx, dz);
      if (len < dashLen + 4) continue;
      const tx = dx / len;
      const tz = dz / len;
      const nx = -tz;
      const nz = tx;

      for (let d = 3.0; d + dashLen <= len - 2.0; d += dashLen + gapLen) {
        const midD = d + dashLen * 0.5;
        if (shouldSkip(ax + tx * midD, az + tz * midD)) continue;

        const p0x = ax + tx * d;
        const p0z = az + tz * d;
        const p1x = ax + tx * (d + dashLen);
        const p1z = az + tz * (d + dashLen);
        const l0x = p0x + nx * halfW;
        const l0z = p0z + nz * halfW;
        const r0x = p0x - nx * halfW;
        const r0z = p0z - nz * halfW;
        const l1x = p1x + nx * halfW;
        const l1z = p1z + nz * halfW;
        const r1x = p1x - nx * halfW;
        const r1z = p1z - nz * halfW;

        positions.push(
          l0x, y, l0z,
          l1x, y, l1z,
          r1x, y, r1z,
          l0x, y, l0z,
          r1x, y, r1z,
          r0x, y, r0z
        );
        normals.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  return geo;
}

function buildOuterEdgeLineGeometry(
  polylines: RoadPolyline[],
  defaultTopY: number
): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const lineHalfW = 0.09;
  const edgeInset = 0.55;

  const pushStrip = (
    y: number,
    ax: number,
    az: number,
    bx: number,
    bz: number,
    nx: number,
    nz: number
  ) => {
    const l0x = ax + nx * lineHalfW;
    const l0z = az + nz * lineHalfW;
    const r0x = ax - nx * lineHalfW;
    const r0z = az - nz * lineHalfW;
    const l1x = bx + nx * lineHalfW;
    const l1z = bz + nz * lineHalfW;
    const r1x = bx - nx * lineHalfW;
    const r1z = bz - nz * lineHalfW;

    positions.push(
      l0x, y, l0z,
      l1x, y, l1z,
      r1x, y, r1z,
      l0x, y, l0z,
      r1x, y, r1z,
      r0x, y, r0z
    );
    normals.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
  };

  for (const poly of polylines) {
    const pts = poly.points;
    if (pts.length < 2) continue;
    const hw = Math.max(1.2, poly.width * 0.5 - edgeInset);
    const y = (poly.topY ?? defaultTopY) + 0.024;
    const isCube427 = poly === CUBE427_MARKING_POLYLINE;

    for (let i = 0; i < pts.length - 1; i++) {
      const [x0, z0] = pts[i];
      const [x1, z1] = pts[i + 1];
      const dx = x1 - x0;
      const dz = z1 - z0;
      const len = Math.hypot(dx, dz);
      if (len < 2) continue;
      const tx = dx / len;
      const tz = dz / len;
      const nx = -tz;
      const nz = tx;

      for (const side of [-1, 1]) {
        const ox = nx * side * hw;
        const oz = nz * side * hw;
        if (!isCube427) {
          pushStrip(y, x0 + ox, z0 + oz, x1 + ox, z1 + oz, nx, nz);
          continue;
        }
        const chunkLen = 10;
        for (let d = 0; d < len; d += chunkLen) {
          const dEnd = Math.min(len, d + chunkLen);
          const midD = (d + dEnd) * 0.5;
          const mx = x0 + tx * midD + ox;
          const mz = z0 + tz * midD + oz;
          if (Math.hypot(mx - -93.2, mz - -157.5) < 16) continue;
          pushStrip(
            y,
            x0 + tx * d + ox,
            z0 + tz * d + oz,
            x0 + tx * dEnd + ox,
            z0 + tz * dEnd + oz,
            nx,
            nz
          );
        }
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  return geo;
}

function buildOuterCurbGeometry(
  polylines: RoadPolyline[],
  defaultTopY: number,
  bottomY: number
): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const curbW = 0.36;

  const pushQuad = (
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    cx: number, cy: number, cz: number,
    dx: number, dy: number, dz: number,
    nx: number, ny: number, nz: number
  ) => {
    positions.push(
      ax, ay, az,
      bx, by, bz,
      cx, cy, cz,
      ax, ay, az,
      cx, cy, cz,
      dx, dy, dz
    );
    for (let i = 0; i < 6; i++) normals.push(nx, ny, nz);
  };

  for (const poly of polylines) {
    const pts = poly.points;
    if (pts.length < 2) continue;
    const hw = poly.width * 0.5;
    const curbTopY = (poly.topY ?? defaultTopY) + 0.24;

    for (let i = 0; i < pts.length - 1; i++) {
      const [x0, z0] = pts[i];
      const [x1, z1] = pts[i + 1];
      const dx = x1 - x0;
      const dz = z1 - z0;
      const len = Math.hypot(dx, dz);
      if (len < 8) continue;

      const tx = dx / len;
      const tz = dz / len;
      const nx = -tz;
      const nz = tx;

      const startInset = i === 0 ? 6.0 : 0;
      const sx = x0 + tx * startInset;
      const sz = z0 + tz * startInset;

      for (const side of [-1, 1]) {
        const innerOff = hw * side;
        const outerOff = (hw + curbW) * side;
        const i0x = sx + nx * innerOff;
        const i0z = sz + nz * innerOff;
        const i1x = x1 + nx * innerOff;
        const i1z = z1 + nz * innerOff;
        const o0x = sx + nx * outerOff;
        const o0z = sz + nz * outerOff;
        const o1x = x1 + nx * outerOff;
        const o1z = z1 + nz * outerOff;

        if (side > 0) {
          pushQuad(i0x, curbTopY, i0z, i1x, curbTopY, i1z, o1x, curbTopY, o1z, o0x, curbTopY, o0z, 0, 1, 0);
          pushQuad(o0x, curbTopY, o0z, o1x, curbTopY, o1z, o1x, bottomY, o1z, o0x, bottomY, o0z, nx, 0, nz);
          pushQuad(i1x, curbTopY, i1z, i0x, curbTopY, i0z, i0x, bottomY, i0z, i1x, bottomY, i1z, -nx, 0, -nz);
        } else {
          pushQuad(o0x, curbTopY, o0z, o1x, curbTopY, o1z, i1x, curbTopY, i1z, i0x, curbTopY, i0z, 0, 1, 0);
          pushQuad(o1x, curbTopY, o1z, o0x, curbTopY, o0z, o0x, bottomY, o0z, o1x, bottomY, o1z, -nx, 0, -nz);
          pushQuad(i0x, curbTopY, i0z, i1x, curbTopY, i1z, i1x, bottomY, i1z, i0x, bottomY, i0z, nx, 0, nz);
        }
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  return geo;
}

export interface RoadNetworkResult {
  asphaltGeo: THREE.BufferGeometry;
  societyAsphaltGeo: THREE.BufferGeometry;
  societyDashGeo: THREE.BufferGeometry;
  outerDashGeo: THREE.BufferGeometry;
  outerEdgeLineGeo: THREE.BufferGeometry;
  outerCurbGeo: THREE.BufferGeometry;
  roadSegments: RoadSegment2D[];
  outerRoadSegments: RoadSegment2D[];
  houseAnchors: HouseAnchor[];
}

export function buildRoadNetwork(baseY: number): RoadNetworkResult {
  const asphaltPolys = [...HIGHWAY_POLYLINES, ...SUBROAD_POLYLINES];
  const societyPolys = buildSocietyRoadPolylines();
  const markedOuterPolys = [...asphaltPolys, CUBE427_MARKING_POLYLINE];

  const asphaltGeo = buildMiteredRibbonGeometry(asphaltPolys, 0.291, baseY, 12);
  const societyAsphaltGeo = buildMiteredRibbonGeometry(societyPolys, 0.298, baseY, 12);
  const societyDashGeo = buildSocietyDashGeometry(societyPolys, 0.298);
  const outerDashGeo = buildOuterDashGeometry(markedOuterPolys, 0.291);
  const outerEdgeLineGeo = buildOuterEdgeLineGeometry(markedOuterPolys, 0.291);
  const outerCurbGeo = buildOuterCurbGeometry(asphaltPolys, 0.291, baseY);

  const outerRoadSegments: RoadSegment2D[] = [];
  for (const poly of markedOuterPolys) {
    for (let i = 0; i < poly.points.length - 1; i++) {
      const [ax, az] = poly.points[i];
      const [bx, bz] = poly.points[i + 1];
      outerRoadSegments.push({ ax, az, bx, bz, halfWidth: poly.width * 0.5 });
    }
  }

  const roadSegments: RoadSegment2D[] = [...outerRoadSegments];
  for (const poly of societyPolys) {
    for (let i = 0; i < poly.points.length - 1; i++) {
      const [ax, az] = poly.points[i];
      const [bx, bz] = poly.points[i + 1];
      roadSegments.push({ ax, az, bx, bz, halfWidth: poly.width * 0.5 });
    }
  }

  const houseAnchors = buildHouseAnchors(SUBROAD_POLYLINES);

  return {
    asphaltGeo,
    societyAsphaltGeo,
    societyDashGeo,
    outerDashGeo,
    outerEdgeLineGeo,
    outerCurbGeo,
    roadSegments,
    outerRoadSegments,
    houseAnchors,
  };
}
