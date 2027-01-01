'use client';

import { useEffect, useLayoutEffect, useMemo, useRef, type ComponentRef, type MutableRefObject } from 'react';
import { OrbitControls } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import {
  AERIAL_ARRIVAL_DURATION,
  AERIAL_ARRIVAL_DURATION_MOBILE,
  AERIAL_ARRIVAL_FADE_PROGRESS,
  collectPlotsFootprintPoints,
  computeAerialArrivalStartRadius,
  computePerspectivePose,
  computePlotsBoundingBox,
  sampleAerialArrivalPose,
} from '@/lib/fitPlanToCamera';
import {
  computeHotspotCamera,
  computePlotTopViewCamera,
} from '@/lib/plotDiscovery';
import { computePlotSignboardPlacement } from '@/lib/plotSignboardPlacement';
import type {
  CameraCommand,
  CameraInteractionMode,
  DiscoveredPlot,
  SceneBoundsInfo,
  ViewMode,
} from '@/types/plot';

export type ArrivalDescentPhase = 'idle' | 'clouds' | 'landscape' | 'welcome';

interface PlotCameraRigProps {
  sceneBounds: SceneBoundsInfo | null;
  plots: DiscoveredPlot[];
  cameraCommand: CameraCommand;
  viewMode: ViewMode;
  interactionMode?: CameraInteractionMode;
  isAutoOrbiting?: boolean;
  isArrivalActive?: boolean;
  isSceneReady?: boolean;
  canStartDescent?: boolean;
  arrivalProgressRef?: MutableRefObject<number>;
  isMobile?: boolean;
  onAutoOrbitChange?: (active: boolean) => void;
  onTransitionStateChange?: (isTransitioning: boolean) => void;
  onArrivalPhaseChange?: (phase: ArrivalDescentPhase) => void;
  onArrivalFadeStart?: () => void;
  onArrivalComplete?: () => void;
}

interface ActiveTransition {
  startTarget: THREE.Vector3;
  endTarget: THREE.Vector3;
  startRadius: number;
  endRadius: number;
  startPolar: number;
  endPolar: number;
  startAzimuth: number;
  endAzimuth: number;
  arcRadiusLift: number;
  arcTargetLiftY: number;
  arcPolarPull: number;
  elapsed: number;
  duration: number;
  isJump: boolean;
}

function easeInOutQuint(t: number): number {
  return t < 0.5 ? 16 * t * t * t * t * t : 1 - Math.pow(-2 * t + 2, 5) / 2;
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function shortestAngleDiff(from: number, to: number): number {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}

const PAN_BOUNDS = {
  minX: -320,
  maxX: 420,
  minZ: -460,
  maxZ: 520,
};

const MAX_PAN_SPEED = 340;
const MAX_AZ_SPEED = 2.6;
const AUTO_ORBIT_SPEED = 0.16; // rad/s (~39s per full 360° revolution)
const AUTO_ORBIT_TARGET_POLAR = 0.9; // ~38° elevation

export function PlotCameraRig({
  sceneBounds,
  plots,
  cameraCommand,
  viewMode,
  interactionMode = 'pan',
  isAutoOrbiting = false,
  isArrivalActive = false,
  isSceneReady = true,
  canStartDescent,
  arrivalProgressRef,
  isMobile = false,
  onAutoOrbitChange,
  onTransitionStateChange,
  onArrivalPhaseChange,
  onArrivalFadeStart,
  onArrivalComplete,
}: PlotCameraRigProps) {
  const controlsRef = useRef<ComponentRef<typeof OrbitControls>>(null);
  const transitionRef = useRef<ActiveTransition | null>(null);
  const initializedRef = useRef(false);
  const userInteractedRef = useRef(false);
  const lastNonceRef = useRef(-1);

  // Aerial arrival sequence tracking (zero React re-renders / zero GC allocations)
  const isArrivalActiveRef = useRef(isArrivalActive);
  isArrivalActiveRef.current = isArrivalActive;
  const isSceneReadyRef = useRef(isSceneReady);
  isSceneReadyRef.current = isSceneReady;
  const effectiveCanDescend = canStartDescent ?? isSceneReady;
  const canStartDescentRef = useRef(effectiveCanDescend);
  canStartDescentRef.current = effectiveCanDescend;
  const onArrivalPhaseChangeRef = useRef(onArrivalPhaseChange);
  onArrivalPhaseChangeRef.current = onArrivalPhaseChange;
  const lastPhaseRef = useRef<ArrivalDescentPhase>('idle');
  const onArrivalFadeStartRef = useRef(onArrivalFadeStart);
  onArrivalFadeStartRef.current = onArrivalFadeStart;
  const onArrivalCompleteRef = useRef(onArrivalComplete);
  onArrivalCompleteRef.current = onArrivalComplete;
  const arrivalElapsedRef = useRef(0);
  const arrivalFadeSentRef = useRef(false);
  const arrivalDoneRef = useRef(!isArrivalActive);
  const arrivalPosRef = useRef(new THREE.Vector3());
  const arrivalTargetRef = useRef(new THREE.Vector3());

  // Kinetic drag inertia tracking (zero React re-renders)
  const isDraggingRef = useRef(false);
  const lastDragMoveTimeRef = useRef(0);
  const prevTargetForVelRef = useRef(new THREE.Vector3());
  const prevAzForVelRef = useRef(0);
  const panVelRef = useRef(new THREE.Vector2());
  const azVelRef = useRef(0);

  // Settlement pump tracking so OrbitControls damping never stalls under frameloop="demand"
  const lastFrameCamPosRef = useRef(new THREE.Vector3(Infinity, Infinity, Infinity));
  const lastFrameTargetRef = useRef(new THREE.Vector3(Infinity, Infinity, Infinity));

  const onAutoOrbitChangeRef = useRef(onAutoOrbitChange);
  onAutoOrbitChangeRef.current = onAutoOrbitChange;

  const isAutoOrbitingRef = useRef(isAutoOrbiting);
  isAutoOrbitingRef.current = isAutoOrbiting;

  const { camera, size, gl, invalidate } = useThree();
  const aspect = size.width / Math.max(1, size.height);

  const planBox = useMemo(() => computePlotsBoundingBox(plots), [plots]);
  const planPoints = useMemo(() => collectPlotsFootprintPoints(plots), [plots]);

  const overviewPose = useMemo(
    () => computePerspectivePose('3d', planBox, planPoints, sceneBounds, aspect),
    [planBox, planPoints, sceneBounds, aspect]
  );

  const topOverviewPose = useMemo(
    () => computePerspectivePose('top', planBox, planPoints, sceneBounds, aspect),
    [planBox, planPoints, sceneBounds, aspect]
  );

  const activeOverviewPose = useMemo(
    () => computePerspectivePose(viewMode, planBox, planPoints, sceneBounds, aspect),
    [viewMode, planBox, planPoints, sceneBounds, aspect]
  );

  const maxAllowedDistance = useMemo(
    () =>
      Math.min(
        920,
        Math.max(
          overviewPose.maxDistance,
          topOverviewPose.maxDistance,
          activeOverviewPose.maxDistance,
          Math.round(overviewPose.distance * 1.65),
          780
        )
      ),
    [
      overviewPose.distance,
      overviewPose.maxDistance,
      topOverviewPose.maxDistance,
      activeOverviewPose.maxDistance,
    ]
  );

  const arrivalMaxDistance = useMemo(
    () =>
      Math.max(
        maxAllowedDistance,
        Math.round(computeAerialArrivalStartRadius(overviewPose, planBox, isMobile) * 1.15)
      ),
    [maxAllowedDistance, overviewPose, planBox, isMobile]
  );

  // Sync external arrival cancellation (e.g., user clicked "Enter masterplan" or reduced-motion)
  useEffect(() => {
    if (!isArrivalActive && !arrivalDoneRef.current) {
      arrivalDoneRef.current = true;
    }
  }, [isArrivalActive]);

  // Wake renderer immediately when scene finishes loading & descent is allowed
  useEffect(() => {
    if (effectiveCanDescend && isArrivalActive && !arrivalDoneRef.current) {
      invalidate();
    }
  }, [effectiveCanDescend, isArrivalActive, invalidate]);

  // Wake renderer whenever auto-orbit toggles on
  useEffect(() => {
    if (isAutoOrbiting) {
      panVelRef.current.set(0, 0);
      azVelRef.current = 0;
      invalidate();
    }
  }, [isAutoOrbiting, invalidate]);

  // Position camera cleanly before frame 1 paints (Phase A high oblique when arriving, or default pose)
  useLayoutEffect(() => {
    if (!sceneBounds || !planBox) return;
    if (initializedRef.current && (userInteractedRef.current || cameraCommand.nonce > 0)) return;
    initializedRef.current = true;

    if (isArrivalActiveRef.current && !arrivalDoneRef.current) {
      sampleAerialArrivalPose(
        activeOverviewPose,
        planBox,
        0,
        arrivalPosRef.current,
        arrivalTargetRef.current,
        isMobile
      );
      camera.position.copy(arrivalPosRef.current);
      if (controlsRef.current) {
        controlsRef.current.target.copy(arrivalTargetRef.current);
        controlsRef.current.minDistance = activeOverviewPose.minDistance;
        controlsRef.current.maxDistance = arrivalMaxDistance;
        controlsRef.current.update();
      } else {
        camera.lookAt(arrivalTargetRef.current);
      }
    } else {
      camera.position.copy(activeOverviewPose.position);
      if (controlsRef.current) {
        controlsRef.current.target.copy(activeOverviewPose.target);
        controlsRef.current.minDistance = activeOverviewPose.minDistance;
        controlsRef.current.maxDistance = maxAllowedDistance;
        controlsRef.current.update();
      } else {
        camera.lookAt(activeOverviewPose.target);
      }
    }
    invalidate();
  }, [
    sceneBounds,
    planBox,
    activeOverviewPose,
    maxAllowedDistance,
    arrivalMaxDistance,
    camera,
    cameraCommand.nonce,
    invalidate,
  ]);

  // Trigger cinematic jumping arc (or smooth) camera flight whenever cameraCommand increments
  useEffect(() => {
    if (cameraCommand.nonce === lastNonceRef.current) return;
    lastNonceRef.current = cameraCommand.nonce;

    if (cameraCommand.nonce === 0) return;

    // Cancel aerial arrival immediately if a command fires (e.g. deep link or toolbar action)
    if (!arrivalDoneRef.current) {
      arrivalDoneRef.current = true;
    }

    const currentTarget = controlsRef.current
      ? controlsRef.current.target.clone()
      : activeOverviewPose.target.clone();

    let nextPose: { position: THREE.Vector3; target: THREE.Vector3 } | null = null;

    if (cameraCommand.type === 'overview') {
      nextPose = {
        position: activeOverviewPose.position.clone(),
        target: activeOverviewPose.target.clone(),
      };
    } else if (cameraCommand.type === 'plot' && cameraCommand.plotName) {
      const plot = plots.find((p) => p.meshName === cameraCommand.plotName);
      if (plot) {
        const signboard = computePlotSignboardPlacement(plot, plots);
        nextPose = computePlotTopViewCamera(
          plot.bounds,
          aspect,
          size.width,
          signboard.position
        );
      }
    } else if (
      cameraCommand.type === 'hotspot' &&
      cameraCommand.plotName &&
      cameraCommand.hotspotId
    ) {
      const plot = plots.find((p) => p.meshName === cameraCommand.plotName);
      const hotspot = plot?.hotspots?.find((h) => h.id === cameraCommand.hotspotId);
      if (plot && hotspot) {
        nextPose = computeHotspotCamera(plot.bounds, hotspot);
      }
    } else if (cameraCommand.type === 'location' && cameraCommand.targetPoint) {
      const [tx, ty, tz] = cameraCommand.targetPoint;
      nextPose = {
        target: new THREE.Vector3(tx, ty + 1, tz),
        position: cameraCommand.cameraPosition
          ? new THREE.Vector3(...cameraCommand.cameraPosition)
          : new THREE.Vector3(tx + 175, ty + 148, tz),
      };
    }

    if (!nextPose) {
      onTransitionStateChange?.(false);
      return;
    }

    // Cancel any leftover kinetic momentum before flying
    panVelRef.current.set(0, 0);
    azVelRef.current = 0;

    const startOffset = camera.position.clone().sub(currentTarget);
    const endOffset = nextPose.position.clone().sub(nextPose.target);
    const startRadius = Math.max(0.001, startOffset.length());
    const endRadius = Math.max(0.001, endOffset.length());
    const startPolar = Math.acos(THREE.MathUtils.clamp(startOffset.y / startRadius, -1, 1));
    const endPolar = Math.acos(THREE.MathUtils.clamp(endOffset.y / endRadius, -1, 1));
    const startAzimuth = Math.atan2(startOffset.z, startOffset.x);
    const endAzimuth = Math.atan2(endOffset.z, endOffset.x);

    const deltaAzAbs = Math.abs(shortestAngleDiff(startAzimuth, endAzimuth));
    const targetDist = currentTarget.distanceTo(nextPose.target);
    const angDist = deltaAzAbs + Math.abs(endPolar - startPolar);
    const isJump = cameraCommand.transitionStyle !== 'smooth';

    const duration = isJump
      ? THREE.MathUtils.clamp(1.65 + targetDist * 0.0032 + angDist * 0.34, 1.65, 2.45)
      : 1.45;

    const arcRadiusLift = isJump
      ? targetDist > 20
        ? Math.min(185, targetDist * 0.48 + 38)
        : Math.min(110, 26 + angDist * 34)
      : 0;
    const arcTargetLiftY = isJump ? Math.min(24, targetDist * 0.07 + 6) : 0;
    const arcPolarPull = isJump ? Math.min(0.24, angDist * 0.12) : 0;

    transitionRef.current = {
      startTarget: currentTarget,
      endTarget: nextPose.target,
      startRadius,
      endRadius,
      startPolar,
      endPolar,
      startAzimuth,
      endAzimuth,
      arcRadiusLift,
      arcTargetLiftY,
      arcPolarPull,
      elapsed: 0,
      duration,
      isJump,
    };
    onTransitionStateChange?.(true);

    invalidate();
  }, [
    cameraCommand,
    plots,
    activeOverviewPose,
    aspect,
    size.width,
    camera,
    onTransitionStateChange,
    invalidate,
  ]);

  const clampPanTarget = (): { hitX: boolean; hitZ: boolean } => {
    if (!sceneBounds || !controlsRef.current || transitionRef.current) {
      return { hitX: false, hitZ: false };
    }
    const t = controlsRef.current.target;

    const clampedX = THREE.MathUtils.clamp(t.x, PAN_BOUNDS.minX, PAN_BOUNDS.maxX);
    const clampedY = THREE.MathUtils.clamp(t.y, sceneBounds.min[1], sceneBounds.max[1]);
    const clampedZ = THREE.MathUtils.clamp(t.z, PAN_BOUNDS.minZ, PAN_BOUNDS.maxZ);

    const dx = clampedX - t.x;
    const dy = clampedY - t.y;
    const dz = clampedZ - t.z;

    const hitX = Math.abs(dx) > 0.001;
    const hitZ = Math.abs(dz) > 0.001;

    if (hitX || Math.abs(dy) > 0.001 || hitZ) {
      t.set(clampedX, clampedY, clampedZ);
      camera.position.x += dx;
      camera.position.y += dy;
      camera.position.z += dz;
    }

    return { hitX, hitZ };
  };

  // Step jumping fly-to transitions, drag velocity sampling, kinetic glide, 360° auto-orbit, and damping settlement
  useFrame((_, delta) => {
    const controls = controlsRef.current;
    if (!controls) return;

    const dt = Math.min(Math.max(delta, 0.001), 0.05);

    // 0) Choreographed satellite-to-ground arrival directly on the live 3D masterplan
    if (isArrivalActiveRef.current && !arrivalDoneRef.current) {
      if (!canStartDescentRef.current) {
        arrivalElapsedRef.current = 0;
        if (arrivalProgressRef) arrivalProgressRef.current = 0;
        sampleAerialArrivalPose(
          activeOverviewPose,
          planBox,
          0,
          arrivalPosRef.current,
          arrivalTargetRef.current,
          isMobile
        );
        camera.position.copy(arrivalPosRef.current);
        controls.target.copy(arrivalTargetRef.current);
        controls.maxDistance = arrivalMaxDistance;
        controls.update();
        lastFrameCamPosRef.current.copy(camera.position);
        lastFrameTargetRef.current.copy(controls.target);
        return;
      }

      arrivalElapsedRef.current += dt;
      const arrivalDuration = isMobile ? AERIAL_ARRIVAL_DURATION_MOBILE : AERIAL_ARRIVAL_DURATION;
      const u = Math.min(1, arrivalElapsedRef.current / arrivalDuration);
      if (arrivalProgressRef) arrivalProgressRef.current = u;

      let nextPhase: ArrivalDescentPhase = 'idle';
      if (u >= 0.14 && u < 0.42) nextPhase = 'clouds';
      else if (u >= 0.46 && u < 0.70) nextPhase = 'landscape';
      else if (u >= 0.74 && u < 0.89) nextPhase = 'welcome';
      if (nextPhase !== lastPhaseRef.current) {
        lastPhaseRef.current = nextPhase;
        onArrivalPhaseChangeRef.current?.(nextPhase);
      }

      sampleAerialArrivalPose(
        activeOverviewPose,
        planBox,
        u,
        arrivalPosRef.current,
        arrivalTargetRef.current,
        isMobile
      );
      camera.position.copy(arrivalPosRef.current);
      controls.target.copy(arrivalTargetRef.current);
      controls.maxDistance = arrivalMaxDistance;
      controls.update();

      if (u >= AERIAL_ARRIVAL_FADE_PROGRESS && !arrivalFadeSentRef.current) {
        arrivalFadeSentRef.current = true;
        onArrivalFadeStartRef.current?.();
      }

      if (u >= 1) {
        controls.target.copy(activeOverviewPose.target);
        camera.position.copy(activeOverviewPose.position);
        controls.maxDistance = maxAllowedDistance;
        controls.update();
        if (arrivalProgressRef) arrivalProgressRef.current = 1;
        if (lastPhaseRef.current !== 'idle') {
          lastPhaseRef.current = 'idle';
          onArrivalPhaseChangeRef.current?.('idle');
        }
        arrivalDoneRef.current = true;
        onArrivalCompleteRef.current?.();
      }

      lastFrameCamPosRef.current.copy(camera.position);
      lastFrameTargetRef.current.copy(controls.target);
      invalidate();
      return;
    }

    // 1) Active cinematic jumping arc (or smooth) fly-to transition
    const tr = transitionRef.current;
    if (tr) {
      tr.elapsed += dt;
      const rawProgress = Math.min(1, tr.elapsed / tr.duration);
      const eased = tr.isJump ? easeInOutQuint(rawProgress) : easeInOutCubic(rawProgress);
      const hop = tr.isJump ? Math.pow(Math.sin(Math.PI * rawProgress), 1.35) : 0;

      const deltaAz = shortestAngleDiff(tr.startAzimuth, tr.endAzimuth);
      const r = THREE.MathUtils.lerp(tr.startRadius, tr.endRadius, eased) + tr.arcRadiusLift * hop;
      const polar = THREE.MathUtils.clamp(
        THREE.MathUtils.lerp(tr.startPolar, tr.endPolar, eased) - tr.arcPolarPull * hop,
        tr.isJump && hop > 0.01 ? 0.02 : 0.002,
        1.26
      );
      const az = tr.startAzimuth + deltaAz * eased;
      const sinPolar = Math.sin(polar);

      controls.target.lerpVectors(tr.startTarget, tr.endTarget, eased);
      controls.target.y += tr.arcTargetLiftY * hop;
      camera.position.set(
        controls.target.x + r * sinPolar * Math.cos(az),
        controls.target.y + r * Math.cos(polar),
        controls.target.z + r * sinPolar * Math.sin(az)
      );
      controls.update();

      if (rawProgress >= 1) {
        const endSinPolar = Math.sin(tr.endPolar);
        controls.target.copy(tr.endTarget);
        camera.position.set(
          tr.endTarget.x + tr.endRadius * endSinPolar * Math.cos(tr.endAzimuth),
          tr.endTarget.y + tr.endRadius * Math.cos(tr.endPolar),
          tr.endTarget.z + tr.endRadius * endSinPolar * Math.sin(tr.endAzimuth)
        );
        controls.update();
        transitionRef.current = null;
        onTransitionStateChange?.(false);
      }

      lastFrameCamPosRef.current.copy(camera.position);
      lastFrameTargetRef.current.copy(controls.target);
      invalidate();
      return;
    }

    // 2) Sample velocity while the user is actively dragging
    if (isDraggingRef.current) {
      const target = controls.target;
      const vx = (target.x - prevTargetForVelRef.current.x) / dt;
      const vz = (target.z - prevTargetForVelRef.current.z) / dt;

      const ox = camera.position.x - target.x;
      const oz = camera.position.z - target.z;
      const currAz = Math.atan2(oz, ox);
      const dAz = shortestAngleDiff(prevAzForVelRef.current, currAz);
      const vaz = dAz / dt;

      if (Math.hypot(vx, vz) > 0.5 || Math.abs(vaz) > 0.01) {
        lastDragMoveTimeRef.current = performance.now();
        panVelRef.current.x = THREE.MathUtils.lerp(panVelRef.current.x, vx, 0.35);
        panVelRef.current.y = THREE.MathUtils.lerp(panVelRef.current.y, vz, 0.35);
        azVelRef.current = THREE.MathUtils.lerp(azVelRef.current, vaz, 0.35);
      } else {
        const idleDecay = Math.exp(-10 * dt);
        panVelRef.current.multiplyScalar(idleDecay);
        azVelRef.current *= idleDecay;
      }

      prevTargetForVelRef.current.copy(target);
      prevAzForVelRef.current = currAz;

      lastFrameCamPosRef.current.copy(camera.position);
      lastFrameTargetRef.current.copy(target);
      invalidate();
      return;
    }

    let needsNextFrame = false;

    // 3) Kinetic pan & azimuth inertia after drag release
    const panSpeedSq = panVelRef.current.lengthSq();
    if (panSpeedSq > 0.0625) {
      const dx = panVelRef.current.x * dt;
      const dz = panVelRef.current.y * dt;
      controls.target.x += dx;
      controls.target.z += dz;
      camera.position.x += dx;
      camera.position.z += dz;

      const { hitX, hitZ } = clampPanTarget();
      if (hitX) panVelRef.current.x *= 0.25;
      if (hitZ) panVelRef.current.y *= 0.25;

      panVelRef.current.multiplyScalar(Math.exp(-4.0 * dt));
      needsNextFrame = true;
    } else {
      panVelRef.current.set(0, 0);
    }

    if (Math.abs(azVelRef.current) > 0.004) {
      const dAz = azVelRef.current * dt;
      const cosA = Math.cos(dAz);
      const sinA = Math.sin(dAz);
      const ox = camera.position.x - controls.target.x;
      const oz = camera.position.z - controls.target.z;
      camera.position.x = controls.target.x + (ox * cosA - oz * sinA);
      camera.position.z = controls.target.z + (ox * sinA + oz * cosA);

      azVelRef.current *= Math.exp(-4.2 * dt);
      needsNextFrame = true;
    } else {
      azVelRef.current = 0;
    }

    // 4) Smooth 360° Auto-Orbit tour
    if (isAutoOrbitingRef.current) {
      const ox = camera.position.x - controls.target.x;
      const oy = camera.position.y - controls.target.y;
      const oz = camera.position.z - controls.target.z;
      const r = Math.max(0.001, Math.hypot(ox, oy, oz));
      const polar = Math.acos(THREE.MathUtils.clamp(oy / r, -1, 1));
      const az = Math.atan2(oz, ox) + AUTO_ORBIT_SPEED * dt;

      let nextPolar = polar;
      let nextR = r;
      if (polar < 0.55) {
        const tiltAlpha = 1 - Math.exp(-2.8 * dt);
        nextPolar = THREE.MathUtils.lerp(polar, AUTO_ORBIT_TARGET_POLAR, tiltAlpha);
        nextR = THREE.MathUtils.lerp(r, overviewPose.distance, tiltAlpha);
      }

      const sinPolar = Math.sin(nextPolar);
      camera.position.set(
        controls.target.x + nextR * sinPolar * Math.cos(az),
        controls.target.y + nextR * Math.cos(nextPolar),
        controls.target.z + nextR * sinPolar * Math.sin(az)
      );
      needsNextFrame = true;
    }

    if (needsNextFrame) {
      controls.update();
    }

    // 5) Settlement pump so OrbitControls damping never stops early under frameloop="demand"
    const camMoved =
      camera.position.distanceToSquared(lastFrameCamPosRef.current) > 1e-6 ||
      controls.target.distanceToSquared(lastFrameTargetRef.current) > 1e-6;

    lastFrameCamPosRef.current.copy(camera.position);
    lastFrameTargetRef.current.copy(controls.target);

    if (needsNextFrame || camMoved) {
      invalidate();
    }
  });

  // Always prevent context menu on right-drag 360° orbit + cancel auto-orbit/arrival on user input
  useEffect(() => {
    const el = gl.domElement;

    const interruptArrival = () => {
      if (isArrivalActiveRef.current && isSceneReadyRef.current && !arrivalDoneRef.current) {
        arrivalDoneRef.current = true;
        userInteractedRef.current = true;
        if (!arrivalFadeSentRef.current) {
          arrivalFadeSentRef.current = true;
          onArrivalFadeStartRef.current?.();
        }
        onArrivalCompleteRef.current?.();
        invalidate();
      }
    };

    const onContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };

    const onWheel = () => {
      panVelRef.current.set(0, 0);
      azVelRef.current = 0;
      interruptArrival();
      if (isAutoOrbitingRef.current) {
        onAutoOrbitChangeRef.current?.(false);
      }
    };

    const onPointerDown = () => {
      interruptArrival();
      if (isAutoOrbitingRef.current) {
        onAutoOrbitChangeRef.current?.(false);
      }
    };

    const onTouchStart = () => {
      interruptArrival();
    };

    el.addEventListener('contextmenu', onContextMenu);
    el.addEventListener('wheel', onWheel, { passive: true });
    el.addEventListener('pointerdown', onPointerDown, { passive: true });
    el.addEventListener('touchstart', onTouchStart, { passive: true });

    return () => {
      el.removeEventListener('contextmenu', onContextMenu);
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('pointerdown', onPointerDown);
      el.removeEventListener('touchstart', onTouchStart);
    };
  }, [gl.domElement, invalidate]);

  // Lightweight two-finger touch twist heading rotation in Pan mode on mobile devices
  useEffect(() => {
    if (interactionMode !== 'pan') return;
    const el = gl.domElement;
    let prevTouchAngle: number | null = null;

    const rotateHeading = (deltaAz: number) => {
      const controls = controlsRef.current;
      if (!controls) return;
      if (transitionRef.current) {
        transitionRef.current = null;
        onTransitionStateChange?.(false);
      }
      if (isAutoOrbitingRef.current) {
        onAutoOrbitChangeRef.current?.(false);
      }
      userInteractedRef.current = true;

      const ox = camera.position.x - controls.target.x;
      const oz = camera.position.z - controls.target.z;
      const cosA = Math.cos(deltaAz);
      const sinA = Math.sin(deltaAz);
      camera.position.set(
        controls.target.x + (ox * cosA - oz * sinA),
        camera.position.y,
        controls.target.z + (ox * sinA + oz * cosA)
      );
      controls.update();
      invalidate();
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        const dx = e.touches[1].clientX - e.touches[0].clientX;
        const dy = e.touches[1].clientY - e.touches[0].clientY;
        prevTouchAngle = Math.atan2(dy, dx);
      } else {
        prevTouchAngle = null;
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length !== 2 || prevTouchAngle === null) return;
      const dx = e.touches[1].clientX - e.touches[0].clientX;
      const dy = e.touches[1].clientY - e.touches[0].clientY;
      const currAngle = Math.atan2(dy, dx);
      const dAngle = shortestAngleDiff(prevTouchAngle, currAngle);
      prevTouchAngle = currAngle;
      if (Math.abs(dAngle) > 0.003) {
        rotateHeading(-dAngle);
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) prevTouchAngle = null;
    };

    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: true });
    el.addEventListener('touchend', onTouchEnd, { passive: true });
    el.addEventListener('touchcancel', onTouchEnd, { passive: true });

    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [interactionMode, gl.domElement, camera, invalidate, onTransitionStateChange]);

  const isFocused = cameraCommand.type === 'plot' || cameraCommand.type === 'hotspot';

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enabled={!isArrivalActive}
      enableRotate
      minAzimuthAngle={-Infinity}
      maxAzimuthAngle={Infinity}
      enablePan
      screenSpacePanning={false}
      enableZoom
      enableDamping
      dampingFactor={0.045}
      minPolarAngle={0.002}
      maxPolarAngle={1.26}
      minDistance={isFocused ? 22 : activeOverviewPose.minDistance}
      maxDistance={isArrivalActive ? arrivalMaxDistance : maxAllowedDistance}
      zoomSpeed={1.15}
      panSpeed={1.45}
      rotateSpeed={0.8}
      mouseButtons={
        interactionMode === 'orbit'
          ? {
              LEFT: THREE.MOUSE.ROTATE,
              MIDDLE: THREE.MOUSE.DOLLY,
              RIGHT: THREE.MOUSE.PAN,
            }
          : {
              LEFT: THREE.MOUSE.PAN,
              MIDDLE: THREE.MOUSE.DOLLY,
              RIGHT: THREE.MOUSE.ROTATE,
            }
      }
      touches={
        interactionMode === 'orbit'
          ? {
              ONE: THREE.TOUCH.ROTATE,
              TWO: THREE.TOUCH.DOLLY_PAN,
            }
          : {
              ONE: THREE.TOUCH.PAN,
              TWO: THREE.TOUCH.DOLLY_PAN,
            }
      }
      onStart={() => {
        if (isArrivalActiveRef.current && isSceneReadyRef.current && !arrivalDoneRef.current) {
          arrivalDoneRef.current = true;
          if (!arrivalFadeSentRef.current) {
            arrivalFadeSentRef.current = true;
            onArrivalFadeStartRef.current?.();
          }
          onArrivalCompleteRef.current?.();
        }
        if (transitionRef.current) {
          transitionRef.current = null;
          onTransitionStateChange?.(false);
        }
        if (isAutoOrbitingRef.current) {
          onAutoOrbitChangeRef.current?.(false);
        }
        userInteractedRef.current = true;
        isDraggingRef.current = true;
        panVelRef.current.set(0, 0);
        azVelRef.current = 0;
        lastDragMoveTimeRef.current = 0;
        if (controlsRef.current) {
          prevTargetForVelRef.current.copy(controlsRef.current.target);
          const ox = camera.position.x - controlsRef.current.target.x;
          const oz = camera.position.z - controlsRef.current.target.z;
          prevAzForVelRef.current = Math.atan2(oz, ox);
        }
        invalidate();
      }}
      onEnd={() => {
        isDraggingRef.current = false;
        const elapsedSinceMove = performance.now() - lastDragMoveTimeRef.current;
        if (elapsedSinceMove > 100) {
          panVelRef.current.set(0, 0);
          azVelRef.current = 0;
        } else {
          if (panVelRef.current.length() > MAX_PAN_SPEED) {
            panVelRef.current.setLength(MAX_PAN_SPEED);
          }
          azVelRef.current = THREE.MathUtils.clamp(azVelRef.current, -MAX_AZ_SPEED, MAX_AZ_SPEED);
        }
        invalidate();
      }}
      onChange={() => {
        clampPanTarget();
        invalidate();
      }}
    />
  );
}
