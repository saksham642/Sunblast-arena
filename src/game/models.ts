import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { BotArchetype, WeaponId } from './shared/types';
import { WEAPONS } from './shared/combatRules';
import { DEFAULT_WEAPON_SKIN, WEAPON_SKINS, type WeaponSkinId } from './shared/weaponSkins';
import { WeaponSkinMaterialController } from './weaponSkinMaterials';

export interface TrooperRig {
  group: THREE.Group;
  bodyGroup: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  rightArm: THREE.Group;
  leftArm: THREE.Mesh;
  armorMat: THREE.MeshLambertMaterial;
  labelSprite: THREE.Sprite;
  hpBarCanvas: HTMLCanvasElement;
  hpBarTex: THREE.CanvasTexture;
  walkPhase: number;
  flashTimer: number;
  koAnim: number;
  lastHpRatio: number;
  lastName: string;
  dispose: () => void;
}

function bakedPart(
  geo: THREE.BufferGeometry,
  x: number,
  y: number,
  z: number,
  rotX = 0,
): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  const mat = new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rotX, 0, 0)),
    new THREE.Vector3(1, 1, 1),
  );
  g.applyMatrix4(mat);
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  for (const attr of Object.keys(g.attributes)) {
    if (attr !== 'position' && attr !== 'normal') {
      g.deleteAttribute(attr);
    }
  }
  geo.dispose();
  return g;
}

function mergeBaked(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(parts, false)!;
  for (const p of parts) p.dispose();
  return merged;
}

// Shared merged trooper geometry & Lambert material cache (cuts per-bot draw calls from 15 down to 8!)
let sharedTrooperAssets: {
  shadowGeo: THREE.CircleGeometry;
  legGeo: THREE.BoxGeometry;
  leftArmGeo: THREE.BoxGeometry;
  packGeo: THREE.BoxGeometry;
  armorStdGeo: THREE.BufferGeometry;
  armorWideGeo: THREE.BufferGeometry;
  trimBrawlerGeo: THREE.BufferGeometry;
  trimRangerGeo: THREE.BufferGeometry;
  trimFlankerGeo: THREE.BufferGeometry;
  visorStdGeo: THREE.BufferGeometry;
  visorRangerGeo: THREE.BufferGeometry;
  rightArmArmorGeo: THREE.BufferGeometry;
  blasterBodyGeo: THREE.BoxGeometry;
  suitMat: THREE.MeshLambertMaterial;
  trimMat: THREE.MeshLambertMaterial;
} | null = null;

function getSharedTrooperAssets() {
  if (!sharedTrooperAssets) {
    sharedTrooperAssets = {
      shadowGeo: new THREE.CircleGeometry(0.62, 10),
      legGeo: new THREE.BoxGeometry(0.24, 0.72, 0.26),
      leftArmGeo: new THREE.BoxGeometry(0.18, 0.56, 0.2),
      packGeo: new THREE.BoxGeometry(0.42, 0.46, 0.22),
      // Merged torso + head into 1 draw call
      armorStdGeo: mergeBaked([
        bakedPart(new THREE.BoxGeometry(0.6, 0.66, 0.38), 0, 1.04, 0),
        bakedPart(new THREE.BoxGeometry(0.44, 0.42, 0.44), 0, 1.58, 0),
      ]),
      armorWideGeo: mergeBaked([
        bakedPart(new THREE.BoxGeometry(0.74, 0.66, 0.38), 0, 1.04, 0),
        bakedPart(new THREE.BoxGeometry(0.44, 0.42, 0.44), 0, 1.58, 0),
      ]),
      // Merged archetype trim (chest badge + pauldrons / antenna / fins) into 1 draw call
      trimBrawlerGeo: mergeBaked([
        bakedPart(new THREE.BoxGeometry(0.43, 0.22, 0.42), 0, 1.12, -0.02),
        bakedPart(new THREE.BoxGeometry(0.28, 0.28, 0.42), -0.48, 1.28, 0),
        bakedPart(new THREE.BoxGeometry(0.28, 0.28, 0.42), 0.48, 1.28, 0),
      ]),
      trimRangerGeo: mergeBaked([
        bakedPart(new THREE.BoxGeometry(0.35, 0.22, 0.42), 0, 1.12, -0.02),
        bakedPart(new THREE.CylinderGeometry(0.03, 0.04, 0.48, 5), 0.18, 1.98, 0.06),
      ]),
      trimFlankerGeo: mergeBaked([
        bakedPart(new THREE.BoxGeometry(0.35, 0.22, 0.42), 0, 1.12, -0.02),
        bakedPart(new THREE.BoxGeometry(0.07, 0.24, 0.26), -0.24, 1.72, 0.06, -0.35),
        bakedPart(new THREE.BoxGeometry(0.07, 0.24, 0.26), 0.24, 1.72, 0.06, -0.35),
      ]),
      // Merged visor (+ ranger antenna tip) into 1 draw call
      visorStdGeo: bakedPart(new THREE.BoxGeometry(0.38, 0.16, 0.1), 0, 1.6, -0.2),
      visorRangerGeo: mergeBaked([
        bakedPart(new THREE.BoxGeometry(0.38, 0.16, 0.1), 0, 1.6, -0.2),
        bakedPart(new THREE.SphereGeometry(0.07, 6, 5), 0.18, 2.22, 0.06),
      ]),
      rightArmArmorGeo: bakedPart(new THREE.BoxGeometry(0.18, 0.48, 0.18), 0, -0.14, -0.14, Math.PI / 2.2),
      blasterBodyGeo: new THREE.BoxGeometry(0.14, 0.18, 0.68),
      suitMat: new THREE.MeshLambertMaterial({ color: 0x1e293b }),
      trimMat: new THREE.MeshLambertMaterial({ color: 0xf8fafc }),
    };
  }
  return sharedTrooperAssets;
}

/**
 * Builds an articulated sport-armored trooper pivoted at bottom-center (y=0)
 * using merged shared BufferGeometries & fast MeshLambertMaterials for maximum FPS.
 */
export function createTrooperRig(
  colorHex: string,
  name: string,
  archetype: BotArchetype | undefined,
  contactShadowTex: THREE.Texture,
  castShadows: boolean,
): TrooperRig {
  const assets = getSharedTrooperAssets();
  const group = new THREE.Group();
  const bodyGroup = new THREE.Group();
  group.add(bodyGroup);

  const primaryColor = new THREE.Color(colorHex);
  const armorMat = new THREE.MeshLambertMaterial({
    color: primaryColor,
  });

  const visorColor = new THREE.Color(0x0f172a).lerp(primaryColor, 0.22);
  const visorMat = new THREE.MeshBasicMaterial({
    color: visorColor,
  });

  const shadowMat = new THREE.MeshBasicMaterial({
    map: contactShadowTex,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
  });

  const shadow = new THREE.Mesh(assets.shadowGeo, shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;
  group.add(shadow);

  const leftLeg = new THREE.Mesh(assets.legGeo, assets.suitMat);
  leftLeg.position.set(-0.18, 0.38, 0);
  leftLeg.castShadow = castShadows;
  bodyGroup.add(leftLeg);

  const rightLeg = new THREE.Mesh(assets.legGeo, assets.suitMat);
  rightLeg.position.set(0.18, 0.38, 0);
  rightLeg.castShadow = castShadows;
  bodyGroup.add(rightLeg);

  const isBrawler = archetype === 'brawler';
  const isRanger = archetype === 'ranger';
  const torsoWidth = isBrawler ? 0.74 : 0.6;

  const armorMesh = new THREE.Mesh(isBrawler ? assets.armorWideGeo : assets.armorStdGeo, armorMat);
  armorMesh.castShadow = castShadows;
  bodyGroup.add(armorMesh);

  const trimMesh = new THREE.Mesh(
    isBrawler ? assets.trimBrawlerGeo : isRanger ? assets.trimRangerGeo : assets.trimFlankerGeo,
    assets.trimMat,
  );
  bodyGroup.add(trimMesh);

  const pack = new THREE.Mesh(assets.packGeo, assets.suitMat);
  pack.position.set(0, 1.08, 0.25);
  bodyGroup.add(pack);

  const visor = new THREE.Mesh(isRanger ? assets.visorRangerGeo : assets.visorStdGeo, visorMat);
  bodyGroup.add(visor);

  const leftArm = new THREE.Mesh(assets.leftArmGeo, armorMat);
  leftArm.position.set(-(torsoWidth * 0.5 + 0.12), 1.02, -0.05);
  leftArm.rotation.x = 0.25;
  bodyGroup.add(leftArm);

  const rightArm = new THREE.Group();
  rightArm.position.set(torsoWidth * 0.5 + 0.12, 1.18, -0.06);

  const armMesh = new THREE.Mesh(assets.rightArmArmorGeo, armorMat);
  rightArm.add(armMesh);

  const blasterBody = new THREE.Mesh(assets.blasterBodyGeo, assets.suitMat);
  blasterBody.position.set(0, -0.08, -0.45);
  rightArm.add(blasterBody);

  bodyGroup.add(rightArm);

  // Compact 192x48 nameplate canvas
  const hpBarCanvas = document.createElement('canvas');
  hpBarCanvas.width = 192;
  hpBarCanvas.height = 48;
  const hpBarTex = new THREE.CanvasTexture(hpBarCanvas);
  hpBarTex.colorSpace = THREE.SRGBColorSpace;
  drawNameplate(hpBarCanvas, name, 1, colorHex);
  hpBarTex.needsUpdate = true;

  const spriteMat = new THREE.SpriteMaterial({ map: hpBarTex, transparent: true, depthTest: false });
  const labelSprite = new THREE.Sprite(spriteMat);
  labelSprite.position.set(0, 2.38, 0);
  labelSprite.scale.set(1.85, 0.46, 1);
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
      visorMat.dispose();
      shadowMat.dispose();
    },
  };
}

export function updateTrooperNameplate(rig: TrooperRig, name: string, hpRatio: number, colorHex: string): void {
  const clamped = Math.max(0, Math.min(1, Math.round(hpRatio * 8) / 8));
  if (rig.lastName === name && rig.lastHpRatio === clamped) return;
  rig.lastName = name;
  rig.lastHpRatio = clamped;
  drawNameplate(rig.hpBarCanvas, name, clamped, colorHex);
  rig.hpBarTex.needsUpdate = true;
}

function drawNameplate(canvas: HTMLCanvasElement, name: string, hpRatio: number, accentColor: string): void {
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  ctx.font = '700 17px "Chakra Petch", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(10, 15, 25, 0.85)';
  ctx.strokeText(name, 96, 15);
  ctx.fillStyle = '#f8fafc';
  ctx.fillText(name, 96, 15);

  const bx = 30;
  const by = 29;
  const bw = 132;
  const bh = 10;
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
  setSkin: (skin: WeaponSkinId) => void;
  getSkin: () => WeaponSkinId;
  updateAnimation: (elapsedSec: number, dt: number, recoilAmount: number) => void;
  dispose: () => void;
}

export function createWeaponViewmodels(initialSkin: WeaponSkinId = DEFAULT_WEAPON_SKIN): WeaponViewmodelRig {
  const root = new THREE.Group();
  root.position.set(0.27, -0.23, -0.44);

  const skinCtrl = new WeaponSkinMaterialController(initialSkin);
  const { shellMat, chassisMat, barrelMat, coreGlowMat, accentGlowMat } = skinCtrl;

  const ownedGeometries: THREE.BufferGeometry[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    ownedGeometries.push(g);
    return g;
  };

  const scopeLensMat = new THREE.MeshStandardMaterial({
    color: 0x0b2a35,
    emissive: 0x0e7490,
    emissiveIntensity: 0.45,
    roughness: 0.08,
    metalness: 0.9,
  });

  // --- 1. PULSE CARBINE (tactical rifle + mounted 2x optical scope + animated barrel gyro ring) ---
  const pulse = new THREE.Group();
  const pBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.118, 0.142, 0.48)), shellMat);
  const pFore = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.104, 0.102, 0.24)), shellMat);
  pFore.position.set(0, 0.014, -0.28);
  const pLower = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.094, 0.076, 0.44)), chassisMat);
  pLower.position.set(0, -0.078, 0.02);
  const pBarrel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.022, 0.026, 0.36, 10)), barrelMat);
  pBarrel.rotation.x = Math.PI / 2;
  pBarrel.position.set(0, 0.014, -0.37);
  const pMuzzleBrake = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.032, 0.028, 0.07, 8)), chassisMat);
  pMuzzleBrake.rotation.x = Math.PI / 2;
  pMuzzleBrake.position.set(0, 0.014, -0.54);
  const pCell = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.132, 0.036, 0.28)), coreGlowMat);
  pCell.position.set(0, 0.022, -0.05);
  const pTrimL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.014, 0.02, 0.42)), accentGlowMat);
  pTrimL.position.set(-0.062, -0.026, -0.04);
  const pTrimR = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.014, 0.02, 0.42)), accentGlowMat);
  pTrimR.position.set(0.062, -0.026, -0.04);
  const pRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.048, 0.008, 6, 16)), coreGlowMat);
  pRing.position.set(0, 0.014, -0.42);
  // Tactical ACOG 2x Optical Scope mounted on top rail
  const pScopeRail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.044, 0.022, 0.22)), chassisMat);
  pScopeRail.position.set(0, 0.082, 0.01);
  const pScopeMountF = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.034, 0.036, 0.026)), chassisMat);
  pScopeMountF.position.set(0, 0.104, -0.045);
  const pScopeMountR = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.034, 0.036, 0.026)), chassisMat);
  pScopeMountR.position.set(0, 0.104, 0.065);
  const pScopeTube = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.027, 0.023, 0.21, 12)), chassisMat);
  pScopeTube.rotation.x = Math.PI / 2;
  pScopeTube.position.set(0, 0.128, 0.005);
  const pScopeBell = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.035, 0.027, 0.055, 12)), barrelMat);
  pScopeBell.rotation.x = Math.PI / 2;
  pScopeBell.position.set(0, 0.128, -0.115);
  const pScopeLens = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.022, 0.022, 0.008, 12)), scopeLensMat);
  pScopeLens.rotation.x = Math.PI / 2;
  pScopeLens.position.set(0, 0.128, 0.108);
  const pScopeTurret = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.011, 0.011, 0.02, 8)), accentGlowMat);
  pScopeTurret.position.set(0, 0.156, 0.005);
  const pGrip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.066, 0.16, 0.082)), chassisMat);
  pGrip.position.set(0, -0.15, 0.14);
  pGrip.rotation.x = 0.25;
  pulse.add(
    pBody,
    pFore,
    pLower,
    pBarrel,
    pMuzzleBrake,
    pCell,
    pTrimL,
    pTrimR,
    pRing,
    pScopeRail,
    pScopeMountF,
    pScopeMountR,
    pScopeTube,
    pScopeBell,
    pScopeLens,
    pScopeTurret,
    pGrip,
  );

  // --- 2. SCATTER BLASTER (twin-barrel shotgun + rugged holographic reflex optic) ---
  const scatter = new THREE.Group();
  const sBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.168, 0.162, 0.44)), shellMat);
  const sShroud = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.154, 0.085, 0.26)), shellMat);
  sShroud.position.set(0, 0.032, -0.26);
  const sFrame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.174, 0.085, 0.38)), chassisMat);
  sFrame.position.set(0, -0.072, 0.02);
  const sBarrelGeo = trackGeo(new THREE.CylinderGeometry(0.034, 0.036, 0.4, 10));
  const sBarrelL = new THREE.Mesh(sBarrelGeo, barrelMat);
  sBarrelL.rotation.x = Math.PI / 2;
  sBarrelL.position.set(-0.044, 0.024, -0.34);
  const sBarrelR = new THREE.Mesh(sBarrelGeo, barrelMat);
  sBarrelR.rotation.x = Math.PI / 2;
  sBarrelR.position.set(0.044, 0.024, -0.34);
  const sDrumGroup = new THREE.Group();
  sDrumGroup.position.set(0, -0.056, -0.12);
  const sDrumCore = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.078, 0.078, 0.13, 12)), coreGlowMat);
  sDrumCore.rotation.z = Math.PI / 2;
  const sDrumBand = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.082, 0.011, 6, 12)), accentGlowMat);
  sDrumBand.rotation.y = Math.PI / 2;
  sDrumGroup.add(sDrumCore, sDrumBand);
  const sPump = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.152, 0.068, 0.19)), chassisMat);
  sPump.position.set(0, -0.054, -0.29);
  const sVentL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.014, 0.026, 0.3)), accentGlowMat);
  sVentL.position.set(-0.088, 0.024, -0.04);
  const sVentR = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.014, 0.026, 0.3)), accentGlowMat);
  sVentR.position.set(0.088, 0.024, -0.04);
  // Holographic reflex sight housing
  const sSightBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.062, 0.022, 0.11)), chassisMat);
  sSightBase.position.set(0, 0.092, -0.01);
  const sSightArchL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.01, 0.05, 0.065)), chassisMat);
  sSightArchL.position.set(-0.028, 0.124, -0.01);
  const sSightArchR = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.01, 0.05, 0.065)), chassisMat);
  sSightArchR.position.set(0.028, 0.124, -0.01);
  const sSightTop = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.066, 0.01, 0.065)), chassisMat);
  sSightTop.position.set(0, 0.148, -0.01);
  const sSightDot = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.006, 6, 6)), coreGlowMat);
  sSightDot.position.set(0, 0.124, -0.01);
  scatter.add(
    sBody,
    sShroud,
    sFrame,
    sBarrelL,
    sBarrelR,
    sDrumGroup,
    sPump,
    sVentL,
    sVentR,
    sSightBase,
    sSightArchL,
    sSightArchR,
    sSightTop,
    sSightDot,
  );
  scatter.visible = false;

  // --- 3. SOLAR RAIL (precision sniper rifle + 4x long-range scope + 3 animated charge coils) ---
  const rail = new THREE.Group();
  const rBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.106, 0.148, 0.52)), shellMat);
  const rLower = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.096, 0.064, 0.46)), chassisMat);
  rLower.position.set(0, -0.075, 0.02);
  const rShroud = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.128, 0.082, 0.36)), shellMat);
  rShroud.position.set(0, 0.052, 0.02);
  const rProngGeo = trackGeo(new THREE.BoxGeometry(0.042, 0.032, 0.54));
  const rProngTop = new THREE.Mesh(rProngGeo, barrelMat);
  rProngTop.position.set(0, 0.058, -0.45);
  const rProngBot = new THREE.Mesh(rProngGeo, barrelMat);
  rProngBot.position.set(0, -0.026, -0.45);
  const rCore = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.02, 0.02, 0.58, 8)), coreGlowMat);
  rCore.rotation.x = Math.PI / 2;
  rCore.position.set(0, 0.016, -0.39);
  // Long-range 4x Sniper Scope with dual mounts, elevation turret, and ocular lens
  const rScope = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.036, 0.028, 0.3, 12)), chassisMat);
  rScope.rotation.x = Math.PI / 2;
  rScope.position.set(0, 0.138, -0.02);
  const rScopeRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.039, 0.008, 6, 14)), accentGlowMat);
  rScopeRing.position.set(0, 0.138, -0.17);
  const rScopeOcular = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.027, 0.027, 0.008, 12)), scopeLensMat);
  rScopeOcular.rotation.x = Math.PI / 2;
  rScopeOcular.position.set(0, 0.138, 0.132);
  const rScopeTurret = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.013, 0.013, 0.024, 8)), barrelMat);
  rScopeTurret.position.set(0, 0.174, -0.01);

  const railCoils: THREE.Mesh[] = [];
  const coilGeo = trackGeo(new THREE.TorusGeometry(0.052, 0.0085, 6, 16));
  for (let i = 0; i < 3; i++) {
    const coil = new THREE.Mesh(coilGeo, i === 1 ? coreGlowMat : accentGlowMat);
    coil.position.set(0, 0.016, -0.26 - i * 0.15);
    rail.add(coil);
    railCoils.push(coil);
  }
  rail.add(rBody, rLower, rShroud, rProngTop, rProngBot, rCore, rScope, rScopeRing, rScopeOcular, rScopeTurret);
  rail.visible = false;

  root.add(pulse, scatter, rail);

  // Realistic incandescent multi-fin muzzle flash starburst (warm white-gold gunpowder flash)
  const flashParts: THREE.BufferGeometry[] = [
    bakedPart(new THREE.ConeGeometry(0.038, 0.24, 5), 0, 0, -0.1, -Math.PI / 2),
    bakedPart(new THREE.BoxGeometry(0.24, 0.028, 0.028), 0, 0, -0.02),
    bakedPart(new THREE.BoxGeometry(0.028, 0.24, 0.028), 0, 0, -0.02),
  ];
  const muzzleFlashGeo = trackGeo(mergeBaked(flashParts));
  const muzzleFlashMat = new THREE.MeshBasicMaterial({
    color: 0xffdf8e,
    transparent: true,
    opacity: 0.94,
    depthWrite: false,
  });
  const muzzleFlash = new THREE.Mesh(muzzleFlashGeo, muzzleFlashMat);
  muzzleFlash.position.set(0, 0.018, -0.6);
  muzzleFlash.visible = false;
  root.add(muzzleFlash);

  const muzzleLight = new THREE.PointLight(0xffb84d, 0, 6.2);
  muzzleLight.position.set(0, 0.04, -0.62);
  root.add(muzzleLight);

  const models: Record<WeaponId, THREE.Group> = { pulse, scatter, rail };
  let activeWeapon: WeaponId = 'pulse';

  const syncMuzzleTint = () => {
    // Keep realistic warm-amber ballistic muzzle flash across all skins
    muzzleLight.color.setHex(activeWeapon === 'rail' ? 0xffe49e : 0xffb347);
    muzzleFlashMat.color.setHex(activeWeapon === 'rail' ? 0xfff3c4 : 0xffd27d);
  };
  syncMuzzleTint();

  return {
    root,
    models,
    muzzleFlash,
    muzzleLight,
    setActiveWeapon: (weapon: WeaponId) => {
      activeWeapon = weapon;
      pulse.visible = weapon === 'pulse';
      scatter.visible = weapon === 'scatter';
      rail.visible = weapon === 'rail';
      syncMuzzleTint();
    },
    setSkin: (skin: WeaponSkinId) => {
      skinCtrl.applySkin(skin);
      syncMuzzleTint();
    },
    getSkin: () => skinCtrl.getSkin(),
    updateAnimation: (elapsedSec: number, dt: number, recoilAmount: number) => {
      skinCtrl.update(elapsedSec, dt, recoilAmount);

      // Animate per-weapon kinetic energy components
      const kickSpin = 1 + recoilAmount * 14;
      pRing.rotation.z += dt * 2.2 * kickSpin;

      sDrumGroup.rotation.x += dt * 1.85 * kickSpin;

      for (let i = 0; i < railCoils.length; i++) {
        const coil = railCoils[i];
        coil.rotation.z += dt * (i % 2 === 0 ? 1.8 : -2.2) * kickSpin;
        const pulseScale = 1 + Math.sin(elapsedSec * 4.2 - i * 1.1) * 0.08 + recoilAmount * 0.45;
        coil.scale.set(pulseScale, pulseScale, 1);
      }
    },
    dispose: () => {
      for (const g of ownedGeometries) {
        g.dispose();
      }
      scopeLensMat.dispose();
      muzzleFlashMat.dispose();
      skinCtrl.dispose();
    },
  };
}
