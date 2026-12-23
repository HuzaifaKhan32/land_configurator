'use client';

import { useEffect, useMemo } from 'react';
import { useGLTF } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';

export const TREE_KIT_URL = '/models/tree.glb';

useGLTF.preload(TREE_KIT_URL, '/draco/', true);

export interface TreePart {
  geometry: THREE.BufferGeometry;
  material: THREE.MeshStandardMaterial;
}

export interface PalmTreeModel {
  bark: TreePart;
  leaf1: TreePart;
  leaf2: TreePart;
  leaf3: TreePart;
}

export interface BroadTreeModel {
  bark: TreePart;
  branch: TreePart;
  leaf: TreePart;
}

export interface TreeKitAssets {
  palm2: PalmTreeModel;
}

function findMeshNode(scene: THREE.Object3D, nodeName: string): THREE.Mesh {
  const direct = scene.getObjectByName(nodeName);
  if (direct instanceof THREE.Mesh && direct.geometry) {
    return direct;
  }
  let match: THREE.Mesh | null = null;
  scene.traverse((obj) => {
    if (!match && obj instanceof THREE.Mesh && obj.name === nodeName && obj.geometry) {
      match = obj;
    }
  });
  if (!match) {
    throw new Error(`[treeKit] Missing mesh node "${nodeName}" in ${TREE_KIT_URL}`);
  }
  return match;
}

function getBaseTexture(mesh: THREE.Mesh): THREE.Texture | null {
  const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
  if (mat instanceof THREE.MeshStandardMaterial && mat.map) {
    return mat.map;
  }
  return null;
}

/**
 * Lightweight loader for `public/models/tree.glb` initializing ONLY `palm2`
 * (bark + 3 alpha-cutout leaf tiers) so unused broadleaf/palm/grass WebGL
 * textures and materials are never allocated.
 */
export function useTreeKit(): TreeKitAssets {
  const gltf = useGLTF(TREE_KIT_URL, '/draco/', true);
  const { gl, size } = useThree();
  const isMobile = size.width < 640;

  const assets = useMemo<TreeKitAssets>(() => {
    const aniso = isMobile ? 4 : Math.min(gl.capabilities.getMaxAnisotropy(), 8);

    const makeMat = (
      sourceMesh: THREE.Mesh,
      isMask: boolean,
      roughness: number,
      tint: string
    ) => {
      const map = getBaseTexture(sourceMesh);
      if (map) {
        map.colorSpace = THREE.SRGBColorSpace;
        map.anisotropy = aniso;
        map.needsUpdate = true;
      }
      return new THREE.MeshStandardMaterial({
        color: tint,
        map,
        alphaTest: isMask ? 0.42 : 0,
        transparent: false,
        side: isMask ? THREE.DoubleSide : THREE.FrontSide,
        roughness,
        metalness: 0.0,
        envMapIntensity: 0.2,
      });
    };

    const p2b = findMeshNode(gltf.scene, 'Palm2_Bark');
    const p2l1 = findMeshNode(gltf.scene, 'Palm2_Leaf1');
    const p2l2 = findMeshNode(gltf.scene, 'Palm2_Leaf2');
    const p2l3 = findMeshNode(gltf.scene, 'Palm2_Leaf3');

    return {
      palm2: {
        bark: { geometry: p2b.geometry, material: makeMat(p2b, false, 0.94, '#d2c2ae') },
        leaf1: { geometry: p2l1.geometry, material: makeMat(p2l1, true, 0.86, '#dce8cc') },
        leaf2: { geometry: p2l2.geometry, material: makeMat(p2l2, true, 0.86, '#d2e0be') },
        leaf3: { geometry: p2l3.geometry, material: makeMat(p2l3, true, 0.86, '#c8d8b0') },
      },
    };
  }, [gltf.scene, gl, isMobile]);

  useEffect(() => {
    return () => {
      assets.palm2.bark.material.dispose();
      assets.palm2.leaf1.material.dispose();
      assets.palm2.leaf2.material.dispose();
      assets.palm2.leaf3.material.dispose();
    };
  }, [assets]);

  return assets;
}
