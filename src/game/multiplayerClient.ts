import type {
  ClientMessage,
  GameMode,
  KillFeedItem,
  MatchResultsSnapshot,
  RoomStatePayload,
  ServerMessage,
  ShotEvent,
  TeamId,
  Vec3,
  WeaponId,
} from './shared/types';

export interface MultiplayerCallbacks {
  onWelcome: (
    playerId: string,
    roomId: string,
    spawn: { x: number; y: number; z: number; yaw: number },
    state: RoomStatePayload,
  ) => void;
  onState: (state: RoomStatePayload) => void;
  onShot: (shot: ShotEvent) => void;
  onHitConfirm: (info: { targetId: string; damage: number; headshot: boolean; ko: boolean; victimName: string }) => void;
  onDamaged: (info: {
    attackerId: string;
    attackerName: string;
    damage: number;
    fromX: number;
    fromZ: number;
    hp: number;
    shield: number;
    ko: boolean;
  }) => void;
  onRespawn: (spawn: { x: number; y: number; z: number; yaw: number }) => void;
  onKillFeed: (item: KillFeedItem) => void;
  onPickup: (info: { pickupId: string; pickerId: string; kind: 'health' | 'shield' | 'overcharge' }) => void;
  onMatchOver: (results: MatchResultsSnapshot) => void;
  onConnectionChange: (status: 'connecting' | 'connected' | 'reconnecting') => void;
}

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private callbacks: MultiplayerCallbacks;
  private joinParams: { roomId: string; name: string; mode: GameMode; preferredTeam?: TeamId } | null = null;
  private reconnectTimer: number | null = null;
  private closedByUser = false;

  constructor(callbacks: MultiplayerCallbacks) {
    this.callbacks = callbacks;
  }

  connect(roomId: string, name: string, mode: GameMode, preferredTeam?: TeamId): void {
    this.closedByUser = false;
    this.joinParams = { roomId, name, mode, preferredTeam };
    this.openSocket();
  }

  private openSocket(): void {
    if (this.closedByUser || !this.joinParams) return;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${protocol}//${window.location.host}/ws`;
    this.callbacks.onConnectionChange('connecting');

    const socket = new WebSocket(url);
    this.ws = socket;

    socket.onopen = () => {
      if (this.ws !== socket || !this.joinParams) return;
      this.callbacks.onConnectionChange('connected');
      this.send({
        type: 'join',
        roomId: this.joinParams.roomId,
        name: this.joinParams.name,
        mode: this.joinParams.mode,
        preferredTeam: this.joinParams.preferredTeam,
      });
    };

    socket.onmessage = (event) => {
      if (this.ws !== socket) return;
      let msg: ServerMessage;
      try {
        msg = JSON.parse(String(event.data)) as ServerMessage;
      } catch {
        return;
      }

      switch (msg.type) {
        case 'welcome':
          this.callbacks.onWelcome(msg.playerId, msg.roomId, msg.spawn, msg.state);
          break;
        case 'state':
          this.callbacks.onState(msg.state);
          break;
        case 'shot':
          this.callbacks.onShot(msg.shot);
          break;
        case 'hit_confirm':
          this.callbacks.onHitConfirm(msg);
          break;
        case 'damaged':
          this.callbacks.onDamaged(msg);
          break;
        case 'respawn':
          this.callbacks.onRespawn(msg);
          break;
        case 'kill_feed':
          this.callbacks.onKillFeed(msg.item);
          break;
        case 'pickup':
          this.callbacks.onPickup(msg);
          break;
        case 'match_over':
          this.callbacks.onMatchOver(msg.results);
          break;
      }
    };

    socket.onclose = () => {
      if (this.ws !== socket || this.closedByUser) return;
      this.callbacks.onConnectionChange('reconnecting');
      this.reconnectTimer = window.setTimeout(() => {
        this.openSocket();
      }, 1500);
    };

    socket.onerror = () => {
      // onclose will trigger auto-reconnect
    };
  }

  sendMove(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    yaw: number,
    pitch: number,
    weapon: WeaponId,
  ): void {
    this.send({ type: 'move', x, y, z, vx, vy, vz, yaw, pitch, weapon });
  }

  sendFire(weapon: WeaponId, origin: Vec3, dir: Vec3): void {
    this.send({ type: 'fire', weapon, origin, dir });
  }

  sendRematch(): void {
    this.send({ type: 'rematch' });
  }

  private send(msg: ClientMessage): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }

  disconnect(): void {
    this.closedByUser = true;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
  }
}
