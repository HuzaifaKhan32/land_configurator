import * as THREE from 'three';

const ROAD_TEXTURE_URL = '/models/road.webp';
const PLOT_GREENERY_TEXTURE_URL = '/models/plot-greenery.webp';
const AGRICULTURE_TEXTURE_URL = '/models/agriculture-farm.webp';

let sharedRoadBaseTexture: THREE.Texture | null = null;
const pendingRoadClones = new Set<THREE.Texture>();
let sharedPlotGreeneryTexture: THREE.Texture | null = null;
let sharedAgricultureFarmTexture: THREE.Texture | null = null;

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
    }
    return current;
  }

  const texture = new THREE.TextureLoader().load(url, (loaded) => {
    loaded.needsUpdate = true;
    onLoad?.();
  });
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = anisotropy;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  return texture;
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

function getSharedRoadBaseTexture(): THREE.Texture {
  if (sharedRoadBaseTexture) {
    return sharedRoadBaseTexture;
  }

  const texture = new THREE.TextureLoader().load(ROAD_TEXTURE_URL, (loaded) => {
    loaded.needsUpdate = true;
    for (const clone of pendingRoadClones) {
      clone.image = loaded.image;
      clone.needsUpdate = true;
    }
    pendingRoadClones.clear();
  });
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  sharedRoadBaseTexture = texture;
  return texture;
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
  float w = max(fw * 1.6, 0.025);
  float lo = max(-halfW, dist - 0.5 * w);
  float hi = min(halfW, dist + 0.5 * w);
  return pow(max(0.0, hi - lo) / w, 0.92);
}

float roadAADash(float along, float dashLen, float gapLen, float fwY) {
  float period = dashLen + gapLen;
  float w = max(fwY * 1.55, 0.025);
  float phase = mod(along, period) - period * 0.5;
  float halfDash = dashLen * 0.5;
  float lo = max(-halfDash, phase - 0.5 * w);
  float hi = min(halfDash, phase + 0.5 * w);
  float cov = max(0.0, hi - lo) / w;
  float avgCov = dashLen / period;
  float fade = smoothstep(period * 0.6, period * 1.15, w);
  return mix(cov, avgCov, fade);
}

float planDashSeg(vec2 p, vec2 a, vec2 dir, float segLen, float dashLen, float gapLen) {
  vec2 rel = p - a;
  float along = dot(rel, dir);
  float lat = dot(rel, vec2(-dir.y, dir.x));
  float inSeg = smoothstep(2.5, 3.3, along) * (1.0 - smoothstep(segLen - 3.3, segLen - 2.5, along));
  float fwX = max(fwidth(lat), 1e-4);
  float fwY = max(fwidth(along), 1e-4);
  return roadAAStrip(lat, 0.14, fwX) * roadAADash(along, dashLen, gapLen, fwY) * inSeg;
}
`;

/**
 * Creates a matte asphalt MeshStandardMaterial using the shared compressed road texture,
 * with coverage-preserving analytic fwidth() road markings baked directly into the shader
 * to eliminate mobile Z-fighting and sub-pixel line aliasing.
 */
export function createMarkedAsphaltRoadMaterial(
  mode: RoadMarkingMode
): { material: THREE.MeshStandardMaterial; texture: THREE.Texture; dispose: () => void } {
  const base = createAsphaltRoadMaterial(1, 1);
  const { material } = base;

  material.customProgramCacheKey = () => `asphalt-road-markings-${mode}-v1`;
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
if (vRoadCoord.w > 0.5) {
  float startMask = smoothstep(-0.25, 0.25, vRoadCoord.y);
  float fwX = max(fwidth(vRoadCoord.x), 1e-4);
  float fwY = max(fwidth(vRoadCoord.y), 1e-4);
  float centerMask = roadAAStrip(vRoadCoord.x, 0.16, fwX) * roadAADash(vRoadCoord.y, 3.4, 5.0, fwY);
  float edgePos = max(1.2, vRoadCoord.z - 0.55);
  float edgeDist = abs(vRoadCoord.x) - edgePos;
  float edgeMask = roadAAStrip(edgeDist, 0.14, fwX);
  float markAlpha = clamp(max(centerMask, edgeMask) * startMask, 0.0, 1.0);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.891, 0.859, 0.781), markAlpha);
}`
          : /* glsl */ `
#include <map_fragment>
if (vRoadCoord.w > 0.5) {
  float segLen = vRoadCoord.z;
  float inset = min(1.8, segLen * 0.2);
  float endDist = min(vRoadCoord.y, segLen - vRoadCoord.y);
  float endMask = smoothstep(inset - 0.15, inset + 0.15, endDist);
  float fwX = max(fwidth(vRoadCoord.x), 1e-4);
  float fwY = max(fwidth(vRoadCoord.y), 1e-4);
  float centerMask = roadAAStrip(vRoadCoord.x, 0.11, fwX) * roadAADash(vRoadCoord.y, 2.2, 2.8, fwY) * endMask;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.891, 0.859, 0.781), clamp(centerMask, 0.0, 1.0));
}`;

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
varying vec3 vRoadWorldPos;
varying float vRoadTopMask;`
        )
        .replace(
          '#include <beginnormal_vertex>',
          `#include <beginnormal_vertex>
vRoadTopMask = step(0.7, normalize(mat3(modelMatrix) * objectNormal).y);`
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
if (vRoadTopMask > 0.5) {
  vec2 p = vRoadWorldPos.xz;
  float d1 = planDashSeg(p, vec2(-91.0, -155.5), vec2(0.85458, 0.51932), 76.06, 3.4, 5.1);
  float d2 = planDashSeg(p, vec2(-12.0, -111.0), vec2(0.99852, -0.05427), 92.14, 3.4, 5.1);
  float d3 = planDashSeg(p, vec2(43.15, -90.0), vec2(0.0, 1.0), 266.0, 3.4, 5.4);
  float d4 = planDashSeg(p, vec2(136.2, -78.0), vec2(0.0, 1.0), 243.0, 3.4, 5.4);
  float m = max(max(d1, d2), max(d3, d4));
  float lblKeep =
    smoothstep(15.2, 16.5, length(p - vec2(-62.0, -137.5))) *
    smoothstep(15.2, 16.5, length(p - vec2(24.0, -111.5))) *
    smoothstep(15.2, 16.5, length(p - vec2(43.15, -12.0))) *
    smoothstep(15.2, 16.5, length(p - vec2(43.15, 108.0))) *
    smoothstep(15.2, 16.5, length(p - vec2(136.2, -15.0))) *
    smoothstep(15.2, 16.5, length(p - vec2(136.2, 95.0)));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.891, 0.859, 0.781), clamp(m * lblKeep, 0.0, 1.0));
}`
          : /* glsl */ `
#include <map_fragment>
if (vRoadTopMask > 0.5) {
  vec2 rel = vRoadWorldPos.xz - vec2(-295.92, -9.85);
  float along = dot(rel, vec2(0.75808, -0.65215));
  float lat = dot(rel, vec2(0.65215, 0.75808));
  float inSpan = smoothstep(-0.2, 0.2, along) * (1.0 - smoothstep(304.9, 305.3, along));
  float fwX = max(fwidth(lat), 1e-4);
  float fwY = max(fwidth(along), 1e-4);
  float dashEndKeep = smoothstep(2.6, 3.2, along) * (1.0 - smoothstep(302.8, 303.4, along));
  float skip1 = smoothstep(15.2, 16.5, length(vRoadWorldPos.xz - vec2(-146.0, -137.0)));
  float skip2 = smoothstep(15.2, 16.5, length(vRoadWorldPos.xz - vec2(-92.0, -184.0)));
  float skip3 = smoothstep(15.2, 16.5, length(vRoadWorldPos.xz - vec2(-93.2, -157.5)));
  float dashKeep = dashEndKeep * skip1 * skip2 * skip3;
  float edgeKeep = skip3;
  float centerMask = roadAAStrip(lat, 0.16, fwX) * roadAADash(along, 3.4, 5.0, fwY) * dashKeep;
  float edgeDist = abs(lat) - (7.25 - 0.55);
  float edgeMask = roadAAStrip(edgeDist, 0.14, fwX) * edgeKeep;
  float markAlpha = clamp(max(centerMask, edgeMask) * inSpan, 0.0, 1.0);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.891, 0.859, 0.781), markAlpha);
}`;

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
varying vec3 vRoadWorldPos;
varying float vRoadTopMask;
${ROAD_MARKING_COMMON_GLSL}`
        )
        .replace('#include <map_fragment>', planOrCubeFragment);
    }
  };
  material.needsUpdate = true;

  return base;
}

/**
 * Creates a matte asphalt MeshStandardMaterial using the shared compressed road texture.
 */
export function createAsphaltRoadMaterial(
  repeatX = 1,
  repeatY = 1
): { material: THREE.MeshStandardMaterial; texture: THREE.Texture; dispose: () => void } {
  const texture = createAsphaltRoadTexture(repeatX, repeatY);

  const material = new THREE.MeshStandardMaterial({
    color: '#9ea4aa',
    map: texture,
    roughness: 0.86,
    metalness: 0.04,
    flatShading: false,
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
