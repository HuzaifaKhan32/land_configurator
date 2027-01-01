'use client';

import { memo, useEffect, useMemo, useRef, type MutableRefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

interface ArrivalCloudLayerProps {
  isArrivalActive: boolean;
  arrivalProgressRef: MutableRefObject<number>;
  isMobile: boolean;
  targetCenter: [number, number, number];
}

interface CloudSpec {
  x: number;
  y: number;
  z: number;
  scaleX: number;
  scaleZ: number;
  rotY: number;
  driftSpeed: number;
  baseOpacity: number;
}

const noopRaycast = () => null;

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
 * Generates one soft 256x256 organic multi-lobe cloud puff texture with smooth
 * radial feathering (zero hard square edges, zero second WebGL canvas).
 */
function createCloudPuffTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const rng = createRng(90421);

  // Soft base daylight cloud halo
  const baseGrad = ctx.createRadialGradient(128, 128, 12, 128, 128, 118);
  baseGrad.addColorStop(0.0, 'rgba(255, 250, 240, 0.72)');
  baseGrad.addColorStop(0.45, 'rgba(248, 240, 224, 0.44)');
  baseGrad.addColorStop(0.76, 'rgba(235, 220, 196, 0.14)');
  baseGrad.addColorStop(1.0, 'rgba(235, 220, 196, 0.0)');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, size, size);

  // Layered soft organic cloud lobes for natural altitude depth
  for (let i = 0; i < 18; i++) {
    const ang = rng() * Math.PI * 2;
    const dist = rng() * 58;
    const cx = 128 + Math.cos(ang) * dist;
    const cy = 128 + Math.sin(ang) * dist * 0.78;
    const r = 34 + rng() * 44;
    const g = ctx.createRadialGradient(cx, cy - r * 0.12, r * 0.08, cx, cy, r);
    const alpha = 0.22 + rng() * 0.22;
    const warm = rng() > 0.5;
    g.addColorStop(0.0, warm ? `rgba(255, 252, 245, ${alpha})` : `rgba(244, 232, 210, ${alpha})`);
    g.addColorStop(0.55, `rgba(242, 228, 204, ${alpha * 0.48})`);
    g.addColorStop(1.0, 'rgba(242, 228, 204, 0.0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

function buildCloudSpecs(isMobile: boolean): CloudSpec[] {
  const rng = createRng(33187);
  const specs: CloudSpec[] = [];
  const lowerCount = isMobile ? 6 : 10;
  const upperCount = isMobile ? 4 : 8;

  // Lower deck (y = 265..345) framing the landscape below
  for (let i = 0; i < lowerCount; i++) {
    const ang = (i / lowerCount) * Math.PI * 2 + (rng() - 0.5) * 0.45;
    const rad = i < 2 ? 40 + rng() * 160 : 210 + rng() * 620;
    specs.push({
      x: Math.cos(ang) * rad,
      y: 265 + rng() * 80,
      z: Math.sin(ang) * rad,
      scaleX: 460 + rng() * 440,
      scaleZ: 340 + rng() * 340,
      rotY: rng() * Math.PI * 2,
      driftSpeed: 4 + rng() * 6,
      baseOpacity: 0.72 + rng() * 0.24,
    });
  }

  // Upper deck (y = 370..455) directly crossed during satellite descent
  for (let i = 0; i < upperCount; i++) {
    const ang = (i / upperCount) * Math.PI * 2 + (rng() - 0.5) * 0.5;
    const rad = i < 3 ? 25 + rng() * 190 : 180 + rng() * 660;
    specs.push({
      x: Math.cos(ang) * rad,
      y: 370 + rng() * 85,
      z: Math.sin(ang) * rad,
      scaleX: 520 + rng() * 480,
      scaleZ: 380 + rng() * 360,
      rotY: rng() * Math.PI * 2,
      driftSpeed: 5 + rng() * 7,
      baseOpacity: 0.78 + rng() * 0.22,
    });
  }

  return specs;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * High-altitude atmospheric cloud deck living inside the single existing Three.js
 * canvas. Renders strictly during the satellite arrival descent, then sets
 * visible = false for literally 0 draw calls and 0 GPU cost afterward.
 */
export const ArrivalCloudLayer = memo(function ArrivalCloudLayer({
  isArrivalActive,
  arrivalProgressRef,
  isMobile,
  targetCenter,
}: ArrivalCloudLayerProps) {
  const groupRef = useRef<THREE.Group>(null);
  const meshRefs = useRef<Array<THREE.Mesh | null>>([]);
  const timeRef = useRef(0);

  const specs = useMemo(() => buildCloudSpecs(isMobile), [isMobile]);

  const assets = useMemo(() => {
    const geometry = new THREE.PlaneGeometry(1, 1, 1, 1);
    geometry.rotateX(-Math.PI / 2);
    const texture = createCloudPuffTexture();
    const materials = specs.map(
      (s) =>
        new THREE.MeshBasicMaterial({
          map: texture,
          transparent: true,
          opacity: s.baseOpacity * 0.88,
          depthWrite: false,
          side: THREE.DoubleSide,
          fog: true,
        })
    );
    return { geometry, texture, materials };
  }, [specs]);

  useEffect(() => {
    return () => {
      assets.geometry.dispose();
      assets.texture.dispose();
      assets.materials.forEach((m) => m.dispose());
    };
  }, [assets]);

  useFrame((_, delta) => {
    const grp = groupRef.current;
    if (!grp) return;

    const u = arrivalProgressRef.current;
    if (!isArrivalActive || u >= 0.76) {
      if (grp.visible) grp.visible = false;
      return;
    }

    if (!grp.visible) grp.visible = true;
    timeRef.current += Math.min(Math.max(delta, 0), 0.05);

    // Rich presence while above clouds (0..0.25), smoothly parting (0.25..0.72)
    const revealFade = 1 - smoothstep(0.24, 0.72, u);
    const spreadOut = 1 + smoothstep(0.20, 0.74, u) * 0.42;

    for (let i = 0; i < specs.length; i++) {
      const s = specs[i];
      const mat = assets.materials[i];
      const mesh = meshRefs.current[i];
      if (!mesh || !mat) continue;

      mat.opacity = s.baseOpacity * 0.88 * revealFade;
      mesh.position.x = s.x * spreadOut + Math.sin(timeRef.current * 0.08 + i) * 18 + timeRef.current * s.driftSpeed * 0.6;
      mesh.position.z = s.z * spreadOut + Math.cos(timeRef.current * 0.06 + i * 1.4) * 12;
    }
  });

  if (!isArrivalActive) return null;

  return (
    <group
      ref={groupRef}
      name="ArrivalCloudLayer"
      position={[targetCenter[0], 0, targetCenter[2]]}
      renderOrder={3}
    >
      {specs.map((s, idx) => (
        <mesh
          key={idx}
          ref={(el) => {
            meshRefs.current[idx] = el;
          }}
          geometry={assets.geometry}
          material={assets.materials[idx]}
          position={[s.x, s.y, s.z]}
          rotation={[0, s.rotY, 0]}
          scale={[s.scaleX, 1, s.scaleZ]}
          frustumCulled={false}
          raycast={noopRaycast}
        />
      ))}
    </group>
  );
});
