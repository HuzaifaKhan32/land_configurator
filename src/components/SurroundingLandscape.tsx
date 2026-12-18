'use client';

import { memo, useEffect, useMemo } from 'react';
import * as THREE from 'three';
import type { SceneBoundsInfo } from '@/types/plot';

interface SurroundingLandscapeProps {
  sceneBounds: SceneBoundsInfo;
}

const COMPOUND_PAD = 10;

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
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

let cachedMeadowTexture: THREE.CanvasTexture | null = null;

/**
 * Generates (once) a seamless 512x512 procedural grass meadow albedo texture so the
 * countryside terrain looks organic and grassy up close as well as from above.
 */
function createMeadowGrassTexture(): THREE.CanvasTexture {
  if (cachedMeadowTexture) {
    return cachedMeadowTexture;
  }

  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#5a833b';
  ctx.fillRect(0, 0, size, size);

  const rng = createRng(918273);

  // Soft organic meadow patches
  for (let i = 0; i < 160; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 18 + rng() * 44;
    const shade = rng();
    ctx.fillStyle =
      shade < 0.35
        ? 'rgba(66, 108, 42, 0.24)'
        : shade < 0.7
          ? 'rgba(105, 148, 60, 0.2)'
          : 'rgba(128, 152, 68, 0.14)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fine grass blade strokes
  for (let i = 0; i < 1800; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const len = 3 + rng() * 6;
    const tilt = (rng() - 0.5) * 3;
    const g = 110 + Math.floor(rng() * 58);
    const r = 64 + Math.floor(rng() * 45);
    const b = 36 + Math.floor(rng() * 24);
    ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, 0.55)`;
    ctx.lineWidth = 1 + rng() * 0.8;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + tilt, y - len);
    ctx.stroke();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(58, 58);
  texture.anisotropy = 4;
  texture.colorSpace = THREE.SRGBColorSpace;
  cachedMeadowTexture = texture;
  return texture;
}

/**
 * Computes terrain elevation (meters) outside the compound walls.
 * Strictly recessed (-0.18m) inside the compound footprint so it never clips plots or roads.
 */
function getSurroundingHeight(x: number, z: number, bounds: SceneBoundsInfo): number {
  const minX = bounds.min[0] - COMPOUND_PAD;
  const maxX = bounds.max[0] + COMPOUND_PAD;
  const minZ = bounds.min[2] - COMPOUND_PAD;
  const maxZ = bounds.max[2] + COMPOUND_PAD;

  const dx = Math.max(minX - x, 0, x - maxX);
  const dz = Math.max(minZ - z, 0, z - maxZ);
  const outsideDist = Math.hypot(dx, dz);

  if (outsideDist <= 0.01) {
    return -0.18;
  }

  const blend = smoothstep(0, 75, outsideDist);

  const microUndulation =
    Math.sin(x * 0.013 + z * 0.009) * 1.4 + Math.cos(x * 0.007 - z * 0.014) * 1.1;

  const behindFactor = smoothstep(minX - 15, minX - 420, x);
  const hillMask = smoothstep(140, -140, z);
  const foothill =
    behindFactor *
    (16 +
      hillMask * 68 +
      Math.sin(z * 0.009 + 0.5) * 18 +
      Math.cos(x * 0.011 - z * 0.007) * 14);

  const mountainMask = smoothstep(-760, -1480, x);
  const mountainRidges =
    mountainMask *
    (145 +
      Math.abs(Math.sin(z * 0.0042 + 1.1)) * 115 +
      Math.sin(z * 0.011 - x * 0.003) * 38 +
      Math.cos(x * 0.008 + z * 0.005) * 26);

  return -0.18 + blend * (microUndulation + foothill + mountainRidges);
}

const SKY_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldDir;
  void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldDir = normalize(worldPos.xyz);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const SKY_FRAGMENT_SHADER = /* glsl */ `
  varying vec3 vWorldDir;
  uniform vec3 uSunDir;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash(i);
    float b = hash(i + vec2(1.0, 0.0));
    float c = hash(i + vec2(0.0, 1.0));
    float d = hash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p *= 2.04;
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 dir = normalize(vWorldDir);
    float h = clamp(dir.y, -0.15, 1.0);

    vec3 groundHaze = vec3(0.76, 0.82, 0.76);
    vec3 horizonWarm = vec3(0.96, 0.87, 0.71);
    vec3 midSky = vec3(0.72, 0.84, 0.94);
    vec3 zenithBlue = vec3(0.36, 0.58, 0.84);

    vec3 col = mix(groundHaze, horizonWarm, smoothstep(-0.08, 0.05, h));
    col = mix(col, midSky, smoothstep(0.04, 0.22, h));
    col = mix(col, zenithBlue, smoothstep(0.20, 0.68, h));

    if (h > 0.02) {
      vec2 cloudUv = dir.xz / (dir.y + 0.18) * 1.35 + vec2(1.4, -0.8);
      float c = smoothstep(0.50, 0.78, fbm(cloudUv));
      float cloudMask = c * smoothstep(0.02, 0.14, h) * (1.0 - smoothstep(0.35, 0.85, h));
      vec3 cloudColor = mix(vec3(0.95, 0.96, 0.98), vec3(1.0, 0.89, 0.72), pow(max(dot(dir, normalize(uSunDir)), 0.0), 3.0));
      col = mix(col, cloudColor, cloudMask * 0.65);
    }

    float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
    col += vec3(1.0, 0.82, 0.52) * pow(sunDot, 12.0) * 0.38;
    col += vec3(1.0, 0.96, 0.84) * pow(sunDot, 220.0) * 0.85;

    gl_FragColor = vec4(col, 1.0);
  }
`;

const noopRaycast = () => null;

export const SurroundingLandscape = memo(function SurroundingLandscape({
  sceneBounds,
}: SurroundingLandscapeProps) {
  const skyUniforms = useMemo(
    () => ({
      uSunDir: { value: new THREE.Vector3(-1.0, 0.14, 0.58).normalize() },
    }),
    []
  );

  // Smooth lush countryside terrain without heavy outside trees, bushes, or stones
  const { terrainGeo, terrainMat, grassMap } = useMemo(() => {
    const map = createMeadowGrassTexture();
    const geo = new THREE.PlaneGeometry(3600, 3600, 64, 64);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);

    const cMeadow = new THREE.Color('#97be77');
    const cLushPasture = new THREE.Color('#80ac61');
    const cHillGreen = new THREE.Color('#839f64');
    const cDistantRidge = new THREE.Color('#778c8c');
    const tmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = getSurroundingHeight(x, z, sceneBounds);
      pos.setY(i, y);

      const farX = smoothstep(-580, -1450, x);
      const hillT = smoothstep(6, 72, y);
      const pastureT = 0.5 + 0.5 * Math.sin(z * 0.025 + x * 0.01);

      tmp.copy(cMeadow).lerp(cLushPasture, pastureT * 0.65);
      tmp.lerp(cHillGreen, hillT * 0.72);
      tmp.lerp(cDistantRidge, farX * 0.78);

      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({
      map,
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.0,
    });

    return { terrainGeo: geo, terrainMat: mat, grassMap: map };
  }, [sceneBounds]);

  useEffect(() => {
    return () => {
      terrainGeo.dispose();
      terrainMat.dispose();
    };
  }, [terrainGeo, terrainMat]);

  return (
    <group name="SurroundingLandscape">
      {/* Sunlit Countryside Sky Dome */}
      <mesh renderOrder={-10} raycast={noopRaycast}>
        <sphereGeometry args={[3800, 24, 16]} />
        <shaderMaterial
          side={THREE.BackSide}
          depthWrite={false}
          uniforms={skyUniforms}
          vertexShader={SKY_VERTEX_SHADER}
          fragmentShader={SKY_FRAGMENT_SHADER}
        />
      </mesh>

      {/* Smooth Meadow & Green Foothill Horizon */}
      <mesh geometry={terrainGeo} material={terrainMat} receiveShadow raycast={noopRaycast} />
    </group>
  );
});
