import {
  AL_JANNAT_VILLAGE_CENTER,
  AL_JANNAT_VILLAGE_FARMHOUSES,
  BEHIND_BOUNDARY_LABEL_POS,
  SARENA_CITY_CENTER,
} from '@/data/nearbyProjects';
import { SITE_LOCATION_SHORT, WHATSAPP_NUMBER } from '@/data/plots';

export interface CameraFocusTarget {
  targetPoint: [number, number, number];
  cameraPosition: [number, number, number];
  label: string;
}

const ARHAM_POS = AL_JANNAT_VILLAGE_FARMHOUSES.find((f) => f.id === 'fh-01')?.worldPos ?? [
  AL_JANNAT_VILLAGE_CENTER[0],
  AL_JANNAT_VILLAGE_CENTER[1],
];
const OLIVE_POS = AL_JANNAT_VILLAGE_FARMHOUSES.find((f) => f.id === 'fh-07')?.worldPos ?? [
  AL_JANNAT_VILLAGE_CENTER[0],
  AL_JANNAT_VILLAGE_CENTER[1],
];

export const CAMERA_FOCUS_TARGETS: Record<string, CameraFocusTarget> = {
  about: {
    targetPoint: [-28, 4, -80],
    cameraPosition: [-185, 92, -215],
    label: 'Al Jannat Estate Panorama',
  },
  land: {
    targetPoint: [-5, 4, 25],
    cameraPosition: [255, 215, 25],
    label: 'Farmhouse Plots & Agriculture Land',
  },
  payment: {
    targetPoint: [35, 4, 55],
    cameraPosition: [235, 165, 155],
    label: 'Featured Available Plots',
  },
  places: {
    targetPoint: [-20, 4, -20],
    cameraPosition: [295, 235, -15],
    label: 'Masterplan Overview',
  },
  gate: {
    targetPoint: [-93.2, 6, -157.5],
    cameraPosition: [-185, 58, -225],
    label: 'Main Gate',
  },
  mosque: {
    targetPoint: [-51.7, 5, -99.1],
    cameraPosition: [28, 56, -72],
    label: 'Jamia Mosque',
  },
  admin: {
    targetPoint: [-35.97, 3, -96.42],
    cameraPosition: [36, 48, -68],
    label: 'Admin Office',
  },
  agriculture: {
    targetPoint: [-108, 2, -138],
    cameraPosition: [-210, 96, -210],
    label: 'Agriculture Land',
  },
  village: {
    targetPoint: [AL_JANNAT_VILLAGE_CENTER[0], 3, AL_JANNAT_VILLAGE_CENTER[1]],
    cameraPosition: [AL_JANNAT_VILLAGE_CENTER[0] + 150, 128, AL_JANNAT_VILLAGE_CENTER[1] + 95],
    label: 'Al Jannat Village (22 Farmhouses)',
  },
  arham: {
    targetPoint: [ARHAM_POS[0], 2, ARHAM_POS[1]],
    cameraPosition: [ARHAM_POS[0] + 58, 52, ARHAM_POS[1] + 46],
    label: 'Arham Farm House',
  },
  olive: {
    targetPoint: [OLIVE_POS[0], 2, OLIVE_POS[1]],
    cameraPosition: [OLIVE_POS[0] + 58, 52, OLIVE_POS[1] + 46],
    label: 'Olive Farm House',
  },
  sarena: {
    targetPoint: [SARENA_CITY_CENTER[0], 3, SARENA_CITY_CENTER[1]],
    cameraPosition: [SARENA_CITY_CENTER[0] + 190, 185, SARENA_CITY_CENTER[1] + 135],
    label: 'Sarina City Boundary',
  },
  behind: {
    targetPoint: [BEHIND_BOUNDARY_LABEL_POS[0], 3, BEHIND_BOUNDARY_LABEL_POS[2]],
    cameraPosition: [-240, 130, 65],
    label: 'Rear Compound Boundary',
  },
};

export const ESTATE_ABOUT = {
  headline: 'Al Jannat Farmhouse Discovery',
  tagline: 'Gated Luxury Farmhouse Living in Gadap, Karachi',
  description:
    'A thoughtfully planned gated farmhouse community designed for peaceful weekend retreats, family estates, and lush agricultural living—surrounded by wide paved boulevards, green plantations, and neighboring developments.',
  location: SITE_LOCATION_SHORT,
  highlights: [
    {
      title: 'Grand Main Gate & Security',
      detail: 'Controlled entrance arch off the 40\'-0" main approach road with dedicated admin block.',
    },
    {
      title: 'Jamia Mosque & Community Core',
      detail: 'Dedicated mosque and estate management office positioned near the entrance boulevard.',
    },
    {
      title: 'Wide Internal Road Network',
      detail: 'Planned 60\'-0" main boulevard with 40\'-0" approach and 30\'-0" paved internal streets.',
    },
    {
      title: 'Lush Green Plantation',
      detail: 'Perimeter green belts, palm-lined avenues, and irrigated agricultural land parcels.',
    },
  ],
};

export const ESTATE_LAND_SPECS = {
  summary:
    'All parcel areas and boundary measurements are presented in Sq. Yds, Sq. Ft, and surveyed Feet & Inches.',
  stats: [
    { label: 'Total Parcels', value: '50' },
    { label: 'Farmhouse Plots', value: '48' },
    { label: 'Agriculture Land', value: '2' },
    { label: 'Standard Plot', value: `120' × 75'` },
  ],
  categories: [
    {
      name: 'Standard Farmhouse Plot',
      area: '1,000.00 Sq. Yds (9,000 Sq. Ft)',
      dimensions: `120' × 75'`,
      note: 'Rectangular level plots along 30\'-0" internal avenues.',
    },
    {
      name: 'Corner & Oversized Plots',
      area: '922 – 2,841 Sq. Yds (8,304 – 25,576 Sq. Ft)',
      dimensions: 'Surveyed Ft & In (all sides shown)',
      note: 'Prime road-facing & dual-frontage parcels on 60\'-0" & 30\'-0" roads.',
    },
    {
      name: 'Flagship Agriculture Land',
      area: '5,814 – 7,018 Sq. Yds (52,332 – 63,162 Sq. Ft)',
      dimensions: `453' × 200' to 584' × 289'`,
      note: 'Two expansive entrance agriculture parcels along the 40\'-0" & 60\'-0" roads.',
    },
  ],
  roads: [
    { name: 'Main Boulevard', width: `60'-0" Wide` },
    { name: 'Main Gate Approach', width: `40'-0" Wide` },
    { name: 'Internal Streets', width: `30'-0" Wide` },
  ],
};

export interface PaymentPlanTier {
  id: string;
  name: string;
  size: string;
  dimensions: string;
  booking: string;
  downPayment: string;
  installments: string;
  possession: string;
}

// Editable installment schedule — replace values here once final rates are confirmed.
export const PAYMENT_PLAN_TIERS: PaymentPlanTier[] = [
  {
    id: 'standard',
    name: 'Standard Farmhouse Plot',
    size: '1,000.00 Sq. Yds (9,000 Sq. Ft)',
    dimensions: `120' × 75'`,
    booking: '20% on Booking',
    downPayment: '10% Confirmation',
    installments: '36 Monthly / 12 Quarterly Installments',
    possession: 'On Completion / Development Milestones',
  },
  {
    id: 'corner',
    name: 'Corner & Boulevard Plot',
    size: '1,141 – 2,841 Sq. Yds',
    dimensions: 'Custom Surveyed Ft & In',
    booking: '20% on Booking',
    downPayment: '15% Confirmation',
    installments: '36 Monthly / 12 Quarterly Installments',
    possession: 'Flexible Transferable Schedule',
  },
  {
    id: 'agri',
    name: 'Flagship Agriculture Land',
    size: '5,814 – 7,018 Sq. Yds',
    dimensions: `453' × 200' / 584' × 289'`,
    booking: '25% on Booking',
    downPayment: '15% Confirmation',
    installments: 'Custom Milestone Plan',
    possession: 'Priority Entrance Location',
  },
];

export const PLACE_SHORTCUTS: Array<{ id: string; title: string; subtitle: string }> = [
  { id: 'overview', title: 'Full Estate Overview', subtitle: 'Return to wide aerial masterplan' },
  { id: 'gate', title: 'Main Gate', subtitle: `40'-0" main entrance approach` },
  { id: 'mosque', title: 'Jamia Mosque', subtitle: 'Central community mosque' },
  { id: 'admin', title: 'Admin Office', subtitle: 'Estate management & visitor desk' },
  { id: 'agriculture', title: 'Agriculture Land', subtitle: '2 grand entrance farm parcels' },
  { id: 'village', title: 'Al Jannat Village', subtitle: '22 neighboring luxury farmhouses' },
  { id: 'sarena', title: 'Sarina City', subtitle: 'Adjacent East & South boundary' },
  { id: 'behind', title: 'Rear Compound', subtitle: 'West perimeter walled compound' },
];

export function buildGeneralWhatsAppUrl(topic: string): string {
  const message = `Assalam-o-Alaikum! I would like more information about ${topic} at Al Jannat Farmhouse Discovery (${SITE_LOCATION_SHORT}).`;
  return `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;
}
