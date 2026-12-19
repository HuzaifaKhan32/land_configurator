import * as THREE from 'three';

export type Point2D = [number, number];

export interface RoadPolyline {
  points: Point2D[];
  width: number;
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

const HIGHWAY_POLYLINES: RoadPolyline[] = [
  // East-NE arterial extension
  {
    points: [
      [691, -861.5],
      [678, -1150],
      [660, -1550],
    ],
    width: 22,
    isHighway: true,
  },
  // Bold eastern highway corridor running past Al Jannat Compound
  {
    points: [
      [691, -861.5],
      [751, -81],
      [798, 541],
    ],
    width: 22,
    isHighway: true,
  },
  // East-SE arterial extension
  {
    points: [
      [798, 541],
      [824, 920],
      [855, 1480],
    ],
    width: 22,
    isHighway: true,
  },
  // Southwest main arterial extension
  {
    points: [
      [-296, -9.8],
      [-480, 150],
      [-740, 380],
      [-1080, 680],
    ],
    width: 22,
    isHighway: true,
  },
];

const SUBROAD_POLYLINES: RoadPolyline[] = [
  // Zigzag West / Northwest collector road
  {
    points: [
      [-255, -45],
      [-395, -185],
      [-345, -375],
      [-525, -495],
      [-475, -700],
      [-690, -860],
    ],
    width: 10,
  },
  // North cross-link passing strictly north of Olive Farmhouse (z < -435)
  {
    points: [
      [-345, -375],
      [-160, -450],
      [18, -515],
      [165, -475],
      [248, -478],
    ],
    width: 10,
  },
  // Southwest zigzag & southern loop linking SW arterial to eastern highway
  {
    points: [
      [-385, 68],
      [-285, 295],
      [-405, 445],
      [-185, 555],
      [140, 485],
      [375, 575],
      [600, 505],
      [794, 495],
    ],
    width: 10,
  },
  // Central-East zigzag connector (southern loop to eastern highway)
  {
    points: [
      [140, 485],
      [355, 315],
      [565, 345],
      [780, 275],
    ],
    width: 10,
  },
  // Compound spur linking south of Al Jannat Compound to central-east zigzag
  {
    points: [
      [630, -63],
      [612, 115],
      [440, 165],
      [355, 315],
    ],
    width: 10,
  },
  // Northeast zigzag loop linking main road past Olive to eastern highway
  {
    points: [
      [345, -562],
      [235, -705],
      [395, -835],
      [689, -810],
    ],
    width: 10,
  },
];

const DIRT_TRACK_POLYLINES: RoadPolyline[] = [
  // South-west desert trail
  {
    points: [
      [-405, 445],
      [-555, 550],
      [-675, 720],
      [-860, 815],
    ],
    width: 7.5,
  },
  // Far-west dunes trail
  {
    points: [
      [-395, -185],
      [-610, -210],
      [-760, -100],
      [-920, -170],
    ],
    width: 7.5,
  },
  // North-west basin trail
  {
    points: [
      [-525, -495],
      [-720, -455],
      [-850, -595],
    ],
    width: 7.5,
  },
  // East-south open sand trail
  {
    points: [
      [780, 275],
      [940, 235],
      [1085, 360],
    ],
    width: 7.5,
  },
  // North-east desert trail
  {
    points: [
      [689, -810],
      [885, -735],
      [1040, -590],
    ],
    width: 7.5,
  },
  // South-east sand trail
  {
    points: [
      [375, 575],
      [420, 745],
      [615, 860],
    ],
    width: 7.5,
  },
  // Mid-west flank trail
  {
    points: [
      [-285, 295],
      [-480, 325],
      [-615, 210],
    ],
    width: 7.5,
  },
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
 * Builds a single merged flat low-poly ribbon BufferGeometry from road polylines,
 * adding subtle overlap extensions and corner caps so zigzag bends stay gap-free.
 */
function buildRibbonGeometry(
  polylines: RoadPolyline[],
  yHeight: number,
  uvMode: 'worldXZ' | 'alongTrack',
  tileMeters: number
): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];

  const pushTri = (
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
    positions.push(ax, yHeight, az, bx, yHeight, bz, cx, yHeight, cz);
    normals.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
    uvs.push(au, av, bu, bv, cu, cv);
  };

  for (const poly of polylines) {
    const pts = poly.points;
    if (pts.length < 2) continue;
    const hw = poly.width * 0.5;
    let cumDist = 0;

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

      // Slight overlap at interior joints so sharp zigzag bends never show cracks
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

      const uvL0: Point2D = uvMode === 'worldXZ' ? [l0x / tileMeters, l0z / tileMeters] : [0, v0];
      const uvR0: Point2D = uvMode === 'worldXZ' ? [r0x / tileMeters, r0z / tileMeters] : [1, v0];
      const uvL1: Point2D = uvMode === 'worldXZ' ? [l1x / tileMeters, l1z / tileMeters] : [0, v1];
      const uvR1: Point2D = uvMode === 'worldXZ' ? [r1x / tileMeters, r1z / tileMeters] : [1, v1];

      // Upward-facing winding (CCW looking from +Y down toward -Y)
      pushTri(l0x, l0z, uvL0[0], uvL0[1], l1x, l1z, uvL1[0], uvL1[1], r1x, r1z, uvR1[0], uvR1[1]);
      pushTri(l0x, l0z, uvL0[0], uvL0[1], r1x, r1z, uvR1[0], uvR1[1], r0x, r0z, uvR0[0], uvR0[1]);

      // Small hexagonal bend cap at interior joints for crisp rounded zigzag corners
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

          if (uvMode === 'worldXZ') {
            pushTri(
              x1,
              z1,
              x1 / tileMeters,
              z1 / tileMeters,
              px1,
              pz1,
              px1 / tileMeters,
              pz1 / tileMeters,
              px0,
              pz0,
              px0 / tileMeters,
              pz0 / tileMeters
            );
          } else {
            const vc = (cumDist + len) / tileMeters;
            pushTri(x1, z1, 0.5, vc, px1, pz1, 0.5 + Math.cos(a1) * 0.35, vc, px0, pz0, 0.5 + Math.cos(a0) * 0.35, vc);
          }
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
 * Builds a single merged geometry of yellow dashed center markings along the
 * bold main highway segments.
 */
function buildHighwayDashGeometry(polylines: RoadPolyline[], yHeight: number): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const dashLen = 7.0;
  const gapLen = 10.0;
  const halfW = 0.325;

  for (const poly of polylines) {
    if (!poly.isHighway) continue;
    const pts = poly.points;
    for (let i = 0; i < pts.length - 1; i++) {
      const [x0, z0] = pts[i];
      const [x1, z1] = pts[i + 1];
      const dx = x1 - x0;
      const dz = z1 - z0;
      const len = Math.hypot(dx, dz);
      if (len < dashLen * 1.2) continue;

      const tx = dx / len;
      const tz = dz / len;
      const nx = -tz;
      const nz = tx;

      for (let d = 6; d + dashLen < len - 6; d += dashLen + gapLen) {
        const sx = x0 + tx * d;
        const sz = z0 + tz * d;
        const ex = sx + tx * dashLen;
        const ez = sz + tz * dashLen;

        const l0x = sx + nx * halfW;
        const l0z = sz + nz * halfW;
        const r0x = sx - nx * halfW;
        const r0z = sz - nz * halfW;
        const l1x = ex + nx * halfW;
        const l1z = ez + nz * halfW;
        const r1x = ex - nx * halfW;
        const r1z = ez - nz * halfW;

        positions.push(
          l0x, yHeight, l0z,
          l1x, yHeight, l1z,
          r1x, yHeight, r1z,
          l0x, yHeight, l0z,
          r1x, yHeight, r1z,
          r0x, yHeight, r0z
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

export interface RoadNetworkResult {
  asphaltGeo: THREE.BufferGeometry;
  highwayDashGeo: THREE.BufferGeometry;
  dirtTrackGeo: THREE.BufferGeometry;
  roadSegments: RoadSegment2D[];
  houseAnchors: HouseAnchor[];
}

export function buildRoadNetwork(baseY: number): RoadNetworkResult {
  const asphaltY = baseY + 0.34;
  const asphaltPolys = [...HIGHWAY_POLYLINES, ...SUBROAD_POLYLINES];

  const asphaltGeo = buildRibbonGeometry(asphaltPolys, asphaltY, 'worldXZ', 12);
  const highwayDashGeo = buildHighwayDashGeometry(HIGHWAY_POLYLINES, asphaltY + 0.03);
  const dirtTrackGeo = buildRibbonGeometry(DIRT_TRACK_POLYLINES, baseY + 0.24, 'alongTrack', 14);

  const roadSegments: RoadSegment2D[] = [];
  for (const poly of [...asphaltPolys, ...DIRT_TRACK_POLYLINES]) {
    for (let i = 0; i < poly.points.length - 1; i++) {
      const [ax, az] = poly.points[i];
      const [bx, bz] = poly.points[i + 1];
      roadSegments.push({ ax, az, bx, bz, halfWidth: poly.width * 0.5 });
    }
  }

  const houseAnchors = buildHouseAnchors([...SUBROAD_POLYLINES, ...DIRT_TRACK_POLYLINES]);

  return {
    asphaltGeo,
    highwayDashGeo,
    dirtTrackGeo,
    roadSegments,
    houseAnchors,
  };
}
