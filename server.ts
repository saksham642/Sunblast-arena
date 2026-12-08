import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import {
  checkLaunchPad,
  computeYawToward,
  PLAYER_EYE_HEIGHT,
  PICKUP_SPOTS,
  raycastArenaWalls,
  resolveArenaCollisions,
  SPAWN_POINTS,
} from './src/game/shared/arenaMap';
import {
  applyCombatDamage,
  canDamageTarget,
  checkMatchWinner,
  clampSoloDuration,
  MATCH_DURATION_TEAMS_SEC,
  MATCH_TARGET_TAGS_FFA,
  MATCH_TARGET_TAGS_TEAMS,
  MAX_PLAYERS_SOLO_MASTER,
  raycastCombatantHit,
  RESPAWN_DELAY_SEC,
  TARGET_ROSTER_SIZE_FFA,
  TARGET_ROSTER_SIZE_TEAMS,
  WEAPONS,
} from './src/game/shared/combatRules';
import { BotBrain, createBotBrain, stepBotActor, weaponForArchetype } from './src/game/shared/botAi';
import type {
  BotArchetype,
  ClientMessage,
  CombatantSnapshot,
  GameMode,
  KillFeedItem,
  MatchResultsSnapshot,
  PickupSnapshot,
  RoomStatePayload,
  ServerMessage,
  ShotEvent,
  TeamId,
  Vec3,
  WeaponId,
} from './src/game/shared/types';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const TICK_RATE = 20;

interface ServerPlayer {
  id: string;
  ws: WebSocket;
  combatant: CombatantSnapshot;
  shotsFired: number;
  shotsHit: number;
  lastShotAt: number;
  joinedAt: number;
  spawnProtectedUntil: number;
}

interface ServerBot {
  id: string;
  combatant: CombatantSnapshot;
  brain: BotBrain;
}

interface GameRoom {
  roomId: string;
  mode: GameMode;
  matchDurationSec: number;
  maxPlayers: number;
  matchTimeRemaining: number;
  matchElapsed: number;
  matchOver: boolean;
  sunScore: number;
  reefScore: number;
  players: Map<string, ServerPlayer>;
  bots: Map<string, ServerBot>;
  pickups: PickupSnapshot[];
  results?: MatchResultsSnapshot;
  emptyTicks: number;
  nextBotSeq: number;
}

const BOT_PROFILES: Array<{ name: string; archetype: BotArchetype; color: string }> = [
  { name: 'Kite', archetype: 'flanker', color: '#2dd4bf' },
  { name: 'Bram', archetype: 'brawler', color: '#fb923c' },
  { name: 'Vex', archetype: 'ranger', color: '#60a5fa' },
  { name: 'Sunny', archetype: 'flanker', color: '#facc15' },
  { name: 'Riptide', archetype: 'brawler', color: '#f472b6' },
  { name: 'Atlas', archetype: 'ranger', color: '#a78bfa' },
  { name: 'Blaze', archetype: 'flanker', color: '#fb7185' },
  { name: 'Frost', archetype: 'brawler', color: '#38bdf8' },
  { name: 'Nova', archetype: 'ranger', color: '#34d399' },
  { name: 'Orion', archetype: 'flanker', color: '#fbbf24' },
];

const TEAM_COLORS: Record<TeamId, string> = {
  sun: '#ef4444',
  reef: '#3b82f6',
  solo: '#38bdf8',
};

const SOLO_PALETTE = [
  '#f59e0b',
  '#06b6d4',
  '#f43f5e',
  '#10b981',
  '#8b5cf6',
  '#ec4899',
  '#38bdf8',
  '#fb923c',
  '#a3e635',
  '#e879f9',
  '#facc15',
  '#2dd4bf',
];

const rooms = new Map<string, GameRoom>();
let eventCounter = 1;

function nextId(prefix: string): string {
  return `${prefix}_${eventCounter++}`;
}

function sanitizeRoomId(raw: string): string {
  const cleaned = raw.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 12);
  return cleaned || 'SUN-01';
}

function sanitizePlayerName(raw: string): string {
  const cleaned = raw.trim().replace(/[^\w\s-]/g, '').slice(0, 16);
  return cleaned || `Blaster${Math.floor(10 + Math.random() * 89)}`;
}

function createPickups(): PickupSnapshot[] {
  return PICKUP_SPOTS.map((spot) => ({
    id: spot.id,
    kind: spot.kind,
    x: spot.x,
    y: spot.y,
    z: spot.z,
    active: true,
    respawnRemaining: 0,
  }));
}

function pickSpawn(room: GameRoom, team: TeamId, preferCenterVista = false, isBotSpawn = false): { x: number; y: number; z: number; yaw: number } {
  if (preferCenterVista) {
    // South open lane looking directly across the sunlit arena at the Central Solar Spire
    return { x: SPAWN_POINTS[0].x, y: SPAWN_POINTS[0].y, z: SPAWN_POINTS[0].z, yaw: SPAWN_POINTS[0].yaw };
  }

  const all = getAllCombatants(room).filter((c) => c.alive);
  let best = SPAWN_POINTS[1];
  let bestDist = -1;

  for (let i = 0; i < SPAWN_POINTS.length; i++) {
    const sp = SPAWN_POINTS[i];
    // Reserve the opening vista south lane away from initial bot spawns
    if (isBotSpawn && i === 0) continue;
    if (room.mode === 'teams' && team !== 'solo' && sp.teamBias && sp.teamBias !== team) continue;
    let minEnemyDist = 999;
    for (const other of all) {
      const d = Math.hypot(other.x - sp.x, other.z - sp.z);
      if (d < minEnemyDist) minEnemyDist = d;
    }
    if (minEnemyDist > bestDist) {
      bestDist = minEnemyDist;
      best = sp;
    }
  }
  return { x: best.x, y: best.y, z: best.z, yaw: computeYawToward(best.x, best.z, 0, 0) };
}

function getAllCombatants(room: GameRoom): CombatantSnapshot[] {
  const list: CombatantSnapshot[] = [];
  for (const p of room.players.values()) list.push(p.combatant);
  for (const b of room.bots.values()) list.push(b.combatant);
  return list;
}

function assignTeam(room: GameRoom, preferred?: TeamId): TeamId {
  if (room.mode === 'ffa') return 'solo';
  if (preferred === 'sun' || preferred === 'reef') return preferred;
  let sunCount = 0;
  let reefCount = 0;
  for (const c of getAllCombatants(room)) {
    if (c.team === 'sun') sunCount++;
    else if (c.team === 'reef') reefCount++;
  }
  return sunCount <= reefCount ? 'sun' : 'reef';
}

function balanceBots(room: GameRoom): void {
  const targetSize = room.mode === 'teams' ? TARGET_ROSTER_SIZE_TEAMS : TARGET_ROSTER_SIZE_FFA;
  // Solo Master supports up to 30 live players; bots smoothly fill up to 8 when fewer humans are online
  const minBots = room.mode === 'ffa' && room.players.size <= 1 ? 1 : 0;
  const neededBots = Math.max(minBots, targetSize - room.players.size);

  while (room.bots.size > neededBots) {
    let keyToRemove: string | undefined;
    if (room.mode === 'teams') {
      let sunCount = 0;
      let reefCount = 0;
      for (const c of getAllCombatants(room)) {
        if (c.team === 'sun') sunCount++;
        else if (c.team === 'reef') reefCount++;
      }
      const heavierTeam: TeamId = sunCount >= reefCount ? 'sun' : 'reef';
      for (const [k, bot] of room.bots.entries()) {
        if (bot.combatant.team === heavierTeam) {
          keyToRemove = k;
          break;
        }
      }
    }
    if (!keyToRemove) {
      keyToRemove = room.bots.keys().next().value;
    }
    if (!keyToRemove) break;
    room.bots.delete(keyToRemove);
  }

  while (room.bots.size < neededBots) {
    const idx = room.nextBotSeq++;
    const profile = BOT_PROFILES[idx % BOT_PROFILES.length];
    const team = assignTeam(room);
    const spawn = pickSpawn(room, team, false, true);
    const botId = `bot_${room.roomId}_${idx}`;
    const combatant: CombatantSnapshot = {
      id: botId,
      name: profile.name,
      isBot: true,
      archetype: profile.archetype,
      team,
      color: room.mode === 'teams' ? TEAM_COLORS[team] : profile.color,
      x: spawn.x,
      y: spawn.y,
      z: spawn.z,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: spawn.yaw,
      pitch: 0,
      hp: 100,
      maxHp: 100,
      shield: 40,
      maxShield: 40,
      weapon: weaponForArchetype(profile.archetype),
      tags: 0,
      taggedByCount: 0,
      streak: 0,
      bestStreak: 0,
      alive: true,
      respawnTimer: 0,
    };
    room.bots.set(botId, {
      id: botId,
      combatant,
      brain: createBotBrain(profile.archetype, idx),
    });
  }
}

function getOrCreateRoom(rawRoomId: string, mode: GameMode, requestedDurationSec?: number): GameRoom {
  const roomId = sanitizeRoomId(rawRoomId);
  const desiredDuration = mode === 'teams' ? MATCH_DURATION_TEAMS_SEC : clampSoloDuration(requestedDurationSec);
  const existing = rooms.get(roomId);
  if (existing) {
    if (
      existing.players.size === 0 &&
      (existing.mode !== mode || (mode === 'ffa' && existing.matchDurationSec !== desiredDuration))
    ) {
      rooms.delete(roomId);
    } else {
      return existing;
    }
  }

  const room: GameRoom = {
    roomId,
    mode,
    matchDurationSec: desiredDuration,
    maxPlayers: mode === 'teams' ? TARGET_ROSTER_SIZE_TEAMS : MAX_PLAYERS_SOLO_MASTER,
    matchTimeRemaining: desiredDuration,
    matchElapsed: 0,
    matchOver: false,
    sunScore: 0,
    reefScore: 0,
    players: new Map(),
    bots: new Map(),
    pickups: createPickups(),
    emptyTicks: 0,
    nextBotSeq: 0,
  };
  rooms.set(roomId, room);
  balanceBots(room);
  return room;
}

function buildRoomState(room: GameRoom): RoomStatePayload {
  return {
    roomId: room.roomId,
    mode: room.mode,
    matchTimeRemaining: Math.max(0, Math.ceil(room.matchTimeRemaining)),
    matchTargetTags: room.mode === 'teams' ? MATCH_TARGET_TAGS_TEAMS : MATCH_TARGET_TAGS_FFA,
    maxPlayers: room.maxPlayers,
    matchOver: room.matchOver,
    sunScore: room.sunScore,
    reefScore: room.reefScore,
    humanCount: room.players.size,
    combatants: getAllCombatants(room),
    pickups: room.pickups,
    results: room.results,
  };
}

function sendJson(ws: WebSocket, msg: ServerMessage): void {
  if (ws.readyState === WebSocket.OPEN) {
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      // ignore closed socket race
    }
  }
}

function broadcast(room: GameRoom, msg: ServerMessage): void {
  const payload = JSON.stringify(msg);
  for (const p of room.players.values()) {
    if (p.ws.readyState === WebSocket.OPEN) {
      try {
        p.ws.send(payload);
      } catch {
        // ignore closed socket race
      }
    }
  }
}

function buildResultsForPlayer(room: GameRoom, winnerName: string, winnerTeam: TeamId | undefined, localId: string): MatchResultsSnapshot {
  const all = getAllCombatants(room);
  const standings = all
    .map((c) => ({
      id: c.id,
      name: c.name,
      team: c.team,
      isBot: c.isBot,
      tags: c.tags,
      taggedByCount: c.taggedByCount,
      bestStreak: c.bestStreak,
    }))
    .sort((a, b) => b.tags - a.tags || a.taggedByCount - b.taggedByCount);

  const localPlayer = room.players.get(localId);
  const localIdx = standings.findIndex((s) => s.id === localId);
  const localEntry = standings[localIdx];

  return {
    winnerName,
    winnerTeam,
    mode: room.mode,
    targetTags: room.mode === 'teams' ? MATCH_TARGET_TAGS_TEAMS : MATCH_TARGET_TAGS_FFA,
    durationSec: Math.round(room.matchElapsed),
    sunScore: room.sunScore,
    reefScore: room.reefScore,
    standings,
    localId,
    localRank: localIdx >= 0 ? localIdx + 1 : standings.length,
    localTags: localEntry?.tags ?? 0,
    localBestStreak: localEntry?.bestStreak ?? 0,
    localShotsFired: localPlayer?.shotsFired ?? 0,
    localShotsHit: localPlayer?.shotsHit ?? 0,
  };
}

function resetRoomMatch(room: GameRoom): void {
  room.matchTimeRemaining = room.matchDurationSec;
  room.matchElapsed = 0;
  room.matchOver = false;
  room.sunScore = 0;
  room.reefScore = 0;
  room.results = undefined;
  room.pickups = createPickups();

  let firstHuman = true;
  for (const p of room.players.values()) {
    const sp = pickSpawn(room, p.combatant.team, firstHuman);
    firstHuman = false;
    p.combatant.x = sp.x;
    p.combatant.y = sp.y;
    p.combatant.z = sp.z;
    p.combatant.vx = 0;
    p.combatant.vy = 0;
    p.combatant.vz = 0;
    p.combatant.yaw = sp.yaw;
    p.combatant.pitch = 0;
    p.combatant.hp = 100;
    p.combatant.shield = 50;
    p.combatant.tags = 0;
    p.combatant.taggedByCount = 0;
    p.combatant.streak = 0;
    p.combatant.bestStreak = 0;
    p.combatant.alive = true;
    p.combatant.respawnTimer = 0;
    p.shotsFired = 0;
    p.shotsHit = 0;
    p.spawnProtectedUntil = Date.now() + 4500;
    sendJson(p.ws, { type: 'respawn', x: sp.x, y: sp.y, z: sp.z, yaw: sp.yaw });
  }

  for (const b of room.bots.values()) {
    const sp = pickSpawn(room, b.combatant.team, false, true);
    b.combatant.x = sp.x;
    b.combatant.y = sp.y;
    b.combatant.z = sp.z;
    b.combatant.hp = 100;
    b.combatant.shield = 40;
    b.combatant.tags = 0;
    b.combatant.taggedByCount = 0;
    b.combatant.streak = 0;
    b.combatant.bestStreak = 0;
    b.combatant.alive = true;
    b.combatant.respawnTimer = 0;
    b.combatant.telegraphing = undefined;
  }

  broadcast(room, { type: 'state', state: buildRoomState(room) });
}

function processWeaponShot(
  room: GameRoom,
  shooter: CombatantSnapshot,
  weapon: WeaponId,
  origin: Vec3,
  baseDir: Vec3,
): void {
  if (room.matchOver || !shooter.alive) return;
  const spec = WEAPONS[weapon];
  const shooterPlayer = room.players.get(shooter.id);
  if (shooterPlayer) {
    shooterPlayer.shotsFired += 1;
  }

  const allCombatants = getAllCombatants(room);
  const damageByVictim = new Map<string, { total: number; headshot: boolean; victim: CombatantSnapshot }>();
  let anyPelletHit = false;

  for (let pIdx = 0; pIdx < spec.pellets; pIdx++) {
    let dx = baseDir.x;
    let dy = baseDir.y;
    let dz = baseDir.z;
    if (spec.pellets > 1 || spec.spreadRad > 0.005) {
      const s = spec.pellets > 1 ? spec.spreadRad : spec.spreadRad * 0.35;
      dx += (Math.random() - 0.5) * s * 2;
      dy += (Math.random() - 0.5) * s * 1.4;
      dz += (Math.random() - 0.5) * s * 2;
    }
    const n = Math.hypot(dx, dy, dz) || 1;
    const dir: Vec3 = { x: dx / n, y: dy / n, z: dz / n };

    const wallHit = raycastArenaWalls(origin, dir, spec.range);
    let maxDist = wallHit ? wallHit.dist : spec.range;
    let endPoint: Vec3 = wallHit
      ? wallHit.point
      : {
          x: origin.x + dir.x * spec.range,
          y: origin.y + dir.y * spec.range,
          z: origin.z + dir.z * spec.range,
        };

    let hitVictim: CombatantSnapshot | null = null;
    let hitPoint: Vec3 | undefined = wallHit?.point;
    let isHeadshot = false;

    for (const candidate of allCombatants) {
      if (!canDamageTarget(room.mode, shooter.id, shooter.team, candidate.id, candidate.team)) continue;
      const hit = raycastCombatantHit(origin, dir, candidate, maxDist);
      if (hit && hit.dist < maxDist) {
        maxDist = hit.dist;
        hitVictim = candidate;
        hitPoint = hit.point;
        endPoint = hit.point;
        isHeadshot = hit.headshot;
      }
    }

    // Broadcast visible tracer (for scatter gun send first 3 rays to keep bandwidth sleek)
    if (pIdx < 3) {
      const shotEvent: ShotEvent = {
        id: nextId('shot'),
        shooterId: shooter.id,
        weapon,
        origin,
        end: endPoint,
        hitPoint,
        hitTargetId: hitVictim?.id,
        headshot: isHeadshot,
        color: spec.color,
      };
      broadcast(room, { type: 'shot', shot: shotEvent });
    }

    if (hitVictim) {
      anyPelletHit = true;
      const dmg = Math.round(spec.damage * (isHeadshot ? spec.headshotMult : 1));
      const existing = damageByVictim.get(hitVictim.id);
      if (existing) {
        existing.total += dmg;
        existing.headshot = existing.headshot || isHeadshot;
      } else {
        damageByVictim.set(hitVictim.id, { total: dmg, headshot: isHeadshot, victim: hitVictim });
      }
    }
  }

  if (anyPelletHit && shooterPlayer) {
    shooterPlayer.shotsHit += 1;
  }

  const nowMs = Date.now();
  for (const { total, headshot, victim } of damageByVictim.values()) {
    if (!victim.alive) continue;
    const victimHuman = room.players.get(victim.id);
    if (victimHuman && nowMs < victimHuman.spawnProtectedUntil) continue;
    // Scale bot damage so the arena stays fun for kids and readable in multi-bot skirmishes
    const scaledDamage = shooter.isBot ? Math.round(total * 0.42) : total;
    const outcome = applyCombatDamage(victim.hp, victim.shield, scaledDamage);
    victim.hp = outcome.hp;
    victim.shield = outcome.shield;

    if (outcome.ko) {
      victim.alive = false;
      victim.respawnTimer = RESPAWN_DELAY_SEC;
      victim.taggedByCount += 1;
      victim.streak = 0;
      victim.telegraphing = undefined;

      shooter.tags += 1;
      shooter.streak += 1;
      if (shooter.streak > shooter.bestStreak) {
        shooter.bestStreak = shooter.streak;
      }
      if (room.mode === 'teams') {
        if (shooter.team === 'sun') room.sunScore += 1;
        else if (shooter.team === 'reef') room.reefScore += 1;
      }

      const feedItem: KillFeedItem = {
        id: nextId('kf'),
        attackerName: shooter.name,
        attackerTeam: shooter.team,
        victimName: victim.name,
        victimTeam: victim.team,
        weapon,
        headshot,
        timestamp: Date.now(),
      };
      broadcast(room, { type: 'kill_feed', item: feedItem });
    }

    if (shooterPlayer) {
      sendJson(shooterPlayer.ws, {
        type: 'hit_confirm',
        targetId: victim.id,
        damage: outcome.actualDamage,
        headshot,
        ko: outcome.ko,
        victimName: victim.name,
      });
    }

    const victimPlayer = room.players.get(victim.id);
    if (victimPlayer) {
      sendJson(victimPlayer.ws, {
        type: 'damaged',
        attackerId: shooter.id,
        attackerName: shooter.name,
        damage: outcome.actualDamage,
        fromX: shooter.x,
        fromZ: shooter.z,
        hp: victim.hp,
        shield: victim.shield,
        ko: outcome.ko,
      });
    }
  }
}

function tickRoom(room: GameRoom, dt: number): void {
  if (room.players.size === 0) {
    room.emptyTicks += 1;
    if (room.emptyTicks > TICK_RATE * 60) {
      rooms.delete(room.roomId);
    }
    return;
  }
  room.emptyTicks = 0;

  if (room.matchOver) {
    return;
  }

  room.matchElapsed += dt;
  room.matchTimeRemaining = Math.max(0, room.matchTimeRemaining - dt);

  const allCombatants = getAllCombatants(room);

  // Respawn timers
  for (const c of allCombatants) {
    if (!c.alive) {
      c.respawnTimer -= dt;
      if (c.respawnTimer <= 0) {
        c.alive = true;
        c.hp = c.maxHp;
        c.shield = c.isBot ? 40 : 50;
        const sp = pickSpawn(room, c.team, false, c.isBot);
        c.x = sp.x;
        c.y = sp.y;
        c.z = sp.z;
        c.vx = 0;
        c.vy = 0;
        c.vz = 0;
        c.yaw = sp.yaw;
        c.pitch = 0;
        const human = room.players.get(c.id);
        if (human) {
          human.spawnProtectedUntil = Date.now() + 3000;
          sendJson(human.ws, { type: 'respawn', x: sp.x, y: sp.y, z: sp.z, yaw: sp.yaw });
        }
      }
    }
  }

  // Pickups
  for (const pickup of room.pickups) {
    if (!pickup.active) {
      pickup.respawnRemaining -= dt;
      if (pickup.respawnRemaining <= 0) {
        pickup.active = true;
        pickup.respawnRemaining = 0;
      }
      continue;
    }
    for (const c of allCombatants) {
      if (!c.alive) continue;
      const dx = c.x - pickup.x;
      const dy = c.y - pickup.y;
      const dz = c.z - pickup.z;
      if (dx * dx + dz * dz < 1.6 * 1.6 && Math.abs(dy) < 1.8) {
        if (pickup.kind === 'health' && c.hp < c.maxHp) {
          c.hp = Math.min(c.maxHp, c.hp + 45);
          pickup.active = false;
          pickup.respawnRemaining = 12;
          broadcast(room, { type: 'pickup', pickupId: pickup.id, pickerId: c.id, kind: pickup.kind });
          break;
        } else if (pickup.kind === 'shield' && c.shield < c.maxShield) {
          c.shield = Math.min(c.maxShield, c.shield + 45);
          pickup.active = false;
          pickup.respawnRemaining = 14;
          broadcast(room, { type: 'pickup', pickupId: pickup.id, pickerId: c.id, kind: pickup.kind });
          break;
        } else if (pickup.kind === 'overcharge') {
          c.hp = Math.min(c.maxHp, c.hp + 25);
          c.shield = c.maxShield;
          pickup.active = false;
          pickup.respawnRemaining = 18;
          broadcast(room, { type: 'pickup', pickupId: pickup.id, pickerId: c.id, kind: pickup.kind });
          break;
        }
      }
    }
  }

  // Step AI Bots (opening 4s grace period after a fresh match so players can orient comfortably)
  const attackTokens = new Map<string, number>();
  const graceActive = room.matchElapsed < 3.5;

  for (const bot of room.bots.values()) {
    const res = stepBotActor(
      bot.combatant,
      bot.brain,
      allCombatants,
      room.mode,
      dt,
      attackTokens,
      Math.random,
      graceActive,
    );
    if (res.fired && res.aimDir) {
      processWeaponShot(
        room,
        bot.combatant,
        res.weapon,
        {
          x: bot.combatant.x,
          y: bot.combatant.y + PLAYER_EYE_HEIGHT,
          z: bot.combatant.z,
        },
        res.aimDir,
      );
    }
  }

  // Check match end
  const winCheck = checkMatchWinner(
    room.mode,
    allCombatants,
    room.sunScore,
    room.reefScore,
    room.matchTimeRemaining,
  );
  if (winCheck.finished) {
    room.matchOver = true;
    for (const p of room.players.values()) {
      const results = buildResultsForPlayer(room, winCheck.winnerName, winCheck.winnerTeam, p.id);
      sendJson(p.ws, { type: 'match_over', results });
    }
    return;
  }

  // Broadcast live snapshot to room
  broadcast(room, { type: 'state', state: buildRoomState(room) });
}

async function startServer() {
  const app = express();
  const server = http.createServer(app);

  app.use(express.json());

  // Live rooms directory endpoint
  app.get('/api/rooms', (_req, res) => {
    const list = Array.from(rooms.values()).map((r) => ({
      roomId: r.roomId,
      mode: r.mode,
      humans: r.players.size,
      maxPlayers: r.maxPlayers,
      totalCombatants: r.players.size + r.bots.size,
      matchDurationSec: r.matchDurationSec,
      timeRemaining: Math.ceil(r.matchTimeRemaining),
    }));
    res.json({ rooms: list });
  });

  // WebSocket multiplayer server on /ws (non-destructive upgrade handler so proxy/Vite traffic is never broken)
  const wss = new WebSocketServer({ noServer: true });
  wss.on('error', (err) => {
    console.error('WebSocketServer error:', err.message);
  });

  server.on('upgrade', (request, socket, head) => {
    socket.on('error', () => {
      // prevent unhandled ECONNRESET / EPIPE crashes
    });
    let pathname = '/';
    try {
      const parsed = new URL(request.url || '/', 'http://localhost');
      pathname = parsed.pathname;
    } catch {
      return;
    }
    if (pathname === '/ws' || pathname === '/ws/') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    }
  });

  // Periodic WebSocket keepalive ping for Cloud Run / HTTPS reverse proxies
  const pingInterval = setInterval(() => {
    for (const client of wss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        try {
          client.ping();
        } catch {
          // ignore
        }
      }
    }
  }, 25000);
  server.on('close', () => clearInterval(pingInterval));

  wss.on('connection', (ws) => {
    let activeRoom: GameRoom | null = null;
    let activePlayer: ServerPlayer | null = null;

    const detachPlayer = () => {
      if (activeRoom && activePlayer) {
        activeRoom.players.delete(activePlayer.id);
        balanceBots(activeRoom);
        activeRoom = null;
        activePlayer = null;
      }
    };

    ws.on('error', () => {
      detachPlayer();
    });

    ws.on('message', (raw) => {
      let msg: ClientMessage;
      try {
        msg = JSON.parse(String(raw)) as ClientMessage;
      } catch {
        return;
      }

      if (msg.type === 'join') {
        // Detach from prior room if re-joining
        if (activeRoom && activePlayer) {
          activeRoom.players.delete(activePlayer.id);
          balanceBots(activeRoom);
        }

        const requestedMode: GameMode = msg.mode === 'teams' ? 'teams' : 'ffa';
        let targetRoomId = sanitizeRoomId(msg.roomId || 'SUN-01');
        let room = getOrCreateRoom(targetRoomId, requestedMode, msg.matchDurationSec);
        // If room has reached max human capacity (30 for Solo Master, 8 for 4v4 Team Clash), route to an overflow room
        if (room.players.size >= room.maxPlayers) {
          let suffix = 2;
          while (room.players.size >= room.maxPlayers && suffix < 20) {
            targetRoomId = sanitizeRoomId(`${targetRoomId.slice(0, 9)}-${suffix}`);
            room = getOrCreateRoom(targetRoomId, requestedMode, msg.matchDurationSec);
            suffix++;
          }
        }
        const playerId = nextId('player');
        const team = assignTeam(room, msg.preferredTeam);
        const preferVista = room.players.size === 0;
        const spawn = pickSpawn(room, team, preferVista);

        const combatant: CombatantSnapshot = {
          id: playerId,
          name: sanitizePlayerName(msg.name || 'Player'),
          isBot: false,
          team,
          color:
            room.mode === 'teams'
              ? TEAM_COLORS[team]
              : SOLO_PALETTE[room.players.size % SOLO_PALETTE.length],
          x: spawn.x,
          y: spawn.y,
          z: spawn.z,
          vx: 0,
          vy: 0,
          vz: 0,
          yaw: spawn.yaw,
          pitch: 0,
          hp: 100,
          maxHp: 100,
          shield: 50,
          maxShield: 50,
          weapon: 'pulse',
          tags: 0,
          taggedByCount: 0,
          streak: 0,
          bestStreak: 0,
          alive: true,
          respawnTimer: 0,
        };

        const player: ServerPlayer = {
          id: playerId,
          ws,
          combatant,
          shotsFired: 0,
          shotsHit: 0,
          lastShotAt: 0,
          joinedAt: Date.now(),
          spawnProtectedUntil: Date.now() + 4500,
        };

        room.players.set(playerId, player);
        balanceBots(room);

        activeRoom = room;
        activePlayer = player;

        sendJson(ws, {
          type: 'welcome',
          playerId,
          roomId: room.roomId,
          spawn,
          state: buildRoomState(room),
        });
        return;
      }

      if (!activeRoom || !activePlayer) return;

      if (msg.type === 'move') {
        if (!activePlayer.combatant.alive || activeRoom.matchOver) return;
        const resolved = resolveArenaCollisions(msg.x, msg.y, msg.z);
        activePlayer.combatant.x = resolved.x;
        activePlayer.combatant.y = Math.max(0, Math.min(24, resolved.y));
        activePlayer.combatant.z = resolved.z;
        activePlayer.combatant.vx = msg.vx;
        activePlayer.combatant.vy = msg.vy;
        activePlayer.combatant.vz = msg.vz;
        activePlayer.combatant.yaw = msg.yaw;
        activePlayer.combatant.pitch = msg.pitch;
        if (WEAPONS[msg.weapon]) {
          activePlayer.combatant.weapon = msg.weapon;
        }
        // Check launch pad server-side awareness is handled on client impulse; server validates collisions
        checkLaunchPad(resolved.x, resolved.y, resolved.z);
        return;
      }

      if (msg.type === 'fire') {
        if (!activePlayer.combatant.alive || activeRoom.matchOver) return;
        const weapon: WeaponId = WEAPONS[msg.weapon] ? msg.weapon : 'pulse';
        const now = Date.now();
        const minGapMs = WEAPONS[weapon].fireInterval * 700; // generous jitter buffer
        if (now - activePlayer.lastShotAt < minGapMs) return;
        activePlayer.lastShotAt = now;

        const dirLen = Math.hypot(msg.dir.x, msg.dir.y, msg.dir.z) || 1;
        const normDir: Vec3 = {
          x: msg.dir.x / dirLen,
          y: msg.dir.y / dirLen,
          z: msg.dir.z / dirLen,
        };
        const origin: Vec3 = {
          x: activePlayer.combatant.x,
          y: activePlayer.combatant.y + PLAYER_EYE_HEIGHT,
          z: activePlayer.combatant.z,
        };
        processWeaponShot(activeRoom, activePlayer.combatant, weapon, origin, normDir);
        return;
      }

      if (msg.type === 'rematch') {
        resetRoomMatch(activeRoom);
      }
    });

    ws.on('close', () => {
      detachPlayer();
    });
  });

  // Authoritative 20Hz simulation loop for all active rooms
  setInterval(() => {
    const dt = 1 / TICK_RATE;
    for (const room of rooms.values()) {
      tickRoom(room, dt);
    }
  }, 1000 / TICK_RATE);

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Sunblast Arena server listening on http://localhost:${PORT}`);
  });
}

startServer();
