export type PlotStatus = 'available' | 'reserved';

export type StatusFilter = 'all' | PlotStatus;

export type HotspotCategory = 'view' | 'sun' | 'access' | 'amenity';

export interface HotspotPin {
  id: string;
  label: string;
  category: HotspotCategory;
  note: string;
  /**
   * Normalized offset relative to plot bounding box size:
   * x in [-0.5, 0.5], y in [0, 1] above top surface, z in [-0.5, 0.5]
   */
  relativeOffset: [number, number, number];
  /** Optional azimuth (degrees, 0 = +Z, 90 = +X) when framing this hotspot */
  cameraAzimuthDeg?: number;
  /** Optional elevation angle above horizontal (degrees) */
  cameraElevationDeg?: number;
}

export interface PlotMetadata {
  meshName: string;
  code: string;
  title: string;
  type: string;
  status: PlotStatus;
  price: number;
  currency?: string;
  areaSqYds?: number;
  areaSqm?: number;
  dimensions?: string;
  elevation?: string;
  facing?: string;
  tags: string[];
  description: string;
  hotspots?: HotspotPin[];
}

export interface PlotBoundsInfo {
  center: [number, number, number];
  size: [number, number, number];
  min: [number, number, number];
  max: [number, number, number];
  radius: number;
  measuredAreaSqm: number;
  measuredDimensions: string;
  /** Ordered polygon perimeter vertices in world XZ (signedArea > 0) */
  footprint: Array<[number, number]>;
  /** 2D polygon centroid in world XZ */
  centroid: [number, number];
}

export interface DiscoveredPlot extends PlotMetadata {
  bounds: PlotBoundsInfo;
  isFallback: boolean;
  meshUuids: string[];
}

export interface MeshInspectionRecord {
  name: string;
  uuid: string;
  triangles: number;
  boundsSize: [number, number, number];
  isPlot: boolean;
  hasExplicitMetadata: boolean;
  isOverridden: boolean;
  parentName: string | null;
}

export interface SceneBoundsInfo {
  center: [number, number, number];
  size: [number, number, number];
  min: [number, number, number];
  max: [number, number, number];
  radius: number;
}

export type ViewMode =
  | '3d'
  | 'top'
  | 'gate'
  | 'isometric'
  | 'north'
  | 'south';

export type CameraInteractionMode = 'pan' | 'orbit';

export type CameraCommandType = 'overview' | 'plot' | 'hotspot' | 'location';

export type InfoPanelTab = 'about' | 'land' | 'payment' | 'places';

export interface CameraCommand {
  type: CameraCommandType;
  plotName?: string;
  hotspotId?: string;
  targetPoint?: [number, number, number];
  cameraPosition?: [number, number, number];
  transitionStyle?: 'jump' | 'smooth';
  nonce: number;
}

export type SceneLoadStage =
  | 'landscape'
  | 'plots'
  | 'orchards'
  | 'arriving'
  | 'ready'
  | 'error';
