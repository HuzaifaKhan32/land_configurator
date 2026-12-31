'use client';

import { memo, useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  BEHIND_COMPOUND_DIVIDERS,
  BEHIND_COMPOUND_POLYGON,
  SARENA_CITY_BOUNDARY_POLYGON,
  type Point2D,
} from '@/data/nearbyProjects';

const noopRaycast = () => null;

function normalizeForMerge(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const nonIndexed = geo.index ? geo.toNonIndexed() : geo.clone();
  nonIndexed.deleteAttribute('uv');
  if (!nonIndexed.getAttribute('normal')) {
    nonIndexed.computeVertexNormals();
  }
  geo.dispose();
  return nonIndexed;
}

function mergeList(parts: THREE.BufferGeometry[]): THREE.BufferGeometry | null {
  if (parts.length === 0) return null;
  const prepared = parts.map(normalizeForMerge);
  const merged = mergeGeometries(prepared, false);
  for (const g of prepared) g.dispose();
  if (merged) {
    merged.computeVertexNormals();
  }
  return merged;
}

function pushSegmentBox(
  target: THREE.BufferGeometry[],
  a: Point2D,
  b: Point2D,
  width: number,
  height: number,
  centerY: number,
  extendLen = 0.25
) {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const len = Math.hypot(dx, dz);
  if (len < 0.2) return;

  const geo = new THREE.BoxGeometry(len + extendLen, height, width);
  const yaw = -Math.atan2(dz, dx);
  const m = new THREE.Matrix4();
  m.makeRotationY(yaw);
  m.setPosition((a[0] + b[0]) * 0.5, centerY, (a[1] + b[1]) * 0.5);
  geo.applyMatrix4(m);
  target.push(geo);
}

function pushPillarBox(
  stuccoParts: THREE.BufferGeometry[],
  capParts: THREE.BufferGeometry[],
  pt: Point2D,
  size = 1.35,
  height = 2.95
) {
  const pillar = new THREE.BoxGeometry(size, height, size);
  pillar.translate(pt[0], height * 0.5 - 0.1, pt[1]);
  capParts.push(pillar);

  const crown = new THREE.BoxGeometry(size + 0.3, 0.26, size + 0.3);
  crown.translate(pt[0], height + 0.03, pt[1]);
  stuccoParts.push(crown);
}

function buildNeighborBoundaryAssets() {
  const stuccoParts: THREE.BufferGeometry[] = [];
  const capParts: THREE.BufferGeometry[] = [];

  // 1. Sarena City (Sarina City) prominent architectural boundary wall wrapping East & South walls
  const sarenaPoly = SARENA_CITY_BOUNDARY_POLYGON;
  const sarenaWallH = 4.2;
  const sarenaWallT = 1.75;

  for (let i = 0; i < sarenaPoly.length; i++) {
    const a = sarenaPoly[i];
    const b = sarenaPoly[(i + 1) % sarenaPoly.length];

    // Leave a clean 14m entrance opening on the estate-adjacent south edge (edge 1)
    if (i === 1) {
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const len = Math.hypot(dx, dz) || 1;
      const t0 = Math.max(0.1, 0.5 - 7 / len);
      const t1 = Math.min(0.9, 0.5 + 7 / len);
      const p0: Point2D = [a[0] + dx * t0, a[1] + dz * t0];
      const p1: Point2D = [a[0] + dx * t1, a[1] + dz * t1];

      pushSegmentBox(capParts, a, p0, sarenaWallT + 0.9, 0.55, 0.2);
      pushSegmentBox(stuccoParts, a, p0, sarenaWallT, sarenaWallH, sarenaWallH * 0.5 - 0.1);
      pushSegmentBox(capParts, a, p0, sarenaWallT + 0.65, 0.48, sarenaWallH + 0.14);

      pushSegmentBox(capParts, p1, b, sarenaWallT + 0.9, 0.55, 0.2);
      pushSegmentBox(stuccoParts, p1, b, sarenaWallT, sarenaWallH, sarenaWallH * 0.5 - 0.1);
      pushSegmentBox(capParts, p1, b, sarenaWallT + 0.65, 0.48, sarenaWallH + 0.14);

      pushPillarBox(stuccoParts, capParts, p0, 3.2, 6.8);
      pushPillarBox(stuccoParts, capParts, p1, 3.2, 6.8);
    } else {
      pushSegmentBox(capParts, a, b, sarenaWallT + 0.9, 0.55, 0.2);
      pushSegmentBox(stuccoParts, a, b, sarenaWallT, sarenaWallH, sarenaWallH * 0.5 - 0.1);
      pushSegmentBox(capParts, a, b, sarenaWallT + 0.65, 0.48, sarenaWallH + 0.14);
    }

    pushPillarBox(stuccoParts, capParts, a, 2.4, 5.4);
    const segLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const steps = Math.max(1, Math.round(segLen / 38));
    for (let s = 1; s < steps; s++) {
      const t = s / steps;
      if (i === 1 && Math.abs(t - 0.5) * segLen < 9) continue;
      pushPillarBox(
        stuccoParts,
        capParts,
        [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t],
        2.1,
        4.9
      );
    }
  }

  // 2. Behind ("Other Area") prominent rear/north compound boundary wall & interior paddock dividers
  const behindPoly = BEHIND_COMPOUND_POLYGON;
  const behindWallH = 4.0;
  const behindWallT = 1.7;

  for (let i = 0; i < behindPoly.length; i++) {
    const a = behindPoly[i];
    const b = behindPoly[(i + 1) % behindPoly.length];

    pushSegmentBox(capParts, a, b, behindWallT + 0.85, 0.52, 0.2);
    pushSegmentBox(stuccoParts, a, b, behindWallT, behindWallH, behindWallH * 0.5 - 0.1);
    pushSegmentBox(capParts, a, b, behindWallT + 0.6, 0.46, behindWallH + 0.13);

    pushPillarBox(stuccoParts, capParts, a, 2.35, 5.2);
    const segLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const steps = Math.max(1, Math.round(segLen / 34));
    for (let s = 1; s < steps; s++) {
      const t = s / steps;
      pushPillarBox(
        stuccoParts,
        capParts,
        [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t],
        2.0,
        4.7
      );
    }
  }

  // Interior subdivision walls forming the 3-column rectangular walled plots/paddocks
  const divWallH = 2.4;
  const divWallT = 0.95;
  for (const [a, b] of BEHIND_COMPOUND_DIVIDERS) {
    pushSegmentBox(stuccoParts, a, b, divWallT, divWallH, divWallH * 0.5 - 0.1, 0.2);
    pushSegmentBox(capParts, a, b, divWallT + 0.4, 0.3, divWallH + 0.05, 0.2);
  }

  return {
    geometries: {
      stucco: mergeList(stuccoParts),
      cap: mergeList(capParts),
    },
    materials: {
      stucco: new THREE.MeshStandardMaterial({
        color: '#F5EFE2',
        roughness: 0.86,
        metalness: 0.01,
      }),
      cap: new THREE.MeshStandardMaterial({
        color: '#6E492D',
        roughness: 0.82,
        metalness: 0.02,
      }),
    },
  };
}

/**
 * Renders the simple architectural boundary walls for Sarina City (boundary only, no interior roads)
 * and the closed Behind ("Other Area") compound with interior paddock walls in 2 draw calls.
 */
export const NeighborBoundaries = memo(function NeighborBoundaries({
  isMobile = false,
}: {
  isMobile?: boolean;
}) {
  const assets = useMemo(() => buildNeighborBoundaryAssets(), []);

  useEffect(() => {
    return () => {
      Object.values(assets.geometries).forEach((g) => g?.dispose());
      Object.values(assets.materials).forEach((m) => m.dispose());
    };
  }, [assets]);

  const { geometries: g, materials: m } = assets;

  return (
    <group name="NeighborBoundaries">
      {g.stucco && (
        <mesh
          geometry={g.stucco}
          material={m.stucco}
          castShadow={!isMobile}
          receiveShadow={!isMobile}
          raycast={noopRaycast}
        />
      )}
      {g.cap && (
        <mesh
          geometry={g.cap}
          material={m.cap}
          castShadow={!isMobile}
          receiveShadow={!isMobile}
          raycast={noopRaycast}
        />
      )}
    </group>
  );
});
