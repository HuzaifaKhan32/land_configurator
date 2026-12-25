import * as THREE from 'three';

export interface LabelQuadSpec {
  text: string;
  position: [number, number, number];
  yaw: number;
  fontSize: number;
  style: 'plot' | 'plot-blitz' | 'road';
  alpha?: number;
}

export interface LabelAtlasResult {
  texture: THREE.CanvasTexture;
  plotGeo: THREE.BufferGeometry;
  roadGeo: THREE.BufferGeometry;
  material: THREE.ShaderMaterial;
  updatePlotAlphas: (alphas: number[]) => void;
}

const ATLAS_COLS = 4;
const ATLAS_ROWS = 16;
const CELL_W = 256;
const CELL_H = 64;
const ATLAS_W = ATLAS_COLS * CELL_W; // 1024
const ATLAS_H = ATLAS_ROWS * CELL_H; // 1024
const BASE_FONT_PX = 36;
const MAX_TEXT_W = 232;

const VERTEX_SHADER = /* glsl */ `
  attribute float aAlpha;
  varying vec2 vUv;
  varying float vAlpha;

  void main() {
    vUv = uv;
    vAlpha = aAlpha;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uAtlas;
  varying vec2 vUv;
  varying float vAlpha;

  void main() {
    vec4 tex = texture2D(uAtlas, vUv);
    float a = tex.a * vAlpha;
    if (a < 0.02) discard;
    gl_FragColor = vec4(tex.rgb, a);
  }
`;

function buildMergedLabelGeometry(
  specs: LabelQuadSpec[],
  slotMap: Map<string, number>
): THREE.BufferGeometry {
  const count = specs.length;
  const positions = new Float32Array(count * 6 * 3);
  const uvs = new Float32Array(count * 6 * 2);
  const alphas = new Float32Array(count * 6);

  const padU = 1.5 / CELL_W;
  const padV = 1.5 / CELL_H;

  let pOff = 0;
  let uOff = 0;
  let aOff = 0;

  for (const spec of specs) {
    const key = `${spec.style}:${spec.text}`;
    const slot = slotMap.get(key) ?? 0;
    const col = slot % ATLAS_COLS;
    const row = Math.floor(slot / ATLAS_COLS);

    const u0 = (col + padU) / ATLAS_COLS;
    const u1 = (col + 1 - padU) / ATLAS_COLS;
    const vTop = 1 - (row + padV) / ATLAS_ROWS;
    const vBot = 1 - (row + 1 - padV) / ATLAS_ROWS;

    const quadH = spec.fontSize * (CELL_H / BASE_FONT_PX);
    const quadW = quadH * (CELL_W / CELL_H);
    const hw = quadW * 0.5;
    const hh = quadH * 0.5;

    const [cx, cy, cz] = spec.position;
    const cosY = Math.cos(spec.yaw);
    const sinY = Math.sin(spec.yaw);

    // Matches Three.js Euler rotation={[-Math.PI / 2, 0, yaw]}:
    // wx = cx + (lx * cosY - ly * sinY), wy = cy, wz = cz - (lx * sinY + ly * cosY)
    const tx = (lx: number, ly: number) => cx + (lx * cosY - ly * sinY);
    const tz = (lx: number, ly: number) => cz - (lx * sinY + ly * cosY);

    // Local corners: BL(-hw,-hh), BR(hw,-hh), TR(hw,hh), TL(-hw,hh)
    const blx = tx(-hw, -hh);
    const blz = tz(-hw, -hh);
    const brx = tx(hw, -hh);
    const brz = tz(hw, -hh);
    const trx = tx(hw, hh);
    const trz = tz(hw, hh);
    const tlx = tx(-hw, hh);
    const tlz = tz(-hw, hh);

    // Triangle 1: BL, BR, TR
    positions[pOff++] = blx; positions[pOff++] = cy; positions[pOff++] = blz;
    positions[pOff++] = brx; positions[pOff++] = cy; positions[pOff++] = brz;
    positions[pOff++] = trx; positions[pOff++] = cy; positions[pOff++] = trz;
    // Triangle 2: BL, TR, TL
    positions[pOff++] = blx; positions[pOff++] = cy; positions[pOff++] = blz;
    positions[pOff++] = trx; positions[pOff++] = cy; positions[pOff++] = trz;
    positions[pOff++] = tlx; positions[pOff++] = cy; positions[pOff++] = tlz;

    uvs[uOff++] = u0; uvs[uOff++] = vBot;
    uvs[uOff++] = u1; uvs[uOff++] = vBot;
    uvs[uOff++] = u1; uvs[uOff++] = vTop;

    uvs[uOff++] = u0; uvs[uOff++] = vBot;
    uvs[uOff++] = u1; uvs[uOff++] = vTop;
    uvs[uOff++] = u0; uvs[uOff++] = vTop;

    const alpha = spec.alpha ?? 0.96;
    alphas[aOff++] = alpha;
    alphas[aOff++] = alpha;
    alphas[aOff++] = alpha;
    alphas[aOff++] = alpha;
    alphas[aOff++] = alpha;
    alphas[aOff++] = alpha;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Renders all plot, Sarena City, and road labels into a single 1024x1024
 * CanvasTexture (4x16 slots) and 2 merged BufferGeometries — replacing 64
 * Troika SDF draw calls & CDN font fetches with 2 ultra-fast GPU draws.
 */
export function buildLabelAtlas(
  plotLabels: LabelQuadSpec[],
  roadLabels: LabelQuadSpec[],
  maxAnisotropy = 4
): LabelAtlasResult {
  const slotMap = new Map<string, number>();
  const uniqueEntries: Array<{ style: 'plot' | 'plot-blitz' | 'road'; text: string; slot: number }> = [];

  for (const spec of [...plotLabels, ...roadLabels]) {
    const key = `${spec.style}:${spec.text}`;
    if (slotMap.has(key)) continue;
    const slot = uniqueEntries.length;
    if (slot >= ATLAS_COLS * ATLAS_ROWS) break;
    slotMap.set(key, slot);
    uniqueEntries.push({ style: spec.style, text: spec.text, slot });
  }

  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_W;
  canvas.height = ATLAS_H;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, ATLAS_W, ATLAS_H);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;

  for (const entry of uniqueEntries) {
    const col = entry.slot % ATLAS_COLS;
    const row = Math.floor(entry.slot / ATLAS_COLS);
    const cx = col * CELL_W + CELL_W * 0.5;
    const cy = row * CELL_H + CELL_H * 0.5 + 1;

    ctx.font = `700 ${BASE_FONT_PX}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
    const measured = ctx.measureText(entry.text).width;
    if (measured > MAX_TEXT_W) {
      const scaledPx = Math.max(16, Math.floor((BASE_FONT_PX * MAX_TEXT_W) / measured));
      ctx.font = `700 ${scaledPx}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
    }

    if (entry.style === 'plot-blitz') {
      const cyBlitz = row * CELL_H + CELL_H * 0.5 - 1.5;
      ctx.save();
      ctx.beginPath();
      ctx.rect(col * CELL_W, row * CELL_H, CELL_W, CELL_H);
      ctx.clip();

      const scaledPx =
        measured > MAX_TEXT_W
          ? Math.max(16, Math.floor((BASE_FONT_PX * MAX_TEXT_W) / measured))
          : BASE_FONT_PX;
      ctx.font = `800 ${scaledPx}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;

      // Soft 3D ambient shadow backdrop
      ctx.shadowColor = 'rgba(0, 0, 0, 0.78)';
      ctx.shadowBlur = 7;
      ctx.shadowOffsetX = 3;
      ctx.shadowOffsetY = 5;
      ctx.strokeStyle = '#050505';
      ctx.lineWidth = 9;
      ctx.strokeText(entry.text, cx + 3.5, cyBlitz + 4.5);

      ctx.shadowColor = 'transparent';
      ctx.shadowBlur = 0;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 0;

      // Stepped 3D extrusion wall
      const extrudeColors = ['#0b0a09', '#171514', '#262321', '#171514'];
      for (let step = 4; step >= 1; step--) {
        ctx.strokeStyle = extrudeColors[step - 1];
        ctx.lineWidth = 8.5;
        ctx.strokeText(entry.text, cx + step * 0.8, cyBlitz + step * 1.0);
      }

      // Crisp black border & bright white sheen fill
      ctx.strokeStyle = '#050505';
      ctx.lineWidth = 8.0;
      ctx.strokeText(entry.text, cx, cyBlitz);

      const faceGrad = ctx.createLinearGradient(cx, cyBlitz - 18, cx, cyBlitz + 18);
      faceGrad.addColorStop(0, '#ffffff');
      faceGrad.addColorStop(1, '#eef2f6');
      ctx.fillStyle = faceGrad;
      ctx.fillText(entry.text, cx, cyBlitz);

      ctx.restore();
      continue;
    }

    if (entry.style === 'plot') {
      ctx.strokeStyle = '#faf7f0';
      ctx.fillStyle = '#1c1917';
    } else {
      ctx.strokeStyle = '#1a1e24';
      ctx.fillStyle = '#faf3e0';
    }
    ctx.lineWidth = 6.5;
    ctx.strokeText(entry.text, cx, cy);
    ctx.fillText(entry.text, cx, cy);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.flipY = true;
  texture.anisotropy = Math.min(Math.max(1, maxAnisotropy), 8);
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;

  const plotGeo = buildMergedLabelGeometry(plotLabels, slotMap);
  const roadGeo = buildMergedLabelGeometry(roadLabels, slotMap);

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uAtlas: { value: texture },
    },
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });

  const updatePlotAlphas = (alphas: number[]) => {
    const attr = plotGeo.getAttribute('aAlpha') as THREE.BufferAttribute | undefined;
    if (!attr) return;
    const arr = attr.array as Float32Array;
    const len = Math.min(alphas.length, Math.floor(arr.length / 6));
    let changed = false;
    for (let i = 0; i < len; i++) {
      const a = alphas[i];
      const base = i * 6;
      if (arr[base] !== a) {
        arr[base] = a;
        arr[base + 1] = a;
        arr[base + 2] = a;
        arr[base + 3] = a;
        arr[base + 4] = a;
        arr[base + 5] = a;
        changed = true;
      }
    }
    if (changed) {
      attr.needsUpdate = true;
    }
  };

  return { texture, plotGeo, roadGeo, material, updatePlotAlphas };
}
