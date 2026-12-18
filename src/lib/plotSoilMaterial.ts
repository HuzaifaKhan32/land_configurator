import * as THREE from 'three';

export interface PlotSoilPbrMaps {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  dispose: () => void;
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

function drawWrapped(
  size: number,
  x: number,
  y: number,
  radius: number,
  cb: (cx: number, cy: number) => void
) {
  for (const ox of [-size, 0, size]) {
    for (const oy of [-size, 0, size]) {
      if (
        x + ox + radius < 0 ||
        x + ox - radius > size ||
        y + oy + radius < 0 ||
        y + oy - radius > size
      ) {
        continue;
      }
      cb(x + ox, y + oy);
    }
  }
}

const STONE_COLORS = ['#d0c7b7', '#95928a', '#b38d6b', '#6b6760'] as const;

let cachedSoilMaps: PlotSoilPbrMaps | null = null;

/**
 * Generates (once) seamless 512x512 procedural muddy earth and embedded stone PBR textures
 * (color, bump, and roughness) so plots read with natural soil grain and stone relief
 * at 16m world-space tiling with zero external texture downloads.
 */
export function createMudStonePbrTextures(): PlotSoilPbrMaps {
  if (cachedSoilMaps) {
    return cachedSoilMaps;
  }

  const size = 512;

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const colorCtx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bumpCtx = bumpCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const roughCtx = roughCanvas.getContext('2d')!;

  // 1. Base layers
  colorCtx.fillStyle = '#c4a982';
  colorCtx.fillRect(0, 0, size, size);

  bumpCtx.fillStyle = '#707070';
  bumpCtx.fillRect(0, 0, size, size);

  roughCtx.fillStyle = '#e6e6e6';
  roughCtx.fillRect(0, 0, size, size);

  const rng = createRng(739151);

  // 1b. ~170 wrapped organic mud & silt patches
  for (let i = 0; i < 170; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const rx = 14 + rng() * 34;
    const ry = rx * (0.65 + rng() * 0.6);
    const angle = rng() * Math.PI * 2;
    const kind = rng();

    let cFill = 'rgba(134, 106, 73, 0.28)';
    let bFill: string | null = null;
    let rFill: string | null = null;

    if (kind < 0.42) {
      cFill = 'rgba(134, 106, 73, 0.28)';
    } else if (kind < 0.72) {
      cFill = 'rgba(104, 82, 56, 0.22)';
      bFill = 'rgba(90, 90, 90, 0.28)'; // ~#5a5a5a slight bump recess
      rFill = 'rgba(184, 184, 184, 0.42)'; // ~#b8b8b8 damp lower roughness
    } else {
      cFill = 'rgba(216, 194, 158, 0.24)';
      rFill = 'rgba(242, 242, 242, 0.38)'; // ~#f2f2f2 sun-baked dry roughness
    }

    drawWrapped(size, x, y, Math.max(rx, ry), (cx, cy) => {
      colorCtx.save();
      colorCtx.translate(cx, cy);
      colorCtx.rotate(angle);
      colorCtx.fillStyle = cFill;
      colorCtx.beginPath();
      colorCtx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      colorCtx.fill();
      colorCtx.restore();

      if (bFill) {
        bumpCtx.save();
        bumpCtx.translate(cx, cy);
        bumpCtx.rotate(angle);
        bumpCtx.fillStyle = bFill;
        bumpCtx.beginPath();
        bumpCtx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        bumpCtx.fill();
        bumpCtx.restore();
      }

      if (rFill) {
        roughCtx.save();
        roughCtx.translate(cx, cy);
        roughCtx.rotate(angle);
        roughCtx.fillStyle = rFill;
        roughCtx.beginPath();
        roughCtx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        roughCtx.fill();
        roughCtx.restore();
      }
    });
  }

  // 2. ~32 subtle land-grading streaks / micro-ruts
  for (let i = 0; i < 32; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const len = 40 + rng() * 90;
    const baseAngle = (rng() - 0.5) * 0.45;
    const width = 2.2 + rng() * 3.8;

    drawWrapped(size, x, y, len, (cx, cy) => {
      const dx = Math.cos(baseAngle) * len;
      const dy = Math.sin(baseAngle) * len;
      const midX = cx + dx * 0.5 + (rng() - 0.5) * 8;
      const midY = cy + dy * 0.5 + (rng() - 0.5) * 10;

      colorCtx.strokeStyle = 'rgba(92, 72, 50, 0.14)';
      colorCtx.lineWidth = width;
      colorCtx.lineCap = 'round';
      colorCtx.beginPath();
      colorCtx.moveTo(cx, cy);
      colorCtx.quadraticCurveTo(midX, midY, cx + dx, cy + dy);
      colorCtx.stroke();

      bumpCtx.strokeStyle = 'rgba(75, 75, 75, 0.26)';
      bumpCtx.lineWidth = width;
      bumpCtx.lineCap = 'round';
      bumpCtx.beginPath();
      bumpCtx.moveTo(cx, cy);
      bumpCtx.quadraticCurveTo(midX, midY, cx + dx, cy + dy);
      bumpCtx.stroke();
    });
  }

  // 3. ~2,400 fine dirt crumbs & coarse gravel grit
  for (let i = 0; i < 2400; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const s = rng() < 0.72 ? 1 : 2;
    const shade = rng();

    let cDot = 'rgba(104, 80, 54, 0.36)';
    let bDot = 'rgba(92, 92, 92, 0.35)';
    if (shade < 0.35) {
      cDot = 'rgba(72, 56, 38, 0.4)';
      bDot = 'rgba(84, 84, 84, 0.42)';
    } else if (shade > 0.68) {
      cDot = 'rgba(222, 208, 184, 0.36)';
      bDot = 'rgba(176, 176, 176, 0.45)';
    }

    drawWrapped(size, x, y, s, (cx, cy) => {
      colorCtx.fillStyle = cDot;
      colorCtx.fillRect(cx, cy, s, s);
      bumpCtx.fillStyle = bDot;
      bumpCtx.fillRect(cx, cy, s, s);
    });
  }

  // 4. ~150 embedded multi-faceted stones & pebbles
  for (let i = 0; i < 150; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const baseRadius = 2.2 + Math.pow(rng(), 1.45) * 7.3;
    const vertexCount = 5 + Math.floor(rng() * 3); // 5..7 vertices
    const rot = rng() * Math.PI * 2;
    const points: Array<[number, number]> = [];

    for (let v = 0; v < vertexCount; v++) {
      const a = rot + (v / vertexCount) * Math.PI * 2;
      const r = baseRadius * (0.72 + rng() * 0.45);
      points.push([Math.cos(a) * r, Math.sin(a) * r]);
    }

    const stoneColor = STONE_COLORS[Math.floor(rng() * STONE_COLORS.length)];
    const bumpShade = 216 + Math.floor(rng() * 29); // #d8..#f5
    const roughShade = 164 + Math.floor(rng() * 25); // #a4..#bc

    drawWrapped(size, x, y, baseRadius + 3, (cx, cy) => {
      // Soft mud contact shadow underneath stone in Color + recessed ring in Bump
      colorCtx.fillStyle = 'rgba(44, 34, 23, 0.34)';
      colorCtx.beginPath();
      points.forEach(([px, py], idx) => {
        const sx = cx + px * 1.18 + 0.9;
        const sy = cy + py * 1.18 + 1.1;
        if (idx === 0) colorCtx.moveTo(sx, sy);
        else colorCtx.lineTo(sx, sy);
      });
      colorCtx.closePath();
      colorCtx.fill();

      bumpCtx.strokeStyle = '#4c4c4c';
      bumpCtx.lineWidth = 1.6;
      bumpCtx.beginPath();
      points.forEach(([px, py], idx) => {
        if (idx === 0) bumpCtx.moveTo(cx + px, cy + py);
        else bumpCtx.lineTo(cx + px, cy + py);
      });
      bumpCtx.closePath();
      bumpCtx.stroke();

      // Stone polygon in Color
      colorCtx.fillStyle = stoneColor;
      colorCtx.beginPath();
      points.forEach(([px, py], idx) => {
        if (idx === 0) colorCtx.moveTo(cx + px, cy + py);
        else colorCtx.lineTo(cx + px, cy + py);
      });
      colorCtx.closePath();
      colorCtx.fill();

      // Subtle top-left sunlit highlight edge
      colorCtx.strokeStyle = 'rgba(250, 244, 230, 0.32)';
      colorCtx.lineWidth = 0.85;
      colorCtx.beginPath();
      colorCtx.moveTo(cx + points[0][0], cy + points[0][1]);
      colorCtx.lineTo(cx + points[1][0], cy + points[1][1]);
      colorCtx.lineTo(cx + points[2][0], cy + points[2][1]);
      colorCtx.stroke();

      // Raised stone height in Bump
      bumpCtx.fillStyle = `rgb(${bumpShade}, ${bumpShade}, ${bumpShade})`;
      bumpCtx.beginPath();
      points.forEach(([px, py], idx) => {
        if (idx === 0) bumpCtx.moveTo(cx + px, cy + py);
        else bumpCtx.lineTo(cx + px, cy + py);
      });
      bumpCtx.closePath();
      bumpCtx.fill();

      // Slightly smoother roughness for stones
      roughCtx.fillStyle = `rgb(${roughShade}, ${roughShade}, ${roughShade})`;
      roughCtx.beginPath();
      points.forEach(([px, py], idx) => {
        if (idx === 0) roughCtx.moveTo(cx + px, cy + py);
        else roughCtx.lineTo(cx + px, cy + py);
      });
      roughCtx.closePath();
      roughCtx.fill();
    });
  }

  const configureTexture = (
    canvas: HTMLCanvasElement,
    colorSpace: THREE.ColorSpace
  ): THREE.CanvasTexture => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 4;
    tex.colorSpace = colorSpace;
    return tex;
  };

  const map = configureTexture(colorCanvas, THREE.SRGBColorSpace);
  const bumpMap = configureTexture(bumpCanvas, THREE.NoColorSpace);
  const roughnessMap = configureTexture(roughCanvas, THREE.NoColorSpace);

  cachedSoilMaps = {
    map,
    bumpMap,
    roughnessMap,
    // Keep singleton cached across StrictMode/remounts
    dispose: () => {},
  };

  return cachedSoilMaps;
}
