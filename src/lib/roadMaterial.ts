import * as THREE from 'three';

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

/**
 * Generates a seamless 512x512 light-medium sunlit asphalt texture with subtle
 * tonal patches and fine mineral aggregate speckles.
 */
export function createAsphaltRoadTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#787f88';
  ctx.fillRect(0, 0, size, size);

  const rng = createRng(482917);

  // Subtle weathered tonal blotches wrapped across edges for seamless tiling
  for (let i = 0; i < 140; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 14 + rng() * 34;
    ctx.fillStyle =
      rng() < 0.5 ? 'rgba(102, 109, 118, 0.28)' : 'rgba(139, 146, 155, 0.24)';

    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        if (x + ox + r < 0 || x + ox - r > size || y + oy + r < 0 || y + oy - r > size) {
          continue;
        }
        ctx.beginPath();
        ctx.arc(x + ox, y + oy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Fine mineral aggregate speckles (1-2px light and dark grains)
  for (let i = 0; i < 6000; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const s = rng() < 0.72 ? 1 : 2;
    ctx.fillStyle =
      rng() < 0.45 ? 'rgba(185, 192, 200, 0.30)' : 'rgba(85, 92, 100, 0.28)';
    ctx.fillRect(x, y, s, s);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/**
 * Creates a matte asphalt MeshStandardMaterial using the procedural road texture.
 */
export function createAsphaltRoadMaterial(
  repeatX = 1,
  repeatY = 1
): { material: THREE.MeshStandardMaterial; texture: THREE.CanvasTexture } {
  const texture = createAsphaltRoadTexture();
  texture.repeat.set(repeatX, repeatY);

  const material = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    map: texture,
    roughness: 0.84,
    metalness: 0.02,
    flatShading: true,
  });

  return { material, texture };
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
