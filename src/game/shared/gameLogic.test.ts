import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ARENA_HALF_SIZE,
  checkLaunchPad,
  groundHeightAt,
  hasLineOfSight,
  LAUNCH_PADS,
  PLAYER_EYE_HEIGHT,
  PLAYER_RADIUS,
  raycastArenaWalls,
  resolveArenaCollisions,
  SPAWN_POINTS,
} from './arenaMap';
import {
  applyCombatDamage,
  canDamageTarget,
  checkMatchWinner,
  clampSoloDuration,
  createInitialWeaponState,
  MATCH_TARGET_TAGS_TEAMS,
  MAX_PLAYERS_SOLO_MASTER,
  raycastCombatantHit,
  SOLO_MAX_DURATION_SEC,
  SOLO_MIN_DURATION_SEC,
  startReload,
  stepWeaponState,
  switchWeapon,
  TARGET_ROSTER_SIZE_TEAMS,
  tryConsumeShot,
  WEAPONS,
} from './combatRules';
import { createBotBrain, stepBotActor } from './botAi';
import {
  computeEffectivePixelRatio,
  detectRecommendedQuality,
  evaluateAdaptiveStep,
  evaluateDynamicResolution,
  QUALITY_CONFIGS,
} from './qualitySettings';
import {
  cycleWeaponSkin,
  DEFAULT_WEAPON_SKIN,
  isWeaponSkinId,
  WEAPON_SKIN_ORDER,
  WEAPON_SKINS,
} from './weaponSkins';
import type { CombatantSnapshot } from './types';

test('all spawn points are unobstructed and have clear forward sightlines', () => {
  for (const sp of SPAWN_POINTS) {
    const resolved = resolveArenaCollisions(sp.x, sp.y, sp.z, PLAYER_RADIUS);
    assert.equal(resolved.hitWall, false, `Spawn (${sp.x}, ${sp.z}) should not intersect a wall`);
    // Check 4m forward from eye is clear (never facing directly into a wall)
    const dir = { x: -Math.sin(sp.yaw), y: 0, z: -Math.cos(sp.yaw) };
    const wall = raycastArenaWalls({ x: sp.x, y: sp.y + PLAYER_EYE_HEIGHT, z: sp.z }, dir, 4.0);
    assert.equal(wall, null, `Spawn (${sp.x}, ${sp.z}) should have at least 4m clear space ahead`);
  }
});

test('arena collisions clamp outside perimeter and prevent clipping into plaza pedestal', () => {
  const outside = resolveArenaCollisions(ARENA_HALF_SIZE + 10, 0, 0);
  assert.ok(outside.x <= ARENA_HALF_SIZE - PLAYER_RADIUS + 1e-6);
  assert.equal(outside.hitWall, true);

  // Standing on central plaza (y=2.2) trying to walk into spire pedestal (-2.1..2.1, y=2.2..5.2)
  const insideSpire = resolveArenaCollisions(0.5, 2.2, 0.5);
  assert.equal(insideSpire.hitWall, true);
  assert.ok(Math.abs(insideSpire.x) >= 2.1 || Math.abs(insideSpire.z) >= 2.1);
});

test('ramps smoothly elevate groundHeightAt from floor to central plaza', () => {
  const bottom = groundHeightAt(-12.5, 0, 0);
  const mid = groundHeightAt(-10.0, 0, 1.0);
  const top = groundHeightAt(-7.5, 0, 2.0);
  assert.ok(bottom < mid && mid < top);
  assert.ok(Math.abs(top - 2.2) < 0.05);
});

test('launch pads detect player stepping on pad', () => {
  const pad = LAUNCH_PADS[0];
  const hit = checkLaunchPad(pad.x, pad.y, pad.z);
  assert.ok(hit !== null);
  assert.equal(hit.id, pad.id);
  assert.equal(checkLaunchPad(0, 0, 0), null);
});

test('weapon ammo consumption, auto-reload, and weapon switching work cleanly', () => {
  const ws = createInitialWeaponState();
  assert.equal(ws.active, 'pulse');
  assert.equal(ws.ammo.pulse, WEAPONS.pulse.magSize);

  const shot1 = tryConsumeShot(ws);
  assert.equal(shot1.fired, true);
  assert.equal(ws.ammo.pulse, WEAPONS.pulse.magSize - 1);

  // Cooldown blocks immediate next frame shot
  assert.equal(tryConsumeShot(ws).fired, false);

  // Advance cooldown
  stepWeaponState(ws, WEAPONS.pulse.fireInterval + 0.01);
  assert.equal(tryConsumeShot(ws).fired, true);

  // Switch to railgun, empty mag, verify reload completes
  assert.equal(switchWeapon(ws, 'rail'), true);
  for (let i = 0; i < WEAPONS.rail.magSize; i++) {
    const res = tryConsumeShot(ws);
    assert.equal(res.fired, true);
    if (i < WEAPONS.rail.magSize - 1) {
      stepWeaponState(ws, WEAPONS.rail.fireInterval + 0.01);
    }
  }
  assert.equal(ws.reloading, true);
  const done = stepWeaponState(ws, WEAPONS.rail.reloadTime + 0.05);
  assert.equal(done.reloadCompleted, true);
  assert.equal(ws.ammo.rail, WEAPONS.rail.magSize);
  assert.equal(startReload(ws), false); // already full
});

test('raycastCombatantHit distinguishes headshots from body hits', () => {
  const target = { x: 0, y: 0, z: -10, alive: true };
  const headHit = raycastCombatantHit({ x: 0, y: 1.56, z: 0 }, { x: 0, y: 0, z: -1 }, target, 50);
  assert.ok(headHit !== null);
  assert.equal(headHit.headshot, true);

  const bodyHit = raycastCombatantHit({ x: 0, y: 1.0, z: 0 }, { x: 0, y: 0, z: -1 }, target, 50);
  assert.ok(bodyHit !== null);
  assert.equal(bodyHit.headshot, false);
});

test('applyCombatDamage absorbs shield before HP and detects KO', () => {
  const hit1 = applyCombatDamage(100, 40, 30);
  assert.equal(hit1.shield, 10);
  assert.equal(hit1.hp, 100);
  assert.equal(hit1.ko, false);

  const hit2 = applyCombatDamage(hit1.hp, hit1.shield, 60);
  assert.equal(hit2.shield, 0);
  assert.equal(hit2.hp, 50);
  assert.equal(hit2.ko, false);

  const hit3 = applyCombatDamage(hit2.hp, hit2.shield, 55);
  assert.equal(hit3.hp, 0);
  assert.equal(hit3.ko, true);
});

test('team friendly fire is disabled while FFA allows hitting everyone else', () => {
  assert.equal(canDamageTarget('teams', 'p1', 'sun', 'p2', 'sun'), false);
  assert.equal(canDamageTarget('teams', 'p1', 'sun', 'p2', 'reef'), true);
  assert.equal(canDamageTarget('ffa', 'p1', 'solo', 'p2', 'solo'), true);
  assert.equal(canDamageTarget('ffa', 'p1', 'solo', 'p1', 'solo'), false);
});

test('match winner triggers on Solo Master timer (most kills wins) and Team Clash 60-kill milestone', () => {
  assert.equal(MAX_PLAYERS_SOLO_MASTER, 30);
  assert.equal(SPAWN_POINTS.length, 16);
  assert.equal(clampSoloDuration(90), SOLO_MIN_DURATION_SEC);
  assert.equal(clampSoloDuration(420), SOLO_MAX_DURATION_SEC);
  assert.equal(clampSoloDuration(240), 240);

  const sample: CombatantSnapshot[] = [
    {
      id: 'a',
      name: 'Nova',
      isBot: false,
      team: 'solo',
      color: '#f59e0b',
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: 0,
      pitch: 0,
      hp: 100,
      maxHp: 100,
      shield: 50,
      maxShield: 50,
      weapon: 'pulse',
      tags: 18,
      taggedByCount: 4,
      streak: 4,
      bestStreak: 6,
      alive: true,
      respawnTimer: 0,
    },
    {
      id: 'b',
      name: 'Orion',
      isBot: true,
      team: 'solo',
      color: '#38bdf8',
      x: 5,
      y: 0,
      z: 5,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: 0,
      pitch: 0,
      hp: 100,
      maxHp: 100,
      shield: 40,
      maxShield: 40,
      weapon: 'rail',
      tags: 24,
      taggedByCount: 5,
      streak: 2,
      bestStreak: 7,
      alive: true,
      respawnTimer: 0,
    },
  ];
  // Solo Master does not stop early at 15+ kills while timer is still running
  assert.equal(checkMatchWinner('ffa', sample, 0, 0, 90).finished, false);
  // When timer hits 0, player with the most kills wins
  const win = checkMatchWinner('ffa', sample, 0, 0, 0);
  assert.equal(win.finished, true);
  assert.equal(win.winnerName, 'Orion');

  // Team Clash (Red vs Blue) is 4v4 (8 combatants) and first team to 60 kills wins
  assert.equal(TARGET_ROSTER_SIZE_TEAMS, 8);
  assert.equal(MATCH_TARGET_TAGS_TEAMS, 60);
  assert.equal(checkMatchWinner('teams', [], 59, 58, 120).finished, false);

  const redWin = checkMatchWinner('teams', [], 60, 52, 120);
  assert.equal(redWin.finished, true);
  assert.equal(redWin.winnerName, 'Red Team');
  assert.equal(redWin.winnerTeam, 'sun');

  const blueWin = checkMatchWinner('teams', [], 48, 60, 120);
  assert.equal(blueWin.finished, true);
  assert.equal(blueWin.winnerName, 'Blue Team');
  assert.equal(blueWin.winnerTeam, 'reef');
});

test('bot archetypes exhibit distinct tactical behaviors (brawler closes, ranger kites & telegraphs)', () => {
  const makeActor = (id: string, x: number, z: number): CombatantSnapshot => ({
    id,
    name: id,
    isBot: id !== 'player',
    team: 'solo',
    color: '#38bdf8',
    x,
    y: 0,
    z,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: 0,
    pitch: 0,
    hp: 100,
    maxHp: 100,
    shield: 40,
    maxShield: 40,
    weapon: 'pulse',
    tags: 0,
    taggedByCount: 0,
    streak: 0,
    bestStreak: 0,
    alive: true,
    respawnTimer: 0,
  });

  // Open sightline along south lane (z=16, x=-8..4)
  assert.equal(hasLineOfSight({ x: -6, y: 1.6, z: 16 }, { x: 4, y: 1.6, z: 16 }), true);

  const player = makeActor('player', 4, 16);

  const brawler = makeActor('brawler', -6, 16);
  const brawlerBrain = createBotBrain('brawler', 1);
  brawlerBrain.fireCooldown = 0;
  stepBotActor(brawler, brawlerBrain, [player, brawler], 'ffa', 0.1, new Map(), () => 0.5);
  assert.ok(brawler.vx > 2, 'Brawler should advance toward player');

  const ranger = makeActor('ranger', -6, 16);
  const rangerBrain = createBotBrain('ranger', 2);
  rangerBrain.fireCooldown = 0;
  const tokens = new Map<string, number>();
  const r1 = stepBotActor(ranger, rangerBrain, [player, ranger], 'ffa', 0.2, tokens, () => 0.5);
  assert.ok(ranger.vx < -1, 'Ranger should kite backward when target is within 17m');
  assert.equal(r1.fired, false, 'Ranger must telegraph before firing');
  assert.ok(ranger.telegraphing && ranger.telegraphing.progress > 0, 'Ranger should expose active telegraph state');
});

test('weapon skins catalog has 6 animated skins and cycles cleanly', () => {
  assert.equal(WEAPON_SKIN_ORDER.length, 6);
  assert.equal(isWeaponSkinId(DEFAULT_WEAPON_SKIN), true);
  assert.equal(isWeaponSkinId('invalid-skin'), false);

  for (const id of WEAPON_SKIN_ORDER) {
    const spec = WEAPON_SKINS[id];
    assert.ok(spec.name.length > 0);
    assert.ok(Math.abs(spec.scrollU) + Math.abs(spec.scrollV) > 0, `${id} must animate UV flow`);
    assert.ok(spec.emissivePulseAmp > 0, `${id} must pulse emissive glow`);
  }

  let cur = WEAPON_SKIN_ORDER[0];
  for (let i = 0; i < WEAPON_SKIN_ORDER.length; i++) {
    cur = cycleWeaponSkin(cur, 1);
  }
  assert.equal(cur, WEAPON_SKIN_ORDER[0]);
  assert.equal(cycleWeaponSkin(WEAPON_SKIN_ORDER[0], -1), WEAPON_SKIN_ORDER[WEAPON_SKIN_ORDER.length - 1]);
});

test('hardware probe defaults integrated laptops and low-core devices to low tier', () => {
  assert.equal(
    detectRecommendedQuality({
      gpuRenderer: 'ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11)',
      hardwareConcurrency: 8,
      isSoftwareGl: false,
      isMobileViewport: false,
    }),
    'low',
  );
  assert.equal(
    detectRecommendedQuality({
      gpuRenderer: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 4070 Direct3D11)',
      hardwareConcurrency: 12,
      isSoftwareGl: false,
      isMobileViewport: false,
    }),
    'high',
  );
  assert.equal(
    detectRecommendedQuality({
      gpuRenderer: 'Unknown GPU',
      hardwareConcurrency: 4,
      deviceMemoryGb: 4,
      isSoftwareGl: false,
      isMobileViewport: false,
    }),
    'low',
  );
});

test('adaptive FPS governor steps down tier on sustained slow frames and clamps pixel ratio', () => {
  assert.equal(evaluateAdaptiveStep('high', 35, 2.0), 'medium');
  assert.equal(evaluateAdaptiveStep('medium', 35, 2.0), 'low');
  assert.equal(evaluateAdaptiveStep('high', 35, 1.0), 'high'); // not sustained long enough
  assert.equal(evaluateAdaptiveStep('high', 16, 4.0), 'high'); // 60 FPS stays high

  assert.equal(computeEffectivePixelRatio(2, QUALITY_CONFIGS.low, false), 0.72);
  assert.equal(computeEffectivePixelRatio(2, QUALITY_CONFIGS.medium, false), 0.9);
  assert.equal(computeEffectivePixelRatio(2, QUALITY_CONFIGS.high, true), 1);

  // Dynamic Resolution Scaling drops scale under load and recovers when fast
  assert.equal(evaluateDynamicResolution(0.72, 28, 0.55, 0.72), 0.66);
  assert.equal(evaluateDynamicResolution(0.55, 32, 0.55, 0.72), 0.55);
  assert.equal(evaluateDynamicResolution(0.6, 12, 0.55, 0.72), 0.63);
});
