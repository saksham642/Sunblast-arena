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
  private joinParams: {
    roomId: string;
    name: string;
    mode: GameMode;
    matchDurationSec?: number;
    preferredTeam?: TeamId;
  } | null = null;
  private reconnectTimer: number | null = null;
  private reconnectAttempts = 0;
  private closedByUser = false;

  constructor(callbacks: MultiplayerCallbacks) {
    this.callbacks = callbacks;
  }

  connect(
    roomId: string,
    name: string,
    mode: GameMode,
    matchDurationSec?: number,
    preferredTeam?: TeamId,
  ): void {
    this.closedByUser = false;
    this.reconnectAttempts = 0;
    this.joinParams = { roomId, name, mode, matchDurationSec, preferredTeam };
    this.openSocket();
  }

  private closeSocketQuietly(socket: WebSocket | null): void {
    if (!socket) return;
    socket.onmessage = null;
    socket.onerror = null;
    socket.onclose = null;
    if (socket.readyState === WebSocket.CONNECTING) {
      // Avoid Chrome "WebSocket is closed before the connection is established" error
      socket.onopen = () => {
        try {
          socket.close();
        } catch {
          // ignore
        }
      };
      return;
    }
    socket.onopen = null;
    if (socket.readyState === WebSocket.OPEN) {
      try {
        socket.close();
      } catch {
        // ignore
      }
    }
  }

  private buildWsUrl(): string {
    const url = new URL('/ws', window.location.href);
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    return url.toString();
  }

  private scheduleReconnect(): void {
    if (this.closedByUser || !this.joinParams) return;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
    }
    const delayMs = Math.min(5000, 1200 + this.reconnectAttempts * 800);
    this.reconnectAttempts += 1;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      this.openSocket();
    }, delayMs);
  }

  private openSocket(): void {
    if (this.closedByUser || !this.joinParams) return;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    if (this.ws) {
      this.closeSocketQuietly(this.ws);
      this.ws = null;
    }

    const url = this.buildWsUrl();
    this.callbacks.onConnectionChange(this.reconnectAttempts > 0 ? 'reconnecting' : 'connecting');

    let socket: WebSocket;
    try {
      socket = new WebSocket(url);
    } catch {
      this.callbacks.onConnectionChange('reconnecting');
      this.scheduleReconnect();
      return;
    }
    this.ws = socket;

    socket.onopen = () => {
      if (this.ws !== socket || !this.joinParams) return;
      this.reconnectAttempts = 0;
      this.callbacks.onConnectionChange('connected');
      this.send({
        type: 'join',
        roomId: this.joinParams.roomId,
        name: this.joinParams.name,
        mode: this.joinParams.mode,
        matchDurationSec: this.joinParams.matchDurationSec,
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
      this.ws = null;
      this.callbacks.onConnectionChange('reconnecting');
      this.scheduleReconnect();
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
      try {
        this.ws.send(JSON.stringify(msg));
      } catch {
        // ignore transient send errors
      }
    }
  }

  disconnect(): void {
    this.closedByUser = true;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.closeSocketQuietly(this.ws);
      this.ws = null;
    }
  }
}
