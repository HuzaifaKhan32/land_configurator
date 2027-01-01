'use client';

import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import type { ViewMode } from '@/types/plot';

export interface LandmarkMarkerSpec {
  id: 'gate' | 'mosque' | 'admin' | 'village' | 'sarena';
  label: string;
  base: [number, number, number];
  stemHeight: number;
  accent: string;
  isParent?: boolean;
}

interface Landmark3DMarkersProps {
  landmarks: LandmarkMarkerSpec[];
  visible: boolean;
  isMobile?: boolean;
  isTopDown?: boolean;
  viewMode?: ViewMode;
  onFocusLandmark?: (landmarkId: string) => void;
}

const noopRaycast = () => null;
const PILL_TILT_AERIAL_DESKTOP = -0.36;
const PILL_TILT_AERIAL_MOBILE = -0.62;
const PILL_TILT_TOP = -Math.PI / 2;

function createPillShape(width: number, height: number, curveSegs = 6): THREE.Shape {
  const r = height * 0.5;
  const hw = Math.max(0.1, width * 0.5 - r);
  const shape = new THREE.Shape();
  shape.absarc(-hw, 0, r, Math.PI * 0.5, Math.PI * 1.5, false);
  shape.lineTo(hw, -r);
  shape.absarc(hw, 0, r, -Math.PI * 0.5, Math.PI * 0.5, false);
  shape.lineTo(-hw, r);
  shape.closePath();
  void curveSegs;
  return shape;
}

/**
 * Low-poly extruded satin-gold pill housing (~96 tris) matching the silhouette
 * of the original champagne-gold landmark UI badges.
 */
function createPillFrameGeometry(width: number, height: number, depth: number): THREE.ExtrudeGeometry {
  const shape = createPillShape(width, height);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.14,
    bevelSize: 0.14,
    bevelSegments: 1,
    curveSegments: 6,
  });
  geo.translate(0, 0, -depth * 0.5);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Flat stadium plaque face with explicit [0..1] bounding-box UV normalization so
 * the 512x128 badge CanvasTexture maps cleanly without stretching.
 */
function createPillFaceGeometry(width: number, height: number): THREE.ShapeGeometry {
  const shape = createPillShape(width - 0.16, height - 0.16);
  const geo = new THREE.ShapeGeometry(shape, 8);
  geo.computeBoundingBox();
  const bb = geo.boundingBox!;
  const spanX = Math.max(0.001, bb.max.x - bb.min.x);
  const spanY = Math.max(0.001, bb.max.y - bb.min.y);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(
      i,
      (pos.getX(i) - bb.min.x) / spanX,
      (pos.getY(i) - bb.min.y) / spanY
    );
  }
  uv.needsUpdate = true;
  return geo;
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawLandmarkIcon(
  ctx: CanvasRenderingContext2D,
  id: LandmarkMarkerSpec['id'],
  cx: number,
  cy: number,
  scale: number
) {
  ctx.save();
  ctx.translate(cx - 8 * scale, cy - 8 * scale);
  ctx.scale(scale, scale);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 1.65;

  if (id === 'gate') {
    ctx.strokeStyle = '#111111';
    ctx.beginPath();
    ctx.moveTo(2.5, 13);
    ctx.lineTo(2.5, 6.5);
    ctx.arc(8, 6.5, 5.5, Math.PI, 0, false);
    ctx.lineTo(13.5, 13);
    ctx.moveTo(6, 13);
    ctx.lineTo(6, 9);
    ctx.arc(8, 9, 2, Math.PI, 0, false);
    ctx.lineTo(10, 13);
    ctx.stroke();
  } else if (id === 'mosque') {
    ctx.strokeStyle = '#111111';
    ctx.beginPath();
    ctx.moveTo(8, 2.5);
    ctx.bezierCurveTo(5.6, 4.2, 4.5, 6, 4.5, 8);
    ctx.lineTo(11.5, 8);
    ctx.bezierCurveTo(11.5, 6, 10.4, 4.2, 8, 2.5);
    ctx.moveTo(3, 8);
    ctx.lineTo(3, 13);
    ctx.lineTo(13, 13);
    ctx.lineTo(13, 8);
    ctx.moveTo(2, 13);
    ctx.lineTo(14, 13);
    ctx.stroke();
  } else if (id === 'admin') {
    ctx.strokeStyle = '#111111';
    ctx.beginPath();
    ctx.moveTo(3, 14);
    ctx.lineTo(3, 3.2);
    ctx.quadraticCurveTo(3, 2, 4.5, 2);
    ctx.lineTo(11.5, 2);
    ctx.quadraticCurveTo(13, 2, 13, 3.2);
    ctx.lineTo(13, 14);
    ctx.moveTo(6, 5.5);
    ctx.lineTo(7, 5.5);
    ctx.moveTo(9, 5.5);
    ctx.lineTo(10, 5.5);
    ctx.moveTo(6, 8.5);
    ctx.lineTo(7, 8.5);
    ctx.moveTo(9, 8.5);
    ctx.lineTo(10, 8.5);
    ctx.moveTo(6.5, 14);
    ctx.lineTo(6.5, 11);
    ctx.lineTo(9.5, 11);
    ctx.lineTo(9.5, 14);
    ctx.stroke();
  } else if (id === 'village') {
    ctx.strokeStyle = '#111111';
    ctx.beginPath();
    ctx.moveTo(2, 7.5);
    ctx.lineTo(8, 3);
    ctx.lineTo(14, 7.5);
    ctx.moveTo(4, 6.5);
    ctx.lineTo(4, 13);
    ctx.lineTo(12, 13);
    ctx.lineTo(12, 6.5);
    ctx.moveTo(6.5, 13);
    ctx.lineTo(6.5, 9.5);
    ctx.lineTo(9.5, 9.5);
    ctx.lineTo(9.5, 13);
    ctx.stroke();
  } else {
    // Sarina City location pin
    ctx.strokeStyle = '#7c5534';
    ctx.fillStyle = '#7c5534';
    ctx.beginPath();
    ctx.moveTo(8, 14);
    ctx.bezierCurveTo(11.5, 10.6, 12.5, 8.4, 12.5, 6.6);
    ctx.arc(8, 6.6, 4.5, 0, Math.PI, true);
    ctx.bezierCurveTo(3.5, 8.4, 4.5, 10.6, 8, 14);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(8, 6.6, 1.45, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

/**
 * Generates a crisp 512x128 CanvasTexture faithfully replicating the champagne-gold
 * gradient pill badge design (icon + bold uppercase label + warm cream border).
 */
function createBadgeTexture(
  pin: LandmarkMarkerSpec,
  maxAnisotropy: number,
  isMobile = false
): THREE.CanvasTexture {
  const w = 1024;
  const h = 256;
  const outW = isMobile ? 512 : w;
  const outH = isMobile ? 128 : h;
  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d')!;
  if (isMobile) ctx.scale(0.5, 0.5);

  const isParent = Boolean(pin.isParent);
  const bg = ctx.createLinearGradient(0, 0, w, h);
  if (isParent) {
    bg.addColorStop(0.0, '#faecc4');
    bg.addColorStop(0.52, '#ebd084');
    bg.addColorStop(1.0, '#d6ae55');
  } else {
    bg.addColorStop(0.0, '#f3dc9b');
    bg.addColorStop(0.52, '#e2c06b');
    bg.addColorStop(1.0, '#c99e46');
  }

  // Outer pill fill
  drawRoundedRectPath(ctx, 8, 8, w - 16, h - 16, (h - 16) * 0.5);
  ctx.fillStyle = bg;
  ctx.fill();

  // Warm cream inner specular border
  drawRoundedRectPath(ctx, 20, 20, w - 40, h - 40, (h - 40) * 0.5);
  ctx.strokeStyle = 'rgba(255, 248, 224, 0.9)';
  ctx.lineWidth = 8;
  ctx.stroke();

  // Subtle top glass sheen band
  const sheen = ctx.createLinearGradient(0, 20, 0, h * 0.52);
  sheen.addColorStop(0.0, 'rgba(255, 253, 244, 0.36)');
  sheen.addColorStop(1.0, 'rgba(255, 253, 244, 0.0)');
  drawRoundedRectPath(ctx, 28, 24, w - 56, h * 0.44, (h - 56) * 0.25);
  ctx.fillStyle = sheen;
  ctx.fill();

  // Measure icon + label pair to center them cleanly inside the pill
  const labelText = pin.label.toUpperCase();
  const fontSize = isParent ? 88 : 92;
  ctx.font = `700 ${fontSize}px system-ui, -apple-system, "Segoe UI", sans-serif`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';

  const iconScale = 6.4;
  const iconBoxW = 16 * iconScale;
  const gap = 28;
  const textW = ctx.measureText(labelText).width;
  const maxTextW = w - 168 - iconBoxW;
  const drawScale = textW > maxTextW ? maxTextW / textW : 1;
  const actualTextW = textW * drawScale;
  const totalW = iconBoxW + gap + actualTextW;
  const startX = (w - totalW) * 0.5;
  const centerY = h * 0.5 + 2;

  drawLandmarkIcon(ctx, pin.id, startX + iconBoxW * 0.5, centerY, iconScale);

  ctx.save();
  ctx.translate(startX + iconBoxW + gap, centerY + 2);
  ctx.scale(drawScale, 1);
  ctx.fillStyle = '#111111';
  ctx.fillText(labelText, 0, 0);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = Math.min(maxAnisotropy, 8);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Low-poly 3D champagne-gold pill landmark markers replacing the 2D HTML popups
 * for Main Gate, Mosque, Admin Office, Al Jannat Village, and Sarina City.
 * Distinct sculpted metallic-pill architecture (never copies the wooden plot posters).
 */
export const Landmark3DMarkers = memo(function Landmark3DMarkers({
  landmarks,
  visible,
  isMobile = false,
  isTopDown = false,
  viewMode,
  onFocusLandmark,
}: Landmark3DMarkersProps) {
  const { gl, invalidate } = useThree();
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const pointerDownRef = useRef<{ x: number; y: number } | null>(null);
  const headRefs = useRef<Array<THREE.Group | null>>([]);
  const tiltRefs = useRef<Array<THREE.Group | null>>([]);
  const pinWorldPosRef = useRef(new THREE.Vector3());
  const curTiltRef = useRef(isTopDown ? PILL_TILT_TOP : isMobile ? PILL_TILT_AERIAL_MOBILE : PILL_TILT_AERIAL_DESKTOP);
  const curYawRef = useRef(Math.PI / 2);
  const curScaleRef = useRef<number[]>(landmarks.map(() => (isMobile ? 1.16 : 1.0)));

  useEffect(() => {
    invalidate();
  }, [viewMode, invalidate]);

  const maxAniso = useMemo(
    () => Math.min(8, Math.max(1, gl.capabilities.getMaxAnisotropy())),
    [gl]
  );

  const assets = useMemo(() => {
    const baseGeo = new THREE.CylinderGeometry(1.8, 2.3, 0.48, 8);
    const stemGeo = new THREE.CylinderGeometry(0.34, 0.44, 1, 6);
    const collarGeo = new THREE.CylinderGeometry(1.15, 0.82, 0.95, 8);

    const stdFrameGeo = createPillFrameGeometry(36.0, 10.5, 1.35);
    const stdFaceGeo = createPillFaceGeometry(36.0, 10.5);
    const parentFrameGeo = createPillFrameGeometry(54.0, 14.5, 1.65);
    const parentFaceGeo = createPillFaceGeometry(54.0, 14.5);

    const bronzeMat = isMobile
      ? new THREE.MeshLambertMaterial({ color: '#403425' })
      : new THREE.MeshStandardMaterial({ color: '#403425', roughness: 0.52, metalness: 0.35 });

    const goldTrimMat = isMobile
      ? new THREE.MeshLambertMaterial({ color: '#d8b158' })
      : new THREE.MeshStandardMaterial({
          color: '#d8b158',
          roughness: 0.34,
          metalness: 0.48,
          envMapIntensity: 0.9,
        });

    const parentGoldMat = isMobile
      ? new THREE.MeshLambertMaterial({ color: '#e4c474' })
      : new THREE.MeshStandardMaterial({
          color: '#e4c474',
          roughness: 0.28,
          metalness: 0.55,
          envMapIntensity: 1.0,
        });

    const textures = landmarks.map((pin) => createBadgeTexture(pin, maxAniso, isMobile));
    const faceMats = textures.map(
      (tex) =>
        new THREE.MeshBasicMaterial({
          map: tex,
          toneMapped: false,
        })
    );

    return {
      baseGeo,
      stemGeo,
      collarGeo,
      stdFrameGeo,
      stdFaceGeo,
      parentFrameGeo,
      parentFaceGeo,
      bronzeMat,
      goldTrimMat,
      parentGoldMat,
      textures,
      faceMats,
    };
  }, [landmarks, isMobile, maxAniso]);

  useEffect(() => {
    return () => {
      assets.baseGeo.dispose();
      assets.stemGeo.dispose();
      assets.collarGeo.dispose();
      assets.stdFrameGeo.dispose();
      assets.stdFaceGeo.dispose();
      assets.parentFrameGeo.dispose();
      assets.parentFaceGeo.dispose();
      assets.bronzeMat.dispose();
      assets.goldTrimMat.dispose();
      assets.parentGoldMat.dispose();
      assets.textures.forEach((t) => t.dispose());
      assets.faceMats.forEach((m) => m.dispose());
    };
  }, [assets]);

  useEffect(() => {
    if (isMobile) return;
    gl.domElement.style.cursor = hoveredId ? 'pointer' : 'grab';
    return () => {
      if (hoveredId) gl.domElement.style.cursor = 'grab';
    };
  }, [hoveredId, gl.domElement, isMobile]);

  // Demand-driven camera yaw tracking, smooth top-down tilt, and hover scale
  useFrame(({ camera }, delta) => {
    if (!visible) return;
    const dt = Math.min(Math.max(delta, 0), 0.05);
    let keepAnimating = false;

    // Exact camera world-basis yaw & elevation pitch (nonsingular even at 90° top-down & any pan)
    const e = camera.matrixWorld.elements;
    const camYaw = Math.atan2(-e[2], e[0]);
    const camElev = Math.asin(THREE.MathUtils.clamp(e[9], 0, 1));
    const targetTilt = isTopDown
      ? PILL_TILT_TOP
      : -THREE.MathUtils.clamp(camElev * 0.92, isMobile ? 0.45 : 0.24, Math.PI / 2);

    const tiltDiff = targetTilt - curTiltRef.current;
    if (Math.abs(tiltDiff) > 0.002) {
      curTiltRef.current += tiltDiff * (1 - Math.exp(-10 * dt));
      if (Math.abs(targetTilt - curTiltRef.current) <= 0.002) {
        curTiltRef.current = targetTilt;
      } else {
        keepAnimating = true;
      }
    }

    const yawDiff = Math.atan2(
      Math.sin(camYaw - curYawRef.current),
      Math.cos(camYaw - curYawRef.current)
    );
    if (Math.abs(yawDiff) > 0.002) {
      curYawRef.current += yawDiff * (1 - Math.exp(-12 * dt));
      const remYaw = Math.atan2(
        Math.sin(camYaw - curYawRef.current),
        Math.cos(camYaw - curYawRef.current)
      );
      if (Math.abs(remYaw) <= 0.002) {
        curYawRef.current = camYaw;
      } else {
        keepAnimating = true;
      }
    }

    const baseScale = isMobile ? 1.16 : 1.0;
    for (let i = 0; i < landmarks.length; i++) {
      const pin = landmarks[i];
      const head = headRefs.current[i];
      const tiltGrp = tiltRefs.current[i];
      if (head) {
        head.rotation.y = curYawRef.current;
        let targetScale: number;
        if (isMobile) {
          pinWorldPosRef.current.set(pin.base[0], pin.base[1] + pin.stemHeight, pin.base[2]);
          const dist = camera.position.distanceTo(pinWorldPosRef.current);
          const distT = THREE.MathUtils.clamp((dist - 120) / 480, 0, 1);
          targetScale = THREE.MathUtils.lerp(0.42, 1.16, distT);
          if (viewMode === 'gate') {
            targetScale = Math.min(targetScale, pin.isParent ? 0.56 : 0.44);
          }
        } else {
          targetScale = baseScale * (hoveredId === pin.id ? 1.07 : 1.0);
        }
        const sDiff = targetScale - curScaleRef.current[i];
        if (Math.abs(sDiff) > 0.002) {
          curScaleRef.current[i] += sDiff * (1 - Math.exp(-14 * dt));
          if (Math.abs(targetScale - curScaleRef.current[i]) <= 0.003) {
            curScaleRef.current[i] = targetScale;
          }
          keepAnimating = true;
        }
        head.scale.setScalar(curScaleRef.current[i]);
      }
      if (tiltGrp) {
        tiltGrp.rotation.x = curTiltRef.current;
      }
    }

    if (keepAnimating) {
      invalidate();
    }
  });

  if (!visible) return null;

  return (
    <group name="Landmark3DMarkers">
      {landmarks.map((pin, idx) => {
        const [bx, by, bz] = pin.base;
        const isParent = Boolean(pin.isParent);
        const topY = pin.stemHeight;
        const frameGeo = isParent ? assets.parentFrameGeo : assets.stdFrameGeo;
        const faceGeo = isParent ? assets.parentFaceGeo : assets.stdFaceGeo;
        const frameMat = isParent ? assets.parentGoldMat : assets.goldTrimMat;
        const faceOffsetZ = (isParent ? 1.65 : 1.35) * 0.5 + 0.18;
        const plaqueOffsetY = isParent ? 8.4 : 6.2;

        return (
          <group key={pin.id} name={`LandmarkMarker_${pin.id}`} position={[bx, by, bz]}>
            {/* Low-poly 8-sided tapered gold base disc */}
            <mesh
              geometry={assets.baseGeo}
              material={frameMat}
              position={[0, 0.17, 0]}
              scale={isParent ? [1.35, 1.15, 1.35] : [1, 1, 1]}
              raycast={noopRaycast}
            />
            {/* Slender 6-sided dark bronze architectural stem */}
            <mesh
              geometry={assets.stemGeo}
              material={assets.bronzeMat}
              position={[0, pin.stemHeight * 0.5, 0]}
              scale={isParent ? [1.35, pin.stemHeight, 1.35] : [1, pin.stemHeight, 1]}
              raycast={noopRaycast}
            />

            {/* Rotating & tilting low-poly champagne-gold pill head */}
            <group
              ref={(el) => {
                headRefs.current[idx] = el;
              }}
              position={[0, topY, 0]}
            >
              {/* Small brushed-gold mounting collar */}
              <mesh
                geometry={assets.collarGeo}
                material={frameMat}
                position={[0, 0.2, 0]}
                scale={isParent ? [1.25, 1.15, 1.25] : [1, 1, 1]}
                raycast={noopRaycast}
              />

              <group
                ref={(el) => {
                  tiltRefs.current[idx] = el;
                }}
                position={[0, plaqueOffsetY, 0]}
                rotation={[curTiltRef.current, 0, 0]}
              >
                {/* Sculpted extruded satin-gold pill housing */}
                <mesh
                  geometry={frameGeo}
                  material={frameMat}
                  onPointerOver={
                    !isMobile
                      ? (e: ThreeEvent<PointerEvent>) => {
                          e.stopPropagation();
                          setHoveredId(pin.id);
                          invalidate();
                        }
                      : undefined
                  }
                  onPointerOut={
                    !isMobile
                      ? () => {
                          setHoveredId((prev) => (prev === pin.id ? null : prev));
                          invalidate();
                        }
                      : undefined
                  }
                  onPointerDown={(e: ThreeEvent<PointerEvent>) => {
                    pointerDownRef.current = { x: e.clientX, y: e.clientY };
                  }}
                  onPointerUp={(e: ThreeEvent<PointerEvent>) => {
                    const down = pointerDownRef.current;
                    pointerDownRef.current = null;
                    if (!down || !onFocusLandmark) return;
                    const dist = Math.hypot(e.clientX - down.x, e.clientY - down.y);
                    if (dist > (e.pointerType === 'touch' ? 10 : 6)) return;
                    e.stopPropagation();
                    onFocusLandmark(pin.id);
                  }}
                />
                {/* Crisp front champagne-gold badge plaque */}
                <mesh
                  geometry={faceGeo}
                  material={assets.faceMats[idx]}
                  position={[0, 0, faceOffsetZ]}
                  raycast={noopRaycast}
                />
                {/* Mirror back plaque so pill stays clean from reverse orbit angles */}
                <mesh
                  geometry={faceGeo}
                  material={assets.faceMats[idx]}
                  position={[0, 0, -faceOffsetZ]}
                  rotation={[0, Math.PI, 0]}
                  raycast={noopRaycast}
                />
              </group>
            </group>
          </group>
        );
      })}
    </group>
  );
});
