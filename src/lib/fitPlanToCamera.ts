import * as THREE from 'three';
import type { DiscoveredPlot } from '@/types/plot';

export interface FitPlanOptions {
  /** Breathing-room multiplier around the fitted bounding box (default: 1.2). */
  padding?: number;
  /** Aerial elevation angle in degrees above horizon (default: 40). */
  elevationDeg?: number;
  /** When true, positions camera directly overhead (90° top-down view). */
  isTopDown?: boolean;
}

export interface FittedPlanPose {
  position: THREE.Vector3;
  target: THREE.Vector3;
  distance: number;
  minDistance: number;
  maxDistance: number;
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
 * box fits cleanly inside both desktop landscape and portrait mobile viewports
 * (accounting for both vertical FOV and horizontal FOV derived from `aspect`).
 */
export function computeFittedPlanPose(
  box: THREE.Box3,
  fovDeg: number,
  aspect: number,
  options: FitPlanOptions = {}
): FittedPlanPose {
  const safeAspect = Math.max(0.38, aspect);
  const padding = options.padding ?? (safeAspect < 1.0 ? 1.38 : 1.2);
  const isTopDown = Boolean(options.isTopDown);
  const elevRad = THREE.MathUtils.degToRad(options.elevationDeg ?? 40);

  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());

  const fovVHalfRad = THREE.MathUtils.degToRad(Math.max(10, Math.min(120, fovDeg)) * 0.5);
  const tanHalfV = Math.tan(fovVHalfRad);
  const tanHalfH = tanHalfV * safeAspect;

  // Estate looks straight plot-side from +X toward -X:
  //   - screen width  spans world Z (`size.z`)
  //   - screen height spans world X (`size.x`) foreshortened by sin(elev) + world Y
  const spanW = Math.max(20, size.z);
  const spanH = Math.max(20, size.x);

  let distance: number;
  let position: THREE.Vector3;

  if (isTopDown) {
    const distForW = (spanW * 0.5 * padding) / tanHalfH;
    const distForH = (spanH * 0.5 * padding) / tanHalfV;
    distance = Math.max(distForW, distForH, 120);
    // Tiny +0.35 X offset avoids gimbal flip while keeping North straight up
    position = new THREE.Vector3(center.x + 0.35, center.y + distance, center.z);
  } else {
    const cosE = Math.cos(elevRad);
    const sinE = Math.sin(elevRad);
    const projHeight = spanH * sinE + Math.max(1, size.y) * cosE;
    // Perspective depth allowance: the nearest (+X) edge sits closer than `center`
    const frontDepth = spanH * 0.5 * cosE;

    const distForW = (spanW * 0.5 * padding) / tanHalfH + frontDepth;
    const distForH = (projHeight * 0.5 * padding) / tanHalfV + frontDepth;
    distance = Math.max(distForW, distForH, 120);

    const horizDist = distance * cosE;
    const height = distance * sinE;
    position = new THREE.Vector3(center.x + horizDist, center.y + height, center.z);
  }

  return {
    position,
    target: center,
    distance,
    minDistance: Math.max(45, Math.round(distance * 0.14)),
    maxDistance: Math.round(distance * (safeAspect < 1.0 ? 1.65 : 1.45)),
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
