import type { Vec3 } from './types';

export interface ArenaBox {
  id: string;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  kind: 'plaza' | 'pavilion' | 'cover' | 'bridge' | 'pillar' | 'spire_base';
  theme: 'sandstone' | 'sun' | 'reef' | 'slate' | 'accent';
}

export interface ArenaRamp {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  yLow: number;
  yHigh: number;
  axis: 'x' | 'z';
  highSide: 'min' | 'max';
}

export interface LaunchPad {
  id: string;
  x: number;
  y: number;
  z: number;
  radius: number;
  boostY: number;
  boostX: number;
  boostZ: number;
}

export interface SpawnPoint {
  x: number;
  y: number;
  z: number;
  yaw: number; // radians; 0 faces -Z, Math.PI faces +Z
  teamBias?: 'sun' | 'reef';
}

export interface PickupSpot {
  id: string;
  kind: 'health' | 'shield' | 'overcharge';
  x: number;
  y: number;
  z: number;
}

export const ARENA_HALF_SIZE = 34; // 68m x 68m playable canyon bowl
export const PLAYER_RADIUS = 0.55;
export const PLAYER_HEIGHT = 1.85;
export const PLAYER_EYE_HEIGHT = 1.62;
export const GRAVITY = 24;
export const JUMP_VELOCITY = 9.4;

/**
 * Symmetric sunlit sport-arena layout:
 * - Central elevated Solar Plaza (y=2.2) with 4 broad ramps & iconic central Solar Spire
 * - Sun Side (-X) & Reef Side (+X) terraced pavilions with flanking cover crates
 * - North (-Z) & South (+Z) elevated lookout bridges reachable via Launch Pads
 * - Wide >= 4m corridors so no player or bot ever gets trapped
 */
export const ARENA_BOXES: ArenaBox[] = [
  // Central Solar Plaza deck
  { id: 'plaza_deck', minX: -7.5, maxX: 7.5, minY: 0, maxY: 2.2, minZ: -7.5, maxZ: 7.5, kind: 'plaza', theme: 'sandstone' },
  // Central Solar Spire pedestal (tall monument sits on top of this)
  { id: 'spire_pedestal', minX: -2.1, maxX: 2.1, minY: 2.2, maxY: 5.2, minZ: -2.1, maxZ: 2.1, kind: 'spire_base', theme: 'accent' },

  // Sun Side (-X) raised terrace & cover wall
  { id: 'sun_deck', minX: -27, maxX: -17.5, minY: 0, maxY: 2.6, minZ: -9, maxZ: 9, kind: 'pavilion', theme: 'sun' },
  { id: 'sun_back_shield', minX: -25.8, maxX: -24.4, minY: 2.6, maxY: 5.1, minZ: -5.5, maxZ: 5.5, kind: 'cover', theme: 'sun' },
  { id: 'sun_cover_n', minX: -14.5, maxX: -12.3, minY: 0, maxY: 2.1, minZ: -12.5, maxZ: -6.5, kind: 'cover', theme: 'sandstone' },
  { id: 'sun_cover_s', minX: -14.5, maxX: -12.3, minY: 0, maxY: 2.1, minZ: 6.5, maxZ: 12.5, kind: 'cover', theme: 'sandstone' },

  // Reef Side (+X) raised terrace & cover wall
  { id: 'reef_deck', minX: 17.5, maxX: 27, minY: 0, maxY: 2.6, minZ: -9, maxZ: 9, kind: 'pavilion', theme: 'reef' },
  { id: 'reef_back_shield', minX: 24.4, maxX: 25.8, minY: 2.6, maxY: 5.1, minZ: -5.5, maxZ: 5.5, kind: 'cover', theme: 'reef' },
  { id: 'reef_cover_n', minX: 12.3, maxX: 14.5, minY: 0, maxY: 2.1, minZ: -12.5, maxZ: -6.5, kind: 'cover', theme: 'sandstone' },
  { id: 'reef_cover_s', minX: 12.3, maxX: 14.5, minY: 0, maxY: 2.1, minZ: 6.5, maxZ: 12.5, kind: 'cover', theme: 'sandstone' },

  // North (-Z) elevated sniper bridge & flanking pillars
  { id: 'north_bridge', minX: -11, maxX: 11, minY: 0, maxY: 3.4, minZ: -25.5, maxZ: -19.5, kind: 'bridge', theme: 'slate' },
  { id: 'north_parapet_l', minX: -9.5, maxX: -4.2, minY: 3.4, maxY: 4.55, minZ: -20.2, maxZ: -19.5, kind: 'cover', theme: 'slate' },
  { id: 'north_parapet_r', minX: 4.2, maxX: 9.5, minY: 3.4, maxY: 4.55, minZ: -20.2, maxZ: -19.5, kind: 'cover', theme: 'slate' },

  // South (+Z) elevated sniper bridge & flanking pillars
  { id: 'south_bridge', minX: -11, maxX: 11, minY: 0, maxY: 3.4, minZ: 19.5, maxZ: 25.5, kind: 'bridge', theme: 'slate' },
  { id: 'south_parapet_l', minX: -9.5, maxX: -4.2, minY: 3.4, maxY: 4.55, minZ: 19.5, maxZ: 20.2, kind: 'cover', theme: 'slate' },
  { id: 'south_parapet_r', minX: 4.2, maxX: 9.5, minY: 3.4, maxY: 4.55, minZ: 19.5, maxZ: 20.2, kind: 'cover', theme: 'slate' },

  // Corner tactical sport crates / rock monoliths for flanking cover
  { id: 'crate_nw', minX: -23, maxX: -18.8, minY: 0, maxY: 2.3, minZ: -22.5, maxZ: -18.5, kind: 'pillar', theme: 'sandstone' },
  { id: 'crate_ne', minX: 18.8, maxX: 23, minY: 0, maxY: 2.3, minZ: -22.5, maxZ: -18.5, kind: 'pillar', theme: 'sandstone' },
  { id: 'crate_sw', minX: -23, maxX: -18.8, minY: 0, maxY: 2.3, minZ: 18.5, maxZ: 22.5, kind: 'pillar', theme: 'sandstone' },
  { id: 'crate_se', minX: 18.8, maxX: 23, minY: 0, maxY: 2.3, minZ: 18.5, maxZ: 22.5, kind: 'pillar', theme: 'sandstone' },
];

export const ARENA_RAMPS: ArenaRamp[] = [
  // 4 broad ramps onto Central Plaza
  { id: 'ramp_plaza_w', minX: -12.5, maxX: -7.5, minZ: -3.2, maxZ: 3.2, yLow: 0, yHigh: 2.2, axis: 'x', highSide: 'max' },
  { id: 'ramp_plaza_e', minX: 7.5, maxX: 12.5, minZ: -3.2, maxZ: 3.2, yLow: 0, yHigh: 2.2, axis: 'x', highSide: 'min' },
  { id: 'ramp_plaza_n', minX: -3.2, maxX: 3.2, minZ: -12.5, maxZ: -7.5, yLow: 0, yHigh: 2.2, axis: 'z', highSide: 'max' },
  { id: 'ramp_plaza_s', minX: -3.2, maxX: 3.2, minZ: 7.5, maxZ: 12.5, yLow: 0, yHigh: 2.2, axis: 'z', highSide: 'min' },

  // Ramps onto Sun & Reef terraces
  { id: 'ramp_sun_n', minX: -24.5, maxX: -19.5, minZ: -14.8, maxZ: -9, yLow: 0, yHigh: 2.6, axis: 'z', highSide: 'max' },
  { id: 'ramp_sun_s', minX: -24.5, maxX: -19.5, minZ: 9, maxZ: 14.8, yLow: 0, yHigh: 2.6, axis: 'z', highSide: 'min' },
  { id: 'ramp_reef_n', minX: 19.5, maxX: 24.5, minZ: -14.8, maxZ: -9, yLow: 0, yHigh: 2.6, axis: 'z', highSide: 'max' },
  { id: 'ramp_reef_s', minX: 19.5, maxX: 24.5, minZ: 9, maxZ: 14.8, yLow: 0, yHigh: 2.6, axis: 'z', highSide: 'min' },
];

export const LAUNCH_PADS: LaunchPad[] = [
  { id: 'pad_nw', x: -13.5, y: 0.04, z: -22.5, radius: 1.9, boostY: 14.8, boostX: 5.5, boostZ: 0 },
  { id: 'pad_ne', x: 13.5, y: 0.04, z: -22.5, radius: 1.9, boostY: 14.8, boostX: -5.5, boostZ: 0 },
  { id: 'pad_sw', x: -13.5, y: 0.04, z: 22.5, radius: 1.9, boostY: 14.8, boostX: 5.5, boostZ: 0 },
  { id: 'pad_se', x: 13.5, y: 0.04, z: 22.5, radius: 1.9, boostY: 14.8, boostX: -5.5, boostZ: 0 },
];

export const PICKUP_SPOTS: PickupSpot[] = [
  { id: 'pick_med_n', kind: 'health', x: 0, y: 3.4, z: -22.5 },
  { id: 'pick_med_s', kind: 'health', x: 0, y: 3.4, z: 22.5 },
  { id: 'pick_shield_w', kind: 'shield', x: -21.5, y: 2.6, z: 0 },
  { id: 'pick_shield_e', kind: 'shield', x: 21.5, y: 2.6, z: 0 },
  { id: 'pick_over_nw', kind: 'overcharge', x: -5.2, y: 2.2, z: -5.2 },
  { id: 'pick_over_se', kind: 'overcharge', x: 5.2, y: 2.2, z: 5.2 },
];

/**
 * All 8 spawn points sit on wide open lanes (0, y, z) facing directly toward
 * the central Solar Spire (0, 0, 0) so the first frame always has a dramatic vista.
 * Yaw convention: camera forward is (-sin(yaw), 0, -cos(yaw)).
 */
export const SPAWN_POINTS: SpawnPoint[] = [
  { x: 0, y: 0, z: 16.2, yaw: 0, teamBias: 'sun' }, // Faces -Z directly at Central Solar Spire!
  { x: 0, y: 0, z: -16.2, yaw: Math.PI, teamBias: 'reef' },
  { x: -16.2, y: 0, z: 0, yaw: -Math.PI / 2, teamBias: 'sun' },
  { x: 16.2, y: 0, z: 0, yaw: Math.PI / 2, teamBias: 'reef' },
  { x: -29.5, y: 0, z: -15.5, yaw: Math.atan2(-29.5, -15.5), teamBias: 'sun' },
  { x: 29.5, y: 0, z: 15.5, yaw: Math.atan2(29.5, 15.5), teamBias: 'reef' },
  { x: -29.5, y: 0, z: 15.5, yaw: Math.atan2(-29.5, 15.5), teamBias: 'sun' },
  { x: 29.5, y: 0, z: -15.5, yaw: Math.atan2(29.5, -15.5), teamBias: 'reef' },
  // Extended Solo Master 30-player courtyard & outer-corner spawn lanes (all clear of boxes & pads)
  { x: -10.2, y: 0, z: -15.5, yaw: Math.atan2(-10.2, -15.5), teamBias: 'sun' },
  { x: 10.2, y: 0, z: 15.5, yaw: Math.atan2(10.2, 15.5), teamBias: 'reef' },
  { x: -10.2, y: 0, z: 15.5, yaw: Math.atan2(-10.2, 15.5), teamBias: 'sun' },
  { x: 10.2, y: 0, z: -15.5, yaw: Math.atan2(10.2, -15.5), teamBias: 'reef' },
  { x: -29.5, y: 0, z: -28.0, yaw: Math.atan2(-29.5, -28.0), teamBias: 'sun' },
  { x: 29.5, y: 0, z: 28.0, yaw: Math.atan2(29.5, 28.0), teamBias: 'reef' },
  { x: -29.5, y: 0, z: 28.0, yaw: Math.atan2(-29.5, 28.0), teamBias: 'sun' },
  { x: 29.5, y: 0, z: -28.0, yaw: Math.atan2(29.5, -28.0), teamBias: 'reef' },
];

export function computeYawToward(fromX: number, fromZ: number, toX: number, toZ: number): number {
  const dx = toX - fromX;
  const dz = toZ - fromZ;
  // Forward vector for yaw is (-sin(yaw), 0, -cos(yaw))
  return Math.atan2(-dx, -dz);
}

/**
 * Returns the walkable floor height at (x, z) for a character currently at currentY.
 * Handles flat arena floor (y=0), ramps, and elevated decks when the actor is on or above them.
 */
export function groundHeightAt(x: number, z: number, currentY = 0, stepUp = 0.65): number {
  let bestY = 0;

  // Check ramps first
  for (const r of ARENA_RAMPS) {
    if (x >= r.minX - 0.15 && x <= r.maxX + 0.15 && z >= r.minZ - 0.15 && z <= r.maxZ + 0.15) {
      let t = 0;
      if (r.axis === 'x') {
        t = (x - r.minX) / (r.maxX - r.minX);
      } else {
        t = (z - r.minZ) / (r.maxZ - r.minZ);
      }
      t = Math.max(0, Math.min(1, t));
      const rampY = r.highSide === 'max' ? r.yLow + t * (r.yHigh - r.yLow) : r.yHigh - t * (r.yHigh - r.yLow);
      if (rampY <= currentY + stepUp && rampY > bestY) {
        bestY = rampY;
      }
    }
  }

  // Check solid box tops
  for (const b of ARENA_BOXES) {
    if (x >= b.minX - PLAYER_RADIUS * 0.65 && x <= b.maxX + PLAYER_RADIUS * 0.65 && z >= b.minZ - PLAYER_RADIUS * 0.65 && z <= b.maxZ + PLAYER_RADIUS * 0.65) {
      if (b.maxY <= currentY + stepUp && b.maxY > bestY) {
        bestY = b.maxY;
      }
    }
  }

  return bestY;
}

/**
 * Resolves horizontal circle-vs-AABB collisions and clamps within playable arena perimeter.
 */
export function resolveArenaCollisions(
  x: number,
  y: number,
  z: number,
  radius = PLAYER_RADIUS,
): { x: number; y: number; z: number; hitWall: boolean } {
  let nx = x;
  let nz = z;
  let hitWall = false;

  const limit = ARENA_HALF_SIZE - radius;
  if (nx < -limit) {
    nx = -limit;
    hitWall = true;
  } else if (nx > limit) {
    nx = limit;
    hitWall = true;
  }
  if (nz < -limit) {
    nz = -limit;
    hitWall = true;
  } else if (nz > limit) {
    nz = limit;
    hitWall = true;
  }

  // Run two passes for smooth corner sliding
  for (let pass = 0; pass < 2; pass++) {
    for (const b of ARENA_BOXES) {
      // Skip boxes the player is standing on top of or safely above
      if (y >= b.maxY - 0.42) continue;
      // Skip boxes entirely above the player's head
      if (y + PLAYER_HEIGHT <= b.minY + 0.05) continue;

      const closestX = Math.max(b.minX, Math.min(nx, b.maxX));
      const closestZ = Math.max(b.minZ, Math.min(nz, b.maxZ));
      const dx = nx - closestX;
      const dz = nz - closestZ;
      const distSq = dx * dx + dz * dz;

      if (distSq < radius * radius) {
        hitWall = true;
        if (distSq > 1e-8) {
          const dist = Math.sqrt(distSq);
          const overlap = radius - dist;
          nx += (dx / dist) * overlap;
          nz += (dz / dist) * overlap;
        } else {
          // Center inside box: push out along shallowest axis
          const leftPen = Math.abs(nx - b.minX);
          const rightPen = Math.abs(b.maxX - nx);
          const topPen = Math.abs(nz - b.minZ);
          const botPen = Math.abs(b.maxZ - nz);
          const minPen = Math.min(leftPen, rightPen, topPen, botPen);
          if (minPen === leftPen) nx = b.minX - radius;
          else if (minPen === rightPen) nx = b.maxX + radius;
          else if (minPen === topPen) nz = b.minZ - radius;
          else nz = b.maxZ + radius;
        }
      }
    }
  }

  const floorY = groundHeightAt(nx, nz, y);
  const ny = y < floorY ? floorY : y;
  return { x: nx, y: ny, z: nz, hitWall };
}

export function checkLaunchPad(x: number, y: number, z: number): LaunchPad | null {
  for (const pad of LAUNCH_PADS) {
    const dx = x - pad.x;
    const dz = z - pad.z;
    if (dx * dx + dz * dz <= pad.radius * pad.radius && Math.abs(y - pad.y) <= 0.8) {
      return pad;
    }
  }
  return null;
}

/**
 * Ray-vs-AABB slab intersection for accurate hitscan wall occlusion.
 */
export function raycastArenaWalls(origin: Vec3, dir: Vec3, maxDist: number): { dist: number; point: Vec3 } | null {
  let closest = maxDist;
  let hit = false;

  // Floor plane intersection (y = 0)
  if (dir.y < -1e-5 && origin.y > 0) {
    const tFloor = -origin.y / dir.y;
    if (tFloor > 0 && tFloor < closest) {
      closest = tFloor;
      hit = true;
    }
  }

  // Arena solid boxes
  for (const b of ARENA_BOXES) {
    const t = rayIntersectsBox(origin, dir, b.minX, b.minY, b.minZ, b.maxX, b.maxY, b.maxZ);
    if (t !== null && t > 0.05 && t < closest) {
      closest = t;
      hit = true;
    }
  }

  if (!hit) return null;
  return {
    dist: closest,
    point: {
      x: origin.x + dir.x * closest,
      y: origin.y + dir.y * closest,
      z: origin.z + dir.z * closest,
    },
  };
}

export function rayIntersectsBox(
  origin: Vec3,
  dir: Vec3,
  minX: number,
  minY: number,
  minZ: number,
  maxX: number,
  maxY: number,
  maxZ: number,
): number | null {
  let tmin = -Infinity;
  let tmax = Infinity;

  const axes: Array<[number, number, number, number]> = [
    [origin.x, dir.x, minX, maxX],
    [origin.y, dir.y, minY, maxY],
    [origin.z, dir.z, minZ, maxZ],
  ];

  for (const [o, d, bmin, bmax] of axes) {
    if (Math.abs(d) < 1e-8) {
      if (o < bmin || o > bmax) return null;
    } else {
      let t1 = (bmin - o) / d;
      let t2 = (bmax - o) / d;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      tmin = Math.max(tmin, t1);
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) return null;
    }
  }

  if (tmax < 0) return null;
  return tmin >= 0 ? tmin : tmax;
}

export function hasLineOfSight(from: Vec3, to: Vec3): boolean {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dz = to.z - from.z;
  const dist = Math.hypot(dx, dy, dz);
  if (dist < 0.05) return true;
  const dir = { x: dx / dist, y: dy / dist, z: dz / dist };
  const wall = raycastArenaWalls(from, dir, dist - 0.1);
  return wall === null;
}
