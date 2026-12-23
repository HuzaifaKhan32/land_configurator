'use client';

import { memo, useLayoutEffect, useRef } from 'react';
import * as THREE from 'three';
import type { BroadTreeModel, PalmTreeModel, TreePart } from '@/lib/natureKit';

const noopRaycast = () => null;

export interface TreeInstanceItem {
  matrix: THREE.Matrix4;
  color?: THREE.Color;
}

interface PalmInstancesProps {
  model: PalmTreeModel;
  items: TreeInstanceItem[];
  castShadow?: boolean;
}

export const PalmInstances = memo(function PalmInstances({
  model,
  items,
  castShadow = false,
}: PalmInstancesProps) {
  const barkRef = useRef<THREE.InstancedMesh>(null);
  const l1Ref = useRef<THREE.InstancedMesh>(null);
  const l2Ref = useRef<THREE.InstancedMesh>(null);
  const l3Ref = useRef<THREE.InstancedMesh>(null);

  useLayoutEffect(() => {
    const apply = (mesh: THREE.InstancedMesh | null, tint: boolean) => {
      if (!mesh) return;
      mesh.count = items.length;
      for (let i = 0; i < items.length; i++) {
        mesh.setMatrixAt(i, items[i].matrix);
        if (tint && items[i].color) {
          mesh.setColorAt(i, items[i].color!);
        }
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (tint && mesh.instanceColor) {
        mesh.instanceColor.needsUpdate = true;
      }
    };
    apply(barkRef.current, false);
    apply(l1Ref.current, true);
    apply(l2Ref.current, true);
    apply(l3Ref.current, true);
  }, [items]);

  if (items.length === 0) return null;
  const count = items.length;

  return (
    <>
      <instancedMesh
        ref={barkRef}
        args={[model.bark.geometry, model.bark.material, count]}
        castShadow={castShadow}
        receiveShadow
        frustumCulled={false}
        raycast={noopRaycast}
      />
      <instancedMesh
        ref={l1Ref}
        args={[model.leaf1.geometry, model.leaf1.material, count]}
        castShadow={castShadow}
        receiveShadow
        frustumCulled={false}
        raycast={noopRaycast}
      />
      <instancedMesh
        ref={l2Ref}
        args={[model.leaf2.geometry, model.leaf2.material, count]}
        castShadow={castShadow}
        receiveShadow
        frustumCulled={false}
        raycast={noopRaycast}
      />
      <instancedMesh
        ref={l3Ref}
        args={[model.leaf3.geometry, model.leaf3.material, count]}
        castShadow={castShadow}
        receiveShadow
        frustumCulled={false}
        raycast={noopRaycast}
      />
    </>
  );
});

interface BroadTreeInstancesProps {
  model: BroadTreeModel;
  items: TreeInstanceItem[];
  castShadow?: boolean;
}

export const BroadTreeInstances = memo(function BroadTreeInstances({
  model,
  items,
  castShadow = false,
}: BroadTreeInstancesProps) {
  const barkRef = useRef<THREE.InstancedMesh>(null);
  const branchRef = useRef<THREE.InstancedMesh>(null);
  const leafRef = useRef<THREE.InstancedMesh>(null);

  useLayoutEffect(() => {
    const apply = (mesh: THREE.InstancedMesh | null, tint: boolean) => {
      if (!mesh) return;
      mesh.count = items.length;
      for (let i = 0; i < items.length; i++) {
        mesh.setMatrixAt(i, items[i].matrix);
        if (tint && items[i].color) {
          mesh.setColorAt(i, items[i].color!);
        }
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (tint && mesh.instanceColor) {
        mesh.instanceColor.needsUpdate = true;
      }
    };
    apply(barkRef.current, false);
    apply(branchRef.current, false);
    apply(leafRef.current, true);
  }, [items]);

  if (items.length === 0) return null;
  const count = items.length;

  return (
    <>
      <instancedMesh
        ref={barkRef}
        args={[model.bark.geometry, model.bark.material, count]}
        castShadow={castShadow}
        receiveShadow
        frustumCulled={false}
        raycast={noopRaycast}
      />
      <instancedMesh
        ref={branchRef}
        args={[model.branch.geometry, model.branch.material, count]}
        castShadow={castShadow}
        receiveShadow
        frustumCulled={false}
        raycast={noopRaycast}
      />
      <instancedMesh
        ref={leafRef}
        args={[model.leaf.geometry, model.leaf.material, count]}
        castShadow={castShadow}
        receiveShadow
        frustumCulled={false}
        raycast={noopRaycast}
      />
    </>
  );
});

interface SinglePartInstancesProps {
  part: TreePart;
  items: TreeInstanceItem[];
  castShadow?: boolean;
}

export const SinglePartInstances = memo(function SinglePartInstances({
  part,
  items,
  castShadow = false,
}: SinglePartInstancesProps) {
  const meshRef = useRef<THREE.InstancedMesh>(null);

  useLayoutEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    mesh.count = items.length;
    for (let i = 0; i < items.length; i++) {
      mesh.setMatrixAt(i, items[i].matrix);
      if (items[i].color) {
        mesh.setColorAt(i, items[i].color!);
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) {
      mesh.instanceColor.needsUpdate = true;
    }
  }, [items]);

  if (items.length === 0) return null;

  return (
    <instancedMesh
      ref={meshRef}
      args={[part.geometry, part.material, items.length]}
      castShadow={castShadow}
      receiveShadow
      frustumCulled={false}
      raycast={noopRaycast}
    />
  );
});
