export type GameMode = 'ffa' | 'teams';
export type TeamId = 'sun' | 'reef' | 'solo';
export type WeaponId = 'pulse' | 'scatter' | 'rail';
export type BotArchetype = 'flanker' | 'brawler' | 'ranger';
export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface WeaponSpec {
  id: WeaponId;
  key: '1' | '2' | '3';
  name: string;
  role: string;
  damage: number;
  headshotMult: number;
  pellets: number;
  spreadRad: number;
  fireInterval: number; // seconds
  magSize: number;
  reloadTime: number; // seconds
  range: number;
  auto: boolean;
  recoilKick: number;
  color: string;
  colorHex: number;
}

export interface CombatantSnapshot {
  id: string;
  name: string;
  isBot: boolean;
  archetype?: BotArchetype;
  team: TeamId;
  color: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  pitch: number;
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  weapon: WeaponId;
  tags: number;
  taggedByCount: number;
  streak: number;
  bestStreak: number;
  alive: boolean;
  respawnTimer: number;
  telegraphing?: {
    targetX: number;
    targetY: number;
    targetZ: number;
    progress: number; // 0..1
  };
}

export interface PickupSnapshot {
  id: string;
  kind: 'health' | 'shield' | 'overcharge';
  x: number;
  y: number;
  z: number;
  active: boolean;
  respawnRemaining: number;
}

export interface KillFeedItem {
  id: string;
  attackerName: string;
  attackerTeam: TeamId;
  victimName: string;
  victimTeam: TeamId;
  weapon: WeaponId;
  headshot: boolean;
  timestamp: number;
}

export interface ShotEvent {
  id: string;
  shooterId: string;
  weapon: WeaponId;
  origin: Vec3;
  end: Vec3;
  hitPoint?: Vec3;
  hitTargetId?: string;
  headshot?: boolean;
  color: string;
}

export interface MatchResultsSnapshot {
  winnerName: string;
  winnerTeam?: TeamId;
  mode: GameMode;
  targetTags: number;
  durationSec: number;
  sunScore: number;
  reefScore: number;
  standings: Array<{
    id: string;
    name: string;
    team: TeamId;
    isBot: boolean;
    tags: number;
    taggedByCount: number;
    bestStreak: number;
  }>;
  localId: string;
  localRank: number;
  localTags: number;
  localBestStreak: number;
  localShotsFired: number;
  localShotsHit: number;
}

export interface RoomStatePayload {
  roomId: string;
  mode: GameMode;
  matchTimeRemaining: number;
  matchTargetTags: number;
  maxPlayers: number;
  matchOver: boolean;
  sunScore: number;
  reefScore: number;
  humanCount: number;
  combatants: CombatantSnapshot[];
  pickups: PickupSnapshot[];
  results?: MatchResultsSnapshot;
}

export type ClientMessage =
  | {
      type: 'join';
      roomId: string;
      name: string;
      mode: GameMode;
      matchDurationSec?: number;
      preferredTeam?: TeamId;
    }
  | {
      type: 'move';
      x: number;
      y: number;
      z: number;
      vx: number;
      vy: number;
      vz: number;
      yaw: number;
      pitch: number;
      weapon: WeaponId;
    }
  | {
      type: 'fire';
      weapon: WeaponId;
      origin: Vec3;
      dir: Vec3;
    }
  | {
      type: 'rematch';
    };

export type ServerMessage =
  | {
      type: 'welcome';
      playerId: string;
      roomId: string;
      spawn: { x: number; y: number; z: number; yaw: number };
      state: RoomStatePayload;
    }
  | {
      type: 'state';
      state: RoomStatePayload;
    }
  | {
      type: 'shot';
      shot: ShotEvent;
    }
  | {
      type: 'hit_confirm';
      targetId: string;
      damage: number;
      headshot: boolean;
      ko: boolean;
      victimName: string;
    }
  | {
      type: 'damaged';
      attackerId: string;
      attackerName: string;
      damage: number;
      fromX: number;
      fromZ: number;
      hp: number;
      shield: number;
      ko: boolean;
    }
  | {
      type: 'respawn';
      x: number;
      y: number;
      z: number;
      yaw: number;
    }
  | {
      type: 'kill_feed';
      item: KillFeedItem;
    }
  | {
      type: 'pickup';
      pickupId: string;
      pickerId: string;
      kind: 'health' | 'shield' | 'overcharge';
    }
  | {
      type: 'match_over';
      results: MatchResultsSnapshot;
    };
