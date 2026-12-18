'use client';

import React, {
  Component,
  Suspense,
  memo,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ErrorInfo,
  type ReactNode,
} from 'react';
import {
  BakeShadows,
  Environment,
  Lightformer,
  useGLTF,
  useProgress,
} from '@react-three/drei';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { EstateDetails } from '@/components/EstateDetails';
import { PlotCameraRig } from '@/components/PlotCameraRig';
import { SurroundingLandscape } from '@/components/SurroundingLandscape';
import { MODEL_URL, NEARBY_PROJECTS, normalizeMeshKey } from '@/data/plots';
import {
  discoverScenePlots,
  resolveLogicalMeshName,
  type SceneDiscoveryResult,
} from '@/lib/plotDiscovery';
import { applyWorldPlanarXZUVs, createAsphaltRoadMaterial } from '@/lib/roadMaterial';
import type {
  CameraCommand,
  DiscoveredPlot,
  PlotStatus,
  SceneBoundsInfo,
  StatusFilter,
} from '@/types/plot';

interface LandCanvasProps {
  selectedPlotName: string | null;
  hoveredPlotName: string | null;
  statusFilter: StatusFilter;
  cameraCommand: CameraCommand;
  onSceneDiscovered: (data: {
    plots: DiscoveredPlot[];
    sceneBounds: SceneBoundsInfo;
  }) => void;
  onHoverPlot: (meshName: string | null) => void;
  onSelectPlot: (meshName: string) => void;
  onSelectLocation?: (point: [number, number, number]) => void;
  onLoadProgress?: (progress: number) => void;
  onSceneReady?: () => void;
}

const STATUS_COLORS: Record<
  PlotStatus,
  { color: THREE.Color; emissive: THREE.Color; hoverEmissive: number; baseEmissive: number }
> = {
  available: {
    color: new THREE.Color('#4ade80'),
    emissive: new THREE.Color('#059669'),
    baseEmissive: 0.22,
    hoverEmissive: 0.42,
  },
  reserved: {
    color: new THREE.Color('#fcd34d'),
    emissive: new THREE.Color('#d97706'),
    baseEmissive: 0.22,
    hoverEmissive: 0.42,
  },
  sold: {
    color: new THREE.Color('#94a3b8'),
    emissive: new THREE.Color('#1e293b'),
    baseEmissive: 0.1,
    hoverEmissive: 0.24,
  },
};

const UNHOVERED_SAND_COLOR = new THREE.Color('#f7efe2');
const NO_EMISSIVE = new THREE.Color('#000000');
const DIMMED_SAND_COLOR = new THREE.Color('#c2b7a5');
const SELECTED_COLOR_BOOST = new THREE.Color('#fef3c7');

const ROAD_SURFACE_KEYS = new Set(['plane', 'plane003', 'plane021']);
const ROAD_CURB_KEYS = new Set([
  'cube194',
  'cube195',
  'cube196',
  'cube197',
  'cube222',
  'cube223',
  'cube224',
  'cube225',
  'cube240',
  'cube241',
  'cube311',
]);

interface ErrorBoundaryState {
  error: Error | null;
}

class SceneErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[LandCanvas] Failed to load 3D scene:', error, info);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="flex h-full w-full items-center justify-center bg-[#ede6d8] p-6">
          <div className="max-w-md rounded-2xl border border-rose-500/25 bg-[#f6f1e7] p-6 text-center shadow-glass">
            <h2 className="text-base font-semibold text-rose-800">Unable to load 3D model</h2>
            <p className="mt-2 text-xs leading-relaxed text-[#5c5144]">
              Ensure{' '}
              <code className="rounded bg-[#e6decb] px-1.5 py-0.5 text-[#262019]">
                {MODEL_URL}
              </code>{' '}
              exists and is a valid glTF Binary (.glb).
            </p>
            <p className="mt-2 font-mono text-[11px] text-rose-700">
              {this.state.error.message}
            </p>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const noopRaycast = () => null;

useGLTF.preload(MODEL_URL, true, true);

function LoadProgressBridge({
  onLoadProgress,
}: {
  onLoadProgress?: (progress: number) => void;
}) {
  const { active, progress } = useProgress();

  useEffect(() => {
    if (!onLoadProgress) return;
    if (active || progress > 0) {
      onLoadProgress(progress);
    }
  }, [active, progress, onLoadProgress]);

  return null;
}

function SceneSuspenseFallback() {
  return null;
}

/**
 * Projects the focused plot's perimeter to screen space and updates a feathered
 * radial-gradient lens mask only when coordinates shift (>= 2px bucket),
 * keeping GPU blur smooth and lightweight on both PC and mobile.
 */
function SelectedPlotBlurSync({
  selectedPlot,
  overlayRef,
}: {
  selectedPlot: DiscoveredPlot | null;
  overlayRef: React.RefObject<HTMLDivElement | null>;
}) {
  const { camera, size } = useThree();
  const tempVec = useMemo(() => new THREE.Vector3(), []);
  const lastMaskRef = useRef('');

  useEffect(() => {
    if (!selectedPlot && overlayRef.current) {
      lastMaskRef.current = '';
      overlayRef.current.style.maskImage = '';
      overlayRef.current.style.removeProperty('-webkit-mask-image');
    }
  }, [selectedPlot, overlayRef]);

  useFrame(() => {
    const el = overlayRef.current;
    if (!el || !selectedPlot) return;

    const pts = selectedPlot.bounds.footprint;
    if (!pts || pts.length < 3) return;

    const w = size.width;
    const h = size.height;
    const y = selectedPlot.bounds.max[1] + 0.45;

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;

    for (const [px, pz] of pts) {
      tempVec.set(px, y, pz).project(camera);
      if (tempVec.z > 1) continue;
      const sx = (tempVec.x * 0.5 + 0.5) * w;
      const sy = (-tempVec.y * 0.5 + 0.5) * h;
      if (sx < minX) minX = sx;
      if (sx > maxX) maxX = sx;
      if (sy < minY) minY = sy;
      if (sy > maxY) maxY = sy;
    }

    if (!Number.isFinite(minX)) return;

    const cx = Math.round((minX + maxX) * 0.5 / 2) * 2;
    const cy = Math.round((minY + maxY) * 0.5 / 2) * 2;
    const rx = Math.round(Math.max(150, (maxX - minX) * 1.15) / 2) * 2;
    const ry = Math.round(Math.max(150, (maxY - minY) * 1.15) / 2) * 2;

    const mask = `radial-gradient(ellipse ${rx}px ${ry}px at ${cx}px ${cy}px, transparent 62%, rgba(0, 0, 0, 0.38) 84%, black 100%)`;
    if (mask === lastMaskRef.current) return;

    lastMaskRef.current = mask;
    el.style.maskImage = mask;
    el.style.setProperty('-webkit-mask-image', mask);
  });

  return null;
}

/**
 * Projects off-screen nearby projects (Al Jannat Village, Olive Farmhouse, Al Jannat Compound)
 * onto safe HUD-padded viewport edges with zero React re-renders during pan/zoom.
 */
function NearbyEdgeIndicatorsSync({
  enabled,
  pillRefs,
  arrowRefs,
}: {
  enabled: boolean;
  pillRefs: React.RefObject<Array<HTMLButtonElement | null>>;
  arrowRefs: React.RefObject<Array<HTMLSpanElement | null>>;
}) {
  const { camera, size } = useThree();
  const camVec = useMemo(() => new THREE.Vector3(), []);
  const ndcVec = useMemo(() => new THREE.Vector3(), []);
  const lastStateRef = useRef<string[]>([]);

  useEffect(() => {
    if (!enabled) {
      lastStateRef.current = [];
      for (const el of pillRefs.current) {
        if (!el) continue;
        el.style.opacity = '0';
        el.style.pointerEvents = 'none';
      }
    }
  }, [enabled, pillRefs]);

  useFrame(() => {
    if (!enabled) return;

    const w = size.width;
    const h = size.height;
    if (w < 100 || h < 100) return;

    const isMobile = w < 640;
    const minY = isMobile ? 96 : 112;
    const maxY = Math.max(minY, h - (isMobile ? 124 : 116));
    const cx = w * 0.5;
    const cy = h * 0.5;

    type Edge = 'right' | 'left' | 'bottom' | 'top';
    const groups: Record<Edge, Array<{ index: number; angleDeg: number }>> = {
      right: [],
      left: [],
      bottom: [],
      top: [],
    };
    const visibleFlags = new Array<boolean>(NEARBY_PROJECTS.length).fill(false);

    for (let i = 0; i < NEARBY_PROJECTS.length; i++) {
      const project = NEARBY_PROJECTS[i];
      const [px, py, pz] = project.position;
      camVec.set(px, py, pz).applyMatrix4(camera.matrixWorldInverse);
      ndcVec.set(px, py, pz).project(camera);

      const inView =
        camVec.z < 0 && Math.abs(ndcVec.x) <= 0.9 && Math.abs(ndcVec.y) <= 0.86;
      if (inView) {
        continue;
      }

      visibleFlags[i] = true;
      const rawX = (ndcVec.x * 0.5 + 0.5) * w;
      const rawY = (-ndcVec.y * 0.5 + 0.5) * h;
      let dx = rawX - cx;
      let dy = rawY - cy;
      if (camVec.z >= 0) {
        dx = -dx;
        dy = -dy;
      }
      const len = Math.hypot(dx, dy) || 1;
      dx /= len;
      dy /= len;

      const angleDeg = Math.round((Math.atan2(dy, dx) * 180) / Math.PI);

      let edge: Edge;
      if (project.id === 'compound' && (dy > 0.25 || (camVec.z >= 0 && Math.abs(dx) < 0.7))) {
        edge = 'bottom';
      } else if (Math.abs(dx) >= Math.abs(dy) * 0.85) {
        edge = dx >= 0 ? 'right' : 'left';
      } else {
        edge = dy >= 0 ? 'bottom' : 'top';
      }

      groups[edge].push({ index: i, angleDeg });
    }

    const applyPlacement = (
      index: number,
      visible: boolean,
      x: number,
      y: number,
      tx: string,
      ty: string,
      angleDeg: number
    ) => {
      const el = pillRefs.current[index];
      const arrow = arrowRefs.current[index];
      if (!el) return;

      const rx = Math.round(x);
      const ry = Math.round(y);
      const sig = visible ? `1:${rx}:${ry}:${tx}:${ty}:${angleDeg}` : '0';
      if (lastStateRef.current[index] === sig) return;
      lastStateRef.current[index] = sig;

      if (!visible) {
        el.style.opacity = '0';
        el.style.pointerEvents = 'none';
      } else {
        el.style.transform = `translate3d(${rx}px, ${ry}px, 0) translate(${tx}, ${ty})`;
        el.style.opacity = '1';
        el.style.pointerEvents = 'auto';
        if (arrow) {
          arrow.style.transform = `rotate(${angleDeg}deg)`;
        }
      }
    };

    for (let i = 0; i < NEARBY_PROJECTS.length; i++) {
      if (!visibleFlags[i]) {
        applyPlacement(i, false, 0, 0, '0%', '0%', 0);
      }
    }

    const rightCount = groups.right.length;
    groups.right.forEach((item, slot) => {
      const y = THREE.MathUtils.clamp(cy + (slot - (rightCount - 1) * 0.5) * 42, minY, maxY);
      applyPlacement(item.index, true, w - 12, y, '-100%', '-50%', item.angleDeg);
    });

    const leftCount = groups.left.length;
    groups.left.forEach((item, slot) => {
      const y = THREE.MathUtils.clamp(cy + (slot - (leftCount - 1) * 0.5) * 42, minY, maxY);
      applyPlacement(item.index, true, 12, y, '0%', '-50%', item.angleDeg);
    });

    const bottomCount = groups.bottom.length;
    const bottomY = h - (isMobile ? 102 : 98);
    groups.bottom.forEach((item, slot) => {
      const x = THREE.MathUtils.clamp(
        cx + (slot - (bottomCount - 1) * 0.5) * (isMobile ? 132 : 152),
        84,
        Math.max(84, w - 84)
      );
      applyPlacement(item.index, true, x, bottomY, '-50%', '-100%', item.angleDeg);
    });

    const topCount = groups.top.length;
    const topY = isMobile ? 74 : 90;
    groups.top.forEach((item, slot) => {
      const x = THREE.MathUtils.clamp(
        cx + (slot - (topCount - 1) * 0.5) * (isMobile ? 132 : 152),
        84,
        Math.max(84, w - 84)
      );
      applyPlacement(item.index, true, x, topY, '-50%', '0%', item.angleDeg);
    });
  });

  return null;
}

interface SelectedOutlineProps {
  meshes: THREE.Mesh[];
  accentHex: string;
}

function SelectedPlotOutline({ meshes, accentHex }: SelectedOutlineProps) {
  const edgesData = useMemo(() => {
    return meshes.map((mesh) => {
      const edges = new THREE.EdgesGeometry(mesh.geometry, 20);
      const pos = new THREE.Vector3();
      const quat = new THREE.Quaternion();
      const scale = new THREE.Vector3();
      mesh.matrixWorld.decompose(pos, quat, scale);
      return {
        uuid: mesh.uuid,
        edges,
        position: pos,
        quaternion: quat,
        scale,
      };
    });
  }, [meshes]);

  useEffect(() => {
    return () => {
      for (const item of edgesData) {
        item.edges.dispose();
      }
    };
  }, [edgesData]);

  return (
    <group>
      {edgesData.map((item) => (
        <lineSegments
          key={item.uuid}
          geometry={item.edges}
          position={item.position}
          quaternion={item.quaternion}
          scale={item.scale}
          renderOrder={10}
        >
          <lineBasicMaterial color={accentHex} toneMapped={false} />
        </lineSegments>
      ))}
    </group>
  );
}

interface LandSceneContentProps {
  selectedPlotName: string | null;
  hoveredPlotName: string | null;
  statusFilter: StatusFilter;
  blurOverlayRef: React.RefObject<HTMLDivElement | null>;
  edgePillRefs: React.RefObject<Array<HTMLButtonElement | null>>;
  edgeArrowRefs: React.RefObject<Array<HTMLSpanElement | null>>;
  cameraCommand: CameraCommand;
  onSceneDiscovered: LandCanvasProps['onSceneDiscovered'];
  onHoverPlot: (meshName: string | null) => void;
  onSelectPlot: (meshName: string) => void;
  onDragStateChange: (isDragging: boolean) => void;
  onSceneReady?: () => void;
}

function LandSceneContent({
  selectedPlotName,
  hoveredPlotName,
  statusFilter,
  blurOverlayRef,
  edgePillRefs,
  edgeArrowRefs,
  cameraCommand,
  onSceneDiscovered,
  onHoverPlot,
  onSelectPlot,
  onDragStateChange,
  onSceneReady,
}: LandSceneContentProps) {
  const gltf = useGLTF(MODEL_URL, true, true);
  const { invalidate, gl } = useThree();
  const pointerDownPosRef = useRef<{ x: number; y: number } | null>(null);

  const discovery: SceneDiscoveryResult = useMemo(
    () => discoverScenePlots(gltf.scene),
    [gltf.scene]
  );

  useEffect(() => {
    onSceneDiscovered({
      plots: discovery.plots,
      sceneBounds: discovery.sceneBounds,
    });
  }, [discovery, onSceneDiscovered]);

  const clonedMaterialsRef = useRef<Map<THREE.Mesh, THREE.Material | THREE.Material[]>>(new Map());
  const originalMaterialsRef = useRef<Map<THREE.Mesh, THREE.Material | THREE.Material[]>>(
    new Map()
  );

  useEffect(() => {
    const originals = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
    const clones = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
    const nonPlotOriginals = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
    const origRaycasts = new Map<THREE.Mesh, THREE.Mesh['raycast']>();

    const roadAsphalt = createAsphaltRoadMaterial(1, 1);
    const roadCurbMat = new THREE.MeshStandardMaterial({
      color: '#cfc6b6',
      roughness: 0.84,
      metalness: 0.02,
      flatShading: true,
    });

    let sharedSandTex: THREE.Texture | null = null;
    gltf.scene.traverse((obj) => {
      if (sharedSandTex || !(obj instanceof THREE.Mesh)) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (
          (m instanceof THREE.MeshStandardMaterial ||
            m instanceof THREE.MeshPhysicalMaterial) &&
          /^Sand With Rocks/i.test(m.name || '') &&
          m.map
        ) {
          sharedSandTex = m.map;
          sharedSandTex.wrapS = THREE.RepeatWrapping;
          sharedSandTex.wrapT = THREE.RepeatWrapping;
          sharedSandTex.anisotropy = 4;
          sharedSandTex.colorSpace = THREE.SRGBColorSpace;
          sharedSandTex.needsUpdate = true;
          break;
        }
      }
    });

    gltf.scene.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      obj.castShadow = true;
      obj.receiveShadow = true;

      if (discovery.meshToPlotName.has(obj.uuid)) {
        obj.castShadow = false;
        return;
      }

      // Skip raycasting against non-plot buildings, roads, walls & props
      origRaycasts.set(obj, obj.raycast);
      obj.raycast = noopRaycast;

      const logicalKey = normalizeMeshKey(resolveLogicalMeshName(obj));
      if (ROAD_SURFACE_KEYS.has(logicalKey)) {
        nonPlotOriginals.set(obj, obj.material);
        applyWorldPlanarXZUVs(obj, 12, true);
        obj.material = roadAsphalt.material;
        obj.castShadow = false;
        obj.receiveShadow = true;
      } else if (ROAD_CURB_KEYS.has(logicalKey)) {
        nonPlotOriginals.set(obj, obj.material);
        if (!obj.geometry.getAttribute('normal')) {
          obj.geometry.computeVertexNormals();
        }
        obj.material = roadCurbMat;
        obj.receiveShadow = true;
      }
    });

    for (const meshes of discovery.plotMeshMap.values()) {
      for (const mesh of meshes) {
        originals.set(mesh, mesh.material);
        applyWorldPlanarXZUVs(mesh, 6, true);
        const cloned = Array.isArray(mesh.material)
          ? mesh.material.map((m) => m.clone())
          : mesh.material.clone();

        const clonedMats = Array.isArray(cloned) ? cloned : [cloned];
        for (const m of clonedMats) {
          if (
            m instanceof THREE.MeshStandardMaterial ||
            m instanceof THREE.MeshPhysicalMaterial
          ) {
            if (!m.map && sharedSandTex) {
              m.map = sharedSandTex;
            }
            if (m.map) {
              m.map.wrapS = THREE.RepeatWrapping;
              m.map.wrapT = THREE.RepeatWrapping;
              m.map.anisotropy = 4;
              m.map.colorSpace = THREE.SRGBColorSpace;
            }
            m.bumpMap = null;
            m.roughnessMap = null;
            m.metalness = 0.02;
            m.polygonOffset = true;
            m.polygonOffsetFactor = -1;
            m.polygonOffsetUnits = -1;
            m.needsUpdate = true;
          }
        }

        clones.set(mesh, cloned);
        mesh.material = cloned;
      }
    }

    originalMaterialsRef.current = originals;
    clonedMaterialsRef.current = clones;
    invalidate();

    return () => {
      for (const [mesh, orig] of originals.entries()) {
        mesh.material = orig;
      }
      for (const [mesh, orig] of nonPlotOriginals.entries()) {
        mesh.material = orig;
      }
      for (const [mesh, origRaycast] of origRaycasts.entries()) {
        mesh.raycast = origRaycast;
      }
      for (const cloned of clones.values()) {
        if (Array.isArray(cloned)) {
          cloned.forEach((m) => m.dispose());
        } else {
          cloned.dispose();
        }
      }
      roadAsphalt.dispose();
      roadCurbMat.dispose();
      originals.clear();
      clones.clear();
      nonPlotOriginals.clear();
      origRaycasts.clear();
    };
  }, [gltf.scene, discovery, invalidate]);

  // Apply natural sand color on unhovered plots, status highlights on hover/filter/selection
  useEffect(() => {
    for (const plot of discovery.plots) {
      const meshes = discovery.plotMeshMap.get(plot.meshName) ?? [];
      const isSelected = selectedPlotName === plot.meshName;
      const isHovered = hoveredPlotName === plot.meshName;
      const isFilteredOut = statusFilter !== 'all' && plot.status !== statusFilter;
      const style = STATUS_COLORS[plot.status];

      for (const mesh of meshes) {
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const mat of mats) {
          if (
            !(mat instanceof THREE.MeshStandardMaterial || mat instanceof THREE.MeshPhysicalMaterial)
          ) {
            continue;
          }

          const prevTransparent = mat.transparent;

          if (selectedPlotName && !isSelected) {
            // Keep neighboring plots visible in natural warm mud & stone during focus
            mat.color.copy(UNHOVERED_SAND_COLOR);
            mat.emissive.copy(NO_EMISSIVE);
            mat.emissiveIntensity = 0;
            mat.transparent = false;
            mat.opacity = 1;
            mat.roughness = 0.98;
          } else if (isFilteredOut && !isSelected) {
            mat.color.copy(DIMMED_SAND_COLOR);
            mat.emissive.copy(NO_EMISSIVE);
            mat.emissiveIntensity = 0;
            mat.transparent = true;
            mat.opacity = 0.36;
            mat.roughness = 1.0;
          } else if (isSelected) {
            mat.color.copy(style.color).lerp(SELECTED_COLOR_BOOST, 0.22);
            mat.emissive.copy(style.emissive);
            mat.emissiveIntensity = 0.42;
            mat.transparent = false;
            mat.opacity = 1;
            mat.roughness = 0.62;
          } else if (isHovered) {
            mat.color.copy(style.color).offsetHSL(0, 0.03, 0.06);
            mat.emissive.copy(style.emissive);
            mat.emissiveIntensity = style.hoverEmissive;
            mat.transparent = false;
            mat.opacity = 1;
            mat.roughness = 0.62;
          } else if (statusFilter !== 'all') {
            mat.color.copy(style.color);
            mat.emissive.copy(style.emissive);
            mat.emissiveIntensity = style.baseEmissive;
            mat.transparent = false;
            mat.opacity = 1;
            mat.roughness = 0.78;
          } else {
            mat.color.copy(UNHOVERED_SAND_COLOR);
            mat.emissive.copy(NO_EMISSIVE);
            mat.emissiveIntensity = 0;
            mat.transparent = false;
            mat.opacity = 1;
            mat.roughness = 0.98;
          }

          if (mat.transparent !== prevTransparent) {
            mat.needsUpdate = true;
          }
        }
      }
    }

    invalidate();
  }, [discovery, selectedPlotName, hoveredPlotName, statusFilter, invalidate]);

  useEffect(() => {
    gl.domElement.style.cursor = hoveredPlotName ? 'pointer' : 'grab';
    return () => {
      gl.domElement.style.cursor = 'auto';
    };
  }, [hoveredPlotName, gl.domElement]);

  const selectedPlot = useMemo(
    () => discovery.plots.find((p) => p.meshName === selectedPlotName) ?? null,
    [discovery.plots, selectedPlotName]
  );

  const selectedMeshes = useMemo(
    () => (selectedPlotName ? discovery.plotMeshMap.get(selectedPlotName) ?? [] : []),
    [discovery.plotMeshMap, selectedPlotName]
  );

  const handlePointerMove = (e: ThreeEvent<PointerEvent>) => {
    const hitMesh = e.object as THREE.Mesh;
    const plotName = discovery.meshToPlotName.get(hitMesh.uuid) ?? null;
    if (plotName) {
      e.stopPropagation();
      if (hoveredPlotName !== plotName) {
        onHoverPlot(plotName);
      }
    } else if (hoveredPlotName !== null) {
      onHoverPlot(null);
    }
  };

  const handlePointerOut = () => {
    if (hoveredPlotName !== null) {
      onHoverPlot(null);
    }
  };

  const handlePointerDown = (e: ThreeEvent<PointerEvent>) => {
    pointerDownPosRef.current = { x: e.clientX, y: e.clientY };
  };

  const handlePointerUp = (e: ThreeEvent<PointerEvent>) => {
    const down = pointerDownPosRef.current;
    pointerDownPosRef.current = null;
    if (!down) return;

    const dragDist = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    if (dragDist > 6) return;

    const hitMesh = e.object as THREE.Mesh;
    const plotName = discovery.meshToPlotName.get(hitMesh.uuid);
    if (plotName) {
      e.stopPropagation();
      onSelectPlot(plotName);
    }
  };

  const shadowSpan = Math.min(
    Math.max(discovery.sceneBounds.size[0], discovery.sceneBounds.size[2], 120) * 0.72,
    360
  );

  const readyNotifiedRef = useRef(false);

  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      gl.shadowMap.needsUpdate = true;
      invalidate();
      if (!readyNotifiedRef.current) {
        readyNotifiedRef.current = true;
        onSceneReady?.();
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [discovery, gl, invalidate, onSceneReady]);

  return (
    <>
      <color attach="background" args={['#b8ccd0']} />
      <fog attach="fog" args={['#c8d6cc', 1100, 3400]} />

      <hemisphereLight args={['#b8dcff', '#4b6b38', 1.0]} />
      <directionalLight
        position={[-260, 210, 210]}
        intensity={2.05}
        color="#fff0d1"
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-camera-near={10}
        shadow-camera-far={1200}
        shadow-camera-left={-shadowSpan}
        shadow-camera-right={shadowSpan}
        shadow-camera-top={shadowSpan}
        shadow-camera-bottom={-shadowSpan}
        shadow-bias={-0.0005}
      />
      <directionalLight position={[240, 180, -140]} intensity={0.55} color="#e8f3ff" />

      <Environment resolution={128} frames={1}>
        <Lightformer
          form="ring"
          intensity={2.4}
          color="#fff1d0"
          position={[-30, 18, 20]}
          scale={18}
          target={[0, 0, 0]}
        />
        <Lightformer
          form="rect"
          intensity={1.1}
          color="#b9dcff"
          position={[0, 24, 0]}
          rotation={[Math.PI / 2, 0, 0]}
          scale={[60, 60, 1]}
        />
        <Lightformer
          form="rect"
          intensity={0.7}
          color="#527d3b"
          position={[0, -12, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          scale={[60, 60, 1]}
        />
      </Environment>

      <BakeShadows />

      <SurroundingLandscape sceneBounds={discovery.sceneBounds} />

      <EstateDetails
        plots={discovery.plots}
        statusFilter={statusFilter}
        selectedPlotName={selectedPlotName}
      />

      <primitive
        object={gltf.scene}
        onPointerMove={handlePointerMove}
        onPointerOut={handlePointerOut}
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
      />

      {selectedPlot && selectedMeshes.length > 0 && (
        <SelectedPlotOutline
          meshes={selectedMeshes}
          accentHex={
            selectedPlot.status === 'available'
              ? '#059669'
              : selectedPlot.status === 'reserved'
                ? '#d97706'
                : '#334155'
          }
        />
      )}

      <PlotCameraRig
        sceneBounds={discovery.sceneBounds}
        plots={discovery.plots}
        cameraCommand={cameraCommand}
        onDragStateChange={onDragStateChange}
      />

      <SelectedPlotBlurSync selectedPlot={selectedPlot} overlayRef={blurOverlayRef} />
      <NearbyEdgeIndicatorsSync
        enabled={!selectedPlotName}
        pillRefs={edgePillRefs}
        arrowRefs={edgeArrowRefs}
      />
    </>
  );
}

export const LandCanvas = memo(function LandCanvas(
  props: LandCanvasProps & { onDragStateChange: (isDragging: boolean) => void }
) {
  const [contextLost, setContextLost] = useState(false);
  const blurOverlayRef = useRef<HTMLDivElement>(null);
  const edgePillRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const edgeArrowRefs = useRef<Array<HTMLSpanElement | null>>([]);

  return (
    <div className="relative h-full w-full">
      <LoadProgressBridge onLoadProgress={props.onLoadProgress} />

      {contextLost && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#ede6d8]/90 p-6 text-center backdrop-blur-md">
          <div className="rounded-2xl border border-[#c9bda8] bg-[#f6f1e7] p-5 text-sm text-[#262019] shadow-glass">
            WebGL context was lost. Reload the page to restore the 3D scene.
          </div>
        </div>
      )}

      <SceneErrorBoundary>
        <Canvas
          dpr={[1, 1.5]}
          frameloop="demand"
          shadows
          gl={{
            antialias: true,
            powerPreference: 'high-performance',
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: 1.04,
          }}
          camera={{ fov: 48, near: 5, far: 5000, position: [370, 344, 19] }}
          onCreated={({ gl }) => {
            const canvasEl = gl.domElement;
            const handleLost = (e: Event) => {
              e.preventDefault();
              setContextLost(true);
            };
            const handleRestored = () => setContextLost(false);
            canvasEl.addEventListener('webglcontextlost', handleLost);
            canvasEl.addEventListener('webglcontextrestored', handleRestored);
          }}
        >
          <Suspense fallback={<SceneSuspenseFallback />}>
            <LandSceneContent
              {...props}
              blurOverlayRef={blurOverlayRef}
              edgePillRefs={edgePillRefs}
              edgeArrowRefs={edgeArrowRefs}
              onSceneReady={props.onSceneReady}
            />
          </Suspense>
        </Canvas>
      </SceneErrorBoundary>

      {/* Off-Screen Directional Edge Pointers for Nearby Client Projects */}
      <div aria-label="Nearby projects directional indicators" className="pointer-events-none absolute inset-0 z-[18] overflow-hidden">
        {NEARBY_PROJECTS.map((project, idx) => (
          <button
            key={project.id}
            ref={(el) => {
              edgePillRefs.current[idx] = el;
            }}
            type="button"
            onClick={() => props.onSelectLocation?.(project.position)}
            style={{ opacity: 0, pointerEvents: 'none' }}
            className="fixed left-0 top-0 inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-[#c5b69d]/90 bg-[#f4ecdd]/95 px-2.5 py-1.5 text-[10px] font-semibold text-[#262019] shadow-glass backdrop-blur-2xl transition-opacity duration-200 hover:bg-[#ebe0cb] active:scale-95 sm:text-[11px]"
          >
            <span
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ backgroundColor: project.accent }}
            />
            <span>{project.label}</span>
            <span
              ref={(el) => {
                edgeArrowRefs.current[idx] = el;
              }}
              aria-hidden="true"
              className="inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center text-[#5c5144]"
            >
              <svg viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-2.5 w-2.5">
                <path d="M2.5 6h7M6.5 3l3 3-3 3" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
          </button>
        ))}
      </div>

      {/* Soft wide feathered radial lens blur around the focused plot */}
      <div
        ref={blurOverlayRef}
        aria-hidden="true"
        style={{
          backdropFilter: props.selectedPlotName
            ? 'blur(3.5px) brightness(0.95) saturate(0.94)'
            : 'none',
          WebkitBackdropFilter: props.selectedPlotName
            ? 'blur(3.5px) brightness(0.95) saturate(0.94)'
            : 'none',
          backgroundColor: 'rgba(28, 23, 17, 0.07)',
        }}
        className={`pointer-events-none absolute inset-0 z-[5] transition-opacity duration-300 ${
          props.selectedPlotName ? 'opacity-100' : 'invisible opacity-0'
        }`}
      />
    </div>
  );
});
