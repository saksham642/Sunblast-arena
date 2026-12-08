export type QualityPreset = 'auto' | 'low' | 'medium' | 'high';
export type ResolvedQualityTier = 'low' | 'medium' | 'high';

export interface QualityConfig {
  tier: ResolvedQualityTier;
  label: string;
  maxPixelRatio: number;
  renderScale: number; // multiplier on canvas resolution (e.g. 0.85 on low for massive GPU relief)
  shadows: boolean;
  shadowMapSize: number;
  bumpMaps: boolean;
  envMap: boolean;
  dynamicMuzzleLight: boolean;
  maxParticles: number;
  maxAnisotropy: number;
  hudIntervalMs: number;
}

export const QUALITY_CONFIGS: Record<ResolvedQualityTier, QualityConfig> = {
  low: {
    tier: 'low',
    label: 'Low (Max FPS)',
    maxPixelRatio: 1.0,
    renderScale: 0.85,
    shadows: false,
    shadowMapSize: 512,
    bumpMaps: false,
    envMap: false,
    dynamicMuzzleLight: false,
    maxParticles: 64,
    maxAnisotropy: 1,
    hudIntervalMs: 140,
  },
  medium: {
    tier: 'medium',
    label: 'Medium (Balanced)',
    maxPixelRatio: 1.25,
    renderScale: 1.0,
    shadows: false,
    shadowMapSize: 512,
    bumpMaps: false,
    envMap: true,
    dynamicMuzzleLight: false,
    maxParticles: 120,
    maxAnisotropy: 4,
    hudIntervalMs: 110,
  },
  high: {
    tier: 'high',
    label: 'High (Full Detail)',
    maxPixelRatio: 1.75,
    renderScale: 1.0,
    shadows: true,
    shadowMapSize: 1024,
    bumpMaps: true,
    envMap: true,
    dynamicMuzzleLight: true,
    maxParticles: 220,
    maxAnisotropy: 8,
    hudIntervalMs: 90,
  },
};

export interface HardwareProbe {
  gpuRenderer: string;
  hardwareConcurrency: number;
  deviceMemoryGb?: number;
  isSoftwareGl: boolean;
  isMobileViewport: boolean;
}

/**
 * Recommends a default rendering tier that keeps laptops, Chromebooks,
 * integrated Intel/AMD GPUs, and mobile browsers smooth at 60 FPS out of the box.
 */
export function detectRecommendedQuality(probe: HardwareProbe): ResolvedQualityTier {
  if (probe.isSoftwareGl) return 'low';

  const gpu = probe.gpuRenderer || '';
  const isIntegratedOrMobileGpu =
    /Intel|UHD|Iris|HD Graphics|GMA|Mali|Adreno|PowerVR|Apple A|Radeon Vega|Radeon\(TM\) Graphics|Microsoft Basic/i.test(
      gpu,
    );
  const isDedicatedDesktopGpu = /RTX|GTX|GeForce|Radeon RX|Quadro|Arc A|Apple M[2-9]/i.test(gpu);

  if (
    probe.isMobileViewport ||
    probe.hardwareConcurrency <= 4 ||
    (probe.deviceMemoryGb !== undefined && probe.deviceMemoryGb <= 4)
  ) {
    return 'low';
  }

  if (isIntegratedOrMobileGpu && !isDedicatedDesktopGpu) {
    return 'low';
  }

  if (isDedicatedDesktopGpu && probe.hardwareConcurrency >= 8) {
    return 'high';
  }

  return 'medium';
}

export function resolveQualityTier(
  preset: QualityPreset,
  recommended: ResolvedQualityTier,
): ResolvedQualityTier {
  if (preset === 'auto') return recommended;
  return preset;
}

/**
 * Adaptive FPS governor: if sustained average frame time exceeds 28ms (< ~35 FPS)
 * for >= 2.2 seconds on a real GPU while in auto mode, step down one rendering tier.
 */
export function evaluateAdaptiveStep(
  currentTier: ResolvedQualityTier,
  avgFrameMs: number,
  sustainedSlowSec: number,
): ResolvedQualityTier {
  if (sustainedSlowSec < 2.2 || avgFrameMs <= 28) {
    return currentTier;
  }
  if (currentTier === 'high') return 'medium';
  if (currentTier === 'medium') return 'low';
  return 'low';
}

export function computeEffectivePixelRatio(
  devicePixelRatio: number,
  config: QualityConfig,
  isSoftwareGl: boolean,
): number {
  if (isSoftwareGl) return 1;
  const clamped = Math.min(Math.max(1, devicePixelRatio || 1), config.maxPixelRatio);
  return Number((clamped * config.renderScale).toFixed(2));
}
