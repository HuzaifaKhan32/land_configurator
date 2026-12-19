'use client';

import { memo, useEffect, useMemo } from 'react';
import * as THREE from 'three';
import {
  createDatePalmGeometries,
  createOliveTreeGeometries,
} from '@/lib/foliageGeometries';

const noopRaycast = () => null;

type FarmhouseVariant = 'village' | 'olive' | 'compound';

interface FarmhouseSiteSpec {
  id: FarmhouseVariant;
  position: [number, number, number];
  rotationY: number;
  poolSize: [number, number];
  palmCoords: Array<[number, number, number]>;
  oliveCoords: Array<[number, number, number]>;
}

const FARMHOUSE_SITES: FarmhouseSiteSpec[] = [
  {
    id: 'village',
    position: [60.4, 0.16, -351.5],
    rotationY: 0.713,
    poolSize: [9.0, 4.6],
    palmCoords: [
      [-11.8, -11.5, 0.76],
      [-12.5, -2.5, 0.68],
      [11.8, -11.2, 0.74],
      [12.2, 8.8, 0.72],
      [-11.5, 11.2, 0.66],
    ],
    oliveCoords: [
      [-6.5, 10.2, 0.78],
      [11.2, -1.5, 0.75],
    ],
  },
  {
    id: 'olive',
    position: [64.25, 0.14, -404.9],
    rotationY: 0.713,
    poolSize: [8.5, 4.5],
    palmCoords: [
      [-12.0, -11.8, 0.72],
      [12.0, -11.4, 0.7],
    ],
    oliveCoords: [
      [-11.6, -4.2, 0.86],
      [-11.4, 4.0, 0.82],
      [-10.8, 10.8, 0.88],
      [-3.5, 11.4, 0.78],
      [11.5, -4.6, 0.84],
      [11.8, 3.2, 0.8],
      [10.8, 10.6, 0.86],
    ],
  },
  {
    id: 'compound',
    position: [527.5, 0.5, -63.55],
    rotationY: 0,
    poolSize: [10.0, 5.0],
    palmCoords: [
      [-12.2, -12.0, 0.8],
      [-12.2, 0.0, 0.74],
      [-11.6, 11.8, 0.78],
      [12.2, -11.8, 0.8],
      [12.2, 0.6, 0.72],
      [11.6, 11.8, 0.76],
    ],
    oliveCoords: [
      [-6.2, 11.0, 0.82],
      [6.4, 11.0, 0.8],
    ],
  },
];

function useFarmhouseAssets() {
  const assets = useMemo(() => {
    const palm = createDatePalmGeometries();
    const olive = createOliveTreeGeometries();

    const matLawn = new THREE.MeshStandardMaterial({ color: '#5d8d3b', roughness: 0.94, metalness: 0 });
    const matLawnLight = new THREE.MeshStandardMaterial({ color: '#6c9b46', roughness: 0.94, metalness: 0 });
    const matStone = new THREE.MeshStandardMaterial({ color: '#dfd3bd', roughness: 0.88, metalness: 0.02 });
    const matPoolDeck = new THREE.MeshStandardMaterial({ color: '#EAE0CC', roughness: 0.82, metalness: 0.02 });
    const matWater = new THREE.MeshStandardMaterial({
      color: '#29C4C8',
      roughness: 0.15,
      metalness: 0.1,
      envMapIntensity: 0.8,
    });
    const matStucco = new THREE.MeshStandardMaterial({ color: '#EFE4D0', roughness: 0.86, metalness: 0.02 });
    const matTerracotta = new THREE.MeshStandardMaterial({ color: '#A87B56', roughness: 0.84, metalness: 0.02 });
    const matGlass = new THREE.MeshStandardMaterial({
      color: '#294652',
      roughness: 0.18,
      metalness: 0.45,
      envMapIntensity: 0.9,
    });
    const matTimber = new THREE.MeshStandardMaterial({ color: '#8B6443', roughness: 0.86, metalness: 0.02 });
    const matFabric = new THREE.MeshStandardMaterial({ color: '#F4EBDC', roughness: 0.9, metalness: 0 });
    const matLounger = new THREE.MeshStandardMaterial({ color: '#F6F2E9', roughness: 0.72, metalness: 0.04 });
    const matPalmTrunk = new THREE.MeshStandardMaterial({ color: '#85684A', roughness: 0.94, metalness: 0.01 });
    const matPalmCrown = new THREE.MeshStandardMaterial({
      color: '#4F7B32',
      roughness: 0.82,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });
    const matOliveTrunk = new THREE.MeshStandardMaterial({ color: '#69513B', roughness: 0.94, metalness: 0.01 });
    const matOliveCrown = new THREE.MeshStandardMaterial({ color: '#5E7C41', roughness: 0.88, metalness: 0.01 });

    return {
      palmTrunkGeo: palm.trunkGeo,
      palmCrownGeo: palm.crownGeo,
      oliveTrunkGeo: olive.trunkGeo,
      oliveCrownGeo: olive.crownGeo,
      matLawn,
      matLawnLight,
      matStone,
      matPoolDeck,
      matWater,
      matStucco,
      matTerracotta,
      matGlass,
      matTimber,
      matFabric,
      matLounger,
      matPalmTrunk,
      matPalmCrown,
      matOliveTrunk,
      matOliveCrown,
    };
  }, []);

  useEffect(() => {
    return () => {
      assets.palmTrunkGeo.dispose();
      assets.palmCrownGeo.dispose();
      assets.oliveTrunkGeo.dispose();
      assets.oliveCrownGeo.dispose();
      assets.matLawn.dispose();
      assets.matLawnLight.dispose();
      assets.matStone.dispose();
      assets.matPoolDeck.dispose();
      assets.matWater.dispose();
      assets.matStucco.dispose();
      assets.matTerracotta.dispose();
      assets.matGlass.dispose();
      assets.matTimber.dispose();
      assets.matFabric.dispose();
      assets.matLounger.dispose();
      assets.matPalmTrunk.dispose();
      assets.matPalmCrown.dispose();
      assets.matOliveTrunk.dispose();
      assets.matOliveCrown.dispose();
    };
  }, [assets]);

  return assets;
}

export const NearbyFarmhouses = memo(function NearbyFarmhouses() {
  const assets = useFarmhouseAssets();

  return (
    <group name="NearbyFarmhouses">
      {FARMHOUSE_SITES.map((site) => {
        const [pw, pd] = site.poolSize;
        const deckW = pw + 3.4;
        const deckD = pd + 3.0;
        const isCompound = site.id === 'compound';

        return (
          <group
            key={site.id}
            name={`Farmhouse-${site.id}`}
            position={site.position}
            rotation={[0, site.rotationY, 0]}
          >
            {/* Outer irrigated lawn pad */}
            <mesh position={[0, 0.08, 0]} receiveShadow material={assets.matLawn} raycast={noopRaycast}>
              <boxGeometry args={[32.8, 0.16, 32.8]} />
            </mesh>
            {/* Accent lighter lawn strips inside courtyard */}
            <mesh position={[-5.2, 0.17, 6.2]} receiveShadow material={assets.matLawnLight} raycast={noopRaycast}>
              <boxGeometry args={[12.5, 0.04, 10.0]} />
            </mesh>

            {/* Travertine stone entry driveway & walkway */}
            <mesh position={[0, 0.18, 12.2]} receiveShadow material={assets.matStone} raycast={noopRaycast}>
              <boxGeometry args={[6.2, 0.06, 8.2]} />
            </mesh>
            <mesh position={[0, 0.18, 1.8]} receiveShadow material={assets.matStone} raycast={noopRaycast}>
              <boxGeometry args={[16.5, 0.06, 2.8]} />
            </mesh>

            {/* Low manicured garden curb border */}
            <mesh position={[0, 0.55, -16.2]} castShadow receiveShadow material={assets.matTerracotta} raycast={noopRaycast}>
              <boxGeometry args={[33.0, 1.1, 0.45]} />
            </mesh>
            <mesh position={[-16.25, 0.55, 0]} castShadow receiveShadow material={assets.matTerracotta} raycast={noopRaycast}>
              <boxGeometry args={[0.45, 1.1, 32.8]} />
            </mesh>
            <mesh position={[16.25, 0.55, 0]} castShadow receiveShadow material={assets.matTerracotta} raycast={noopRaycast}>
              <boxGeometry args={[0.45, 1.1, 32.8]} />
            </mesh>
            <mesh position={[-9.8, 0.55, 16.2]} castShadow receiveShadow material={assets.matTerracotta} raycast={noopRaycast}>
              <boxGeometry args={[13.2, 1.1, 0.45]} />
            </mesh>
            <mesh position={[9.8, 0.55, 16.2]} castShadow receiveShadow material={assets.matTerracotta} raycast={noopRaycast}>
              <boxGeometry args={[13.2, 1.1, 0.45]} />
            </mesh>

            {/* Modern Farmhouse Villa */}
            <group position={[0, 0.16, -7.2]}>
              {/* Main ground volume */}
              <mesh position={[0, 2.15, 0]} castShadow receiveShadow material={assets.matStucco} raycast={noopRaycast}>
                <boxGeometry args={[isCompound ? 18.0 : 15.6, 4.3, 8.6]} />
              </mesh>
              {/* Contrasting terracotta roof cornice / parapet band */}
              <mesh position={[0, 4.48, 0]} castShadow receiveShadow material={assets.matTerracotta} raycast={noopRaycast}>
                <boxGeometry args={[isCompound ? 18.6 : 16.2, 0.52, 9.2]} />
              </mesh>
              {/* Side wing / majlis accent volume */}
              <mesh position={[isCompound ? -6.2 : -5.0, 2.6, 2.4]} castShadow receiveShadow material={assets.matTerracotta} raycast={noopRaycast}>
                <boxGeometry args={[4.4, 5.2, 4.2]} />
              </mesh>
              {/* Dark reflective glass sliders facing the pool */}
              <mesh position={[1.8, 1.65, 4.34]} material={assets.matGlass} raycast={noopRaycast}>
                <boxGeometry args={[8.4, 2.75, 0.14]} />
              </mesh>
              <mesh position={[isCompound ? -6.2 : -5.0, 3.65, 4.54]} material={assets.matGlass} raycast={noopRaycast}>
                <boxGeometry args={[2.8, 1.5, 0.14]} />
              </mesh>

              {/* Shaded front verandah canopy + columns */}
              <mesh position={[1.8, 3.4, 5.9]} castShadow receiveShadow material={assets.matStucco} raycast={noopRaycast}>
                <boxGeometry args={[10.4, 0.34, 3.2]} />
              </mesh>
              {[-2.8, 1.8, 6.4].map((cx) => (
                <mesh
                  key={cx}
                  position={[cx, 1.7, 7.25]}
                  castShadow
                  material={assets.matTerracotta}
                  raycast={noopRaycast}
                >
                  <boxGeometry args={[0.36, 3.4, 0.36]} />
                </mesh>
              ))}

              {/* Rooftop wooden pergola slats */}
              <group position={[2.2, 4.74, -0.4]}>
                {[-3.2, 3.2].map((px) =>
                  [-2.0, 2.0].map((pz) => (
                    <mesh
                      key={`${px}-${pz}`}
                      position={[px, 1.25, pz]}
                      castShadow
                      material={assets.matTimber}
                      raycast={noopRaycast}
                    >
                      <boxGeometry args={[0.24, 2.5, 0.24]} />
                    </mesh>
                  ))
                )}
                {[-2.0, -1.0, 0.0, 1.0, 2.0].map((pz) => (
                  <mesh
                    key={pz}
                    position={[0, 2.52, pz]}
                    castShadow
                    material={assets.matTimber}
                    raycast={noopRaycast}
                  >
                    <boxGeometry args={[7.2, 0.18, 0.26]} />
                  </mesh>
                ))}
              </group>
            </group>

            {/* Sparkling Turquoise Swimming Pool & Deck */}
            <group position={[3.2, 0.16, 4.8]}>
              <mesh position={[0, 0.09, 0]} receiveShadow material={assets.matPoolDeck} raycast={noopRaycast}>
                <boxGeometry args={[deckW, 0.18, deckD]} />
              </mesh>
              <mesh position={[0, 0.19, 0]} receiveShadow material={assets.matWater} raycast={noopRaycast}>
                <boxGeometry args={[pw, 0.05, pd]} />
              </mesh>

              {/* Two minimalist poolside loungers */}
              {[-1.5, 1.5].map((lx) => (
                <group key={lx} position={[lx, 0.3, pd * 0.5 + 0.85]}>
                  <mesh castShadow material={assets.matLounger} raycast={noopRaycast}>
                    <boxGeometry args={[0.95, 0.22, 2.05]} />
                  </mesh>
                  <mesh position={[0, 0.22, 0.65]} rotation={[-0.45, 0, 0]} castShadow material={assets.matLounger} raycast={noopRaycast}>
                    <boxGeometry args={[0.92, 0.14, 0.72]} />
                  </mesh>
                </group>
              ))}
            </group>

            {/* Shaded Poolside Gazebo Pergola */}
            <group position={[-7.6, 0.16, 4.8]}>
              <mesh position={[0, 0.09, 0]} receiveShadow material={assets.matPoolDeck} raycast={noopRaycast}>
                <boxGeometry args={[5.4, 0.18, 5.4]} />
              </mesh>
              {[-2.2, 2.2].map((px) =>
                [-2.2, 2.2].map((pz) => (
                  <mesh
                    key={`${px}-${pz}`}
                    position={[px, 1.5, pz]}
                    castShadow
                    material={assets.matTimber}
                    raycast={noopRaycast}
                  >
                    <boxGeometry args={[0.24, 3.0, 0.24]} />
                  </mesh>
                ))
              )}
              <mesh position={[0, 3.08, 0]} castShadow receiveShadow material={assets.matFabric} raycast={noopRaycast}>
                <boxGeometry args={[4.95, 0.18, 4.95]} />
              </mesh>
            </group>

            {/* Courtyard Date Palms */}
            {site.palmCoords.map(([tx, tz, sc], idx) => (
              <group
                key={`palm-${idx}`}
                position={[tx, 0.14, tz]}
                rotation={[0, idx * 1.45, 0]}
                scale={sc}
              >
                <mesh geometry={assets.palmTrunkGeo} material={assets.matPalmTrunk} castShadow receiveShadow raycast={noopRaycast} />
                <mesh geometry={assets.palmCrownGeo} material={assets.matPalmCrown} castShadow receiveShadow raycast={noopRaycast} />
              </group>
            ))}

            {/* Courtyard Olive Trees */}
            {site.oliveCoords.map(([tx, tz, sc], idx) => (
              <group
                key={`olive-${idx}`}
                position={[tx, 0.14, tz]}
                rotation={[0, idx * 1.9, 0]}
                scale={sc}
              >
                <mesh geometry={assets.oliveTrunkGeo} material={assets.matOliveTrunk} castShadow receiveShadow raycast={noopRaycast} />
                <mesh geometry={assets.oliveCrownGeo} material={assets.matOliveCrown} castShadow receiveShadow raycast={noopRaycast} />
              </group>
            ))}
          </group>
        );
      })}
    </group>
  );
});
