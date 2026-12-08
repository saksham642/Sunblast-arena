export type WeaponSkinId = 'plasma' | 'dragon' | 'gold' | 'prism' | 'nebula' | 'frost';

export interface WeaponSkinSpec {
  id: WeaponSkinId;
  name: string;
  shortLabel: string;
  swatchGradient: string;
  shellBaseHex: number;
  chassisHex: number;
  barrelHex: number;
  glowHex: number;
  secondaryGlowHex: number;
  shellRoughness: number;
  shellMetalness: number;
  barrelRoughness: number;
  barrelMetalness: number;
  emissiveBase: number;
  emissivePulseAmp: number;
  pulseSpeed: number;
  scrollU: number;
  scrollV: number;
  hueCycleSpeed: number;
  pattern: 'circuit' | 'magma' | 'goldweave' | 'prism' | 'nebula' | 'frost';
}

export const DEFAULT_WEAPON_SKIN: WeaponSkinId = 'plasma';

export const WEAPON_SKIN_ORDER: WeaponSkinId[] = [
  'plasma',
  'dragon',
  'gold',
  'prism',
  'nebula',
  'frost',
];

export const WEAPON_SKINS: Record<WeaponSkinId, WeaponSkinSpec> = {
  plasma: {
    id: 'plasma',
    name: 'Cyber Plasma',
    shortLabel: 'Plasma',
    swatchGradient: 'linear-gradient(135deg, #06b6d4 0%, #2563eb 52%, #d946ef 100%)',
    shellBaseHex: 0x162238,
    chassisHex: 0x0f172a,
    barrelHex: 0x7dd3fc,
    glowHex: 0x22d3ee,
    secondaryGlowHex: 0xe879f9,
    shellRoughness: 0.32,
    shellMetalness: 0.45,
    barrelRoughness: 0.2,
    barrelMetalness: 0.86,
    emissiveBase: 0.95,
    emissivePulseAmp: 0.35,
    pulseSpeed: 3.4,
    scrollU: 0.42,
    scrollV: 0.16,
    hueCycleSpeed: 0,
    pattern: 'circuit',
  },
  dragon: {
    id: 'dragon',
    name: 'Magma Dragon',
    shortLabel: 'Magma',
    swatchGradient: 'linear-gradient(135deg, #7f1d1d 0%, #ea580c 55%, #facc15 100%)',
    shellBaseHex: 0x291512,
    chassisHex: 0x1c1210,
    barrelHex: 0xb45309,
    glowHex: 0xff6b1a,
    secondaryGlowHex: 0xfde047,
    shellRoughness: 0.44,
    shellMetalness: 0.34,
    barrelRoughness: 0.24,
    barrelMetalness: 0.82,
    emissiveBase: 1.05,
    emissivePulseAmp: 0.42,
    pulseSpeed: 2.8,
    scrollU: 0.16,
    scrollV: 0.36,
    hueCycleSpeed: 0,
    pattern: 'magma',
  },
  gold: {
    id: 'gold',
    name: 'Solar Gold',
    shortLabel: 'Gold',
    swatchGradient: 'linear-gradient(135deg, #78350f 0%, #f59e0b 48%, #fef08a 100%)',
    shellBaseHex: 0xf59e0b,
    chassisHex: 0x1e2430,
    barrelHex: 0xfde68a,
    glowHex: 0xfef08a,
    secondaryGlowHex: 0xf59e0b,
    shellRoughness: 0.18,
    shellMetalness: 0.88,
    barrelRoughness: 0.14,
    barrelMetalness: 0.94,
    emissiveBase: 0.72,
    emissivePulseAmp: 0.32,
    pulseSpeed: 2.5,
    scrollU: 0.52,
    scrollV: 0.14,
    hueCycleSpeed: 0,
    pattern: 'goldweave',
  },
  prism: {
    id: 'prism',
    name: 'Prism Holo',
    shortLabel: 'Prism',
    swatchGradient: 'linear-gradient(135deg, #f43f5e 0%, #facc15 35%, #2dd4bf 68%, #8b5cf6 100%)',
    shellBaseHex: 0xe2e8f0,
    chassisHex: 0x181c2e,
    barrelHex: 0xc4b5fd,
    glowHex: 0x38bdf8,
    secondaryGlowHex: 0xf472b6,
    shellRoughness: 0.2,
    shellMetalness: 0.72,
    barrelRoughness: 0.16,
    barrelMetalness: 0.9,
    emissiveBase: 0.92,
    emissivePulseAmp: 0.36,
    pulseSpeed: 3.8,
    scrollU: 0.36,
    scrollV: -0.24,
    hueCycleSpeed: 0.22,
    pattern: 'prism',
  },
  nebula: {
    id: 'nebula',
    name: 'Cosmic Nebula',
    shortLabel: 'Nebula',
    swatchGradient: 'linear-gradient(135deg, #1e1b4b 0%, #7c3aed 52%, #2dd4bf 100%)',
    shellBaseHex: 0x241547,
    chassisHex: 0x120e24,
    barrelHex: 0xa78bfa,
    glowHex: 0xc084fc,
    secondaryGlowHex: 0x2dd4bf,
    shellRoughness: 0.28,
    shellMetalness: 0.52,
    barrelRoughness: 0.2,
    barrelMetalness: 0.84,
    emissiveBase: 0.98,
    emissivePulseAmp: 0.38,
    pulseSpeed: 2.4,
    scrollU: 0.18,
    scrollV: 0.26,
    hueCycleSpeed: 0.04,
    pattern: 'nebula',
  },
  frost: {
    id: 'frost',
    name: 'Frost Reactor',
    shortLabel: 'Frost',
    swatchGradient: 'linear-gradient(135deg, #0f172a 0%, #0284c7 52%, #bae6fd 100%)',
    shellBaseHex: 0xcceeff,
    chassisHex: 0x10253a,
    barrelHex: 0xe0f2fe,
    glowHex: 0x38bdf8,
    secondaryGlowHex: 0xa5f3fc,
    shellRoughness: 0.22,
    shellMetalness: 0.62,
    barrelRoughness: 0.16,
    barrelMetalness: 0.88,
    emissiveBase: 0.88,
    emissivePulseAmp: 0.34,
    pulseSpeed: 3.1,
    scrollU: -0.3,
    scrollV: 0.22,
    hueCycleSpeed: 0,
    pattern: 'frost',
  },
};

export function isWeaponSkinId(value: unknown): value is WeaponSkinId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(WEAPON_SKINS, value);
}

export function cycleWeaponSkin(current: WeaponSkinId, delta = 1): WeaponSkinId {
  const idx = WEAPON_SKIN_ORDER.indexOf(current);
  const safeIdx = idx >= 0 ? idx : 0;
  const nextIdx = (safeIdx + delta + WEAPON_SKIN_ORDER.length * 4) % WEAPON_SKIN_ORDER.length;
  return WEAPON_SKIN_ORDER[nextIdx];
}
