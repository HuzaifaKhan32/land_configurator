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
