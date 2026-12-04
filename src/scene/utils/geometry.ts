import * as THREE from 'three';

const geometryCache = new Map<string, THREE.BufferGeometry>();

/**
 * Creates a rounded rectangle THREE.Shape centered at (0, 0).
 */
export function createRoundedRectShape(width: number, height: number, radius: number): THREE.Shape {
  const r = Math.min(radius, width * 0.48, height * 0.48);
  const hw = width / 2;
  const hh = height / 2;

  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, -hh);
  shape.lineTo(hw - r, -hh);
  shape.quadraticCurveTo(hw, -hh, hw, -hh + r);
  shape.lineTo(hw, hh - r);
  shape.quadraticCurveTo(hw, hh, hw - r, hh);
  shape.lineTo(-hw + r, hh);
  shape.quadraticCurveTo(-hw, hh, -hw, hh - r);
  shape.lineTo(-hw, -hh + r);
  shape.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  return shape;
}

/**
 * Builds a smooth beveled rounded box centered in X/Z with bottom sitting cleanly at Y = 0
 * (or centered around Y = 0 when centerY is true).
 */
export function getRoundedBoxGeometry(
  width: number,
  height: number,
  depth: number,
  radius = 0.08,
  bevel = 0.03,
  centerY = false,
): THREE.BufferGeometry {
  const key = `rbox_${width.toFixed(3)}_${height.toFixed(3)}_${depth.toFixed(3)}_${radius.toFixed(3)}_${bevel.toFixed(3)}_${centerY ? 1 : 0}`;
  const cached = geometryCache.get(key);
  if (cached) return cached;

  const safeBevel = Math.min(bevel, height * 0.4, width * 0.25, depth * 0.25);
  const innerW = Math.max(0.02, width - safeBevel * 2);
  const innerD = Math.max(0.02, depth - safeBevel * 2);
  const innerH = Math.max(0.01, height - safeBevel * 2);

  const shape = createRoundedRectShape(innerW, innerD, Math.max(0.005, radius - safeBevel * 0.5));
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: innerH,
    bevelEnabled: safeBevel > 0.001,
    bevelThickness: safeBevel,
    bevelSize: safeBevel,
    bevelSegments: 3,
    curveSegments: 8,
  });

  // Extrude runs along +Z; rotate -90 deg on X so extrusion becomes +Y height
  geo.rotateX(-Math.PI / 2);
  geo.computeBoundingBox();

  if (geo.boundingBox) {
    const minY = geo.boundingBox.min.y;
    const maxY = geo.boundingBox.max.y;
    if (centerY) {
      geo.translate(0, -(minY + maxY) / 2, 0);
    } else {
      geo.translate(0, -minY, 0);
    }
  }
  geo.computeVertexNormals();
  geometryCache.set(key, geo);
  return geo;
}

/**
 * Builds a rounded oval / capsule tabletop or rug centered at Y=0 with bottom at Y=0.
 */
export function getOvalDiscGeometry(
  width: number,
  height: number,
  depth: number,
  bevel = 0.03,
): THREE.BufferGeometry {
  const key = `oval_${width.toFixed(3)}_${height.toFixed(3)}_${depth.toFixed(3)}_${bevel.toFixed(3)}`;
  const cached = geometryCache.get(key);
  if (cached) return cached;

  const safeBevel = Math.min(bevel, height * 0.4, width * 0.2, depth * 0.2);
  const rx = Math.max(0.05, width / 2 - safeBevel);
  const rz = Math.max(0.05, depth / 2 - safeBevel);
  const innerH = Math.max(0.01, height - safeBevel * 2);

  const shape = new THREE.Shape();
  shape.absellipse(0, 0, rx, rz, 0, Math.PI * 2, false, 0);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: innerH,
    bevelEnabled: safeBevel > 0.001,
    bevelThickness: safeBevel,
    bevelSize: safeBevel,
    bevelSegments: 3,
    curveSegments: 28,
  });
  geo.rotateX(-Math.PI / 2);
  geo.computeBoundingBox();
  if (geo.boundingBox) {
    geo.translate(0, -geo.boundingBox.min.y, 0);
  }
  geo.computeVertexNormals();
  geometryCache.set(key, geo);
  return geo;
}

/**
 * Builds a curved L-arc / reception counter profile with smooth bevels, bottom at Y = 0.
 */
export function getCurvedDeskGeometry(
  outerRadius: number,
  thickness: number,
  height: number,
  arcAngle: number,
  bevel = 0.03,
): THREE.BufferGeometry {
  const key = `cdesk_${outerRadius.toFixed(2)}_${thickness.toFixed(2)}_${height.toFixed(2)}_${arcAngle.toFixed(2)}`;
  const cached = geometryCache.get(key);
  if (cached) return cached;

  const innerRadius = Math.max(0.2, outerRadius - thickness);
  const start = -arcAngle / 2;
  const end = arcAngle / 2;

  const shape = new THREE.Shape();
  shape.absarc(0, 0, outerRadius, start, end, false);
  shape.absarc(0, 0, innerRadius, end, start, true);
  shape.closePath();

  const innerH = Math.max(0.02, height - bevel * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: innerH,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 3,
    curveSegments: 24,
  });
  geo.rotateX(-Math.PI / 2);
  geo.computeBoundingBox();
  if (geo.boundingBox) {
    geo.translate(0, -geo.boundingBox.min.y, 0);
  }
  geo.computeVertexNormals();
  geometryCache.set(key, geo);
  return geo;
}

/**
 * Builds a cozy rounded ceramic pot or vase via LatheGeometry with bottom at Y = 0.
 */
export function getLathePotGeometry(topRadius: number, bottomRadius: number, height: number): THREE.BufferGeometry {
  const key = `pot_${topRadius.toFixed(2)}_${bottomRadius.toFixed(2)}_${height.toFixed(2)}`;
  const cached = geometryCache.get(key);
  if (cached) return cached;

  const midR = (topRadius + bottomRadius) * 0.56;
  const pts = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(bottomRadius * 0.92, 0),
    new THREE.Vector2(bottomRadius, height * 0.08),
    new THREE.Vector2(midR, height * 0.55),
    new THREE.Vector2(topRadius * 0.98, height * 0.86),
    new THREE.Vector2(topRadius * 1.07, height * 0.9),
    new THREE.Vector2(topRadius * 1.07, height),
    new THREE.Vector2(topRadius * 0.88, height),
    new THREE.Vector2(topRadius * 0.84, height * 0.82),
    new THREE.Vector2(0, height * 0.82),
  ];

  const geo = new THREE.LatheGeometry(pts, 20);
  geo.computeVertexNormals();
  geometryCache.set(key, geo);
  return geo;
}

export interface WallOpeningSpec {
  centerX: number;
  centerY: number;
  width: number;
  height: number;
}

/**
 * Builds a continuous vertical architectural wall with clean rectangular openings
 * (zero bevel distortion, zero inter-segment gaps, normalized wall-panel UVs).
 * Bottom sits at Y = 0, centered in X and Z.
 */
export function createWallWithOpeningsGeometry(
  length: number,
  height: number,
  thickness: number,
  openings: WallOpeningSpec[],
): THREE.BufferGeometry {
  const openingsKey = openings
    .map((o) => `${o.centerX.toFixed(2)},${o.centerY.toFixed(2)},${o.width.toFixed(2)},${o.height.toFixed(2)}`)
    .join('|');
  const key = `wall_${length.toFixed(3)}_${height.toFixed(3)}_${thickness.toFixed(3)}_${openingsKey}`;
  const cached = geometryCache.get(key);
  if (cached) return cached;

  const halfLen = length / 2;
  const shape = new THREE.Shape();
  shape.moveTo(-halfLen, 0);
  shape.lineTo(halfLen, 0);
  shape.lineTo(halfLen, height);
  shape.lineTo(-halfLen, height);
  shape.closePath();

  for (const op of openings) {
    const x0 = op.centerX - op.width / 2;
    const x1 = op.centerX + op.width / 2;
    const y0 = op.centerY - op.height / 2;
    const y1 = op.centerY + op.height / 2;
    const hole = new THREE.Path();
    hole.moveTo(x0, y0);
    hole.lineTo(x0, y1);
    hole.lineTo(x1, y1);
    hole.lineTo(x1, y0);
    hole.closePath();
    shape.holes.push(hole);
  }

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: false,
    curveSegments: 1,
    steps: 1,
  });

  geo.translate(0, 0, -thickness / 2);
  geo.computeVertexNormals();

  const pos = geo.attributes.position as THREE.BufferAttribute;
  const norm = geo.attributes.normal as THREE.BufferAttribute;
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  if (pos && norm && uv) {
    const safeH = Math.max(height, 0.01);
    const safeT = Math.max(thickness, 0.01);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const nz = Math.abs(norm.getZ(i));
      const ny = Math.abs(norm.getY(i));
      if (nz > 0.5) {
        uv.setXY(i, (x + halfLen) / 10, THREE.MathUtils.clamp(y / safeH, 0, 1));
      } else if (ny > 0.5) {
        uv.setXY(i, (x + halfLen) / 10, THREE.MathUtils.clamp((z + thickness / 2) / safeT, 0, 1));
      } else {
        uv.setXY(i, THREE.MathUtils.clamp((z + thickness / 2) / safeT, 0, 1), THREE.MathUtils.clamp(y / safeH, 0, 1));
      }
    }
    uv.needsUpdate = true;
  }

  geometryCache.set(key, geo);
  return geo;
}

export function getGeometryCacheStats(): { count: number; keys: string[] } {
  return {
    count: geometryCache.size,
    keys: Array.from(geometryCache.keys()),
  };
}

export function disposeGeometryCache(): number {
  let disposed = 0;
  for (const geo of geometryCache.values()) {
    geo.dispose();
    disposed += 1;
  }
  geometryCache.clear();
  return disposed;
}


