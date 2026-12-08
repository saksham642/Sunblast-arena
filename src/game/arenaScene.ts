import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  ARENA_BOXES,
  ARENA_HALF_SIZE,
  ARENA_RAMPS,
  LAUNCH_PADS,
  PICKUP_SPOTS,
} from './shared/arenaMap';
import type { QualityConfig } from './shared/qualitySettings';
import type { ArenaTextureSet } from './textures';

export interface ArenaWorldHandles {
  spireRings: THREE.Object3D[];
  launchPadRings: THREE.Object3D[];
  pickupMeshes: Map<string, { group: THREE.Group; orb: THREE.Mesh; baseY: number }>;
  sunLight: THREE.DirectionalLight;
  applyQuality: (config: QualityConfig, isSoftwareGl: boolean) => void;
  dispose: () => void;
}

type MaterialBucketKey = 'sandstone' | 'slate' | 'darkTrim' | 'sunAccent' | 'reefAccent' | 'brass' | 'floodLight';

function pushTransformedGeo(
  buckets: Record<MaterialBucketKey, THREE.BufferGeometry[]>,
  key: MaterialBucketKey,
  geo: THREE.BufferGeometry,
  posX: number,
  posY: number,
  posZ: number,
  rotX = 0,
  rotY = 0,
  rotZ = 0,
): void {
  const nonIndexed = geo.index ? geo.toNonIndexed() : geo.clone();
  const mat = new THREE.Matrix4();
  const euler = new THREE.Euler(rotX, rotY, rotZ, 'XYZ');
  const quat = new THREE.Quaternion().setFromEuler(euler);
  mat.compose(new THREE.Vector3(posX, posY, posZ), quat, new THREE.Vector3(1, 1, 1));
  nonIndexed.applyMatrix4(mat);

  // Ensure consistent attribute layout (position, normal, uv) for safe merging
  if (!nonIndexed.getAttribute('normal')) {
    nonIndexed.computeVertexNormals();
  }
  const posCount = nonIndexed.getAttribute('position').count;
  if (!nonIndexed.getAttribute('uv')) {
    nonIndexed.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(posCount * 2), 2));
  }
  for (const attrName of Object.keys(nonIndexed.attributes)) {
    if (attrName !== 'position' && attrName !== 'normal' && attrName !== 'uv') {
      nonIndexed.deleteAttribute(attrName);
    }
  }

  buckets[key].push(nonIndexed);
  geo.dispose();
}

function createLightweightSkyDome(): { mesh: THREE.Mesh; texture: THREE.CanvasTexture } {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  // Rich Mediterranean azure zenith fading smoothly to sunlit warm horizon
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, '#2a72b5');
  grad.addColorStop(0.28, '#4e9bd4');
  grad.addColorStop(0.46, '#8ac6e8');
  grad.addColorStop(0.52, '#cde3ee');
  grad.addColorStop(0.58, '#c5dceb');
  grad.addColorStop(1.0, '#7ba9c4');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 256);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;

  const geo = new THREE.SphereGeometry(440, 16, 12);
  const mat = new THREE.MeshBasicMaterial({
    map: texture,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  return { mesh, texture };
}

/**
 * Constructs the sunlit coastal-canyon Sunblast Arena optimized for low-end laptops & mobile:
 * - Ultra-fast procedural sky dome (replaces expensive Sky.js scattering shader)
 * - Static arena boxes, caps, pilasters, ramps, rails, and pylons merged by material (~160 draw calls -> 7!)
 * - InstancedMesh coastal sandstone canyon cliffs & cypress groves
 * - Runtime quality switching for shadows & bumpMaps
 */
export function buildArenaWorld(
  scene: THREE.Scene,
  textures: ArenaTextureSet,
  initialQuality: QualityConfig,
  isSoftwareGl: boolean,
): ArenaWorldHandles {
  const disposables: Array<{ dispose: () => void }> = [];

  // 1. Ultra-Fast Procedural Coastal Sky Dome + Horizon-Matched Fog
  const skyDome = createLightweightSkyDome();
  scene.add(skyDome.mesh);
  disposables.push(skyDome.texture, skyDome.mesh.geometry, skyDome.mesh.material as THREE.Material);

  // Subtle glowing sun disc in sky (zero fragment shader cost!)
  const sunDiscMat = new THREE.MeshBasicMaterial({ color: 0xfff8dc, fog: false });
  const sunDisc = new THREE.Mesh(new THREE.CircleGeometry(18, 16), sunDiscMat);
  sunDisc.position.set(165, 130, -210);
  sunDisc.lookAt(0, 0, 0);
  scene.add(sunDisc);
  disposables.push(sunDisc.geometry, sunDiscMat);

  const horizonColor = new THREE.Color(0xaed2e8);
  scene.background = horizonColor;
  scene.fog = new THREE.FogExp2(0xaed2e8, 0.0046);

  // 2. Warm/Cool 3-Point Outdoor Lighting Rig (1 directional key light)
  const hemiLight = new THREE.HemisphereLight(0x88ccf2, 0xad8158, 0.86);
  hemiLight.position.set(0, 60, 0);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xffe8c2, 1.52);
  sunLight.position.set(50, 62, -48);
  sunLight.castShadow = !isSoftwareGl && initialQuality.shadows;
  sunLight.shadow.mapSize.set(initialQuality.shadowMapSize, initialQuality.shadowMapSize);
  sunLight.shadow.camera.near = 10;
  sunLight.shadow.camera.far = 165;
  const d = 44;
  sunLight.shadow.camera.left = -d;
  sunLight.shadow.camera.right = d;
  sunLight.shadow.camera.top = d;
  sunLight.shadow.camera.bottom = -d;
  sunLight.shadow.bias = -0.0005;
  sunLight.shadow.normalBias = 0.02;
  scene.add(sunLight);

  // 3. Shared PBR Materials
  const courtMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.courtColor,
    bumpMap: initialQuality.bumpMaps ? textures.courtBump : null,
    bumpScale: 0.04,
    roughness: 0.84,
    metalness: 0.04,
  });

  const sandstoneMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.sandstoneColor,
    bumpMap: initialQuality.bumpMaps ? textures.sandstoneBump : null,
    bumpScale: 0.08,
    roughness: 0.84,
    metalness: 0.03,
  });

  const cliffMat = new THREE.MeshStandardMaterial({
    color: 0xc98b5b,
    bumpMap: initialQuality.bumpMaps ? textures.sandstoneBump : null,
    bumpScale: 0.12,
    roughness: 0.9,
    metalness: 0.02,
  });

  const slateMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.metalTrimColor,
    roughness: 0.45,
    metalness: 0.48,
  });

  const sunAccentMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.35,
    metalness: 0.3,
  });

  const reefAccentMat = new THREE.MeshStandardMaterial({
    color: 0x06b6d4,
    roughness: 0.35,
    metalness: 0.3,
  });

  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xe6b450,
    roughness: 0.28,
    metalness: 0.78,
  });

  const darkTrimMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.42,
    metalness: 0.52,
  });

  const floodLightMat = new THREE.MeshBasicMaterial({ color: 0xfff8ea });

  const matMap: Record<MaterialBucketKey, THREE.Material> = {
    sandstone: sandstoneMat,
    slate: slateMat,
    darkTrim: darkTrimMat,
    sunAccent: sunAccentMat,
    reefAccent: reefAccentMat,
    brass: brassMat,
    floodLight: floodLightMat,
  };
  disposables.push(
    courtMat,
    sandstoneMat,
    cliffMat,
    slateMat,
    sunAccentMat,
    reefAccentMat,
    brassMat,
    darkTrimMat,
    floodLightMat,
  );

  // 4. Playable Arena Floor + Extended Coastal Mesa Terrain & Ocean Horizon
  const playableFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(ARENA_HALF_SIZE * 2, ARENA_HALF_SIZE * 2),
    courtMat,
  );
  playableFloor.rotation.x = -Math.PI / 2;
  playableFloor.receiveShadow = !isSoftwareGl && initialQuality.shadows;
  scene.add(playableFloor);
  disposables.push(playableFloor.geometry);

  buildCourtMarkings(scene, disposables);

  const outerApron = new THREE.Mesh(
    new THREE.RingGeometry(ARENA_HALF_SIZE * 1.15, 165, 28),
    cliffMat,
  );
  outerApron.rotation.x = -Math.PI / 2;
  outerApron.position.y = -0.35;
  scene.add(outerApron);
  disposables.push(outerApron.geometry);

  const oceanMat = new THREE.MeshStandardMaterial({
    color: 0x1e9ab5,
    roughness: 0.22,
    metalness: 0.2,
  });
  const oceanPlane = new THREE.Mesh(new THREE.CircleGeometry(430, 32), oceanMat);
  oceanPlane.rotation.x = -Math.PI / 2;
  oceanPlane.position.y = -2.4;
  scene.add(oceanPlane);
  disposables.push(oceanPlane.geometry, oceanMat);

  // 5. Collect ALL static architectural geometry into material buckets for merging
  const buckets: Record<MaterialBucketKey, THREE.BufferGeometry[]> = {
    sandstone: [],
    slate: [],
    darkTrim: [],
    sunAccent: [],
    reefAccent: [],
    brass: [],
    floodLight: [],
  };

  // Arena Boxes, Caps, Corner Pilasters, Team Stripes
  for (const box of ARENA_BOXES) {
    const w = box.maxX - box.minX;
    const h = box.maxY - box.minY;
    const d = box.maxZ - box.minZ;
    const cx = (box.minX + box.maxX) * 0.5;
    const cy = (box.minY + box.maxY) * 0.5;
    const cz = (box.minZ + box.maxZ) * 0.5;

    const baseKey: MaterialBucketKey =
      box.theme === 'slate' ? 'slate' : box.theme === 'accent' ? 'darkTrim' : 'sandstone';
    pushTransformedGeo(buckets, baseKey, new THREE.BoxGeometry(w, h, d), cx, cy, cz);

    const capH = 0.18;
    const capKey: MaterialBucketKey =
      box.theme === 'sun'
        ? 'sunAccent'
        : box.theme === 'reef'
          ? 'reefAccent'
          : box.theme === 'accent'
            ? 'brass'
            : 'darkTrim';
    pushTransformedGeo(
      buckets,
      capKey,
      new THREE.BoxGeometry(w + 0.14, capH, d + 0.14),
      cx,
      box.maxY - capH * 0.45,
      cz,
    );

    if (w >= 4 && d >= 4) {
      const offsets: Array<[number, number]> = [
        [box.minX + 0.18, box.minZ + 0.18],
        [box.maxX - 0.18, box.minZ + 0.18],
        [box.minX + 0.18, box.maxZ - 0.18],
        [box.maxX - 0.18, box.maxZ - 0.18],
      ];
      for (const [px, pz] of offsets) {
        pushTransformedGeo(buckets, 'darkTrim', new THREE.BoxGeometry(0.42, h + 0.1, 0.42), px, cy, pz);
      }
    }

    if (box.id === 'sun_back_shield' || box.id === 'reef_back_shield') {
      const stripeKey: MaterialBucketKey = box.theme === 'sun' ? 'sunAccent' : 'reefAccent';
      pushTransformedGeo(
        buckets,
        stripeKey,
        new THREE.BoxGeometry(w + 0.08, 0.52, d - 0.6),
        cx,
        box.minY + h * 0.62,
        cz,
      );
    }
  }

  // Arena Ramps + Curb Rails
  for (const r of ARENA_RAMPS) {
    appendRampGeometry(buckets, r);
  }

  // Low perimeter guardrails + 4 outer corner floodlight pylons
  const half = ARENA_HALF_SIZE;
  const railHeight = 1.35;
  const railSegments: Array<[number, number, number, number, MaterialBucketKey]> = [
    [0, -half - 0.35, half * 2 + 1, 0.7, 'darkTrim'],
    [0, half + 0.35, half * 2 + 1, 0.7, 'darkTrim'],
    [-half - 0.35, 0, 0.7, half * 2 + 1, 'sunAccent'],
    [half + 0.35, 0, 0.7, half * 2 + 1, 'reefAccent'],
  ];
  for (const [x, z, w, d, topKey] of railSegments) {
    pushTransformedGeo(buckets, 'darkTrim', new THREE.BoxGeometry(w, railHeight, d), x, railHeight * 0.5, z);
    pushTransformedGeo(buckets, topKey, new THREE.BoxGeometry(w + 0.08, 0.18, d + 0.08), x, railHeight + 0.08, z);
  }

  const corners: Array<[number, number, MaterialBucketKey]> = [
    [-half - 1.5, -half - 1.5, 'sunAccent'],
    [-half - 1.5, half + 1.5, 'sunAccent'],
    [half + 1.5, -half - 1.5, 'reefAccent'],
    [half + 1.5, half + 1.5, 'reefAccent'],
  ];
  for (const [cx, cz, bannerKey] of corners) {
    pushTransformedGeo(buckets, 'darkTrim', new THREE.CylinderGeometry(0.35, 0.65, 19, 7), cx, 9.5, cz);
    const angle = Math.atan2(-cx, -cz);
    pushTransformedGeo(buckets, 'floodLight', new THREE.BoxGeometry(3.2, 0.85, 0.6), cx, 18.6, cz, 0, angle, 0);
    pushTransformedGeo(
      buckets,
      bannerKey,
      new THREE.BoxGeometry(0.18, 5.2, 1.4),
      cx + (cx > 0 ? -0.8 : 0.8),
      12,
      cz,
    );
  }

  // Static parts of Central Solar Spire Monument (column + 4 brass ribs + finial)
  pushTransformedGeo(buckets, 'darkTrim', new THREE.CylinderGeometry(0.75, 1.55, 9.5, 8), 0, 5.2 + 4.75, 0);
  for (let i = 0; i < 4; i++) {
    const angle = (i * Math.PI) / 2 + Math.PI / 4;
    pushTransformedGeo(
      buckets,
      'brass',
      new THREE.BoxGeometry(0.32, 8.8, 0.7),
      Math.cos(angle) * 1.15,
      5.2 + 4.2,
      Math.sin(angle) * 1.15,
      0,
      -angle,
      0,
    );
  }
  pushTransformedGeo(buckets, 'sunAccent', new THREE.ConeGeometry(0.45, 2.8, 6), 0, 5.2 + 15.2, 0);

  // Launch pad base plates & pickup pedestals merged into darkTrim
  for (const pad of LAUNCH_PADS) {
    pushTransformedGeo(
      buckets,
      'darkTrim',
      new THREE.CylinderGeometry(pad.radius, pad.radius + 0.25, 0.22, 14),
      pad.x,
      pad.y + 0.09,
      pad.z,
    );
  }
  for (const spot of PICKUP_SPOTS) {
    pushTransformedGeo(
      buckets,
      'darkTrim',
      new THREE.CylinderGeometry(0.55, 0.68, 0.16, 10),
      spot.x,
      spot.y + 0.08,
      spot.z,
    );
  }

  // Merge each bucket into ONE draw call!
  const shadowReceivingStaticMeshes: THREE.Mesh[] = [playableFloor];
  for (const key of Object.keys(buckets) as MaterialBucketKey[]) {
    const geos = buckets[key];
    if (geos.length === 0) continue;
    const merged = mergeGeometries(geos, false);
    for (const g of geos) g.dispose();
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, matMap[key]);
    const allowShadow = !isSoftwareGl && initialQuality.shadows && key !== 'floodLight';
    mesh.castShadow = allowShadow;
    mesh.receiveShadow = allowShadow;
    scene.add(mesh);
    if (key !== 'floodLight') shadowReceivingStaticMeshes.push(mesh);
    disposables.push(merged);
  }

  // 6. Animated Crown of Central Solar Spire (only 3 dynamic meshes)
  const coreOrbMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xf59e0b,
    emissiveIntensity: 1.35,
    roughness: 0.15,
    metalness: 0.2,
  });
  const coreOrb = new THREE.Mesh(new THREE.IcosahedronGeometry(1.35, 1), coreOrbMat);
  coreOrb.position.set(0, 5.2 + 11.4, 0);
  scene.add(coreOrb);

  const outerRing = new THREE.Mesh(new THREE.TorusGeometry(2.55, 0.18, 8, 24), brassMat);
  outerRing.position.set(0, 5.2 + 11.4, 0);
  scene.add(outerRing);

  const innerRing = new THREE.Mesh(new THREE.TorusGeometry(1.9, 0.13, 8, 20), reefAccentMat);
  innerRing.position.set(0, 5.2 + 11.4, 0);
  innerRing.rotation.x = Math.PI / 3;
  scene.add(innerRing);
  disposables.push(coreOrb.geometry, coreOrbMat, outerRing.geometry, innerRing.geometry);
  const spireRings: THREE.Object3D[] = [outerRing, innerRing, coreOrb];

  // 7. Launch Pad glowing discs & animated rings (shared geometry + material)
  const launchPadRings: THREE.Object3D[] = [];
  const padGlowMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  const padRingMat = new THREE.MeshBasicMaterial({ color: 0xe0f2fe });
  const padDiscGeo = new THREE.CylinderGeometry(1.55, 1.55, 0.25, 14);
  const padRingGeo = new THREE.TorusGeometry(1.45, 0.08, 6, 18);
  disposables.push(padGlowMat, padRingMat, padDiscGeo, padRingGeo);

  for (const pad of LAUNCH_PADS) {
    const disc = new THREE.Mesh(padDiscGeo, padGlowMat);
    disc.position.set(pad.x, pad.y + 0.1, pad.z);
    scene.add(disc);

    const floatRing = new THREE.Mesh(padRingGeo, padRingMat);
    floatRing.rotation.x = Math.PI / 2;
    floatRing.position.set(pad.x, pad.y + 0.55, pad.z);
    scene.add(floatRing);
    launchPadRings.push(floatRing);
  }

  // 8. Pickups (shared geometries & contact shadow material)
  const pickupMeshes = new Map<string, { group: THREE.Group; orb: THREE.Mesh; baseY: number }>();
  const shadowGeo = new THREE.CircleGeometry(0.75, 12);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: textures.contactShadow,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
  });
  const orbGeos = {
    health: new THREE.OctahedronGeometry(0.42, 0),
    shield: new THREE.DodecahedronGeometry(0.4, 0),
    overcharge: new THREE.IcosahedronGeometry(0.44, 0),
  };
  const orbMats = {
    health: new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x22c55e, emissiveIntensity: 0.85, roughness: 0.2 }),
    shield: new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x38bdf8, emissiveIntensity: 0.85, roughness: 0.2 }),
    overcharge: new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xfacc15, emissiveIntensity: 0.85, roughness: 0.2 }),
  };
  disposables.push(
    shadowGeo,
    shadowMat,
    orbGeos.health,
    orbGeos.shield,
    orbGeos.overcharge,
    orbMats.health,
    orbMats.shield,
    orbMats.overcharge,
  );

  for (const spot of PICKUP_SPOTS) {
    const group = new THREE.Group();
    group.position.set(spot.x, spot.y, spot.z);

    const orb = new THREE.Mesh(orbGeos[spot.kind], orbMats[spot.kind]);
    orb.position.y = 1.05;
    group.add(orb);

    const shadow = new THREE.Mesh(shadowGeo, shadowMat);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.025;
    group.add(shadow);

    scene.add(group);
    pickupMeshes.set(spot.id, { group, orb, baseY: 1.05 });
  }

  // 9. Instanced Outer Sandstone Cliffs & Cypress Groves (only 3 draw calls for 84 props!)
  buildInstancedCanyonScenery(scene, cliffMat, disposables);

  const applyQuality = (config: QualityConfig, softwareGl: boolean) => {
    const enableShadows = !softwareGl && config.shadows;
    sunLight.castShadow = enableShadows;
    for (const m of shadowReceivingStaticMeshes) {
      m.receiveShadow = enableShadows;
      if (m !== playableFloor) m.castShadow = enableShadows;
    }

    const useBump = config.bumpMaps;
    if ((courtMat.bumpMap !== null) !== useBump) {
      courtMat.bumpMap = useBump ? textures.courtBump : null;
      courtMat.needsUpdate = true;
    }
    if ((sandstoneMat.bumpMap !== null) !== useBump) {
      sandstoneMat.bumpMap = useBump ? textures.sandstoneBump : null;
      sandstoneMat.needsUpdate = true;
    }
    if ((cliffMat.bumpMap !== null) !== useBump) {
      cliffMat.bumpMap = useBump ? textures.sandstoneBump : null;
      cliffMat.needsUpdate = true;
    }
  };

  return {
    spireRings,
    launchPadRings,
    pickupMeshes,
    sunLight,
    applyQuality,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}

function buildCourtMarkings(scene: THREE.Scene, disposables: Array<{ dispose: () => void }>): void {
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.55,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const centerRing = new THREE.Mesh(new THREE.RingGeometry(13.2, 13.7, 36), ringMat);
  centerRing.rotation.x = -Math.PI / 2;
  centerRing.position.y = 0.025;
  scene.add(centerRing);

  const sunLineMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.72 });
  const sunLine = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 42), sunLineMat);
  sunLine.rotation.x = -Math.PI / 2;
  sunLine.position.set(-16.5, 0.028, 0);
  scene.add(sunLine);

  const reefLineMat = new THREE.MeshBasicMaterial({ color: 0x06b6d4, transparent: true, opacity: 0.72 });
  const reefLine = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 42), reefLineMat);
  reefLine.rotation.x = -Math.PI / 2;
  reefLine.position.set(16.5, 0.028, 0);
  scene.add(reefLine);

  disposables.push(centerRing.geometry, ringMat, sunLine.geometry, sunLineMat, reefLine.geometry, reefLineMat);
}

function appendRampGeometry(
  buckets: Record<MaterialBucketKey, THREE.BufferGeometry[]>,
  r: { minX: number; maxX: number; minZ: number; maxZ: number; yLow: number; yHigh: number; axis: 'x' | 'z'; highSide: 'min' | 'max' },
): void {
  const w = r.maxX - r.minX;
  const d = r.maxZ - r.minZ;
  const h = r.yHigh - r.yLow;
  const run = r.axis === 'x' ? w : d;
  const width = r.axis === 'x' ? d : w;

  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.lineTo(run, 0);
  if (r.highSide === 'max') {
    shape.lineTo(run, h);
  } else {
    shape.lineTo(0, h);
  }
  shape.closePath();

  const wedgeGeo = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false });
  if (r.axis === 'x') {
    pushTransformedGeo(buckets, 'slate', wedgeGeo, r.minX, r.yLow, r.minZ);
  } else {
    pushTransformedGeo(buckets, 'slate', wedgeGeo, r.maxX, r.yLow, r.minZ, 0, -Math.PI / 2, 0);
  }

  const slopeLen = Math.hypot(run, h);
  const slopeAngle = Math.atan2(h, run);
  const cx = (r.minX + r.maxX) * 0.5;
  const cz = (r.minZ + r.maxZ) * 0.5;
  const cy = (r.yLow + r.yHigh) * 0.5 + 0.1;

  for (const side of [-1, 1]) {
    if (r.axis === 'x') {
      pushTransformedGeo(
        buckets,
        'darkTrim',
        new THREE.BoxGeometry(slopeLen, 0.16, 0.16),
        cx,
        cy,
        cz + side * (d * 0.5 - 0.08),
        0,
        0,
        r.highSide === 'max' ? slopeAngle : -slopeAngle,
      );
    } else {
      pushTransformedGeo(
        buckets,
        'darkTrim',
        new THREE.BoxGeometry(slopeLen, 0.16, 0.16),
        cx + side * (w * 0.5 - 0.08),
        cy,
        cz,
        0,
        Math.PI / 2,
        r.highSide === 'max' ? -slopeAngle : slopeAngle,
      );
    }
  }
}

function buildInstancedCanyonScenery(
  scene: THREE.Scene,
  cliffMat: THREE.Material,
  disposables: Array<{ dispose: () => void }>,
): void {
  const rockGeo = new THREE.DodecahedronGeometry(1, 0);
  const rockCount = 42;
  const rockInst = new THREE.InstancedMesh(rockGeo, cliffMat, rockCount);
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();

  for (let i = 0; i < rockCount; i++) {
    const angle = (i / rockCount) * Math.PI * 2 + (i % 3) * 0.09;
    const dist = i % 3 === 0 ? 52 + (i % 7) * 5 : 44 + (i % 5) * 4;
    const rx = Math.cos(angle) * dist;
    const rz = Math.sin(angle) * dist;
    const isOceanVista = rx > 18 && rz < -18;
    const hScale = isOceanVista ? 3.5 + (i % 3) * 1.4 : 8 + (i % 5) * 4.5;
    const wScale = 6 + (i % 4) * 3.2;

    dummy.position.set(rx, hScale * 0.35 - 1.2, rz);
    dummy.rotation.set((i % 5) * 0.08, angle, (i % 3) * 0.06);
    dummy.scale.set(wScale, hScale, wScale * 0.85);
    dummy.updateMatrix();
    rockInst.setMatrixAt(i, dummy.matrix);

    const shade = 0.88 + ((i * 19) % 24) / 100;
    tint.setRGB(shade, shade * 0.94, shade * 0.88);
    rockInst.setColorAt(i, tint);
  }
  rockInst.instanceMatrix.needsUpdate = true;
  if (rockInst.instanceColor) rockInst.instanceColor.needsUpdate = true;
  rockInst.computeBoundingSphere();
  scene.add(rockInst);

  const treeCount = 34;
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4f3a, roughness: 0.92 });
  const foliageMat = new THREE.MeshStandardMaterial({ color: 0x3b7a57, roughness: 0.78 });
  const trunkGeo = new THREE.CylinderGeometry(0.18, 0.34, 2.8, 6);
  const crownGeo = new THREE.ConeGeometry(1.45, 5.8, 7);
  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
  const crownInst = new THREE.InstancedMesh(crownGeo, foliageMat, treeCount);

  for (let i = 0; i < treeCount; i++) {
    const angle = (i / treeCount) * Math.PI * 2 + 0.14;
    const radius = 38.5 + (i % 4) * 2.8;
    const tx = Math.cos(angle) * radius;
    const tz = Math.sin(angle) * radius;
    const s = 0.85 + ((i * 23) % 30) / 100;

    dummy.position.set(tx, 1.3 * s, tz);
    dummy.rotation.set(0, angle, 0);
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(tx, 4.4 * s, tz);
    dummy.scale.set(s, s * 1.15, s);
    dummy.updateMatrix();
    crownInst.setMatrixAt(i, dummy.matrix);

    tint.setHSL(0.38 + ((i * 7) % 10) * 0.006, 0.42, 0.33 + ((i * 11) % 12) * 0.01);
    crownInst.setColorAt(i, tint);
  }
  trunkInst.instanceMatrix.needsUpdate = true;
  crownInst.instanceMatrix.needsUpdate = true;
  if (crownInst.instanceColor) crownInst.instanceColor.needsUpdate = true;
  trunkInst.computeBoundingSphere();
  crownInst.computeBoundingSphere();
  scene.add(trunkInst, crownInst);

  disposables.push(rockGeo, trunkGeo, crownGeo, trunkMat, foliageMat);
}
