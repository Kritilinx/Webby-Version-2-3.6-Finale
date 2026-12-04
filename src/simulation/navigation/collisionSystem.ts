import { WORKSTATIONS, transformLocalToWorld } from '../../scene/constants/workstations';

export type StaticColliderCategory =
  | 'wall'
  | 'partition'
  | 'desk'
  | 'chair'
  | 'sofa'
  | 'bookshelf'
  | 'cabinet'
  | 'table'
  | 'kitchenette'
  | 'decor';

export interface StaticBoxCollider {
  kind: 'box';
  id: string;
  category: StaticColliderCategory;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  exemptSlotIds?: string[];
}

export interface StaticCircleCollider {
  kind: 'circle';
  id: string;
  category: StaticColliderCategory;
  x: number;
  z: number;
  radius: number;
  exemptSlotIds?: string[];
}

export type StaticCollider = StaticBoxCollider | StaticCircleCollider;

const CHAR_STATIC_RADIUS = 0.22;
const GRID_STEP = 0.42;
const GRID_MIN_X = -13.5;
const GRID_MAX_X = 22.5;
const GRID_MIN_Z = -10.5;
const GRID_MAX_Z = 10.5;
const GRID_COLS = Math.floor((GRID_MAX_X - GRID_MIN_X) / GRID_STEP) + 1;
const GRID_ROWS = Math.floor((GRID_MAX_Z - GRID_MIN_Z) / GRID_STEP) + 1;

function makeDeskBoxCollider(
  id: string,
  center: [number, number, number],
  rotationY: number,
  width: number,
  depth: number,
): StaticBoxCollider {
  const isRotated90 = Math.abs(Math.sin(rotationY)) > 0.7;
  const spanX = (isRotated90 ? depth : width) / 2;
  const spanZ = (isRotated90 ? width : depth) / 2;
  return {
    kind: 'box',
    id,
    category: 'desk',
    minX: Number((center[0] - spanX).toFixed(3)),
    maxX: Number((center[0] + spanX).toFixed(3)),
    minZ: Number((center[2] - spanZ).toFixed(3)),
    maxZ: Number((center[2] + spanZ).toFixed(3)),
  };
}

function buildWorkstationColliders(): StaticCollider[] {
  const list: StaticCollider[] = [];
  for (const ws of WORKSTATIONS) {
    if (ws.isReception) {
      // Curved reception counter outer shell + inner work surface
      list.push({
        kind: 'box',
        id: `desk_${ws.id}`,
        category: 'desk',
        minX: -3.25,
        maxX: 0.45,
        minZ: 5.38,
        maxZ: 6.72,
      });
    } else {
      list.push(makeDeskBoxCollider(`desk_${ws.id}`, ws.deskPosition, ws.deskRotationY, ws.deskWidth, ws.deskDepth));
    }

    const chairPos = transformLocalToWorld(ws.deskPosition, ws.deskRotationY, ws.chairLocalOffset);
    list.push({
      kind: 'circle',
      id: `chair_${ws.id}`,
      category: 'chair',
      x: chairPos[0],
      z: chairPos[2],
      radius: 0.27,
      exemptSlotIds: [ws.id],
    });
  }
  return list;
}

/**
 * Complete static obstacle registry covering outer walls, interior partitions,
 * raised platform ledges, desks, chairs, sofas, bookshelves, cabinets, tables,
 * kitchenette/coffee counter, rolling cart, and large plants/lamps.
 */
export const STATIC_OBSTACLES: StaticCollider[] = [
  // 1. Outer perimeter walls (5) — South entrance doorway [-4.5 .. -1.1] stays open
  { kind: 'box', id: 'wall_north', category: 'wall', minX: -14.3, maxX: 23.3, minZ: -11.32, maxZ: -10.68 },
  { kind: 'box', id: 'wall_west', category: 'wall', minX: -14.32, maxX: -13.68, minZ: -11.3, maxZ: 11.3 },
  { kind: 'box', id: 'wall_east', category: 'wall', minX: 22.69, maxX: 23.31, minZ: -11.3, maxZ: 11.3 },
  { kind: 'box', id: 'wall_south_left', category: 'wall', minX: -14.1, maxX: -4.5, minZ: 10.69, maxZ: 11.31 },
  { kind: 'box', id: 'wall_south_right', category: 'wall', minX: -1.1, maxX: 23.1, minZ: 10.69, maxZ: 11.31 },

  // 2. Interior partitions & Director platform edge rails (10) — leaves doorways & steps open
  { kind: 'box', id: 'part_director_east', category: 'partition', minX: -5.78, maxX: -5.42, minZ: -10.7, maxZ: -5.55 },
  { kind: 'box', id: 'part_director_edge_se', category: 'partition', minX: -5.78, maxX: -5.42, minZ: -3.35, maxZ: -2.45 },
  { kind: 'box', id: 'part_director_south', category: 'partition', minX: -13.6, maxX: -5.45, minZ: -2.74, maxZ: -2.36 },
  { kind: 'box', id: 'part_meeting_west', category: 'partition', minX: 4.82, maxX: 5.18, minZ: -10.5, maxZ: -6.3 },
  { kind: 'box', id: 'part_meeting_south', category: 'partition', minX: 5.1, maxX: 10.3, minZ: -2.76, maxZ: -2.44 },
  { kind: 'box', id: 'part_reception', category: 'partition', minX: -5.1, maxX: 1.1, minZ: 3.61, maxZ: 3.99 },
  { kind: 'box', id: 'part_research', category: 'partition', minX: -6.16, maxX: -5.84, minZ: -2.0, maxZ: 4.4 },
  { kind: 'box', id: 'part_breakroom', category: 'partition', minX: 6.2, maxX: 13.4, minZ: 3.48, maxZ: 3.82 },
  { kind: 'box', id: 'part_content_north', category: 'partition', minX: 13.84, maxX: 14.16, minZ: -10.9, maxZ: -1.5 },
  { kind: 'box', id: 'part_content_mid', category: 'partition', minX: 13.84, maxX: 14.16, minZ: 1.5, maxZ: 6.3 },
  { kind: 'box', id: 'part_content_south', category: 'partition', minX: 13.84, maxX: 14.16, minZ: 8.85, maxZ: 10.95 },

  // 3. Standardized Workstations (8 desks + 8 chairs = 16) + central workspace planter divider
  ...buildWorkstationColliders(),
  { kind: 'box', id: 'ws_planter_divider', category: 'partition', minX: -3.1, maxX: 2.5, minZ: -4.22, maxZ: -3.88 },

  // 4. Meeting Room & Director Visitor Chairs (8)
  { kind: 'circle', id: 'chair_mtg_n1', category: 'chair', x: 8.2, z: -7.8, radius: 0.24, exemptSlotIds: ['meeting_n1'] },
  { kind: 'circle', id: 'chair_mtg_n2', category: 'chair', x: 10.2, z: -7.8, radius: 0.24, exemptSlotIds: ['meeting_n2'] },
  { kind: 'circle', id: 'chair_mtg_s1', category: 'chair', x: 8.2, z: -5.0, radius: 0.24, exemptSlotIds: ['meeting_s1'] },
  { kind: 'circle', id: 'chair_mtg_s2', category: 'chair', x: 10.2, z: -5.0, radius: 0.24, exemptSlotIds: ['meeting_s2'] },
  { kind: 'circle', id: 'chair_mtg_w', category: 'chair', x: 6.7, z: -6.4, radius: 0.24, exemptSlotIds: ['meeting_w'] },
  { kind: 'circle', id: 'chair_mtg_e', category: 'chair', x: 11.7, z: -6.4, radius: 0.24, exemptSlotIds: ['meeting_e'] },
  { kind: 'circle', id: 'chair_dir_vis_w', category: 'chair', x: -10.2, z: -4.6, radius: 0.26 },
  { kind: 'circle', id: 'chair_dir_vis_e', category: 'chair', x: -8.8, z: -4.6, radius: 0.26 },

  // 5. Sofas (3)
  { kind: 'box', id: 'sofa_reception', category: 'sofa', minX: -4.96, maxX: -4.04, minZ: 6.75, maxZ: 8.85, exemptSlotIds: ['reception_sofa'] },
  { kind: 'box', id: 'sofa_break_west', category: 'sofa', minX: 3.34, maxX: 4.26, minZ: 6.52, maxZ: 8.88, exemptSlotIds: ['break_sofa_w1', 'break_sofa_w2'] },
  { kind: 'box', id: 'sofa_break_north', category: 'sofa', minX: 5.32, maxX: 7.48, minZ: 4.69, maxZ: 5.61, exemptSlotIds: ['break_sofa_n1', 'break_sofa_n2'] },

  // 6. Bookshelves & Supply Shelves (6)
  { kind: 'box', id: 'shelf_dir_w', category: 'bookshelf', minX: -12.68, maxX: -10.92, minZ: -10.32, maxZ: -9.88 },
  { kind: 'box', id: 'shelf_dir_e', category: 'bookshelf', minX: -8.48, maxX: -6.72, minZ: -10.32, maxZ: -9.88 },
  { kind: 'box', id: 'shelf_res_n', category: 'bookshelf', minX: -13.22, maxX: -12.78, minZ: -1.42, maxZ: 0.42 },
  { kind: 'box', id: 'shelf_res_s', category: 'bookshelf', minX: -13.22, maxX: -12.78, minZ: 1.08, maxZ: 2.92 },
  { kind: 'box', id: 'shelf_stg_w', category: 'bookshelf', minX: 7.55, maxX: 9.65, minZ: -1.92, maxZ: -1.38 },
  { kind: 'box', id: 'shelf_stg_e', category: 'bookshelf', minX: 10.15, maxX: 12.25, minZ: -1.92, maxZ: -1.38 },

  // 7. Storage Cabinets & Rolling Cart (6)
  { kind: 'box', id: 'cab_ws_w', category: 'cabinet', minX: -4.38, maxX: -2.82, minZ: 0.72, maxZ: 1.28 },
  { kind: 'box', id: 'cab_ws_e', category: 'cabinet', minX: 2.22, maxX: 3.78, minZ: 0.72, maxZ: 1.28 },
  { kind: 'box', id: 'cab_res', category: 'cabinet', minX: -8.28, maxX: -6.72, minZ: -1.88, maxZ: -1.32 },
  { kind: 'box', id: 'cab_cre', category: 'cabinet', minX: -8.3, maxX: -6.7, minZ: 9.32, maxZ: 9.88 },
  { kind: 'box', id: 'cab_stg_w', category: 'cabinet', minX: 5.92, maxX: 6.48, minZ: -0.35, maxZ: 1.55 },
  { kind: 'box', id: 'cart_stg', category: 'cabinet', minX: 9.72, maxX: 10.68, minZ: 1.18, maxZ: 1.82 },

  // 8. Tables & Kitchenette / Espresso Machine Counter (4)
  { kind: 'box', id: 'table_meeting', category: 'table', minX: 7.18, maxX: 11.22, minZ: -7.45, maxZ: -5.35 },
  { kind: 'box', id: 'table_break_coffee', category: 'table', minX: 5.52, maxX: 7.08, minZ: 7.11, maxZ: 8.09 },
  { kind: 'circle', id: 'table_rec_side', category: 'table', x: -4.4, z: 9.5, radius: 0.34 },
  { kind: 'box', id: 'kitchenette_coffee', category: 'kitchenette', minX: 8.86, maxX: 12.14, minZ: 4.08, maxZ: 5.02 },

  // 9. Large Plants, Reading Pouf & Floor Lamp (13)
  { kind: 'circle', id: 'decor_pouf_res', category: 'decor', x: -7.6, z: 2.8, radius: 0.38 },
  { kind: 'circle', id: 'decor_tree_rec_w', category: 'decor', x: -4.6, z: 5.3, radius: 0.34 },
  { kind: 'circle', id: 'decor_tree_rec_e', category: 'decor', x: 0.7, z: 5.4, radius: 0.34 },
  { kind: 'circle', id: 'decor_plant_rec', category: 'decor', x: 0.6, z: 9.7, radius: 0.3 },
  { kind: 'circle', id: 'decor_tree_dir', category: 'decor', x: -12.6, z: -3.6, radius: 0.36 },
  { kind: 'circle', id: 'decor_plant_ws', category: 'decor', x: 4.1, z: -9.6, radius: 0.34 },
  { kind: 'circle', id: 'decor_tree_mtg', category: 'decor', x: 12.8, z: -9.8, radius: 0.34 },
  { kind: 'circle', id: 'decor_plant_res', category: 'decor', x: -12.8, z: 3.6, radius: 0.32 },
  { kind: 'circle', id: 'decor_tree_cre', category: 'decor', x: -12.6, z: 9.8, radius: 0.34 },
  { kind: 'circle', id: 'decor_lamp_brk', category: 'decor', x: 3.3, z: 9.7, radius: 0.25 },
  { kind: 'circle', id: 'decor_tree_brk', category: 'decor', x: 12.5, z: 9.4, radius: 0.36 },
  { kind: 'circle', id: 'decor_plant_brk', category: 'decor', x: 12.6, z: 5.8, radius: 0.32 },
  { kind: 'circle', id: 'decor_plant_stg', category: 'decor', x: 12.8, z: 2.2, radius: 0.32 },

  // 10. Content Production Room Review Table, Chairs, Cabinet & Plants
  { kind: 'box', id: 'table_content_review', category: 'table', minX: 16.1, maxX: 17.9, minZ: 2.55, maxZ: 3.85 },
  { kind: 'circle', id: 'chair_content_rev_1', category: 'chair', x: 17.0, z: 2.15, radius: 0.24, exemptSlotIds: ['content_rev_1'] },
  { kind: 'circle', id: 'chair_content_rev_2', category: 'chair', x: 17.0, z: 4.25, radius: 0.24, exemptSlotIds: ['content_rev_2'] },
  { kind: 'circle', id: 'chair_content_rev_3', category: 'chair', x: 15.7, z: 3.2, radius: 0.24, exemptSlotIds: ['content_rev_3'] },
  { kind: 'circle', id: 'chair_content_rev_4', category: 'chair', x: 18.3, z: 3.2, radius: 0.24, exemptSlotIds: ['content_rev_4'] },
  { kind: 'box', id: 'cab_content', category: 'cabinet', minX: 15.7, maxX: 17.5, minZ: 9.2, maxZ: 9.8 },
  { kind: 'circle', id: 'decor_tree_content', category: 'decor', x: 21.8, z: -9.5, radius: 0.34 },
  { kind: 'circle', id: 'decor_plant_content', category: 'decor', x: 21.7, z: 9.3, radius: 0.34 },
];

function isExempt(collider: StaticCollider, exemptSlotIds?: string[]): boolean {
  if (!exemptSlotIds || exemptSlotIds.length === 0 || !collider.exemptSlotIds) return false;
  for (const id of exemptSlotIds) {
    if (collider.exemptSlotIds.includes(id)) return true;
  }
  return false;
}

/**
 * Checks whether a circle of given radius centered at (x, z) collides with any static obstacle.
 */
export function isCircleBlocked(
  x: number,
  z: number,
  radius = CHAR_STATIC_RADIUS,
  exemptSlotIds?: string[],
): boolean {
  if (x < -13.68 + radius || x > 22.69 - radius || z < -10.68 + radius || z > 10.69 - radius) {
    // Allow Reception south doorway threshold
    const inDoorway = x >= -4.4 && x <= -1.2 && z >= 10.2 && z <= 10.85;
    if (!inDoorway) return true;
  }

  for (const col of STATIC_OBSTACLES) {
    if (isExempt(col, exemptSlotIds)) continue;
    if (col.kind === 'box') {
      const closestX = Math.max(col.minX, Math.min(x, col.maxX));
      const closestZ = Math.max(col.minZ, Math.min(z, col.maxZ));
      const dx = x - closestX;
      const dz = z - closestZ;
      if (dx * dx + dz * dz < radius * radius) return true;
    } else {
      const dx = x - col.x;
      const dz = z - col.z;
      const minD = radius + col.radius;
      if (dx * dx + dz * dz < minD * minD) return true;
    }
  }
  return false;
}

/**
 * Sweeps a circle along segment (x0, z0) -> (x1, z1) to test obstacle-free line of sight.
 */
export function isSegmentClear(
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  radius = CHAR_STATIC_RADIUS,
  exemptSlotIds?: string[],
): boolean {
  const dist = Math.hypot(x1 - x0, z1 - z0);
  const steps = Math.max(2, Math.ceil(dist / 0.2));
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const x = x0 + (x1 - x0) * t;
    const z = z0 + (z1 - z0) * t;
    if (isCircleBlocked(x, z, radius, exemptSlotIds)) return false;
  }
  return true;
}

/**
 * Resolves static wall and furniture overlap by pushing the character cleanly out
 * along the minimum penetration vector.
 */
export function resolveStaticCollisions(
  x: number,
  z: number,
  radius = CHAR_STATIC_RADIUS,
  exemptSlotIds?: string[],
): [number, number] {
  let rx = x;
  let rz = z;

  for (let pass = 0; pass < 2; pass++) {
    for (const col of STATIC_OBSTACLES) {
      if (isExempt(col, exemptSlotIds)) continue;

      if (col.kind === 'box') {
        const closestX = Math.max(col.minX, Math.min(rx, col.maxX));
        const closestZ = Math.max(col.minZ, Math.min(rz, col.maxZ));
        const dx = rx - closestX;
        const dz = rz - closestZ;
        const distSq = dx * dx + dz * dz;

        if (distSq < radius * radius) {
          if (distSq > 1e-6) {
            const dist = Math.sqrt(distSq);
            const push = radius - dist;
            rx += (dx / dist) * push;
            rz += (dz / dist) * push;
          } else {
            // Center is inside AABB: push toward nearest box face
            const left = rx - col.minX;
            const right = col.maxX - rx;
            const top = rz - col.minZ;
            const bottom = col.maxZ - rz;
            const minEdge = Math.min(left, right, top, bottom);
            if (minEdge === left) rx = col.minX - radius;
            else if (minEdge === right) rx = col.maxX + radius;
            else if (minEdge === top) rz = col.minZ - radius;
            else rz = col.maxZ + radius;
          }
        }
      } else {
        const dx = rx - col.x;
        const dz = rz - col.z;
        const minD = radius + col.radius;
        const distSq = dx * dx + dz * dz;
        if (distSq < minD * minD) {
          const dist = Math.sqrt(distSq);
          if (dist > 1e-5) {
            const push = minD - dist;
            rx += (dx / dist) * push;
            rz += (dz / dist) * push;
          } else {
            rx += minD;
          }
        }
      }
    }
  }

  return [rx, rz];
}

// Precomputed static walkability grid (0 = walkable, 1 = blocked)
const baseWalkGrid = new Uint8Array(GRID_COLS * GRID_ROWS);
let baseGridBuilt = false;

function ensureBaseGrid(): void {
  if (baseGridBuilt) return;
  for (let r = 0; r < GRID_ROWS; r++) {
    const z = GRID_MIN_Z + r * GRID_STEP;
    for (let c = 0; c < GRID_COLS; c++) {
      const x = GRID_MIN_X + c * GRID_STEP;
      baseWalkGrid[r * GRID_COLS + c] = isCircleBlocked(x, z, CHAR_STATIC_RADIUS) ? 1 : 0;
    }
  }
  baseGridBuilt = true;
}

function worldToCell(x: number, z: number): [number, number] {
  const c = Math.max(0, Math.min(GRID_COLS - 1, Math.round((x - GRID_MIN_X) / GRID_STEP)));
  const r = Math.max(0, Math.min(GRID_ROWS - 1, Math.round((z - GRID_MIN_Z) / GRID_STEP)));
  return [c, r];
}

function cellToWorld(c: number, r: number): [number, number] {
  return [GRID_MIN_X + c * GRID_STEP, GRID_MIN_Z + r * GRID_STEP];
}

function isCellWalkable(
  c: number,
  r: number,
  exemptSlotIds?: string[],
  dynamicBlockers?: { x: number; z: number; radius: number }[],
): boolean {
  if (c < 0 || c >= GRID_COLS || r < 0 || r >= GRID_ROWS) return false;
  const idx = r * GRID_COLS + c;
  const [wx, wz] = cellToWorld(c, r);

  if (baseWalkGrid[idx] === 1) {
    // Re-check with exemptions if this cell could belong to an exempted chair/sofa
    if (!exemptSlotIds || exemptSlotIds.length === 0) return false;
    if (isCircleBlocked(wx, wz, CHAR_STATIC_RADIUS, exemptSlotIds)) return false;
  }

  if (dynamicBlockers && dynamicBlockers.length > 0) {
    for (const blk of dynamicBlockers) {
      const dx = wx - blk.x;
      const dz = wz - blk.z;
      const rad = blk.radius + 0.12;
      if (dx * dx + dz * dz < rad * rad) return false;
    }
  }
  return true;
}

function findNearestWalkableCell(
  startC: number,
  startR: number,
  exemptSlotIds?: string[],
  dynamicBlockers?: { x: number; z: number; radius: number }[],
): [number, number] {
  if (isCellWalkable(startC, startR, exemptSlotIds, dynamicBlockers)) return [startC, startR];
  for (let rad = 1; rad <= 6; rad++) {
    let best: [number, number] | null = null;
    let bestD = Infinity;
    for (let dr = -rad; dr <= rad; dr++) {
      for (let dc = -rad; dc <= rad; dc++) {
        const nc = startC + dc;
        const nr = startR + dr;
        if (isCellWalkable(nc, nr, exemptSlotIds, dynamicBlockers)) {
          const d = dc * dc + dr * dr;
          if (d < bestD) {
            bestD = d;
            best = [nc, nr];
          }
        }
      }
    }
    if (best) return best;
  }
  return [startC, startR];
}

/**
 * Finds the nearest obstacle-free walkable coordinate around (x, z).
 */
export function findNearestWalkablePoint(
  x: number,
  z: number,
  radius = CHAR_STATIC_RADIUS,
  exemptSlotIds?: string[],
): [number, number] {
  if (!isCircleBlocked(x, z, radius, exemptSlotIds)) return [x, z];
  for (let r = 0.25; r <= 1.8; r += 0.25) {
    for (let a = 0; a < 12; a++) {
      const ang = (a / 12) * Math.PI * 2;
      const cx = x + Math.cos(ang) * r;
      const cz = z + Math.sin(ang) * r;
      if (!isCircleBlocked(cx, cz, radius, exemptSlotIds)) {
        return [cx, cz];
      }
    }
  }
  return resolveStaticCollisions(x, z, radius, exemptSlotIds);
}

/**
 * Computes an obstacle-free, smoothed 2D/3D path around all walls, desks, chairs,
 * shelves, and other static/dynamic obstacles using Grid A* + line-of-sight pruning.
 */
export function computeCollisionFreePath(
  startPos: [number, number, number],
  targetPos: [number, number, number],
  getFloorHeight: (x: number, z: number) => number,
  exemptSlotIds?: string[],
  dynamicBlockers?: { x: number; z: number; radius: number }[],
): [number, number, number][] {
  ensureBaseGrid();

  // Fast path if straight line is completely clear of static & dynamic obstacles
  if (
    (!dynamicBlockers || dynamicBlockers.length === 0) &&
    isSegmentClear(startPos[0], startPos[2], targetPos[0], targetPos[2], CHAR_STATIC_RADIUS, exemptSlotIds)
  ) {
    return [[targetPos[0], getFloorHeight(targetPos[0], targetPos[2]), targetPos[2]]];
  }

  const rawStart = worldToCell(startPos[0], startPos[2]);
  const rawGoal = worldToCell(targetPos[0], targetPos[2]);
  const [sc, sr] = findNearestWalkableCell(rawStart[0], rawStart[1], exemptSlotIds);
  const [gc, gr] = findNearestWalkableCell(rawGoal[0], rawGoal[1], exemptSlotIds, dynamicBlockers);

  const totalCells = GRID_COLS * GRID_ROWS;
  const gScore = new Float32Array(totalCells).fill(Infinity);
  const fScore = new Float32Array(totalCells).fill(Infinity);
  const cameFrom = new Int32Array(totalCells).fill(-1);
  const closed = new Uint8Array(totalCells);
  const inOpen = new Uint8Array(totalCells);

  const startIdx = sr * GRID_COLS + sc;
  const goalIdx = gr * GRID_COLS + gc;
  gScore[startIdx] = 0;
  fScore[startIdx] = Math.hypot(gc - sc, gr - sr);

  const openList: number[] = [startIdx];
  inOpen[startIdx] = 1;

  const dirs: [number, number, number][] = [
    [1, 0, 1],
    [-1, 0, 1],
    [0, 1, 1],
    [0, -1, 1],
    [1, 1, 1.414],
    [-1, 1, 1.414],
    [1, -1, 1.414],
    [-1, -1, 1.414],
  ];

  let found = false;
  while (openList.length > 0) {
    let bestPos = 0;
    let bestF = fScore[openList[0]];
    for (let i = 1; i < openList.length; i++) {
      const f = fScore[openList[i]];
      if (f < bestF) {
        bestF = f;
        bestPos = i;
      }
    }

    const current = openList[bestPos];
    openList[bestPos] = openList[openList.length - 1];
    openList.pop();
    inOpen[current] = 0;

    if (current === goalIdx) {
      found = true;
      break;
    }

    closed[current] = 1;
    const cc = current % GRID_COLS;
    const cr = Math.floor(current / GRID_COLS);

    for (const [dc, dr, cost] of dirs) {
      const nc = cc + dc;
      const nr = cr + dr;
      if (nc < 0 || nc >= GRID_COLS || nr < 0 || nr >= GRID_ROWS) continue;
      const nIdx = nr * GRID_COLS + nc;
      if (closed[nIdx] === 1) continue;

      // Prevent diagonal corner-cutting across blocked orthogonal neighbors
      if (dc !== 0 && dr !== 0) {
        if (
          !isCellWalkable(cc + dc, cr, exemptSlotIds, dynamicBlockers) ||
          !isCellWalkable(cc, cr + dr, exemptSlotIds, dynamicBlockers)
        ) {
          continue;
        }
      }

      if (nIdx !== goalIdx && !isCellWalkable(nc, nr, exemptSlotIds, dynamicBlockers)) {
        continue;
      }

      const tentativeG = gScore[current] + cost;
      if (tentativeG < gScore[nIdx]) {
        cameFrom[nIdx] = current;
        gScore[nIdx] = tentativeG;
        fScore[nIdx] = tentativeG + Math.hypot(gc - nc, gr - nr);
        if (inOpen[nIdx] === 0) {
          openList.push(nIdx);
          inOpen[nIdx] = 1;
        }
      }
    }
  }

  if (!found) {
    // Retry without dynamic blockers if peers temporarily pinched every path
    if (dynamicBlockers && dynamicBlockers.length > 0) {
      return computeCollisionFreePath(startPos, targetPos, getFloorHeight, exemptSlotIds);
    }
    return [[targetPos[0], getFloorHeight(targetPos[0], targetPos[2]), targetPos[2]]];
  }

  const rawPoints: [number, number][] = [];
  let trace = goalIdx;
  while (trace !== -1 && trace !== startIdx) {
    const tc = trace % GRID_COLS;
    const tr = Math.floor(trace / GRID_COLS);
    rawPoints.unshift(cellToWorld(tc, tr));
    trace = cameFrom[trace];
  }

  // Smooth path with greedy line-of-sight string-pulling
  const smoothed: [number, number, number][] = [];
  let anchorX = startPos[0];
  let anchorZ = startPos[2];
  let i = 0;

  while (i < rawPoints.length) {
    let farthest = i;
    for (let j = rawPoints.length - 1; j > i; j--) {
      if (isSegmentClear(anchorX, anchorZ, rawPoints[j][0], rawPoints[j][1], CHAR_STATIC_RADIUS, exemptSlotIds)) {
        farthest = j;
        break;
      }
    }
    const [wx, wz] = rawPoints[farthest];
    smoothed.push([wx, getFloorHeight(wx, wz), wz]);
    anchorX = wx;
    anchorZ = wz;
    i = farthest + 1;
  }

  // Append exact targetPos if distinct from final waypoint
  const last = smoothed[smoothed.length - 1];
  if (!last || Math.hypot(last[0] - targetPos[0], last[2] - targetPos[2]) > 0.08) {
    smoothed.push([targetPos[0], getFloorHeight(targetPos[0], targetPos[2]), targetPos[2]]);
  }

  return smoothed;
}
