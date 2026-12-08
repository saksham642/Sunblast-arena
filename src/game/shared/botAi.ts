import {
  ARENA_HALF_SIZE,
  checkLaunchPad,
  computeYawToward,
  GRAVITY,
  groundHeightAt,
  hasLineOfSight,
  JUMP_VELOCITY,
  PLAYER_EYE_HEIGHT,
  resolveArenaCollisions,
} from './arenaMap';
import { canDamageTarget, WEAPONS } from './combatRules';
import type { BotArchetype, CombatantSnapshot, GameMode, Vec3, WeaponId } from './types';

export interface BotBrain {
  archetype: BotArchetype;
  strafeDir: number;
  strafeTimer: number;
  fireCooldown: number;
  telegraphTimer: number;
  telegraphDuration: number;
  telegraphTargetId: string | null;
  waypoint: { x: number; z: number };
  waypointTimer: number;
  jumpCooldown: number;
}

export interface BotStepResult {
  fired: boolean;
  aimDir?: Vec3;
  weapon: WeaponId;
}

const ARENA_PATROL_POINTS: Array<{ x: number; z: number }> = [
  { x: 0, z: -15 },
  { x: 0, z: 15 },
  { x: -15, z: 0 },
  { x: 15, z: 0 },
  { x: -21, z: 0 },
  { x: 21, z: 0 },
  { x: 0, z: -22 },
  { x: 0, z: 22 },
  { x: -5, z: -5 },
  { x: 5, z: 5 },
  { x: -13.5, z: -22.5 },
  { x: 13.5, z: 22.5 },
];

export function weaponForArchetype(archetype: BotArchetype): WeaponId {
  switch (archetype) {
    case 'flanker':
      return 'pulse';
    case 'brawler':
      return 'scatter';
    case 'ranger':
      return 'rail';
  }
}

export function createBotBrain(archetype: BotArchetype, seedIndex: number): BotBrain {
  const wp = ARENA_PATROL_POINTS[seedIndex % ARENA_PATROL_POINTS.length];
  return {
    archetype,
    strafeDir: seedIndex % 2 === 0 ? 1 : -1,
    strafeTimer: 1.5 + (seedIndex % 3) * 0.6,
    fireCooldown: 1.4 + (seedIndex % 3) * 0.45,
    telegraphTimer: 0,
    telegraphDuration: 0.58,
    telegraphTargetId: null,
    waypoint: { ...wp },
    waypointTimer: 3.5,
    jumpCooldown: 0,
  };
}

/**
 * Steps one bot using one of 3 distinct tactical policies:
 * - flanker: fast lateral orbiting around targets at mid-range (10-16m) with Pulse Carbine
 * - brawler: aggressive rush + jump closing inside 9m with Scatter Blaster
 * - ranger: kites away to 18-28m high-ground distance, holds visible 0.58s telegraph before Rail shot
 */
export function stepBotActor(
  bot: CombatantSnapshot,
  brain: BotBrain,
  allCombatants: CombatantSnapshot[],
  mode: GameMode,
  dt: number,
  attackTokenBudget: Map<string, number>,
  rng: () => number = Math.random,
  gracePeriodActive = false,
): BotStepResult {
  const weapon = weaponForArchetype(brain.archetype);
  bot.weapon = weapon;

  if (!bot.alive) {
    bot.telegraphing = undefined;
    brain.telegraphTimer = 0;
    return { fired: false, weapon };
  }

  brain.fireCooldown = Math.max(0, brain.fireCooldown - dt);
  brain.jumpCooldown = Math.max(0, brain.jumpCooldown - dt);
  brain.strafeTimer -= dt;
  brain.waypointTimer -= dt;

  if (brain.strafeTimer <= 0) {
    brain.strafeDir = rng() > 0.5 ? 1 : -1;
    brain.strafeTimer = 1.1 + rng() * 1.6;
  }

  // Pick nearest valid enemy with preference for line-of-sight
  let target: CombatantSnapshot | null = null;
  let bestScore = Infinity;
  const botEye: Vec3 = { x: bot.x, y: bot.y + PLAYER_EYE_HEIGHT, z: bot.z };

  for (const other of allCombatants) {
    if (!other.alive) continue;
    if (!canDamageTarget(mode, bot.id, bot.team, other.id, other.team)) continue;
    const dist = Math.hypot(other.x - bot.x, other.z - bot.z);
    const otherEye: Vec3 = { x: other.x, y: other.y + 1.25, z: other.z };
    const visible = hasLineOfSight(botEye, otherEye);
    const score = dist + (visible ? 0 : 18);
    if (score < bestScore) {
      bestScore = score;
      target = other;
    }
  }

  const speedByArchetype: Record<BotArchetype, number> = {
    flanker: 7.4,
    brawler: 6.9,
    ranger: 5.8,
  };
  const moveSpeed = speedByArchetype[brain.archetype];

  let desiredDirX = 0;
  let desiredDirZ = 0;
  let hasLos = false;
  let distToTarget = 999;

  if (target) {
    const dx = target.x - bot.x;
    const dz = target.z - bot.z;
    distToTarget = Math.hypot(dx, dz) || 0.001;
    const toTargetX = dx / distToTarget;
    const toTargetZ = dz / distToTarget;
    const perpX = -toTargetZ * brain.strafeDir;
    const perpZ = toTargetX * brain.strafeDir;

    hasLos = hasLineOfSight(botEye, { x: target.x, y: target.y + 1.25, z: target.z });

    if (hasLos) {
      if (brain.archetype === 'flanker') {
        // Orbit laterally while keeping 10..16m range
        const radial = distToTarget > 15 ? 0.55 : distToTarget < 9 ? -0.55 : 0.05;
        desiredDirX = toTargetX * radial + perpX * 0.9;
        desiredDirZ = toTargetZ * radial + perpZ * 0.9;
      } else if (brain.archetype === 'brawler') {
        // Charge straight in with slight weave until point-blank (< 5.5m)
        const radial = distToTarget > 5.5 ? 0.95 : -0.15;
        desiredDirX = toTargetX * radial + perpX * 0.35;
        desiredDirZ = toTargetZ * radial + perpZ * 0.35;
        if (distToTarget < 11 && brain.jumpCooldown <= 0 && bot.y <= groundHeightAt(bot.x, bot.z, bot.y) + 0.08) {
          bot.vy = JUMP_VELOCITY * 0.88;
          brain.jumpCooldown = 2.6;
        }
      } else {
        // Ranger kites backward if target closes under 17m, holds steady while telegraphing
        const radial = distToTarget < 17 ? -0.85 : distToTarget > 27 ? 0.5 : 0;
        const strafeWeight = brain.telegraphTimer > 0 ? 0.2 : 0.65;
        desiredDirX = toTargetX * radial + perpX * strafeWeight;
        desiredDirZ = toTargetZ * radial + perpZ * strafeWeight;
      }

      // Face target
      const targetYaw = computeYawToward(bot.x, bot.z, target.x, target.z);
      bot.yaw = targetYaw;
      const dy = target.y + 1.2 - (bot.y + PLAYER_EYE_HEIGHT);
      bot.pitch = Math.max(-0.6, Math.min(0.6, Math.atan2(dy, distToTarget)));
    } else {
      // Navigate via patrol waypoint to regain line of sight
      const wpDx = brain.waypoint.x - bot.x;
      const wpDz = brain.waypoint.z - bot.z;
      const wpDist = Math.hypot(wpDx, wpDz);
      if (wpDist < 2.4 || brain.waypointTimer <= 0) {
        const nextWp = ARENA_PATROL_POINTS[Math.floor(rng() * ARENA_PATROL_POINTS.length)];
        brain.waypoint = { ...nextWp };
        brain.waypointTimer = 3.2 + rng() * 2.4;
      }
      desiredDirX = wpDist > 0.1 ? wpDx / wpDist : 0;
      desiredDirZ = wpDist > 0.1 ? wpDz / wpDist : 0;
      bot.yaw = computeYawToward(bot.x, bot.z, brain.waypoint.x, brain.waypoint.z);
      bot.pitch = 0;
    }
  }

  const len = Math.hypot(desiredDirX, desiredDirZ);
  if (len > 0.01) {
    desiredDirX /= len;
    desiredDirZ /= len;
  }

  bot.vx = desiredDirX * moveSpeed;
  bot.vz = desiredDirZ * moveSpeed;

  // Vertical gravity & launch pads
  bot.vy -= GRAVITY * dt;
  const nextX = bot.x + bot.vx * dt;
  const nextY = bot.y + bot.vy * dt;
  const nextZ = bot.z + bot.vz * dt;

  const resolved = resolveArenaCollisions(nextX, nextY, nextZ);
  bot.x = resolved.x;
  bot.z = resolved.z;

  const floorY = groundHeightAt(bot.x, bot.z, bot.y);
  if (resolved.y <= floorY + 0.01) {
    bot.y = floorY;
    bot.vy = Math.max(0, bot.vy);
  } else {
    bot.y = resolved.y;
  }

  if (resolved.hitWall) {
    // Bounce waypoint on wall contact so bots never stall on corners
    const safeX = Math.max(-ARENA_HALF_SIZE + 5, Math.min(ARENA_HALF_SIZE - 5, -bot.x * 0.4));
    const safeZ = Math.max(-ARENA_HALF_SIZE + 5, Math.min(ARENA_HALF_SIZE - 5, -bot.z * 0.4));
    brain.waypoint = { x: safeX, z: safeZ };
    brain.strafeDir *= -1;
  }

  const pad = checkLaunchPad(bot.x, bot.y, bot.z);
  if (pad && bot.vy <= 1) {
    bot.vy = pad.boostY;
    bot.vx += pad.boostX;
    bot.vz += pad.boostZ;
  }

  // Combat firing & crowd attack token pool (max 3 concurrent bots shooting same target)
  const spec = WEAPONS[weapon];
  const currentAttackers = target ? attackTokenBudget.get(target.id) ?? 0 : 0;
  const canAcquireToken = target !== null && currentAttackers < 3;

  if (gracePeriodActive || !target || !hasLos || distToTarget > spec.range * 0.92) {
    brain.telegraphTimer = 0;
    bot.telegraphing = undefined;
    return { fired: false, weapon };
  }

  // Ranger uses a visible 0.58s laser aim telegraph before firing high-damage Rail shot
  if (brain.archetype === 'ranger') {
    if (brain.fireCooldown <= 0 && canAcquireToken) {
      brain.telegraphTimer += dt;
      bot.telegraphing = {
        targetX: target.x,
        targetY: target.y + 1.22,
        targetZ: target.z,
        progress: Math.min(1, brain.telegraphTimer / brain.telegraphDuration),
      };
      attackTokenBudget.set(target.id, currentAttackers + 1);

      if (brain.telegraphTimer >= brain.telegraphDuration) {
        brain.telegraphTimer = 0;
        bot.telegraphing = undefined;
        brain.fireCooldown = spec.fireInterval + 0.85 + rng() * 0.5;
        return {
          fired: true,
          weapon,
          aimDir: computeNoisyAimDir(botEye, target, 0.045, rng),
        };
      }
    } else {
      bot.telegraphing = undefined;
    }
    return { fired: false, weapon };
  }

  bot.telegraphing = undefined;
  if (brain.fireCooldown <= 0 && canAcquireToken) {
    attackTokenBudget.set(target.id, currentAttackers + 1);
    const delayByArchetype = brain.archetype === 'brawler' ? 0.55 : 0.24;
    const inaccuracy = brain.archetype === 'brawler' ? 0.085 : 0.068;
    brain.fireCooldown = spec.fireInterval + delayByArchetype + rng() * 0.25;
    return {
      fired: true,
      weapon,
      aimDir: computeNoisyAimDir(botEye, target, inaccuracy, rng),
    };
  }

  return { fired: false, weapon };
}

function computeNoisyAimDir(origin: Vec3, target: CombatantSnapshot, spread: number, rng: () => number): Vec3 {
  const tx = target.x + (rng() - 0.5) * 0.65;
  const ty = target.y + 1.15 + (rng() - 0.5) * 0.45;
  const tz = target.z + (rng() - 0.5) * 0.65;
  let dx = tx - origin.x;
  let dy = ty - origin.y;
  let dz = tz - origin.z;
  const dist = Math.hypot(dx, dy, dz) || 1;
  dx = dx / dist + (rng() - 0.5) * spread;
  dy = dy / dist + (rng() - 0.5) * spread * 0.6;
  dz = dz / dist + (rng() - 0.5) * spread;
  const n = Math.hypot(dx, dy, dz) || 1;
  return { x: dx / n, y: dy / n, z: dz / n };
}
