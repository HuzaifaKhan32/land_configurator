'use client';

import { useEffect, useMemo, useRef, type ComponentRef } from 'react';
import { OrbitControls } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import {
  collectPlotsFootprintPoints,
  computeFittedPlanPose,
  computePlotsBoundingBox,
} from '@/lib/fitPlanToCamera';
import {
  computeHotspotCamera,
  computeOverviewCamera,
  computePlotTopViewCamera,
  computeTopOverviewCamera,
} from '@/lib/plotDiscovery';
import { computePlotSignboardPlacement } from '@/lib/plotSignboardPlacement';
import type { CameraCommand, DiscoveredPlot, SceneBoundsInfo, ViewMode } from '@/types/plot';

interface PlotCameraRigProps {
  sceneBounds: SceneBoundsInfo | null;
  plots: DiscoveredPlot[];
  cameraCommand: CameraCommand;
  viewMode: ViewMode;
  onTransitionStateChange?: (isTransitioning: boolean) => void;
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
  elapsed: number;
  duration: number;
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export function PlotCameraRig({
  sceneBounds,
  plots,
  cameraCommand,
  viewMode,
  onTransitionStateChange,
}: PlotCameraRigProps) {
  const controlsRef = useRef<ComponentRef<typeof OrbitControls>>(null);
  const transitionRef = useRef<ActiveTransition | null>(null);
  const initializedRef = useRef(false);
  const userInteractedRef = useRef(false);
  const lastNonceRef = useRef(-1);

  const { camera, size, gl, invalidate } = useThree();
  const aspect = size.width / Math.max(1, size.height);

  const planBox = useMemo(() => computePlotsBoundingBox(plots), [plots]);
  const planPoints = useMemo(() => collectPlotsFootprintPoints(plots), [plots]);

  const overviewPose = useMemo(() => {
    if (planBox) {
      return computeFittedPlanPose(planBox, 48, aspect, {
        elevationDeg: 40,
        isTopDown: false,
        footprintPoints: planPoints,
      });
    }
    if (!sceneBounds) {
      return {
        position: new THREE.Vector3(291, 248, -15),
        target: new THREE.Vector3(-34, 4, -15),
        minDistance: 55,
        maxDistance: 520,
      };
    }
    return computeOverviewCamera(sceneBounds, aspect);
  }, [planBox, planPoints, sceneBounds, aspect]);

  const topOverviewPose = useMemo(() => {
    if (planBox) {
      return computeFittedPlanPose(planBox, 48, aspect, {
        isTopDown: true,
        footprintPoints: planPoints,
      });
    }
    if (!sceneBounds) {
      return {
        position: new THREE.Vector3(-33.65, 384, -15),
        target: new THREE.Vector3(-34, 4, -15),
        minDistance: 55,
        maxDistance: 580,
      };
    }
    return computeTopOverviewCamera(sceneBounds, aspect);
  }, [planBox, planPoints, sceneBounds, aspect]);

  const activeOverviewPose = viewMode === 'top' ? topOverviewPose : overviewPose;

  // Re-center and fit camera cleanly on load, resize, and orientation change
  useEffect(() => {
    if (!sceneBounds || !planBox) return;
    if (initializedRef.current && (userInteractedRef.current || cameraCommand.nonce > 0)) return;
    initializedRef.current = true;

    camera.position.copy(activeOverviewPose.position);
    if (controlsRef.current) {
      controlsRef.current.target.copy(activeOverviewPose.target);
      controlsRef.current.minDistance = activeOverviewPose.minDistance;
      controlsRef.current.maxDistance = Math.max(
        overviewPose.maxDistance,
        topOverviewPose.maxDistance
      );
      controlsRef.current.update();
    } else {
      camera.lookAt(activeOverviewPose.target);
    }
    invalidate();
  }, [
    sceneBounds,
    planBox,
    activeOverviewPose,
    overviewPose.maxDistance,
    topOverviewPose.maxDistance,
    camera,
    cameraCommand.nonce,
    invalidate,
  ]);

  // Trigger smooth camera flight whenever cameraCommand increments
  useEffect(() => {
    if (cameraCommand.nonce === lastNonceRef.current) return;
    lastNonceRef.current = cameraCommand.nonce;

    if (cameraCommand.nonce === 0) return;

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
        position: new THREE.Vector3(tx + 175, ty + 148, tz),
      };
    }

    if (!nextPose) return;

    const startOffset = camera.position.clone().sub(currentTarget);
    const endOffset = nextPose.position.clone().sub(nextPose.target);
    const startRadius = Math.max(0.001, startOffset.length());
    const endRadius = Math.max(0.001, endOffset.length());
    const startPolar = Math.acos(THREE.MathUtils.clamp(startOffset.y / startRadius, -1, 1));
    const endPolar = Math.acos(THREE.MathUtils.clamp(endOffset.y / endRadius, -1, 1));
    const startAzimuth = Math.atan2(startOffset.z, startOffset.x);
    const endAzimuth = Math.atan2(endOffset.z, endOffset.x);

    transitionRef.current = {
      startTarget: currentTarget,
      endTarget: nextPose.target,
      startRadius,
      endRadius,
      startPolar,
      endPolar,
      startAzimuth,
      endAzimuth,
      elapsed: 0,
      duration: 0.8,
    };
    onTransitionStateChange?.(true);

    invalidate();
  }, [cameraCommand, plots, activeOverviewPose, aspect, size.width, camera, onTransitionStateChange, invalidate]);

  // Step active camera animation on demand; idle when finished
  useFrame((_, delta) => {
    const tr = transitionRef.current;
    if (!tr || !controlsRef.current) return;

    tr.elapsed += Math.min(delta, 0.05);
    const rawProgress = Math.min(1, tr.elapsed / tr.duration);
    const eased = easeInOutCubic(rawProgress);

    const deltaAz = Math.atan2(
      Math.sin(tr.endAzimuth - tr.startAzimuth),
      Math.cos(tr.endAzimuth - tr.startAzimuth)
    );
    const r = THREE.MathUtils.lerp(tr.startRadius, tr.endRadius, eased);
    const polar = THREE.MathUtils.lerp(tr.startPolar, tr.endPolar, eased);
    const az = tr.startAzimuth + deltaAz * eased;
    const sinPolar = Math.sin(polar);

    controlsRef.current.target.lerpVectors(tr.startTarget, tr.endTarget, eased);
    camera.position.set(
      controlsRef.current.target.x + r * sinPolar * Math.cos(az),
      controlsRef.current.target.y + r * Math.cos(polar),
      controlsRef.current.target.z + r * sinPolar * Math.sin(az)
    );
    controlsRef.current.update();

    if (rawProgress >= 1) {
      const endSinPolar = Math.sin(tr.endPolar);
      controlsRef.current.target.copy(tr.endTarget);
      camera.position.set(
        tr.endTarget.x + tr.endRadius * endSinPolar * Math.cos(tr.endAzimuth),
        tr.endTarget.y + tr.endRadius * Math.cos(tr.endPolar),
        tr.endTarget.z + tr.endRadius * endSinPolar * Math.sin(tr.endAzimuth)
      );
      controlsRef.current.update();
      transitionRef.current = null;
      onTransitionStateChange?.(false);
    }

    invalidate();
  });

  const clampPanTarget = () => {
    if (!sceneBounds || !controlsRef.current || transitionRef.current) return;
    const t = controlsRef.current.target;

    const clampedX = THREE.MathUtils.clamp(t.x, -165, 145);
    const clampedY = THREE.MathUtils.clamp(t.y, sceneBounds.min[1], sceneBounds.max[1]);
    const clampedZ = THREE.MathUtils.clamp(t.z, -305, 250);

    const dx = clampedX - t.x;
    const dy = clampedY - t.y;
    const dz = clampedZ - t.z;

    if (Math.abs(dx) > 0.001 || Math.abs(dy) > 0.001 || Math.abs(dz) > 0.001) {
      t.set(clampedX, clampedY, clampedZ);
      camera.position.x += dx;
      camera.position.y += dy;
      camera.position.z += dz;
    }
  };

  const isFocused = cameraCommand.type === 'plot' || cameraCommand.type === 'hotspot';
  const isTopDown = viewMode === 'top' || isFocused;

  // Direction-only heading rotation strictly in 90° top-down view:
  // - Touch: two-finger twist rotates camera direction around the target
  // - Mouse: right-click drag rotates direction without moving target or tilt
  useEffect(() => {
    if (!isTopDown) return;
    const el = gl.domElement;
    let prevTouchAngle: number | null = null;
    let rightDragX: number | null = null;

    const rotateHeading = (deltaAz: number) => {
      const controls = controlsRef.current;
      if (!controls) return;
      const ox = camera.position.x - controls.target.x;
      const oy = camera.position.y - controls.target.y;
      const oz = camera.position.z - controls.target.z;
      // Only allow rotation once settled at the 90° top-down orientation
      if (Math.hypot(ox, oz) / Math.max(1, oy) >= 0.08) return;

      if (transitionRef.current) {
        transitionRef.current = null;
        onTransitionStateChange?.(false);
      }
      userInteractedRef.current = true;

      const cosA = Math.cos(deltaAz);
      const sinA = Math.sin(deltaAz);
      const rx = ox * cosA - oz * sinA;
      const rz = ox * sinA + oz * cosA;
      camera.position.set(
        controls.target.x + rx,
        camera.position.y,
        controls.target.z + rz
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
      const dAngle = Math.atan2(
        Math.sin(currAngle - prevTouchAngle),
        Math.cos(currAngle - prevTouchAngle)
      );
      prevTouchAngle = currAngle;
      if (Math.abs(dAngle) > 1e-4) {
        rotateHeading(-dAngle);
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) prevTouchAngle = null;
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button === 2) {
        e.stopPropagation();
        rightDragX = e.clientX;
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (rightDragX === null || e.pointerType !== 'mouse') return;
      const dx = e.clientX - rightDragX;
      rightDragX = e.clientX;
      if (dx !== 0) {
        rotateHeading(-dx * 0.006);
      }
    };

    const onPointerUp = () => {
      rightDragX = null;
    };

    const onContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };

    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: true });
    el.addEventListener('touchend', onTouchEnd, { passive: true });
    el.addEventListener('touchcancel', onTouchEnd, { passive: true });
    el.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    el.addEventListener('contextmenu', onContextMenu);

    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('touchcancel', onTouchEnd);
      el.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      el.removeEventListener('contextmenu', onContextMenu);
    };
  }, [isTopDown, gl.domElement, camera, invalidate]);

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableRotate={false}
      enablePan
      screenSpacePanning={false}
      enableZoom
      enableDamping
      dampingFactor={0.08}
      minPolarAngle={0.002}
      maxPolarAngle={1.05}
      minDistance={isFocused ? 22 : activeOverviewPose.minDistance}
      maxDistance={Math.max(overviewPose.maxDistance, topOverviewPose.maxDistance, isFocused ? 680 : 0)}
      zoomSpeed={0.95}
      panSpeed={0.9}
      mouseButtons={{
        LEFT: THREE.MOUSE.PAN,
        MIDDLE: THREE.MOUSE.DOLLY,
        RIGHT: THREE.MOUSE.PAN,
      }}
      touches={{
        ONE: THREE.TOUCH.PAN,
        TWO: THREE.TOUCH.DOLLY_PAN,
      }}
      onStart={() => {
        if (transitionRef.current) {
          transitionRef.current = null;
          onTransitionStateChange?.(false);
        }
        userInteractedRef.current = true;
      }}
      onEnd={() => {
        invalidate();
      }}
      onChange={() => {
        clampPanTarget();
        invalidate();
      }}
    />
  );
}
