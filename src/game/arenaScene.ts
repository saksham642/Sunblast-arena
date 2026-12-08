import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import {
  ARENA_BOXES,
  ARENA_HALF_SIZE,
  ARENA_RAMPS,
  LAUNCH_PADS,
  PICKUP_SPOTS,
} from './shared/arenaMap';
import type { ArenaTextureSet } from './textures';

export interface ArenaWorldHandles {
  spireRings: THREE.Object3D[];
  launchPadRings: THREE.Object3D[];
  pickupMeshes: Map<string, { group: THREE.Group; orb: THREE.Mesh; baseY: number }>;
  skySunDir: THREE.Vector3;
}

/**
 * Constructs the sunlit coastal-canyon Sunblast Arena:
 * - Procedural Sky.js + horizon-matched FogExp2
 * - Extended desert mesa apron & coastal turquoise ocean beyond the canyon rim (no floating box-in-void)
 * - Sculpted sandstone cliff formations & InstancedMesh coastal cypress groves
 * - Beveled architectural pavilions, bridges, ramps, cover crates, and iconic Central Solar Spire
 */
export function buildArenaWorld(
  scene: THREE.Scene,
  textures: ArenaTextureSet,
  isSoftwareGl: boolean,
): ArenaWorldHandles {
  // 1. Bright Mediterranean Coastal Sky + Matching Horizon Fog
  const sky = new Sky();
  sky.scale.setScalar(600);
  scene.add(sky);

  const skyUniforms = sky.material.uniforms;
  skyUniforms['turbidity'].value = 2.6;
  skyUniforms['rayleigh'].value = 2.2;
  skyUniforms['mieCoefficient'].value = 0.003;
  skyUniforms['mieDirectionalG'].value = 0.78;

  const skySunDir = new THREE.Vector3();
  const phi = THREE.MathUtils.degToRad(90 - 22); // Crisp Mediterranean afternoon sun elevation
  const theta = THREE.MathUtils.degToRad(142);
  skySunDir.setFromSphericalCoords(1, phi, theta);
  skyUniforms['sunPosition'].value.copy(skySunDir);

  const horizonColor = new THREE.Color(0x9bcce8);
  scene.background = horizonColor;
  scene.fog = new THREE.FogExp2(0x9bcce8, 0.0048);

  // 2. Warm/Cool 3-Point Outdoor Lighting Rig (1 shadow-casting key light)
  const hemiLight = new THREE.HemisphereLight(0x7cc8f0, 0xa87c52, 0.72);
  hemiLight.position.set(0, 60, 0);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xffe8c2, 1.55);
  sunLight.position.set(skySunDir.x * 70, Math.max(42, skySunDir.y * 85), skySunDir.z * 70);
  if (!isSoftwareGl) {
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(1024, 1024);
    sunLight.shadow.camera.near = 10;
    sunLight.shadow.camera.far = 175;
    const d = 46;
    sunLight.shadow.camera.left = -d;
    sunLight.shadow.camera.right = d;
    sunLight.shadow.camera.top = d;
    sunLight.shadow.camera.bottom = -d;
    sunLight.shadow.bias = -0.0005;
    sunLight.shadow.normalBias = 0.02;
  }
  scene.add(sunLight);

  const rimLight = new THREE.DirectionalLight(0x7dd3fc, 0.55);
  rimLight.position.set(-48, 22, -45);
  scene.add(rimLight);

  // 3. Shared PBR Materials
  const courtMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.courtColor,
    bumpMap: textures.courtBump,
    bumpScale: 0.04,
    roughness: 0.82,
    metalness: 0.04,
  });

  const sandstoneMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.sandstoneColor,
    bumpMap: textures.sandstoneBump,
    bumpScale: 0.09,
    roughness: 0.84,
    metalness: 0.03,
  });

  const cliffMat = new THREE.MeshStandardMaterial({
    color: 0xc98b5b,
    bumpMap: textures.sandstoneBump,
    bumpScale: 0.14,
    roughness: 0.9,
    metalness: 0.02,
  });

  const slateMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.metalTrimColor,
    roughness: 0.42,
    metalness: 0.55,
  });

  const sunAccentMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.32,
    metalness: 0.35,
  });

  const reefAccentMat = new THREE.MeshStandardMaterial({
    color: 0x06b6d4,
    roughness: 0.32,
    metalness: 0.35,
  });

  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xe6b450,
    roughness: 0.24,
    metalness: 0.86,
  });

  const darkTrimMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.38,
    metalness: 0.62,
  });

  // 4. Playable Arena Floor + Extended Coastal Mesa Terrain & Ocean Horizon
  const playableFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(ARENA_HALF_SIZE * 2, ARENA_HALF_SIZE * 2),
    courtMat,
  );
  playableFloor.rotation.x = -Math.PI / 2;
  playableFloor.position.y = 0;
  playableFloor.receiveShadow = !isSoftwareGl;
  scene.add(playableFloor);

  // Sport court painted floor markings (offset by +0.025 to avoid Z-fighting)
  buildCourtMarkings(scene);

  // Outer canyon sandstone shelf extending seamlessly beyond the arena perimeter
  const outerApron = new THREE.Mesh(
    new THREE.RingGeometry(ARENA_HALF_SIZE * 1.15, 165, 36),
    cliffMat,
  );
  outerApron.rotation.x = -Math.PI / 2;
  outerApron.position.y = -0.35;
  scene.add(outerApron);

  // Sunlit turquoise coastal ocean stretching to the fog horizon
  const oceanMat = new THREE.MeshStandardMaterial({
    color: 0x1e9ab5,
    roughness: 0.18,
    metalness: 0.28,
  });
  const oceanPlane = new THREE.Mesh(new THREE.CircleGeometry(480, 48), oceanMat);
  oceanPlane.rotation.x = -Math.PI / 2;
  oceanPlane.position.y = -2.4;
  scene.add(oceanPlane);

  // 5. Natural Outdoor Perimeter: Sculpted Canyon Cliffs, Low Sport Barriers & Cypress Groves
  buildNaturalCanyonPerimeter(scene, cliffMat, darkTrimMat, sunAccentMat, reefAccentMat, isSoftwareGl);

  // 6. Arena Architectural Structures (Composite beveled blocks with trim & team accents)
  for (const box of ARENA_BOXES) {
    const w = box.maxX - box.minX;
    const h = box.maxY - box.minY;
    const d = box.maxZ - box.minZ;
    const cx = (box.minX + box.maxX) * 0.5;
    const cy = (box.minY + box.maxY) * 0.5;
    const cz = (box.minZ + box.maxZ) * 0.5;

    const group = new THREE.Group();
    const baseMat =
      box.theme === 'slate'
        ? slateMat
        : box.theme === 'accent'
          ? darkTrimMat
          : sandstoneMat;

    const mainMesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), baseMat);
    mainMesh.position.set(cx, cy, cz);
    mainMesh.castShadow = !isSoftwareGl;
    mainMesh.receiveShadow = !isSoftwareGl;
    group.add(mainMesh);

    // Top architectural cap lip (varied roughness/metalness for crisp silhouette read)
    const capH = 0.18;
    const capMat =
      box.theme === 'sun'
        ? sunAccentMat
        : box.theme === 'reef'
          ? reefAccentMat
          : box.theme === 'accent'
            ? brassMat
            : darkTrimMat;
    const capMesh = new THREE.Mesh(new THREE.BoxGeometry(w + 0.14, capH, d + 0.14), capMat);
    capMesh.position.set(cx, box.maxY - capH * 0.45, cz);
    capMesh.receiveShadow = !isSoftwareGl;
    group.add(capMesh);

    // Corner bevel pilasters on larger pavilions, bridges, and pillars
    if (w >= 4 && d >= 4) {
      const postGeo = new THREE.BoxGeometry(0.42, h + 0.1, 0.42);
      const offsets: Array<[number, number]> = [
        [box.minX + 0.18, box.minZ + 0.18],
        [box.maxX - 0.18, box.minZ + 0.18],
        [box.minX + 0.18, box.maxZ - 0.18],
        [box.maxX - 0.18, box.maxZ - 0.18],
      ];
      for (const [px, pz] of offsets) {
        const post = new THREE.Mesh(postGeo, darkTrimMat);
        post.position.set(px, cy, pz);
        group.add(post);
      }
    }

    // Team banner stripes on Sun/Reef pavilions
    if (box.id === 'sun_back_shield' || box.id === 'reef_back_shield') {
      const stripeMat = box.theme === 'sun' ? sunAccentMat : reefAccentMat;
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, 0.52, d - 0.6), stripeMat);
      stripe.position.set(cx, box.minY + h * 0.62, cz);
      group.add(stripe);
    }

    scene.add(group);
  }

  // 7. Arena Ramps (exact wedge geometry aligned with groundHeightAt)
  for (const r of ARENA_RAMPS) {
    const rampMesh = createRampWedgeMesh(r, slateMat, darkTrimMat);
    rampMesh.receiveShadow = !isSoftwareGl;
    rampMesh.castShadow = !isSoftwareGl;
    scene.add(rampMesh);
  }

  // 8. Iconic Central Solar Spire Landmark (visible from every spawn point!)
  const spireRings = buildSolarSpireMonument(scene, brassMat, darkTrimMat, sunAccentMat, reefAccentMat, isSoftwareGl);

  // 9. Launch Pads (4 glowing upward kinetic boosters)
  const launchPadRings: THREE.Object3D[] = [];
  for (const pad of LAUNCH_PADS) {
    const padGroup = new THREE.Group();
    padGroup.position.set(pad.x, pad.y, pad.z);

    const basePlate = new THREE.Mesh(new THREE.CylinderGeometry(pad.radius, pad.radius + 0.25, 0.22, 18), darkTrimMat);
    basePlate.position.y = 0.09;
    padGroup.add(basePlate);

    const glowDisc = new THREE.Mesh(
      new THREE.CylinderGeometry(pad.radius - 0.35, pad.radius - 0.35, 0.25, 18),
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0ea5e9,
        emissiveIntensity: 1.4,
        roughness: 0.2,
      }),
    );
    glowDisc.position.y = 0.1;
    padGroup.add(glowDisc);

    const floatRing = new THREE.Mesh(
      new THREE.TorusGeometry(pad.radius - 0.45, 0.08, 8, 24),
      new THREE.MeshStandardMaterial({
        color: 0xe0f2fe,
        emissive: 0x38bdf8,
        emissiveIntensity: 1.6,
        roughness: 0.15,
      }),
    );
    floatRing.rotation.x = Math.PI / 2;
    floatRing.position.y = 0.55;
    padGroup.add(floatRing);
    launchPadRings.push(floatRing);

    scene.add(padGroup);
  }

  // 10. Pickups (Med-Orbs, Shield Cells & Overcharge Cores)
  const pickupMeshes = new Map<string, { group: THREE.Group; orb: THREE.Mesh; baseY: number }>();
  const shadowGeo = new THREE.CircleGeometry(0.75, 16);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: textures.contactShadow,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
  });

  for (const spot of PICKUP_SPOTS) {
    const group = new THREE.Group();
    group.position.set(spot.x, spot.y, spot.z);

    const color =
      spot.kind === 'health' ? 0x22c55e : spot.kind === 'shield' ? 0x38bdf8 : 0xfacc15;
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.68, 0.16, 12), darkTrimMat);
    ped.position.y = 0.08;
    group.add(ped);

    const orbGeo =
      spot.kind === 'health'
        ? new THREE.OctahedronGeometry(0.42, 0)
        : spot.kind === 'shield'
          ? new THREE.DodecahedronGeometry(0.4, 0)
          : new THREE.IcosahedronGeometry(0.44, 0);
    const orbMat = new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: 0.9,
      roughness: 0.18,
      metalness: 0.25,
    });
    const orb = new THREE.Mesh(orbGeo, orbMat);
    orb.position.y = 1.05;
    group.add(orb);

    const shadow = new THREE.Mesh(shadowGeo, shadowMat);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.025;
    group.add(shadow);

    scene.add(group);
    pickupMeshes.set(spot.id, { group, orb, baseY: 1.05 });
  }

  return { spireRings, launchPadRings, pickupMeshes, skySunDir };
}

function buildCourtMarkings(scene: THREE.Scene): void {
  // Center ring around Solar Plaza
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.55,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const centerRing = new THREE.Mesh(new THREE.RingGeometry(13.2, 13.7, 48), ringMat);
  centerRing.rotation.x = -Math.PI / 2;
  centerRing.position.y = 0.025;
  scene.add(centerRing);

  // Sun Side (-X) warm amber court zone stripe & Reef Side (+X) cyan zone stripe
  const sunLine = new THREE.Mesh(
    new THREE.PlaneGeometry(0.55, 42),
    new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.72 }),
  );
  sunLine.rotation.x = -Math.PI / 2;
  sunLine.position.set(-16.5, 0.028, 0);
  scene.add(sunLine);

  const reefLine = new THREE.Mesh(
    new THREE.PlaneGeometry(0.55, 42),
    new THREE.MeshBasicMaterial({ color: 0x06b6d4, transparent: true, opacity: 0.72 }),
  );
  reefLine.rotation.x = -Math.PI / 2;
  reefLine.position.set(16.5, 0.028, 0);
  scene.add(reefLine);
}

function buildSolarSpireMonument(
  scene: THREE.Scene,
  brassMat: THREE.Material,
  darkTrimMat: THREE.Material,
  sunAccentMat: THREE.Material,
  reefAccentMat: THREE.Material,
  isSoftwareGl: boolean,
): THREE.Object3D[] {
  const spire = new THREE.Group();
  spire.position.set(0, 5.2, 0); // Sits flush on top of spire_pedestal (maxY = 5.2)

  // Tapered central obelisk core
  const column = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 1.55, 9.5, 8), darkTrimMat);
  column.position.y = 4.75;
  column.castShadow = !isSoftwareGl;
  spire.add(column);

  // 4 sweeping brass buttress ribs
  for (let i = 0; i < 4; i++) {
    const angle = (i * Math.PI) / 2 + Math.PI / 4;
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.32, 8.8, 0.7), brassMat);
    rib.position.set(Math.cos(angle) * 1.15, 4.2, Math.sin(angle) * 1.15);
    rib.rotation.y = -angle;
    spire.add(rib);
  }

  // Radiant Solar Core Orb suspended in the crown
  const coreOrb = new THREE.Mesh(
    new THREE.IcosahedronGeometry(1.35, 1),
    new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.35,
      roughness: 0.15,
      metalness: 0.2,
    }),
  );
  coreOrb.position.y = 11.4;
  spire.add(coreOrb);

  // Two counter-rotating gyroscopic solar rings
  const outerRing = new THREE.Mesh(new THREE.TorusGeometry(2.55, 0.18, 10, 32), brassMat);
  outerRing.position.y = 11.4;
  spire.add(outerRing);

  const innerRing = new THREE.Mesh(new THREE.TorusGeometry(1.9, 0.13, 10, 28), reefAccentMat);
  innerRing.position.y = 11.4;
  innerRing.rotation.x = Math.PI / 3;
  spire.add(innerRing);

  // Glowing crown finial needle
  const finial = new THREE.Mesh(new THREE.ConeGeometry(0.45, 2.8, 6), sunAccentMat);
  finial.position.y = 15.2;
  spire.add(finial);

  scene.add(spire);
  return [outerRing, innerRing, coreOrb];
}

function createRampWedgeMesh(
  r: { minX: number; maxX: number; minZ: number; maxZ: number; yLow: number; yHigh: number; axis: 'x' | 'z'; highSide: 'min' | 'max' },
  mat: THREE.Material,
  trimMat: THREE.Material,
): THREE.Group {
  const group = new THREE.Group();
  const w = r.maxX - r.minX;
  const d = r.maxZ - r.minZ;
  const h = r.yHigh - r.yLow;

  const shape = new THREE.Shape();
  const run = r.axis === 'x' ? w : d;
  const width = r.axis === 'x' ? d : w;

  shape.moveTo(0, 0);
  shape.lineTo(run, 0);
  if (r.highSide === 'max') {
    shape.lineTo(run, h);
  } else {
    shape.lineTo(0, h);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false });
  const mesh = new THREE.Mesh(geo, mat);

  if (r.axis === 'x') {
    // Shape X -> world X, Shape Y -> world Y, Extrude Z -> world Z
    mesh.position.set(r.minX, r.yLow, r.minZ);
  } else {
    // Rotate so shape X runs along +Z, extrude depth runs along +X
    mesh.rotation.y = -Math.PI / 2;
    mesh.position.set(r.maxX, r.yLow, r.minZ);
  }
  group.add(mesh);

  // Subtle side curb rails for readable ramp edges
  const slopeLen = Math.hypot(run, h);
  const slopeAngle = Math.atan2(h, run);
  const railGeo = new THREE.BoxGeometry(slopeLen, 0.16, 0.16);
  for (const side of [-1, 1]) {
    const rail = new THREE.Mesh(railGeo, trimMat);
    const cx = (r.minX + r.maxX) * 0.5;
    const cz = (r.minZ + r.maxZ) * 0.5;
    const cy = (r.yLow + r.yHigh) * 0.5 + 0.1;
    if (r.axis === 'x') {
      rail.position.set(cx, cy, cz + side * (d * 0.5 - 0.08));
      rail.rotation.z = r.highSide === 'max' ? slopeAngle : -slopeAngle;
    } else {
      rail.position.set(cx + side * (w * 0.5 - 0.08), cy, cz);
      rail.rotation.y = Math.PI / 2;
      rail.rotation.z = r.highSide === 'max' ? -slopeAngle : slopeAngle;
    }
    group.add(rail);
  }

  return group;
}

function buildNaturalCanyonPerimeter(
  scene: THREE.Scene,
  cliffMat: THREE.Material,
  darkTrimMat: THREE.Material,
  sunAccentMat: THREE.Material,
  reefAccentMat: THREE.Material,
  isSoftwareGl: boolean,
): void {
  const half = ARENA_HALF_SIZE;

  // Low modern sport-arena perimeter guardrail + glowing stadium pylons (never a boxed room!)
  const railHeight = 1.35;
  const segments: Array<[number, number, number, number, THREE.Material]> = [
    [0, -half - 0.35, half * 2 + 1, 0.7, darkTrimMat],
    [0, half + 0.35, half * 2 + 1, 0.7, darkTrimMat],
    [-half - 0.35, 0, 0.7, half * 2 + 1, sunAccentMat],
    [half + 0.35, 0, 0.7, half * 2 + 1, reefAccentMat],
  ];
  for (const [x, z, w, d, topMat] of segments) {
    const baseWall = new THREE.Mesh(new THREE.BoxGeometry(w, railHeight, d), darkTrimMat);
    baseWall.position.set(x, railHeight * 0.5, z);
    baseWall.receiveShadow = !isSoftwareGl;
    scene.add(baseWall);

    const topStrip = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, 0.18, d + 0.08), topMat);
    topStrip.position.set(x, railHeight + 0.08, z);
    scene.add(topStrip);
  }

  // 4 Tall Stadium Floodlight / Pennant Pylons at the four outer corners
  const corners: Array<[number, number, THREE.Material]> = [
    [-half - 1.5, -half - 1.5, sunAccentMat],
    [-half - 1.5, half + 1.5, sunAccentMat],
    [half + 1.5, -half - 1.5, reefAccentMat],
    [half + 1.5, half + 1.5, reefAccentMat],
  ];
  for (const [cx, cz, bannerMat] of corners) {
    const pylon = new THREE.Group();
    pylon.position.set(cx, 0, cz);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.65, 19, 8), darkTrimMat);
    mast.position.y = 9.5;
    pylon.add(mast);

    const lightBar = new THREE.Mesh(
      new THREE.BoxGeometry(3.2, 0.85, 0.6),
      new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff7ed, emissiveIntensity: 1.5 }),
    );
    lightBar.position.y = 18.6;
    lightBar.lookAt(0, 6, 0);
    pylon.add(lightBar);

    const banner = new THREE.Mesh(new THREE.BoxGeometry(0.18, 5.2, 1.4), bannerMat);
    banner.position.set(cx > 0 ? -0.8 : 0.8, 12, 0);
    pylon.add(banner);
    scene.add(pylon);
  }

  // Surrounding Sculpted Sandstone Mesas & Canyon Outcrops (InstancedMesh with tint + scale variation)
  const rockGeo = new THREE.DodecahedronGeometry(1, 1);
  const rockCount = 46;
  const rockInst = new THREE.InstancedMesh(rockGeo, cliffMat, rockCount);
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();

  for (let i = 0; i < rockCount; i++) {
    const angle = (i / rockCount) * Math.PI * 2 + (i % 3) * 0.09;
    // Leave an open sea-view gap toward the northeast horizon so players see the coastal ocean!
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

  // Instanced Mediterranean Cypress / Coastal Pine Groves around the outer terraces
  const treeCount = 38;
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4f3a, roughness: 0.92 });
  const foliageMat = new THREE.MeshStandardMaterial({ color: 0x3b7a57, roughness: 0.78 });
  const trunkInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.18, 0.34, 2.8, 7), trunkMat, treeCount);
  const crownInst = new THREE.InstancedMesh(new THREE.ConeGeometry(1.45, 5.8, 8), foliageMat, treeCount);

  for (let i = 0; i < treeCount; i++) {
    const angle = (i / treeCount) * Math.PI * 2 + 0.14;
    const radius = 38.5 + (i % 4) * 2.8;
    const tx = Math.cos(angle) * radius;
    const tz = Math.sin(angle) * radius;
    const s = 0.85 + ((i * 23) % 30) / 100; // ±15% scale variation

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
  scene.add(trunkInst);
  scene.add(crownInst);
}
