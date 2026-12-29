import * as THREE from 'three';
import { TextGeometry } from 'three/examples/jsm/geometries/TextGeometry.js';
import { FontLoader, type Font, type FontData } from 'three/examples/jsm/loaders/FontLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import helvetikerBoldJson from 'three/examples/fonts/helvetiker_bold.typeface.json';

// Standard Plot Signboard (medium-large architectural plate, clearly visible at max zoom-out)
export const BOARD_WIDTH = 12.6;
export const BOARD_HEIGHT = 6.6;
export const BOARD_DEPTH = 0.54;
export const BOARD_CENTER_Y = 4.45;
export const BOARD_TILT_AERIAL = -0.58; // -33.2 deg, facing the 40° aerial camera
export const BOARD_TILT_TOP = -Math.PI / 2; // -90 deg, facing straight +Y toward top-down camera

const POST_Z = -0.46;
const POST_WIDTH = 1.05;
const POST_BOTTOM_Y = -0.55;
const POST_TOP_Y = 3.95;

// Agriculture Land Monument Plate (huge horizontal fitted plate inside boundary walls)
export const AGRI_PLATE_Y = 2.05;
export const AGRI_PLATE_DEPTH = 0.72;

export interface SignboardAssetBundle {
  boardGeo: THREE.BufferGeometry;
  frameGeo: THREE.BufferGeometry;
  postsGeo: THREE.BufferGeometry;
  hardwareGeo: THREE.BufferGeometry;
  walnutBoardMat: THREE.MeshStandardMaterial;
  walnutFrameMat: THREE.MeshStandardMaterial;
  hardwareMat: THREE.MeshStandardMaterial;
  numberMat: THREE.MeshStandardMaterial;
  textures: THREE.CanvasTexture[];
  dispose: () => void;
}

export interface AgriMonumentBundle {
  boardGeo: THREE.BufferGeometry;
  frameGeo: THREE.BufferGeometry;
  postsGeo: THREE.BufferGeometry;
  hardwareGeo: THREE.BufferGeometry;
  textGeo: THREE.BufferGeometry;
  dispose: () => void;
}

let cachedFont: Font | null = null;

export function getSignboardFont(): Font {
  if (!cachedFont) {
    const loader = new FontLoader();
    cachedFont = loader.parse(helvetikerBoldJson as unknown as FontData);
  }
  return cachedFont;
}

function normalizeForMerge(raw: THREE.BufferGeometry): THREE.BufferGeometry {
  const geo = raw.index ? raw.toNonIndexed() : raw.clone();
  if (!geo.getAttribute('normal')) {
    geo.computeVertexNormals();
  }
  const posAttr = geo.getAttribute('position');
  if (!geo.getAttribute('uv') && posAttr) {
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(posAttr.count * 2), 2));
  }
  for (const key of Object.keys(geo.attributes)) {
    if (key !== 'position' && key !== 'normal' && key !== 'uv') {
      geo.deleteAttribute(key);
    }
  }
  return geo;
}

function mergeStrict(geoms: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const normalized = geoms.map((g) => normalizeForMerge(g));
  const merged = mergeGeometries(normalized, false);
  normalized.forEach((g) => g.dispose());
  geoms.forEach((g) => g.dispose());
  if (!merged) {
    throw new Error('[plotSignboardGeometry] Failed to merge signboard geometries.');
  }
  merged.computeBoundingSphere();
  return merged;
}

function createSeededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function applyBoxPlanarUVs(
  geo: THREE.BufferGeometry,
  width: number,
  height: number,
  verticalGrain: boolean
): void {
  const pos = geo.getAttribute('position');
  const norm = geo.getAttribute('normal');
  const uv = new Float32Array(pos.count * 2);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const nx = norm ? Math.abs(norm.getX(i)) : 0;
    const ny = norm ? Math.abs(norm.getY(i)) : 0;

    let u: number;
    let v: number;
    if (nx > 0.6) {
      u = z / Math.max(0.2, width) + 0.5;
      v = y / Math.max(0.2, height) + 0.5;
    } else if (ny > 0.6) {
      u = x / Math.max(0.2, width) + 0.5;
      v = z / Math.max(0.2, width) + 0.5;
    } else {
      u = x / Math.max(0.2, width) + 0.5;
      v = y / Math.max(0.2, height) + 0.5;
    }

    if (verticalGrain) {
      uv[i * 2] = v;
      uv[i * 2 + 1] = u;
    } else {
      uv[i * 2] = u;
      uv[i * 2 + 1] = v;
    }
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

function createRoundedRectShape(width: number, height: number, radius: number): THREE.Shape {
  const hw = width * 0.5;
  const hh = height * 0.5;
  const r = Math.min(radius, hw * 0.25, hh * 0.25);
  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, -hh);
  shape.lineTo(hw - r, -hh);
  shape.lineTo(hw, -hh + r);
  shape.lineTo(hw, hh - r);
  shape.lineTo(hw - r, hh);
  shape.lineTo(-hw + r, hh);
  shape.lineTo(-hw, hh - r);
  shape.lineTo(-hw, -hh + r);
  shape.closePath();
  return shape;
}

function createBeveledBeam(
  width: number,
  height: number,
  depth: number,
  bevel: number,
  verticalGrain: boolean
): THREE.BufferGeometry {
  const innerW = Math.max(0.02, width - bevel * 2);
  const innerH = Math.max(0.02, height - bevel * 2);
  const innerD = Math.max(0.02, depth - bevel * 2);
  const shape = createRoundedRectShape(innerW, innerH, Math.min(bevel * 1.4, 0.1));
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: innerD,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 1,
  });
  geo.translate(0, 0, -innerD * 0.5);
  geo.computeVertexNormals();
  applyBoxPlanarUVs(geo, width, height, verticalGrain);
  return geo;
}

function buildFrameWithRails(
  width: number,
  height: number,
  depth: number,
  trimThick: number,
  trimDepth: number,
  railOffsetY: number,
  railHeight = 0.48,
  railDepth = 0.28,
  bevel = 0.036
): THREE.BufferGeometry {
  const trimZ = depth * 0.5 + trimDepth * 0.2;
  const topTrim = createBeveledBeam(width - 0.06, trimThick, trimDepth, bevel, false);
  topTrim.translate(0, height * 0.5 - trimThick * 0.5 - 0.02, trimZ);
  const botTrim = createBeveledBeam(width - 0.06, trimThick, trimDepth, bevel, false);
  botTrim.translate(0, -height * 0.5 + trimThick * 0.5 + 0.02, trimZ);
  const leftTrim = createBeveledBeam(
    trimThick,
    height - trimThick * 2 + 0.06,
    trimDepth,
    bevel,
    true
  );
  leftTrim.translate(-width * 0.5 + trimThick * 0.5 + 0.02, 0, trimZ);
  const rightTrim = createBeveledBeam(
    trimThick,
    height - trimThick * 2 + 0.06,
    trimDepth,
    bevel,
    true
  );
  rightTrim.translate(width * 0.5 - trimThick * 0.5 - 0.02, 0, trimZ);

  const railW = Math.max(2, width - 4.0);
  const upperRail = createBeveledBeam(railW, railHeight, railDepth, bevel, false);
  upperRail.translate(0, railOffsetY, -(depth * 0.5 + railDepth * 0.38));
  const lowerRail = createBeveledBeam(railW, railHeight, railDepth, bevel, false);
  lowerRail.translate(0, -railOffsetY, -(depth * 0.5 + railDepth * 0.38));

  return mergeStrict([topTrim, botTrim, leftTrim, rightTrim, upperRail, lowerRail]);
}

function createWalnutPBRTextures(maxAnisotropy: number): {
  albedoMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 512;
  const rand = createSeededRandom(42791);

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const aCtx = albedoCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  // Base weathered brownish-mustard tone (#c58e3b) across 3 distinct horizontal planks
  const plankCount = 3;
  const plankH = size / plankCount;
  const plankBases: Array<[number, number, number]> = [
    [197, 142, 59],
    [186, 132, 52],
    [176, 122, 46],
  ];

  rCtx.fillStyle = '#dcdcdc';
  rCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  for (let p = 0; p < plankCount; p++) {
    const y0 = Math.floor(p * plankH);
    const h = Math.ceil(plankH);
    const [br, bg, bb] = plankBases[p];
    const jitter = (rand() - 0.5) * 10;
    const r = Math.round(br + jitter);
    const g = Math.round(bg + jitter * 0.72);
    const b = Math.round(bb + jitter * 0.45);
    aCtx.fillStyle = `rgb(${r},${g},${b})`;
    aCtx.fillRect(0, y0, size, h);
  }

  // Organic horizontal grain waves & fine cedar fibers
  for (let y = 0; y < size; y++) {
    const pIdx = Math.min(plankCount - 1, Math.floor(y / plankH));
    const phase = pIdx * 2.13;
    const waveA = Math.sin(y * 0.068 + phase) * 0.5 + 0.5;
    const waveB = Math.sin(y * 0.21 + Math.sin(y * 0.032 + phase) * 2.4) * 0.5 + 0.5;
    const fiber = rand();
    const grain = waveA * 0.46 + waveB * 0.34 + fiber * 0.2;

    const [br, bg, bb] = plankBases[pIdx];
    const shade = (grain - 0.5) * 48;
    const rr = Math.max(72, Math.min(224, Math.round(br + shade)));
    const gg = Math.max(40, Math.min(172, Math.round(bg + shade * 0.74)));
    const bbv = Math.max(16, Math.min(108, Math.round(bb + shade * 0.5)));
    const alpha = 0.24 + Math.abs(grain - 0.5) * 0.42;

    aCtx.fillStyle = `rgba(${rr},${gg},${bbv},${alpha.toFixed(3)})`;
    aCtx.fillRect(0, y, size, 1);

    const roughVal = Math.max(200, Math.min(242, Math.round(220 + (0.5 - grain) * 32)));
    rCtx.fillStyle = `rgb(${roughVal},${roughVal},${roughVal})`;
    rCtx.fillRect(0, y, size, 1);

    const bumpVal = Math.max(70, Math.min(190, Math.round(128 + (grain - 0.5) * 96)));
    bCtx.fillStyle = `rgb(${bumpVal},${bumpVal},${bumpVal})`;
    bCtx.fillRect(0, y, size, 1);
  }

  // Alternating bright amber highlights & rich chestnut streaks
  for (let i = 0; i < 480; i++) {
    const sx = rand() * size;
    const sy = rand() * size;
    const len = 36 + rand() * 190;
    const thick = rand() > 0.78 ? 2 : 1;
    const isDark = rand() > 0.44;
    if (isDark) {
      const darkTone = rand() > 0.5 ? '92,50,18' : '72,38,14';
      aCtx.fillStyle = `rgba(${darkTone},${(0.14 + rand() * 0.22).toFixed(3)})`;
      bCtx.fillStyle = 'rgba(62,62,62,0.34)';
    } else {
      aCtx.fillStyle = `rgba(212,155,92,${(0.12 + rand() * 0.18).toFixed(3)})`;
      bCtx.fillStyle = 'rgba(202,202,202,0.24)';
    }
    aCtx.fillRect(sx, sy, len, thick);
    bCtx.fillRect(sx, sy, len, 1);
  }

  // 3 subtle elliptical rustic wood knots with concentric darker grain rings
  const knots: Array<{ cx: number; cy: number; rx: number; ry: number }> = [
    { cx: size * 0.19, cy: plankH * 0.42, rx: 16, ry: 7.5 },
    { cx: size * 0.78, cy: plankH * 1.56, rx: 19, ry: 8.5 },
    { cx: size * 0.34, cy: plankH * 2.52, rx: 14, ry: 6.5 },
  ];

  for (const knot of knots) {
    aCtx.save();
    bCtx.save();
    rCtx.save();
    aCtx.translate(knot.cx, knot.cy);
    bCtx.translate(knot.cx, knot.cy);
    rCtx.translate(knot.cx, knot.cy);
    aCtx.scale(knot.rx / knot.ry, 1);
    bCtx.scale(knot.rx / knot.ry, 1);
    rCtx.scale(knot.rx / knot.ry, 1);

    for (let ring = 4; ring >= 1; ring--) {
      const rad = knot.ry * (ring / 3.1);
      aCtx.beginPath();
      aCtx.arc(0, 0, rad, 0, Math.PI * 2);
      aCtx.strokeStyle = `rgba(74,38,14,${(0.14 + (5 - ring) * 0.06).toFixed(3)})`;
      aCtx.lineWidth = 1.25;
      aCtx.stroke();

      bCtx.beginPath();
      bCtx.arc(0, 0, rad, 0, Math.PI * 2);
      bCtx.strokeStyle = `rgba(52,52,52,${(0.2 + (5 - ring) * 0.06).toFixed(3)})`;
      bCtx.lineWidth = 1.1;
      bCtx.stroke();
    }

    const coreGrad = aCtx.createRadialGradient(0, 0, 0.4, 0, 0, knot.ry * 0.52);
    coreGrad.addColorStop(0, 'rgba(54,26,10,0.68)');
    coreGrad.addColorStop(1, 'rgba(92,50,18,0)');
    aCtx.fillStyle = coreGrad;
    aCtx.beginPath();
    aCtx.arc(0, 0, knot.ry * 0.52, 0, Math.PI * 2);
    aCtx.fill();

    rCtx.fillStyle = 'rgba(242,242,242,0.55)';
    rCtx.beginPath();
    rCtx.arc(0, 0, knot.ry * 0.65, 0, Math.PI * 2);
    rCtx.fill();

    aCtx.restore();
    bCtx.restore();
    rCtx.restore();
  }

  // 2 crisp horizontal plank seam grooves with subtle catchlight beneath
  for (let p = 1; p < plankCount; p++) {
    const sy = Math.floor(p * plankH);
    aCtx.fillStyle = 'rgba(42,21,8,0.78)';
    aCtx.fillRect(0, sy - 2, size, 3);
    aCtx.fillStyle = 'rgba(232,180,116,0.34)';
    aCtx.fillRect(0, sy + 1, size, 2);

    bCtx.fillStyle = 'rgb(24,24,24)';
    bCtx.fillRect(0, sy - 2, size, 3);
    bCtx.fillStyle = 'rgb(188,188,188)';
    bCtx.fillRect(0, sy + 1, size, 2);

    rCtx.fillStyle = 'rgb(242,242,242)';
    rCtx.fillRect(0, sy - 2, size, 3);
  }

  // Soft warm perimeter edge darkening for physical depth
  const aoGrad = aCtx.createRadialGradient(
    size * 0.5,
    size * 0.5,
    size * 0.28,
    size * 0.5,
    size * 0.5,
    size * 0.74
  );
  aoGrad.addColorStop(0, 'rgba(0,0,0,0)');
  aoGrad.addColorStop(1, 'rgba(58,30,11,0.28)');
  aCtx.fillStyle = aoGrad;
  aCtx.fillRect(0, 0, size, size);

  const configureTex = (canvas: HTMLCanvasElement, isColor: boolean) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = Math.min(Math.max(1, maxAnisotropy), 8);
    tex.generateMipmaps = true;
    tex.needsUpdate = true;
    return tex;
  };

  return {
    albedoMap: configureTex(albedoCanvas, true),
    roughnessMap: configureTex(roughCanvas, false),
    bumpMap: configureTex(bumpCanvas, false),
  };
}

export function createSignboardAssets(maxAnisotropy = 4): SignboardAssetBundle {
  // Standard Plot Signboards (48 parcels)
  const boardGeo = createBeveledBeam(BOARD_WIDTH, BOARD_HEIGHT, BOARD_DEPTH, 0.085, false);
  boardGeo.computeBoundingSphere();

  const frameGeo = buildFrameWithRails(BOARD_WIDTH, BOARD_HEIGHT, BOARD_DEPTH, 0.22, 0.14, 1.55);

  // Single sturdy centered wooden supporting post
  const postHeight = POST_TOP_Y - POST_BOTTOM_Y;
  const postCenterY = (POST_TOP_Y + POST_BOTTOM_Y) * 0.5;
  const centerPost = createBeveledBeam(POST_WIDTH, postHeight, POST_WIDTH, 0.06, true);
  centerPost.translate(0, postCenterY, POST_Z);

  const postCap = createBeveledBeam(POST_WIDTH + 0.22, 0.18, POST_WIDTH + 0.22, 0.035, false);
  postCap.translate(0, POST_TOP_Y, POST_Z);

  const postsGeo = mergeStrict([centerPost, postCap]);

  // Centered dark-iron collar, mounting arm, riser & strap band
  const collar = createBeveledBeam(POST_WIDTH + 0.34, 0.36, POST_WIDTH + 0.34, 0.04, false);
  collar.translate(0, 0.13, POST_Z);

  const arm = new THREE.BoxGeometry(0.46, 0.26, Math.abs(POST_Z) + 0.28);
  arm.translate(0, POST_TOP_Y + 0.12, POST_Z * 0.5);

  const riser = new THREE.BoxGeometry(0.38, 0.36, 0.38);
  riser.translate(0, POST_TOP_Y + 0.28, 0);

  const band = new THREE.BoxGeometry(POST_WIDTH + 0.12, 0.3, POST_WIDTH + 0.12);
  band.translate(0, POST_TOP_Y - 0.22, POST_Z);

  const hardwareGeo = mergeStrict([collar, arm, riser, band]);

  const { albedoMap, roughnessMap, bumpMap } = createWalnutPBRTextures(maxAnisotropy);

  const walnutBoardMat = new THREE.MeshStandardMaterial({
    map: albedoMap,
    roughnessMap,
    bumpMap,
    bumpScale: 0.065,
    roughness: 1.0,
    metalness: 0.02,
    envMapIntensity: 0.28,
  });

  const walnutFrameMat = new THREE.MeshStandardMaterial({
    color: '#5c3b15',
    map: albedoMap,
    roughnessMap,
    bumpMap,
    bumpScale: 0.055,
    roughness: 1.0,
    metalness: 0.02,
    envMapIntensity: 0.25,
  });

  const hardwareMat = new THREE.MeshStandardMaterial({
    color: '#252320',
    roughness: 0.72,
    metalness: 0.45,
    envMapIntensity: 0.4,
  });

  const numberMat = new THREE.MeshStandardMaterial({
    color: '#1e1205',
    roughness: 0.62,
    metalness: 0.04,
    envMapIntensity: 0.22,
  });

  const textures = [albedoMap, roughnessMap, bumpMap];

  return {
    boardGeo,
    frameGeo,
    postsGeo,
    hardwareGeo,
    walnutBoardMat,
    walnutFrameMat,
    hardwareMat,
    numberMat,
    textures,
    dispose: () => {
      boardGeo.dispose();
      frameGeo.dispose();
      postsGeo.dispose();
      hardwareGeo.dispose();
      walnutBoardMat.dispose();
      walnutFrameMat.dispose();
      hardwareMat.dispose();
      numberMat.dispose();
      textures.forEach((t) => t.dispose());
    },
  };
}

/**
 * Creates a custom-sized huge horizontal dark-walnut monument plate fitted
 * strictly inside an Agriculture Land boundary wall polygon, with bold 2-line
 * extruded beveled 3D "AGRICULTURE" / "LAND" typography.
 */
export function createAgriMonumentGeometries(
  plateWidth: number,
  plateHeight: number
): AgriMonumentBundle {
  const boardGeo = createBeveledBeam(plateWidth, plateHeight, AGRI_PLATE_DEPTH, 0.11, false);
  boardGeo.computeBoundingSphere();

  const frameGeo = buildFrameWithRails(
    plateWidth,
    plateHeight,
    AGRI_PLATE_DEPTH,
    0.36,
    0.2,
    plateHeight * 0.26,
    0.72,
    0.34,
    0.05
  );

  // 4 sturdy beveled walnut monument posts supporting the huge horizontal plate from underneath
  const postW = 0.92;
  const postBottomY = -0.55;
  const postTopY = AGRI_PLATE_Y - AGRI_PLATE_DEPTH * 0.5 + 0.03; // 1.72m, flush under board
  const postH = postTopY - postBottomY;
  const postCY = (postTopY + postBottomY) * 0.5;
  const qx = plateWidth * 0.3;
  const qz = plateHeight * 0.26;

  const postGeoms: THREE.BufferGeometry[] = [];
  const hwGeoms: THREE.BufferGeometry[] = [];

  for (const sx of [-qx, qx]) {
    for (const sz of [-qz, qz]) {
      const post = createBeveledBeam(postW, postH, postW, 0.06, true);
      post.translate(sx, postCY, sz);
      postGeoms.push(post);

      const collar = createBeveledBeam(1.25, 0.36, 1.25, 0.04, false);
      collar.translate(sx, 0.14, sz);
      hwGeoms.push(collar);

      const saddle = new THREE.BoxGeometry(1.18, 0.24, 1.18);
      saddle.translate(sx, postTopY - 0.1, sz);
      hwGeoms.push(saddle);
    }
  }

  const postsGeo = mergeStrict(postGeoms);
  const hardwareGeo = mergeStrict(hwGeoms);

  // Bold 2-line 3D extruded beveled "AGRICULTURE" / "LAND" geometry
  const font = getSignboardFont();
  const lineOpts = {
    font,
    size: 6.5,
    depth: 0.55,
    curveSegments: 5,
    bevelEnabled: true,
    bevelThickness: 0.11,
    bevelSize: 0.085,
    bevelSegments: 2,
  };

  const line1 = new TextGeometry('AGRICULTURE', lineOpts);
  line1.computeBoundingBox();
  const b1 = line1.boundingBox!;
  const h1 = b1.max.y - b1.min.y;
  line1.translate(-(b1.min.x + b1.max.x) * 0.5, -(b1.min.y + b1.max.y) * 0.5, -b1.min.z);

  const line2 = new TextGeometry('LAND', lineOpts);
  line2.computeBoundingBox();
  const b2 = line2.boundingBox!;
  const h2 = b2.max.y - b2.min.y;
  line2.translate(-(b2.min.x + b2.max.x) * 0.5, -(b2.min.y + b2.max.y) * 0.5, -b2.min.z);

  const lineGap = Math.max(h1, h2) * 0.34;
  line1.translate(0, (h2 + lineGap) * 0.5, 0);
  line2.translate(0, -(h1 + lineGap) * 0.5, 0);

  const textGeo = mergeStrict([line1, line2]);
  textGeo.computeBoundingBox();
  const tb = textGeo.boundingBox!;
  const rawW = Math.max(0.01, tb.max.x - tb.min.x);
  const rawH = Math.max(0.01, tb.max.y - tb.min.y);

  const maxW = Math.max(6, plateWidth - 3.6);
  const maxH = Math.max(3, plateHeight - 2.8);
  const fitScale = Math.min(1, maxW / rawW, maxH / rawH);
  if (fitScale < 1) {
    textGeo.scale(fitScale, fitScale, 1);
    textGeo.computeBoundingBox();
  }

  const fb = textGeo.boundingBox!;
  const cx = (fb.min.x + fb.max.x) * 0.5;
  const cy = (fb.min.y + fb.max.y) * 0.5;
  // Seat 4cm into the front wood face so the 3D lettering sits solidly on the monument plate
  const mountZ = AGRI_PLATE_DEPTH * 0.5 - 0.04 - fb.min.z;
  textGeo.translate(-cx, -cy, mountZ);
  textGeo.computeVertexNormals();
  textGeo.computeBoundingSphere();

  return {
    boardGeo,
    frameGeo,
    postsGeo,
    hardwareGeo,
    textGeo,
    dispose: () => {
      boardGeo.dispose();
      frameGeo.dispose();
      postsGeo.dispose();
      hardwareGeo.dispose();
      textGeo.dispose();
    },
  };
}

/**
 * Creates true extruded, beveled 3D plot number geometry seated flush against
 * the front surface of a standard wooden plate in board-pivot space.
 */
export function createSignboardNumberGeometry(label: string): THREE.BufferGeometry {
  const font = getSignboardFont();

  const geo = new TextGeometry(label, {
    font,
    size: 4.35,
    depth: 0.34,
    curveSegments: 5,
    bevelEnabled: true,
    bevelThickness: 0.075,
    bevelSize: 0.058,
    bevelSegments: 2,
  });

  geo.computeBoundingBox();
  const bb = geo.boundingBox!;
  const rawW = Math.max(0.01, bb.max.x - bb.min.x);
  const rawH = Math.max(0.01, bb.max.y - bb.min.y);

  const maxW = BOARD_WIDTH - 1.7;
  const maxH = BOARD_HEIGHT - 1.35;
  const fitScale = Math.min(1, maxW / rawW, maxH / rawH);
  if (fitScale < 1) {
    geo.scale(fitScale, fitScale, 1);
    geo.computeBoundingBox();
  }

  const finalBB = geo.boundingBox!;
  const centerX = (finalBB.min.x + finalBB.max.x) * 0.5;
  const centerY = (finalBB.min.y + finalBB.max.y) * 0.5;
  // Seat 3cm into the front wood face so numerals belong physically to the plate
  const mountZ = BOARD_DEPTH * 0.5 - 0.03 - finalBB.min.z;

  geo.translate(-centerX, -centerY, mountZ);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();

  return geo;
}
