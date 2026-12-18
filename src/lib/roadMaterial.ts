import * as THREE from 'three';

const ROAD_TEXTURE_URL = '/models/road.webp';

let sharedRoadBaseTexture: THREE.Texture | null = null;
const pendingRoadClones = new Set<THREE.Texture>();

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
  texture.anisotropy = 4;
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
    color: '#d8dce0',
    map: texture,
    roughness: 0.88,
    metalness: 0.02,
    flatShading: true,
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
 */
export function applyWorldPlanarXZUVs(
  mesh: THREE.Mesh,
  tileMeters = 12,
  force = false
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

  for (let i = 0; i < posAttr.count; i++) {
    v.fromBufferAttribute(posAttr, i).applyMatrix4(worldMat);
    uvs[i * 2] = v.x / tileMeters;
    uvs[i * 2 + 1] = v.z / tileMeters;
  }

  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  if (!geometry.getAttribute('normal')) {
    geometry.computeVertexNormals();
  }
  return true;
}
