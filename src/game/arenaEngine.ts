import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  checkLaunchPad,
  GRAVITY,
  groundHeightAt,
  JUMP_VELOCITY,
  PLAYER_EYE_HEIGHT,
  raycastArenaWalls,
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
import {
  computeEffectivePixelRatio,
  detectRecommendedQuality,
  evaluateAdaptiveStep,
  evaluateDynamicResolution,
  QUALITY_CONFIGS,
  resolveQualityTier,
  type QualityConfig,
  type QualityPreset,
  type ResolvedQualityTier,
} from './shared/qualitySettings';
import {
  cycleWeaponSkin,
  WEAPON_SKINS,
  type WeaponSkinId,
} from './shared/weaponSkins';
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
  maxPlayers: number;
  totalCombatants: number;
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
  scoped: boolean;
  scopeZoom: number;
  crosshairSpread: number;
  pointerLocked: boolean;
  hitMarker: { active: boolean; headshot: boolean; ko: boolean };
  damageFlash: number;
  tagBanner: string | null;
  killFeed: KillFeedItem[];
  standings: Array<{
    id: string;
    name: string;
    team: TeamId;
    isBot: boolean;
    alive: boolean;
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
  qualityPreset: QualityPreset;
  activeQualityTier: ResolvedQualityTier;
  weaponSkin: WeaponSkinId;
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
  active: boolean;
  startX: number;
  startY: number;
  startZ: number;
  dirX: number;
  dirY: number;
  dirZ: number;
  qx: number;
  qy: number;
  qz: number;
  qw: number;
  totalDist: number;
  traveled: number;
  speed: number;
  bulletLen: number;
  radiusScale: number;
  color: THREE.Color;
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
const _tmpColor = new THREE.Color();

function probeGpuAndSoftwareGl(): { gpuRenderer: string; isSoftwareGl: boolean } {
  const probe = document.createElement('canvas');
  const gl = probe.getContext('webgl2');
  if (!gl) return { gpuRenderer: 'Software', isSoftwareGl: true };
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
  const gpuRenderer = String(gl.getParameter(param) || '');
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  const isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpuRenderer);
  return { gpuRenderer, isSoftwareGl };
}

export class ArenaEngine {
  private container: HTMLElement;
  private onHudUpdate: (hud: HudSnapshot) => void;
  private onPhaseChange: (phase: GamePhase) => void;

  private isSoftwareGl: boolean;
  private qualityPreset: QualityPreset;
  private recommendedTier: ResolvedQualityTier;
  private activeQuality: QualityConfig;
  private weaponSkin: WeaponSkinId;
  private onSkinChange?: (skin: WeaponSkinId) => void;
  private envMapTexture: THREE.Texture | null = null;
  private avgFrameMs = 16.6;
  private sustainedSlowSec = 0;
  private dynamicRenderScale = 0.72;
  private drsTimer = 0;
  private hudDirty = false;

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
  private matchDurationSec = 180;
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
  private scoped = false;
  private scopeHeld = false;
  private adsBlend = 0;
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

  // Zero-GC pooled InstancedMesh particles & realistic ballistic bullet tracers (only 2 draw calls total!)
  private particleCapacity = 220;
  private particles: PooledParticle[] = [];
  private particleCursor = 0;
  private particleInst: THREE.InstancedMesh;

  private tracerCapacity = 48;
  private tracers: PooledTracer[] = [];
  private tracerCursor = 0;
  private tracerInst: THREE.InstancedMesh;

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
  private pageHidden = false;
  private lastTimeMs = performance.now();
  private elapsedTitle = 0;
  private elapsedWorld = 0;
  private lastMoveSendAt = 0;
  private lastHudEmitAt = 0;
  private resizeObserver: ResizeObserver;

  constructor(
    container: HTMLElement,
    initialPreset: QualityPreset,
    initialSkin: WeaponSkinId,
    onHudUpdate: (hud: HudSnapshot) => void,
    onPhaseChange: (phase: GamePhase) => void,
    onSkinChange?: (skin: WeaponSkinId) => void,
  ) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;
    this.onPhaseChange = onPhaseChange;
    this.onSkinChange = onSkinChange;
    this.weaponSkin = initialSkin;

    const { gpuRenderer, isSoftwareGl } = probeGpuAndSoftwareGl();
    this.isSoftwareGl = isSoftwareGl;

    const nav = navigator as Navigator & { deviceMemory?: number };
    this.recommendedTier = detectRecommendedQuality({
      gpuRenderer,
      hardwareConcurrency: nav.hardwareConcurrency || 4,
      deviceMemoryGb: nav.deviceMemory,
      isSoftwareGl,
      isMobileViewport: window.innerWidth < 768,
    });
    this.qualityPreset = initialPreset;
    const resolvedTier = resolveQualityTier(initialPreset, this.recommendedTier);
    this.activeQuality = QUALITY_CONFIGS[resolvedTier];
    this.dynamicRenderScale = this.activeQuality.renderScale;

    // Disable expensive MSAA on low/med/software GPUs and alpha:false to bypass Chrome canvas compositing
    const enableAA = !isSoftwareGl && resolvedTier === 'high';
    this.renderer = new THREE.WebGLRenderer({
      antialias: enableAA,
      alpha: false,
      powerPreference: 'high-performance',
      stencil: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.96;
    this.renderer.setPixelRatio(
      computeEffectivePixelRatio(window.devicePixelRatio, this.activeQuality, isSoftwareGl, this.dynamicRenderScale),
    );
    this.renderer.shadowMap.enabled = !isSoftwareGl && this.activeQuality.shadows;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.setSize(
      container.clientWidth || window.innerWidth,
      container.clientHeight || window.innerHeight,
    );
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
      360,
    );
    this.scene.add(this.camera);

    // Studio environment reflection (always generated on software-GL so verified visuals match GPU; toggled by quality tier on real GPUs)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envMapTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
    this.scene.environment = this.isSoftwareGl || this.activeQuality.envMap ? this.envMapTexture : null;

    const maxAniso = Math.min(
      this.activeQuality.maxAnisotropy,
      this.renderer.capabilities.getMaxAnisotropy(),
    );
    this.textures = createArenaTextures(maxAniso);
    this.world = buildArenaWorld(this.scene, this.textures, this.activeQuality, this.isSoftwareGl);

    // Attach 3D weapon viewmodels with animated procedural skin to camera
    this.viewmodels = createWeaponViewmodels(initialSkin);
    this.viewmodels.root.visible = false;
    this.camera.add(this.viewmodels.root);

    // Pre-allocate pooled InstancedMesh particles (1 draw call for all bursts)
    const pGeo = new THREE.OctahedronGeometry(0.072, 0);
    const pMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.particleInst = new THREE.InstancedMesh(pGeo, pMat, this.particleCapacity);
    this.particleInst.frustumCulled = false;
    for (let i = 0; i < this.particleCapacity; i++) {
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

    // Pre-allocate pooled realistic ballistic bullet projectiles (real ~9-15mm caliber profile, 1 draw call!)
    const tracerGeo = new THREE.CylinderGeometry(0.0045, 0.009, 1, 6);
    const tracerMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.tracerInst = new THREE.InstancedMesh(tracerGeo, tracerMat, this.tracerCapacity);
    this.tracerInst.frustumCulled = false;
    for (let i = 0; i < this.tracerCapacity; i++) {
      this.tracers.push({
        active: false,
        startX: 0,
        startY: -100,
        startZ: 0,
        dirX: 0,
        dirY: 0,
        dirZ: -1,
        qx: 0,
        qy: 0,
        qz: 0,
        qw: 1,
        totalDist: 1,
        traveled: 2,
        speed: 170,
        bulletLen: 1.4,
        radiusScale: 1,
        color: new THREE.Color(0xffe7a8),
      });
      _mat4.makeScale(0, 0, 0);
      this.tracerInst.setMatrixAt(i, _mat4);
      this.tracerInst.setColorAt(i, this.tracers[i].color);
    }
    this.tracerInst.instanceMatrix.needsUpdate = true;
    this.scene.add(this.tracerInst);

    this.spawnTitleDemoTroopers();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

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
          this.tagBanner = info.headshot ? `HEADSHOT KILL · ${info.victimName}` : `ELIMINATED ${info.victimName}!`;
          this.tagBannerTimer = 1.8;
        } else if (info.headshot) {
          this.hitstopTimer = 0.025;
        }
        const remote = this.remotes.get(info.targetId);
        if (remote) {
          remote.rig.flashTimer = 0.075;
        }
        this.hudDirty = true;
      },
      onDamaged: (info) => {
        this.hp = info.hp;
        this.shield = info.shield;
        this.damageFlash = info.ko ? 1 : Math.min(1, this.damageFlash + 0.55);
        this.cameraTrauma = Math.min(1, this.cameraTrauma + (info.ko ? 0.72 : 0.32));
        this.audio.playDamaged(info.ko);
        if (info.ko) {
          this.alive = false;
          this.setScoped(false, true);
          this.tagBanner = `ELIMINATED BY ${info.attackerName}`;
          this.tagBannerTimer = 2.4;
        }
        this.hudDirty = true;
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
        this.hudDirty = true;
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
          this.spawnParticleBurst(spot.group.position.x, spot.group.position.y + 1, spot.group.position.z, 0xfacc15, 8);
        }
        this.hudDirty = true;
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

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.bindEvents();
    this.updateTitleTour(0);
    this.renderer.render(this.scene, this.camera);
    this.emitHud(true);
    this.scheduleNextFrame();
  }

  public setQualityPreset(preset: QualityPreset): void {
    this.qualityPreset = preset;
    this.sustainedSlowSec = 0;
    const tier = resolveQualityTier(preset, this.recommendedTier);
    this.applyQualityTier(tier);
  }

  public setWeaponSkin(skin: WeaponSkinId, announce = false): void {
    this.weaponSkin = skin;
    this.viewmodels.setSkin(skin);
    if (announce && this.phase === 'playing') {
      this.audio.playReload(true);
      this.tagBanner = `SKIN · ${WEAPON_SKINS[skin].name.toUpperCase()}`;
      this.tagBannerTimer = 1.25;
    }
    this.onSkinChange?.(skin);
    this.renderer.render(this.scene, this.camera);
    this.emitHud(true);
  }

  public cycleSkin(): void {
    const next = cycleWeaponSkin(this.weaponSkin, 1);
    this.setWeaponSkin(next, true);
  }

  private applyQualityTier(tier: ResolvedQualityTier): void {
    const config = QUALITY_CONFIGS[tier];
    this.activeQuality = config;
    this.dynamicRenderScale = config.renderScale;
    this.drsTimer = 0;

    const effDpr = computeEffectivePixelRatio(
      window.devicePixelRatio,
      config,
      this.isSoftwareGl,
      this.dynamicRenderScale,
    );
    this.renderer.setPixelRatio(effDpr);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && config.shadows;
    this.renderer.setSize(
      this.container.clientWidth || window.innerWidth,
      Math.max(1, this.container.clientHeight || window.innerHeight),
    );

    this.scene.environment = this.isSoftwareGl || config.envMap ? this.envMapTexture : null;
    this.textures.setAnisotropy(
      Math.min(config.maxAnisotropy, this.renderer.capabilities.getMaxAnisotropy()),
    );
    this.world.applyQuality(config, this.isSoftwareGl);

    if (!config.dynamicMuzzleLight) {
      this.viewmodels.muzzleLight.intensity = 0;
    }

    this.renderer.render(this.scene, this.camera);
    this.emitHud(true);
  }

  private spawnTitleDemoTroopers(): void {
    const configs: Array<{ color: string; name: string; archetype: 'flanker' | 'brawler' | 'ranger'; angle: number; radius: number; speed: number }> = [
      { color: '#f59e0b', name: 'Solaris', archetype: 'brawler', angle: 0.4, radius: 15.5, speed: 0.32 },
      { color: '#06b6d4', name: 'Kite', archetype: 'flanker', angle: 2.3, radius: 17.5, speed: -0.38 },
      { color: '#60a5fa', name: 'Vex', archetype: 'ranger', angle: 4.5, radius: 14.2, speed: 0.26 },
    ];
    const castShadows = !this.isSoftwareGl && this.activeQuality.shadows;
    for (const c of configs) {
      const rig = createTrooperRig(c.color, c.name, c.archetype, this.textures.contactShadow, castShadows);
      this.scene.add(rig.group);
      this.titleDemoRigs.push({ rig, angle: c.angle, radius: c.radius, speed: c.speed });
    }
  }

  private setTitleDemoVisible(visible: boolean): void {
    for (const d of this.titleDemoRigs) {
      d.rig.group.visible = visible;
    }
  }

  public startGame(options: {
    roomId: string;
    playerName: string;
    mode: GameMode;
    matchDurationSec?: number;
  }): void {
    this.roomId = options.roomId.trim().toUpperCase() || 'SUN-01';
    this.playerName = options.playerName.trim() || 'Blaster';
    this.mode = options.mode;
    this.matchDurationSec = options.matchDurationSec ?? 180;
    this.results = null;
    this.killFeed = [];
    this.weapons = createInitialWeaponState();
    this.viewmodels.setActiveWeapon(this.weapons.active);
    this.setScoped(false, true);
    this.hp = 100;
    this.shield = 50;
    this.alive = true;
    this.tags = 0;
    this.streak = 0;

    this.px = SPAWN_POINTS[0].x;
    this.py = SPAWN_POINTS[0].y;
    this.pz = SPAWN_POINTS[0].z;
    this.yaw = SPAWN_POINTS[0].yaw;
    this.pitch = 0;

    this.setTitleDemoVisible(false);
    this.setPhase('playing');
    this.net.connect(this.roomId, this.playerName, this.mode, this.matchDurationSec);
  }

  public requestRematch(): void {
    this.results = null;
    this.killFeed = [];
    this.weapons = createInitialWeaponState();
    this.viewmodels.setActiveWeapon(this.weapons.active);
    this.setScoped(false, true);
    this.setPhase('playing');
    this.net.sendRematch();
  }

  public returnToTitle(): void {
    this.net.disconnect();
    this.clearRemotes();
    this.setTitleDemoVisible(true);
    this.setScoped(false, true);
    this.results = null;
    this.setPhase('title');
  }

  public togglePause(): void {
    if (this.phase === 'playing') {
      this.setScoped(false, true);
      this.setPhase('paused');
    } else if (this.phase === 'paused') {
      this.setPhase('playing');
    }
  }

  public toggleScope(): void {
    if (this.phase !== 'playing' || !this.alive) return;
    this.setScoped(!this.scoped, false);
  }

  private setScoped(next: boolean, silent = false): void {
    const allowed = next && this.phase === 'playing' && this.alive && !this.weapons.reloading;
    if (this.scoped === allowed) return;
    this.scoped = allowed;
    if (!allowed) this.scopeHeld = false;
    if (!silent) {
      this.audio.playScope(allowed);
    }
    this.emitHud(true);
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
      this.setScoped(false, true);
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
      this.renderer.domElement.style.cursor = this.pointerLocked ? 'none' : 'crosshair';
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      this.renderer.domElement.focus();
    } else {
      this.viewmodels.root.visible = false;
      this.renderer.domElement.style.cursor = 'default';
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
    const castShadows = !this.isSoftwareGl && this.activeQuality.shadows;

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
        const rig = createTrooperRig(c.color, c.name, c.archetype, this.textures.contactShadow, castShadows);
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

      if (vis.alive && !c.alive) {
        vis.rig.koAnim = 0.01;
        this.spawnParticleBurst(c.x, c.y + 1.1, c.z, _tmpColor.set(c.color).getHex(), 10);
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

    for (const [id, vis] of this.remotes.entries()) {
      if (!seenIds.has(id)) {
        this.scene.remove(vis.rig.group);
        if (vis.telegraphLine) this.scene.remove(vis.telegraphLine);
        vis.rig.dispose();
        this.remotes.delete(id);
      }
    }

    for (const p of state.pickups) {
      const handle = this.world.pickupMeshes.get(p.id);
      if (handle) {
        handle.orb.visible = p.active;
      }
    }
  }

  private handleRemoteShot(shot: ShotEvent): void {
    // Local ballistic bullets are predicted immediately on click (0ms latency); spawn server bullets for other players
    if (shot.shooterId !== this.localId) {
      this.spawnBulletTracer(
        shot.origin.x,
        shot.origin.y - 0.08,
        shot.origin.z,
        shot.end.x,
        shot.end.y,
        shot.end.z,
        shot.weapon,
      );
    }

    if (shot.hitPoint && shot.hitTargetId !== this.localId) {
      const budgetScale = this.activeQuality.tier === 'low' ? 0.5 : 1;
      const count = Math.max(3, Math.round((shot.hitTargetId ? 8 : 4) * budgetScale));
      const sparkColor = shot.headshot ? 0xfacc15 : shot.hitTargetId ? 0xff9f43 : 0xfde68a;
      this.spawnParticleBurst(
        shot.hitPoint.x,
        shot.hitPoint.y,
        shot.hitPoint.z,
        sparkColor,
        count,
      );
    }

    if (shot.shooterId !== this.localId && this.phase === 'playing') {
      const dist = Math.hypot(shot.origin.x - this.px, shot.origin.z - this.pz);
      const scale = Math.max(0.15, 1 - dist / 55);
      this.audio.playShot(shot.weapon, scale * 0.65);
    }
  }

  private spawnBulletTracer(
    x1: number,
    y1: number,
    z1: number,
    x2: number,
    y2: number,
    z2: number,
    weapon: WeaponId,
  ): void {
    const idx = this.tracerCursor;
    this.tracerCursor = (this.tracerCursor + 1) % this.tracerCapacity;
    const slot = this.tracers[idx];

    _vA.set(x1, y1, z1);
    _vB.set(x2, y2, z2);
    const totalDist = Math.max(0.35, _vA.distanceTo(_vB));
    _vDir.subVectors(_vB, _vA).normalize();
    _quat.setFromUnitVectors(_up, _vDir);

    // Real-scale ballistic bullet profiles & high-velocity flight speeds
    const speed = weapon === 'rail' ? 255 : weapon === 'scatter' ? 132 : 175;
    const bulletLen = weapon === 'rail' ? 3.2 : weapon === 'scatter' ? 0.72 : 1.45;
    const radiusScale = weapon === 'rail' ? 1.25 : weapon === 'scatter' ? 0.72 : 1.0;
    const colorHex = weapon === 'rail' ? 0xfff4c2 : weapon === 'scatter' ? 0xffc66d : 0xffe49c;

    slot.active = true;
    slot.startX = x1;
    slot.startY = y1;
    slot.startZ = z1;
    slot.dirX = _vDir.x;
    slot.dirY = _vDir.y;
    slot.dirZ = _vDir.z;
    slot.qx = _quat.x;
    slot.qy = _quat.y;
    slot.qz = _quat.z;
    slot.qw = _quat.w;
    slot.totalDist = totalDist;
    // Start slightly forward of the barrel so the bullet immediately visibly leaves the muzzle on frame 0
    slot.traveled = Math.min(totalDist, bulletLen * 0.85);
    slot.speed = speed;
    slot.bulletLen = bulletLen;
    slot.radiusScale = radiusScale;
    slot.color.setHex(colorHex);

    this.tracerInst.setColorAt(idx, slot.color);
    if (this.tracerInst.instanceColor) {
      this.tracerInst.instanceColor.needsUpdate = true;
    }
  }

  private spawnParticleBurst(x: number, y: number, z: number, colorHex: number, count: number): void {
    const maxCap = Math.min(this.particleCapacity, this.activeQuality.maxParticles);
    for (let i = 0; i < count; i++) {
      const idx = this.particleCursor % maxCap;
      this.particleCursor = (idx + 1) % maxCap;
      const p = this.particles[idx];
      const theta = Math.random() * Math.PI * 2;
      const speed = 2.2 + Math.random() * 6.5;
      p.active = true;
      p.age = 0;
      p.life = 0.28 + Math.random() * 0.3;
      p.x = x;
      p.y = y;
      p.z = z;
      p.vx = Math.cos(theta) * speed;
      p.vy = 2.0 + Math.random() * 5.0;
      p.vz = Math.sin(theta) * speed;
      p.scale = 0.65 + Math.random() * 0.85;
      p.color.setHex(colorHex);
      this.particleInst.setColorAt(idx, p.color);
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
        this.setScoped(false, true);
        this.audio.playReload(false);
        this.hudDirty = true;
      }
      return;
    }

    const spec = WEAPONS[this.weapons.active];
    const recoilScale = this.scoped ? 0.55 : 1.0;
    this.recoilAmount = Math.min(0.22, this.recoilAmount + spec.recoilKick * recoilScale);
    this.muzzleFlashTimer = 0.042;
    this.cameraTrauma = Math.min(1, this.cameraTrauma + (spec.id === 'pulse' ? 0.075 : 0.18) * recoilScale);
    this.audio.playShot(spec.id, 1);

    this.camera.getWorldDirection(_vDir);
    const origin = { x: this.px, y: this.py + PLAYER_EYE_HEIGHT, z: this.pz };
    const aimDir = { x: _vDir.x, y: _vDir.y, z: _vDir.z };

    // Compute realistic barrel muzzle world position so hipfire bullets visibly exit the rifle muzzle
    const rightX = Math.cos(this.yaw);
    const rightZ = -Math.sin(this.yaw);
    const muzzleSide = this.scoped ? 0 : 0.17;
    const muzzleDown = this.scoped ? 0.04 : 0.12;
    const muzzleFwd = 0.65;
    const startX = origin.x + rightX * muzzleSide + aimDir.x * muzzleFwd;
    const startY = origin.y - muzzleDown + aimDir.y * muzzleFwd;
    const startZ = origin.z + rightZ * muzzleSide + aimDir.z * muzzleFwd;

    // 0ms client-side ballistic bullet prediction (multi-pellet cone for Scatter shotgun)
    const pellets = spec.pellets;
    const spreadRad = this.scoped ? spec.spreadRad * 0.45 : spec.spreadRad;
    for (let i = 0; i < pellets; i++) {
      const sdx = i === 0 && pellets === 1 ? 0 : (Math.random() - 0.5) * spreadRad * 2;
      const sdy = i === 0 && pellets === 1 ? 0 : (Math.random() - 0.5) * spreadRad * 2;
      const sdz = i === 0 && pellets === 1 ? 0 : (Math.random() - 0.5) * spreadRad * 2;
      const pLen = Math.hypot(aimDir.x + sdx, aimDir.y + sdy, aimDir.z + sdz) || 1;
      const pDir = {
        x: (aimDir.x + sdx) / pLen,
        y: (aimDir.y + sdy) / pLen,
        z: (aimDir.z + sdz) / pLen,
      };
      const wallHit = raycastArenaWalls(origin, pDir, spec.range);
      const endX = wallHit ? wallHit.point.x : origin.x + pDir.x * spec.range;
      const endY = wallHit ? wallHit.point.y : origin.y + pDir.y * spec.range;
      const endZ = wallHit ? wallHit.point.z : origin.z + pDir.z * spec.range;
      this.spawnBulletTracer(startX, startY, startZ, endX, endY, endZ, spec.id);
      if (wallHit && i === 0) {
        this.spawnParticleBurst(wallHit.point.x, wallHit.point.y, wallHit.point.z, 0xfde68a, 3);
      }
    }

    this.net.sendFire(spec.id, origin, aimDir);

    if (result.autoReloadTriggered) {
      this.setScoped(false, true);
      this.audio.playReload(false);
    }
    this.hudDirty = true;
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
    if (e.code === 'KeyT' && !e.repeat) this.cycleSkin();
    if (e.code === 'KeyV' && !e.repeat) this.toggleScope();
    if (e.code === 'KeyR') this.triggerReload();
    if (e.code === 'KeyF' && !e.repeat) {
      this.fireLocalWeapon();
    }

    this.keys.add(e.code);
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
    if (e.code === 'Space' && this.vy > 2.5) {
      this.vy *= 0.52;
    }
  };

  private onContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private onMouseDown = (e: MouseEvent): void => {
    if (this.phase !== 'playing') return;
    if (e.target !== this.renderer.domElement) return;

    // Right-click enters ADS Scope Zoom
    if (e.button === 2) {
      e.preventDefault();
      this.scopeHeld = true;
      this.setScoped(true, false);
      return;
    }

    if (e.button !== 0) return;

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

  private onMouseUp = (e: MouseEvent): void => {
    if (e.button === 2 && this.scopeHeld) {
      this.scopeHeld = false;
      this.setScoped(false, false);
      return;
    }
    this.fireHeld = false;
    this.draggingLook = false;
  };

  private onMouseMove = (e: MouseEvent): void => {
    if (this.phase !== 'playing') return;
    const zoomSensScale = Math.max(0.28, this.camera.fov / 74);
    if (this.pointerLocked) {
      const sens = 0.0022 * zoomSensScale;
      this.yaw -= e.movementX * sens;
      this.pitch = Math.max(-1.25, Math.min(1.25, this.pitch - e.movementY * sens));
    } else if (this.draggingLook) {
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.yaw -= dx * 0.0045 * zoomSensScale;
      this.pitch = Math.max(-1.25, Math.min(1.25, this.pitch - dy * 0.0045 * zoomSensScale));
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
    this.renderer.domElement.style.cursor =
      this.phase === 'playing' ? (this.pointerLocked ? 'none' : 'crosshair') : 'default';
    this.emitHud(true);
  };

  private onWindowBlur = (): void => {
    this.keys.clear();
    this.fireHeld = false;
    this.draggingLook = false;
    this.setScoped(false, true);
  };

  private onVisibilityChange = (): void => {
    this.pageHidden = document.hidden;
    if (this.pageHidden) {
      this.keys.clear();
      this.fireHeld = false;
      this.setScoped(false, true);
    } else {
      this.lastTimeMs = performance.now();
    }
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
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    this.renderer.domElement.addEventListener('mousedown', this.onMouseDown);
    this.renderer.domElement.addEventListener('contextmenu', this.onContextMenu);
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
    const rawMs = now - this.lastTimeMs;
    this.lastTimeMs = now;

    // Skip GPU rendering completely when browser tab is backgrounded
    if (this.pageHidden) {
      this.frameId = window.setTimeout(() => this.tick(), 250);
      return;
    }

    const dt = Math.min(Math.max(rawMs / 1000, 0.001), 0.05);

    // Auto-adaptive FPS governor + continuous Dynamic Resolution Scaling on real GPUs
    if (!this.isSoftwareGl && this.phase === 'playing') {
      const clampedMs = Math.min(120, Math.max(4, rawMs));
      this.avgFrameMs = this.avgFrameMs * 0.9 + clampedMs * 0.1;

      if (this.qualityPreset === 'auto') {
        if (this.avgFrameMs > 24) {
          this.sustainedSlowSec += dt;
          const nextTier = evaluateAdaptiveStep(this.activeQuality.tier, this.avgFrameMs, this.sustainedSlowSec);
          if (nextTier !== this.activeQuality.tier) {
            this.sustainedSlowSec = 0;
            this.applyQualityTier(nextTier);
          }
        } else {
          this.sustainedSlowSec = Math.max(0, this.sustainedSlowSec - dt * 0.5);
        }
      }

      // Dynamic Resolution Scaling: smoothly trims canvas scale down to 0.55x on slow GPUs to lock 60 FPS
      this.drsTimer += dt;
      if (this.drsTimer >= 1.1) {
        this.drsTimer = 0;
        const nextScale = evaluateDynamicResolution(
          this.dynamicRenderScale,
          this.avgFrameMs,
          this.activeQuality.minDynamicScale,
          this.activeQuality.renderScale,
        );
        if (Math.abs(nextScale - this.dynamicRenderScale) >= 0.02) {
          this.dynamicRenderScale = nextScale;
          const effDpr = computeEffectivePixelRatio(
            window.devicePixelRatio,
            this.activeQuality,
            false,
            this.dynamicRenderScale,
          );
          this.renderer.setPixelRatio(effDpr);
        }
      }
    }

    this.elapsedWorld += dt;
    this.animateArenaProps(dt);

    if (this.phase === 'title') {
      this.updateTitleTour(dt);
    } else if (this.phase === 'playing') {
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

    // Batched HUD sync: urgent combat changes flush at max ~16Hz (60ms), idle updates at hudIntervalMs
    const hudDue =
      (this.hudDirty && now - this.lastHudEmitAt >= 60) ||
      now - this.lastHudEmitAt >= this.activeQuality.hudIntervalMs;
    if (hudDue) {
      this.hudDirty = false;
      this.emitHud(true);
    }

    this.scheduleNextFrame();
  }

  private animateArenaProps(dt: number): void {
    if (this.world.spireRings[0]) this.world.spireRings[0].rotation.y += dt * 0.55;
    if (this.world.spireRings[1]) {
      this.world.spireRings[1].rotation.z -= dt * 0.8;
      this.world.spireRings[1].rotation.y += dt * 0.4;
    }
    if (this.world.spireRings[2]) this.world.spireRings[2].rotation.y -= dt * 0.65;

    for (let i = 0; i < this.world.launchPadRings.length; i++) {
      const ring = this.world.launchPadRings[i];
      const phase = (this.elapsedWorld * 1.4 + i * 0.25) % 1;
      ring.position.y = 0.28 + phase * 1.05;
      const s = 1 - phase * 0.28;
      ring.scale.set(s, s, 1);
    }

    let idx = 0;
    for (const item of this.world.pickupMeshes.values()) {
      item.orb.rotation.y += dt * 1.8;
      item.orb.position.y = item.baseY + Math.sin(this.elapsedWorld * 2.6 + idx) * 0.16;
      idx++;
    }
  }

  private updateTitleTour(dt: number): void {
    this.elapsedTitle += dt;
    const angle = 0.55 + this.elapsedTitle * 0.14;
    const radius = 31;
    const camX = Math.cos(angle) * radius;
    const camZ = Math.sin(angle) * radius;
    const camY = 12.5 + Math.sin(this.elapsedTitle * 0.35) * 1.8;

    this.camera.position.set(camX, camY, camZ);
    const lookX = -Math.sin(angle) * 6.5;
    const lookZ = Math.cos(angle) * 6.5;
    this.camera.lookAt(lookX, 6.2, lookZ);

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
    const weaponRes = stepWeaponState(this.weapons, dt);
    if (weaponRes.reloadCompleted) {
      this.audio.playReload(true);
      this.emitHud(true);
    }

    if (this.fireHeld && this.alive && WEAPONS[this.weapons.active].auto) {
      this.fireLocalWeapon();
    }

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

    const turnSpeed = 2.1;
    if (this.keys.has('KeyQ')) this.yaw += turnSpeed * dt;
    if (this.keys.has('KeyE')) this.yaw -= turnSpeed * dt;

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

    const pad = checkLaunchPad(this.px, this.py, this.pz);
    if (pad && this.vy <= 1.5) {
      this.vy = pad.boostY;
      this.vx += pad.boostX;
      this.vz += pad.boostZ;
      this.grounded = false;
      this.fovTarget = 84;
      this.audio.playJump(true);
      this.spawnParticleBurst(pad.x, pad.y + 0.4, pad.z, 0x38bdf8, 10);
    } else {
      this.fovTarget = sprinting ? 79 : 74;
    }

    const movedDist = Math.hypot(this.px - prevX, this.pz - prevZ);
    if (this.grounded && movedDist > 0.002) {
      this.walkDist += movedDist;
      this.stepAccum += movedDist;
      if (this.stepAccum >= 2.35) {
        this.stepAccum = 0;
        this.audio.playFootstep();
      }
    }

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
    const scopeFov =
      this.weapons.active === 'rail' ? 24 : this.weapons.active === 'pulse' ? 44 : 56;
    const desiredFov = this.scoped && this.alive && this.phase === 'playing' ? scopeFov : this.fovTarget;
    const nextFov = THREE.MathUtils.damp(this.camera.fov, desiredFov, 11, dt);
    if (Math.abs(nextFov - this.camera.fov) > 0.04) {
      this.camera.fov = nextFov;
      this.camera.updateProjectionMatrix();
    }

    this.adsBlend = THREE.MathUtils.damp(this.adsBlend, this.scoped ? 1 : 0, 14, dt);
    const swayScale = 1 - this.adsBlend * 0.78;
    const shakeAmp = this.cameraTrauma * this.cameraTrauma * 0.04 * (this.scoped ? 0.45 : 1);
    const shakeYaw = shakeAmp > 0.0005 ? (Math.random() - 0.5) * shakeAmp : 0;
    const shakePitch = shakeAmp > 0.0005 ? (Math.random() - 0.5) * shakeAmp : 0;
    const bobY = this.grounded ? Math.sin(this.walkDist * 2.6) * 0.055 * swayScale : 0;

    if (this.alive) {
      this.camera.position.set(this.px, this.py + PLAYER_EYE_HEIGHT + bobY, this.pz);
      _euler.set(this.pitch + shakePitch + this.recoilAmount * 0.35, this.yaw + shakeYaw, 0, 'YXZ');
      this.camera.quaternion.setFromEuler(_euler);
    } else {
      this.camera.position.set(this.px, this.py + 5.2, this.pz + 4.5);
      this.camera.lookAt(this.px, this.py + 1.0, this.pz);
    }

    const fullOpticOverlay =
      this.scoped && (this.weapons.active === 'pulse' || this.weapons.active === 'rail') && this.adsBlend > 0.55;
    this.viewmodels.root.visible = this.alive && this.phase === 'playing' && !fullOpticOverlay;
    const swayX = Math.cos(this.walkDist * 1.3) * 0.018 * swayScale;
    const swayY = Math.abs(Math.sin(this.walkDist * 1.3)) * -0.016 * swayScale;
    const reloadDip = this.weapons.reloading
      ? Math.sin((this.weapons.reloadProgress / Math.max(0.1, this.weapons.reloadDuration)) * Math.PI) * 0.16
      : 0;

    const hipX = 0.27;
    const hipY = -0.23;
    const hipZ = -0.44;
    const adsX = 0.0;
    const adsY = this.weapons.active === 'scatter' ? -0.175 : -0.14;
    const adsZ = this.weapons.active === 'scatter' ? -0.35 : -0.32;

    this.viewmodels.root.position.set(
      THREE.MathUtils.lerp(hipX, adsX, this.adsBlend) + swayX,
      THREE.MathUtils.lerp(hipY, adsY, this.adsBlend) + swayY - reloadDip,
      THREE.MathUtils.lerp(hipZ, adsZ, this.adsBlend) + this.recoilAmount * 0.45,
    );
    this.viewmodels.root.rotation.set(
      this.recoilAmount * 0.85 - reloadDip * 2.2,
      0,
      -reloadDip * 1.4,
    );
    this.viewmodels.updateAnimation(this.elapsedWorld, dt, this.recoilAmount);

    const flashActive = this.muzzleFlashTimer > 0 && !fullOpticOverlay;
    this.viewmodels.muzzleFlash.visible = flashActive;
    if (flashActive) {
      this.viewmodels.muzzleFlash.rotation.z += dt * 42;
      const fs = 0.85 + Math.random() * 0.45;
      this.viewmodels.muzzleFlash.scale.set(fs, fs, fs);
      this.viewmodels.muzzleLight.intensity = this.activeQuality.dynamicMuzzleLight ? 2.6 : 0;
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

      let yawDiff = vis.targetYaw - vis.curYaw;
      while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
      while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
      vis.curYaw += yawDiff * smooth;

      vis.rig.group.position.set(vis.curX, vis.curY, vis.curZ);
      vis.rig.group.rotation.y = vis.curYaw;

      if (!vis.alive) {
        vis.rig.koAnim = Math.min(1, vis.rig.koAnim + dt * 2.8);
        vis.rig.bodyGroup.rotation.x = -vis.rig.koAnim * (Math.PI / 2);
        const s = Math.max(0.01, 1 - vis.rig.koAnim * 0.9);
        vis.rig.bodyGroup.scale.set(s, s, s);
        vis.rig.group.visible = vis.rig.koAnim < 0.98;
      } else {
        vis.rig.group.visible = true;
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

      if (vis.rig.flashTimer > 0) {
        vis.rig.flashTimer = Math.max(0, vis.rig.flashTimer - dt);
        vis.rig.armorMat.emissive.setHex(vis.rig.flashTimer > 0 ? 0xffffff : 0x000000);
        vis.rig.armorMat.emissiveIntensity = vis.rig.flashTimer > 0 ? 0.95 : 0;
      }
    }
  }

  private updateParticlesAndTracers(dt: number): void {
    let anyParticleActive = false;
    for (let i = 0; i < this.particleCapacity; i++) {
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

    let anyTracerActive = false;
    for (let i = 0; i < this.tracerCapacity; i++) {
      const t = this.tracers[i];
      if (!t.active) continue;
      t.traveled += t.speed * dt;
      const tailDist = t.traveled - t.bulletLen;
      if (tailDist >= t.totalDist) {
        t.active = false;
        _mat4.makeScale(0, 0, 0);
        this.tracerInst.setMatrixAt(i, _mat4);
        anyTracerActive = true;
        continue;
      }
      anyTracerActive = true;
      const clampedTail = Math.max(0, tailDist);
      const clampedHead = Math.min(t.totalDist, t.traveled);
      const segLen = Math.max(0.12, clampedHead - clampedTail);
      const midDist = (clampedTail + clampedHead) * 0.5;
      _vA.set(
        t.startX + t.dirX * midDist,
        t.startY + t.dirY * midDist,
        t.startZ + t.dirZ * midDist,
      );
      _quat.set(t.qx, t.qy, t.qz, t.qw);
      _scaleVec.set(t.radiusScale, segLen, t.radiusScale);
      _mat4.compose(_vA, _quat, _scaleVec);
      this.tracerInst.setMatrixAt(i, _mat4);
    }
    if (anyTracerActive) {
      this.tracerInst.instanceMatrix.needsUpdate = true;
    }
  }

  private emitHud(force: boolean): void {
    const now = performance.now();
    if (!force && now - this.lastHudEmitAt < this.activeQuality.hudIntervalMs) return;
    this.lastHudEmitAt = now;

    const spec = WEAPONS[this.weapons.active];
    const combatants: CombatantSnapshot[] = this.latestState?.combatants ?? [];
    const standings = combatants
      .map((c) => ({
        id: c.id,
        name: c.name,
        team: c.team,
        isBot: c.isBot,
        alive: c.alive,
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

    const resolvedMode = this.latestState?.mode ?? this.mode;
    const speedHoriz = Math.hypot(this.vx, this.vz);
    const moveBloom = Math.min(0.45, speedHoriz * 0.032) + (this.grounded ? 0 : 0.25);
    const rawSpread = Math.min(1, this.recoilAmount * 3.4 + moveBloom);
    const crosshairSpread = this.scoped ? rawSpread * 0.25 : rawSpread;
    const scopeZoom = !this.scoped
      ? 1
      : this.weapons.active === 'rail'
        ? 4
        : this.weapons.active === 'pulse'
          ? 2
          : 1.4;

    this.onHudUpdate({
      phase: this.phase,
      connectionStatus: this.connectionStatus,
      roomId: this.roomId,
      mode: resolvedMode,
      humanCount: this.latestState?.humanCount ?? 1,
      maxPlayers: this.latestState?.maxPlayers ?? (resolvedMode === 'teams' ? 8 : 30),
      totalCombatants: combatants.length || (resolvedMode === 'teams' ? 8 : 8),
      matchTimeRemaining:
        this.latestState?.matchTimeRemaining ?? (resolvedMode === 'teams' ? 480 : this.matchDurationSec),
      matchTargetTags: this.latestState?.matchTargetTags ?? (resolvedMode === 'teams' ? 60 : 0),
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
      scoped: this.scoped,
      scopeZoom,
      crosshairSpread,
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
      qualityPreset: this.qualityPreset,
      activeQualityTier: this.activeQuality.tier,
      weaponSkin: this.weaponSkin,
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
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    this.renderer.domElement.removeEventListener('mousedown', this.onMouseDown);
    this.renderer.domElement.removeEventListener('contextmenu', this.onContextMenu);
    this.renderer.domElement.removeEventListener('wheel', this.onWheel);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLost);

    this.clearRemotes();
    for (const d of this.titleDemoRigs) {
      d.rig.dispose();
    }
    this.particleInst.geometry.dispose();
    (this.particleInst.material as THREE.Material).dispose();
    this.tracerInst.geometry.dispose();
    (this.tracerInst.material as THREE.Material).dispose();
    this.viewmodels.dispose();
    this.world.dispose();
    this.textures.dispose();
    this.envMapTexture?.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
