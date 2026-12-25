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
} from '@react-three/drei';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { EstateDetails, LANDMARK_PINS, PLOT_PIN_HEIGHT } from '@/components/EstateDetails';
import { PlotCameraRig } from '@/components/PlotCameraRig';
import { SurroundingLandscape } from '@/components/SurroundingLandscape';
import { MODEL_URL, normalizeMeshKey } from '@/data/plots';
import {
  discoverScenePlots,
  resolveLogicalMeshName,
  type SceneDiscoveryResult,
} from '@/lib/plotDiscovery';
import {
  applyWorldPlanarXZUVs,
  createMarkedAsphaltRoadMaterial,
  getAgricultureFarmTexture,
  getPlotGreeneryTexture,
} from '@/lib/roadMaterial';
import { applyStatusOverrides } from '@/lib/sheetStatuses';
import type {
  CameraCommand,
  DiscoveredPlot,
  PlotStatus,
  SceneBoundsInfo,
  StatusFilter,
  ViewMode,
} from '@/types/plot';

interface LandCanvasProps {
  selectedPlotName: string | null;
  hoveredPlotName: string | null;
  statusFilter: StatusFilter;
  statusOverrides?: Record<string, PlotStatus>;
  cameraCommand: CameraCommand;
  viewMode: ViewMode;
  onSceneDiscovered: (data: {
    plots: DiscoveredPlot[];
    sceneBounds: SceneBoundsInfo;
  }) => void;
  onHoverPlot: (meshName: string | null) => void;
  onSelectPlot: (meshName: string) => void;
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
};

const UNHOVERED_SAND_COLOR = new THREE.Color('#ffffff');
const NO_EMISSIVE = new THREE.Color('#000000');
const DIMMED_SAND_COLOR = new THREE.Color('#c2b7a5');
const SELECTED_COLOR_BOOST = new THREE.Color('#fef3c7');

const ROAD_SURFACE_KEYS = new Set(['plane', 'plane003', 'plane021', 'cube427']);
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
    if (process.env.NODE_ENV === 'development') {
      console.error('[LandCanvas] Failed to load 3D scene:', error, info);
    }
  }

  render() {
    if (this.state.error) {
      return (
        <div className="flex h-full w-full items-center justify-center bg-[#16120c] p-6">
          <div className="max-w-md rounded-2xl border border-[#d4af64]/45 bg-[#18140f]/95 p-6 text-center text-[#fbf7ee] shadow-2xl shadow-black/50">
            <h2 className="text-base font-semibold text-[#e5be67]">Unable to load 3D showcase</h2>
            <p className="mt-2 text-xs leading-relaxed text-[#cfc4ae]">
              Please refresh the page or try again on a WebGL-enabled browser.
            </p>
            {process.env.NODE_ENV === 'development' && (
              <p className="mt-2 font-mono text-[11px] text-rose-300">
                {this.state.error.message}
              </p>
            )}
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const noopRaycast = () => null;

/**
 * Strips Al Jannat Compound and its eastern highway/spur triangles out of land_4.glb
 * at load time (idempotent under React StrictMode) so zero Compound geometry renders.
 */
function pruneCompoundGeometry(sceneRoot: THREE.Object3D): void {
  sceneRoot.updateMatrixWorld(true);
  const v0 = new THREE.Vector3();
  const v1 = new THREE.Vector3();
  const v2 = new THREE.Vector3();

  sceneRoot.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || !obj.geometry) return;
    if (obj.userData.__compoundPruned) return;

    const normName = normalizeMeshKey(obj.name || '');
    const isRoad = normName === 'cube427';
    const isNearby = normName === 'cube018' || normName === 'cube031' || normName === 'cube026';
    if (!isRoad && !isNearby) return;

    // Hide legacy distant Compound / old Village pads completely
    if (isNearby) {
      obj.visible = false;
      obj.userData.__compoundPruned = true;
      return;
    }

    const geo = obj.geometry;
    const pos = geo.getAttribute('position');
    if (!pos) return;

    const index = geo.getIndex();
    const triCount = index ? Math.floor(index.count / 3) : Math.floor(pos.count / 3);
    const wm = obj.matrixWorld;

    if (index) {
      const keptIndices: number[] = [];
      for (let t = 0; t < triCount; t++) {
        const i0 = index.getX(t * 3);
        const i1 = index.getX(t * 3 + 1);
        const i2 = index.getX(t * 3 + 2);
        v0.fromBufferAttribute(pos, i0).applyMatrix4(wm);
        v1.fromBufferAttribute(pos, i1).applyMatrix4(wm);
        v2.fromBufferAttribute(pos, i2).applyMatrix4(wm);
        const minX = Math.min(v0.x, v1.x, v2.x);
        const maxX = Math.max(v0.x, v1.x, v2.x);
        const cx = (minX + maxX) * 0.5;
        if (cx > 220 || maxX > 320) continue;
        keptIndices.push(i0, i1, i2);
      }
      if (keptIndices.length < index.count) {
        geo.setIndex(keptIndices);
        geo.computeBoundingBox();
        geo.computeBoundingSphere();
      }
    } else {
      const keptPos: number[] = [];
      const norm = geo.getAttribute('normal');
      const uv = geo.getAttribute('uv');
      const keptNorm: number[] = [];
      const keptUv: number[] = [];

      for (let t = 0; t < triCount; t++) {
        const i0 = t * 3;
        const i1 = t * 3 + 1;
        const i2 = t * 3 + 2;
        v0.fromBufferAttribute(pos, i0).applyMatrix4(wm);
        v1.fromBufferAttribute(pos, i1).applyMatrix4(wm);
        v2.fromBufferAttribute(pos, i2).applyMatrix4(wm);
        const minX = Math.min(v0.x, v1.x, v2.x);
        const maxX = Math.max(v0.x, v1.x, v2.x);
        const cx = (minX + maxX) * 0.5;
        if (cx > 220 || maxX > 320) continue;

        for (const vi of [i0, i1, i2]) {
          keptPos.push(pos.getX(vi), pos.getY(vi), pos.getZ(vi));
          if (norm) keptNorm.push(norm.getX(vi), norm.getY(vi), norm.getZ(vi));
          if (uv) keptUv.push(uv.getX(vi), uv.getY(vi));
        }
      }

      if (keptPos.length < pos.count * 3) {
        geo.setAttribute('position', new THREE.Float32BufferAttribute(keptPos, 3));
        if (norm) geo.setAttribute('normal', new THREE.Float32BufferAttribute(keptNorm, 3));
        if (uv) geo.setAttribute('uv', new THREE.Float32BufferAttribute(keptUv, 2));
        geo.computeBoundingBox();
        geo.computeBoundingSphere();
      }
    }

    obj.userData.__compoundPruned = true;
  });
}

useGLTF.preload(MODEL_URL, '/draco/', true);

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
  disabled = false,
}: {
  selectedPlot: DiscoveredPlot | null;
  overlayRef: React.RefObject<HTMLDivElement | null>;
  disabled?: boolean;
}) {
  const { camera, size } = useThree();
  const tempVec = useMemo(() => new THREE.Vector3(), []);
  const lastMaskRef = useRef('');

  useEffect(() => {
    if ((!selectedPlot || disabled) && overlayRef.current) {
      lastMaskRef.current = '';
      overlayRef.current.style.maskImage = '';
      overlayRef.current.style.removeProperty('-webkit-mask-image');
    }
  }, [selectedPlot, disabled, overlayRef]);

  useFrame(() => {
    const el = overlayRef.current;
    if (!el || !selectedPlot || disabled) return;
    if (size.width < 768) return;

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

/**
 * Projects the hovered plot's 3D pin tip into screen space and updates a single
 * styled warm-cream popup pill with zero React re-renders and zero hover flicker.
 */
function HoverPlotPinPillSync({
  hoveredPlot,
  selectedPlotName,
  pillRef,
  innerRef,
  badgeRef,
  codeRef,
  statusRef,
}: {
  hoveredPlot: DiscoveredPlot | null;
  selectedPlotName: string | null;
  pillRef: React.RefObject<HTMLDivElement | null>;
  innerRef: React.RefObject<HTMLDivElement | null>;
  badgeRef: React.RefObject<HTMLSpanElement | null>;
  codeRef: React.RefObject<HTMLSpanElement | null>;
  statusRef: React.RefObject<HTMLSpanElement | null>;
}) {
  const { camera, size, invalidate } = useThree();
  const camVec = useMemo(() => new THREE.Vector3(), []);
  const ndcVec = useMemo(() => new THREE.Vector3(), []);
  const lastSigRef = useRef('');

  useEffect(() => {
    lastSigRef.current = '';
    if (!hoveredPlot || selectedPlotName) {
      if (pillRef.current) {
        pillRef.current.style.opacity = '0';
      }
      if (innerRef.current) {
        innerRef.current.style.transform = 'scale(0.9)';
      }
    }
    invalidate();
  }, [hoveredPlot, selectedPlotName, pillRef, innerRef, invalidate]);

  useFrame(() => {
    const pillEl = pillRef.current;
    const innerEl = innerRef.current;
    if (!pillEl || !innerEl) return;

    if (!hoveredPlot || selectedPlotName) {
      if (lastSigRef.current !== '0') {
        lastSigRef.current = '0';
        pillEl.style.opacity = '0';
        innerEl.style.transform = 'scale(0.9)';
      }
      return;
    }

    const wx = hoveredPlot.bounds.centroid[0];
    const wy = hoveredPlot.bounds.max[1] + PLOT_PIN_HEIGHT + 1.35;
    const wz = hoveredPlot.bounds.centroid[1];

    camVec.set(wx, wy, wz).applyMatrix4(camera.matrixWorldInverse);
    if (camVec.z >= 0) {
      if (lastSigRef.current !== '0') {
        lastSigRef.current = '0';
        pillEl.style.opacity = '0';
        innerEl.style.transform = 'scale(0.9)';
      }
      return;
    }

    ndcVec.set(wx, wy, wz).project(camera);
    const rx = Math.round((ndcVec.x * 0.5 + 0.5) * size.width);
    const ry = Math.round((-ndcVec.y * 0.5 + 0.5) * size.height);
    const sig = `1:${hoveredPlot.meshName}:${rx}:${ry}`;
    if (lastSigRef.current === sig) return;
    lastSigRef.current = sig;

    const statusLabel = hoveredPlot.status === 'available' ? 'Available' : 'Reserved';
    const accentHex = hoveredPlot.status === 'available' ? '#245539' : '#b45309';

    if (codeRef.current && codeRef.current.textContent !== hoveredPlot.code) {
      codeRef.current.textContent = hoveredPlot.code;
    }
    if (statusRef.current && statusRef.current.textContent !== statusLabel) {
      statusRef.current.textContent = statusLabel;
    }
    if (badgeRef.current) {
      badgeRef.current.style.backgroundColor = accentHex;
    }

    pillEl.style.transform = `translate3d(${rx}px, ${ry}px, 0) translate(-50%, -100%)`;
    pillEl.style.opacity = '1';
    innerEl.style.transform = 'scale(1)';
  });

  return null;
}

/**
 * Zero-re-render 2D screen-space projection for the 5 landmark pin badges
 * (replacing drei <Html> CSS3D portals that thrash layout during mobile pan/zoom).
 */
function LandmarkPinsOverlaySync({
  enabled,
  pinRefs,
}: {
  enabled: boolean;
  pinRefs: React.RefObject<Array<HTMLDivElement | null>>;
}) {
  const { camera, size, invalidate } = useThree();
  const camVec = useMemo(() => new THREE.Vector3(), []);
  const ndcVec = useMemo(() => new THREE.Vector3(), []);
  const lastStateRef = useRef<string[]>([]);

  useEffect(() => {
    lastStateRef.current = [];
    if (!enabled) {
      for (const el of pinRefs.current) {
        if (el) el.style.opacity = '0';
      }
    }
    invalidate();
  }, [enabled, pinRefs, invalidate]);

  useFrame(() => {
    if (!enabled) return;
    const w = size.width;
    const h = size.height;
    if (w < 100 || h < 100) return;

    for (let i = 0; i < LANDMARK_PINS.length; i++) {
      const el = pinRefs.current[i];
      if (!el) continue;

      const pin = LANDMARK_PINS[i];
      const wx = pin.base[0];
      const wy = pin.base[1] + pin.stemHeight + (pin.isParent ? 2.4 : 1.8);
      const wz = pin.base[2];

      camVec.set(wx, wy, wz).applyMatrix4(camera.matrixWorldInverse);
      ndcVec.set(wx, wy, wz).project(camera);

      const visible =
        camVec.z < 0 && Math.abs(ndcVec.x) <= 1.15 && Math.abs(ndcVec.y) <= 1.15;

      if (!visible) {
        if (lastStateRef.current[i] !== '0') {
          lastStateRef.current[i] = '0';
          el.style.opacity = '0';
        }
        continue;
      }

      const rx = Math.round((ndcVec.x * 0.5 + 0.5) * w);
      const ry = Math.round((-ndcVec.y * 0.5 + 0.5) * h);
      const sig = `1:${rx}:${ry}`;
      if (lastStateRef.current[i] === sig) continue;
      lastStateRef.current[i] = sig;

      el.style.transform = `translate3d(${rx}px, ${ry}px, 0) translate(-50%, -50%)`;
      el.style.opacity = '1';
    }
  });

  return null;
}

interface LandSceneContentProps {
  selectedPlotName: string | null;
  hoveredPlotName: string | null;
  statusFilter: StatusFilter;
  statusOverrides?: Record<string, PlotStatus>;
  isMobileViewport: boolean;
  blurOverlayRef: React.RefObject<HTMLDivElement | null>;
  landmarkPinRefs: React.RefObject<Array<HTMLDivElement | null>>;
  hoverPillRef: React.RefObject<HTMLDivElement | null>;
  hoverInnerRef: React.RefObject<HTMLDivElement | null>;
  hoverBadgeRef: React.RefObject<HTMLSpanElement | null>;
  hoverCodeRef: React.RefObject<HTMLSpanElement | null>;
  hoverStatusRef: React.RefObject<HTMLSpanElement | null>;
  cameraCommand: CameraCommand;
  viewMode: ViewMode;
  onSceneDiscovered: LandCanvasProps['onSceneDiscovered'];
  onHoverPlot: (meshName: string | null) => void;
  onSelectPlot: (meshName: string) => void;
  onSceneReady?: () => void;
}

function LandSceneContent({
  selectedPlotName,
  hoveredPlotName,
  statusFilter,
  statusOverrides,
  isMobileViewport,
  blurOverlayRef,
  landmarkPinRefs,
  hoverPillRef,
  hoverInnerRef,
  hoverBadgeRef,
  hoverCodeRef,
  hoverStatusRef,
  cameraCommand,
  viewMode,
  onSceneDiscovered,
  onHoverPlot,
  onSelectPlot,
  onSceneReady,
}: LandSceneContentProps) {
  const gltf = useGLTF(MODEL_URL, '/draco/', true);
  const { invalidate, gl } = useThree();
  const pointerDownPosRef = useRef<{ x: number; y: number } | null>(null);

  const discovery: SceneDiscoveryResult = useMemo(() => {
    pruneCompoundGeometry(gltf.scene);
    return discoverScenePlots(gltf.scene);
  }, [gltf.scene]);

  const effectivePlots = useMemo(
    () => applyStatusOverrides(discovery.plots, statusOverrides),
    [discovery.plots, statusOverrides]
  );

  useEffect(() => {
    onSceneDiscovered({
      plots: discovery.plots,
      sceneBounds: discovery.sceneBounds,
    });
  }, [discovery, onSceneDiscovered]);

  interface PlotMaterialSet {
    default: THREE.MeshStandardMaterial;
    dimmed: THREE.MeshStandardMaterial;
    selectedAvailable: THREE.MeshStandardMaterial;
    selectedReserved: THREE.MeshStandardMaterial;
    hoverAvailable: THREE.MeshStandardMaterial;
    hoverReserved: THREE.MeshStandardMaterial;
    filterAvailable: THREE.MeshStandardMaterial;
    filterReserved: THREE.MeshStandardMaterial;
  }

  const plotMatPoolRef = useRef<{ regular: PlotMaterialSet; agri: PlotMaterialSet } | null>(null);
  const originalMaterialsRef = useRef<Map<THREE.Mesh, THREE.Material | THREE.Material[]>>(
    new Map()
  );

  useEffect(() => {
    const originals = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
    const nonPlotOriginals = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
    const origRaycasts = new Map<THREE.Mesh, THREE.Mesh['raycast']>();
    const origPosY = new Map<THREE.Mesh, number>();
    const hiddenOriginals = new Map<THREE.Object3D, boolean>();

    const planRoadAsphalt = createMarkedAsphaltRoadMaterial('plan');
    const cube427Asphalt = createMarkedAsphaltRoadMaterial('cube427');
    const roadCurbMat = new THREE.MeshStandardMaterial({
      color: '#cfc6b6',
      roughness: 0.84,
      metalness: 0.02,
      flatShading: false,
    });
    const seedbedGrassMat = new THREE.MeshStandardMaterial({
      color: '#4c7e34',
      roughness: 0.92,
      metalness: 0.0,
      envMapIntensity: 0.2,
    });
    const smoothBorderMat = new THREE.MeshStandardMaterial({
      color: '#cfc6b6',
      roughness: 0.88,
      metalness: 0.01,
      envMapIntensity: 0.16,
    });
    const smoothPaverMat = new THREE.MeshStandardMaterial({
      color: '#c8bca8',
      roughness: 0.88,
      metalness: 0.01,
      envMapIntensity: 0.16,
    });

    const maxAniso = isMobileViewport ? 4 : 2;
    const plotGreeneryTex = getPlotGreeneryTexture(maxAniso, () => invalidate());
    const agricultureFarmTex = getAgricultureFarmTexture(maxAniso, () => invalidate());

    const buildPlotMaterialSet = (map: THREE.Texture): PlotMaterialSet => {
      const make = (params: THREE.MeshStandardMaterialParameters) =>
        new THREE.MeshStandardMaterial({
          map,
          metalness: 0.02,
          envMapIntensity: 0.2,
          ...params,
        });

      const avail = STATUS_COLORS.available;
      const resv = STATUS_COLORS.reserved;

      return {
        default: make({
          color: UNHOVERED_SAND_COLOR,
          roughness: 0.9,
          metalness: 0.01,
          envMapIntensity: 0.14,
        }),
        dimmed: make({
          color: DIMMED_SAND_COLOR,
          transparent: true,
          opacity: 0.36,
          roughness: 1.0,
        }),
        selectedAvailable: make({
          color: avail.color.clone().lerp(SELECTED_COLOR_BOOST, 0.22),
          emissive: avail.emissive,
          emissiveIntensity: 0.42,
          roughness: 0.62,
        }),
        selectedReserved: make({
          color: resv.color.clone().lerp(SELECTED_COLOR_BOOST, 0.22),
          emissive: resv.emissive,
          emissiveIntensity: 0.42,
          roughness: 0.62,
        }),
        hoverAvailable: make({
          color: avail.color.clone().offsetHSL(0, 0.03, 0.06),
          emissive: avail.emissive,
          emissiveIntensity: avail.hoverEmissive,
          roughness: 0.62,
        }),
        hoverReserved: make({
          color: resv.color.clone().offsetHSL(0, 0.03, 0.06),
          emissive: resv.emissive,
          emissiveIntensity: resv.hoverEmissive,
          roughness: 0.62,
        }),
        filterAvailable: make({
          color: avail.color,
          emissive: avail.emissive,
          emissiveIntensity: avail.baseEmissive,
          roughness: 0.78,
        }),
        filterReserved: make({
          color: resv.color,
          emissive: resv.emissive,
          emissiveIntensity: resv.baseEmissive,
          roughness: 0.78,
        }),
      };
    };

    const pool = {
      regular: buildPlotMaterialSet(plotGreeneryTex),
      agri: buildPlotMaterialSet(agricultureFarmTex),
    };

    gltf.scene.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      obj.castShadow = !isMobileViewport;
      obj.receiveShadow = !isMobileViewport;

      if (discovery.meshToPlotName.has(obj.uuid)) {
        obj.castShadow = false;
        return;
      }

      // Skip raycasting against non-plot buildings, roads, walls & props
      origRaycasts.set(obj, obj.raycast);
      obj.raycast = noopRaycast;

      const logicalKey = normalizeMeshKey(resolveLogicalMeshName(obj));
      if (logicalKey === 'plane022') {
        hiddenOriginals.set(obj, obj.visible);
        obj.visible = false;
        return;
      }
      if (ROAD_SURFACE_KEYS.has(logicalKey)) {
        nonPlotOriginals.set(obj, obj.material);
        applyWorldPlanarXZUVs(obj, 12, true);
        obj.material = logicalKey === 'cube427' ? cube427Asphalt.material : planRoadAsphalt.material;
        obj.castShadow = false;
        obj.receiveShadow = !isMobileViewport;
        if (logicalKey === 'plane003') {
          origPosY.set(obj, obj.position.y);
          obj.position.y += 0.02;
        } else if (logicalKey === 'plane021') {
          origPosY.set(obj, obj.position.y);
          obj.position.y += 0.04;
        }
      } else if (ROAD_CURB_KEYS.has(logicalKey)) {
        nonPlotOriginals.set(obj, obj.material);
        if (!obj.geometry.getAttribute('normal')) {
          obj.geometry.computeVertexNormals();
        }
        obj.material = roadCurbMat;
        obj.receiveShadow = !isMobileViewport;
      } else {
        // Smooth flickering road-side borders/checkerboards/pavers & tint Grass seedbeds lush green
        const isPlane024 = logicalKey === 'plane024';
        const isMedian = logicalKey === 'plane914' || logicalKey === 'plane022';
        const mapBorderOrSeedbedMaterial = (m: THREE.Material | null | undefined): THREE.Material | null => {
          const name = m?.name || '';
          if (/^Grass/i.test(name) || (isPlane024 && !name)) {
            return seedbedGrassMat;
          }
          if (/Yellow and Black Checkerboard/i.test(name)) {
            return smoothBorderMat;
          }
          if (/Interlocking Paver|Herringbone Concrete Pavers/i.test(name)) {
            return smoothPaverMat;
          }
          if (isMedian && /^Asphalt Road/i.test(name)) {
            return smoothBorderMat;
          }
          return null;
        };

        if (Array.isArray(obj.material)) {
          let replaced = false;
          const nextMats = obj.material.map((m) => {
            const mapped = mapBorderOrSeedbedMaterial(m);
            if (mapped) {
              replaced = true;
              return mapped;
            }
            return m;
          });
          if (replaced) {
            nonPlotOriginals.set(obj, obj.material);
            obj.material = nextMats;
            obj.receiveShadow = true;
          }
        } else if (obj.material) {
          const mapped = mapBorderOrSeedbedMaterial(obj.material);
          if (mapped) {
            nonPlotOriginals.set(obj, obj.material);
            obj.material = mapped;
            obj.receiveShadow = true;
          }
        }
      }
    });

    const hashPlotKey = (key: string) => {
      let h = 2166136261;
      for (let i = 0; i < key.length; i++) {
        h ^= key.charCodeAt(i);
        h = Math.imul(h, 16777619);
      }
      return h >>> 0;
    };

    let regularPlotIdx = 0;
    for (const [plotName, meshes] of discovery.plotMeshMap.entries()) {
      const normKey = normalizeMeshKey(plotName);
      const isAgri1 = normKey === 'plane002';
      const isAgri2 = normKey === 'plane001';
      const isAgri = isAgri1 || isAgri2;

      let plotAngle = 0;
      let plotOffsetU = 0;
      let plotOffsetV = 0;
      if (!isAgri) {
        const hash = hashPlotKey(normKey);
        plotAngle = (regularPlotIdx * 2.399963229728653 + ((hash & 0xff) / 256) * 0.45) % (Math.PI * 2);
        plotOffsetU = ((hash >>> 8) & 0xff) / 256;
        plotOffsetV = ((hash >>> 16) & 0xff) / 256;
        regularPlotIdx++;
      }

      for (const mesh of meshes) {
        originals.set(mesh, mesh.material);
        if (isAgri1) {
          applyWorldPlanarXZUVs(mesh, 20, true, -0.52);
        } else if (isAgri2) {
          applyWorldPlanarXZUVs(mesh, 20, true, 0.06);
        } else {
          applyWorldPlanarXZUVs(mesh, 24, true, plotAngle, plotOffsetU, plotOffsetV);
        }

        mesh.material = isAgri ? pool.agri.default : pool.regular.default;
      }
    }

    originalMaterialsRef.current = originals;
    plotMatPoolRef.current = pool;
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
      for (const [mesh, y] of origPosY.entries()) {
        mesh.position.y = y;
      }
      for (const [obj, vis] of hiddenOriginals.entries()) {
        obj.visible = vis;
      }
      Object.values(pool.regular).forEach((m) => m.dispose());
      Object.values(pool.agri).forEach((m) => m.dispose());
      plotMatPoolRef.current = null;
      planRoadAsphalt.dispose();
      cube427Asphalt.dispose();
      roadCurbMat.dispose();
      seedbedGrassMat.dispose();
      smoothBorderMat.dispose();
      smoothPaverMat.dispose();
      originals.clear();
      nonPlotOriginals.clear();
      origRaycasts.clear();
      origPosY.clear();
      hiddenOriginals.clear();
    };
  }, [gltf.scene, discovery, invalidate, isMobileViewport]);

  // Swap pre-built pooled plot materials on hover/filter/selection (zero material clones or recompiles)
  useEffect(() => {
    const pool = plotMatPoolRef.current;
    if (!pool) return;

    for (const plot of effectivePlots) {
      const meshes = discovery.plotMeshMap.get(plot.meshName) ?? [];
      const normKey = normalizeMeshKey(plot.meshName);
      const set = normKey === 'plane002' || normKey === 'plane001' ? pool.agri : pool.regular;
      const isSelected = selectedPlotName === plot.meshName;
      const isHovered = hoveredPlotName === plot.meshName;
      const isFilteredOut = statusFilter !== 'all' && plot.status !== statusFilter;
      const isAvailable = plot.status === 'available';

      let targetMat: THREE.MeshStandardMaterial;
      if (isSelected) {
        targetMat = set.default;
      } else if (selectedPlotName) {
        targetMat = set.default;
      } else if (isFilteredOut) {
        targetMat = set.dimmed;
      } else if (isHovered) {
        targetMat = isAvailable ? set.hoverAvailable : set.hoverReserved;
      } else if (statusFilter !== 'all') {
        targetMat = isAvailable ? set.filterAvailable : set.filterReserved;
      } else {
        targetMat = set.default;
      }

      for (const mesh of meshes) {
        if (mesh.material !== targetMat) {
          mesh.material = targetMat;
        }
      }
    }

    invalidate();
  }, [discovery.plotMeshMap, effectivePlots, selectedPlotName, hoveredPlotName, statusFilter, invalidate]);

  useEffect(() => {
    gl.domElement.style.cursor = hoveredPlotName ? 'pointer' : 'grab';
    return () => {
      gl.domElement.style.cursor = 'auto';
    };
  }, [hoveredPlotName, gl.domElement]);

  const selectedPlot = useMemo(
    () => effectivePlots.find((p) => p.meshName === selectedPlotName) ?? null,
    [effectivePlots, selectedPlotName]
  );

  const hoveredPlot = useMemo(() => {
    if (selectedPlotName || !hoveredPlotName) return null;
    const found = effectivePlots.find((p) => p.meshName === hoveredPlotName) ?? null;
    if (!found) return null;
    if (statusFilter !== 'all' && found.status !== statusFilter) return null;
    return found;
  }, [effectivePlots, hoveredPlotName, selectedPlotName, statusFilter]);

  const selectedMeshes = useMemo(
    () => (selectedPlotName ? discovery.plotMeshMap.get(selectedPlotName) ?? [] : []),
    [discovery.plotMeshMap, selectedPlotName]
  );

  const handlePointerMove = (e: ThreeEvent<PointerEvent>) => {
    if (e.pointerType === 'touch') return;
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

  const handlePointerOut = (e: ThreeEvent<PointerEvent>) => {
    if (e.pointerType === 'touch') return;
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
    const maxTapDist = e.pointerType === 'touch' ? 10 : 6;
    if (dragDist > maxTapDist) return;

    const hitMesh = e.object as THREE.Mesh;
    const plotName = discovery.meshToPlotName.get(hitMesh.uuid);
    if (plotName) {
      e.stopPropagation();
      onSelectPlot(plotName);
    }
  };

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
      <color attach="background" args={['#e2caa0']} />
      <fogExp2 attach="fog" args={['#e2caa0', 0.00052]} />

      <ambientLight color="#FFF0D8" intensity={isMobileViewport ? 0.52 : 0.36} />
      <hemisphereLight args={['#ffe8c8', '#6b5d4d', isMobileViewport ? 0.68 : 0.55]} />
      <directionalLight
        position={[245, 152, 170]}
        intensity={isMobileViewport ? 1.48 : 1.55}
        color="#FFE8C4"
        castShadow={!isMobileViewport}
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-near={20}
        shadow-camera-far={1500}
        shadow-camera-left={-440}
        shadow-camera-right={440}
        shadow-camera-top={440}
        shadow-camera-bottom={-440}
        shadow-bias={-0.0004}
        shadow-normalBias={0.04}
      />

      <Environment resolution={isMobileViewport ? 64 : 128} frames={1}>
        <Lightformer
          form="ring"
          intensity={1.1}
          color="#ffe9c4"
          position={[30, 22, 20]}
          scale={18}
          target={[0, 0, 0]}
        />
        <Lightformer
          form="rect"
          intensity={0.5}
          color="#f7e7cf"
          position={[0, 24, 0]}
          rotation={[Math.PI / 2, 0, 0]}
          scale={[60, 60, 1]}
        />
        <Lightformer
          form="rect"
          intensity={0.38}
          color="#c9a87c"
          position={[0, -12, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          scale={[60, 60, 1]}
        />
      </Environment>

      {!isMobileViewport && <BakeShadows />}

      <SurroundingLandscape
        sceneBounds={discovery.sceneBounds}
        sceneRoot={gltf.scene}
        plots={discovery.plots}
        isMobile={isMobileViewport}
      />

      <EstateDetails
        plots={effectivePlots}
        statusFilter={statusFilter}
        selectedPlotName={selectedPlotName}
        hoveredPlotName={hoveredPlotName}
        isMobile={isMobileViewport}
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
          accentHex="#e5be67"
        />
      )}

      <PlotCameraRig
        sceneBounds={discovery.sceneBounds}
        plots={effectivePlots}
        cameraCommand={cameraCommand}
        viewMode={viewMode}
      />

      <SelectedPlotBlurSync
        selectedPlot={selectedPlot}
        overlayRef={blurOverlayRef}
        disabled={isMobileViewport}
      />
      <HoverPlotPinPillSync
        hoveredPlot={hoveredPlot}
        selectedPlotName={selectedPlotName}
        pillRef={hoverPillRef}
        innerRef={hoverInnerRef}
        badgeRef={hoverBadgeRef}
        codeRef={hoverCodeRef}
        statusRef={hoverStatusRef}
      />
      <LandmarkPinsOverlaySync
        enabled={!selectedPlotName}
        pinRefs={landmarkPinRefs}
      />
    </>
  );
}

export const LandCanvas = memo(function LandCanvas(props: LandCanvasProps) {
  const [contextLost, setContextLost] = useState(false);
  const [isCompactDevice] = useState(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(pointer: coarse)').matches ||
        Math.min(window.innerWidth, window.innerHeight) < 640
      : false
  );
  const blurOverlayRef = useRef<HTMLDivElement>(null);
  const landmarkPinRefs = useRef<Array<HTMLDivElement | null>>([]);
  const hoverPillRef = useRef<HTMLDivElement>(null);
  const hoverInnerRef = useRef<HTMLDivElement>(null);
  const hoverBadgeRef = useRef<HTMLSpanElement>(null);
  const hoverCodeRef = useRef<HTMLSpanElement>(null);
  const hoverStatusRef = useRef<HTMLSpanElement>(null);

  return (
    <div className="relative h-full w-full touch-none">
      {contextLost && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#16120c]/90 p-6 text-center backdrop-blur-md">
          <div className="rounded-2xl border border-[#d4af64]/45 bg-[#18140f]/95 p-5 text-sm text-[#fbf7ee] shadow-2xl shadow-black/50">
            WebGL context was lost. Reload the page to restore the 3D scene.
          </div>
        </div>
      )}

      <SceneErrorBoundary>
        <Canvas
          dpr={isCompactDevice ? [1, 1.25] : [1, 1.5]}
          frameloop="demand"
          shadows={!isCompactDevice}
          gl={{
            antialias: true,
            powerPreference: 'high-performance',
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: 1.05,
          }}
          camera={{ fov: 48, near: 12, far: 3600, position: [291, 248, -15] }}
          onCreated={({ gl }) => {
            gl.outputColorSpace = THREE.SRGBColorSpace;
            gl.shadowMap.type = THREE.PCFSoftShadowMap;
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
              isMobileViewport={isCompactDevice}
              blurOverlayRef={blurOverlayRef}
              landmarkPinRefs={landmarkPinRefs}
              hoverPillRef={hoverPillRef}
              hoverInnerRef={hoverInnerRef}
              hoverBadgeRef={hoverBadgeRef}
              hoverCodeRef={hoverCodeRef}
              hoverStatusRef={hoverStatusRef}
              onSceneReady={props.onSceneReady}
            />
          </Suspense>
        </Canvas>
      </SceneErrorBoundary>

      {/* Zero-Re-Render 2D Landmark Pin Badges (replaces drei <Html> CSS3D portals) */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-[15] overflow-hidden">
        {LANDMARK_PINS.map((pin, idx) => {
          const isParent = Boolean(pin.isParent);
          return (
            <div
              key={pin.id}
              ref={(el) => {
                landmarkPinRefs.current[idx] = el;
              }}
              style={{ opacity: 0 }}
              className="pointer-events-none fixed left-0 top-0 select-none will-change-transform"
            >
              <div
                className={
                  isParent
                    ? 'flex items-center gap-1.5 whitespace-nowrap rounded-full border border-[#e5be67]/75 bg-[#18140f]/95 px-3 py-1 text-[11px] font-extrabold tracking-tight text-[#fbf7ee] shadow-xl shadow-black/40 sm:gap-2 sm:px-4 sm:py-1.5 sm:text-[13px]'
                    : 'flex items-center gap-1.5 whitespace-nowrap rounded-full border border-[#d4af64]/45 bg-[#18140f]/95 px-2.5 py-0.5 text-[10px] font-bold tracking-tight text-[#fbf7ee] shadow-lg shadow-black/35 sm:px-3 sm:py-1 sm:text-[11px]'
                }
              >
                {pin.id === 'gate' ? (
                  <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#d4af64] text-[#1a140c]">
                    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" className="h-2.5 w-2.5">
                      <path d="M2.5 13V6.5a5.5 5.5 0 0 1 11 0V13M6 13V9a2 2 0 0 1 4 0v4" />
                    </svg>
                  </span>
                ) : pin.id === 'mosque' ? (
                  <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#e5be67] text-[#1a140c]">
                    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" className="h-2.5 w-2.5">
                      <path d="M8 2.5C5.6 4.2 4.5 6 4.5 8h7c0-2-1.1-3.8-3.5-5.5ZM3 8v5h10V8M2 13h12" />
                    </svg>
                  </span>
                ) : pin.id === 'admin' ? (
                  <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#e5be67] text-[#1a140c]">
                    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" className="h-2.5 w-2.5">
                      <path d="M3 14V3.5A1.5 1.5 0 0 1 4.5 2h7A1.5 1.5 0 0 1 13 3.5V14M6 5.5h1M9 5.5h1M6 8.5h1M9 8.5h1M6.5 14v-3h3v3" />
                    </svg>
                  </span>
                ) : pin.id === 'village' ? (
                  <span
                    className={
                      isParent
                        ? 'flex h-5 w-5 items-center justify-center rounded-full bg-[#e5be67] text-[#1a140c]'
                        : 'flex h-4 w-4 items-center justify-center rounded-full bg-[#e5be67] text-[#1a140c]'
                    }
                  >
                    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" className={isParent ? 'h-3 w-3' : 'h-2.5 w-2.5'}>
                      <path d="M2 7.5 8 3l6 4.5M4 6.5V13h8V6.5M6.5 13v-3.5h3V13" />
                    </svg>
                  </span>
                ) : (
                  <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#78b343] text-[#161e0d]">
                    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" className="h-2.5 w-2.5">
                      <path d="M8 13.5V7.5M8 7.5c0-2.6 2-4.5 4.8-4.5 0 2.7-1.9 4.5-4.8 4.5Zm0 1.5c0-2.2-1.8-3.8-4.2-3.8 0 2.2 1.6 3.8 4.2 3.8Z" />
                    </svg>
                  </span>
                )}
                <span>{pin.label}</span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Single Styled Warm-Cream 3D Hover Pin Popup Pill */}
      <div
        ref={hoverPillRef}
        aria-hidden="true"
        style={{ opacity: 0 }}
        className="pointer-events-none fixed left-0 top-0 z-[19] transition-opacity duration-150 ease-out"
      >
        <div
          ref={hoverInnerRef}
          style={{ transform: 'scale(0.9)' }}
          className="relative inline-flex items-center gap-2 whitespace-nowrap rounded-full border border-[#d4af64]/45 bg-[#18140f]/95 px-3.5 py-1.5 text-xs font-bold tracking-tight text-[#fbf7ee] shadow-2xl shadow-black/45 transition-transform duration-150 ease-out sm:px-4 sm:py-2 sm:text-[13px] sm:backdrop-blur-xl"
        >
          <span
            ref={hoverBadgeRef}
            className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#245539] text-[#fbf8f2] shadow-sm"
          >
            <svg
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              className="h-3 w-3"
            >
              <path
                d="M8 14s4.5-3.8 4.5-7.2a4.5 4.5 0 1 0-9 0C3.5 10.2 8 14 8 14Z"
                strokeLinejoin="round"
              />
              <circle cx="8" cy="6.8" r="1.4" fill="currentColor" stroke="none" />
            </svg>
          </span>
          <span ref={hoverCodeRef} className="font-bold text-[#fbf7ee]" />
          <span className="h-3.5 w-px bg-[#d4af64]/35" />
          <span ref={hoverStatusRef} className="text-[11px] font-semibold text-[#e5be67] sm:text-xs" />
          <span className="pointer-events-none absolute -bottom-[5px] left-1/2 h-2.5 w-2.5 -translate-x-1/2 rotate-45 border-b border-r border-[#d4af64]/45 bg-[#18140f]/95" />
        </div>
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
        className={`pointer-events-none absolute inset-0 z-[5] hidden transition-opacity duration-300 md:block ${props.selectedPlotName ? 'opacity-100' : 'invisible opacity-0'
          }`}
      />
    </div>
  );
});
