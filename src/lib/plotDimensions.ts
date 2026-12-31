import type { DiscoveredPlot } from '@/types/plot';

export interface PlotEdgeDimension {
  a: [number, number];
  b: [number, number];
  outNormal: [number, number];
  label: string;
  lengthM: number;
}

interface OfficialEdgeSpec {
  dir: [number, number];
  label: string;
}

/**
 * Exact surveyed feet-and-inches dimensions transcribed from the official
 * Al-Jannat Discovery Farmhouses masterplan for non-standard plots.
 * Outward normals are in world XZ (North = -Z, South = +Z, East = +X, West = -X).
 */
export const OFFICIAL_IRREGULAR_PLOT_EDGES: Record<number, OfficialEdgeSpec[]> = {
  1: [
    { dir: [-0.1, -1.0], label: `192'-11"` },
    { dir: [1.0, 0.0], label: `105'` },
    { dir: [0.0, 1.0], label: `205'-6"` },
    { dir: [-0.99, -0.15], label: `88'` },
  ],
  2: [
    { dir: [0.0, -1.0], label: `85'-6"` },
    { dir: [1.0, 0.0], label: `150'` },
    { dir: [0.0, 1.0], label: `108'-7"` },
    { dir: [-0.99, -0.16], label: `151'-9"` },
  ],
  3: [
    { dir: [0.0, -1.0], label: `108'-7"` },
    { dir: [1.0, 0.0], label: `75'` },
    { dir: [0.0, 1.0], label: `120'-2"` },
    { dir: [-0.99, -0.16], label: `75'-11"` },
  ],
  4: [
    { dir: [0.0, -1.0], label: `120'-2"` },
    { dir: [1.0, 0.0], label: `75'` },
    { dir: [0.0, 1.0], label: `131'-9"` },
    { dir: [-0.99, -0.16], label: `75'-11"` },
  ],
  5: [
    { dir: [0.0, -1.0], label: `131'-9"` },
    { dir: [1.0, 0.0], label: `75'` },
    { dir: [0.0, 1.0], label: `143'-4"` },
    { dir: [-0.99, -0.16], label: `75'-11"` },
  ],
  6: [
    { dir: [0.0, -1.0], label: `143'-4"` },
    { dir: [1.0, 0.0], label: `75'` },
    { dir: [0.0, 1.0], label: `154'-11"` },
    { dir: [-0.99, -0.16], label: `75'-11"` },
  ],
  7: [
    { dir: [0.0, -1.0], label: `154'-11"` },
    { dir: [1.0, 0.0], label: `75'` },
    { dir: [0.0, 1.0], label: `166'-6"` },
    { dir: [-0.99, -0.16], label: `75'-11"` },
  ],
  8: [
    { dir: [0.0, -1.0], label: `166'-6"` },
    { dir: [1.0, 0.0], label: `75'` },
    { dir: [0.0, 1.0], label: `178'-1"` },
    { dir: [-0.99, -0.16], label: `75'-11"` },
  ],
  9: [
    { dir: [0.0, -1.0], label: `178'-1"` },
    { dir: [1.0, 0.0], label: `75'` },
    { dir: [0.0, 1.0], label: `189'-8"` },
    { dir: [-0.99, -0.16], label: `75'-11"` },
  ],
  10: [
    { dir: [0.17, -0.99], label: `140'-1"` },
    { dir: [0.95, -0.32], label: `82'-3"` },
    { dir: [0.35, 0.94], label: `120'` },
    { dir: [-0.93, 0.36], label: `156'-8"` },
  ],
  13: [
    { dir: [0.17, -0.99], label: `48'-1"` },
    { dir: [-0.99, -0.16], label: `31'-9"` },
    { dir: [0.0, -1.0], label: `90'-1"` },
    { dir: [1.0, 0.0], label: `207'-2"` },
    { dir: [0.37, 0.93], label: `89'-7"` },
    { dir: [-0.95, 0.32], label: `232'-3"` },
  ],
  14: [
    { dir: [0.0, -1.0], label: `99'-7"` },
    { dir: [1.0, 0.0], label: `175'-10"` },
    { dir: [0.37, 0.93], label: `77'-3"` },
    { dir: [-1.0, 0.0], label: `207'-2"` },
  ],
  15: [
    { dir: [0.0, -1.0], label: `120'` },
    { dir: [1.0, 0.0], label: `75'` },
    { dir: [0.21, 0.98], label: `122'-9"` },
    { dir: [-1.0, 0.0], label: `100'-10"` },
  ],
  26: [
    { dir: [-0.1, -1.0], label: `80'-4"` },
    { dir: [1.0, 0.0], label: `132'-2"` },
    { dir: [0.0, 1.0], label: `80'` },
    { dir: [-1.0, 0.0], label: `124'-8"` },
  ],
  27: [
    { dir: [-0.1, -1.0], label: `57'-2"` },
    { dir: [0.48, -0.88], label: `26'-2"` },
    { dir: [1.0, 0.0], label: `125'-2"` },
    { dir: [0.0, 1.0], label: `80'` },
    { dir: [-1.0, 0.0], label: `132'-2"` },
  ],
  37: [
    { dir: [0.0, -1.0], label: `120'` },
    { dir: [1.0, 0.0], label: `100'-10"` },
    { dir: [0.21, 0.98], label: `122'-9"` },
    { dir: [-1.0, 0.0], label: `126'-8"` },
  ],
  38: [
    { dir: [0.0, -1.0], label: `120'` },
    { dir: [1.0, 0.0], label: `75'` },
    { dir: [0.21, 0.98], label: `122'-9"` },
    { dir: [-1.0, 0.0], label: `100'-10"` },
  ],
  48: [
    { dir: [0.48, -0.88], label: `90'-10"` },
    { dir: [1.0, 0.0], label: `82'-4"` },
    { dir: [0.0, 1.0], label: `80'` },
    { dir: [-1.0, 0.0], label: `125'-2"` },
  ],
};

const STANDARD_1000_SQYD_PLOTS = new Set<number>([
  11, 12,
  16, 17, 18, 19, 20, 21, 22, 23, 24, 25,
  28, 29, 30, 31, 32, 33, 34, 35, 36,
  39, 40, 41, 42, 43, 44, 45, 46, 47,
]);

function signedAreaXZ(pts: Array<[number, number]>): number {
  let sum = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return sum * 0.5;
}

function extractPlotNumber(plot: DiscoveredPlot): number | null {
  const match = plot.code.match(/^Plot\s+(\d+)$/i);
  return match ? Number(match[1]) : null;
}

export function formatFeetInches(meters: number): string {
  const totalInches = Math.round(meters / 0.0254);
  const feet = Math.floor(totalInches / 12);
  const inches = totalInches % 12;
  return inches === 0 ? `${feet}'` : `${feet}'-${inches}"`;
}

function compassSideLabel(outNormal: [number, number]): string {
  const [nx, nz] = outNormal;
  const angle = (Math.atan2(nz, nx) * 180) / Math.PI; // 0=+X(East), -90=-Z(North), 90=+Z(South), ±180=-X(West)
  if (angle >= -22.5 && angle < 22.5) return 'East';
  if (angle >= 22.5 && angle < 67.5) return 'SE';
  if (angle >= 67.5 && angle < 112.5) return 'South';
  if (angle >= 112.5 && angle < 157.5) return 'SW';
  if (angle >= 157.5 || angle < -157.5) return 'West';
  if (angle >= -157.5 && angle < -112.5) return 'NW';
  if (angle >= -112.5 && angle < -67.5) return 'North';
  return 'NE';
}

function parseLabelFeet(label: string): number {
  const m = label.match(/^(\d+)'(?:-(\d+)")?$/);
  if (!m) return NaN;
  return Number(m[1]) + (m[2] ? Number(m[2]) / 12 : 0);
}

function normalizeLabelKey(label: string): string {
  return label.replace(/-0"$/, `'`).trim();
}

/**
 * Computes preference score for which edge carries the single dimension line when
 * multiple adjacent or opposite edges share the same length:
 * favors north/top (-Z) and west/left (-X) edges away from the right-hand details drawer.
 */
function edgePlacementScore(outNormal: [number, number]): number {
  const [nx, nz] = outNormal;
  if (nz < -0.35) return 3 + Math.abs(nz); // North / top
  if (nx < -0.35) return 2 + Math.abs(nx); // West / left
  if (nz > 0.35) return 1 + Math.abs(nz);  // South / bottom
  return 0 + Math.abs(nx);                 // East / right
}

/**
 * Returns the deduplicated outer edge dimensions for a focused plot.
 * Equal adjacent or opposite edges collapse to a single dimension line.
 */
export function getFocusedPlotEdgeDimensions(plot: DiscoveredPlot): PlotEdgeDimension[] {
  const rawPts = plot.bounds.footprint;
  if (!rawPts || rawPts.length < 3) return [];

  const poly = signedAreaXZ(rawPts) < 0 ? [...rawPts].reverse() : rawPts;

  interface RawEdge {
    a: [number, number];
    b: [number, number];
    outNormal: [number, number];
    lengthM: number;
    label: string;
    isComputed: boolean;
  }

  const edges: RawEdge[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const len = Math.hypot(dx, dz);
    if (len < 2.5) continue;
    // Outward normal for signedAreaXZ > 0 is (+dz/len, -dx/len)
    edges.push({
      a,
      b,
      outNormal: [dz / len, -dx / len],
      lengthM: len,
      label: '',
      isComputed: false,
    });
  }

  if (edges.length === 0) return [];

  const plotNumber = extractPlotNumber(plot);
  const officialSpecs = plotNumber !== null ? OFFICIAL_IRREGULAR_PLOT_EDGES[plotNumber] : undefined;

  if (officialSpecs && officialSpecs.length === edges.length) {
    // Greedy 1-to-1 matching by highest outward-normal dot product
    const pairs: Array<{ ei: number; si: number; dot: number }> = [];
    for (let ei = 0; ei < edges.length; ei++) {
      const [enx, enz] = edges[ei].outNormal;
      for (let si = 0; si < officialSpecs.length; si++) {
        const [sdx, sdz] = officialSpecs[si].dir;
        const sLen = Math.hypot(sdx, sdz) || 1;
        pairs.push({
          ei,
          si,
          dot: (enx * sdx + enz * sdz) / sLen,
        });
      }
    }
    pairs.sort((p1, p2) => p2.dot - p1.dot);

    const usedEdges = new Set<number>();
    const usedSpecs = new Set<number>();
    for (const pair of pairs) {
      if (usedEdges.has(pair.ei) || usedSpecs.has(pair.si)) continue;
      usedEdges.add(pair.ei);
      usedSpecs.add(pair.si);
      edges[pair.ei].label = officialSpecs[pair.si].label;
      edges[pair.ei].isComputed = false;
    }
  } else if (
    plotNumber !== null &&
    STANDARD_1000_SQYD_PLOTS.has(plotNumber) &&
    edges.length === 4
  ) {
    const order = [0, 1, 2, 3].sort((i, j) => edges[j].lengthM - edges[i].lengthM);
    edges[order[0]].label = `120'`;
    edges[order[1]].label = `120'`;
    edges[order[2]].label = `75'`;
    edges[order[3]].label = `75'`;
  } else {
    for (const edge of edges) {
      edge.label = formatFeetInches(edge.lengthM);
      edge.isComputed = true;
    }
  }

  // Fill any unmatched fallback
  for (const edge of edges) {
    if (!edge.label) {
      edge.label = formatFeetInches(edge.lengthM);
      edge.isComputed = true;
    }
  }

  // Deduplicate equal adjacent or opposite edges: keep ONLY one line per distinct dimension
  const kept: RawEdge[] = [];
  for (const edge of edges) {
    const normKey = normalizeLabelKey(edge.label);
    const feet = parseLabelFeet(edge.label);

    let matchIdx = -1;
    for (let k = 0; k < kept.length; k++) {
      const existing = kept[k];
      const existingKey = normalizeLabelKey(existing.label);
      if (normKey === existingKey) {
        matchIdx = k;
        break;
      }
      if (edge.isComputed && existing.isComputed && Number.isFinite(feet)) {
        const existingFeet = parseLabelFeet(existing.label);
        if (Number.isFinite(existingFeet) && Math.abs(feet - existingFeet) <= 0.5) {
          matchIdx = k;
          break;
        }
      }
    }

    if (matchIdx === -1) {
      kept.push(edge);
    } else if (edgePlacementScore(edge.outNormal) > edgePlacementScore(kept[matchIdx].outNormal)) {
      kept[matchIdx] = edge;
    }
  }

  return kept.map((edge) => ({
    a: edge.a,
    b: edge.b,
    outNormal: edge.outNormal,
    label: normalizeLabelKey(edge.label),
    lengthM: edge.lengthM,
  }));
}

/**
 * Returns ALL outer edge dimensions for a plot in surveyed feet & inches
 * (never collapsing equal opposite sides) with concise compass side labels.
 */
export function getPlotAllEdgeDimensions(
  plot: DiscoveredPlot
): Array<PlotEdgeDimension & { side: string }> {
  const rawPts = plot.bounds.footprint;
  if (!rawPts || rawPts.length < 3) return [];

  const poly = signedAreaXZ(rawPts) < 0 ? [...rawPts].reverse() : rawPts;
  interface RawEdge {
    a: [number, number];
    b: [number, number];
    outNormal: [number, number];
    lengthM: number;
    label: string;
  }

  const edges: RawEdge[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const len = Math.hypot(dx, dz);
    if (len < 2.5) continue;
    edges.push({
      a,
      b,
      outNormal: [dz / len, -dx / len],
      lengthM: len,
      label: '',
    });
  }

  if (edges.length === 0) return [];

  const plotNumber = extractPlotNumber(plot);
  const officialSpecs = plotNumber !== null ? OFFICIAL_IRREGULAR_PLOT_EDGES[plotNumber] : undefined;

  if (officialSpecs && officialSpecs.length === edges.length) {
    const pairs: Array<{ ei: number; si: number; dot: number }> = [];
    for (let ei = 0; ei < edges.length; ei++) {
      const [enx, enz] = edges[ei].outNormal;
      for (let si = 0; si < officialSpecs.length; si++) {
        const [sdx, sdz] = officialSpecs[si].dir;
        const sLen = Math.hypot(sdx, sdz) || 1;
        pairs.push({ ei, si, dot: (enx * sdx + enz * sdz) / sLen });
      }
    }
    pairs.sort((p1, p2) => p2.dot - p1.dot);

    const usedEdges = new Set<number>();
    const usedSpecs = new Set<number>();
    for (const pair of pairs) {
      if (usedEdges.has(pair.ei) || usedSpecs.has(pair.si)) continue;
      usedEdges.add(pair.ei);
      usedSpecs.add(pair.si);
      edges[pair.ei].label = officialSpecs[pair.si].label;
    }
  } else if (
    plotNumber !== null &&
    STANDARD_1000_SQYD_PLOTS.has(plotNumber) &&
    edges.length === 4
  ) {
    const order = [0, 1, 2, 3].sort((i, j) => edges[j].lengthM - edges[i].lengthM);
    edges[order[0]].label = `120'`;
    edges[order[1]].label = `120'`;
    edges[order[2]].label = `75'`;
    edges[order[3]].label = `75'`;
  }

  return edges.map((edge) => ({
    a: edge.a,
    b: edge.b,
    outNormal: edge.outNormal,
    label: normalizeLabelKey(edge.label || formatFeetInches(edge.lengthM)),
    lengthM: edge.lengthM,
    side: compassSideLabel(edge.outNormal),
  }));
}

/**
 * Formats the plot's headline dimensions strictly in feet & inches (never meters).
 */
export function formatPlotDimensionsFeet(plot: DiscoveredPlot): string {
  const plotNumber = extractPlotNumber(plot);
  if (plotNumber !== null && STANDARD_1000_SQYD_PLOTS.has(plotNumber)) {
    return `120' × 75'`;
  }

  if (plot.dimensions && !/\dm\b/i.test(plot.dimensions) && !/\dm\s*×/i.test(plot.dimensions)) {
    return plot.dimensions;
  }

  const all = getPlotAllEdgeDimensions(plot);
  if (all.length >= 2) {
    const uniqueSorted = Array.from(
      new Map(all.map((e) => [e.label, e])).values()
    ).sort((a, b) => b.lengthM - a.lengthM);
    if (uniqueSorted.length >= 2) {
      return `${uniqueSorted[0].label} × ${uniqueSorted[1].label}`;
    }
    return uniqueSorted[0].label;
  }

  return `${formatFeetInches(plot.bounds.size[0])} × ${formatFeetInches(plot.bounds.size[2])}`;
}
