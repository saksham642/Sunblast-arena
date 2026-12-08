import type { CombatantSnapshot, GameMode, TeamId, Vec3, WeaponId, WeaponSpec } from './types';

export const MATCH_DURATION_SEC = 180;
export const SOLO_MIN_DURATION_SEC = 150;
export const SOLO_MAX_DURATION_SEC = 300;
export const SOLO_DEFAULT_DURATION_SEC = 180;
export const MATCH_DURATION_TEAMS_SEC = 480;
export const MATCH_TARGET_TAGS_FFA = 0; // Solo Master is timer-based (most kills wins)
export const MATCH_TARGET_TAGS_TEAMS = 60;
export const TARGET_ROSTER_SIZE_FFA = 8;
export const MAX_PLAYERS_SOLO_MASTER = 30;
export const TARGET_ROSTER_SIZE_TEAMS = 8;
export const RESPAWN_DELAY_SEC = 2.6;

export function clampSoloDuration(sec?: number): number {
  if (typeof sec !== 'number' || !Number.isFinite(sec)) return SOLO_DEFAULT_DURATION_SEC;
  return Math.max(SOLO_MIN_DURATION_SEC, Math.min(SOLO_MAX_DURATION_SEC, Math.round(sec)));
}

export const WEAPONS: Record<WeaponId, WeaponSpec> = {
  pulse: {
    id: 'pulse',
    key: '1',
    name: 'Pulse Carbine',
    role: 'Rapid Auto',
    damage: 18,
    headshotMult: 1.7,
    pellets: 1,
    spreadRad: 0.014,
    fireInterval: 0.13,
    magSize: 24,
    reloadTime: 1.25,
    range: 85,
    auto: true,
    recoilKick: 0.045,
    color: '#38bdf8',
    colorHex: 0x38bdf8,
  },
  scatter: {
    id: 'scatter',
    key: '2',
    name: 'Scatter Blaster',
    role: '6-Bolt Spread',
    damage: 13,
    headshotMult: 1.45,
    pellets: 6,
    spreadRad: 0.068,
    fireInterval: 0.68,
    magSize: 6,
    reloadTime: 1.55,
    range: 42,
    auto: false,
    recoilKick: 0.125,
    color: '#fb923c',
    colorHex: 0xfb923c,
  },
  rail: {
    id: 'rail',
    key: '3',
    name: 'Solar Rail',
    role: 'Precision Beam',
    damage: 58,
    headshotMult: 1.9,
    pellets: 1,
    spreadRad: 0.002,
    fireInterval: 0.92,
    magSize: 4,
    reloadTime: 1.75,
    range: 120,
    auto: false,
    recoilKick: 0.16,
    color: '#facc15',
    colorHex: 0xfacc15,
  },
};

export const WEAPON_ORDER: WeaponId[] = ['pulse', 'scatter', 'rail'];

export interface WeaponRuntimeState {
  active: WeaponId;
  ammo: Record<WeaponId, number>;
  cooldown: number;
  reloading: boolean;
  reloadProgress: number;
  reloadDuration: number;
}

export function createInitialWeaponState(): WeaponRuntimeState {
  return {
    active: 'pulse',
    ammo: {
      pulse: WEAPONS.pulse.magSize,
      scatter: WEAPONS.scatter.magSize,
      rail: WEAPONS.rail.magSize,
    },
    cooldown: 0,
    reloading: false,
    reloadProgress: 0,
    reloadDuration: 0,
  };
}

export function switchWeapon(state: WeaponRuntimeState, next: WeaponId): boolean {
  if (state.active === next) return false;
  state.active = next;
  state.reloading = false;
  state.reloadProgress = 0;
  state.cooldown = 0;
  return true;
}

export function startReload(state: WeaponRuntimeState): boolean {
  const spec = WEAPONS[state.active];
  if (state.reloading || state.ammo[state.active] >= spec.magSize) return false;
  state.reloading = true;
  state.reloadProgress = 0;
  state.reloadDuration = spec.reloadTime;
  return true;
}

export function stepWeaponState(state: WeaponRuntimeState, dt: number): { reloadCompleted: boolean } {
  if (state.cooldown > 0) {
    state.cooldown = Math.max(0, state.cooldown - dt);
  }
  if (state.reloading) {
    state.reloadProgress += dt;
    if (state.reloadProgress >= state.reloadDuration) {
      const spec = WEAPONS[state.active];
      state.ammo[state.active] = spec.magSize;
      state.reloading = false;
      state.reloadProgress = 0;
      return { reloadCompleted: true };
    }
  }
  return { reloadCompleted: false };
}

export function tryConsumeShot(state: WeaponRuntimeState): { fired: boolean; autoReloadTriggered: boolean } {
  if (state.reloading || state.cooldown > 0) {
    return { fired: false, autoReloadTriggered: false };
  }
  const spec = WEAPONS[state.active];
  if (state.ammo[state.active] <= 0) {
    startReload(state);
    return { fired: false, autoReloadTriggered: true };
  }
  state.ammo[state.active] -= 1;
  state.cooldown = spec.fireInterval;
  let autoReloadTriggered = false;
  if (state.ammo[state.active] === 0) {
    startReload(state);
    autoReloadTriggered = true;
  }
  return { fired: true, autoReloadTriggered };
}

export function canDamageTarget(
  mode: GameMode,
  attackerId: string,
  attackerTeam: TeamId,
  victimId: string,
  victimTeam: TeamId,
): boolean {
  if (attackerId === victimId) return false;
  if (mode === 'teams' && attackerTeam !== 'solo' && attackerTeam === victimTeam) return false;
  return true;
}

/**
 * Ray-vs-vertical cylinder/sphere combatant hit test with distinct headshot zone.
 * Combatant position (x, y, z) is at bottom-center feet.
 */
export function raycastCombatantHit(
  origin: Vec3,
  dir: Vec3,
  target: Pick<CombatantSnapshot, 'x' | 'y' | 'z' | 'alive'>,
  maxDist: number,
): { dist: number; point: Vec3; headshot: boolean } | null {
  if (!target.alive) return null;

  // Head sphere centered at y + 1.56, radius 0.34
  const headHit = raySphereIntersect(
    origin,
    dir,
    { x: target.x, y: target.y + 1.56, z: target.z },
    0.34,
    maxDist,
  );
  if (headHit !== null) {
    return {
      dist: headHit,
      point: {
        x: origin.x + dir.x * headHit,
        y: origin.y + dir.y * headHit,
        z: origin.z + dir.z * headHit,
      },
      headshot: true,
    };
  }

  // Torso/legs capsule approximated by two overlapping spheres for generous, crisp all-ages feel
  const upperBodyHit = raySphereIntersect(
    origin,
    dir,
    { x: target.x, y: target.y + 1.02, z: target.z },
    0.52,
    maxDist,
  );
  const lowerBodyHit = raySphereIntersect(
    origin,
    dir,
    { x: target.x, y: target.y + 0.48, z: target.z },
    0.46,
    maxDist,
  );

  let best: number | null = null;
  if (upperBodyHit !== null) best = upperBodyHit;
  if (lowerBodyHit !== null && (best === null || lowerBodyHit < best)) best = lowerBodyHit;

  if (best === null) return null;
  return {
    dist: best,
    point: {
      x: origin.x + dir.x * best,
      y: origin.y + dir.y * best,
      z: origin.z + dir.z * best,
    },
    headshot: false,
  };
}

export function raySphereIntersect(
  origin: Vec3,
  dir: Vec3,
  center: Vec3,
  radius: number,
  maxDist: number,
): number | null {
  const ox = origin.x - center.x;
  const oy = origin.y - center.y;
  const oz = origin.z - center.z;
  const b = ox * dir.x + oy * dir.y + oz * dir.z;
  const c = ox * ox + oy * oy + oz * oz - radius * radius;
  const disc = b * b - c;
  if (disc < 0) return null;
  const sqrtD = Math.sqrt(disc);
  const t1 = -b - sqrtD;
  const t2 = -b + sqrtD;
  const t = t1 >= 0.05 ? t1 : t2 >= 0.05 ? t2 : -1;
  if (t < 0 || t > maxDist) return null;
  return t;
}

export function applyCombatDamage(
  hp: number,
  shield: number,
  rawDamage: number,
): { hp: number; shield: number; ko: boolean; actualDamage: number } {
  const dmg = Math.max(0, Math.round(rawDamage));
  let nextShield = shield;
  let nextHp = hp;

  if (nextShield >= dmg) {
    nextShield -= dmg;
  } else {
    const remainder = dmg - nextShield;
    nextShield = 0;
    nextHp = Math.max(0, nextHp - remainder);
  }

  return {
    hp: nextHp,
    shield: nextShield,
    ko: nextHp <= 0,
    actualDamage: dmg,
  };
}

export function checkMatchWinner(
  mode: GameMode,
  combatants: CombatantSnapshot[],
  sunScore: number,
  reefScore: number,
  timeRemaining: number,
): { finished: boolean; winnerName: string; winnerTeam?: TeamId } {
  const target = mode === 'teams' ? MATCH_TARGET_TAGS_TEAMS : MATCH_TARGET_TAGS_FFA;

  if (mode === 'teams') {
    if (sunScore >= target || reefScore >= target || timeRemaining <= 0) {
      if (sunScore > reefScore) return { finished: true, winnerName: 'Red Team', winnerTeam: 'sun' };
      if (reefScore > sunScore) return { finished: true, winnerName: 'Blue Team', winnerTeam: 'reef' };
      return { finished: true, winnerName: 'Draw Match' };
    }
    return { finished: false, winnerName: '' };
  }

  // Solo Master: match runs for the chosen duration (2:30 - 5:00); most kills wins
  const sorted = [...combatants].sort((a, b) => b.tags - a.tags || a.taggedByCount - b.taggedByCount);
  const leader = sorted[0];
  if (!leader) return { finished: false, winnerName: '' };

  if (timeRemaining <= 0) {
    return { finished: true, winnerName: leader.name, winnerTeam: leader.team };
  }
  return { finished: false, winnerName: '' };
}
