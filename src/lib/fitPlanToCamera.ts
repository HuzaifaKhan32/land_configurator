import * as THREE from 'three';
import type { DiscoveredPlot, SceneBoundsInfo, ViewMode } from '@/types/plot';

export interface PerspectiveViewPreset {
  id: ViewMode;
  label: string;
  shortLabel: string;
  description: string;
}

export const PERSPECTIVE_VIEWS: PerspectiveViewPreset[] = [
  {
    id: '3d',
    label: 'Aerial Overview',
    shortLabel: 'Aerial',
    description: 'Elevated front-east masterplan perspective',
  },
  {
    id: 'top',
    label: '90° Top View',
    shortLabel: 'Top 90°',
    description: 'Straight overhead masterplan layout',
  },
  {
    id: 'gate',
    label: 'Main Gate',
    shortLabel: 'Gate',
    description: 'Approach angle facing the main entrance',
  },
  {
    id: 'isometric',
    label: 'Low-Angle 3D',
    shortLabel: 'Low 3D',
    description: 'Dramatic angled architectural sweep',
  },
  {
    id: 'north',
    label: 'Rear / North View',
    shortLabel: 'North',
    description: 'Reverse angle from the northern perimeter',
  },
  {
    id: 'south',
    label: 'South / Sarena View',
    shortLabel: 'South',
    description: 'Perspective from the southern boundary',
  },
];

export interface FitPlanOptions {
  /** Breathing-room multiplier around the fitted bounding box / footprint. */
  padding?: number;
  /** Aerial elevation angle in degrees above horizon (default: 40). */
  elevationDeg?: number;
  /** Horizontal azimuth angle in degrees around the target (0 = +X looking -X). */
  azimuthDeg?: number;
  /** When true, positions camera directly overhead (90° top-down view). */
  isTopDown?: boolean;
  /** Optional actual world-space footprint vertices [x, y, z] for tight exact fitting. */
  footprintPoints?: Array<[number, number, number]>;
}

export interface FittedPlanPose {
  position: THREE.Vector3;
  target: THREE.Vector3;
  distance: number;
  minDistance: number;
  maxDistance: number;
}

/**
 * Collects actual world-space perimeter vertices from all discovered plots so the
 * camera fits the real angled masterplan polygon rather than an oversized AABB.
 */
export function collectPlotsFootprintPoints(
  plots: DiscoveredPlot[]
): Array<[number, number, number]> {
  const pts: Array<[number, number, number]> = [];
  for (const plot of plots) {
    const b = plot.bounds;
    const topY = b.max[1];
    if (b.footprint && b.footprint.length >= 3) {
      for (const [x, z] of b.footprint) {
        pts.push([x, topY, z]);
      }
    } else {
      pts.push(
        [b.min[0], topY, b.min[2]],
        [b.max[0], topY, b.min[2]],
        [b.max[0], topY, b.max[2]],
        [b.min[0], topY, b.max[2]]
      );
    }
  }
  return pts;
}

/**
 * Computes the exact world-space bounding box enclosing all discovered masterplan plots.
 */
export function computePlotsBoundingBox(plots: DiscoveredPlot[]): THREE.Box3 | null {
  if (!plots || plots.length === 0) return null;

  const box = new THREE.Box3();
  const minV = new THREE.Vector3();
  const maxV = new THREE.Vector3();

  for (const plot of plots) {
    const b = plot.bounds;
    minV.set(b.min[0], b.min[1], b.min[2]);
    maxV.set(b.max[0], b.max[1], b.max[2]);
    box.expandByPoint(minV);
    box.expandByPoint(maxV);
  }

  return box.isEmpty() ? null : box;
}

/**
 * Calculates the ideal dead-center camera pose so the entire masterplan bounding
 * box (or exact footprint polygon when provided) fits cleanly inside both desktop
 * landscape and portrait mobile viewports.
 */
export function computeFittedPlanPose(
  box: THREE.Box3,
  fovDeg: number,
  aspect: number,
  options: FitPlanOptions = {}
): FittedPlanPose {
  const safeAspect = Math.max(0.38, aspect);
  const padding = options.padding ?? (safeAspect < 1.0 ? 1.02 : 1.18);
  const isTopDown = Boolean(options.isTopDown);
  const elevRad = THREE.MathUtils.degToRad(options.elevationDeg ?? 40);
  const azRad = THREE.MathUtils.degToRad(options.azimuthDeg ?? 0);

  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());

  const fovVHalfRad = THREE.MathUtils.degToRad(Math.max(10, Math.min(120, fovDeg)) * 0.5);
  const tanHalfV = Math.tan(fovVHalfRad);
  const tanHalfH = tanHalfV * safeAspect;

  const cosE = Math.cos(elevRad);
  const sinE = Math.sin(elevRad);
  const cosA = Math.cos(azRad);
  const sinA = Math.sin(azRad);

  // Orthonormal camera basis vectors for arbitrary azimuth (matches az=0 exactly)
  const rightX = sinA;
  const rightZ = -cosA;
  const camDirX = cosE * cosA;
  const camDirY = sinE;
  const camDirZ = cosE * sinA;
  const camUpX = -sinE * cosA;
  const camUpY = cosE;
  const camUpZ = -sinE * sinA;

  let distance: number;
  if (options.footprintPoints && options.footprintPoints.length > 0) {
    let reqD = 120;
    for (const [vx, vy, vz] of options.footprintPoints) {
      const rx = vx - center.x;
      const ry = vy - center.y;
      const rz = vz - center.z;
      const screenX = rx * rightX + rz * rightZ;
      const screenY = isTopDown
        ? -rx * cosA - rz * sinA
        : rx * camUpX + ry * camUpY + rz * camUpZ;
      const alongCam = isTopDown
        ? ry
        : rx * camDirX + ry * camDirY + rz * camDirZ;
      const dX = (Math.abs(screenX) * padding) / tanHalfH + alongCam;
      const dY = (Math.abs(screenY) * padding) / tanHalfV + alongCam;
      if (dX > reqD) reqD = dX;
      if (dY > reqD) reqD = dY;
    }
    distance = reqD;
  } else {
    const absCosA = Math.abs(cosA);
    const absSinA = Math.abs(sinA);
    const spanW = Math.max(20, size.x * absSinA + size.z * absCosA);
    const spanH = Math.max(20, size.x * absCosA + size.z * absSinA);

    if (isTopDown) {
      const distForW = (spanW * 0.5 * padding) / tanHalfH;
      const distForH = (spanH * 0.5 * padding) / tanHalfV;
      distance = Math.max(distForW, distForH, 120);
    } else {
      const projHeight = spanH * sinE + Math.max(1, size.y) * cosE;
      const frontDepth = spanH * 0.5 * cosE;

      const distForW = (spanW * 0.5 * padding) / tanHalfH + frontDepth;
      const distForH = (projHeight * 0.5 * padding) / tanHalfV + frontDepth;
      distance = Math.max(distForW, distForH, 120);
    }
  }

  let position: THREE.Vector3;
  if (isTopDown) {
    // Tiny +0.35 X offset avoids gimbal flip while keeping North straight up
    position = new THREE.Vector3(center.x + 0.35, center.y + distance, center.z);
  } else {
    position = new THREE.Vector3(
      center.x + camDirX * distance,
      center.y + camDirY * distance,
      center.z + camDirZ * distance
    );
  }

  return {
    position,
    target: center,
    distance,
    minDistance: Math.min(95, Math.max(45, Math.round(distance * 0.14))),
    maxDistance: Math.round(distance * (safeAspect < 1.0 ? 1.45 : 1.55)),
  };
}

/**
 * Computes a curated, viewport-fitted camera pose for any supported ViewMode.
 */
export function computePerspectivePose(
  viewMode: ViewMode,
  planBox: THREE.Box3 | null,
  planPoints: Array<[number, number, number]>,
  sceneBounds: SceneBoundsInfo | null,
  aspect: number
): FittedPlanPose {
  const safeAspect = Math.max(0.38, aspect);

  if (viewMode === 'gate') {
    const scale = safeAspect < 1.0 ? 1.28 : 1.0;
    const target = new THREE.Vector3(-22, 4, -85);
    const offset = new THREE.Vector3(-168, 70, -135).multiplyScalar(scale);
    const position = target.clone().add(offset);
    const distance = offset.length();
    return {
      position,
      target,
      distance,
      minDistance: 45,
      maxDistance: 720,
    };
  }

  if (planBox) {
    switch (viewMode) {
      case 'top':
        return computeFittedPlanPose(planBox, 48, safeAspect, {
          isTopDown: true,
          footprintPoints: planPoints,
        });
      case 'isometric':
        return computeFittedPlanPose(planBox, 48, safeAspect, {
          azimuthDeg: 36,
          elevationDeg: 22,
          padding: safeAspect < 1.0 ? 0.92 : 0.98,
          footprintPoints: planPoints,
        });
      case 'north':
        return computeFittedPlanPose(planBox, 48, safeAspect, {
          azimuthDeg: 180,
          elevationDeg: 34,
          footprintPoints: planPoints,
        });
      case 'south':
        return computeFittedPlanPose(planBox, 48, safeAspect, {
          azimuthDeg: 90,
          elevationDeg: 32,
          footprintPoints: planPoints,
        });
      case '3d':
      default:
        return computeFittedPlanPose(planBox, 48, safeAspect, {
          azimuthDeg: 0,
          elevationDeg: 40,
          footprintPoints: planPoints,
        });
    }
  }

  // Fallback pose before plots finish discovering
  const fallbackTarget = sceneBounds
    ? new THREE.Vector3(sceneBounds.center[0], sceneBounds.min[1] + 4, sceneBounds.center[2])
    : new THREE.Vector3(-34, 4, -15);
  const offsetMap: Record<ViewMode, [number, number, number]> = {
    '3d': [325, 244, 0],
    top: [0.35, 380, 0],
    gate: [-168, 70, -135],
    isometric: [240, 118, 175],
    north: [-325, 215, 0],
    south: [0, 215, 325],
  };
  const [ox, oy, oz] = offsetMap[viewMode] ?? offsetMap['3d'];
  const offset = new THREE.Vector3(ox, oy, oz).multiplyScalar(safeAspect < 1.0 ? 1.18 : 1.0);
  const distance = offset.length();
  return {
    position: fallbackTarget.clone().add(offset),
    target: fallbackTarget,
    distance,
    minDistance: 55,
    maxDistance: Math.max(680, Math.round(distance * 1.5)),
  };
}

/**
 * Computes the exact bounding box of `masterplanGroup` and fits `camera` + `controls`
 * so the entire plan sits dead-center with responsive portrait-mobile zoom-out.
 * Call on initial load and inside `window.resize` / `orientationchange` handlers.
 */
export function fitPlanToCamera(
  masterplanGroup: THREE.Object3D,
  camera: THREE.PerspectiveCamera,
  controls: {
    target: THREE.Vector3;
    minDistance: number;
    maxDistance: number;
    update: () => void;
  },
  options: FitPlanOptions = {}
): FittedPlanPose | null {
  const box = new THREE.Box3().setFromObject(masterplanGroup);
  if (box.isEmpty()) return null;

  const pose = computeFittedPlanPose(box, camera.fov, camera.aspect, options);
  controls.target.copy(pose.target);
  camera.position.copy(pose.position);
  controls.minDistance = pose.minDistance;
  controls.maxDistance = pose.maxDistance;
  controls.update();

  return pose;
}

export const AERIAL_ARRIVAL_DURATION = 5.4;
export const AERIAL_ARRIVAL_DURATION_MOBILE = 3.2;
export const AERIAL_ARRIVAL_FADE_PROGRESS = 0.86;

const _tmpPlanSize = new THREE.Vector3();

/**
 * Computes the bounding-box-driven high-altitude starting radius for the
 * aerial arrival sequence so the entire masterplan and surrounding Gadap
 * terrain are unmistakably visible from an elevated angled drone perspective.
 */
export function computeAerialArrivalStartRadius(
  finalPose: FittedPlanPose,
  planBox: THREE.Box3 | null,
  isMobile = false
): number {
  const endRadius = Math.max(
    0.001,
    Math.hypot(
      finalPose.position.x - finalPose.target.x,
      finalPose.position.y - finalPose.target.y,
      finalPose.position.z - finalPose.target.z
    )
  );
  const planRadius = planBox
    ? planBox.getSize(_tmpPlanSize).length() * 0.5
    : 240;
  return isMobile
    ? Math.max(endRadius * 1.75, planRadius * 2.9)
    : Math.max(endRadius * 2.55, planRadius * 4.4);
}

/**
 * Samples a calm, three-phase aerial arrival curve:
 *   1) Opening settle: high oblique drone establishing shot
 *   2) Descent: sweeping forward descent revealing roads, plots & orchards
 *   3) Arrival: precision ease into exact default masterplan camera pose
 * Uses caller-owned vectors for zero per-frame heap allocations.
 */
export function sampleAerialArrivalPose(
  finalPose: FittedPlanPose,
  planBox: THREE.Box3 | null,
  rawProgress: number,
  outPosition: THREE.Vector3,
  outTarget: THREE.Vector3,
  isMobile = false
): void {
  const u = THREE.MathUtils.clamp(rawProgress, 0, 1);

  if (u >= 1) {
    outTarget.copy(finalPose.target);
    outPosition.copy(finalPose.position);
    return;
  }

  // Piecewise smooth travel parameter: brief establishing drift before descent
  let p: number;
  if (u <= 0.19) {
    const s = u / 0.19;
    p = 0.04 * s * s;
  } else {
    const v = (u - 0.19) / 0.81;
    const e = v * v * v * (v * (v * 6 - 15) + 10); // smootherstep
    p = 0.04 + 0.96 * e;
  }

  const inv = 1 - p;
  const b0 = inv * inv;
  const b1 = 2 * inv * p;
  const b2 = p * p;

  const endTx = finalPose.target.x;
  const endTy = finalPose.target.y;
  const endTz = finalPose.target.z;

  const ox = finalPose.position.x - endTx;
  const oy = finalPose.position.y - endTy;
  const oz = finalPose.position.z - endTz;
  const endRadius = Math.max(0.001, Math.hypot(ox, oy, oz));
  const endPolar = Math.acos(THREE.MathUtils.clamp(oy / endRadius, -1, 1));
  const endAzimuth = Math.atan2(oz, ox);

  // Target quadratic Bezier sweeping forward across the gate corridor & central avenue
  const t0x = endTx - 36;
  const t0y = endTy + 12;
  const t0z = endTz - 62;
  const t1x = endTx + 14;
  const t1y = endTy + 4;
  const t1z = endTz - 18;

  outTarget.set(
    b0 * t0x + b1 * t1x + b2 * endTx,
    b0 * t0y + b1 * t1y + b2 * endTy,
    b0 * t0z + b1 * t1z + b2 * endTz
  );

  // Camera spherical Bezier: high angled drone view -> exact finalPose
  const azOffset = b0 * (isMobile ? -0.45 : -0.68) + b1 * (isMobile ? -0.16 : -0.24);
  const startPolar = isMobile ? 0.5 : 0.42;
  const midPolar = THREE.MathUtils.lerp(startPolar, endPolar, 0.55);
  const polar = b0 * startPolar + b1 * midPolar + b2 * endPolar;

  const startRadius = computeAerialArrivalStartRadius(finalPose, planBox, isMobile);
  const midRadius = THREE.MathUtils.lerp(startRadius, endRadius, 0.52);
  const r = b0 * startRadius + b1 * midRadius + b2 * endRadius;

  const az = endAzimuth + azOffset;
  const sinP = Math.sin(polar);

  outPosition.set(
    outTarget.x + r * sinP * Math.cos(az),
    outTarget.y + r * Math.cos(polar),
    outTarget.z + r * sinP * Math.sin(az)
  );
}
