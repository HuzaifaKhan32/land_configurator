import * as THREE from 'three';

/**
 * Mobile-first, 3-draw-call instanced signboard architecture for 48+ real estate plots.
 *
 * Key upgrades:
 * - Single `2048x768` CanvasTexture atlas (`8x6` grid, `256x128` per cell)
 * - Outer warm brownish-mustard wood frame (`#a87228`) with subtle horizontal plank seams
 * - Recessed dark walnut inner plaque (`#3b240d`) with crisp mustard border (`#d9a44a`, 4px)
 * - Massive ultra-bold cream digits (`900 84px Arial, sans-serif`, `#fff9ec`)
 * - Unlit `MeshBasicMaterial({ map, toneMapped: false })` patched via `onBeforeCompile`
 *   so sunlight and ACESFilmicToneMapping never wash out colors or digits
 * - Baked radial-gradient contact shadow planes at `Y = 0.02` (no real-time shadow maps)
 * - Single vertical walnut post (`BoxGeometry(0.18, 1.2, 0.18)`) grounded flush at `Y = 0`
 * - Enlarged board (`BoxGeometry(1.85, 0.95, 0.14)`) tilted `-0.45` toward aerial camera
 */

export interface OptimizedPlotSignInput {
  /** Unique plot identifier (e.g. meshName). */
  id: string;
  /** Short label rendered on the plaque (e.g. "1", "24", "48"). */
  label: string;
  /** World-space anchor at terrain surface [x, y, z]. */
  position: [number, number, number];
  /** Optional Y-axis yaw rotation in radians (default: Math.PI / 2). */
  yaw?: number;
  /** Optional metadata surfaced on the projected white task card. */
  displayTitle?: string;
  status?: string;
}

export interface OptimizedPlotSignsOptions {
  /** Atlas columns (default: 8). */
  columns?: number;
  /** Atlas rows (default: 6; grows automatically if plots.length > columns * rows). */
  rows?: number;
  /** Uniform world-space multiplier for the 1.85x0.95 sign + 0.18x1.2 post (default: 1). */
  markerScale?: number;
  /** Initial board X-axis tilt in radians (default: -0.45). */
  initialTiltX?: number;
  /** Maximum texture anisotropy, clamped to [1, 16] (default: 8). */
  maxAnisotropy?: number;
  /** Focus hide/show scale interpolation duration in seconds (default: 0.25). */
  focusDuration?: number;
  /** Initial dynamic board/text scale boost, clamped to [1, 1.55] (default: 1). */
  initialBoardScaleBoost?: number;
}

export interface OptimizedPlotSignsController {
  /** Root group containing exactly 3 InstancedMeshes: legs, boards, shadows. */
  group: THREE.Group;
  legsMesh: THREE.InstancedMesh;
  boardsMesh: THREE.InstancedMesh;
  shadowsMesh: THREE.InstancedMesh;
  /** Smoothly hides ONLY the plot at `index` and restores any previously focused plot. */
  focusPlot: (index: number) => void;
  /** Convenience wrapper to focus by plot `id` (clears focus if not found). */
  focusPlotById: (id: string | null | undefined) => void;
  /** Smoothly restores the currently focused plot back to scale 1. */
  clearFocus: () => void;
  /** Smoothly tilts all wooden boards on local X (e.g. -0.45 aerial ↔ -Math.PI/2 top-down). */
  setTiltX: (targetTiltX: number) => void;
  /** Smoothly rotates all wooden signboards around Y so they remain readable in 360° orbit. */
  setYaw: (targetYaw: number) => void;
  /** Dynamically boosts board/text scale (clamped to [1, 1.55]) for far zoom-out legibility. */
  setBoardScaleBoost: (multiplier: number) => void;
  /** Advances scale & tilt animations with zero heap allocations. Returns true if dirty/active. */
  update: (delta: number) => boolean;
  /** Returns `[boardsMesh]` for fast `THREE.Raycaster.intersectObjects(...)`. */
  getRaycasterTargets: () => THREE.Object3D[];
  /** Resolves `intersects[0].instanceId` back to its plot descriptor. */
  getPlotByInstanceId: (instanceId: number) => OptimizedPlotSignInput | null;
  /** Returns the currently focused instance index, or -1 if none. */
  getFocusedIndex: () => number;
  /** Copies the focused plot's world-space card anchor into `out` without allocating. */
  getFocusedAnchorWorld: (out: THREE.Vector3) => boolean;
  /** Disposes all GPU geometries, materials, and CanvasTextures. */
  dispose: () => void;
}

const DEFAULT_COLUMNS = 8;
const DEFAULT_ROWS = 8;
const CELL_WIDTH = 256; // 8 * 256 = 2048px
const CELL_HEIGHT = 128; // 8 * 128 = 1024px (strictly Power-of-Two)

const POST_WIDTH = 0.18;
const POST_HEIGHT = 1.2;
const BOARD_WIDTH = 1.85;
const BOARD_HEIGHT = 0.95;
const BOARD_DEPTH = 0.14;
const BOARD_MOUNT_Y = 1.28; // Clears post top (1.28 - 0.07 = 1.21 > 1.20) even at -PI/2
const SHADOW_SIZE = 1.15;
const SHADOW_Y = 0.06;

function createSeededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function easeOutCubic(t: number): number {
  const inv = 1 - t;
  return 1 - inv * inv * inv;
}

/**
 * Paints a razor-sharp, high-contrast plaque cell:
 *   - Outer frame: warm brownish-mustard (#a87228) with subtle horizontal plank seams & grain
 *   - Inner recessed plaque: dark walnut (#3b240d) with crisp mustard border (#d9a44a, lineWidth = 4)
 *   - Ultra-bold cream typography (`900 84px Arial, sans-serif`, `#fff9ec`) centered cleanly
 */
function paintHighContrastPlaqueCell(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  cellW: number,
  cellH: number,
  lines: string[],
  seed: number
): void {
  const rand = createSeededRandom(seed);

  // 1) Outer warm brownish-mustard wood frame (#a87228)
  ctx.fillStyle = '#a87228';
  ctx.fillRect(ox, oy, cellW, cellH);

  // Subtle horizontal wood grain fibers
  for (let y = 0; y < cellH; y += 3) {
    const shade = (rand() - 0.5) * 18;
    const r = Math.max(125, Math.min(205, Math.round(168 + shade)));
    const g = Math.max(82, Math.min(148, Math.round(114 + shade * 0.72)));
    const b = Math.max(22, Math.min(68, Math.round(40 + shade * 0.42)));
    ctx.fillStyle = `rgba(${r},${g},${b},0.32)`;
    ctx.fillRect(ox, oy + y, cellW, 2);
  }

  // Subtle horizontal plank seam lines
  const plankCount = 3;
  for (let p = 1; p < plankCount; p++) {
    const sy = Math.round(oy + (cellH / plankCount) * p);
    ctx.fillStyle = 'rgba(72,42,12,0.42)';
    ctx.fillRect(ox, sy, cellW, 1.5);
    ctx.fillStyle = 'rgba(232,188,108,0.22)';
    ctx.fillRect(ox, sy + 1.5, cellW, 1);
  }

  // 2) Inner recessed dark walnut plaque (#2b1807) + crisp mustard trim border (#d9a44a, 3.5px)
  const padX = Math.max(6, Math.round(cellW * 0.022));
  const padY = Math.max(6, Math.round(cellH * 0.045));
  const rx = ox + padX;
  const ry = oy + padY;
  const rw = cellW - padX * 2;
  const rh = cellH - padY * 2;

  ctx.fillStyle = '#2b1807';
  ctx.fillRect(rx, ry, rw, rh);

  // Very subtle inner depth gradient
  const innerGrad = ctx.createLinearGradient(rx, ry, rx, ry + rh);
  innerGrad.addColorStop(0, 'rgba(0,0,0,0.22)');
  innerGrad.addColorStop(0.25, 'rgba(0,0,0,0)');
  innerGrad.addColorStop(1, 'rgba(0,0,0,0.18)');
  ctx.fillStyle = innerGrad;
  ctx.fillRect(rx, ry, rw, rh);

  ctx.strokeStyle = '#d9a44a';
  ctx.lineWidth = 3.5;
  ctx.strokeRect(rx + 1.75, ry + 1.75, rw - 3.5, rh - 3.5);

  // 3) Massive ultra-bold crisp white typography (#FFFFFF) with dark outline
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#1c0e03';
  ctx.fillStyle = '#FFFFFF';

  const cx = ox + cellW * 0.5;
  const cy = oy + cellH * 0.5;

  if (lines.length === 1) {
    const label = lines[0];
    let fontSize = Math.round(cellH * (102 / 128));
    if (label.length >= 3) fontSize = Math.round(fontSize * 0.80);
    if (label.length >= 4) fontSize = Math.round(fontSize * 0.65);
    ctx.font = `900 ${fontSize}px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif`;
    ctx.lineWidth = Math.max(3, Math.round(fontSize * 0.065));
    ctx.strokeText(label, cx, cy + fontSize * 0.045);
    ctx.fillText(label, cx, cy + fontSize * 0.045);
  } else {
    const usableH = rh - 18;
    const usableW = rw - 20;
    let fontSize = Math.round((usableH / (lines.length + 0.16)) * 0.9);
    ctx.font = `900 ${fontSize}px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif`;
    let longest = 1;
    for (const l of lines) {
      longest = Math.max(longest, ctx.measureText(l).width);
    }
    if (longest > usableW) {
      fontSize = Math.floor(fontSize * (usableW / longest));
    }
    ctx.font = `900 ${fontSize}px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif`;
    ctx.lineWidth = Math.max(2.5, Math.round(fontSize * 0.06));
    const lineStep = fontSize * 1.08;
    const startY = cy - ((lines.length - 1) * lineStep) * 0.5 + fontSize * 0.045;
    for (let li = 0; li < lines.length; li++) {
      ctx.strokeText(lines[li], cx, startY + li * lineStep);
      ctx.fillText(lines[li], cx, startY + li * lineStep);
    }
  }
}

/**
 * Generates a single `2048x768` (`8x6` cell) high-contrast CanvasTexture atlas.
 */
function createSignboardAtlasTexture(
  plots: OptimizedPlotSignInput[],
  columns: number,
  rows: number,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const width = columns * CELL_WIDTH;
  const height = rows * CELL_HEIGHT;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#a87228';
  ctx.fillRect(0, 0, width, height);

  for (let i = 0; i < plots.length; i++) {
    const col = i % columns;
    const row = Math.floor(i / columns);
    paintHighContrastPlaqueCell(
      ctx,
      col * CELL_WIDTH,
      row * CELL_HEIGHT,
      CELL_WIDTH,
      CELL_HEIGHT,
      [plots[i].label],
      91377 + i * 7919
    );
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.anisotropy = Math.min(16, Math.max(1, maxAnisotropy));
  texture.generateMipmaps = true;
  texture.needsUpdate = true;

  return texture;
}

/**
 * Standalone high-contrast plaque texture builder so Agriculture Land posters
 * share the exact same `#a87228` / `#2b1807` / `#d9a44a` / `#FFFFFF` look.
 */
export function createHighContrastBoardTexture(
  lines: string[],
  width = 512,
  height = 256,
  maxAnisotropy = 8
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  paintHighContrastPlaqueCell(ctx, 0, 0, width, height, lines, 54217);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.anisotropy = Math.min(16, Math.max(1, maxAnisotropy));
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Generates a single 128x128 baked radial-gradient contact shadow texture
 * replacing expensive real-time shadow maps on mobile GPUs.
 */
export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const half = size * 0.5;
  const grad = ctx.createRadialGradient(half, half, 2, half, half, half);
  grad.addColorStop(0, 'rgba(24,15,6,0.46)');
  grad.addColorStop(0.38, 'rgba(24,15,6,0.28)');
  grad.addColorStop(0.72, 'rgba(24,15,6,0.09)');
  grad.addColorStop(1, 'rgba(24,15,6,0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds `BoxGeometry(width, height, depth)` with normalized single-cell UVs:
 *   - Front (+Z, verts 16..19) & Back (-Z, verts 20..23): inset slightly to avoid atlas
 *     bleeding across cells and keep 2-leg billboards readable from both sides in 360° orbit.
 *   - Side edges (verts 0..15): mapped into the outer brownish-mustard wood
 *     border (`#a87228`) so the whole board renders in 1 draw call.
 */
export function createRemappedBoardGeometry(
  width = BOARD_WIDTH,
  height = BOARD_HEIGHT,
  depth = BOARD_DEPTH
): THREE.BoxGeometry {
  const geo = new THREE.BoxGeometry(width, height, depth);
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute;

  for (let i = 0; i < uv.count; i++) {
    const u = uv.getX(i);
    const v = uv.getY(i);
    if (i >= 16 && i <= 23) {
      uv.setXY(i, 0.01 + u * 0.98, 0.02 + v * 0.96);
    } else {
      uv.setXY(i, 0.008 + u * 0.02, 0.1 + v * 0.8);
    }
  }
  uv.needsUpdate = true;
  return geo;
}

export function createOptimizedPlotSigns(
  plots: OptimizedPlotSignInput[],
  options: OptimizedPlotSignsOptions = {}
): OptimizedPlotSignsController {
  const count = plots.length;
  const columns = options.columns ?? DEFAULT_COLUMNS;
  const rows = Math.max(options.rows ?? DEFAULT_ROWS, Math.ceil(Math.max(1, count) / columns));
  const markerScale = options.markerScale ?? 1;
  const focusDuration = Math.max(0.05, options.focusDuration ?? 0.25);
  const maxAnisotropy = Math.min(16, Math.max(1, options.maxAnisotropy ?? 8));

  let currentTiltX = options.initialTiltX ?? -0.45;
  let targetTiltX = currentTiltX;
  let currentYaw = Math.PI / 2;
  let targetYaw = currentYaw;
  let useDynamicYaw = false;
  let boardScaleBoost = THREE.MathUtils.clamp(options.initialBoardScaleBoost ?? 1, 1, 1.55);

  const group = new THREE.Group();
  group.name = 'OptimizedPlotSigns';

  // 1) Shared low-poly geometries
  const legGeo = new THREE.BoxGeometry(POST_WIDTH, POST_HEIGHT, POST_WIDTH);
  legGeo.translate(0, POST_HEIGHT * 0.5, 0); // Grounded flush on terrain at Y = 0

  const boardGeo = createRemappedBoardGeometry(BOARD_WIDTH, BOARD_HEIGHT, BOARD_DEPTH);

  const shadowGeo = new THREE.PlaneGeometry(SHADOW_SIZE, SHADOW_SIZE);
  shadowGeo.rotateX(-Math.PI / 2);

  // Per-instance UV offset attribute pointing into the 8x6 CanvasTexture atlas
  const uvOffsets = new Float32Array(Math.max(1, count) * 2);
  for (let i = 0; i < count; i++) {
    const col = i % columns;
    const row = Math.floor(i / columns);
    uvOffsets[i * 2] = col / columns;
    // CanvasTextures have flipY = true, so row 0 is at the top of UV space
    uvOffsets[i * 2 + 1] = (rows - 1 - row) / rows;
  }
  boardGeo.setAttribute('aUvOffset', new THREE.InstancedBufferAttribute(uvOffsets, 2));

  // 2) Single 2048x768 atlas texture + single radial contact shadow texture
  const atlasTexture = createSignboardAtlasTexture(plots, columns, rows, maxAnisotropy);
  const shadowTexture = createContactShadowTexture();

  // 3) Darker walnut leg + UNLIT sharp plaque board (toneMapped: false prevents wash-out)
  const legMat = new THREE.MeshLambertMaterial({
    color: '#6e471c',
  });

  const cellSizeUniform = { value: new THREE.Vector2(1 / columns, 1 / rows) };
  const boardMat = new THREE.MeshBasicMaterial({
    map: atlasTexture,
    toneMapped: false,
  });
  boardMat.customProgramCacheKey = () => `optimized-plot-sign-basic-atlas-${columns}x${rows}-v1`;
  boardMat.onBeforeCompile = (shader) => {
    shader.uniforms.uAtlasCellSize = cellSizeUniform;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <uv_pars_vertex>',
        `#include <uv_pars_vertex>
attribute vec2 aUvOffset;
uniform vec2 uAtlasCellSize;`
      )
      .replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
#ifdef USE_MAP
  vMapUv = vMapUv * uAtlasCellSize + aUvOffset;
#endif`
      );
  };

  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTexture,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  // 4) Exactly 3 InstancedMesh draw calls for all 48+ plot markers
  const instanceCount = Math.max(1, count);
  const legsMesh = new THREE.InstancedMesh(legGeo, legMat, instanceCount);
  legsMesh.name = 'PlotSignLegs';
  legsMesh.count = count;
  legsMesh.castShadow = false;
  legsMesh.receiveShadow = false;
  legsMesh.frustumCulled = false;

  const boardsMesh = new THREE.InstancedMesh(boardGeo, boardMat, instanceCount);
  boardsMesh.name = 'PlotSignBoards';
  boardsMesh.count = count;
  boardsMesh.castShadow = false;
  boardsMesh.receiveShadow = false;
  boardsMesh.frustumCulled = false;

  const shadowsMesh = new THREE.InstancedMesh(shadowGeo, shadowMat, instanceCount);
  shadowsMesh.name = 'PlotSignShadows';
  shadowsMesh.count = count;
  shadowsMesh.castShadow = false;
  shadowsMesh.receiveShadow = false;
  shadowsMesh.frustumCulled = false;
  shadowsMesh.renderOrder = 2;

  group.add(shadowsMesh, legsMesh, boardsMesh);

  // Per-instance animation state (flat typed arrays => zero GC allocations in update())
  const scales = new Float32Array(count);
  const startScales = new Float32Array(count);
  const targetScales = new Float32Array(count);
  const animProgress = new Float32Array(count);
  const animatingIndices: number[] = [];

  const idToIndex = new Map<string, number>();
  const dummy = new THREE.Object3D();
  dummy.rotation.order = 'YXZ';

  let focusedIndex = -1;

  const writeInstanceMatrices = (i: number) => {
    const p = plots[i];
    const px = p.position[0];
    const py = p.position[1];
    const pz = p.position[2];

    const s = scales[i] * markerScale;
    const yaw = useDynamicYaw ? currentYaw : (p.yaw ?? Math.PI / 2);

    dummy.position.set(px, py, pz);
    dummy.rotation.set(0, yaw, 0);
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    legsMesh.setMatrixAt(i, dummy.matrix);

    const bScale = s * boardScaleBoost;
    dummy.position.set(
      px,
      py + BOARD_MOUNT_Y * s + (boardScaleBoost - 1) * BOARD_DEPTH * 0.6 * s,
      pz
    );
    dummy.rotation.set(currentTiltX, yaw, 0);
    dummy.scale.set(bScale, bScale, bScale);
    dummy.updateMatrix();
    boardsMesh.setMatrixAt(i, dummy.matrix);

    dummy.position.set(px, py + SHADOW_Y, pz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    shadowsMesh.setMatrixAt(i, dummy.matrix);
  };

  for (let i = 0; i < count; i++) {
    scales[i] = 1;
    startScales[i] = 1;
    targetScales[i] = 1;
    animProgress[i] = 1;
    idToIndex.set(plots[i].id, i);
    writeInstanceMatrices(i);
  }
  legsMesh.instanceMatrix.needsUpdate = true;
  boardsMesh.instanceMatrix.needsUpdate = true;
  shadowsMesh.instanceMatrix.needsUpdate = true;

  const startScaleAnim = (idx: number, nextTarget: number) => {
    if (idx < 0 || idx >= count) return;
    if (Math.abs(targetScales[idx] - nextTarget) < 0.001) return;
    startScales[idx] = scales[idx];
    targetScales[idx] = nextTarget;
    animProgress[idx] = 0;
    if (!animatingIndices.includes(idx)) {
      animatingIndices.push(idx);
    }
  };

  const focusPlot = (index: number) => {
    if (index === focusedIndex) return;
    if (focusedIndex !== -1) {
      startScaleAnim(focusedIndex, 1);
    }
    if (index >= 0 && index < count) {
      focusedIndex = index;
      startScaleAnim(index, 0);
    } else {
      focusedIndex = -1;
    }
  };

  const focusPlotById = (id: string | null | undefined) => {
    if (!id) {
      focusPlot(-1);
      return;
    }
    const idx = idToIndex.get(id);
    focusPlot(idx !== undefined ? idx : -1);
  };

  const clearFocus = () => {
    focusPlot(-1);
  };

  const setTiltX = (nextTiltX: number) => {
    targetTiltX = nextTiltX;
  };

  const setYaw = (nextYaw: number) => {
    useDynamicYaw = true;
    targetYaw = nextYaw;
  };

  const setBoardScaleBoost = (multiplier: number) => {
    const clamped = THREE.MathUtils.clamp(multiplier, 1, 1.55);
    if (Math.abs(clamped - boardScaleBoost) <= 0.015) return;
    boardScaleBoost = clamped;
    for (let i = 0; i < count; i++) {
      const p = plots[i];
      const s = scales[i] * markerScale;
      const bScale = s * boardScaleBoost;
      const yaw = useDynamicYaw ? currentYaw : (p.yaw ?? Math.PI / 2);
      dummy.position.set(
        p.position[0],
        p.position[1] + BOARD_MOUNT_Y * s + (boardScaleBoost - 1) * BOARD_DEPTH * 0.6 * s,
        p.position[2]
      );
      dummy.rotation.set(currentTiltX, yaw, 0);
      dummy.scale.set(bScale, bScale, bScale);
      dummy.updateMatrix();
      boardsMesh.setMatrixAt(i, dummy.matrix);
    }
    boardsMesh.instanceMatrix.needsUpdate = true;
  };

  const update = (delta: number): boolean => {
    const dt = Math.min(Math.max(delta, 0), 0.05);
    let dirty = false;

    const tiltDiff = targetTiltX - currentTiltX;
    let tiltChanged = false;
    if (Math.abs(tiltDiff) > 0.001) {
      const alpha = 1 - Math.exp(-9 * dt);
      const next = currentTiltX + tiltDiff * alpha;
      currentTiltX = Math.abs(targetTiltX - next) <= 0.002 ? targetTiltX : next;
      tiltChanged = true;
      dirty = true;
    }

    let yawChanged = false;
    if (useDynamicYaw) {
      const yawDiff = Math.atan2(
        Math.sin(targetYaw - currentYaw),
        Math.cos(targetYaw - currentYaw)
      );
      if (Math.abs(yawDiff) > 0.002) {
        const yawAlpha = 1 - Math.exp(-10 * dt);
        currentYaw += yawDiff * yawAlpha;
        if (Math.abs(Math.atan2(Math.sin(targetYaw - currentYaw), Math.cos(targetYaw - currentYaw))) <= 0.003) {
          currentYaw = targetYaw;
        }
        yawChanged = true;
        dirty = true;
      }
    }

    if (tiltChanged || yawChanged) {
      for (let i = 0; i < count; i++) {
        const p = plots[i];
        const s = scales[i] * markerScale;
        const bScale = s * boardScaleBoost;
        const yaw = useDynamicYaw ? currentYaw : (p.yaw ?? Math.PI / 2);

        if (yawChanged) {
          dummy.position.set(p.position[0], p.position[1], p.position[2]);
          dummy.rotation.set(0, yaw, 0);
          dummy.scale.set(s, s, s);
          dummy.updateMatrix();
          legsMesh.setMatrixAt(i, dummy.matrix);
        }

        dummy.position.set(
          p.position[0],
          p.position[1] + BOARD_MOUNT_Y * s + (boardScaleBoost - 1) * BOARD_DEPTH * 0.6 * s,
          p.position[2]
        );
        dummy.rotation.set(currentTiltX, yaw, 0);
        dummy.scale.set(bScale, bScale, bScale);
        dummy.updateMatrix();
        boardsMesh.setMatrixAt(i, dummy.matrix);
      }
      if (yawChanged) {
        legsMesh.instanceMatrix.needsUpdate = true;
      }
      boardsMesh.instanceMatrix.needsUpdate = true;
    }

    if (animatingIndices.length > 0) {
      let scaleDirty = false;
      for (let k = animatingIndices.length - 1; k >= 0; k--) {
        const idx = animatingIndices[k];
        const nextP = Math.min(1, animProgress[idx] + dt / focusDuration);
        animProgress[idx] = nextP;
        const eased = easeOutCubic(nextP);
        scales[idx] = startScales[idx] + (targetScales[idx] - startScales[idx]) * eased;
        writeInstanceMatrices(idx);
        scaleDirty = true;
        if (nextP >= 1) {
          scales[idx] = targetScales[idx];
          writeInstanceMatrices(idx);
          animatingIndices.splice(k, 1);
        }
      }
      if (scaleDirty) {
        legsMesh.instanceMatrix.needsUpdate = true;
        boardsMesh.instanceMatrix.needsUpdate = true;
        shadowsMesh.instanceMatrix.needsUpdate = true;
        dirty = true;
      }
    }

    const yawStillMoving =
      useDynamicYaw &&
      Math.abs(Math.atan2(Math.sin(targetYaw - currentYaw), Math.cos(targetYaw - currentYaw))) > 0.002;
    return dirty || animatingIndices.length > 0 || Math.abs(targetTiltX - currentTiltX) > 0.001 || yawStillMoving;
  };

  const getRaycasterTargets = (): THREE.Object3D[] => [boardsMesh];

  const getPlotByInstanceId = (instanceId: number): OptimizedPlotSignInput | null => {
    if (instanceId < 0 || instanceId >= count) return null;
    return plots[instanceId];
  };

  const getFocusedIndex = (): number => focusedIndex;

  const getFocusedAnchorWorld = (out: THREE.Vector3): boolean => {
    if (focusedIndex < 0 || focusedIndex >= count) return false;
    const p = plots[focusedIndex];
    out.set(p.position[0], p.position[1] + BOARD_MOUNT_Y * markerScale * 0.45, p.position[2]);
    return true;
  };

  const dispose = () => {
    legGeo.dispose();
    boardGeo.dispose();
    shadowGeo.dispose();
    legMat.dispose();
    boardMat.dispose();
    shadowMat.dispose();
    atlasTexture.dispose();
    shadowTexture.dispose();
  };

  return {
    group,
    legsMesh,
    boardsMesh,
    shadowsMesh,
    focusPlot,
    focusPlotById,
    clearFocus,
    setTiltX,
    setYaw,
    setBoardScaleBoost,
    update,
    getRaycasterTargets,
    getPlotByInstanceId,
    getFocusedIndex,
    getFocusedAnchorWorld,
    dispose,
  };
}
