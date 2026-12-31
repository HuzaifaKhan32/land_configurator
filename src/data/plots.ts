import type {
  DiscoveredPlot,
  HotspotPin,
  PlotBoundsInfo,
  PlotMetadata,
  PlotStatus,
} from '@/types/plot';

export const MODEL_URL = '/models/land_4.glb';

export interface GalleryImage {
  src: string;
  alt: string;
  tag: string;
}

const DEFAULT_GOOGLE_MAPS_URL = 'https://maps.app.goo.gl/EWoiHHctimAnkH5Q8';
const ALLOWED_MAPS_HOSTS = new Set([
  'maps.app.goo.gl',
  'maps.google.com',
  'www.google.com',
  'goo.gl',
]);

function resolveSafeMapsUrl(raw?: string): string {
  if (!raw) return DEFAULT_GOOGLE_MAPS_URL;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' && ALLOWED_MAPS_HOSTS.has(parsed.hostname)) {
      return parsed.toString();
    }
  } catch {
    // Fall back to verified default
  }
  return DEFAULT_GOOGLE_MAPS_URL;
}

export const GOOGLE_MAPS_URL = resolveSafeMapsUrl(
  typeof process !== 'undefined' ? process.env.NEXT_PUBLIC_GOOGLE_MAPS_URL : undefined
);

export const SITE_LOCATION_SHORT = 'Gadap, Karachi';

export const PLOT_GALLERY_IMAGES: GalleryImage[] = [
  {
    src: '/images/gallery/site-boulevard.webp',
    alt: 'Tree-lined farmhouse estate boulevard and fenced plots',
    tag: 'Site View',
  },
  {
    src: '/images/gallery/site-plots.webp',
    alt: 'Level farmhouse land parcels with white perimeter fencing',
    tag: 'Site Plots',
  },
  {
    src: '/images/gallery/cattle-pasture.webp',
    alt: 'Lush green cattle pasture and ranch fencing on site',
    tag: 'Cattle Farm',
  },
  {
    src: '/images/gallery/aerial-estate.webp',
    alt: 'Aerial view of the fenced farmhouse estate and hills',
    tag: 'Aerial View',
  },
];

/**
 * Configure NEXT_PUBLIC_WHATSAPP_NUMBER in .env.local for production leads.
 * Digits only (country code + number), e.g. 923332272020.
 */
const DEFAULT_WHATSAPP_NUMBER = '923332272020';

function normalizeWhatsAppPhone(raw?: string): string {
  const digits = (raw ?? '').replace(/[^\d]/g, '');
  return digits.length >= 10 && digits.length <= 15 ? digits : DEFAULT_WHATSAPP_NUMBER;
}

export const WHATSAPP_NUMBER = normalizeWhatsAppPhone(
  typeof process !== 'undefined' ? process.env.NEXT_PUBLIC_WHATSAPP_NUMBER : undefined
);

/**
 * Normalizes a scene node / mesh name so Blender names with dots or spaces
 * (e.g. "Cube.001") match Three.js GLTFLoader's sanitized names ("Cube001").
 */
export function normalizeMeshKey(name: string): string {
  return name.replace(/[.\s_-]+/g, '').toLowerCase();
}

/**
 * Regex patterns used to automatically detect interactive plot meshes in any
 * future .glb even if not listed in PLOT_METADATA (avoiding generic Cube.* props).
 */
export const PLOT_NAME_PATTERNS: RegExp[] = [
  /^plot[\s_-]*/i,
  /^parcel[\s_-]*/i,
  /^lot[\s_-]*/i,
  /^zone[\s_-]*/i,
  /^block[\s_-]*/i,
  /^unit[\s_-]*/i,
  /^villa[\s_-]*/i,
  /^farmhouse[\s_-]*/i,
];

/**
 * Background / scenery mesh name patterns excluded from automatic plot discovery
 * unless explicitly listed in PLOT_METADATA or toggled in the Mesh Inspector.
 */
export const ENVIRONMENT_EXCLUDE_PATTERNS: RegExp[] = [
  /plane|terrain|ground|landscape|land_base|base_mesh|earth|soil/i,
  /road|street|path|highway|asphalt|pavement|sidewalk|bridge/i,
  /water|pond|lake|river|ocean|sea|stream|pool/i,
  /tree|forest|foliage|bush|shrub|grass|rock|stone|mountain|hill_bg/i,
  /lamp|gate|industrial|circle|model_|sky|cloud|light|camera|prop|fence|pole|car|sign/i,
];

type ZoneKey =
  | 'gate-grand'
  | 'west-anchor'
  | 'west-outer'
  | 'west-sw-wing'
  | 'west-inner-spine'
  | 'east-north-front'
  | 'east-inner-col'
  | 'east-outer-col';

interface CompactPlotSpec {
  meshName: string;
  plotNumber: number;
  customLabel?: string;
  zone: ZoneKey;
  status: PlotStatus;
  areaSqYds: number;
  dimensions: string;
  facing: string;
  ratePerSqYd?: number;
  extraTags?: string[];
  note?: string;
}

const SQ_YD_TO_SQ_M = 0.836127;
const SQ_YD_TO_SQ_FT = 9;
const SQ_M_TO_SQ_FT = 10.7639;

function formatFeetInchesFromMeters(meters: number): string {
  const sign = meters < 0 ? '-' : '+';
  const totalInches = Math.round(Math.abs(meters) / 0.0254);
  const feet = Math.floor(totalInches / 12);
  const inches = totalInches % 12;
  return inches === 0 ? `${sign}${feet}'` : `${sign}${feet}'-${inches}"`;
}

const ZONE_DEFAULTS: Record<
  ZoneKey,
  {
    type: string;
    tags: string[];
    descriptionPrefix: string;
    hotspots: HotspotPin[];
  }
> = {
  'gate-grand': {
    type: 'Main Gate Agriculture Land',
    tags: [],
    descriptionPrefix: 'Expansive agriculture land along the 40ft main road & 60ft boulevard.',
    hotspots: [],
  },
  'west-anchor': {
    type: '60ft Boulevard Frontage',
    tags: [],
    descriptionPrefix: 'North anchor parcel on the 60ft boulevard & 30ft spine road.',
    hotspots: [
      {
        id: 'wa-blvd',
        label: '60ft Road',
        category: 'access',
        note: 'Direct access off the 60ft entrance boulevard.',
        relativeOffset: [0, 0.45, -0.38],
      },
      {
        id: 'wa-clubhouse',
        label: 'Clubhouse',
        category: 'amenity',
        note: 'Adjacent to the Clubhouse courtyard & pool.',
        relativeOffset: [-0.32, 0.45, -0.25],
      },
    ],
  },
  'west-outer': {
    type: 'West Outer Road Lot',
    tags: [],
    descriptionPrefix: 'West block parcel fronting the 30ft outer perimeter road.',
    hotspots: [
      {
        id: 'wo-road',
        label: '30ft Road',
        category: 'access',
        note: 'Entry along the 30ft western perimeter road.',
        relativeOffset: [-0.36, 0.4, 0.05],
      },
      {
        id: 'wo-lawn',
        label: 'Sunset Lawn',
        category: 'sun',
        note: 'Open afternoon sun across the western lawn.',
        relativeOffset: [0.15, 0.45, 0.15],
      },
    ],
  },
  'west-sw-wing': {
    type: 'South-West Wing Lot',
    tags: [],
    descriptionPrefix: 'Angled south-west wing parcel along the 30ft loop road.',
    hotspots: [
      {
        id: 'sw-entry',
        label: '30ft Loop',
        category: 'access',
        note: 'Frontage on the south-west 30ft outer loop.',
        relativeOffset: [-0.28, 0.4, 0.2],
      },
      {
        id: 'sw-garden',
        label: 'Orchard Edge',
        category: 'sun',
        note: 'Quiet south-west exposure for shaded gardens.',
        relativeOffset: [0.15, 0.45, -0.1],
      },
    ],
  },
  'west-inner-spine': {
    type: 'Central Avenue Lot',
    tags: [],
    descriptionPrefix: 'Level parcel fronting the tree-lined 30ft central spine road.',
    hotspots: [
      {
        id: 'wis-ave',
        label: 'Central Spine',
        category: 'access',
        note: 'Direct access to the 30ft tree-lined spine road.',
        relativeOffset: [0.38, 0.4, 0],
      },
      {
        id: 'wis-lawn',
        label: 'Sunset Lawn',
        category: 'sun',
        note: 'Balanced footprint for a villa & courtyard pool.',
        relativeOffset: [-0.25, 0.45, 0.1],
      },
    ],
  },
  'east-north-front': {
    type: 'North-East Boulevard Lot',
    tags: [],
    descriptionPrefix: 'North-east block parcel fronting the 60ft entrance road.',
    hotspots: [
      {
        id: 'enf-road',
        label: '60ft Road',
        category: 'access',
        note: 'Direct northern access off the 60ft boulevard.',
        relativeOffset: [0, 0.45, -0.36],
      },
      {
        id: 'enf-sun',
        label: 'Morning Patio',
        category: 'sun',
        note: 'Bright eastern morning aspect.',
        relativeOffset: [0.25, 0.45, 0.15],
      },
    ],
  },
  'east-inner-col': {
    type: 'East Inner Avenue Lot',
    tags: [],
    descriptionPrefix: 'Rectangular eastern parcel along the 30ft central spine road.',
    hotspots: [
      {
        id: 'eic-ave',
        label: 'Central Spine',
        category: 'access',
        note: 'Fronts the 30ft tree-lined central avenue.',
        relativeOffset: [-0.36, 0.4, 0],
      },
      {
        id: 'eic-lawn',
        label: 'East Lawn',
        category: 'amenity',
        note: 'Sheltered courtyard aspect with morning light.',
        relativeOffset: [0.22, 0.45, 0.1],
      },
    ],
  },
  'east-outer-col': {
    type: 'East Perimeter Lot',
    tags: [],
    descriptionPrefix: 'Eastern block parcel fronting the 30ft outer perimeter road.',
    hotspots: [
      {
        id: 'eoc-road',
        label: '30ft Road',
        category: 'access',
        note: 'Direct frontage on the 30ft eastern road.',
        relativeOffset: [0.36, 0.4, 0],
      },
      {
        id: 'eoc-garden',
        label: 'Sunrise Patio',
        category: 'sun',
        note: 'Open eastern morning sunlight.',
        relativeOffset: [0.15, 0.45, -0.15],
      },
    ],
  },
};

/**
 * Exact 1-to-1 mapping from the 50 .glb plot meshes to the numbered
 * plan layout (Plot 1–Plot 48 + 2 Entrance Agriculture Land parcels = 50 complete parcels).
 */
const COMPACT_PLOT_SPECS: CompactPlotSpec[] = [
  // West Block — North Anchor & Outer Diagonal Column (North -> South)
  {
    meshName: 'Cube.013',
    plotNumber: 1,
    zone: 'west-anchor',
    status: 'available',
    areaSqYds: 2113.76,
    dimensions: `205'-6" × 105'`,
    facing: 'North (60ft Road)',
    ratePerSqYd: 230,
    extraTags: ['2,113.76 Sq. Yds', 'Flagship Lot'],
    note: 'Largest anchor lot in the West Block directly on the 60\'-0" boulevard.',
  },
  {
    meshName: 'Cube.014',
    plotNumber: 2,
    zone: 'west-outer',
    status: 'reserved',
    areaSqYds: 1617.44,
    dimensions: `150' × 108'-7"`,
    facing: 'West (30ft Road)',
    ratePerSqYd: 215,
    extraTags: ['1,617.44 Sq. Yds', 'Near Clubhouse'],
  },
  {
    meshName: 'Cube.015',
    plotNumber: 3,
    zone: 'west-outer',
    status: 'available',
    areaSqYds: 953.35,
    dimensions: `120'-2" × 75'`,
    facing: 'West (30ft Road)',
    ratePerSqYd: 210,
    extraTags: ['953.35 Sq. Yds'],
  },
  {
    meshName: 'Cube.016',
    plotNumber: 4,
    zone: 'west-outer',
    status: 'available',
    areaSqYds: 1049.78,
    dimensions: `131'-9" × 75'`,
    facing: 'West (30ft Road)',
    ratePerSqYd: 210,
    extraTags: ['1,049.78 Sq. Yds'],
  },
  {
    meshName: 'Cube.505',
    plotNumber: 5,
    zone: 'west-outer',
    status: 'reserved',
    areaSqYds: 1146.2,
    dimensions: `143'-4" × 75'`,
    facing: 'West (30ft Road)',
    ratePerSqYd: 210,
    extraTags: ['1,146.20 Sq. Yds'],
  },
  {
    meshName: 'Cube.504',
    plotNumber: 6,
    zone: 'west-outer',
    status: 'available',
    areaSqYds: 1242.63,
    dimensions: `154'-11" × 75'`,
    facing: 'West (30ft Road)',
    ratePerSqYd: 210,
    extraTags: ['1,242.63 Sq. Yds'],
  },
  {
    meshName: 'Cube.020',
    plotNumber: 7,
    zone: 'west-outer',
    status: 'available',
    areaSqYds: 1339.05,
    dimensions: `166'-6" × 75'`,
    facing: 'West (30ft Road)',
    ratePerSqYd: 215,
    extraTags: ['1,339.05 Sq. Yds'],
  },
  {
    meshName: 'Cube.021',
    plotNumber: 8,
    zone: 'west-outer',
    status: 'available',
    areaSqYds: 1435.47,
    dimensions: `178'-1" × 75'`,
    facing: 'West (30ft Road)',
    ratePerSqYd: 215,
    extraTags: ['1,435.47 Sq. Yds'],
  },
  {
    meshName: 'Cube.022',
    plotNumber: 9,
    zone: 'west-outer',
    status: 'reserved',
    areaSqYds: 1531.9,
    dimensions: `189'-8" × 75'`,
    facing: 'West (30ft Road)',
    ratePerSqYd: 215,
    extraTags: ['1,531.90 Sq. Yds'],
  },
  {
    meshName: 'Cube.025',
    plotNumber: 10,
    zone: 'west-sw-wing',
    status: 'available',
    areaSqYds: 1592.98,
    dimensions: `156'-8" × 140'-1"`,
    facing: 'North-West Corner (30ft Road)',
    ratePerSqYd: 220,
    extraTags: ['1,592.98 Sq. Yds', 'Corner Wing'],
  },
  {
    meshName: 'Cube.024',
    plotNumber: 11,
    zone: 'west-sw-wing',
    status: 'reserved',
    areaSqYds: 1000.0,
    dimensions: `120' × 75'`,
    facing: 'West (30ft Road)',
    ratePerSqYd: 210,
    extraTags: ['1,000.00 Sq. Yds'],
  },
  {
    meshName: 'Cube.044',
    plotNumber: 12,
    zone: 'west-sw-wing',
    status: 'available',
    areaSqYds: 1000.0,
    dimensions: `120' × 75'`,
    facing: 'South-West Corner (30ft Road)',
    ratePerSqYd: 215,
    extraTags: ['1,000.00 Sq. Yds', 'Dual Road Corner'],
  },
  {
    meshName: 'Plot.013',
    plotNumber: 13,
    zone: 'west-sw-wing',
    status: 'available',
    areaSqYds: 2841.78,
    dimensions: `232'-3" × 207'-2"`,
    facing: 'South (30ft Road)',
    ratePerSqYd: 225,
    extraTags: ['2,841.78 Sq. Yds', 'Flagship Wing'],
  },
  {
    meshName: 'Cube.023',
    plotNumber: 14,
    zone: 'west-sw-wing',
    status: 'available',
    areaSqYds: 1867.96,
    dimensions: `207'-2" × 99'-7"`,
    facing: 'South (30ft Road)',
    ratePerSqYd: 220,
    extraTags: ['1,867.96 Sq. Yds', 'Deep Parcel'],
  },

  // West Block — Inner Spine Column (Plots 15–25, South -> North along central 30ft road)
  {
    meshName: 'Cube.011',
    plotNumber: 15,
    zone: 'west-inner-spine',
    status: 'available',
    areaSqYds: 1172.35,
    dimensions: `122'-9" × 100'-10"`,
    facing: 'South-East Corner (30ft Road)',
    ratePerSqYd: 215,
    extraTags: ['1,172.35 Sq. Yds', 'Corner Lot'],
  },
  {
    meshName: 'Cube.010',
    plotNumber: 16,
    zone: 'west-inner-spine',
    status: 'available',
    areaSqYds: 1000.0,
    dimensions: `120' × 75'`,
    facing: 'East (30ft Central Avenue)',
    ratePerSqYd: 205,
  },
  {
    meshName: 'Cube.009',
    plotNumber: 17,
    zone: 'west-inner-spine',
    status: 'reserved',
    areaSqYds: 1000.0,
    dimensions: `120' × 75'`,
    facing: 'East (30ft Central Avenue)',
    ratePerSqYd: 205,
  },
  {
    meshName: 'Cube.008',
    plotNumber: 18,
    zone: 'west-inner-spine',
    status: 'available',
    areaSqYds: 1000.0,
    dimensions: `120' × 75'`,
    facing: 'East (30ft Central Avenue)',
    ratePerSqYd: 205,
  },
  {
    meshName: 'Cube.007',
    plotNumber: 19,
    zone: 'west-inner-spine',
    status: 'reserved',
    areaSqYds: 1000.0,
    dimensions: `120' × 75'`,
    facing: 'East (30ft Central Avenue)',
    ratePerSqYd: 205,
  },
  {
    meshName: 'Cube.006',
    plotNumber: 20,
    zone: 'west-inner-spine',
    status: 'available',
    areaSqYds: 1000.0,
    dimensions: `120' × 75'`,
    facing: 'East (30ft Central Avenue)',
    ratePerSqYd: 205,
  },
  {
    meshName: 'Cube.005',
    plotNumber: 21,
    zone: 'west-inner-spine',
    status: 'available',
    areaSqYds: 1000.0,
    dimensions: `120' × 75'`,
    facing: 'East (30ft Central Avenue)',
    ratePerSqYd: 205,
  },
  {
    meshName: 'Cube.001',
    plotNumber: 22,
    zone: 'west-inner-spine',
    status: 'reserved',
    areaSqYds: 1000.0,
    dimensions: `120' × 75'`,
    facing: 'East (30ft Central Avenue)',
    ratePerSqYd: 205,
  },
  {
    meshName: 'Cube.003',
    plotNumber: 23,
    zone: 'west-inner-spine',
    status: 'available',
    areaSqYds: 1000.0,
    dimensions: `120' × 75'`,
    facing: 'East (30ft Central Avenue)',
    ratePerSqYd: 205,
  },
  {
    meshName: 'Cube.004',
    plotNumber: 24,
    zone: 'west-inner-spine',
    status: 'available',
    areaSqYds: 1000.0,
    dimensions: `120' × 75'`,
    facing: 'East (30ft Central Avenue)',
    ratePerSqYd: 205,
  },
  {
    meshName: 'Cube.012',
    plotNumber: 25,
    zone: 'west-inner-spine',
    status: 'reserved',
    areaSqYds: 1000.0,
    dimensions: `120' × 75'`,
    facing: 'East (30ft Central Avenue)',
    ratePerSqYd: 205,
  },

  // East Block — North Frontage & Inner Column (Plots 26–37)
  {
    meshName: 'Plane.004',
    plotNumber: 26,
    zone: 'east-north-front',
    status: 'reserved',
    areaSqYds: 1141.66,
    dimensions: `132'-2" × 80'-4"`,
    facing: 'North-West Corner (60ft Road)',
    ratePerSqYd: 220,
    extraTags: ['1,141.66 Sq. Yds', 'Corner Lot'],
  },
  {
    meshName: 'Cube.032',
    plotNumber: 27,
    zone: 'east-north-front',
    status: 'available',
    areaSqYds: 1189.12,
    dimensions: `132'-2" × 80'`,
    facing: 'North (60ft Road)',
    ratePerSqYd: 215,
    extraTags: ['1,189.12 Sq. Yds'],
  },
  {
    meshName: 'Cube.030',
    plotNumber: 28,
    zone: 'east-inner-col',
    status: 'available',
    areaSqYds: 1000.0,
    dimensions: `120' × 75'`,
    facing: 'West (30ft Central Avenue)',
    ratePerSqYd: 205,
  },
  {
    meshName: 'Cube.028',
    plotNumber: 29,
    zone: 'east-inner-col',
    status: 'reserved',
    areaSqYds: 1000.0,
    dimensions: `120' × 75'`,
    facing: 'West (30ft Central Avenue)',
    ratePerSqYd: 205,
  },
  {
    meshName: 'Cube.029',
    plotNumber: 30,
    zone: 'east-inner-col',
    status: 'available',
    areaSqYds: 1000.0,
    dimensions: `120' × 75'`,
    facing: 'West (30ft Central Avenue)',
    ratePerSqYd: 205,
  },
  {
    meshName: 'Cube.320',
    plotNumber: 31,
    zone: 'east-inner-col',
    status: 'reserved',
    areaSqYds: 1000.0,
    dimensions: `120' × 75'`,
    facing: 'West (30ft Central Avenue)',
    ratePerSqYd: 205,
  },
  {
    meshName: 'Cube.034',
    plotNumber: 32,
    zone: 'east-inner-col',
    status: 'available',
    areaSqYds: 1000.0,
    dimensions: `120' × 75'`,
    facing: 'West (30ft Central Avenue)',
    ratePerSqYd: 205,
  },
  {
    meshName: 'Cube.035',
    plotNumber: 33,
    zone: 'east-inner-col',
    status: 'available',
    areaSqYds: 1000.0,
    dimensions: `120' × 75'`,
    facing: 'West (30ft Central Avenue)',
    ratePerSqYd: 205,
  },
  {
    meshName: 'Cube.036',
    plotNumber: 34,
    zone: 'east-inner-col',
    status: 'reserved',
    areaSqYds: 1000.0,
    dimensions: `120' × 75'`,
    facing: 'West (30ft Central Avenue)',
    ratePerSqYd: 205,
  },
  {
    meshName: 'Cube.019',
    plotNumber: 35,
    zone: 'east-inner-col',
    status: 'available',
    areaSqYds: 1000.0,
    dimensions: `120' × 75'`,
    facing: 'West (30ft Central Avenue)',
    ratePerSqYd: 205,
  },
  {
    meshName: 'Cube.037',
    plotNumber: 36,
    zone: 'east-inner-col',
    status: 'available',
    areaSqYds: 1000.0,
    dimensions: `120' × 75'`,
    facing: 'West (30ft Central Avenue)',
    ratePerSqYd: 205,
  },
  {
    meshName: 'Cube.039',
    plotNumber: 37,
    zone: 'east-inner-col',
    status: 'available',
    areaSqYds: 1517.06,
    dimensions: `126'-8" × 122'-9"`,
    facing: 'South-West Corner (30ft Road)',
    ratePerSqYd: 220,
    extraTags: ['1,517.06 Sq. Yds', 'Corner Lot'],
  },

  // East Block — Outer Column & North-East Corner (Plots 38–48, South -> North)
  {
    meshName: 'Cube.040',
    plotNumber: 38,
    zone: 'east-outer-col',
    status: 'available',
    areaSqYds: 1172.35,
    dimensions: `122'-9" × 100'-10"`,
    facing: 'South-East Corner (30ft Road)',
    ratePerSqYd: 215,
    extraTags: ['1,172.35 Sq. Yds', 'Corner Lot'],
  },
  {
    meshName: 'Cube.038',
    plotNumber: 39,
    zone: 'east-outer-col',
    status: 'reserved',
    areaSqYds: 1000.0,
    dimensions: `120' × 75'`,
    facing: 'East (30ft Road)',
    ratePerSqYd: 205,
  },
  {
    meshName: 'Cube.506',
    plotNumber: 40,
    zone: 'east-outer-col',
    status: 'available',
    areaSqYds: 1000.0,
    dimensions: `120' × 75'`,
    facing: 'East (30ft Road)',
    ratePerSqYd: 205,
  },
  {
    meshName: 'Cube.048',
    plotNumber: 41,
    zone: 'east-outer-col',
    status: 'reserved',
    areaSqYds: 1000.0,
    dimensions: `120' × 75'`,
    facing: 'East (30ft Road)',
    ratePerSqYd: 205,
  },
  {
    meshName: 'Cube.046',
    plotNumber: 42,
    zone: 'east-outer-col',
    status: 'available',
    areaSqYds: 1000.0,
    dimensions: `120' × 75'`,
    facing: 'East (30ft Road)',
    ratePerSqYd: 205,
  },
  {
    meshName: 'Cube.045',
    plotNumber: 43,
    zone: 'east-outer-col',
    status: 'available',
    areaSqYds: 1000.0,
    dimensions: `120' × 75'`,
    facing: 'East (30ft Road)',
    ratePerSqYd: 205,
  },
  {
    meshName: 'Cube.043',
    plotNumber: 44,
    zone: 'east-outer-col',
    status: 'reserved',
    areaSqYds: 1000.0,
    dimensions: `120' × 75'`,
    facing: 'East (30ft Road)',
    ratePerSqYd: 205,
  },
  {
    meshName: 'Cube.042',
    plotNumber: 45,
    zone: 'east-outer-col',
    status: 'available',
    areaSqYds: 1000.0,
    dimensions: `120' × 75'`,
    facing: 'East (30ft Road)',
    ratePerSqYd: 205,
  },
  {
    meshName: 'Cube.041',
    plotNumber: 46,
    zone: 'east-outer-col',
    status: 'reserved',
    areaSqYds: 1000.0,
    dimensions: `120' × 75'`,
    facing: 'East (30ft Road)',
    ratePerSqYd: 205,
  },
  {
    meshName: 'Cube.047',
    plotNumber: 47,
    zone: 'east-outer-col',
    status: 'available',
    areaSqYds: 1000.0,
    dimensions: `120' × 75'`,
    facing: 'East (30ft Road)',
    ratePerSqYd: 205,
  },
  {
    meshName: 'Cube.033',
    plotNumber: 48,
    zone: 'east-north-front',
    status: 'reserved',
    areaSqYds: 922.69,
    dimensions: `125'-2" × 90'-10"`,
    facing: 'North-East Corner (60ft / 30ft Road)',
    ratePerSqYd: 215,
    extraTags: ['922.69 Sq. Yds', 'Corner Lot'],
  },

  // Main Gate Grand Parcels (North-West Entrance)
  {
    meshName: 'Plane.002',
    plotNumber: 49,
    customLabel: 'Agriculture Land',
    zone: 'gate-grand',
    status: 'available',
    areaSqYds: 7018.09,
    dimensions: `584' × 289'`,
    facing: '40ft & 60ft Roads',
    ratePerSqYd: 250,
    note: 'North-east entrance agriculture parcel facing the main approach.',
  },
  {
    meshName: 'Plane.001',
    plotNumber: 50,
    customLabel: 'Agriculture Land',
    zone: 'gate-grand',
    status: 'available',
    areaSqYds: 5814.77,
    dimensions: `453' × 200'`,
    facing: '40ft & 60ft Roads',
    ratePerSqYd: 245,
    note: 'South-west entrance agriculture parcel flanking the main gate.',
  },
];

function formatSqYdsNumber(areaSqYds: number): string {
  return areaSqYds.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function buildPlotEntry(spec: CompactPlotSpec): PlotMetadata {
  const zone = ZONE_DEFAULTS[spec.zone];
  const price = 0;
  const areaSqm = Math.round(spec.areaSqYds * SQ_YD_TO_SQ_M);
  const areaSqFt = Math.round(spec.areaSqYds * SQ_YD_TO_SQ_FT);
  const formattedSqYds = formatSqYdsNumber(spec.areaSqYds);
  const label = spec.customLabel ?? `Plot ${spec.plotNumber}`;

  return {
    meshName: spec.meshName,
    code: label,
    title: label,
    type: zone.type,
    status: spec.status,
    price,
    currency: 'PKR',
    areaSqYds: spec.areaSqYds,
    areaSqm,
    dimensions: spec.dimensions,
    elevation: `Pad +1'-1"`,
    facing: spec.facing,
    tags: [],
    description: `${formattedSqYds} Sq. Yds (${areaSqFt.toLocaleString('en-US')} Sq. Ft) · ${zone.descriptionPrefix}${spec.note ? ` ${spec.note}` : ''}`,
    hotspots: zone.hotspots,
  };
}

/**
 * Plot metadata keyed by exact node/mesh names in public/models/land.glb.
 */
export const PLOT_METADATA: Record<string, PlotMetadata> = Object.fromEntries(
  COMPACT_PLOT_SPECS.map((spec) => [spec.meshName, buildPlotEntry(spec)])
);

const NORMALIZED_PLOT_METADATA = new Map<string, PlotMetadata>(
  Object.values(PLOT_METADATA).map((entry) => [normalizeMeshKey(entry.meshName), entry])
);

export function findPlotMetadataByName(name: string): PlotMetadata | undefined {
  return PLOT_METADATA[name] ?? NORMALIZED_PLOT_METADATA.get(normalizeMeshKey(name));
}

function humanizeMeshName(raw: string): string {
  return raw
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function buildFallbackCode(meshName: string): string {
  const tokens = meshName
    .replace(/[^a-zA-Z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (tokens.length === 0) return 'PLT';
  if (tokens.length === 1) return tokens[0].slice(0, 6).toUpperCase();
  return tokens
    .slice(0, 3)
    .map((t) => t[0])
    .join('')
    .toUpperCase();
}

function buildDefaultHotspots(): HotspotPin[] {
  return [
    {
      id: 'auto-sunset',
      label: 'Sunset Aspect',
      category: 'sun',
      note: 'Western boundary orientation computed from parcel geometry.',
      relativeOffset: [-0.35, 0.45, 0.1],
    },
    {
      id: 'auto-vantage',
      label: 'Site Panorama Vantage',
      category: 'view',
      note: 'Elevated viewpoint framing surrounding roads and parcel boundaries.',
      relativeOffset: [0.28, 0.45, 0.28],
    },
  ];
}

export function resolvePlotMetadata(
  meshName: string,
  bounds: PlotBoundsInfo
): { metadata: PlotMetadata; isFallback: boolean } {
  const matched = findPlotMetadataByName(meshName);
  if (matched) {
    return {
      metadata: {
        ...matched,
        meshName,
        areaSqm: matched.areaSqm ?? bounds.measuredAreaSqm,
        dimensions: matched.dimensions ?? bounds.measuredDimensions,
        hotspots:
          matched.hotspots && matched.hotspots.length > 0 ? matched.hotspots : buildDefaultHotspots(),
      },
      isFallback: false,
    };
  }

  return {
    metadata: {
      meshName,
      code: buildFallbackCode(meshName),
      title: humanizeMeshName(meshName),
      type: 'Discovered Farmhouse Parcel',
      status: 'available',
      price: 0,
      currency: 'PKR',
      areaSqm: bounds.measuredAreaSqm,
      dimensions: bounds.measuredDimensions,
      elevation: formatFeetInchesFromMeters(bounds.max[1]),
      facing: '360° Open Aspect',
      tags: ['Auto-Detected Mesh', 'Measured Bounds', 'Ready to Configure'],
      description: `Automatically discovered parcel "${meshName}" from the 3D scene graph.`,
      hotspots: buildDefaultHotspots(),
    },
    isFallback: true,
  };
}

export function formatPlotArea(plot: DiscoveredPlot): string {
  if (plot.areaSqYds != null) {
    return `${formatSqYdsNumber(plot.areaSqYds)} Sq. Yds`;
  }
  const sqFt = Math.round((plot.areaSqm ?? plot.bounds.measuredAreaSqm) * SQ_M_TO_SQ_FT);
  return `${sqFt.toLocaleString('en-US')} Sq. Ft`;
}

export function formatPlotAreaSqFt(plot: DiscoveredPlot): string {
  const sqFt =
    plot.areaSqYds != null
      ? Math.round(plot.areaSqYds * SQ_YD_TO_SQ_FT)
      : Math.round((plot.areaSqm ?? plot.bounds.measuredAreaSqm) * SQ_M_TO_SQ_FT);
  return `${sqFt.toLocaleString('en-US')} Sq. Ft`;
}

export function formatPrice(price: number, currency = 'PKR'): string {
  if (currency.toUpperCase() === 'PKR') {
    if (!price) {
      return 'PKR 00.00';
    }
    return `PKR ${price.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }

  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      maximumFractionDigits: 0,
    }).format(price);
  } catch {
    return `${currency} ${price.toLocaleString('en-US')}`;
  }
}

export function buildWhatsAppUrl(plot: DiscoveredPlot): string {
  const areaText = formatPlotArea(plot);
  const priceText = formatPrice(plot.price, plot.currency);
  const message = [
    `Assalam-o-Alaikum! I'm interested in ${plot.code} (${plot.type}) at Al Jannat Farmhouse Discovery.`,
    `Status: ${plot.status.toUpperCase()}`,
    `Size: ${areaText} (${plot.dimensions ?? plot.bounds.measuredDimensions})`,
    plot.facing ? `Facing: ${plot.facing}` : null,
    `Listed Price: ${priceText}`,
    `Could you please share the payment plan and booking details?`,
  ]
    .filter(Boolean)
    .join('\n');

  const sanitizedPhone = normalizeWhatsAppPhone(WHATSAPP_NUMBER);
  return `https://wa.me/${sanitizedPhone}?text=${encodeURIComponent(message)}`;
}

export function getPlotShareSlug(plot: DiscoveredPlot): string {
  const match = plot.code.match(/^Plot\s+(\d+)$/i);
  if (match) return match[1];
  if (normalizeMeshKey(plot.meshName) === 'plane002') return 'agriculture-1';
  if (normalizeMeshKey(plot.meshName) === 'plane001') return 'agriculture-2';
  return plot.meshName;
}

export function findPlotByShareParam(
  plots: DiscoveredPlot[],
  rawParam: string
): DiscoveredPlot | null {
  const trimmed = rawParam.trim();
  if (!trimmed || trimmed.length > 64 || !/^[a-zA-Z0-9._\-\s]+$/.test(trimmed)) {
    return null;
  }
  const lower = trimmed.toLowerCase();
  const normalized = normalizeMeshKey(trimmed);
  const numMatch = trimmed.match(/^(?:plot[\s_-]*)?(\d{1,3})$/i);
  const targetNum = numMatch ? Number(numMatch[1]) : null;

  return (
    plots.find((plot) => {
      if (getPlotShareSlug(plot).toLowerCase() === lower) return true;
      if (targetNum !== null) {
        const codeNum = plot.code.match(/^Plot\s+(\d+)$/i);
        if (codeNum && Number(codeNum[1]) === targetNum) return true;
      }
      if (normalizeMeshKey(plot.meshName) === normalized) return true;
      if (plot.code.toLowerCase() === lower) return true;
      return false;
    }) ?? null
  );
}

export function buildPlotShareUrl(plot: DiscoveredPlot): string {
  const slug = getPlotShareSlug(plot);
  if (typeof window === 'undefined') {
    return `/?plot=${encodeURIComponent(slug)}`;
  }
  const url = new URL(window.location.pathname, window.location.origin);
  url.searchParams.set('plot', slug);
  return url.toString();
}

export interface AdminPlotSummary {
  key: string;
  label: string;
  meshName: string;
  areaSqYds: number;
  facing: string;
  defaultStatus: PlotStatus;
}

export const ADMIN_PLOT_CATALOG: AdminPlotSummary[] = COMPACT_PLOT_SPECS.map((spec) => {
  const normMesh = normalizeMeshKey(spec.meshName);
  let key = String(spec.plotNumber);
  let label = spec.customLabel || `Plot ${spec.plotNumber}`;

  if (normMesh === 'plane002') {
    key = 'agriculture1';
    label = 'Agriculture Land 1';
  } else if (normMesh === 'plane001') {
    key = 'agriculture2';
    label = 'Agriculture Land 2';
  }

  return {
    key,
    label,
    meshName: spec.meshName,
    areaSqYds: spec.areaSqYds,
    facing: spec.facing,
    defaultStatus: spec.status,
  };
});

export const VALID_ADMIN_PLOT_KEYS: Set<string> = new Set(ADMIN_PLOT_CATALOG.map((p) => p.key));
