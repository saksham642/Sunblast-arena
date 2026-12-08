import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  checkLaunchPad,
  GRAVITY,
  groundHeightAt,
  JUMP_VELOCITY,
  PLAYER_EYE_HEIGHT,
  resolveArenaCollisions,
  SPAWN_POINTS,
} from './shared/arenaMap';
import {
  createInitialWeaponState,
  startReload,
  stepWeaponState,
  switchWeapon,
  tryConsumeShot,
  WEAPON_ORDER,
  WEAPONS,
  type WeaponRuntimeState,
} from './shared/combatRules';
import type {
  CombatantSnapshot,
  GameMode,
  GamePhase,
  KillFeedItem,
  MatchResultsSnapshot,
  RoomStatePayload,
  ShotEvent,
  TeamId,
  WeaponId,
} from './shared/types';
import { ArenaAudio } from './audio';
import { createArenaTextures, type ArenaTextureSet } from './textures';
import { buildArenaWorld, type ArenaWorldHandles } from './arenaScene';
import {
  createTrooperRig,
  createWeaponViewmodels,
  updateTrooperNameplate,
  type TrooperRig,
  type WeaponViewmodelRig,
} from './models';
import { MultiplayerClient } from './multiplayerClient';

export interface HudSnapshot {
  phase: GamePhase;
  connectionStatus: 'connecting' | 'connected' | 'reconnecting';
  roomId: string;
  mode: GameMode;
  humanCount: number;
  matchTimeRemaining: number;
  matchTargetTags: number;
  sunScore: number;
  reefScore: number;
  localId: string;
  localTeam: TeamId;
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  alive: boolean;
  respawnTimer: number;
  tags: number;
  streak: number;
  weapon: WeaponId;
  ammo: number;
  magSize: number;
  reloading: boolean;
  reloadRatio: number;
  pointerLocked: boolean;
  hitMarker: { active: boolean; headshot: boolean; ko: boolean };
  damageFlash: number; // 0..1
  tagBanner: string | null;
  killFeed: KillFeedItem[];
  standings: Array<{
    id: string;
    name: string;
    team: TeamId;
    isBot: boolean;
    tags: number;
    taggedByCount: number;
  }>;
  minimapActors: Array<{
    id: string;
    x: number;
    z: number;
    yaw: number;
    isLocal: boolean;
    color: string;
    alive: boolean;
  }>;
  results: MatchResultsSnapshot | null;
}

interface PooledParticle {
  active: boolean;
  age: number;
  life: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  scale: number;
  color: THREE.Color;
}

interface PooledTracer {
  mesh: THREE.Mesh;
  age: number;
  life: number;
}

interface RemoteVisual {
  rig: TrooperRig;
  targetX: number;
  targetY: number;
  targetZ: number;
  targetYaw: number;
  curX: number;
  curY: number;
  curZ: number;
  curYaw: number;
  alive: boolean;
  telegraphLine: THREE.Line | null;
}

// Pre-allocated scratch math helpers (zero GC inside render loop)
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vMid = new THREE.Vector3();
const _vDir = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _quat = new THREE.Quaternion();
const _mat4 = new THREE.Matrix4();
const _scaleVec = new THREE.Vector3();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');

function detectSoftwareWebGL(): boolean {
  const probe = document.createElement('canvas');
  const gl = probe.getContext('webgl2');
  if (!gl) return true;
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
  const gpu = String(gl.getParameter(param) || '');
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
}

export class ArenaEngine {
  private container: HTMLElement;
  private onHudUpdate: (hud: HudSnapshot) => void;
  private onPhaseChange: (phase: GamePhase) => void;

  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private textures: ArenaTextureSet;
  private world: ArenaWorldHandles;
  private viewmodels: WeaponViewmodelRig;
  private audio = new ArenaAudio();
  private net: MultiplayerClient;

  // Game phase & match config
  private phase: GamePhase = 'title';
  private roomId = 'SUN-01';
  private playerName = 'Blaster';
  private mode: GameMode = 'ffa';
  private connectionStatus: 'connecting' | 'connected' | 'reconnecting' = 'connecting';
  private localId = '';
  private localTeam: TeamId = 'solo';

  // Local player physics state
  private px = SPAWN_POINTS[0].x;
  private py = SPAWN_POINTS[0].y;
  private pz = SPAWN_POINTS[0].z;
  private vx = 0;
  private vy = 0;
  private vz = 0;
  private yaw = SPAWN_POINTS[0].yaw;
  private pitch = 0;
  private grounded = true;
  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private walkDist = 0;
  private stepAccum = 0;

  // Local combat state
  private hp = 100;
  private maxHp = 100;
  private shield = 50;
  private maxShield = 50;
  private alive = true;
  private respawnTimer = 0;
  private tags = 0;
  private streak = 0;
  private weapons: WeaponRuntimeState = createInitialWeaponState();
  private recoilAmount = 0;
  private muzzleFlashTimer = 0;
  private hitstopTimer = 0;
  private cameraTrauma = 0;
  private fovTarget = 74;
  private damageFlash = 0;
  private hitMarkerTimer = 0;
  private hitMarkerHeadshot = false;
  private hitMarkerKo = false;
  private tagBanner: string | null = null;
  private tagBannerTimer = 0;

  // Room snapshot data
  private latestState: RoomStatePayload | null = null;
  private killFeed: KillFeedItem[] = [];
  private results: MatchResultsSnapshot | null = null;

  // Visual entities
  private remotes = new Map<string, RemoteVisual>();
  private titleDemoRigs: Array<{ rig: TrooperRig; angle: number; radius: number; speed: number }> = [];

  // Zero-GC pooled particles & tracers
  private particleCount = 220;
  private particles: PooledParticle[] = [];
  private particleCursor = 0;
  private particleInst: THREE.InstancedMesh;
  private tracers: PooledTracer[] = [];
  private tracerCursor = 0;

  // Input hub
  private keys = new Set<string>();
  private fireHeld = false;
  private pointerLocked = false;
  private draggingLook = false;
  private lastPointerX = 0;
  private lastPointerY = 0;

  // Loop management
  private frameId = 0;
  private destroyed = false;
  private lastTimeMs = performance.now();
  private elapsedTitle = 0;
  private elapsedWorld = 0;
  private lastMoveSendAt = 0;
  private lastHudEmitAt = 0;
  private resizeObserver: ResizeObserver;

  constructor(
    container: HTMLElement,
    onHudUpdate: (hud: HudSnapshot) => void,
    onPhaseChange: (phase: GamePhase) => void,
  ) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;
    this.onPhaseChange = onPhaseChange;

    this.isSoftwareGl = detectSoftwareWebGL();
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.96;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.setAttribute('data-testid', 'arena-canvas');
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(
      74,
      (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight),
      0.1,
      620,
    );
    this.scene.add(this.camera);

    // Mandatory studio environment map on every device so metallic accents pop
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.textures = createArenaTextures(this.renderer.capabilities.getMaxAnisotropy());
    this.world = buildArenaWorld(this.scene, this.textures, this.isSoftwareGl);

    // Attach 3D weapon viewmodels to camera
    this.viewmodels = createWeaponViewmodels();
    this.viewmodels.root.visible = false;
    this.camera.add(this.viewmodels.root);

    // Pre-allocate pooled InstancedMesh particles (zero GC in loop)
    const pGeo = new THREE.OctahedronGeometry(0.072, 0);
    const pMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.particleInst = new THREE.InstancedMesh(pGeo, pMat, this.particleCount);
    this.particleInst.frustumCulled = false;
    for (let i = 0; i < this.particleCount; i++) {
      this.particles.push({
        active: false,
        age: 0,
        life: 0.4,
        x: 0,
        y: -100,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        scale: 0,
        color: new THREE.Color(0xffffff),
      });
      _mat4.makeScale(0, 0, 0);
      this.particleInst.setMatrixAt(i, _mat4);
      this.particleInst.setColorAt(i, this.particles[i].color);
    }
    this.particleInst.instanceMatrix.needsUpdate = true;
    this.scene.add(this.particleInst);

    // Pre-allocate pooled laser/foam-bolt tracer beams
    const tracerGeo = new THREE.CylinderGeometry(0.032, 0.032, 1, 6);
    for (let i = 0; i < 24; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.9 });
      const mesh = new THREE.Mesh(tracerGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.tracers.push({ mesh, age: 1, life: 0.14 });
    }

    // Populate ambient live demo troopers for the Title Screen camera tour
    this.spawnTitleDemoTroopers();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Initialize WebSocket multiplayer client
    this.net = new MultiplayerClient({
      onWelcome: (playerId, roomId, spawn, state) => {
        this.localId = playerId;
        this.roomId = roomId;
        this.px = spawn.x;
        this.py = spawn.y;
        this.pz = spawn.z;
        this.vx = 0;
        this.vy = 0;
        this.vz = 0;
        this.yaw = spawn.yaw;
        this.pitch = 0;
        this.applyServerState(state);
        this.emitHud(true);
      },
      onState: (state) => {
        this.applyServerState(state);
      },
      onShot: (shot) => {
        this.handleRemoteShot(shot);
      },
      onHitConfirm: (info) => {
        this.hitMarkerTimer = 0.22;
        this.hitMarkerHeadshot = info.headshot;
        this.hitMarkerKo = info.ko;
        this.audio.playHitConfirm(info.headshot, info.ko);
        if (info.ko) {
          this.hitstopTimer = 0.045;
          this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.35);
          this.tagBanner = info.headshot ? `HEADSHOT TAG · ${info.victimName}` : `TAGGED ${info.victimName}!`;
          this.tagBannerTimer = 1.8;
        } else if (info.headshot) {
          this.hitstopTimer = 0.025;
        }
        const remote = this.remotes.get(info.targetId);
        if (remote) {
          remote.rig.flashTimer = 0.075;
        }
        this.emitHud(true);
      },
      onDamaged: (info) => {
        this.hp = info.hp;
        this.shield = info.shield;
        this.damageFlash = info.ko ? 1 : Math.min(1, this.damageFlash + 0.55);
        this.cameraTrauma = Math.min(1, this.cameraTrauma + (info.ko ? 0.72 : 0.32));
        this.audio.playDamaged(info.ko);
        if (info.ko) {
          this.alive = false;
          this.tagBanner = `TAGGED BY ${info.attackerName}`;
          this.tagBannerTimer = 2.4;
        }
        this.emitHud(true);
      },
      onRespawn: (sp) => {
        this.px = sp.x;
        this.py = sp.y;
        this.pz = sp.z;
        this.vx = 0;
        this.vy = 0;
        this.vz = 0;
        this.yaw = sp.yaw;
        this.pitch = 0;
        this.alive = true;
        this.hp = this.maxHp;
        this.shield = this.maxShield;
        this.weapons = createInitialWeaponState();
        this.viewmodels.setActiveWeapon(this.weapons.active);
        this.emitHud(true);
      },
      onKillFeed: (item) => {
        this.killFeed = [item, ...this.killFeed].slice(0, 4);
        this.emitHud(true);
      },
      onPickup: (info) => {
        if (info.pickerId === this.localId) {
          this.audio.playPickup();
          const label =
            info.kind === 'health' ? '+45 HEALTH' : info.kind === 'shield' ? '+45 SHIELD' : 'SOLAR OVERCHARGE!';
          this.tagBanner = label;
          this.tagBannerTimer = 1.4;
        }
        const spot = this.world.pickupMeshes.get(info.pickupId);
        if (spot) {
          this.spawnParticleBurst(spot.group.position.x, spot.group.position.y + 1, spot.group.position.z, 0xfacc15, 14);
        }
        this.emitHud(true);
      },
      onMatchOver: (results) => {
        this.results = results;
        this.audio.playVictoryFanfare();
        this.setPhase('gameover');
      },
      onConnectionChange: (status) => {
        this.connectionStatus = status;
        this.emitHud(true);
      },
    });

    // Resize observer for responsive viewport sizing
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.bindEvents();
    // Draw the sunlit live arena camera tour immediately so first paint is never dark
    this.updateTitleTour(0);
    this.renderer.render(this.scene, this.camera);
    this.emitHud(true);
    this.scheduleNextFrame();
  }

  private spawnTitleDemoTroopers(): void {
    const configs: Array<{ color: string; name: string; archetype: 'flanker' | 'brawler' | 'ranger'; angle: number; radius: number; speed: number }> = [
      { color: '#f59e0b', name: 'Solaris', archetype: 'brawler', angle: 0.4, radius: 15.5, speed: 0.32 },
      { color: '#06b6d4', name: 'Kite', archetype: 'flanker', angle: 2.3, radius: 17.5, speed: -0.38 },
      { color: '#60a5fa', name: 'Vex', archetype: 'ranger', angle: 4.5, radius: 14.2, speed: 0.26 },
    ];
    for (const c of configs) {
      const rig = createTrooperRig(c.color, c.name, c.archetype, this.textures.contactShadow, this.isSoftwareGl);
      this.scene.add(rig.group);
      this.titleDemoRigs.push({ rig, angle: c.angle, radius: c.radius, speed: c.speed });
    }
  }

  private setTitleDemoVisible(visible: boolean): void {
    for (const d of this.titleDemoRigs) {
      d.rig.group.visible = visible;
    }
  }

  public startGame(options: { roomId: string; playerName: string; mode: GameMode }): void {
    this.roomId = options.roomId.trim().toUpperCase() || 'SUN-01';
    this.playerName = options.playerName.trim() || 'Blaster';
    this.mode = options.mode;
    this.results = null;
    this.killFeed = [];
    this.weapons = createInitialWeaponState();
    this.viewmodels.setActiveWeapon(this.weapons.active);
    this.hp = 100;
    this.shield = 50;
    this.alive = true;
    this.tags = 0;
    this.streak = 0;

    // Immediate open vista position while welcome packet arrives
    this.px = SPAWN_POINTS[0].x;
    this.py = SPAWN_POINTS[0].y;
    this.pz = SPAWN_POINTS[0].z;
    this.yaw = SPAWN_POINTS[0].yaw;
    this.pitch = 0;

    this.setTitleDemoVisible(false);
    this.setPhase('playing');
    this.net.connect(this.roomId, this.playerName, this.mode);
  }

  public requestRematch(): void {
    this.results = null;
    this.killFeed = [];
    this.weapons = createInitialWeaponState();
    this.viewmodels.setActiveWeapon(this.weapons.active);
    this.setPhase('playing');
    this.net.sendRematch();
  }

  public returnToTitle(): void {
    this.net.disconnect();
    this.clearRemotes();
    this.setTitleDemoVisible(true);
    this.results = null;
    this.setPhase('title');
  }

  public togglePause(): void {
    if (this.phase === 'playing') {
      this.setPhase('paused');
    } else if (this.phase === 'paused') {
      this.setPhase('playing');
    }
  }

  public setMuted(muted: boolean): void {
    this.audio.setMuted(muted);
  }

  public isMuted(): boolean {
    return this.audio.isMuted();
  }

  public selectWeapon(weapon: WeaponId): void {
    if (this.phase !== 'playing' || !this.alive) return;
    if (switchWeapon(this.weapons, weapon)) {
      this.viewmodels.setActiveWeapon(weapon);
      this.audio.playReload(true);
      this.emitHud(true);
    }
  }

  public triggerReload(): void {
    if (this.phase !== 'playing' || !this.alive) return;
    if (startReload(this.weapons)) {
      this.audio.playReload(false);
      this.emitHud(true);
    }
  }

  public setPhase(next: GamePhase): void {
    this.phase = next;
    document.body.dataset.state = next;
    this.keys.clear();
    this.fireHeld = false;
    this.draggingLook = false;

    if (next === 'playing') {
      this.viewmodels.root.visible = true;
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      this.renderer.domElement.focus();
    } else {
      this.viewmodels.root.visible = false;
      if (document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock?.();
      }
    }

    this.onPhaseChange(next);
    this.emitHud(true);
  }

  private clearRemotes(): void {
    for (const r of this.remotes.values()) {
      this.scene.remove(r.rig.group);
      if (r.telegraphLine) this.scene.remove(r.telegraphLine);
      r.rig.dispose();
    }
    this.remotes.clear();
  }

  private applyServerState(state: RoomStatePayload): void {
    this.latestState = state;
    const seenIds = new Set<string>();

    for (const c of state.combatants) {
      if (c.id === this.localId) {
        this.localTeam = c.team;
        this.hp = c.hp;
        this.maxHp = c.maxHp;
        this.shield = c.shield;
        this.maxShield = c.maxShield;
        this.alive = c.alive;
        this.respawnTimer = c.respawnTimer;
        this.tags = c.tags;
        this.streak = c.streak;
        continue;
      }

      seenIds.add(c.id);
      let vis = this.remotes.get(c.id);
      if (!vis) {
        const rig = createTrooperRig(c.color, c.name, c.archetype, this.textures.contactShadow, this.isSoftwareGl);
        rig.group.position.set(c.x, c.y, c.z);
        rig.group.rotation.y = c.yaw;
        this.scene.add(rig.group);
        vis = {
          rig,
          targetX: c.x,
          targetY: c.y,
          targetZ: c.z,
          targetYaw: c.yaw,
          curX: c.x,
          curY: c.y,
          curZ: c.z,
          curYaw: c.yaw,
          alive: c.alive,
          telegraphLine: null,
        };
        this.remotes.set(c.id, vis);
      }

      // Detect transition from alive -> KO for confetti burst + topple animation
      if (vis.alive && !c.alive) {
        vis.rig.koAnim = 0.01;
        this.spawnParticleBurst(c.x, c.y + 1.1, c.z, new THREE.Color(c.color).getHex(), 20);
      } else if (!vis.alive && c.alive) {
        vis.rig.koAnim = 0;
        vis.rig.bodyGroup.rotation.x = 0;
        vis.rig.bodyGroup.scale.set(1, 1, 1);
        vis.curX = c.x;
        vis.curY = c.y;
        vis.curZ = c.z;
      }

      vis.alive = c.alive;
      vis.targetX = c.x;
      vis.targetY = c.y;
      vis.targetZ = c.z;
      vis.targetYaw = c.yaw;

      const hpRatio = (c.hp + c.shield) / Math.max(1, c.maxHp + c.maxShield);
      updateTrooperNameplate(vis.rig, c.name, hpRatio, c.color);

      // Ranger laser aim-sight telegraph beam
      if (c.alive && c.telegraphing) {
        if (!vis.telegraphLine) {
          const geo = new THREE.BufferGeometry().setFromPoints([
            new THREE.Vector3(),
            new THREE.Vector3(0, 0, -1),
          ]);
          const mat = new THREE.LineBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.85 });
          vis.telegraphLine = new THREE.Line(geo, mat);
          this.scene.add(vis.telegraphLine);
        }
        const posAttr = vis.telegraphLine.geometry.getAttribute('position') as THREE.BufferAttribute;
        posAttr.setXYZ(0, c.x, c.y + 1.48, c.z);
        posAttr.setXYZ(1, c.telegraphing.targetX, c.telegraphing.targetY, c.telegraphing.targetZ);
        posAttr.needsUpdate = true;
        vis.telegraphLine.visible = true;
      } else if (vis.telegraphLine) {
        vis.telegraphLine.visible = false;
      }
    }

    // Remove departed combatants
    for (const [id, vis] of this.remotes.entries()) {
      if (!seenIds.has(id)) {
        this.scene.remove(vis.rig.group);
        if (vis.telegraphLine) this.scene.remove(vis.telegraphLine);
        vis.rig.dispose();
        this.remotes.delete(id);
      }
    }

    // Sync pickup visibility
    for (const p of state.pickups) {
      const handle = this.world.pickupMeshes.get(p.id);
      if (handle) {
        handle.orb.visible = p.active;
      }
    }
  }

  private handleRemoteShot(shot: ShotEvent): void {
    const colorHex = new THREE.Color(shot.color).getHex();
    // Spawn tracer beam (offset origin slightly right if local player)
    const startX = shot.origin.x;
    const startY = shot.shooterId === this.localId ? shot.origin.y - 0.14 : shot.origin.y - 0.08;
    const startZ = shot.origin.z;
    this.spawnTracer(startX, startY, startZ, shot.end.x, shot.end.y, shot.end.z, colorHex, shot.weapon === 'rail' ? 0.24 : 0.11);

    if (shot.hitPoint && shot.hitTargetId !== this.localId) {
      this.spawnParticleBurst(
        shot.hitPoint.x,
        shot.hitPoint.y,
        shot.hitPoint.z,
        shot.headshot ? 0xfacc15 : colorHex,
        shot.hitTargetId ? 10 : 5,
      );
    }

    if (shot.shooterId !== this.localId && this.phase === 'playing') {
      const dist = Math.hypot(shot.origin.x - this.px, shot.origin.z - this.pz);
      const scale = Math.max(0.15, 1 - dist / 55);
      this.audio.playShot(shot.weapon, scale * 0.65);
    }
  }

  private spawnTracer(
    x1: number,
    y1: number,
    z1: number,
    x2: number,
    y2: number,
    z2: number,
    colorHex: number,
    life: number,
  ): void {
    const slot = this.tracers[this.tracerCursor];
    this.tracerCursor = (this.tracerCursor + 1) % this.tracers.length;

    _vA.set(x1, y1, z1);
    _vB.set(x2, y2, z2);
    const len = Math.max(0.2, _vA.distanceTo(_vB));
    _vMid.addVectors(_vA, _vB).multiplyScalar(0.5);
    _vDir.subVectors(_vB, _vA).normalize();
    _quat.setFromUnitVectors(_up, _vDir);

    slot.mesh.position.copy(_vMid);
    slot.mesh.quaternion.copy(_quat);
    slot.mesh.scale.set(1, len, 1);
    const mat = slot.mesh.material as THREE.MeshBasicMaterial;
    mat.color.setHex(colorHex);
    mat.opacity = 0.92;
    slot.mesh.visible = true;
    slot.age = 0;
    slot.life = life;
  }

  private spawnParticleBurst(x: number, y: number, z: number, colorHex: number, count: number): void {
    for (let i = 0; i < count; i++) {
      const p = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % this.particleCount;
      const theta = Math.random() * Math.PI * 2;
      const speed = 2.2 + Math.random() * 6.5;
      p.active = true;
      p.age = 0;
      p.life = 0.32 + Math.random() * 0.35;
      p.x = x;
      p.y = y;
      p.z = z;
      p.vx = Math.cos(theta) * speed;
      p.vy = 2.0 + Math.random() * 5.2;
      p.vz = Math.sin(theta) * speed;
      p.scale = 0.7 + Math.random() * 0.9;
      p.color.setHex(colorHex);
      this.particleInst.setColorAt(this.particleCursor === 0 ? this.particleCount - 1 : this.particleCursor - 1, p.color);
    }
    if (this.particleInst.instanceColor) {
      this.particleInst.instanceColor.needsUpdate = true;
    }
  }

  private fireLocalWeapon(): void {
    if (this.phase !== 'playing' || !this.alive) return;
    const result = tryConsumeShot(this.weapons);
    if (!result.fired) {
      if (result.autoReloadTriggered) {
        this.audio.playReload(false);
        this.emitHud(true);
      }
      return;
    }

    const spec = WEAPONS[this.weapons.active];
    this.recoilAmount = Math.min(0.22, this.recoilAmount + spec.recoilKick);
    this.muzzleFlashTimer = 0.055;
    this.cameraTrauma = Math.min(1, this.cameraTrauma + (spec.id === 'pulse' ? 0.08 : 0.2));
    this.audio.playShot(spec.id, 1);

    // Exact camera world forward vector
    this.camera.getWorldDirection(_vDir);
    this.net.sendFire(
      spec.id,
      { x: this.px, y: this.py + PLAYER_EYE_HEIGHT, z: this.pz },
      { x: _vDir.x, y: _vDir.y, z: _vDir.z },
    );

    if (result.autoReloadTriggered) {
      this.audio.playReload(false);
    }
    this.emitHud(true);
  }

  private handleResize = (): void => {
    if (this.destroyed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.renderer.render(this.scene, this.camera);
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    // Allow typing inside nickname/room inputs on Title screen
    const tag = (e.target as HTMLElement | null)?.tagName;
    const isInput = tag === 'INPUT' || tag === 'TEXTAREA';

    if (this.phase === 'title') {
      if (!isInput && (e.code === 'Enter' || e.code === 'Space')) {
        e.preventDefault();
        const startBtn = document.querySelector<HTMLButtonElement>('[data-start="true"]');
        startBtn?.click();
      }
      return;
    }

    if (e.code === 'KeyP' || (e.code === 'Escape' && !this.pointerLocked)) {
      if (this.phase === 'playing' || this.phase === 'paused') {
        e.preventDefault();
        this.togglePause();
        return;
      }
    }

    if (e.code === 'KeyM' && !isInput) {
      this.audio.setMuted(!this.audio.isMuted());
      this.emitHud(true);
      return;
    }

    if (this.phase !== 'playing') return;

    if (
      e.code === 'Space' ||
      e.code === 'ArrowUp' ||
      e.code === 'ArrowDown' ||
      e.code === 'ArrowLeft' ||
      e.code === 'ArrowRight'
    ) {
      e.preventDefault();
    }

    if (e.code === 'Space' && !e.repeat) {
      this.jumpBufferTimer = 0.13;
    }
    if (e.code === 'Digit1') this.selectWeapon('pulse');
    if (e.code === 'Digit2') this.selectWeapon('scatter');
    if (e.code === 'Digit3') this.selectWeapon('rail');
    if (e.code === 'KeyR') this.triggerReload();
    if (e.code === 'KeyF' && !e.repeat) {
      this.fireLocalWeapon();
    }

    this.keys.add(e.code);
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
    // Variable jump height cut when releasing jump early while ascending
    if (e.code === 'Space' && this.vy > 2.5) {
      this.vy *= 0.52;
    }
  };

  private onMouseDown = (e: MouseEvent): void => {
    if (this.phase !== 'playing') return;
    if (e.target !== this.renderer.domElement) return;
    if (e.button !== 0) return;

    // Request pointer lock on click for true desktop FPS feel (gracefully ignored if headless/denied)
    if (!this.pointerLocked && this.renderer.domElement.requestPointerLock) {
      try {
        const maybePromise = this.renderer.domElement.requestPointerLock() as unknown as Promise<void> | undefined;
        if (maybePromise && typeof maybePromise.catch === 'function') {
          maybePromise.catch(() => {});
        }
      } catch {
        // fallback drag look still active
      }
    }

    this.fireHeld = true;
    this.draggingLook = true;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.fireLocalWeapon();
  };

  private onMouseUp = (): void => {
    this.fireHeld = false;
    this.draggingLook = false;
  };

  private onMouseMove = (e: MouseEvent): void => {
    if (this.phase !== 'playing') return;
    if (this.pointerLocked) {
      const sens = 0.0022;
      this.yaw -= e.movementX * sens;
      this.pitch = Math.max(-1.25, Math.min(1.25, this.pitch - e.movementY * sens));
    } else if (this.draggingLook) {
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.yaw -= dx * 0.0045;
      this.pitch = Math.max(-1.25, Math.min(1.25, this.pitch - dy * 0.0045));
    }
  };

  private onWheel = (e: WheelEvent): void => {
    if (this.phase !== 'playing') return;
    const idx = WEAPON_ORDER.indexOf(this.weapons.active);
    const nextIdx = (idx + (e.deltaY > 0 ? 1 : -1) + WEAPON_ORDER.length) % WEAPON_ORDER.length;
    this.selectWeapon(WEAPON_ORDER[nextIdx]);
  };

  private onPointerLockChange = (): void => {
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
    this.emitHud(true);
  };

  private onWindowBlur = (): void => {
    // Clear held inputs so keys never stick (never auto-pause on blur!)
    this.keys.clear();
    this.fireHeld = false;
    this.draggingLook = false;
  };

  private onContextLost = (e: Event): void => {
    e.preventDefault();
  };

  private bindEvents(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('blur', this.onWindowBlur);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    this.renderer.domElement.addEventListener('mousedown', this.onMouseDown);
    this.renderer.domElement.addEventListener('wheel', this.onWheel, { passive: true });
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLost);
  }

  private scheduleNextFrame(): void {
    if (this.destroyed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(() => this.tick());
    } else {
      this.frameId = requestAnimationFrame(() => this.tick());
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.destroyed) return;
      const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick(): void {
    if (this.destroyed) return;
    const now = performance.now();
    const rawDt = (now - this.lastTimeMs) / 1000;
    this.lastTimeMs = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

    this.elapsedWorld += dt;
    this.animateArenaProps(dt);

    if (this.phase === 'title') {
      this.updateTitleTour(dt);
    } else if (this.phase === 'playing') {
      // Hitstop freezes simulation briefly while visuals/camera shake still tick
      if (this.hitstopTimer > 0) {
        this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      } else {
        this.updateLocalPlayer(dt);
      }
      this.updateRemoteVisuals(dt);
      this.updateCameraAndViewmodel(dt);
    } else {
      this.updateRemoteVisuals(dt * 0.25);
    }

    this.updateParticlesAndTracers(dt);
    this.renderer.render(this.scene, this.camera);

    if (now - this.lastHudEmitAt > 110) {
      this.emitHud(false);
    }

    this.scheduleNextFrame();
  }

  private animateArenaProps(dt: number): void {
    // Rotate Solar Spire gyroscopic rings
    if (this.world.spireRings[0]) this.world.spireRings[0].rotation.y += dt * 0.55;
    if (this.world.spireRings[1]) {
      this.world.spireRings[1].rotation.z -= dt * 0.8;
      this.world.spireRings[1].rotation.y += dt * 0.4;
    }
    if (this.world.spireRings[2]) this.world.spireRings[2].rotation.y -= dt * 0.65;

    // Pulse Launch Pad floating rings
    for (let i = 0; i < this.world.launchPadRings.length; i++) {
      const ring = this.world.launchPadRings[i];
      const phase = (this.elapsedWorld * 1.4 + i * 0.25) % 1;
      ring.position.y = 0.28 + phase * 1.05;
      const s = 1 - phase * 0.28;
      ring.scale.set(s, s, 1);
    }

    // Bob and spin pickup orbs
    let idx = 0;
    for (const item of this.world.pickupMeshes.values()) {
      item.orb.rotation.y += dt * 1.8;
      item.orb.position.y = item.baseY + Math.sin(this.elapsedWorld * 2.6 + idx) * 0.16;
      idx++;
    }
  }

  private updateTitleTour(dt: number): void {
    this.elapsedTitle += dt;
    // Smooth elevated spline orbit framing the Central Solar Spire in the right/center two-thirds
    const angle = 0.55 + this.elapsedTitle * 0.14;
    const radius = 31;
    const camX = Math.cos(angle) * radius;
    const camZ = Math.sin(angle) * radius;
    const camY = 12.5 + Math.sin(this.elapsedTitle * 0.35) * 1.8;

    this.camera.position.set(camX, camY, camZ);
    // Offset lookAt slightly left of spire so spire sits majestically on the right-center while left 35% stays calm negative space!
    const lookX = -Math.sin(angle) * 6.5;
    const lookZ = Math.cos(angle) * 6.5;
    this.camera.lookAt(lookX, 6.2, lookZ);

    // Animate ambient demo troopers jogging around the plaza
    for (const d of this.titleDemoRigs) {
      d.angle += d.speed * dt;
      const nx = Math.cos(d.angle) * d.radius;
      const nz = Math.sin(d.angle) * d.radius;
      const prevX = d.rig.group.position.x;
      const prevZ = d.rig.group.position.z;
      d.rig.group.position.set(nx, 0, nz);
      d.rig.group.rotation.y = Math.atan2(-(nx - prevX), -(nz - prevZ));
      d.rig.walkPhase += Math.hypot(nx - prevX, nz - prevZ) * 2.2;
      const swing = Math.sin(d.rig.walkPhase) * 0.55;
      d.rig.leftLeg.rotation.x = swing;
      d.rig.rightLeg.rotation.x = -swing;
    }
  }

  private updateLocalPlayer(dt: number): void {
    // Weapon timers & automatic firing
    const weaponRes = stepWeaponState(this.weapons, dt);
    if (weaponRes.reloadCompleted) {
      this.audio.playReload(true);
      this.emitHud(true);
    }

    if (this.fireHeld && this.alive && WEAPONS[this.weapons.active].auto) {
      this.fireLocalWeapon();
    }

    // Decay HUD feedback timers
    this.damageFlash = Math.max(0, this.damageFlash - dt * 2.4);
    this.hitMarkerTimer = Math.max(0, this.hitMarkerTimer - dt);
    this.muzzleFlashTimer = Math.max(0, this.muzzleFlashTimer - dt);
    this.cameraTrauma = Math.max(0, this.cameraTrauma - dt * 2.2);
    this.recoilAmount = THREE.MathUtils.damp(this.recoilAmount, 0, 14, dt);
    if (this.tagBannerTimer > 0) {
      this.tagBannerTimer -= dt;
      if (this.tagBannerTimer <= 0) {
        this.tagBanner = null;
        this.emitHud(true);
      }
    }

    if (!this.alive) return;

    // Keyboard turn fallback (Q / E or Left / Right when not strafing with WASD)
    const turnSpeed = 2.1;
    if (this.keys.has('KeyQ')) this.yaw += turnSpeed * dt;
    if (this.keys.has('KeyE')) this.yaw -= turnSpeed * dt;

    // Movement intent vector
    let forward = 0;
    let strafe = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) forward += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) forward -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) strafe += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) strafe -= 1;

    const inputLen = Math.hypot(forward, strafe);
    if (inputLen > 0) {
      forward /= inputLen;
      strafe /= inputLen;
    }

    const sprinting = (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) && forward > 0.2;
    const targetSpeed = sprinting ? 11.4 : 8.4;

    const fwdX = -Math.sin(this.yaw);
    const fwdZ = -Math.cos(this.yaw);
    const rightX = Math.cos(this.yaw);
    const rightZ = -Math.sin(this.yaw);

    const wishVx = (fwdX * forward + rightX * strafe) * targetSpeed;
    const wishVz = (fwdZ * forward + rightZ * strafe) * targetSpeed;

    const accel = this.grounded ? 14 : 4.5;
    this.vx = THREE.MathUtils.damp(this.vx, wishVx, accel, dt);
    this.vz = THREE.MathUtils.damp(this.vz, wishVz, accel, dt);

    // Coyote time & jump input buffering
    if (this.grounded) {
      this.coyoteTimer = 0.11;
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    }
    if (this.jumpBufferTimer > 0) {
      this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
      if (this.coyoteTimer > 0) {
        this.vy = JUMP_VELOCITY;
        this.grounded = false;
        this.coyoteTimer = 0;
        this.jumpBufferTimer = 0;
        this.audio.playJump(false);
      }
    }

    this.vy -= GRAVITY * dt;
    const prevX = this.px;
    const prevZ = this.pz;

    const resolved = resolveArenaCollisions(
      this.px + this.vx * dt,
      this.py + this.vy * dt,
      this.pz + this.vz * dt,
    );
    this.px = resolved.x;
    this.pz = resolved.z;

    const floorY = groundHeightAt(this.px, this.pz, this.py);
    if (resolved.y <= floorY + 0.015 && this.vy <= 0) {
      this.py = floorY;
      this.vy = 0;
      this.grounded = true;
    } else {
      this.py = resolved.y;
      this.grounded = false;
    }

    // Launch pad boost!
    const pad = checkLaunchPad(this.px, this.py, this.pz);
    if (pad && this.vy <= 1.5) {
      this.vy = pad.boostY;
      this.vx += pad.boostX;
      this.vz += pad.boostZ;
      this.grounded = false;
      this.fovTarget = 84;
      this.audio.playJump(true);
      this.spawnParticleBurst(pad.x, pad.y + 0.4, pad.z, 0x38bdf8, 14);
    } else {
      this.fovTarget = sprinting ? 79 : 74;
    }

    // Distance-synced gait bob & footsteps (never skates when idle)
    const movedDist = Math.hypot(this.px - prevX, this.pz - prevZ);
    if (this.grounded && movedDist > 0.002) {
      this.walkDist += movedDist;
      this.stepAccum += movedDist;
      if (this.stepAccum >= 2.35) {
        this.stepAccum = 0;
        this.audio.playFootstep();
      }
    }

    // Network position sync at 20Hz
    const now = performance.now();
    if (now - this.lastMoveSendAt >= 50) {
      this.lastMoveSendAt = now;
      this.net.sendMove(
        this.px,
        this.py,
        this.pz,
        this.vx,
        this.vy,
        this.vz,
        this.yaw,
        this.pitch,
        this.weapons.active,
      );
    }
  }

  private updateCameraAndViewmodel(dt: number): void {
    // Subtle FOV damping for sprint / jump pads
    const nextFov = THREE.MathUtils.damp(this.camera.fov, this.fovTarget, 7, dt);
    if (Math.abs(nextFov - this.camera.fov) > 0.02) {
      this.camera.fov = nextFov;
      this.camera.updateProjectionMatrix();
    }

    const shakeAmp = this.cameraTrauma * this.cameraTrauma * 0.04;
    const shakeYaw = (Math.random() - 0.5) * shakeAmp;
    const shakePitch = (Math.random() - 0.5) * shakeAmp;
    const bobY = this.grounded ? Math.sin(this.walkDist * 2.6) * 0.055 : 0;

    if (this.alive) {
      this.camera.position.set(this.px, this.py + PLAYER_EYE_HEIGHT + bobY, this.pz);
      _euler.set(this.pitch + shakePitch + this.recoilAmount * 0.35, this.yaw + shakeYaw, 0, 'YXZ');
      this.camera.quaternion.setFromEuler(_euler);
    } else {
      // Gentle elevated respawn overview camera when tagged out
      this.camera.position.set(this.px, this.py + 5.2, this.pz + 4.5);
      this.camera.lookAt(this.px, this.py + 1.0, this.pz);
    }

    // Viewmodel sway, recoil kickback, and reload tilt
    this.viewmodels.root.visible = this.alive && this.phase === 'playing';
    const swayX = Math.cos(this.walkDist * 1.3) * 0.018;
    const swayY = Math.abs(Math.sin(this.walkDist * 1.3)) * -0.016;
    const reloadDip = this.weapons.reloading ? Math.sin((this.weapons.reloadProgress / Math.max(0.1, this.weapons.reloadDuration)) * Math.PI) * 0.16 : 0;

    this.viewmodels.root.position.set(
      0.28 + swayX,
      -0.25 + swayY - reloadDip,
      -0.46 + this.recoilAmount * 0.45,
    );
    this.viewmodels.root.rotation.set(
      this.recoilAmount * 0.85 - reloadDip * 2.2,
      0,
      -reloadDip * 1.4,
    );

    const flashActive = this.muzzleFlashTimer > 0;
    this.viewmodels.muzzleFlash.visible = flashActive;
    if (flashActive) {
      this.viewmodels.muzzleFlash.rotation.z += dt * 32;
      this.viewmodels.muzzleLight.intensity = 2.6;
    } else {
      this.viewmodels.muzzleLight.intensity = 0;
    }
  }

  private updateRemoteVisuals(dt: number): void {
    const smooth = 1 - Math.exp(-14 * dt);
    for (const vis of this.remotes.values()) {
      const dx = vis.targetX - vis.curX;
      const dz = vis.targetZ - vis.curZ;
      const stepDist = Math.hypot(dx * smooth, dz * smooth);

      vis.curX += dx * smooth;
      vis.curY += (vis.targetY - vis.curY) * smooth;
      vis.curZ += dz * smooth;

      // Shortest-angle yaw interpolation
      let yawDiff = vis.targetYaw - vis.curYaw;
      while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
      while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
      vis.curYaw += yawDiff * smooth;

      vis.rig.group.position.set(vis.curX, vis.curY, vis.curZ);
      vis.rig.group.rotation.y = vis.curYaw;

      if (!vis.alive) {
        // 0.35s KO topple & dissolve shrink
        vis.rig.koAnim = Math.min(1, vis.rig.koAnim + dt * 2.8);
        vis.rig.bodyGroup.rotation.x = -vis.rig.koAnim * (Math.PI / 2);
        const s = Math.max(0.01, 1 - vis.rig.koAnim * 0.9);
        vis.rig.bodyGroup.scale.set(s, s, s);
        vis.rig.group.visible = vis.rig.koAnim < 0.98;
      } else {
        vis.rig.group.visible = true;
        // Distance-synced leg walk stride
        if (stepDist > 0.004) {
          vis.rig.walkPhase += stepDist * 2.8;
          const swing = Math.sin(vis.rig.walkPhase) * 0.62;
          vis.rig.leftLeg.rotation.x = swing;
          vis.rig.rightLeg.rotation.x = -swing;
          vis.rig.leftArm.rotation.x = 0.25 - swing * 0.4;
        } else {
          vis.rig.leftLeg.rotation.x = THREE.MathUtils.damp(vis.rig.leftLeg.rotation.x, 0, 10, dt);
          vis.rig.rightLeg.rotation.x = THREE.MathUtils.damp(vis.rig.rightLeg.rotation.x, 0, 10, dt);
        }
      }

      // White emissive hit-flash feedback
      if (vis.rig.flashTimer > 0) {
        vis.rig.flashTimer = Math.max(0, vis.rig.flashTimer - dt);
        vis.rig.armorMat.emissive.setHex(vis.rig.flashTimer > 0 ? 0xffffff : 0x000000);
        vis.rig.armorMat.emissiveIntensity = vis.rig.flashTimer > 0 ? 0.95 : 0;
      }
    }
  }

  private updateParticlesAndTracers(dt: number): void {
    let anyParticleActive = false;
    for (let i = 0; i < this.particleCount; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        _mat4.makeScale(0, 0, 0);
        this.particleInst.setMatrixAt(i, _mat4);
        anyParticleActive = true;
        continue;
      }
      anyParticleActive = true;
      p.vy -= 15 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.y < 0.05) {
        p.y = 0.05;
        p.vy *= -0.45;
      }
      const s = p.scale * (1 - p.age / p.life);
      _vA.set(p.x, p.y, p.z);
      _scaleVec.set(s, s, s);
      _quat.identity();
      _mat4.compose(_vA, _quat, _scaleVec);
      this.particleInst.setMatrixAt(i, _mat4);
    }
    if (anyParticleActive) {
      this.particleInst.instanceMatrix.needsUpdate = true;
    }

    for (const t of this.tracers) {
      if (!t.mesh.visible) continue;
      t.age += dt;
      if (t.age >= t.life) {
        t.mesh.visible = false;
      } else {
        (t.mesh.material as THREE.MeshBasicMaterial).opacity = 0.9 * (1 - t.age / t.life);
      }
    }
  }

  private emitHud(force: boolean): void {
    const now = performance.now();
    if (!force && now - this.lastHudEmitAt < 100) return;
    this.lastHudEmitAt = now;

    const spec = WEAPONS[this.weapons.active];
    const combatants: CombatantSnapshot[] = this.latestState?.combatants ?? [];
    const standings = combatants
      .map((c) => ({
        id: c.id,
        name: c.name,
        team: c.team,
        isBot: c.isBot,
        tags: c.tags,
        taggedByCount: c.taggedByCount,
      }))
      .sort((a, b) => b.tags - a.tags || a.taggedByCount - b.taggedByCount);

    const minimapActors = combatants.map((c) => ({
      id: c.id,
      x: c.id === this.localId ? this.px : c.x,
      z: c.id === this.localId ? this.pz : c.z,
      yaw: c.id === this.localId ? this.yaw : c.yaw,
      isLocal: c.id === this.localId,
      color: c.id === this.localId ? '#facc15' : c.color,
      alive: c.alive,
    }));

    this.onHudUpdate({
      phase: this.phase,
      connectionStatus: this.connectionStatus,
      roomId: this.roomId,
      mode: this.latestState?.mode ?? this.mode,
      humanCount: this.latestState?.humanCount ?? 1,
      matchTimeRemaining: this.latestState?.matchTimeRemaining ?? 180,
      matchTargetTags: this.latestState?.matchTargetTags ?? 15,
      sunScore: this.latestState?.sunScore ?? 0,
      reefScore: this.latestState?.reefScore ?? 0,
      localId: this.localId,
      localTeam: this.localTeam,
      hp: Math.round(this.hp),
      maxHp: this.maxHp,
      shield: Math.round(this.shield),
      maxShield: this.maxShield,
      alive: this.alive,
      respawnTimer: Number(Math.max(0, this.respawnTimer).toFixed(1)),
      tags: this.tags,
      streak: this.streak,
      weapon: this.weapons.active,
      ammo: this.weapons.ammo[this.weapons.active],
      magSize: spec.magSize,
      reloading: this.weapons.reloading,
      reloadRatio: this.weapons.reloading
        ? Math.min(1, this.weapons.reloadProgress / Math.max(0.1, this.weapons.reloadDuration))
        : 0,
      pointerLocked: this.pointerLocked,
      hitMarker: {
        active: this.hitMarkerTimer > 0,
        headshot: this.hitMarkerHeadshot,
        ko: this.hitMarkerKo,
      },
      damageFlash: this.damageFlash,
      tagBanner: this.tagBanner,
      killFeed: this.killFeed,
      standings,
      minimapActors,
      results: this.results,
    });
  }

  public dispose(): void {
    this.destroyed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.net.disconnect();
    this.resizeObserver.disconnect();
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('blur', this.onWindowBlur);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    this.renderer.domElement.removeEventListener('mousedown', this.onMouseDown);
    this.renderer.domElement.removeEventListener('wheel', this.onWheel);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLost);

    this.clearRemotes();
    for (const d of this.titleDemoRigs) {
      d.rig.dispose();
    }
    this.viewmodels.dispose();
    this.textures.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
