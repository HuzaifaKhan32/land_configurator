export type Point2D = [number, number];

export const SOCIETY_ORIGIN: Point2D = [24.39, -296.98];
export const SOCIETY_T: Point2D = [0.7567, -0.6538];
export const SOCIETY_N: Point2D = [-0.6538, -0.7567];
export const SOCIETY_MIN_U = -80;
export const SOCIETY_MAX_U = 84;
export const SOCIETY_DEPTH_V = 140;

export function societyToWorld(u: number, v: number): Point2D {
  return [
    SOCIETY_ORIGIN[0] + u * SOCIETY_T[0] + v * SOCIETY_N[0],
    SOCIETY_ORIGIN[1] + u * SOCIETY_T[1] + v * SOCIETY_N[1],
  ];
}

function polygonCentroid(poly: Point2D[]): Point2D {
  if (poly.length === 0) return [0, 0];
  let area = 0;
  let cx = 0;
  let cz = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x0, z0] = poly[i];
    const [x1, z1] = poly[(i + 1) % poly.length];
    const cross = x0 * z1 - x1 * z0;
    area += cross;
    cx += (x0 + x1) * cross;
    cz += (z0 + z1) * cross;
  }
  area *= 0.5;
  if (Math.abs(area) < 1e-4) {
    return [
      poly.reduce((s, p) => s + p[0], 0) / poly.length,
      poly.reduce((s, p) => s + p[1], 0) / poly.length,
    ];
  }
  return [cx / (6 * area), cz / (6 * area)];
}

// ---------------------------------------------------------------------------
// Sarena City (Sarina City) — Exact Wrap-Around Boundary Hugging East & South Walls
// ---------------------------------------------------------------------------

export const SARENA_CITY_BOUNDARY_POLYGON: Point2D[] = [
  [147, -90],
  [147, 178],
  [2.5, 209.5],
  [-94, 247],
  [-62, 332],
  [28, 318],
  [98, 465],
  [268, 615],
  [398, 530],
  [310, 418],
  [370, 350],
  [392, 282],
  [492, 265],
  [560, 152],
  [458, 42],
  [418, 125],
  [278, -15],
  [242, -165],
];

export const SARENA_CITY_CENTER: Point2D = polygonCentroid(SARENA_CITY_BOUNDARY_POLYGON);

// Subtle internal planned avenue tracks echoing the satellite street plan inside Sarina City
export const SARENA_CITY_INTERIOR_TRACKS: Array<[Point2D, Point2D]> = [
  [[147, 178], [392, 282]],
  [[2.5, 209.5], [310, 418]],
  [[98, 465], [458, 42]],
  [[28, 318], [370, 350]],
  [[242, -165], [492, 265]],
  [[268, 615], [370, 350]],
];

// ---------------------------------------------------------------------------
// Behind ("Other Area") Compound — Closed Rectangular Block in West Concave Notch
// ---------------------------------------------------------------------------

export const BEHIND_COMPOUND_POLYGON: Point2D[] = [
  [-42.6, -77.8],   // Top-Right (near West wall north end)
  [-75.5, 126.4],   // Bottom-Right (inside concave notch)
  [-178.2, 109.8],  // Bottom-Left
  [-145.3, -94.4],  // Top-Left (clear of Agri Land 2 & Main Gate highway)
];

// Backwards-compatible alias referencing the closed compound perimeter
export const BEHIND_BOUNDARY_WALL_POINTS: Point2D[] = [
  ...BEHIND_COMPOUND_POLYGON,
  BEHIND_COMPOUND_POLYGON[0],
];

function behindUV(u: number, v: number): Point2D {
  // Bilinear interpolation across [Top-Left (0,0), Top-Right (1,0), Bottom-Right (1,1), Bottom-Left (0,1)]
  const tl = BEHIND_COMPOUND_POLYGON[3];
  const tr = BEHIND_COMPOUND_POLYGON[0];
  const br = BEHIND_COMPOUND_POLYGON[1];
  const bl = BEHIND_COMPOUND_POLYGON[2];
  const topX = tl[0] + (tr[0] - tl[0]) * u;
  const topZ = tl[1] + (tr[1] - tl[1]) * u;
  const botX = bl[0] + (br[0] - bl[0]) * u;
  const botZ = bl[1] + (br[1] - bl[1]) * u;
  return [
    Math.round((topX + (botX - topX) * v) * 10) / 10,
    Math.round((topZ + (botZ - topZ) * v) * 10) / 10,
  ];
}

// 3-column rectangular walled paddocks/plots matching the reference diagram
export const BEHIND_COMPOUND_DIVIDERS: Array<[Point2D, Point2D]> = [
  // 2 longitudinal column walls
  [behindUV(0.30, 0), behindUV(0.30, 1)],
  [behindUV(0.68, 0), behindUV(0.68, 1)],

  // Left column horizontal dividers
  [behindUV(0, 0.22), behindUV(0.30, 0.22)],
  [behindUV(0, 0.45), behindUV(0.30, 0.45)],
  [behindUV(0, 0.68), behindUV(0.30, 0.68)],
  [behindUV(0, 0.86), behindUV(0.30, 0.86)],

  // Center column divider + lower center split
  [behindUV(0.30, 0.44), behindUV(0.68, 0.44)],
  [behindUV(0.49, 0.44), behindUV(0.49, 1)],

  // Right column horizontal dividers
  [behindUV(0.68, 0.22), behindUV(1, 0.22)],
  [behindUV(0.68, 0.44), behindUV(1, 0.44)],
  [behindUV(0.68, 0.66), behindUV(1, 0.66)],
  [behindUV(0.68, 0.85), behindUV(1, 0.85)],
];

export const BEHIND_BOUNDARY_LABEL_POS: [number, number, number] = [-110.4, 0.4, 16.0];

// ---------------------------------------------------------------------------
// Al Jannat Village — Exact Map Boundary & 22 Farmhouses
// Rename any farmhouse's `name` below whenever final names are ready.
// ---------------------------------------------------------------------------

export const AL_JANNAT_VILLAGE_BOUNDARY_UV: Point2D[] = [
  [-76, 0],
  [80, 0],
  [84, 52],
  [74, 102],
  [56, 140],
  [-62, 136],
  [-80, 82],
];

export const AL_JANNAT_VILLAGE_POLYGON_WORLD: Point2D[] = AL_JANNAT_VILLAGE_BOUNDARY_UV.map(
  ([u, v]) => societyToWorld(u, v)
);

export const AL_JANNAT_VILLAGE_CENTER: Point2D = societyToWorld(0, 68);

export interface VillageFarmhouseSpec {
  id: string;
  name: string;
  u: number;
  v: number;
  hw: number;
  hd: number;
  faceYaw: number;
  variant: 0 | 1;
  hasPool: boolean;
  isFeatured: boolean;
  worldPos: Point2D;
}

interface RawVillageFarmhouse {
  id: string;
  name: string;
  u: number;
  v: number;
  hw: number;
  hd: number;
  faceYaw: number;
  variant: 0 | 1;
  hasPool?: boolean;
  isFeatured?: boolean;
}

const RAW_VILLAGE_FARMHOUSES: RawVillageFarmhouse[] = [
  // Row 1 (v = 17, facing south gate lane)
  { id: 'fh-01', name: 'Arham Farm House', u: -57, v: 17, hw: 13, hd: 11, faceYaw: Math.PI, variant: 0, isFeatured: true },
  { id: 'fh-02', name: 'Farmhouse 2',      u: -21, v: 17, hw: 14, hd: 11, faceYaw: Math.PI, variant: 1 },
  { id: 'fh-03', name: 'Farmhouse 3',      u:  21, v: 17, hw: 14, hd: 11, faceYaw: Math.PI, variant: 0 },
  { id: 'fh-04', name: 'Farmhouse 4',      u:  60, v: 17, hw: 13, hd: 11, faceYaw: Math.PI, variant: 1 },

  // Row 2 (v = 51, facing north-mid cross-lane)
  { id: 'fh-05', name: 'Farmhouse 5',      u: -58, v: 51, hw: 13,  hd: 11, faceYaw: 0, variant: 1 },
  { id: 'fh-06', name: 'Farmhouse 6',      u: -28, v: 51, hw: 8.2, hd: 11, faceYaw: 0, variant: 0 },
  { id: 'fh-07', name: 'Olive Farm House', u: -11, v: 51, hw: 8.2, hd: 11, faceYaw: 0, variant: 1, isFeatured: true },
  { id: 'fh-08', name: 'Farmhouse 8',      u:  12, v: 51, hw: 8.2, hd: 11, faceYaw: 0, variant: 0 },
  { id: 'fh-09', name: 'Farmhouse 9',      u:  29, v: 51, hw: 8.2, hd: 11, faceYaw: 0, variant: 1 },
  { id: 'fh-10', name: 'Farmhouse 10',     u:  60, v: 51, hw: 13,  hd: 11, faceYaw: 0, variant: 0 },

  // Row 3 (v = 85, facing central cross-lane)
  { id: 'fh-11', name: 'Farmhouse 11',     u: -58, v: 85, hw: 13,   hd: 11, faceYaw: Math.PI, variant: 0 },
  { id: 'fh-12', name: 'Farmhouse 12',     u: -28, v: 85, hw: 8.2,  hd: 11, faceYaw: Math.PI, variant: 1 },
  { id: 'fh-13', name: 'Farmhouse 13',     u: -11, v: 85, hw: 8.2,  hd: 11, faceYaw: Math.PI, variant: 0 },
  { id: 'fh-14', name: 'Farmhouse 14',     u:  12, v: 85, hw: 8.2,  hd: 11, faceYaw: Math.PI, variant: 1 },
  { id: 'fh-15', name: 'Farmhouse 15',     u:  29, v: 85, hw: 8.2,  hd: 11, faceYaw: Math.PI, variant: 0 },
  { id: 'fh-16', name: 'Farmhouse 16',     u:  58, v: 85, hw: 11.5, hd: 11, faceYaw: Math.PI, variant: 1 },

  // Row 4 (v = 119, facing upper cross-lane)
  { id: 'fh-17', name: 'Farmhouse 17',     u: -53, v: 119, hw: 9.0, hd: 11, faceYaw: 0, variant: 1 },
  { id: 'fh-18', name: 'Farmhouse 18',     u: -28, v: 119, hw: 8.2, hd: 11, faceYaw: 0, variant: 0 },
  { id: 'fh-19', name: 'Farmhouse 19',     u: -11, v: 119, hw: 8.2, hd: 11, faceYaw: 0, variant: 1 },
  { id: 'fh-20', name: 'Farmhouse 20',     u:  12, v: 119, hw: 8.2, hd: 11, faceYaw: 0, variant: 0 },
  { id: 'fh-21', name: 'Farmhouse 21',     u:  29, v: 119, hw: 8.2, hd: 11, faceYaw: 0, variant: 1 },
  { id: 'fh-22', name: 'Farmhouse 22',     u:  51, v: 119, hw: 7.5, hd: 11, faceYaw: 0, variant: 0 },
];

export const AL_JANNAT_VILLAGE_FARMHOUSES: VillageFarmhouseSpec[] = RAW_VILLAGE_FARMHOUSES.map(
  (item) => ({
    ...item,
    hasPool: item.hasPool ?? true,
    isFeatured: item.isFeatured ?? false,
    worldPos: societyToWorld(item.u, item.v),
  })
);

export interface VillageRoadSpecUV {
  from: Point2D;
  to: Point2D;
  width: number;
  topY: number;
}

// Cleanly trimmed internal lanes inside Al Jannat Village (zero overlapping intersections)
export const AL_JANNAT_VILLAGE_ROADS_UV: VillageRoadSpecUV[] = [
  // Main entrance spine (u = 0) from NE highway edge through grand gate up to north row
  { from: [0, -0.85], to: [0, 134], width: 5.2, topY: 0.300 },
  // West avenue (u = -40)
  { from: [-40, 4.5], to: [-40, 132], width: 4.0, topY: 0.298 },
  // East avenue (u = 40)
  { from: [40, 4.5], to: [40, 133], width: 4.0, topY: 0.298 },

  // Cross-lane v = 34 (trimmed to avenues & spine)
  { from: [-72, 34], to: [-42, 34], width: 3.6, topY: 0.296 },
  { from: [-38, 34], to: [-2.6, 34], width: 3.6, topY: 0.296 },
  { from: [2.6, 34], to: [38, 34], width: 3.6, topY: 0.296 },
  { from: [42, 34], to: [77, 34], width: 3.6, topY: 0.296 },

  // Cross-lane v = 68 (trimmed to avenues & spine)
  { from: [-75, 68], to: [-42, 68], width: 3.6, topY: 0.296 },
  { from: [-38, 68], to: [-2.6, 68], width: 3.6, topY: 0.296 },
  { from: [2.6, 68], to: [38, 68], width: 3.6, topY: 0.296 },
  { from: [42, 68], to: [75, 68], width: 3.6, topY: 0.296 },

  // Cross-lane v = 102 (trimmed to avenues & spine)
  { from: [-68, 102], to: [-42, 102], width: 3.6, topY: 0.296 },
  { from: [-38, 102], to: [-2.6, 102], width: 3.6, topY: 0.296 },
  { from: [2.6, 102], to: [38, 102], width: 3.6, topY: 0.296 },
  { from: [42, 102], to: [67, 102], width: 3.6, topY: 0.296 },
];
