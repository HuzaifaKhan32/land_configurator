'use client';

import { useEffect, useMemo, useRef, type ComponentRef } from 'react';
import { OrbitControls } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import {
  computeHotspotCamera,
  computeOverviewCamera,
  computePlotTopViewCamera,
  computeTopOverviewCamera,
} from '@/lib/plotDiscovery';
import type { CameraCommand, DiscoveredPlot, SceneBoundsInfo, ViewMode } from '@/types/plot';

interface PlotCameraRigProps {
  sceneBounds: SceneBoundsInfo | null;
  plots: DiscoveredPlot[];
  cameraCommand: CameraCommand;
  viewMode: ViewMode;
}

interface ActiveTransition {
  startPos: THREE.Vector3;
  endPos: THREE.Vector3;
  startTarget: THREE.Vector3;
  endTarget: THREE.Vector3;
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
}: PlotCameraRigProps) {
  const controlsRef = useRef<ComponentRef<typeof OrbitControls>>(null);
  const transitionRef = useRef<ActiveTransition | null>(null);
  const initializedRef = useRef(false);
  const userInteractedRef = useRef(false);
  const lastNonceRef = useRef(-1);

  const { camera, size, invalidate } = useThree();
  const aspect = size.width / Math.max(1, size.height);

  const overviewPose = useMemo(() => {
    if (!sceneBounds) {
      return {
        position: new THREE.Vector3(291, 248, -15),
        target: new THREE.Vector3(-34, 4, -15),
        minDistance: 55,
        maxDistance: 445,
      };
    }
    return computeOverviewCamera(sceneBounds, aspect);
  }, [sceneBounds, aspect]);

  const topOverviewPose = useMemo(() => {
    if (!sceneBounds) {
      return {
        position: new THREE.Vector3(-33.65, 384, -15),
        target: new THREE.Vector3(-34, 4, -15),
        minDistance: 55,
        maxDistance: 470,
      };
    }
    return computeTopOverviewCamera(sceneBounds, aspect);
  }, [sceneBounds, aspect]);

  const activeOverviewPose = viewMode === 'top' ? topOverviewPose : overviewPose;

  // Snap camera to straight plot-side overview once .glb bounds are measured
  // and keep framing responsive on resize until the user pans/zooms/selects
  useEffect(() => {
    if (!sceneBounds) return;
    if (initializedRef.current && (userInteractedRef.current || cameraCommand.nonce > 0)) return;
    initializedRef.current = true;

    camera.position.copy(activeOverviewPose.position);
    if (controlsRef.current) {
      controlsRef.current.target.copy(activeOverviewPose.target);
      controlsRef.current.update();
    } else {
      camera.lookAt(activeOverviewPose.target);
    }
    invalidate();
  }, [sceneBounds, activeOverviewPose, camera, cameraCommand.nonce, invalidate]);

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
        nextPose = computePlotTopViewCamera(plot.bounds, aspect);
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

    transitionRef.current = {
      startPos: camera.position.clone(),
      endPos: nextPose.position,
      startTarget: currentTarget,
      endTarget: nextPose.target,
      elapsed: 0,
      duration: 0.8,
    };

    invalidate();
  }, [cameraCommand, plots, activeOverviewPose, aspect, camera, invalidate]);

  // Step active camera animation on demand; idle when finished
  useFrame((_, delta) => {
    const tr = transitionRef.current;
    if (!tr || !controlsRef.current) return;

    tr.elapsed += Math.min(delta, 0.05);
    const rawProgress = Math.min(1, tr.elapsed / tr.duration);
    const eased = easeInOutCubic(rawProgress);

    camera.position.lerpVectors(tr.startPos, tr.endPos, eased);
    controlsRef.current.target.lerpVectors(tr.startTarget, tr.endTarget, eased);
    controlsRef.current.update();

    if (rawProgress >= 1) {
      camera.position.copy(tr.endPos);
      controlsRef.current.target.copy(tr.endTarget);
      controlsRef.current.update();
      transitionRef.current = null;
    }

    invalidate();
  });

  const clampPanTarget = () => {
    if (!sceneBounds || !controlsRef.current || transitionRef.current) return;
    const t = controlsRef.current.target;

    const clampedX = THREE.MathUtils.clamp(t.x, -125, 95);
    const clampedY = THREE.MathUtils.clamp(t.y, sceneBounds.min[1], sceneBounds.max[1]);
    const clampedZ = THREE.MathUtils.clamp(t.z, -305, 185);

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
      minDistance={isFocused ? 35 : activeOverviewPose.minDistance}
      maxDistance={Math.max(overviewPose.maxDistance, topOverviewPose.maxDistance)}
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
        transitionRef.current = null;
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
