import * as THREE from 'three';

/**
 * Self-contained geometric vector glyph stroke library for 100% offline, zero-404
 * 3D text & embossing. Each glyph is defined as normalized polylines on a [0..1] x [0..1] grid,
 * expanded into clean closed 2D polygon shapes suitable for Three.js ExtrudeGeometry + CSG.
 */

type Polyline = Array<[number, number]>;

const GLYPHS: Record<string, Polyline[]> = {
  A: [[[0.08, 0], [0.5, 1], [0.92, 0]], [[0.24, 0.34], [0.76, 0.34]]],
  B: [[[0.15, 0], [0.15, 1], [0.65, 1], [0.82, 0.88], [0.82, 0.62], [0.65, 0.52], [0.15, 0.52]], [[0.65, 0.52], [0.88, 0.4], [0.88, 0.14], [0.68, 0], [0.15, 0]]],
  C: [[[0.88, 0.82], [0.7, 1], [0.34, 1], [0.14, 0.8], [0.14, 0.2], [0.34, 0], [0.7, 0], [0.88, 0.18]]],
  D: [[[0.15, 0], [0.15, 1], [0.58, 1], [0.84, 0.8], [0.84, 0.2], [0.58, 0], [0.15, 0]]],
  E: [[[0.85, 1], [0.16, 1], [0.16, 0], [0.85, 0]], [[0.16, 0.52], [0.72, 0.52]]],
  F: [[[0.85, 1], [0.16, 1], [0.16, 0]], [[0.16, 0.52], [0.72, 0.52]]],
  G: [[[0.88, 0.82], [0.7, 1], [0.32, 1], [0.14, 0.8], [0.14, 0.2], [0.32, 0], [0.72, 0], [0.88, 0.18], [0.88, 0.46], [0.54, 0.46]]],
  H: [[[0.16, 0], [0.16, 1]], [[0.84, 0], [0.84, 1]], [[0.16, 0.52], [0.84, 0.52]]],
  I: [[[0.26, 1], [0.74, 1]], [[0.5, 1], [0.5, 0]], [[0.26, 0], [0.74, 0]]],
  J: [[[0.26, 1], [0.82, 1]], [[0.68, 1], [0.68, 0.22], [0.52, 0], [0.28, 0], [0.14, 0.18]]],
  K: [[[0.16, 0], [0.16, 1]], [[0.84, 1], [0.18, 0.46], [0.86, 0]]],
  L: [[[0.18, 1], [0.18, 0], [0.85, 0]]],
  M: [[[0.1, 0], [0.1, 1], [0.5, 0.36], [0.9, 1], [0.9, 0]]],
  N: [[[0.16, 0], [0.16, 1], [0.84, 0], [0.84, 1]]],
  O: [[[0.34, 0], [0.66, 0], [0.86, 0.2], [0.86, 0.8], [0.66, 1], [0.34, 1], [0.14, 0.8], [0.14, 0.2], [0.34, 0]]],
  P: [[[0.16, 0], [0.16, 1], [0.66, 1], [0.86, 0.84], [0.86, 0.62], [0.66, 0.46], [0.16, 0.46]]],
  Q: [[[0.34, 0], [0.66, 0], [0.86, 0.2], [0.86, 0.8], [0.66, 1], [0.34, 1], [0.14, 0.8], [0.14, 0.2], [0.34, 0]], [[0.58, 0.26], [0.92, -0.05]]],
  R: [[[0.16, 0], [0.16, 1], [0.66, 1], [0.86, 0.84], [0.86, 0.62], [0.66, 0.48], [0.16, 0.48]], [[0.54, 0.48], [0.86, 0]]],
  S: [[[0.84, 0.84], [0.68, 1], [0.32, 1], [0.16, 0.84], [0.16, 0.64], [0.34, 0.54], [0.68, 0.46], [0.86, 0.34], [0.86, 0.16], [0.68, 0], [0.3, 0], [0.14, 0.16]]],
  T: [[[0.1, 1], [0.9, 1]], [[0.5, 1], [0.5, 0]]],
  U: [[[0.16, 1], [0.16, 0.22], [0.34, 0], [0.66, 0], [0.84, 0.22], [0.84, 1]]],
  V: [[[0.1, 1], [0.5, 0], [0.9, 1]]],
  W: [[[0.06, 1], [0.26, 0], [0.5, 0.58], [0.74, 0], [0.94, 1]]],
  X: [[[0.14, 1], [0.86, 0]], [[0.86, 1], [0.14, 0]]],
  Y: [[[0.12, 1], [0.5, 0.48], [0.88, 1]], [[0.5, 0.48], [0.5, 0]]],
  Z: [[[0.14, 1], [0.86, 1], [0.14, 0], [0.86, 0]]],
  '0': [[[0.34, 0], [0.66, 0], [0.84, 0.2], [0.84, 0.8], [0.66, 1], [0.34, 1], [0.16, 0.8], [0.16, 0.2], [0.34, 0]], [[0.24, 0.24], [0.76, 0.76]]],
  '1': [[[0.28, 0.78], [0.52, 1], [0.52, 0]], [[0.24, 0], [0.8, 0]]],
  '2': [[[0.16, 0.78], [0.34, 1], [0.68, 1], [0.84, 0.82], [0.84, 0.62], [0.16, 0], [0.86, 0]]],
  '3': [[[0.18, 0.84], [0.36, 1], [0.68, 1], [0.84, 0.82], [0.84, 0.64], [0.66, 0.52], [0.42, 0.52]], [[0.66, 0.52], [0.86, 0.38], [0.86, 0.16], [0.68, 0], [0.32, 0], [0.16, 0.16]]],
  '4': [[[0.7, 0], [0.7, 1], [0.14, 0.34], [0.88, 0.34]]],
  '5': [[[0.84, 1], [0.22, 1], [0.18, 0.56], [0.66, 0.56], [0.84, 0.42], [0.84, 0.16], [0.66, 0], [0.3, 0], [0.16, 0.14]]],
  '6': [[[0.8, 0.88], [0.64, 1], [0.34, 1], [0.16, 0.78], [0.16, 0.18], [0.34, 0], [0.68, 0], [0.84, 0.18], [0.84, 0.42], [0.66, 0.56], [0.16, 0.56]]],
  '7': [[[0.14, 1], [0.86, 1], [0.36, 0]]],
  '8': [[[0.34, 0.52], [0.18, 0.66], [0.18, 0.86], [0.36, 1], [0.64, 1], [0.82, 0.86], [0.82, 0.66], [0.66, 0.52], [0.34, 0.52], [0.14, 0.38], [0.14, 0.16], [0.34, 0], [0.66, 0], [0.86, 0.16], [0.86, 0.38], [0.66, 0.52]]],
  '9': [[[0.84, 0.48], [0.34, 0.48], [0.16, 0.62], [0.16, 0.84], [0.34, 1], [0.66, 1], [0.84, 0.82], [0.84, 0.2], [0.64, 0], [0.32, 0], [0.2, 0.12]]],
  '-': [[[0.2, 0.5], [0.8, 0.5]]],
  '+': [[[0.2, 0.5], [0.8, 0.5]], [[0.5, 0.2], [0.5, 0.8]]],
  '.': [[[0.45, 0.05], [0.55, 0.05], [0.55, 0.15], [0.45, 0.15], [0.45, 0.05]]],
  '!': [[[0.5, 1], [0.5, 0.32]], [[0.46, 0.04], [0.54, 0.04], [0.54, 0.12], [0.46, 0.12], [0.46, 0.04]]],
  '#': [[[0.32, 0.05], [0.42, 0.95]], [[0.62, 0.05], [0.72, 0.95]], [[0.14, 0.66], [0.88, 0.66]], [[0.12, 0.34], [0.86, 0.34]]],
  '/': [[[0.2, 0], [0.8, 1]]],
  '_': [[[0.1, 0.04], [0.9, 0.04]]],
};

/**
 * Turns a single stroke segment AB into a stadium/capsule 2D THREE.Shape of half-width `r`
 * so overlapping segments extrude cleanly with rounded caps.
 */
function buildSegmentCapsuleShape(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  r: number,
  capSegs = 6
): THREE.Shape {
  const dx = bx - ax;
  const dy = by - ay;
  const len = Math.hypot(dx, dy);
  const shape = new THREE.Shape();

  if (len < 1e-5) {
    shape.absarc(ax, ay, r, 0, Math.PI * 2, false);
    return shape;
  }

  const angle = Math.atan2(dy, dx);
  const startAngleA = angle + Math.PI / 2;
  const endAngleA = angle + (3 * Math.PI) / 2;
  const startAngleB = angle - Math.PI / 2;
  const endAngleB = angle + Math.PI / 2;

  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= capSegs; i++) {
    const t = startAngleA + ((endAngleA - startAngleA) * i) / capSegs;
    pts.push(new THREE.Vector2(ax + Math.cos(t) * r, ay + Math.sin(t) * r));
  }
  for (let i = 0; i <= capSegs; i++) {
    const t = startAngleB + ((endAngleB - startAngleB) * i) / capSegs;
    pts.push(new THREE.Vector2(bx + Math.cos(t) * r, by + Math.sin(t) * r));
  }

  shape.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) {
    shape.lineTo(pts[i].x, pts[i].y);
  }
  shape.closePath();
  return shape;
}

export function buildTextShapes(text: string, heightMm: number, strokeRatio = 0.14): THREE.Shape[] {
  const clean = (text || 'EASY 3D').toUpperCase();
  const charW = heightMm * 0.72;
  const spacing = heightMm * 0.22;
  const radius = Math.max(0.35, heightMm * strokeRatio * 0.5);

  const shapes: THREE.Shape[] = [];
  let cursorX = 0;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (ch === ' ') {
      cursorX += charW * 0.6;
      continue;
    }
    const strokes = GLYPHS[ch];
    if (!strokes) {
      cursorX += charW * 0.5;
      continue;
    }

    for (const poly of strokes) {
      for (let p = 0; p < poly.length - 1; p++) {
        const ax = cursorX + poly[p][0] * charW;
        const ay = poly[p][1] * heightMm;
        const bx = cursorX + poly[p + 1][0] * charW;
        const by = poly[p + 1][1] * heightMm;
        shapes.push(buildSegmentCapsuleShape(ax, ay, bx, by, radius, 5));
      }
    }

    cursorX += charW + spacing;
  }

  return shapes;
}

export type StampShapeKind = 'star' | 'heart' | 'hexagon' | 'arrow' | 'bolt' | 'shield' | 'gear';

export function buildStampShape(kind: StampShapeKind, sizeMm: number): THREE.Shape {
  const s = sizeMm / 2;
  const shape = new THREE.Shape();

  switch (kind) {
    case 'star': {
      const spikes = 5;
      const outer = s;
      const inner = s * 0.44;
      for (let i = 0; i < spikes * 2; i++) {
        const r = i % 2 === 0 ? outer : inner;
        const a = (i * Math.PI) / spikes - Math.PI / 2;
        const x = Math.cos(a) * r;
        const y = -Math.sin(a) * r;
        if (i === 0) shape.moveTo(x, y);
        else shape.lineTo(x, y);
      }
      shape.closePath();
      break;
    }
    case 'heart': {
      shape.moveTo(0, -s * 0.85);
      shape.bezierCurveTo(-s * 1.15, -s * 0.15, -s * 1.1, s * 0.85, -s * 0.48, s * 0.85);
      shape.bezierCurveTo(-s * 0.12, s * 0.85, 0, s * 0.55, 0, s * 0.35);
      shape.bezierCurveTo(0, s * 0.55, s * 0.12, s * 0.85, s * 0.48, s * 0.85);
      shape.bezierCurveTo(s * 1.1, s * 0.85, s * 1.15, -s * 0.15, 0, -s * 0.85);
      break;
    }
    case 'hexagon': {
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        const x = Math.cos(a) * s;
        const y = Math.sin(a) * s;
        if (i === 0) shape.moveTo(x, y);
        else shape.lineTo(x, y);
      }
      shape.closePath();
      break;
    }
    case 'arrow': {
      shape.moveTo(-s, -s * 0.35);
      shape.lineTo(s * 0.1, -s * 0.35);
      shape.lineTo(s * 0.1, -s * 0.82);
      shape.lineTo(s, 0);
      shape.lineTo(s * 0.1, s * 0.82);
      shape.lineTo(s * 0.1, s * 0.35);
      shape.lineTo(-s, s * 0.35);
      shape.closePath();
      break;
    }
    case 'bolt': {
      shape.moveTo(s * 0.15, s);
      shape.lineTo(-s * 0.55, s * 0.05);
      shape.lineTo(-s * 0.05, s * 0.05);
      shape.lineTo(-s * 0.25, -s);
      shape.lineTo(s * 0.55, -s * 0.05);
      shape.lineTo(s * 0.05, -s * 0.05);
      shape.closePath();
      break;
    }
    case 'shield': {
      shape.moveTo(0, s);
      shape.lineTo(s * 0.85, s * 0.65);
      shape.lineTo(s * 0.72, -s * 0.25);
      shape.quadraticCurveTo(s * 0.45, -s * 0.78, 0, -s);
      shape.quadraticCurveTo(-s * 0.45, -s * 0.78, -s * 0.72, -s * 0.25);
      shape.lineTo(-s * 0.85, s * 0.65);
      shape.closePath();
      break;
    }
    case 'gear': {
      const teeth = 10;
      const outerR = s;
      const innerR = s * 0.74;
      for (let i = 0; i < teeth; i++) {
        const a0 = (i / teeth) * Math.PI * 2;
        const a1 = ((i + 0.22) / teeth) * Math.PI * 2;
        const a2 = ((i + 0.48) / teeth) * Math.PI * 2;
        const a3 = ((i + 0.72) / teeth) * Math.PI * 2;
        const pts: Array<[number, number]> = [
          [Math.cos(a0) * innerR, Math.sin(a0) * innerR],
          [Math.cos(a1) * outerR, Math.sin(a1) * outerR],
          [Math.cos(a2) * outerR, Math.sin(a2) * outerR],
          [Math.cos(a3) * innerR, Math.sin(a3) * innerR],
        ];
        pts.forEach(([x, y], idx) => {
          if (i === 0 && idx === 0) shape.moveTo(x, y);
          else shape.lineTo(x, y);
        });
      }
      shape.closePath();
      const hole = new THREE.Path();
      hole.absarc(0, 0, s * 0.34, 0, Math.PI * 2, true);
      shape.holes.push(hole);
      break;
    }
  }

  return shape;
}
