import type { DiscoveredPlot } from '@/types/plot';

export interface SignboardPlacement {
  plotMeshName: string;
  label: string;
  isAgri: boolean;
  position: [number, number, number];
  yaw: number;
  roadNormal: [number, number];
  plateWidth?: number;
  plateHeight?: number;
}

// Matches LANDMARK_PINS 'gate' base coordinates in EstateDetails.tsx
const MAIN_GATE_XZ: [number, number] = [-93.2, -157.5];

/**
 * Returns the angle (radians, XZ plane) of the longest/nearest boundary edge
 * facing the Main Gate, skipping tiny corner bevels (< 10 m).
 */
export function findMainGateWallAngleXZ(
  footprint: Array<[number, number]>,
  gateXZ: [number, number] = MAIN_GATE_XZ
): number | null {
  if (!footprint || footprint.length < 3) return null;

  let bestDist = Infinity;
  let bestAngle: number | null = null;
  const n = footprint.length;

  for (let i = 0; i < n; i++) {
    const [ax, az] = footprint[i];
    const [bx, bz] = footprint[(i + 1) % n];
    const dx = bx - ax;
    const dz = bz - az;
    const lenSq = dx * dx + dz * dz;
    if (lenSq < 100) continue; // skip short bevels (< 10 m)

    const t = Math.max(0, Math.min(1, ((gateXZ[0] - ax) * dx + (gateXZ[1] - az) * dz) / lenSq));
    const dist = Math.hypot(gateXZ[0] - (ax + t * dx), gateXZ[1] - (az + t * dz));
    if (dist < bestDist) {
      bestDist = dist;
      bestAngle = Math.atan2(dz, dx);
    }
  }

  return bestAngle;
}

export function extractSignboardLabel(plot: DiscoveredPlot): string {
  const numMatch = plot.code.match(/\d+/);
  if (numMatch) {
    return numMatch[0];
  }
  if (plot.code.toLowerCase().includes('agriculture')) {
    return 'AGRICULTURE LAND';
  }
  return plot.code.toUpperCase();
}

function pointInPolygonXZ(
  px: number,
  pz: number,
  polygon: Array<[number, number]>
): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i][0];
    const zi = polygon[i][1];
    const xj = polygon[j][0];
    const zj = polygon[j][1];
    const intersect =
      zi > pz !== zj > pz && px < ((xj - xi) * (pz - zi)) / (zj - zi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function minDistanceToEdgesXZ(
  px: number,
  pz: number,
  polygon: Array<[number, number]>
): number {
  let minDist = Infinity;
  const n = polygon.length;
  for (let i = 0; i < n; i++) {
    const [ax, az] = polygon[i];
    const [bx, bz] = polygon[(i + 1) % n];
    const dx = bx - ax;
    const dz = bz - az;
    const lenSq = dx * dx + dz * dz;
    let t = 0;
    if (lenSq > 1e-8) {
      t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / lenSq));
    }
    const dist = Math.hypot(px - (ax + t * dx), pz - (az + t * dz));
    if (dist < minDist) minDist = dist;
  }
  return minDist;
}

function orientedRectFitsXZ(
  cx: number,
  cz: number,
  angle: number,
  length: number,
  width: number,
  wallMargin: number,
  polygon: Array<[number, number]>
): boolean {
  const ux = Math.cos(angle);
  const uz = Math.sin(angle);
  const vx = -uz;
  const vz = ux;
  const hl = length * 0.5;
  const hw = width * 0.5;

  // Check 4 corners, 4 edge midpoints, and center against exact boundary polygon
  for (const [su, sv] of [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
    [0, -1],
    [0, 1],
    [-1, 0],
    [1, 0],
    [0, 0],
  ]) {
    const px = cx + ux * su * hl + vx * sv * hw;
    const pz = cz + uz * su * hl + vz * sv * hw;
    if (!pointInPolygonXZ(px, pz, polygon) || minDistanceToEdgesXZ(px, pz, polygon) < wallMargin) {
      return false;
    }
  }
  return true;
}

function minPlateWallClearanceXZ(
  cx: number,
  cz: number,
  angle: number,
  length: number,
  width: number,
  polygon: Array<[number, number]>
): number {
  const ux = Math.cos(angle);
  const uz = Math.sin(angle);
  const vx = -uz;
  const vz = ux;
  const hl = length * 0.5;
  const hw = width * 0.5;
  let minClr = Infinity;

  for (const [su, sv] of [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
    [0, -1],
    [0, 1],
    [-1, 0],
    [1, 0],
  ]) {
    const px = cx + ux * su * hl + vx * sv * hw;
    const pz = cz + uz * su * hl + vz * sv * hw;
    if (!pointInPolygonXZ(px, pz, polygon)) return -1;
    const d = minDistanceToEdgesXZ(px, pz, polygon);
    if (d < minClr) minClr = d;
  }
  return minClr;
}

/**
 * Finds the largest collision-free oriented rectangle inside a parcel polygon
 * (used for the two huge Agriculture Land monument plates so they never touch
 * or collide with boundary walls). When `fixedAngle` is supplied, aligns the
 * plate strictly parallel to that wall and centers it for maximum clearance.
 */
export function findBestInscribedPlateXZ(
  footprint: Array<[number, number]>,
  aspectRatio = 3.1,
  wallMargin = 3.2,
  maxLength = 66,
  fixedAngle?: number | null
): { cx: number; cz: number; yaw: number; width: number; height: number } | null {
  if (!footprint || footprint.length < 3) return null;

  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const [px, pz] of footprint) {
    if (px < minX) minX = px;
    if (px > maxX) maxX = px;
    if (pz < minZ) minZ = pz;
    if (pz > maxZ) maxZ = pz;
  }

  const hasFixedAngle = typeof fixedAngle === 'number' && Number.isFinite(fixedAngle);
  const gridStep = hasFixedAngle ? 2 : 4;
  const pad = hasFixedAngle ? 4 : 8;
  const scaleFactor = hasFixedAngle ? 0.9 : 0.86;
  const scoreCapLen = maxLength / scaleFactor;

  const candidateAngles: number[] = [];
  if (hasFixedAngle) {
    candidateAngles.push(fixedAngle);
  } else {
    for (let deg = -90; deg < 90; deg += 5) {
      candidateAngles.push((deg * Math.PI) / 180);
    }
  }

  let bestScoreLen = 0;
  let bestClearance = -1;
  let bestCx = (minX + maxX) * 0.5;
  let bestCz = (minZ + maxZ) * 0.5;
  let bestAngle = hasFixedAngle ? fixedAngle : 0;
  let bestLen = 0;

  for (let gx = minX + pad; gx <= maxX - pad; gx += gridStep) {
    for (let gz = minZ + pad; gz <= maxZ - pad; gz += gridStep) {
      if (
        !pointInPolygonXZ(gx, gz, footprint) ||
        minDistanceToEdgesXZ(gx, gz, footprint) < wallMargin + 1
      ) {
        continue;
      }
      for (const ang of candidateAngles) {
        let lo = 10;
        let hi = 95;
        for (let it = 0; it < 10; it++) {
          const mid = (lo + hi) * 0.5;
          if (orientedRectFitsXZ(gx, gz, ang, mid, mid / aspectRatio, wallMargin, footprint)) {
            lo = mid;
          } else {
            hi = mid;
          }
        }
        const effectiveLen = Math.min(scoreCapLen, lo);
        const fittedCandidateLen = Math.min(maxLength, lo * scaleFactor);
        const fittedCandidateWid = fittedCandidateLen / aspectRatio;

        if (effectiveLen > bestScoreLen + 0.25) {
          bestScoreLen = effectiveLen;
          bestClearance = minPlateWallClearanceXZ(
            gx,
            gz,
            ang,
            fittedCandidateLen,
            fittedCandidateWid,
            footprint
          );
          bestCx = gx;
          bestCz = gz;
          bestAngle = ang;
          bestLen = lo;
        } else if (Math.abs(effectiveLen - bestScoreLen) <= 0.25) {
          const clr = minPlateWallClearanceXZ(
            gx,
            gz,
            ang,
            fittedCandidateLen,
            fittedCandidateWid,
            footprint
          );
          if (clr > bestClearance) {
            bestClearance = clr;
            bestCx = gx;
            bestCz = gz;
            bestAngle = ang;
            bestLen = Math.max(bestLen, lo);
          }
        }
      }
    }
  }

  if (bestLen < 12) return null;

  const fittedLen = Math.min(maxLength, bestLen * scaleFactor);
  const fittedWid = fittedLen / aspectRatio;

  // Choose readable sign so text never renders upside-down in Aerial or 90° Top View
  let ux = Math.cos(bestAngle);
  let uz = Math.sin(bestAngle);
  if (Math.abs(ux) >= 0.25) {
    if (ux > 0) {
      ux = -ux;
      uz = -uz;
    }
  } else if (uz > 0) {
    ux = -ux;
    uz = -uz;
  }

  // With Euler order 'YXZ' and tiltX = -PI/2, local +X maps to (cosY, 0, -sinY)
  const yaw = Math.atan2(-uz, ux);

  return {
    cx: bestCx,
    cz: bestCz,
    yaw,
    width: fittedLen,
    height: fittedWid,
  };
}

const AGRI_BOARD_WIDTH = 36.0;
const AGRI_BOARD_HEIGHT = 14.4;
// Matches initial overview camera position in LandCanvas.tsx / computeOverviewCamera
const OVERVIEW_CAMERA_XZ: [number, number] = [291, -15];

/**
 * Finds the deepest wall-cleared interior center for a 2-leg Agriculture Land
 * poster rotated directly toward the Aerial overview camera.
 */
export function findBestCameraFacingCenterXZ(
  footprint: Array<[number, number]>,
  boardWidth = AGRI_BOARD_WIDTH,
  boardHeight = AGRI_BOARD_HEIGHT,
  cameraXZ: [number, number] = OVERVIEW_CAMERA_XZ,
  minGateDist = 52
): { cx: number; cz: number; yaw: number } | null {
  if (!footprint || footprint.length < 3) return null;

  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const [px, pz] of footprint) {
    if (px < minX) minX = px;
    if (px > maxX) maxX = px;
    if (pz < minZ) minZ = pz;
    if (pz > maxZ) maxZ = pz;
  }

  let bestClr = -1;
  let bestX = (minX + maxX) * 0.5;
  let bestZ = (minZ + maxZ) * 0.5;
  let bestYaw = Math.PI / 2;

  let fallbackClr = -1;
  let fallbackX = bestX;
  let fallbackZ = bestZ;
  let fallbackYaw = bestYaw;

  for (let gx = minX + 4; gx <= maxX - 4; gx += 2) {
    for (let gz = minZ + 4; gz <= maxZ - 4; gz += 2) {
      if (!pointInPolygonXZ(gx, gz, footprint)) continue;
      const yaw = Math.atan2(cameraXZ[0] - gx, cameraXZ[1] - gz);
      const ux = Math.cos(yaw);
      const uz = -Math.sin(yaw);
      const vx = Math.sin(yaw);
      const vz = Math.cos(yaw);

      let minClr = Infinity;
      for (const [su, sv] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
        [0, 0],
      ]) {
        const px = gx + ux * su * boardWidth * 0.5 + vx * sv * boardHeight * 0.5;
        const pz = gz + uz * su * boardWidth * 0.5 + vz * sv * boardHeight * 0.5;
        if (!pointInPolygonXZ(px, pz, footprint)) {
          minClr = -1;
          break;
        }
        const d = minDistanceToEdgesXZ(px, pz, footprint);
        if (d < minClr) minClr = d;
      }

      if (minClr < 0) continue;

      if (minClr > fallbackClr) {
        fallbackClr = minClr;
        fallbackX = gx;
        fallbackZ = gz;
        fallbackYaw = yaw;
      }

      const gateDist = Math.hypot(gx - MAIN_GATE_XZ[0], gz - MAIN_GATE_XZ[1]);
      if (gateDist >= minGateDist && minClr > bestClr) {
        bestClr = minClr;
        bestX = gx;
        bestZ = gz;
        bestYaw = yaw;
      }
    }
  }

  if (bestClr >= 0) return { cx: bestX, cz: bestZ, yaw: bestYaw };
  return fallbackClr >= 0 ? { cx: fallbackX, cz: fallbackZ, yaw: fallbackYaw } : null;
}

/**
 * Places each plot's physical 3D wooden signboard:
 *   - Standard 48 plots: centered on centroid, facing Aerial camera (+X),
 *     smoothly tilting face-up (+Y) in 90° Top View.
 *   - Agriculture Land parcels: enlarged 2-leg poster rotated directly toward
 *     the Aerial camera, centered with maximum wall clearance inside each parcel.
 */
export function computePlotSignboardPlacement(
  plot: DiscoveredPlot,
  _allPlots?: DiscoveredPlot[]
): SignboardPlacement {
  const label = extractSignboardLabel(plot);
  const isAgri = label === 'AGRICULTURE LAND';
  const [cx, cz] = plot.bounds.centroid;
  const surfaceY = plot.bounds.max[1];

  if (isAgri) {
    const fitted = findBestCameraFacingCenterXZ(
      plot.bounds.footprint,
      AGRI_BOARD_WIDTH,
      AGRI_BOARD_HEIGHT
    );
    return {
      plotMeshName: plot.meshName,
      label,
      isAgri: true,
      position: [fitted ? fitted.cx : cx, surfaceY, fitted ? fitted.cz : cz],
      yaw: fitted ? fitted.yaw : Math.PI / 2,
      roadNormal: [1, 0],
      plateWidth: AGRI_BOARD_WIDTH,
      plateHeight: AGRI_BOARD_HEIGHT,
    };
  }

  return {
    plotMeshName: plot.meshName,
    label,
    isAgri: false,
    position: [cx, surfaceY, cz],
    yaw: Math.PI / 2,
    roadNormal: [1, 0],
  };
}

export function computeAllSignboardPlacements(
  plots: DiscoveredPlot[]
): Map<string, SignboardPlacement> {
  const result = new Map<string, SignboardPlacement>();
  for (const plot of plots) {
    result.set(plot.meshName, computePlotSignboardPlacement(plot, plots));
  }
  return result;
}
