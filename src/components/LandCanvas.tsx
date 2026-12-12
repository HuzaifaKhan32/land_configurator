'use client';

import React, {
  Component,
  Suspense,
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
  PerformanceMonitor,
  useGLTF,
  useProgress,
} from '@react-three/drei';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { Loader2 } from 'lucide-react';
import * as THREE from 'three';
import { EstateDetails } from '@/components/EstateDetails';
import { PlotCameraRig } from '@/components/PlotCameraRig';
import { SurroundingLandscape } from '@/components/SurroundingLandscape';
import { MODEL_URL, normalizeMeshKey } from '@/data/plots';
import {
  discoverScenePlots,
  resolveLogicalMeshName,
  type SceneDiscoveryResult,
} from '@/lib/plotDiscovery';
import { applyWorldPlanarXZUVs, createAsphaltRoadMaterial } from '@/lib/roadMaterial';
import { createMudStonePbrTextures } from '@/lib/plotSoilMaterial';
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

function LoadingOverlay() {
  const { active, progress } = useProgress();
  if (!active && progress >= 100) return null;

  return (
    <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#ede6d8]/85 backdrop-blur-md">
      <div className="flex flex-col items-center rounded-2xl border border-[#c9bda8]/80 bg-[#f6f1e7]/95 px-7 py-5 shadow-glass">
        <Loader2 className="h-7 w-7 animate-spin text-[#245539]" />
        <p className="mt-3 text-sm font-semibold text-[#262019]">
          Loading Al Jannat Farmhouse Discovery
        </p>
        <div className="mt-2.5 h-1.5 w-48 overflow-hidden rounded-full bg-[#dfd5c3]">
          <div
            className="h-full rounded-full bg-[#245539] transition-all duration-200"
            style={{ width: `${Math.max(8, Math.round(progress))}%` }}
          />
        </div>
        <span className="mt-1.5 font-mono text-[11px] text-[#6d6152]">
          {Math.round(progress)}%
        </span>
      </div>
    </div>
  );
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
  cameraCommand: CameraCommand;
  onSceneDiscovered: LandCanvasProps['onSceneDiscovered'];
  onHoverPlot: (meshName: string | null) => void;
  onSelectPlot: (meshName: string) => void;
  onDragStateChange: (isDragging: boolean) => void;
}

function LandSceneContent({
  selectedPlotName,
  hoveredPlotName,
  statusFilter,
  blurOverlayRef,
  cameraCommand,
  onSceneDiscovered,
  onHoverPlot,
  onSelectPlot,
  onDragStateChange,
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

    const roadAsphalt = createAsphaltRoadMaterial(1, 1);
    const roadCurbMat = new THREE.MeshStandardMaterial({
      color: '#cfc6b6',
      roughness: 0.84,
      metalness: 0.02,
      flatShading: true,
    });
    const plotSoilPbr = createMudStonePbrTextures();

    gltf.scene.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      obj.castShadow = true;
      obj.receiveShadow = true;

      if (discovery.meshToPlotName.has(obj.uuid)) {
        obj.castShadow = false;
        return;
      }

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
        applyWorldPlanarXZUVs(mesh, 16, true);
        const cloned = Array.isArray(mesh.material)
          ? mesh.material.map((m) => m.clone())
          : mesh.material.clone();

        const clonedMats = Array.isArray(cloned) ? cloned : [cloned];
        for (const m of clonedMats) {
          if (
            m instanceof THREE.MeshStandardMaterial ||
            m instanceof THREE.MeshPhysicalMaterial
          ) {
            m.map = plotSoilPbr.map;
            m.bumpMap = plotSoilPbr.bumpMap;
            m.bumpScale = 0.38;
            m.roughnessMap = plotSoilPbr.roughnessMap;
            m.metalness = 0.02;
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
      for (const cloned of clones.values()) {
        if (Array.isArray(cloned)) {
          cloned.forEach((m) => m.dispose());
        } else {
          cloned.dispose();
        }
      }
      roadAsphalt.material.dispose();
      roadAsphalt.texture.dispose();
      roadCurbMat.dispose();
      plotSoilPbr.dispose();
      originals.clear();
      clones.clear();
      nonPlotOriginals.clear();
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

          mat.polygonOffset = true;
          mat.polygonOffsetFactor = -1;
          mat.polygonOffsetUnits = -1;
          mat.needsUpdate = true;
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

  const shadowSpan =
    Math.max(discovery.sceneBounds.size[0], discovery.sceneBounds.size[2], 120) * 0.72;

  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      gl.shadowMap.needsUpdate = true;
      invalidate();
    });
    return () => cancelAnimationFrame(raf);
  }, [discovery, gl, invalidate]);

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
    </>
  );
}

export function LandCanvas(
  props: LandCanvasProps & { onDragStateChange: (isDragging: boolean) => void }
) {
  const [contextLost, setContextLost] = useState(false);
  const [dpr, setDpr] = useState<number | [number, number]>([1, 1.5]);
  const blurOverlayRef = useRef<HTMLDivElement>(null);

  return (
    <div className="relative h-full w-full">
      <LoadingOverlay />

      {contextLost && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#ede6d8]/90 p-6 text-center backdrop-blur-md">
          <div className="rounded-2xl border border-[#c9bda8] bg-[#f6f1e7] p-5 text-sm text-[#262019] shadow-glass">
            WebGL context was lost. Reload the page to restore the 3D scene.
          </div>
        </div>
      )}

      <SceneErrorBoundary>
        <Canvas
          dpr={dpr}
          frameloop="demand"
          shadows
          gl={{
            antialias: true,
            powerPreference: 'high-performance',
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: 1.04,
          }}
          camera={{ fov: 48, near: 1, far: 6500, position: [370, 344, 19] }}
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
          <PerformanceMonitor
            onDecline={() => setDpr(1)}
            onIncline={() => setDpr([1, 1.5])}
          />
          <Suspense fallback={<SceneSuspenseFallback />}>
            <LandSceneContent {...props} blurOverlayRef={blurOverlayRef} />
          </Suspense>
        </Canvas>
      </SceneErrorBoundary>

      {/* Soft wide feathered radial lens blur around the focused plot */}
      <div
        ref={blurOverlayRef}
        aria-hidden="true"
        style={{
          backdropFilter: 'blur(3.5px) brightness(0.95) saturate(0.94)',
          WebkitBackdropFilter: 'blur(3.5px) brightness(0.95) saturate(0.94)',
          backgroundColor: 'rgba(28, 23, 17, 0.07)',
        }}
        className={`pointer-events-none absolute inset-0 z-[5] transition-opacity duration-300 ${
          props.selectedPlotName ? 'opacity-100' : 'opacity-0'
        }`}
      />
    </div>
  );
}
