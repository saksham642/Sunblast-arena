import * as THREE from 'three';
import type { BotArchetype, WeaponId } from './shared/types';
import { WEAPONS } from './shared/combatRules';

export interface TrooperRig {
  group: THREE.Group;
  bodyGroup: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  rightArm: THREE.Group;
  leftArm: THREE.Mesh;
  armorMat: THREE.MeshStandardMaterial;
  labelSprite: THREE.Sprite;
  hpBarCanvas: HTMLCanvasElement;
  hpBarTex: THREE.CanvasTexture;
  walkPhase: number;
  flashTimer: number;
  koAnim: number; // 0 alive, >0 playing topple/dissolve
  lastHpRatio: number;
  lastName: string;
  dispose: () => void;
}

/**
 * Builds a composite 11-part articulated sport-armored trooper pivoted at bottom-center (y=0).
 * Distinct silhouettes for Scout/Flanker (twin visor fins), Brawler (heavy pauldrons), Ranger (tall optic crest).
 */
export function createTrooperRig(
  colorHex: string,
  name: string,
  archetype: BotArchetype | undefined,
  contactShadowTex: THREE.Texture,
  isSoftwareGl: boolean,
): TrooperRig {
  const group = new THREE.Group();
  const bodyGroup = new THREE.Group();
  group.add(bodyGroup);

  const primaryColor = new THREE.Color(colorHex);
  const armorMat = new THREE.MeshStandardMaterial({
    color: primaryColor,
    roughness: 0.62,
    metalness: 0.18,
  });

  const suitMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.82,
    metalness: 0.1,
  });

  const visorMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    emissive: primaryColor,
    emissiveIntensity: 0.45,
    roughness: 0.14,
    metalness: 0.55,
  });

  const trimMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.35,
    metalness: 0.45,
  });

  // Grounded contact shadow disc
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.62, 16),
    new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;
  group.add(shadow);

  // Articulated Legs
  const legGeo = new THREE.BoxGeometry(0.24, 0.72, 0.26);
  const leftLeg = new THREE.Mesh(legGeo, suitMat);
  leftLeg.position.set(-0.18, 0.38, 0);
  leftLeg.castShadow = !isSoftwareGl;
  bodyGroup.add(leftLeg);

  const rightLeg = new THREE.Mesh(legGeo, suitMat);
  rightLeg.position.set(0.18, 0.38, 0);
  rightLeg.castShadow = !isSoftwareGl;
  bodyGroup.add(rightLeg);

  // Torso core + sculpted chestplate
  const torsoWidth = archetype === 'brawler' ? 0.74 : 0.6;
  const torso = new THREE.Mesh(new THREE.BoxGeometry(torsoWidth, 0.66, 0.38), armorMat);
  torso.position.set(0, 1.04, 0);
  torso.castShadow = !isSoftwareGl;
  bodyGroup.add(torso);

  const chestBadge = new THREE.Mesh(new THREE.BoxGeometry(torsoWidth * 0.58, 0.22, 0.42), trimMat);
  chestBadge.position.set(0, 1.12, -0.02);
  bodyGroup.add(chestBadge);

  // Sport Thruster Backpack
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.46, 0.22), suitMat);
  pack.position.set(0, 1.08, 0.25);
  bodyGroup.add(pack);

  // Helmet + Glossy Sport Visor (faces -Z in local space matching yaw convention)
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.42, 0.44), armorMat);
  head.position.set(0, 1.58, 0);
  head.castShadow = !isSoftwareGl;
  bodyGroup.add(head);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.16, 0.1), visorMat);
  visor.position.set(0, 1.6, -0.2);
  bodyGroup.add(visor);

  // Archetype Silhouette Accents (3 distinct silhouettes!)
  if (archetype === 'brawler') {
    const pauldronGeo = new THREE.BoxGeometry(0.28, 0.28, 0.42);
    const pL = new THREE.Mesh(pauldronGeo, trimMat);
    pL.position.set(-0.48, 1.28, 0);
    const pR = new THREE.Mesh(pauldronGeo, trimMat);
    pR.position.set(0.48, 1.28, 0);
    bodyGroup.add(pL, pR);
  } else if (archetype === 'ranger') {
    const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.48, 6), trimMat);
    antenna.position.set(0.18, 1.98, 0.06);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 8), visorMat);
    tip.position.set(0.18, 2.22, 0.06);
    bodyGroup.add(antenna, tip);
  } else {
    // Flanker / Human sport aero fins on helmet
    const finGeo = new THREE.BoxGeometry(0.07, 0.24, 0.26);
    const finL = new THREE.Mesh(finGeo, trimMat);
    finL.position.set(-0.24, 1.72, 0.06);
    finL.rotation.x = -0.35;
    const finR = new THREE.Mesh(finGeo, trimMat);
    finR.position.set(0.24, 1.72, 0.06);
    finR.rotation.x = -0.35;
    bodyGroup.add(finL, finR);
  }

  // Left Arm
  const leftArm = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.56, 0.2), armorMat);
  leftArm.position.set(-(torsoWidth * 0.5 + 0.12), 1.02, -0.05);
  leftArm.rotation.x = 0.25;
  bodyGroup.add(leftArm);

  // Right Arm + Held 3D Blaster
  const rightArm = new THREE.Group();
  rightArm.position.set(torsoWidth * 0.5 + 0.12, 1.18, -0.06);

  const armMesh = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.48, 0.18), armorMat);
  armMesh.position.set(0, -0.14, -0.14);
  armMesh.rotation.x = Math.PI / 2.2;
  rightArm.add(armMesh);

  const blasterBody = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.18, 0.68), suitMat);
  blasterBody.position.set(0, -0.08, -0.45);
  rightArm.add(blasterBody);

  const blasterStripe = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.07, 0.45), visorMat);
  blasterStripe.position.set(0, -0.04, -0.5);
  rightArm.add(blasterStripe);

  bodyGroup.add(rightArm);

  // Floating Name + Health Bar Sprite above helmet
  const hpBarCanvas = document.createElement('canvas');
  hpBarCanvas.width = 256;
  hpBarCanvas.height = 64;
  const hpBarTex = new THREE.CanvasTexture(hpBarCanvas);
  hpBarTex.colorSpace = THREE.SRGBColorSpace;
  drawNameplate(hpBarCanvas, name, 1, colorHex);
  hpBarTex.needsUpdate = true;

  const spriteMat = new THREE.SpriteMaterial({ map: hpBarTex, transparent: true, depthTest: false });
  const labelSprite = new THREE.Sprite(spriteMat);
  labelSprite.position.set(0, 2.38, 0);
  labelSprite.scale.set(1.9, 0.48, 1);
  group.add(labelSprite);

  return {
    group,
    bodyGroup,
    leftLeg,
    rightLeg,
    rightArm,
    leftArm,
    armorMat,
    labelSprite,
    hpBarCanvas,
    hpBarTex,
    walkPhase: 0,
    flashTimer: 0,
    koAnim: 0,
    lastHpRatio: 1,
    lastName: name,
    dispose: () => {
      hpBarTex.dispose();
      spriteMat.dispose();
      armorMat.dispose();
      suitMat.dispose();
      visorMat.dispose();
      trimMat.dispose();
    },
  };
}

export function updateTrooperNameplate(rig: TrooperRig, name: string, hpRatio: number, colorHex: string): void {
  const clamped = Math.max(0, Math.min(1, Math.round(hpRatio * 20) / 20));
  if (rig.lastName === name && rig.lastHpRatio === clamped) return;
  rig.lastName = name;
  rig.lastHpRatio = clamped;
  drawNameplate(rig.hpBarCanvas, name, clamped, colorHex);
  rig.hpBarTex.needsUpdate = true;
}

function drawNameplate(canvas: HTMLCanvasElement, name: string, hpRatio: number, accentColor: string): void {
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  ctx.font = '700 22px "Chakra Petch", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 5;
  ctx.strokeStyle = 'rgba(10, 15, 25, 0.85)';
  ctx.strokeText(name, 128, 20);
  ctx.fillStyle = '#f8fafc';
  ctx.fillText(name, 128, 20);

  // Health bar trough
  const bx = 44;
  const by = 38;
  const bw = 168;
  const bh = 12;
  ctx.fillStyle = 'rgba(12, 18, 28, 0.85)';
  ctx.fillRect(bx, by, bw, bh);

  ctx.fillStyle = accentColor;
  ctx.fillRect(bx + 2, by + 2, Math.max(0, (bw - 4) * hpRatio), bh - 4);
}

export interface WeaponViewmodelRig {
  root: THREE.Group;
  models: Record<WeaponId, THREE.Group>;
  muzzleFlash: THREE.Mesh;
  muzzleLight: THREE.PointLight;
  setActiveWeapon: (weapon: WeaponId) => void;
  dispose: () => void;
}

/**
 * Builds 3 distinct composite 8-part procedural 3D first-person blasters attached to camera.
 */
export function createWeaponViewmodels(): WeaponViewmodelRig {
  const root = new THREE.Group();
  root.position.set(0.28, -0.25, -0.46);

  const chassisDark = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.72, metalness: 0.2 });
  const whiteShell = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.42, metalness: 0.15 });
  const brushedMetal = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.22, metalness: 0.85 });

  const makeGlowMat = (hex: number) =>
    new THREE.MeshStandardMaterial({
      color: hex,
      emissive: hex,
      emissiveIntensity: 1.4,
      roughness: 0.18,
      metalness: 0.1,
    });

  // 1. Pulse Carbine (Sleek Sport Auto Blaster)
  const pulse = new THREE.Group();
  const pBody = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.14, 0.48), whiteShell);
  const pLower = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.08, 0.42), chassisDark);
  pLower.position.set(0, -0.08, 0.02);
  const pBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 0.34, 10), brushedMetal);
  pBarrel.rotation.x = Math.PI / 2;
  pBarrel.position.set(0, 0.01, -0.34);
  const pCell = new THREE.Mesh(new THREE.BoxGeometry(0.125, 0.042, 0.24), makeGlowMat(WEAPONS.pulse.colorHex));
  pCell.position.set(0, 0.02, -0.04);
  const pSightBase = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.045, 0.08), chassisDark);
  pSightBase.position.set(0, 0.09, 0.05);
  const pSightGlow = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.012, 0.012), makeGlowMat(WEAPONS.pulse.colorHex));
  pSightGlow.position.set(0, 0.11, 0.03);
  const pGrip = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.16, 0.08), chassisDark);
  pGrip.position.set(0, -0.15, 0.14);
  pGrip.rotation.x = 0.25;
  pulse.add(pBody, pLower, pBarrel, pCell, pSightBase, pSightGlow, pGrip);

  // 2. Scatter Blaster (Twin-Barrel Heavy Foam-Energy Shotgun)
  const scatter = new THREE.Group();
  const sBody = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.42), whiteShell);
  const sFrame = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.09, 0.36), chassisDark);
  sFrame.position.set(0, -0.07, 0.02);
  const sBarrelL = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.036, 0.36, 10), brushedMetal);
  sBarrelL.rotation.x = Math.PI / 2;
  sBarrelL.position.set(-0.042, 0.02, -0.32);
  const sBarrelR = sBarrelL.clone();
  sBarrelR.position.x = 0.042;
  const sDrum = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.078, 0.12, 12), makeGlowMat(WEAPONS.scatter.colorHex));
  sDrum.rotation.z = Math.PI / 2;
  sDrum.position.set(0, -0.06, -0.12);
  const sPump = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.07, 0.18), chassisDark);
  sPump.position.set(0, -0.05, -0.26);
  scatter.add(sBody, sFrame, sBarrelL, sBarrelR, sDrum, sPump);
  scatter.visible = false;

  // 3. Solar Rail (Long Twin-Prong Precision Rail Launcher)
  const rail = new THREE.Group();
  const rBody = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.15, 0.52), chassisDark);
  const rShroud = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.09, 0.38), whiteShell);
  rShroud.position.set(0, 0.05, 0.02);
  const rProngTop = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.032, 0.52), brushedMetal);
  rProngTop.position.set(0, 0.055, -0.44);
  const rProngBot = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.032, 0.52), brushedMetal);
  rProngBot.position.set(0, -0.025, -0.44);
  const rCore = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.56, 8), makeGlowMat(WEAPONS.rail.colorHex));
  rCore.rotation.x = Math.PI / 2;
  rCore.position.set(0, 0.015, -0.38);
  const rScope = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.038, 0.24, 12), chassisDark);
  rScope.rotation.x = Math.PI / 2;
  rScope.position.set(0, 0.13, -0.02);
  rail.add(rBody, rShroud, rProngTop, rProngBot, rCore, rScope);
  rail.visible = false;

  root.add(pulse, scatter, rail);

  // Muzzle Flash Star + PointLight
  const muzzleFlash = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.09, 0),
    new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.92 }),
  );
  muzzleFlash.position.set(0, 0.02, -0.62);
  muzzleFlash.visible = false;
  root.add(muzzleFlash);

  const muzzleLight = new THREE.PointLight(0x38bdf8, 0, 6);
  muzzleLight.position.set(0, 0.04, -0.6);
  root.add(muzzleLight);

  const models: Record<WeaponId, THREE.Group> = { pulse, scatter, rail };

  return {
    root,
    models,
    muzzleFlash,
    muzzleLight,
    setActiveWeapon: (weapon: WeaponId) => {
      pulse.visible = weapon === 'pulse';
      scatter.visible = weapon === 'scatter';
      rail.visible = weapon === 'rail';
      muzzleLight.color.setHex(WEAPONS[weapon].colorHex);
      (muzzleFlash.material as THREE.MeshBasicMaterial).color.setHex(WEAPONS[weapon].colorHex);
    },
    dispose: () => {
      chassisDark.dispose();
      whiteShell.dispose();
      brushedMetal.dispose();
    },
  };
}
