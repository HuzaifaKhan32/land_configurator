'use client';

import { memo, useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import {
  createContactShadowTexture,
  createHighContrastBoardTexture,
  createOptimizedPlotSigns,
  createRemappedBoardGeometry,
  type OptimizedPlotSignInput,
} from '@/lib/optimizedPlotSigns';
import { computeAllSignboardPlacements } from '@/lib/plotSignboardPlacement';
import type { DiscoveredPlot } from '@/types/plot';

interface PlotSignboardsProps {
  plots: DiscoveredPlot[];
  isMobile?: boolean;
  isTopDown?: boolean;
  selectedPlotName?: string | null;
  onSelectPlot?: (meshName: string) => void;
}

const noopRaycast = () => null;
const SIGN_TILT_AERIAL = -0.45; // Steeper upward tilt toward aerial camera (prevents foreshortening)
const SIGN_TILT_AERIAL_MOBILE = -0.78; // ~45 deg upward tilt so portrait aerial camera sees plaques head-on
const SIGN_TILT_TOP = -Math.PI / 2;
const MARKER_SCALE = 7.6; // Scales 1.85x0.95 board & 0.18x1.2 single post cleanly to world meters
const FOCUS_DURATION = 0.25;

// Enlarged two-leg Agriculture Land plates (legs kept identical)
const AGRI_WIDTH = 36.0;
const AGRI_HEIGHT = 14.4;
const AGRI_DEPTH = 0.96;
const AGRI_LEG_SIZE = 1.35;
const AGRI_LEG_HEIGHT = 6.4;
const AGRI_LEG_OFFSET_X = 9.2;
const AGRI_BOARD_MOUNT_Y = 7.05; // Clears legs (7.05 - 0.48 = 6.57 > 6.4) even at -PI/2

function easeOutCubic(t: number): number {
  const inv = 1 - t;
  return 1 - inv * inv * inv;
}

export const PlotSignboards = memo(function PlotSignboards({
  plots,
  isMobile = false,
  isTopDown = false,
  selectedPlotName = null,
  onSelectPlot,
}: PlotSignboardsProps) {
  const { gl, invalidate } = useThree();
  const aerialTilt = isMobile ? SIGN_TILT_AERIAL_MOBILE : SIGN_TILT_AERIAL;
  const pointerDownPosRef = useRef<{ x: number; y: number } | null>(null);
  const estateCenterRef = useRef(new THREE.Vector3(-16.6, 0, 19.1));
  const lastCamPosRef = useRef(new THREE.Vector3(Infinity, Infinity, Infinity));
  const lastCamYawRef = useRef(Math.PI / 2);
  const agriYawRef = useRef(Math.PI / 2);
  const lastAgriBoostRef = useRef(isMobile ? 1.12 : 1);
  const agriGroupRefs = useRef<Array<THREE.Group | null>>([]);
  const agriBoardRefs = useRef<Array<THREE.Mesh | null>>([]);
  const agriTiltRef = useRef(isTopDown ? SIGN_TILT_TOP : aerialTilt);
  const agriAnimRef = useRef<
    Array<{ scale: number; start: number; target: number; progress: number }>
  >([]);

  const placementKey = useMemo(
    () =>
      plots
        .map(
          (p) =>
            `${p.meshName}:${p.code}:${Math.round(p.bounds.centroid[0])},${Math.round(p.bounds.centroid[1])}`
        )
        .join('|'),
    [plots]
  );

  const { standardPlacements, agriPlacements } = useMemo(() => {
    const map = computeAllSignboardPlacements(plots);
    const all = plots
      .map((p) => map.get(p.meshName))
      .filter((entry): entry is NonNullable<typeof entry> => Boolean(entry));
    return {
      standardPlacements: all.filter((p) => !p.isAgri),
      agriPlacements: all.filter((p) => p.isAgri),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placementKey]);

  const maxAniso = useMemo(
    () => Math.min(16, Math.max(1, gl.capabilities.getMaxAnisotropy())),
    [gl]
  );

  // 1) Mobile-first 3-draw-call single-leg instanced signboards for all 48 plots
  const signs = useMemo(() => {
    if (standardPlacements.length === 0) return null;
    const inputs: OptimizedPlotSignInput[] = standardPlacements.map((p) => ({
      id: p.plotMeshName,
      label: p.label,
      position: p.position,
      yaw: p.yaw,
    }));
    return createOptimizedPlotSigns(inputs, {
      columns: 8,
      rows: 8,
      markerScale: MARKER_SCALE,
      initialTiltX: isTopDown ? SIGN_TILT_TOP : aerialTilt,
      initialBoardScaleBoost: isMobile ? 1.28 : 1,
      maxAnisotropy: maxAniso,
      focusDuration: FOCUS_DURATION,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [standardPlacements, maxAniso]);

  useEffect(() => {
    if (!signs) return;
    return () => {
      signs.dispose();
    };
  }, [signs]);

  // 2) Shared lightweight assets for the 2 enlarged camera-facing two-leg Agriculture Land posters
  const agriAssets = useMemo(() => {
    if (agriPlacements.length === 0) return null;
    const boardGeo = createRemappedBoardGeometry(AGRI_WIDTH, AGRI_HEIGHT, AGRI_DEPTH);
    const legGeo = new THREE.BoxGeometry(AGRI_LEG_SIZE, AGRI_LEG_HEIGHT, AGRI_LEG_SIZE);
    legGeo.translate(0, AGRI_LEG_HEIGHT * 0.5, 0);
    const shadowGeo = new THREE.PlaneGeometry(8.4, 8.4);
    shadowGeo.rotateX(-Math.PI / 2);

    const boardTex = createHighContrastBoardTexture(
      ['AGRICULTURE', 'LAND'],
      512,
      256,
      maxAniso
    );
    const shadowTex = createContactShadowTexture();

    const boardMat = new THREE.MeshBasicMaterial({ map: boardTex, toneMapped: false });
    const legMat = new THREE.MeshLambertMaterial({ color: '#6e471c' });
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });

    return {
      boardGeo,
      legGeo,
      shadowGeo,
      boardMat,
      legMat,
      shadowMat,
      dispose: () => {
        boardGeo.dispose();
        legGeo.dispose();
        shadowGeo.dispose();
        boardMat.dispose();
        legMat.dispose();
        shadowMat.dispose();
        boardTex.dispose();
        shadowTex.dispose();
      },
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agriPlacements.length, maxAniso]);

  useEffect(() => {
    if (!agriAssets) return;
    return () => {
      agriAssets.dispose();
    };
  }, [agriAssets]);

  // Initialize Agri 2-leg animation state array
  useEffect(() => {
    if (agriPlacements[0]) {
      agriYawRef.current = agriPlacements[0].yaw;
    }
    agriAnimRef.current = agriPlacements.map((p) => {
      const s = selectedPlotName === p.plotMeshName ? 0 : 1;
      return { scale: s, start: s, target: s, progress: 1 };
    });
    agriPlacements.forEach((p, idx) => {
      const g = agriGroupRefs.current[idx];
      if (g) {
        const s = selectedPlotName === p.plotMeshName ? 0 : 1;
        g.scale.setScalar(s);
        g.visible = s > 0.001;
      }
      const b = agriBoardRefs.current[idx];
      if (b) {
        b.rotation.x = agriTiltRef.current;
        b.scale.setScalar(lastAgriBoostRef.current);
        b.position.y = AGRI_BOARD_MOUNT_Y + (lastAgriBoostRef.current - 1) * AGRI_DEPTH * 0.6;
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agriPlacements]);

  // Focus / unfocus ONLY the selected plot's wooden signboard (smoothly scales 1 -> 0 / 0 -> 1)
  useEffect(() => {
    if (signs) {
      signs.focusPlotById(selectedPlotName);
    }
    agriPlacements.forEach((p, idx) => {
      const state = agriAnimRef.current[idx];
      if (!state) return;
      const nextTarget = selectedPlotName === p.plotMeshName ? 0 : 1;
      if (Math.abs(state.target - nextTarget) > 0.001) {
        state.start = state.scale;
        state.target = nextTarget;
        state.progress = 0;
      }
    });
    invalidate();
  }, [signs, agriPlacements, selectedPlotName, invalidate]);

  // Smoothly tilt all boards toward active camera mode (-0.45 desktop / -0.78 mobile aerial <-> -PI/2 top-down)
  useEffect(() => {
    if (signs) {
      signs.setTiltX(isTopDown ? SIGN_TILT_TOP : aerialTilt);
    }
    invalidate();
  }, [signs, isTopDown, aerialTilt, invalidate]);

  // Keep mobile base scale boost synced if viewport switches between desktop & mobile
  useEffect(() => {
    if (signs) {
      signs.setBoardScaleBoost(isMobile ? 1.28 : 1);
    }
    const baseAgriBoost = isMobile ? 1.12 : 1;
    lastAgriBoostRef.current = baseAgriBoost;
    for (let i = 0; i < agriPlacements.length; i++) {
      const b = agriBoardRefs.current[i];
      if (b) {
        b.scale.setScalar(baseAgriBoost);
        b.position.y = AGRI_BOARD_MOUNT_Y + (baseAgriBoost - 1) * AGRI_DEPTH * 0.6;
      }
    }
    invalidate();
  }, [signs, isMobile, agriPlacements.length, invalidate]);

  // Demand-driven animation tick: 0 FPS idle once scale & tilt settle
  useFrame(({ camera: activeCam }, delta) => {
    let keepAnimating = false;
    const dt = Math.min(Math.max(delta, 0), 0.05);

    if (isMobile && activeCam.position.distanceToSquared(lastCamPosRef.current) >= 9) {
      lastCamPosRef.current.copy(activeCam.position);
      const dist = activeCam.position.distanceTo(estateCenterRef.current);
      const t = THREE.MathUtils.clamp((dist - 240) / 680, 0, 1);
      if (signs) {
        signs.setBoardScaleBoost(1.28 + t * 0.27);
      }
      const agriBoost = 1.12 + t * 0.16;
      if (Math.abs(agriBoost - lastAgriBoostRef.current) > 0.015) {
        lastAgriBoostRef.current = agriBoost;
        for (let i = 0; i < agriPlacements.length; i++) {
          const b = agriBoardRefs.current[i];
          if (b) {
            b.scale.setScalar(agriBoost);
            b.position.y = AGRI_BOARD_MOUNT_Y + (agriBoost - 1) * AGRI_DEPTH * 0.6;
          }
        }
      }
    }

    // Exact camera world-basis yaw & elevation pitch (fixes sideways/crooked posters at every pan/preset)
    const e = activeCam.matrixWorld.elements;
    const camYaw = Math.atan2(-e[2], e[0]);
    const yawDelta = Math.atan2(
      Math.sin(camYaw - lastCamYawRef.current),
      Math.cos(camYaw - lastCamYawRef.current)
    );
    if (Math.abs(yawDelta) > 0.008) {
      lastCamYawRef.current = camYaw;
      if (signs) {
        signs.setYaw(camYaw);
      }
    }

    const camElev = Math.asin(THREE.MathUtils.clamp(e[9], 0, 1));
    const targetTilt = isTopDown
      ? SIGN_TILT_TOP
      : -THREE.MathUtils.clamp(camElev * 0.92, isMobile ? 0.5 : 0.28, Math.PI / 2);

    if (signs && Math.abs(targetTilt - agriTiltRef.current) > 0.015) {
      signs.setTiltX(targetTilt);
    }

    if (signs && signs.update(dt)) {
      keepAnimating = true;
    }

    // Smoothly rotate both Agriculture Land two-leg boards to follow the exact camera yaw
    const agriYawDiff = Math.atan2(
      Math.sin(lastCamYawRef.current - agriYawRef.current),
      Math.cos(lastCamYawRef.current - agriYawRef.current)
    );
    if (Math.abs(agriYawDiff) > 0.002) {
      const yawAlpha = 1 - Math.exp(-12 * dt);
      agriYawRef.current += agriYawDiff * yawAlpha;
      const remYaw = Math.atan2(
        Math.sin(lastCamYawRef.current - agriYawRef.current),
        Math.cos(lastCamYawRef.current - agriYawRef.current)
      );
      if (Math.abs(remYaw) <= 0.003) {
        agriYawRef.current = lastCamYawRef.current;
      } else {
        keepAnimating = true;
      }
      for (let i = 0; i < agriPlacements.length; i++) {
        const g = agriGroupRefs.current[i];
        if (g) g.rotation.y = agriYawRef.current;
      }
    }

    const tiltDiff = targetTilt - agriTiltRef.current;
    if (Math.abs(tiltDiff) > 0.001) {
      const alpha = 1 - Math.exp(-10 * dt);
      const next = agriTiltRef.current + tiltDiff * alpha;
      agriTiltRef.current = Math.abs(targetTilt - next) <= 0.002 ? targetTilt : next;
      for (let i = 0; i < agriPlacements.length; i++) {
        const b = agriBoardRefs.current[i];
        if (b) b.rotation.x = agriTiltRef.current;
      }
      if (agriTiltRef.current !== targetTilt) keepAnimating = true;
    }

    for (let i = 0; i < agriPlacements.length; i++) {
      const state = agriAnimRef.current[i];
      const group = agriGroupRefs.current[i];
      if (!state || !group || state.progress >= 1) continue;

      state.progress = Math.min(1, state.progress + dt / FOCUS_DURATION);
      const eased = easeOutCubic(state.progress);
      state.scale = state.start + (state.target - state.start) * eased;
      group.scale.setScalar(state.scale);
      group.visible = state.scale > 0.001;
      if (state.progress < 1) {
        keepAnimating = true;
      }
    }

    if (keepAnimating) {
      invalidate();
    }
  });

  // Wire Raycaster click/tap on `boardsMesh` using `e.instanceId`
  const handleBoardPointerDown = (e: ThreeEvent<PointerEvent>) => {
    if (!signs || e.object !== signs.boardsMesh) return;
    pointerDownPosRef.current = { x: e.clientX, y: e.clientY };
  };

  const handleBoardPointerUp = (e: ThreeEvent<PointerEvent>) => {
    const down = pointerDownPosRef.current;
    pointerDownPosRef.current = null;
    if (!down || !signs || e.object !== signs.boardsMesh) return;

    const dragDist = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    const maxTapDist = e.pointerType === 'touch' ? 10 : 6;
    if (dragDist > maxTapDist) return;

    if (typeof e.instanceId !== 'number') return;
    const hitPlot = signs.getPlotByInstanceId(e.instanceId);
    if (!hitPlot) return;

    e.stopPropagation();
    signs.focusPlot(e.instanceId);
    onSelectPlot?.(hitPlot.id);
  };

  if (!signs && agriPlacements.length === 0) return null;

  return (
    <group name="PlotSignboards">
      {/* 3-Draw-Call Instanced Single-Leg Signboards (legsMesh + boardsMesh + shadowsMesh) */}
      {signs && (
        <primitive
          object={signs.group}
          onPointerDown={handleBoardPointerDown}
          onPointerUp={handleBoardPointerUp}
        />
      )}

      {/* Enlarged Two-Leg Camera-Facing Posters for Both Agriculture Land Parcels */}
      {agriAssets &&
        agriPlacements.map((p, idx) => (
          <group
            key={p.plotMeshName}
            name={`AgriPoster_${p.plotMeshName}`}
            ref={(el) => {
              agriGroupRefs.current[idx] = el;
            }}
            position={p.position}
            rotation={[0, p.yaw, 0]}
          >
            {/* Baked radial contact shadows under both legs */}
            <mesh
              geometry={agriAssets.shadowGeo}
              material={agriAssets.shadowMat}
              position={[-AGRI_LEG_OFFSET_X, 0.06, 0]}
              renderOrder={2}
              raycast={noopRaycast}
            />
            <mesh
              geometry={agriAssets.shadowGeo}
              material={agriAssets.shadowMat}
              position={[AGRI_LEG_OFFSET_X, 0.06, 0]}
              renderOrder={2}
              raycast={noopRaycast}
            />

            {/* Two sturdy vertical aged-oak legs grounded flush at Y = 0 */}
            <mesh
              geometry={agriAssets.legGeo}
              material={agriAssets.legMat}
              position={[-AGRI_LEG_OFFSET_X, 0, 0]}
              castShadow={false}
              receiveShadow={false}
              raycast={noopRaycast}
            />
            <mesh
              geometry={agriAssets.legGeo}
              material={agriAssets.legMat}
              position={[AGRI_LEG_OFFSET_X, 0, 0]}
              castShadow={false}
              receiveShadow={false}
              raycast={noopRaycast}
            />

            {/* Tilting wooden board matching the photographic oak texture & white text */}
            <mesh
              ref={(el) => {
                agriBoardRefs.current[idx] = el;
              }}
              geometry={agriAssets.boardGeo}
              material={agriAssets.boardMat}
              position={[0, AGRI_BOARD_MOUNT_Y, 0]}
              rotation={[agriTiltRef.current, 0, 0]}
              castShadow={false}
              receiveShadow={false}
              onPointerDown={(e) => {
                pointerDownPosRef.current = { x: e.clientX, y: e.clientY };
              }}
              onPointerUp={(e) => {
                const down = pointerDownPosRef.current;
                pointerDownPosRef.current = null;
                if (!down) return;
                const dragDist = Math.hypot(e.clientX - down.x, e.clientY - down.y);
                const maxTapDist = e.pointerType === 'touch' ? 10 : 6;
                if (dragDist > maxTapDist) return;
                e.stopPropagation();
                onSelectPlot?.(p.plotMeshName);
              }}
            />
          </group>
        ))}
    </group>
  );
});
