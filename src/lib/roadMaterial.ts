import * as THREE from 'three';

const ROAD_TEXTURE_URL = '/models/road.webp';
const PLOT_GREENERY_TEXTURE_URL = '/models/plot-greenery.webp';
const AGRICULTURE_TEXTURE_URL = '/models/agriculture-farm.webp';

let sharedRoadBaseTexture: THREE.Texture | null = null;
const pendingRoadClones = new Set<THREE.Texture>();
const pendingRoadListeners = new Set<() => void>();
let sharedPlotGreeneryTexture: THREE.Texture | null = null;
let sharedAgricultureFarmTexture: THREE.Texture | null = null;
const textureLoadPromises = new Map<string, Promise<void>>();

function loadSharedTextureWithPromise(
  url: string,
  anisotropy: number,
  onLoad?: () => void
): THREE.Texture {
  const texture = new THREE.Texture();
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = anisotropy;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;

  const promise = new Promise<void>((resolve) => {
    const loader = new THREE.TextureLoader();
    loader.load(
      url,
      (loaded) => {
        texture.image = loaded.image;
        texture.needsUpdate = true;
        onLoad?.();
        if (url === ROAD_TEXTURE_URL) {
          for (const clone of pendingRoadClones) {
            clone.image = loaded.image;
            clone.needsUpdate = true;
          }
          pendingRoadClones.clear();
          for (const fn of pendingRoadListeners) fn();
          pendingRoadListeners.clear();
        }
        resolve();
      },
      undefined,
      () => {
        if (url === ROAD_TEXTURE_URL) {
          pendingRoadListeners.clear();
        }
        resolve();
      }
    );
  });

  textureLoadPromises.set(url, promise);
  return texture;
}

function getSharedLandTexture(
  url: string,
  current: THREE.Texture | null,
  anisotropy: number,
  onLoad?: () => void
): THREE.Texture {
  if (current) {
    if (current.anisotropy !== anisotropy) {
      current.anisotropy = anisotropy;
      current.needsUpdate = true;
    }
    if (current.image) {
      onLoad?.();
    } else if (onLoad) {
      void textureLoadPromises.get(url)?.then(() => onLoad());
    }
    return current;
  }

  return loadSharedTextureWithPromise(url, anisotropy, onLoad);
}

/**
 * Returns the shared seamless warm sandy-ochre plot ground texture with scattered natural greenery.
 */
export function getPlotGreeneryTexture(anisotropy = 4, onLoad?: () => void): THREE.Texture {
  sharedPlotGreeneryTexture = getSharedLandTexture(
    PLOT_GREENERY_TEXTURE_URL,
    sharedPlotGreeneryTexture,
    anisotropy,
    onLoad
  );
  return sharedPlotGreeneryTexture;
}

/**
 * Returns the shared seamless irrigated crop-row agriculture farmland texture.
 */
export function getAgricultureFarmTexture(anisotropy = 4, onLoad?: () => void): THREE.Texture {
  sharedAgricultureFarmTexture = getSharedLandTexture(
    AGRICULTURE_TEXTURE_URL,
    sharedAgricultureFarmTexture,
    anisotropy,
    onLoad
  );
  return sharedAgricultureFarmTexture;
}

function getSharedRoadBaseTexture(anisotropy = 4, onLoad?: () => void): THREE.Texture {
  if (sharedRoadBaseTexture) {
    if (sharedRoadBaseTexture.image) {
      onLoad?.();
    } else if (onLoad) {
      pendingRoadListeners.add(onLoad);
    }
    return sharedRoadBaseTexture;
  }

  if (onLoad) {
    pendingRoadListeners.add(onLoad);
  }
  sharedRoadBaseTexture = loadSharedTextureWithPromise(ROAD_TEXTURE_URL, anisotropy);
  return sharedRoadBaseTexture;
}

/**
 * Preloads all 3 shared ground & road textures once and resolves when every
 * texture has finished decoding (or errored, never rejecting) so the loading
 * screen stays up until textures are actually ready on the GPU.
 */
export function preloadSceneTextures(anisotropy = 4): Promise<void> {
  getPlotGreeneryTexture(anisotropy);
  getAgricultureFarmTexture(anisotropy);
  getSharedRoadBaseTexture(anisotropy);
  return Promise.all([
    textureLoadPromises.get(PLOT_GREENERY_TEXTURE_URL) ?? Promise.resolve(),
    textureLoadPromises.get(AGRICULTURE_TEXTURE_URL) ?? Promise.resolve(),
    textureLoadPromises.get(ROAD_TEXTURE_URL) ?? Promise.resolve(),
  ]).then(() => undefined);
}

/**
 * Returns the shared seamless asphalt road texture (or a lightweight repeat-cloned wrapper).
 */
export function createAsphaltRoadTexture(repeatX = 1, repeatY = 1): THREE.Texture {
  const base = getSharedRoadBaseTexture();
  if (repeatX === 1 && repeatY === 1) {
    return base;
  }
  const clone = base.clone();
  clone.wrapS = THREE.RepeatWrapping;
  clone.wrapT = THREE.RepeatWrapping;
  clone.repeat.set(repeatX, repeatY);
  clone.anisotropy = 4;
  clone.colorSpace = THREE.SRGBColorSpace;
  if (base.image) {
    clone.needsUpdate = true;
  } else {
    pendingRoadClones.add(clone);
  }
  return clone;
}

export type RoadMarkingMode = 'outer' | 'society' | 'cube427' | 'plan';

const ROAD_MARKING_COMMON_GLSL = /* glsl */ `
float roadAAStrip(float dist, float halfW, float fw) {
  float w = max(fw * 2.0, 0.035);
  float lo = max(-halfW, dist - 0.5 * w);
  float hi = min(halfW, dist + 0.5 * w);
  float cov = clamp(max(0.0, hi - lo) / w, 0.0, 1.0);
  // Smoothly attenuate sub-pixel markings at far mobile zoom to eliminate shimmer
  float fade = 1.0 - smoothstep(halfW * 4.5, halfW * 11.0, w);
  return cov * fade;
}

float roadAADash(float along, float dashLen, float gapLen, float fwY) {
  float period = dashLen + gapLen;
  float w = max(fwY * 1.7, 0.035);
  float phase = mod(along, period) - period * 0.5;
  float halfDash = dashLen * 0.5;
  float lo = max(-halfDash, phase - 0.5 * w);
  float hi = min(halfDash, phase + 0.5 * w);
  float cov = clamp(max(0.0, hi - lo) / w, 0.0, 1.0);
  float avgCov = dashLen / period;
  float fade = smoothstep(period * 0.55, period * 1.1, w);
  return mix(cov, avgCov, fade);
}

float planDashSeg(vec2 p, vec2 a, vec2 dir, float segLen, float dashLen, float gapLen) {
  vec2 rel = p - a;
  float along = dot(rel, dir);
  float lat = dot(rel, vec2(-dir.y, dir.x));
  float inSeg = smoothstep(2.6, 3.6, along) * (1.0 - smoothstep(segLen - 3.6, segLen - 2.6, along));
  float fwX = max(length(vec2(dFdx(lat), dFdy(lat))), 1e-4);
  float fwY = max(length(vec2(dFdx(along), dFdy(along))), 1e-4);
  return roadAAStrip(lat, 0.18, fwX) * roadAADash(along, dashLen, gapLen, fwY) * inSeg;
}
`;

/**
 * Creates a matte asphalt MeshStandardMaterial using the shared compressed road texture,
 * with coverage-preserving analytic road markings baked directly into the shader
 * to eliminate mobile Z-fighting and sub-pixel line aliasing.
 */
export function createMarkedAsphaltRoadMaterial(
  mode: RoadMarkingMode,
  isMobile = false
): { material: THREE.MeshStandardMaterial | THREE.MeshLambertMaterial; texture: THREE.Texture; dispose: () => void } {
  const base = createAsphaltRoadMaterial(1, 1, isMobile);
  const { material } = base;

  material.customProgramCacheKey = () =>
    `asphalt-road-markings-${mode}-${isMobile ? 'mobile' : 'desktop'}-v7`;
  material.onBeforeCompile = (shader) => {
    if (mode === 'outer' || mode === 'society') {
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
attribute vec4 aRoadCoord;
varying vec4 vRoadCoord;`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
vRoadCoord = aRoadCoord;`
        );

      const markingFragment =
        mode === 'outer'
          ? /* glsl */ `
#include <map_fragment>
float fwX = max(length(vec2(dFdx(vRoadCoord.x), dFdy(vRoadCoord.x))), 1e-4);
float fwY = max(length(vec2(dFdx(vRoadCoord.y), dFdy(vRoadCoord.y))), 1e-4);
float startMask = smoothstep(-0.25, 0.25, vRoadCoord.y);
float centerMask = roadAAStrip(vRoadCoord.x, 0.18, fwX) * roadAADash(vRoadCoord.y, 3.4, 5.0, fwY);
float markAlpha = clamp(centerMask * startMask * step(0.5, vRoadCoord.w), 0.0, 1.0);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.891, 0.859, 0.781), markAlpha);`
          : /* glsl */ `
#include <map_fragment>
float fwX = max(length(vec2(dFdx(vRoadCoord.x), dFdy(vRoadCoord.x))), 1e-4);
float fwY = max(length(vec2(dFdx(vRoadCoord.y), dFdy(vRoadCoord.y))), 1e-4);
float segLen = vRoadCoord.z;
float inset = min(1.8, segLen * 0.2);
float endDist = min(vRoadCoord.y, segLen - vRoadCoord.y);
float endMask = smoothstep(inset - 0.15, inset + 0.15, endDist);
float centerMask = roadAAStrip(vRoadCoord.x, 0.12, fwX) * roadAADash(vRoadCoord.y, 2.2, 2.8, fwY) * endMask;
float markAlpha = clamp(centerMask * step(0.5, vRoadCoord.w), 0.0, 1.0);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.891, 0.859, 0.781), markAlpha);`;

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
varying vec4 vRoadCoord;
${ROAD_MARKING_COMMON_GLSL}`
        )
        .replace('#include <map_fragment>', markingFragment);
    } else {
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
varying vec3 vRoadWorldPos;`
        )
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
vec4 roadWp = modelMatrix * vec4(transformed, 1.0);
vRoadWorldPos = roadWp.xyz;`
        );

      const planOrCubeFragment =
        mode === 'plan'
          ? /* glsl */ `
#include <map_fragment>
vec2 p = vRoadWorldPos.xz;
float topMask = smoothstep(0.18, 0.23, vRoadWorldPos.y);
// Two carriageway centerlines flanking the first Main Gate median (Plane.914)
float d1L = planDashSeg(p, vec2(-88.83, -159.60), vec2(0.84923, 0.52802), 67.5, 3.4, 5.1);
float d1R = planDashSeg(p, vec2(-92.79, -153.24), vec2(0.84923, 0.52802), 67.5, 3.4, 5.1);
// Two carriageway centerlines flanking the 60ft North boulevard seedbeds (Plane.022, in front of Plots 1, 26 & 27)
float d2N = planDashSeg(p, vec2(-6.67, -109.16), vec2(0.99467, -0.10314), 90.0, 3.4, 5.1);
float d2S = planDashSeg(p, vec2(-5.79, -100.66), vec2(0.99467, -0.10314), 90.0, 3.4, 5.1);
// Central 30ft spine & East 30ft road
float d3 = planDashSeg(p, vec2(43.12, -100.0), vec2(0.0, 1.0), 281.0, 3.4, 5.4);
float d4 = planDashSeg(p, vec2(136.45, -85.0), vec2(0.0, 1.0), 251.0, 3.4, 5.4);
// Continuing internal 30ft perimeter & wing roads (trimmed strictly inside each road)
float d5 = planDashSeg(p, vec2(91.1, -111.8), vec2(0.87355, 0.48673), 51.0, 3.4, 5.4);
float d6 = planDashSeg(p, vec2(133.5, 170.2), vec2(-0.97902, 0.20379), 133.0, 3.4, 5.4);
float d7 = planDashSeg(p, vec2(3.0, 197.6), vec2(-0.93047, 0.36637), 96.0, 3.4, 5.4);
float d8 = planDashSeg(p, vec2(-92.8, 229.8), vec2(-0.36072, -0.93267), 94.0, 3.4, 5.4);
float d9 = planDashSeg(p, vec2(-116.9, 129.3), vec2(0.98607, 0.16630), 47.0, 3.4, 5.4);
float d10 = planDashSeg(p, vec2(-64.6, 133.1), vec2(0.15819, -0.98741), 226.0, 3.4, 5.4);
float m = max(max(max(d1L, d1R), max(d2N, d2S)), max(max(d3, d4), max(max(d5, d6), max(max(d7, d8), max(d9, d10)))));
float lblKeep =
  smoothstep(15.2, 16.5, length(p - vec2(43.15, -12.0))) *
  smoothstep(15.2, 16.5, length(p - vec2(43.15, 108.0))) *
  smoothstep(15.2, 16.5, length(p - vec2(136.45, -15.0))) *
  smoothstep(15.2, 16.5, length(p - vec2(136.45, 95.0))) *
  smoothstep(15.2, 16.5, length(p - vec2(-44.5, -2.0))) *
  smoothstep(15.2, 16.5, length(p - vec2(-58.0, 82.0))) *
  smoothstep(15.2, 16.5, length(p - vec2(72.0, 185.0))) *
  smoothstep(15.2, 16.5, length(p - vec2(-46.0, 218.0))) *
  smoothstep(15.2, 16.5, length(p - vec2(-114.0, 179.0)));
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.891, 0.859, 0.781), clamp(m * lblKeep * topMask, 0.0, 1.0));`
          : /* glsl */ `
#include <map_fragment>
float topMask = smoothstep(0.22, 0.27, vRoadWorldPos.y);
vec2 rel = vRoadWorldPos.xz - vec2(-295.92, -9.85);
float along = dot(rel, vec2(0.75808, -0.65215));
float lat = dot(rel, vec2(0.65215, 0.75808));
float inSpan = smoothstep(-0.2, 0.2, along) * (1.0 - smoothstep(304.9, 305.3, along));
float fwX = max(length(vec2(dFdx(lat), dFdy(lat))), 1e-4);
float fwY = max(length(vec2(dFdx(along), dFdy(along))), 1e-4);
float dashEndKeep = smoothstep(0.0, 0.5, along) * (1.0 - smoothstep(304.7, 305.2, along));
float skip1 = smoothstep(13.8, 15.0, length(vRoadWorldPos.xz - vec2(-146.0, -137.0)));
float skip2 = smoothstep(13.8, 15.0, length(vRoadWorldPos.xz - vec2(-92.0, -184.0)));
float skip3 = smoothstep(15.2, 16.5, length(vRoadWorldPos.xz - vec2(-93.2, -157.5)));
float dashKeep = dashEndKeep * skip1 * skip2 * skip3;
float centerMask = roadAAStrip(lat, 0.18, fwX) * roadAADash(along, 3.4, 5.0, fwY) * dashKeep;
float markAlpha = clamp(centerMask * inSpan * topMask, 0.0, 1.0);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.891, 0.859, 0.781), markAlpha);`;

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
varying vec3 vRoadWorldPos;
${ROAD_MARKING_COMMON_GLSL}`
        )
        .replace('#include <map_fragment>', planOrCubeFragment);
    }
  };
  material.needsUpdate = true;

  return base;
}

/**
 * Creates a matte asphalt MeshStandardMaterial (or lightweight MeshLambertMaterial on mobile)
 * using the shared compressed road texture.
 */
export function createAsphaltRoadMaterial(
  repeatX = 1,
  repeatY = 1,
  isMobile = false
): { material: THREE.MeshStandardMaterial | THREE.MeshLambertMaterial; texture: THREE.Texture; dispose: () => void } {
  const texture = createAsphaltRoadTexture(repeatX, repeatY);

  const material = isMobile
    ? new THREE.MeshLambertMaterial({
        color: '#9ea4aa',
        map: texture,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -2,
      })
    : new THREE.MeshStandardMaterial({
        color: '#9ea4aa',
        map: texture,
        roughness: 0.86,
        metalness: 0.04,
        flatShading: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -2,
      });

  return {
    material,
    texture,
    dispose: () => {
      material.dispose();
      if (texture !== sharedRoadBaseTexture) {
        pendingRoadClones.delete(texture);
        texture.dispose();
      }
    },
  };
}

/**
 * Projects world-space planar XZ UVs onto meshes that lack TEXCOORD_0
 * (or when force=true) so tiled textures render cleanly without stretching.
 * Optional `angleRad`, `offsetU`, and `offsetV` rotate/shift the UV grid per parcel.
 */
export function applyWorldPlanarXZUVs(
  mesh: THREE.Mesh,
  tileMeters = 12,
  force = false,
  angleRad = 0,
  offsetU = 0,
  offsetV = 0
): boolean {
  const geometry = mesh.geometry;
  if (!geometry || (!force && geometry.getAttribute('uv'))) {
    return false;
  }

  const posAttr = geometry.getAttribute('position');
  if (!posAttr) {
    return false;
  }

  mesh.updateWorldMatrix(true, false);
  const worldMat = mesh.matrixWorld;
  const v = new THREE.Vector3();
  const uvs = new Float32Array(posAttr.count * 2);

  if (angleRad !== 0) {
    const cos = Math.cos(angleRad);
    const sin = Math.sin(angleRad);
    for (let i = 0; i < posAttr.count; i++) {
      v.fromBufferAttribute(posAttr, i).applyMatrix4(worldMat);
      uvs[i * 2] = (v.x * cos - v.z * sin) / tileMeters + offsetU;
      uvs[i * 2 + 1] = (v.x * sin + v.z * cos) / tileMeters + offsetV;
    }
  } else {
    for (let i = 0; i < posAttr.count; i++) {
      v.fromBufferAttribute(posAttr, i).applyMatrix4(worldMat);
      uvs[i * 2] = v.x / tileMeters + offsetU;
      uvs[i * 2 + 1] = v.z / tileMeters + offsetV;
    }
  }

  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  if (!geometry.getAttribute('normal')) {
    geometry.computeVertexNormals();
  }
  return true;
}
