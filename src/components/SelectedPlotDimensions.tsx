'use client';

import React, { memo, useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { getFocusedPlotEdgeDimensions } from '@/lib/plotDimensions';
import type { DiscoveredPlot } from '@/types/plot';

/**
 * CAD-style vertex-edge dimension lines and labels shown strictly while a plot is focused.
 * Equal adjacent or opposite edges are collapsed to a single representative dimension line.
 */
export const SelectedPlotDimensionsOverlay = memo(function SelectedPlotDimensionsOverlay({
  selectedPlot,
  edgeRefs,
  visible = true,
}: {
  selectedPlot: DiscoveredPlot | null;
  edgeRefs: React.RefObject<Array<SVGGElement | null>>;
  visible?: boolean;
}) {
  const edges = useMemo(
    () => (selectedPlot ? getFocusedPlotEdgeDimensions(selectedPlot) : []),
    [selectedPlot]
  );

  if (!selectedPlot || !visible || edges.length === 0) return null;

  return (
    <svg
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[13] h-full w-full overflow-visible"
    >
      {edges.map((edge, idx) => {
        const pillW = Math.max(30, Math.round(edge.label.length * 6.8 + 12));
        const pillH = 18;

        return (
          <g
            key={`${selectedPlot.meshName}-${idx}-${edge.label}`}
            ref={(el) => {
              edgeRefs.current[idx] = el;
            }}
            data-dim-label={edge.label}
            className="transition-opacity duration-500 ease-out"
            style={{ opacity: 0, filter: 'drop-shadow(0 1px 3px rgba(0,0,0,0.65))' }}
          >
            {/* Main bold dimension line split cleanly around the label pill */}
            <line
              data-role="line1"
              stroke="#E9C36C"
              strokeWidth={2.6}
              strokeOpacity={1}
              strokeLinecap="round"
            />
            <line
              data-role="line2"
              stroke="#E9C36C"
              strokeWidth={2.6}
              strokeOpacity={1}
              strokeLinecap="round"
            />
            {/* Bold perpendicular end ticks */}
            <line
              data-role="tickA"
              stroke="#E9C36C"
              strokeWidth={2.6}
              strokeOpacity={1}
              strokeLinecap="round"
            />
            <line
              data-role="tickB"
              stroke="#E9C36C"
              strokeWidth={2.6}
              strokeOpacity={1}
              strokeLinecap="round"
            />
            {/* Upright rotated pill label */}
            <g data-role="pill">
              <rect
                x={-pillW * 0.5}
                y={-pillH * 0.5}
                width={pillW}
                height={pillH}
                rx={4}
                fill="#191713"
                fillOpacity={0.96}
                stroke="#E9C36C"
                strokeWidth={1.5}
              />
              <text
                textAnchor="middle"
                dominantBaseline="central"
                fill="#FFFFFF"
                fontSize="11"
                fontWeight="700"
                fontFamily="var(--font-technical), system-ui, -apple-system, sans-serif"
                style={{ fontVariantNumeric: 'tabular-nums' }}
              >
                {edge.label}
              </text>
            </g>
          </g>
        );
      })}
    </svg>
  );
});

/**
 * Projects focused plot polygon edges into 2D screen space inside `useFrame`
 * and updates SVG CAD lines/ticks/labels directly via refs (zero React re-renders).
 */
export const SelectedPlotDimensionsSync = memo(function SelectedPlotDimensionsSync({
  selectedPlot,
  edgeRefs,
  visible = true,
}: {
  selectedPlot: DiscoveredPlot | null;
  edgeRefs: React.RefObject<Array<SVGGElement | null>>;
  visible?: boolean;
}) {
  const { camera, size, invalidate } = useThree();
  const edges = useMemo(
    () => (selectedPlot ? getFocusedPlotEdgeDimensions(selectedPlot) : []),
    [selectedPlot]
  );

  const vecA = useMemo(() => new THREE.Vector3(), []);
  const vecB = useMemo(() => new THREE.Vector3(), []);
  const vecC = useMemo(() => new THREE.Vector3(), []);
  const lastCamKeyRef = useRef('');

  useEffect(() => {
    lastCamKeyRef.current = '';
    invalidate();
  }, [selectedPlot, edges, visible, size.width, size.height, invalidate]);

  useFrame(() => {
    if (!selectedPlot || !visible || edges.length === 0) return;

    const w = size.width;
    const h = size.height;
    if (w < 100 || h < 100) return;

    const mv = camera.matrixWorldInverse.elements;
    const pr = camera.projectionMatrix.elements;
    const camKey = [
      Math.round(mv[0] * 1000),
      Math.round(mv[4] * 1000),
      Math.round(mv[5] * 1000),
      Math.round(mv[8] * 1000),
      Math.round(mv[10] * 1000),
      Math.round(mv[12] * 20),
      Math.round(mv[13] * 20),
      Math.round(mv[14] * 20),
      Math.round(pr[0] * 1000),
      Math.round(pr[5] * 1000),
      w,
      h,
      selectedPlot.meshName,
    ].join('|');

    if (camKey === lastCamKeyRef.current) return;
    lastCamKeyRef.current = camKey;

    const y = selectedPlot.bounds.max[1] + 0.55;
    vecC.set(selectedPlot.bounds.centroid[0], y, selectedPlot.bounds.centroid[1]).project(camera);
    const csx = (vecC.x * 0.5 + 0.5) * w;
    const csy = (-vecC.y * 0.5 + 0.5) * h;

    for (let i = 0; i < edges.length; i++) {
      const g = edgeRefs.current[i];
      if (!g) continue;

      const edge = edges[i];
      vecA.set(edge.a[0], y, edge.a[1]).project(camera);
      vecB.set(edge.b[0], y, edge.b[1]).project(camera);

      if (vecA.z > 1 || vecB.z > 1) {
        g.style.opacity = '0';
        continue;
      }

      const ax = (vecA.x * 0.5 + 0.5) * w;
      const ay = (-vecA.y * 0.5 + 0.5) * h;
      const bx = (vecB.x * 0.5 + 0.5) * w;
      const by = (-vecB.y * 0.5 + 0.5) * h;

      const dx = bx - ax;
      const dy = by - ay;
      const edgePx = Math.hypot(dx, dy);
      if (edgePx < 28) {
        g.style.opacity = '0';
        continue;
      }

      const ux = dx / edgePx;
      const uy = dy / edgePx;
      const mx = (ax + bx) * 0.5;
      const my = (ay + by) * 0.5;

      // Inward unit normal pointing toward projected plot centroid
      let inx = -uy;
      let iny = ux;
      if ((csx - mx) * inx + (csy - my) * iny < 0) {
        inx = -inx;
        iny = -iny;
      }

      const distToCentroid = Math.abs((csx - mx) * inx + (csy - my) * iny);
      const offset = Math.min(12, Math.max(4, distToCentroid * 0.32));

      const lx0 = ax + inx * offset;
      const ly0 = ay + iny * offset;
      const lx1 = bx + inx * offset;
      const ly1 = by + iny * offset;
      const lmx = (lx0 + lx1) * 0.5;
      const lmy = (ly0 + ly1) * 0.5;

      const pillW = Math.max(30, Math.round(edge.label.length * 6.8 + 12));
      const gapHalf = Math.min(edgePx * 0.42, pillW * 0.5 + 4);

      const line1 = g.querySelector('[data-role="line1"]');
      const line2 = g.querySelector('[data-role="line2"]');
      const tickA = g.querySelector('[data-role="tickA"]');
      const tickB = g.querySelector('[data-role="tickB"]');
      const pill = g.querySelector('[data-role="pill"]');

      if (line1 && line2) {
        line1.setAttribute('x1', lx0.toFixed(1));
        line1.setAttribute('y1', ly0.toFixed(1));
        line1.setAttribute('x2', (lmx - ux * gapHalf).toFixed(1));
        line1.setAttribute('y2', (lmy - uy * gapHalf).toFixed(1));

        line2.setAttribute('x1', (lmx + ux * gapHalf).toFixed(1));
        line2.setAttribute('y1', (lmy + uy * gapHalf).toFixed(1));
        line2.setAttribute('x2', lx1.toFixed(1));
        line2.setAttribute('y2', ly1.toFixed(1));
      }

      const tickHalf = 6;
      if (tickA) {
        tickA.setAttribute('x1', (lx0 - inx * tickHalf).toFixed(1));
        tickA.setAttribute('y1', (ly0 - iny * tickHalf).toFixed(1));
        tickA.setAttribute('x2', (lx0 + inx * tickHalf).toFixed(1));
        tickA.setAttribute('y2', (ly0 + iny * tickHalf).toFixed(1));
      }
      if (tickB) {
        tickB.setAttribute('x1', (lx1 - inx * tickHalf).toFixed(1));
        tickB.setAttribute('y1', (ly1 - iny * tickHalf).toFixed(1));
        tickB.setAttribute('x2', (lx1 + inx * tickHalf).toFixed(1));
        tickB.setAttribute('y2', (ly1 + iny * tickHalf).toFixed(1));
      }

      if (pill) {
        let angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
        if (angleDeg > 90) angleDeg -= 180;
        else if (angleDeg < -90) angleDeg += 180;
        pill.setAttribute(
          'transform',
          `translate(${lmx.toFixed(1)} ${lmy.toFixed(1)}) rotate(${angleDeg.toFixed(1)})`
        );
      }

      g.style.opacity = '1';
    }
  });

  return null;
});
