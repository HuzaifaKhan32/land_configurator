import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export interface SceneAnimUniforms {
  uTime: { value: number };
  uSunDir: { value: THREE.Vector3 };
}

function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function mergeCleanKeepUv(parts: THREE.BufferGeometry[], groundToZero = true): THREE.BufferGeometry {
  const prepared = parts.map((geo) => {
    const nonIndexed = geo.index ? geo.toNonIndexed() : geo.clone();
    if (!nonIndexed.getAttribute('normal')) {
      nonIndexed.computeVertexNormals();
    }
    if (!nonIndexed.getAttribute('uv')) {
      const count = nonIndexed.getAttribute('position').count;
      nonIndexed.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    geo.dispose();
    return nonIndexed;
  });
  const merged = mergeGeometries(prepared, false);
  for (const g of prepared) g.dispose();
  if (!merged) {
    throw new Error('[alphaFoliage] Failed to merge UV geometries');
  }
  merged.computeBoundingBox();
  if (groundToZero && merged.boundingBox && Math.abs(merged.boundingBox.min.y) > 1e-5) {
    merged.translate(0, -merged.boundingBox.min.y, 0);
  }
  merged.computeVertexNormals();
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

function mergeColoredKeepUv(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const prepared = parts.map((geo) => {
    const nonIndexed = geo.index ? geo.toNonIndexed() : geo.clone();
    if (!nonIndexed.getAttribute('normal')) {
      nonIndexed.computeVertexNormals();
    }
    if (!nonIndexed.getAttribute('color')) {
      const count = nonIndexed.getAttribute('position').count;
      const white = new Float32Array(count * 3).fill(1);
      nonIndexed.setAttribute('color', new THREE.BufferAttribute(white, 3));
    }
    nonIndexed.deleteAttribute('uv');
    geo.dispose();
    return nonIndexed;
  });
  const merged = mergeGeometries(prepared, false);
  for (const g of prepared) g.dispose();
  if (!merged) {
    throw new Error('[alphaFoliage] Failed to merge colored geometries');
  }
  merged.computeBoundingBox();
  if (merged.boundingBox && Math.abs(merged.boundingBox.min.y) > 1e-5) {
    merged.translate(0, -merged.boundingBox.min.y, 0);
  }
  merged.computeVertexNormals();
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Step 3: Procedural 512x512 alpha-cut pine/cedar branch texture with fanning
 * individual needles so every branch reads crisply up close and at mid-range.
 */
export function createPineNeedleCardTexture(maxAnisotropy: number, isMobile = false): THREE.CanvasTexture {
  const size = 512;
  const outSize = isMobile ? 256 : size;
  const canvas = document.createElement('canvas');
  canvas.width = outSize;
  canvas.height = outSize;
  const ctx = canvas.getContext('2d')!;
  if (isMobile) ctx.scale(0.5, 0.5);
  ctx.clearRect(0, 0, size, size);

  const rng = createRng(40193);

  const drawNeedleCluster = (
    cx: number,
    cy: number,
    baseAngle: number,
    len: number,
    spread: number,
    count: number,
    toneShift: number
  ) => {
    for (let i = 0; i < count; i++) {
      const t = i / Math.max(1, count - 1) - 0.5;
      const ang = baseAngle + t * spread + (rng() - 0.5) * 0.16;
      const nLen = len * (0.68 + rng() * 0.44);
      const ex = cx + Math.cos(ang) * nLen;
      const ey = cy + Math.sin(ang) * nLen;

      const shade = Math.max(0, Math.min(1, 0.35 + toneShift * 0.4 + rng() * 0.35));
      const r = Math.round(44 + shade * 54);
      const g = Math.round(68 + shade * 70);
      const b = Math.round(32 + shade * 30);

      ctx.strokeStyle = `rgb(${r},${g},${b})`;
      ctx.lineWidth = 4.2 + rng() * 2.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(ex, ey);
      ctx.stroke();
    }
  };

  // Central woody stem running bottom to top
  ctx.strokeStyle = 'rgb(88, 66, 44)';
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(size * 0.5, size * 0.96);
  ctx.quadraticCurveTo(size * 0.48, size * 0.54, size * 0.5, size * 0.16);
  ctx.stroke();

  // Secondary twigs + dense needle fans
  const twigs: Array<{ yFrac: number; side: number; len: number; tilt: number }> = [
    { yFrac: 0.80, side: -1, len: 140, tilt: -0.42 },
    { yFrac: 0.78, side: 1, len: 145, tilt: -0.38 },
    { yFrac: 0.64, side: -1, len: 158, tilt: -0.50 },
    { yFrac: 0.62, side: 1, len: 152, tilt: -0.46 },
    { yFrac: 0.48, side: -1, len: 132, tilt: -0.58 },
    { yFrac: 0.46, side: 1, len: 136, tilt: -0.56 },
    { yFrac: 0.33, side: -1, len: 102, tilt: -0.68 },
    { yFrac: 0.31, side: 1, len: 106, tilt: -0.65 },
  ];

  for (const tw of twigs) {
    const sx = size * 0.5;
    const sy = size * tw.yFrac;
    const ang = tw.side > 0 ? tw.tilt : Math.PI - tw.tilt;
    const ex = sx + Math.cos(ang) * tw.len;
    const ey = sy + Math.sin(ang) * tw.len;

    ctx.strokeStyle = 'rgb(92, 70, 48)';
    ctx.lineWidth = 5.5;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(ex, ey);
    ctx.stroke();

    for (let s = 0.22; s <= 1.0; s += 0.22) {
      const px = sx + (ex - sx) * s;
      const py = sy + (ey - sy) * s;
      drawNeedleCluster(px, py, ang, 48 + (1 - s) * 18, 2.05, 16, 1.0 - tw.yFrac + s * 0.25);
    }
  }

  // Crown tip needle rosette
  drawNeedleCluster(size * 0.5, size * 0.19, -Math.PI * 0.5, 68, 2.25, 24, 0.92);
  drawNeedleCluster(size * 0.5, size * 0.34, -Math.PI * 0.5, 62, 2.5, 20, 0.72);
  drawNeedleCluster(size * 0.5, size * 0.56, -Math.PI * 0.5, 58, 2.7, 18, 0.45);

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = Math.min(maxAnisotropy, 8);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Step 3: Procedural 512x512 alpha-cut lacy Acacia leaf-spray texture.
 */
export function createAcaciaLeafCardTexture(maxAnisotropy: number, isMobile = false): THREE.CanvasTexture {
  const size = 512;
  const outSize = isMobile ? 256 : size;
  const canvas = document.createElement('canvas');
  canvas.width = outSize;
  canvas.height = outSize;
  const ctx = canvas.getContext('2d')!;
  if (isMobile) ctx.scale(0.5, 0.5);
  ctx.clearRect(0, 0, size, size);

  const rng = createRng(77213);

  const drawLeafletSpray = (cx: number, cy: number, ang: number, len: number, shade: number) => {
    const ex = cx + Math.cos(ang) * len;
    const ey = cy + Math.sin(ang) * len;
    const nx = -Math.sin(ang);
    const ny = Math.cos(ang);

    ctx.strokeStyle = 'rgb(88, 72, 46)';
    ctx.lineWidth = 3.0;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(ex, ey);
    ctx.stroke();

    const pairs = 9;
    for (let i = 1; i <= pairs; i++) {
      const t = i / pairs;
      const px = cx + (ex - cx) * t;
      const py = cy + (ey - cy) * t;
      const leafSize = (1.0 - t * 0.42) * (16 + rng() * 6);

      for (const side of [-1, 1]) {
        const lx = px + nx * side * leafSize * 0.7;
        const ly = py + ny * side * leafSize * 0.7;
        const gShift = Math.max(0, Math.min(1, shade * 0.65 + t * 0.25 + rng() * 0.25));
        const r = Math.round(62 + gShift * 54);
        const g = Math.round(86 + gShift * 64);
        const b = Math.round(42 + gShift * 26);

        ctx.fillStyle = `rgb(${r},${g},${b})`;
        ctx.save();
        ctx.translate(lx, ly);
        ctx.rotate(ang + side * 0.95);
        ctx.beginPath();
        ctx.ellipse(0, 0, leafSize * 0.78, leafSize * 0.34, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  };

  // Multi-fork twig spine
  const forks = 22;
  for (let i = 0; i < forks; i++) {
    const a = (i / forks) * Math.PI * 2 + (rng() - 0.5) * 0.24;
    const dist = 28 + rng() * 98;
    const cx = size * 0.5 + Math.cos(a) * dist * 0.55;
    const cy = size * 0.54 + Math.sin(a) * dist * 0.55;
    const sprayLen = 84 + rng() * 62;
    drawLeafletSpray(cx, cy, a + (rng() - 0.5) * 0.35, sprayLen, 0.25 + (1 - cy / size) * 0.7);
  }

  // Dense core fill leaflets so canopy doesn't look sparse from overhead
  for (let i = 0; i < 42; i++) {
    const a = rng() * Math.PI * 2;
    const r = rng() * 145;
    const lx = size * 0.5 + Math.cos(a) * r;
    const ly = size * 0.5 + Math.sin(a) * r * 0.88;
    const s = 14 + rng() * 16;
    const sh = rng();
    ctx.fillStyle = `rgb(${Math.round(58 + sh * 48)},${Math.round(82 + sh * 58)},${Math.round(38 + sh * 22)})`;
    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(a + rng());
    ctx.beginPath();
    ctx.ellipse(0, 0, s, s * 0.45, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = Math.min(maxAnisotropy, 8);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Step 3: Procedural 256x256 alpha-cut bush leaf-cluster texture.
 */
export function createBushLeafCardTexture(maxAnisotropy: number, isMobile = false): THREE.CanvasTexture {
  const size = 256;
  const outSize = isMobile ? 128 : size;
  const canvas = document.createElement('canvas');
  canvas.width = outSize;
  canvas.height = outSize;
  const ctx = canvas.getContext('2d')!;
  if (isMobile) ctx.scale(0.5, 0.5);
  ctx.clearRect(0, 0, size, size);

  const rng = createRng(99107);

  for (let i = 0; i < 95; i++) {
    const a = rng() * Math.PI * 2;
    const rNorm = Math.pow(rng(), 0.62);
    const lx = size * 0.5 + Math.cos(a) * rNorm * size * 0.36;
    const ly = size * 0.58 + Math.sin(a) * rNorm * size * 0.32 - (1 - rNorm) * 14;
    const hShade = Math.max(0, Math.min(1, 1.0 - ly / size));
    const lw = 14 + rng() * 14;
    const lh = 7 + rng() * 6;
    const red = Math.round(44 + hShade * 56 + rng() * 16);
    const grn = Math.round(68 + hShade * 68 + rng() * 18);
    const blu = Math.round(30 + hShade * 28 + rng() * 10);

    ctx.fillStyle = `rgb(${red},${grn},${blu})`;
    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(a + (rng() - 0.5) * 0.8);
    ctx.beginPath();
    ctx.ellipse(0, 0, lw, lh, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = Math.min(maxAnisotropy, 8);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Step 4: Procedural 256x256 alpha-cut grass tuft texture with 20 arched blades.
 */
export function createGrassTuftTexture(maxAnisotropy: number, isMobile = false): THREE.CanvasTexture {
  const size = 256;
  const outSize = isMobile ? 128 : size;
  const canvas = document.createElement('canvas');
  canvas.width = outSize;
  canvas.height = outSize;
  const ctx = canvas.getContext('2d')!;
  if (isMobile) ctx.scale(0.5, 0.5);
  ctx.clearRect(0, 0, size, size);

  const rng = createRng(55817);

  for (let i = 0; i < 22; i++) {
    const baseX = size * (0.14 + (i / 21) * 0.72 + (rng() - 0.5) * 0.05);
    const baseY = size * 0.99;
    const lean = ((baseX - size * 0.5) / (size * 0.45)) * 46 + (rng() - 0.5) * 32;
    const h = size * (0.48 + rng() * 0.44);
    const w = 6.5 + rng() * 4.5;

    const grad = ctx.createLinearGradient(baseX, baseY, baseX + lean, baseY - h);
    const tipWarm = rng();
    grad.addColorStop(0.0, 'rgb(52, 68, 30)');
    grad.addColorStop(0.55, `rgb(${Math.round(84 + tipWarm * 26)}, ${Math.round(112 + tipWarm * 24)}, ${Math.round(44 + tipWarm * 14)})`);
    grad.addColorStop(1.0, `rgb(${Math.round(138 + tipWarm * 44)}, ${Math.round(154 + tipWarm * 30)}, ${Math.round(68 + tipWarm * 16)})`);

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(baseX - w * 0.5, baseY);
    ctx.quadraticCurveTo(baseX + lean * 0.35 - w * 0.25, baseY - h * 0.55, baseX + lean, baseY - h);
    ctx.quadraticCurveTo(baseX + lean * 0.45 + w * 0.25, baseY - h * 0.5, baseX + w * 0.5, baseY);
    ctx.closePath();
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = Math.min(maxAnisotropy, 8);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Step 3: Conifer/Pine alpha-cut tree (trunk + 18 curved needle-branch cards).
 */
export function createAlphaNeedleTreeGeometries(): {
  trunkGeo: THREE.BufferGeometry;
  foliageGeo: THREE.BufferGeometry;
} {
  const trunkParts: THREE.BufferGeometry[] = [];
  const mainTrunk = new THREE.CylinderGeometry(0.18, 0.48, 7.6, 5);
  mainTrunk.translate(0, 3.8, 0);
  trunkParts.push(mainTrunk);

  const limbs = [
    { rx: 0.46, rz: 0.32, tx: -0.45, ty: 3.1, tz: 0.35, h: 1.9 },
    { rx: -0.42, rz: 0.38, tx: 0.48, ty: 3.8, tz: -0.32, h: 1.7 },
    { rx: 0.28, rz: -0.46, tx: 0.28, ty: 4.5, tz: 0.42, h: 1.5 },
  ];
  for (const b of limbs) {
    const l = new THREE.CylinderGeometry(0.08, 0.16, b.h, 4);
    l.rotateX(b.rx);
    l.rotateZ(b.rz);
    l.translate(b.tx, b.ty, b.tz);
    trunkParts.push(l);
  }
  const trunkGeo = mergeCleanKeepUv(trunkParts, true);

  // Build 18 radiating curved alpha-cut needle branch cards across 4 tiers
  const cardParts: THREE.BufferGeometry[] = [];
  const tiers = [
    { y: 3.2, count: 6, radius: 1.15, w: 3.4, h: 3.0, tilt: 0.68, phase: 0.0 },
    { y: 4.9, count: 5, radius: 0.88, w: 3.0, h: 2.8, tilt: 0.54, phase: 0.55 },
    { y: 6.5, count: 4, radius: 0.62, w: 2.5, h: 2.5, tilt: 0.40, phase: 1.1 },
    { y: 7.9, count: 3, radius: 0.26, w: 2.1, h: 2.4, tilt: 0.20, phase: 0.3 },
  ];

  for (const tier of tiers) {
    for (let i = 0; i < tier.count; i++) {
      const yaw = (i / tier.count) * Math.PI * 2 + tier.phase;
      const card = new THREE.PlaneGeometry(tier.w, tier.h, 1, 2);
      const pos = card.getAttribute('position') as THREE.BufferAttribute;
      for (let v = 0; v < pos.count; v++) {
        const y = pos.getY(v);
        const topT = (y + tier.h * 0.5) / tier.h;
        // Gentle natural branch droop toward outer tip
        pos.setZ(v, topT * topT * 0.45);
      }
      card.translate(0, tier.h * 0.42, 0);
      card.rotateX(tier.tilt);
      card.translate(0, tier.y, tier.radius);
      card.rotateY(yaw);
      cardParts.push(card);
    }
  }

  return { trunkGeo, foliageGeo: mergeCleanKeepUv(cardParts, false) };
}

/**
 * Step 3: Spreading Acacia alpha-cut tree (crooked trunk + 16 arched leaf-spray cards).
 */
export function createAlphaAcaciaTreeGeometries(): {
  trunkGeo: THREE.BufferGeometry;
  foliageGeo: THREE.BufferGeometry;
} {
  const trunkParts: THREE.BufferGeometry[] = [];
  const mainTrunk = new THREE.CylinderGeometry(0.22, 0.42, 3.2, 5);
  mainTrunk.rotateZ(0.08);
  mainTrunk.translate(0.1, 1.6, 0);
  trunkParts.push(mainTrunk);

  const boughs = [
    { rx: 0.58, rz: 0.32, tx: -0.75, ty: 3.5, tz: 0.60, h: 2.5 },
    { rx: -0.45, rz: -0.58, tx: 0.88, ty: 3.6, tz: -0.46, h: 2.6 },
    { rx: -0.26, rz: 0.62, tx: -0.78, ty: 3.65, tz: -0.62, h: 2.4 },
  ];
  for (const b of boughs) {
    const limb = new THREE.CylinderGeometry(0.10, 0.19, b.h, 4);
    limb.rotateX(b.rx);
    limb.rotateZ(b.rz);
    limb.translate(b.tx, b.ty, b.tz);
    trunkParts.push(limb);
  }
  const trunkGeo = mergeCleanKeepUv(trunkParts, true);

  // 16 wide flat-ish arched leaf spray cards for airy umbrella canopy
  const cardParts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 10; i++) {
    const yaw = (i / 10) * Math.PI * 2 + (i % 2) * 0.18;
    const dist = 1.6 + (i % 2) * 0.75;
    const card = new THREE.PlaneGeometry(3.8, 3.6, 2, 1);
    const pos = card.getAttribute('position') as THREE.BufferAttribute;
    for (let v = 0; v < pos.count; v++) {
      const x = pos.getX(v);
      pos.setZ(v, -(x * x) * 0.08);
    }
    card.rotateX(-Math.PI * 0.5 + 0.18 + (i % 2) * 0.08);
    card.rotateY(yaw);
    card.translate(Math.cos(yaw) * dist, 5.1 + (i % 3) * 0.35, Math.sin(yaw) * dist);
    cardParts.push(card);
  }
  // 6 angled side-skirt cards so silhouette reads full from low-angle views
  for (let i = 0; i < 6; i++) {
    const yaw = (i / 6) * Math.PI * 2 + 0.4;
    const card = new THREE.PlaneGeometry(3.6, 2.2, 1, 1);
    card.rotateX(-0.55);
    card.rotateY(yaw);
    card.translate(Math.cos(yaw) * 1.9, 5.25, Math.sin(yaw) * 1.9);
    cardParts.push(card);
  }

  return { trunkGeo, foliageGeo: mergeCleanKeepUv(cardParts, false) };
}

/**
 * Step 3: 6-card domed alpha-cut leafy bush (~2.6m wide x 1.55m tall, minY = 0).
 */
export function createAlphaBushCardGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const specs = [
    { yaw: 0.0, tiltX: 0.24, w: 2.6, h: 1.55 },
    { yaw: Math.PI / 6, tiltX: -0.26, w: 2.45, h: 1.48 },
    { yaw: Math.PI / 3, tiltX: 0.28, w: 2.5, h: 1.5 },
    { yaw: Math.PI / 2, tiltX: -0.22, w: 2.4, h: 1.44 },
    { yaw: (Math.PI * 2) / 3, tiltX: 0.25, w: 2.45, h: 1.48 },
    { yaw: (Math.PI * 5) / 6, tiltX: -0.24, w: 2.35, h: 1.42 },
  ];
  for (const s of specs) {
    const plane = new THREE.PlaneGeometry(s.w, s.h, 2, 1);
    const pos = plane.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const nx = pos.getX(i) / (s.w * 0.5);
      pos.setZ(i, (1 - nx * nx * 0.72) * 0.32);
    }
    plane.translate(0, s.h * 0.5, 0);
    plane.rotateX(s.tiltX);
    plane.rotateY(s.yaw);
    parts.push(plane);
  }
  return mergeCleanKeepUv(parts, true);
}

/**
 * Step 4: 3-crossed curved grass tuft (~1.9m wide x 1.1m tall, 12 tris, minY = 0).
 */
export function createInstancedGrassTuftGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 3; i++) {
    const plane = new THREE.PlaneGeometry(1.9, 1.1, 2, 1);
    const pos = plane.getAttribute('position') as THREE.BufferAttribute;
    for (let v = 0; v < pos.count; v++) {
      const x = pos.getX(v);
      const y = pos.getY(v);
      const nx = x / 0.95;
      const topT = (y + 0.55) / 1.1;
      pos.setZ(v, (1 - nx * nx * 0.65) * 0.14 + topT * topT * 0.12);
    }
    plane.translate(0, 0.55, 0);
    plane.rotateY((i / 3) * Math.PI);
    parts.push(plane);
  }
  return mergeCleanKeepUv(parts, true);
}

/**
 * Step 6: Vertex-colored wildflower cluster (~70 tris) with 5 slender green stems
 * and cupped translucent 5-petal flower heads designed for back-lit SSS glow.
 */
export function createWildflowerClusterGeometry(): THREE.BufferGeometry {
  const rng = createRng(62491);
  const parts: THREE.BufferGeometry[] = [];

  const stemCol = new THREE.Color('#476b2c');
  const leafCol = new THREE.Color('#5a8036');
  const petalPalette = [
    new THREE.Color('#ffbe2e'), // marigold gold
    new THREE.Color('#ff6e7f'), // warm hibiscus coral
    new THREE.Color('#f7d06b'), // sunlit desert buttercup
    new THREE.Color('#ffefe0'), // luminous desert cream
    new THREE.Color('#e878b4'), // bougainvillea magenta
  ];

  const paintGeo = (geo: THREE.BufferGeometry, col: THREE.Color) => {
    const count = geo.getAttribute('position').count;
    const arr = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      arr[i * 3] = col.r;
      arr[i * 3 + 1] = col.g;
      arr[i * 3 + 2] = col.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    return geo;
  };

  for (let i = 0; i < 5; i++) {
    const ang = (i / 5) * Math.PI * 2 + (rng() - 0.5) * 0.35;
    const dist = i === 0 ? 0.04 : 0.24 + rng() * 0.28;
    const h = 0.62 + rng() * 0.42;
    const fx = Math.cos(ang) * dist;
    const fz = Math.sin(ang) * dist;

    // Slender stem
    const stem = new THREE.BoxGeometry(0.055, h, 0.055);
    stem.translate(fx, h * 0.5, fz);
    parts.push(paintGeo(stem, stemCol));

    // Cupped 5-petal blossom head
    const head = new THREE.ConeGeometry(0.24 + rng() * 0.08, 0.16, 5, 1, true);
    head.rotateX(Math.PI + (rng() - 0.5) * 0.32);
    head.rotateY(rng() * Math.PI * 2);
    head.translate(fx, h + 0.03, fz);
    const petalCol = petalPalette[i % petalPalette.length];
    parts.push(paintGeo(head, petalCol));

    // Tiny golden center bud
    const center = new THREE.OctahedronGeometry(0.07, 0);
    center.translate(fx, h + 0.05, fz);
    parts.push(paintGeo(center, new THREE.Color('#fff0a6')));

    // Pair of basal leaves on first 3 stems
    if (i < 3) {
      const leaf = new THREE.PlaneGeometry(0.24, 0.42, 1, 1);
      leaf.rotateX(-0.95);
      leaf.rotateY(ang + 0.8);
      leaf.translate(fx + Math.cos(ang + 0.8) * 0.14, h * 0.34, fz + Math.sin(ang + 0.8) * 0.14);
      parts.push(paintGeo(leaf, leafCol));
    }
  }

  return mergeColoredKeepUv(parts);
}

export interface FoliageSssWindOptions {
  windStrength: number;
  sssStrength: number;
  sssPower: number;
  sssDistortion: number;
  sssTint: THREE.Color;
  isFlower?: boolean;
  isMobile: boolean;
  cacheKeySuffix: string;
}

/**
 * Injects gentle instance-aware wind sway + view-dependent back-lit Subsurface
 * Scattering (SSS) into MeshStandardMaterial or MeshLambertMaterial.
 */
export function applyFoliageSssAndWind(
  material: THREE.MeshStandardMaterial | THREE.MeshLambertMaterial,
  animUniforms: SceneAnimUniforms,
  opts: FoliageSssWindOptions
): void {
  const {
    windStrength,
    sssStrength,
    sssPower,
    sssDistortion,
    sssTint,
    isFlower = false,
    isMobile,
    cacheKeySuffix,
  } = opts;

  material.customProgramCacheKey = () =>
    `foliage-sss-wind-${cacheKeySuffix}-${isMobile ? 'm' : 'd'}`;

  // On mobile tile-GPUs, skip per-vertex trig wind & per-fragment pow() SSS to stay fast
  if (isMobile) {
    if (!isFlower) return;
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uSssTint = { value: sssTint };
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec3 uSssTint;')
        .replace(
          '#include <opaque_fragment>',
          'outgoingLight += diffuseColor.rgb * uSssTint * 0.22;\n#include <opaque_fragment>'
        );
    };
    return;
  }

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = animUniforms.uTime;
    shader.uniforms.uSunDir = animUniforms.uSunDir;
    shader.uniforms.uWindStrength = { value: windStrength };
    shader.uniforms.uSssStrength = { value: sssStrength };
    shader.uniforms.uSssPower = { value: sssPower };
    shader.uniforms.uSssDistortion = { value: sssDistortion };
    shader.uniforms.uSssTint = { value: sssTint };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uTime;
uniform float uWindStrength;
varying vec3 vSssWorldPos;
varying vec3 vSssWorldNormal;
varying float vSssMask;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vec4 sssOrigin = vec4(0.0, 0.0, 0.0, 1.0);
#ifdef USE_INSTANCING
  sssOrigin = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
#else
  sssOrigin = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
#endif
float windMask = clamp(${isFlower ? '(position.y - 0.12) / 0.85' : 'position.y / 6.0'}, 0.0, 1.0);
float breezePhase = uTime * ${isFlower ? '2.1' : '1.45'} + sssOrigin.x * 0.14 + sssOrigin.z * 0.11;
transformed.x += sin(breezePhase) * windMask * uWindStrength;
transformed.z += cos(breezePhase * 0.83) * windMask * uWindStrength * 0.65;
vSssMask = ${isFlower ? 'smoothstep(0.32, 0.62, position.y)' : 'smoothstep(0.08, 0.65, position.y)'};`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
#ifdef USE_INSTANCING
  vec4 sssWp = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
  vSssWorldNormal = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal);
#else
  vec4 sssWp = modelMatrix * vec4(transformed, 1.0);
  vSssWorldNormal = normalize(mat3(modelMatrix) * objectNormal);
#endif
vSssWorldPos = sssWp.xyz;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform vec3 uSunDir;
uniform float uSssStrength;
uniform float uSssPower;
uniform float uSssDistortion;
uniform vec3 uSssTint;
varying vec3 vSssWorldPos;
varying vec3 vSssWorldNormal;
varying float vSssMask;`
      )
      .replace(
        '#include <opaque_fragment>',
        `vec3 sssViewDir = normalize(cameraPosition - vSssWorldPos);
vec3 sssNorm = normalize(vSssWorldNormal);
vec3 sssBackDir = normalize(uSunDir + sssNorm * uSssDistortion);
float sssTrans = pow(clamp(dot(sssViewDir, -sssBackDir), 0.0, 1.0), uSssPower);
float sssWrap = clamp(dot(sssNorm, uSunDir) * 0.45 + 0.55, 0.0, 1.0);
outgoingLight += diffuseColor.rgb * uSssTint * (sssTrans * uSssStrength + sssWrap * ${isFlower ? '0.28' : '0.14'}) * vSssMask;
#include <opaque_fragment>`
      );
  };
}
