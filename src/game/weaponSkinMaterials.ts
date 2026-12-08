import * as THREE from 'three';
import { WEAPON_SKINS, type WeaponSkinId } from './shared/weaponSkins';

export interface AnimatedSkinTextures {
  albedo: THREE.CanvasTexture;
  emissive: THREE.CanvasTexture;
}

const TEX_SIZE = 256;

function configureTileTexture(canvas: HTMLCanvasElement, isColor: boolean): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1.35, 1.35);
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.anisotropy = 2;
  tex.needsUpdate = true;
  return tex;
}

function createSkinTextures(skinId: WeaponSkinId): AnimatedSkinTextures {
  const spec = WEAPON_SKINS[skinId];

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = TEX_SIZE;
  albedoCanvas.height = TEX_SIZE;
  const actx = albedoCanvas.getContext('2d')!;

  const emissiveCanvas = document.createElement('canvas');
  emissiveCanvas.width = TEX_SIZE;
  emissiveCanvas.height = TEX_SIZE;
  const ectx = emissiveCanvas.getContext('2d')!;
  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);

  if (spec.pattern === 'circuit') {
    // Cyber Plasma: dark carbon-navy weave + vibrant flowing cyan/magenta energy traces
    const bg = actx.createLinearGradient(0, 0, TEX_SIZE, TEX_SIZE);
    bg.addColorStop(0, '#0c1629');
    bg.addColorStop(0.5, '#172544');
    bg.addColorStop(1, '#0c1629');
    actx.fillStyle = bg;
    actx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);

    // Subtle carbon diagonal weave
    actx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    actx.lineWidth = 2;
    for (let i = -TEX_SIZE; i < TEX_SIZE * 2; i += 16) {
      actx.beginPath();
      actx.moveTo(i, 0);
      actx.lineTo(i + TEX_SIZE, TEX_SIZE);
      actx.stroke();
    }

    // Flowing electric neon wave bands (seamless tile)
    const drawWave = (ctx: CanvasRenderingContext2D, yBase: number, color: string, width: number, phase: number) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      for (let x = 0; x <= TEX_SIZE; x += 8) {
        const t = (x / TEX_SIZE) * Math.PI * 2;
        const y = yBase + Math.sin(t * 2 + phase) * 18;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    };

    for (const [yOff, col, w, ph] of [
      [42, '#06b6d4', 10, 0],
      [96, '#e879f9', 7, 1.4],
      [158, '#38bdf8', 11, 2.8],
      [216, '#c026d3', 7, 4.2],
    ] as const) {
      drawWave(actx, yOff, col, w, ph);
      drawWave(ectx, yOff, col, w * 0.9, ph);
      drawWave(ectx, yOff, '#ffffff', Math.max(2, w * 0.28), ph);
    }

    // Circuit energy nodes
    for (let i = 0; i < 16; i++) {
      const nx = (i * 47 + 18) % TEX_SIZE;
      const ny = (i * 71 + 26) % TEX_SIZE;
      const col = i % 2 === 0 ? '#22d3ee' : '#f0abfc';
      actx.fillStyle = col;
      actx.fillRect(nx - 3, ny - 3, 6, 6);
      ectx.fillStyle = col;
      ectx.fillRect(nx - 4, ny - 4, 8, 8);
    }
  } else if (spec.pattern === 'magma') {
    // Magma Dragon: dark volcanic scales with glowing molten lava fissures
    actx.fillStyle = '#24110f';
    actx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);

    // Armored dragon scales grid (tileable)
    const step = 32;
    for (let row = -1; row <= TEX_SIZE / step + 1; row++) {
      for (let col = -1; col <= TEX_SIZE / step + 1; col++) {
        const cx = col * step + (row % 2 === 0 ? 0 : step * 0.5);
        const cy = row * step;
        actx.fillStyle = (row + col) % 2 === 0 ? '#311714' : '#26110e';
        actx.beginPath();
        actx.arc(cx, cy, step * 0.52, 0, Math.PI * 2);
        actx.fill();
        actx.strokeStyle = '#fb923c';
        actx.lineWidth = 2.2;
        actx.stroke();

        ectx.strokeStyle = '#ea580c';
        ectx.lineWidth = 2.8;
        ectx.beginPath();
        ectx.arc(cx, cy, step * 0.52, 0.15, Math.PI - 0.15);
        ectx.stroke();
      }
    }

    // Molten lava rivers cutting diagonally
    for (let offset = -TEX_SIZE; offset <= TEX_SIZE; offset += 128) {
      actx.strokeStyle = '#ff6b1a';
      actx.lineWidth = 14;
      ectx.strokeStyle = '#ff5500';
      ectx.lineWidth = 14;
      for (const ctx of [actx, ectx]) {
        ctx.beginPath();
        for (let y = 0; y <= TEX_SIZE; y += 8) {
          const t = (y / TEX_SIZE) * Math.PI * 2;
          const x = offset + y + Math.sin(t * 2) * 18;
          if (y === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      ectx.strokeStyle = '#fef08a';
      ectx.lineWidth = 5;
      ectx.beginPath();
      for (let y = 0; y <= TEX_SIZE; y += 8) {
        const t = (y / TEX_SIZE) * Math.PI * 2;
        const x = offset + y + Math.sin(t * 2) * 18;
        if (y === 0) ectx.moveTo(x, y);
        else ectx.lineTo(x, y);
      }
      ectx.stroke();
    }
  } else if (spec.pattern === 'goldweave') {
    // Solar Gold: luxury brushed royal gold with gleaming carbon-chevron inlays & sun shimmer bands
    const g = actx.createLinearGradient(0, 0, TEX_SIZE, 0);
    g.addColorStop(0, '#d97706');
    g.addColorStop(0.28, '#fbbf24');
    g.addColorStop(0.5, '#fef08a');
    g.addColorStop(0.75, '#f59e0b');
    g.addColorStop(1, '#d97706');
    actx.fillStyle = g;
    actx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);

    // Dark luxury carbon inlay chevrons
    actx.strokeStyle = '#1f2937';
    actx.lineWidth = 10;
    for (let y = -32; y <= TEX_SIZE + 32; y += 64) {
      actx.beginPath();
      actx.moveTo(0, y);
      actx.lineTo(TEX_SIZE * 0.5, y + 32);
      actx.lineTo(TEX_SIZE, y);
      actx.stroke();
    }

    // Flowing gilded highlight ribbons (animated shimmer)
    for (const [xBase, w, col] of [
      [56, 22, '#fef9c3'],
      [176, 16, '#fde047'],
    ] as const) {
      const grad = ectx.createLinearGradient(xBase - w, 0, xBase + w, 0);
      grad.addColorStop(0, 'rgba(254, 240, 138, 0)');
      grad.addColorStop(0.5, col);
      grad.addColorStop(1, 'rgba(254, 240, 138, 0)');
      ectx.fillStyle = grad;
      ectx.fillRect(xBase - w, 0, w * 2, TEX_SIZE);
    }

    // Gold geometric trim lines
    ectx.strokeStyle = '#fbbf24';
    ectx.lineWidth = 3;
    for (let y = 0; y <= TEX_SIZE; y += 64) {
      ectx.beginPath();
      ectx.moveTo(0, y + 14);
      ectx.lineTo(TEX_SIZE * 0.5, y + 46);
      ectx.lineTo(TEX_SIZE, y + 14);
      ectx.stroke();
    }
  } else if (spec.pattern === 'prism') {
    // Prism Holo: rainbow iridescent diamond facets with shimmering holographic ribbons
    const grad = actx.createLinearGradient(0, 0, TEX_SIZE, TEX_SIZE);
    grad.addColorStop(0, '#f43f5e');
    grad.addColorStop(0.25, '#f59e0b');
    grad.addColorStop(0.5, '#14b8a6');
    grad.addColorStop(0.75, '#6366f1');
    grad.addColorStop(1, '#f43f5e');
    actx.fillStyle = grad;
    actx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);

    // Diamond holographic facets
    const tile = 32;
    for (let y = 0; y < TEX_SIZE; y += tile) {
      for (let x = 0; x < TEX_SIZE; x += tile) {
        const shade = ((x + y) / tile) % 2 === 0 ? 'rgba(255,255,255,0.22)' : 'rgba(15,23,42,0.24)';
        actx.fillStyle = shade;
        actx.beginPath();
        actx.moveTo(x + tile * 0.5, y);
        actx.lineTo(x + tile, y + tile * 0.5);
        actx.lineTo(x + tile * 0.5, y + tile);
        actx.lineTo(x, y + tile * 0.5);
        actx.closePath();
        actx.fill();

        ectx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
        ectx.lineWidth = 2;
        ectx.strokeRect(x + 4, y + 4, tile - 8, tile - 8);
      }
    }

    // Diagonal holo shimmer streaks
    const eGrad = ectx.createLinearGradient(0, 0, TEX_SIZE, TEX_SIZE);
    eGrad.addColorStop(0, '#fb7185');
    eGrad.addColorStop(0.33, '#fde047');
    eGrad.addColorStop(0.66, '#2dd4bf');
    eGrad.addColorStop(1, '#fb7185');
    ectx.globalAlpha = 0.55;
    ectx.fillStyle = eGrad;
    ectx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
    ectx.globalAlpha = 1;
  } else if (spec.pattern === 'nebula') {
    // Cosmic Nebula: deep space indigo + swirling amethyst & aqua aurora ribbons + starfield
    const bg = actx.createLinearGradient(0, 0, TEX_SIZE, TEX_SIZE);
    bg.addColorStop(0, '#130b2c');
    bg.addColorStop(0.5, '#2e1065');
    bg.addColorStop(1, '#130b2c');
    actx.fillStyle = bg;
    actx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);

    // Swirling nebula clouds
    const blobs: Array<[number, number, number, string]> = [
      [64, 64, 72, 'rgba(168, 85, 247, 0.72)'],
      [192, 128, 78, 'rgba(45, 212, 191, 0.65)'],
      [112, 208, 66, 'rgba(236, 72, 153, 0.62)'],
      [220, 40, 56, 'rgba(99, 102, 241, 0.7)'],
    ];
    for (const [bx, by, br, col] of blobs) {
      for (const ox of [-TEX_SIZE, 0, TEX_SIZE]) {
        for (const oy of [-TEX_SIZE, 0, TEX_SIZE]) {
          const cx = bx + ox;
          const cy = by + oy;
          if (cx < -br || cx > TEX_SIZE + br || cy < -br || cy > TEX_SIZE + br) continue;
          const rg = actx.createRadialGradient(cx, cy, 4, cx, cy, br);
          rg.addColorStop(0, col);
          rg.addColorStop(1, 'rgba(0,0,0,0)');
          actx.fillStyle = rg;
          actx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);

          const erg = ectx.createRadialGradient(cx, cy, 2, cx, cy, br * 0.82);
          erg.addColorStop(0, col);
          erg.addColorStop(1, 'rgba(0,0,0,0)');
          ectx.fillStyle = erg;
          ectx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
        }
      }
    }

    // Crisp twinkling stars
    for (let i = 0; i < 42; i++) {
      const sx = (i * 59 + 13) % TEX_SIZE;
      const sy = (i * 97 + 29) % TEX_SIZE;
      const r = i % 5 === 0 ? 2.6 : 1.3;
      actx.fillStyle = '#ffffff';
      actx.beginPath();
      actx.arc(sx, sy, r, 0, Math.PI * 2);
      actx.fill();
      ectx.fillStyle = i % 3 === 0 ? '#a5f3fc' : '#ffffff';
      ectx.beginPath();
      ectx.arc(sx, sy, r * 1.15, 0, Math.PI * 2);
      ectx.fill();
    }
  } else {
    // Frost Reactor: glacial crystal ice lattice with pulsing arctic energy seams
    const bg = actx.createLinearGradient(0, 0, TEX_SIZE, TEX_SIZE);
    bg.addColorStop(0, '#0c243b');
    bg.addColorStop(0.5, '#1d4f73');
    bg.addColorStop(1, '#0c243b');
    actx.fillStyle = bg;
    actx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);

    // Geometric ice shards
    for (let y = 0; y < TEX_SIZE; y += 32) {
      for (let x = 0; x < TEX_SIZE; x += 32) {
        actx.fillStyle = (x + y) % 64 === 0 ? 'rgba(186, 230, 253, 0.35)' : 'rgba(56, 189, 248, 0.16)';
        actx.beginPath();
        actx.moveTo(x, y);
        actx.lineTo(x + 32, y + 10);
        actx.lineTo(x + 22, y + 32);
        actx.closePath();
        actx.fill();
      }
    }

    // Glowing glacial energy bands
    for (let i = -TEX_SIZE; i < TEX_SIZE * 2; i += 64) {
      actx.strokeStyle = '#7dd3fc';
      actx.lineWidth = 4;
      actx.beginPath();
      actx.moveTo(i, 0);
      actx.lineTo(i - TEX_SIZE, TEX_SIZE);
      actx.stroke();

      ectx.strokeStyle = '#38bdf8';
      ectx.lineWidth = 7;
      ectx.beginPath();
      ectx.moveTo(i, 0);
      ectx.lineTo(i - TEX_SIZE, TEX_SIZE);
      ectx.stroke();

      ectx.strokeStyle = '#e0f2fe';
      ectx.lineWidth = 2.4;
      ectx.beginPath();
      ectx.moveTo(i, 0);
      ectx.lineTo(i - TEX_SIZE, TEX_SIZE);
      ectx.stroke();
    }
  }

  return {
    albedo: configureTileTexture(albedoCanvas, true),
    emissive: configureTileTexture(emissiveCanvas, true),
  };
}

export class WeaponSkinMaterialController {
  public readonly shellMat: THREE.MeshStandardMaterial;
  public readonly chassisMat: THREE.MeshStandardMaterial;
  public readonly barrelMat: THREE.MeshStandardMaterial;
  public readonly coreGlowMat: THREE.MeshStandardMaterial;
  public readonly accentGlowMat: THREE.MeshStandardMaterial;

  private cache = new Map<WeaponSkinId, AnimatedSkinTextures>();
  private activeSkin: WeaponSkinId = 'plasma';
  private activeTex: AnimatedSkinTextures;
  private baseGlowColor = new THREE.Color();
  private baseAccentColor = new THREE.Color();
  private scratchColor = new THREE.Color();

  constructor(initialSkin: WeaponSkinId) {
    this.shellMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.3,
      metalness: 0.5,
      emissive: 0xffffff,
      emissiveIntensity: 0.9,
    });
    this.chassisMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.68,
      metalness: 0.25,
    });
    this.barrelMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      roughness: 0.2,
      metalness: 0.85,
    });
    this.coreGlowMat = new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x22d3ee,
      emissiveIntensity: 1.5,
      roughness: 0.16,
      metalness: 0.15,
    });
    this.accentGlowMat = new THREE.MeshStandardMaterial({
      color: 0xe879f9,
      emissive: 0xe879f9,
      emissiveIntensity: 1.35,
      roughness: 0.18,
      metalness: 0.2,
    });

    this.activeTex = this.getOrBuildTextures(initialSkin);
    this.applySkin(initialSkin);
  }

  private getOrBuildTextures(skinId: WeaponSkinId): AnimatedSkinTextures {
    let pair = this.cache.get(skinId);
    if (!pair) {
      pair = createSkinTextures(skinId);
      this.cache.set(skinId, pair);
    }
    return pair;
  }

  public getSkin(): WeaponSkinId {
    return this.activeSkin;
  }

  public applySkin(skinId: WeaponSkinId): void {
    this.activeSkin = skinId;
    const spec = WEAPON_SKINS[skinId];
    const tex = this.getOrBuildTextures(skinId);
    this.activeTex = tex;

    this.shellMat.map = tex.albedo;
    this.shellMat.emissiveMap = tex.emissive;
    this.shellMat.color.setHex(0xffffff);
    this.shellMat.emissive.setHex(0xffffff);
    this.shellMat.roughness = spec.shellRoughness;
    this.shellMat.metalness = spec.shellMetalness;
    this.shellMat.emissiveIntensity = spec.emissiveBase;
    this.shellMat.needsUpdate = true;

    this.chassisMat.color.setHex(spec.chassisHex);
    this.barrelMat.color.setHex(spec.barrelHex);
    this.barrelMat.roughness = spec.barrelRoughness;
    this.barrelMat.metalness = spec.barrelMetalness;

    this.baseGlowColor.setHex(spec.glowHex);
    this.baseAccentColor.setHex(spec.secondaryGlowHex);
    this.coreGlowMat.color.copy(this.baseGlowColor);
    this.coreGlowMat.emissive.copy(this.baseGlowColor);
    this.accentGlowMat.color.copy(this.baseAccentColor);
    this.accentGlowMat.emissive.copy(this.baseAccentColor);
  }

  public update(elapsedSec: number, dt: number, recoilBoost: number): void {
    const spec = WEAPON_SKINS[this.activeSkin];

    // Smoothly scroll UV coordinates (zero GPU buffer/canvas re-uploads!)
    const speedBoost = 1 + recoilBoost * 5.5;
    this.activeTex.albedo.offset.x = (this.activeTex.albedo.offset.x + spec.scrollU * dt * speedBoost) % 1;
    this.activeTex.albedo.offset.y = (this.activeTex.albedo.offset.y + spec.scrollV * dt * speedBoost) % 1;
    this.activeTex.emissive.offset.copy(this.activeTex.albedo.offset);

    // Breathing emissive intensity + reactive fire surge
    const wave = 0.5 + 0.5 * Math.sin(elapsedSec * spec.pulseSpeed);
    const surge = recoilBoost * 4.2;
    this.shellMat.emissiveIntensity = spec.emissiveBase + wave * spec.emissivePulseAmp + surge * 0.85;
    this.coreGlowMat.emissiveIntensity = 1.25 + wave * 0.65 + surge;
    this.accentGlowMat.emissiveIntensity = 1.05 + (1 - wave) * 0.55 + surge * 0.8;

    // Live rainbow / aurora hue cycling for Prism Holo & Cosmic Nebula
    if (spec.hueCycleSpeed > 0) {
      const h1 = (elapsedSec * spec.hueCycleSpeed) % 1;
      const h2 = (h1 + 0.28) % 1;
      this.scratchColor.setHSL(h1, 0.92, 0.58);
      this.coreGlowMat.color.copy(this.scratchColor);
      this.coreGlowMat.emissive.copy(this.scratchColor);
      this.shellMat.emissive.copy(this.scratchColor);

      this.scratchColor.setHSL(h2, 0.92, 0.62);
      this.accentGlowMat.color.copy(this.scratchColor);
      this.accentGlowMat.emissive.copy(this.scratchColor);
    }
  }

  public dispose(): void {
    for (const pair of this.cache.values()) {
      pair.albedo.dispose();
      pair.emissive.dispose();
    }
    this.cache.clear();
    this.shellMat.dispose();
    this.chassisMat.dispose();
    this.barrelMat.dispose();
    this.coreGlowMat.dispose();
    this.accentGlowMat.dispose();
  }
}
