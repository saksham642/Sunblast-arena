export type QualityPreset = 'auto' | 'low' | 'medium' | 'high';
export type ResolvedQualityTier = 'low' | 'medium' | 'high';

export interface QualityConfig {
  tier: ResolvedQualityTier;
  label: string;
  maxPixelRatio: number;
  renderScale: number; // base canvas resolution multiplier
  minDynamicScale: number; // floor for automatic dynamic resolution scaling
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
    renderScale: 0.72,
    minDynamicScale: 0.55,
    shadows: false,
    shadowMapSize: 512,
    bumpMaps: false,
    envMap: true, // only sampled by metallic hero weapon & brass spire; matte world uses Lambert
    dynamicMuzzleLight: false,
    maxParticles: 48,
    maxAnisotropy: 1,
    hudIntervalMs: 160,
  },
  medium: {
    tier: 'medium',
    label: 'Medium (Balanced)',
    maxPixelRatio: 1.0,
    renderScale: 0.9,
    minDynamicScale: 0.65,
    shadows: false,
    shadowMapSize: 512,
    bumpMaps: false,
    envMap: true,
    dynamicMuzzleLight: false,
    maxParticles: 96,
    maxAnisotropy: 2,
    hudIntervalMs: 125,
  },
  high: {
    tier: 'high',
    label: 'High (Full Detail)',
    maxPixelRatio: 1.5,
    renderScale: 1.0,
    minDynamicScale: 0.8,
    shadows: true,
    shadowMapSize: 1024,
    bumpMaps: true,
    envMap: true,
    dynamicMuzzleLight: true,
    maxParticles: 180,
    maxAnisotropy: 4,
    hudIntervalMs: 100,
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
 * integrated Intel/AMD GPUs, and mobile browsers silky-smooth out of the box.
 */
export function detectRecommendedQuality(probe: HardwareProbe): ResolvedQualityTier {
  if (probe.isSoftwareGl) return 'low';

  const gpu = probe.gpuRenderer || '';
  const isIntegratedOrMobileGpu =
    /Intel|UHD|Iris|HD Graphics|GMA|Mali|Adreno|PowerVR|Apple A|Radeon Vega|Radeon\(TM\) Graphics|Microsoft Basic|Direct3D11 vs_5|ANGLE \(Google/i.test(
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

  // Unrecognized / masked laptop GPUs default to low so they start buttery smooth
  if (!isDedicatedDesktopGpu) {
    return 'low';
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
 * Adaptive FPS governor: if sustained average frame time exceeds 24ms (< ~42 FPS)
 * for >= 1.6 seconds on a real GPU while in auto mode, step down one rendering tier.
 */
export function evaluateAdaptiveStep(
  currentTier: ResolvedQualityTier,
  avgFrameMs: number,
  sustainedSlowSec: number,
): ResolvedQualityTier {
  if (sustainedSlowSec < 1.6 || avgFrameMs <= 24) {
    return currentTier;
  }
  if (currentTier === 'high') return 'medium';
  if (currentTier === 'medium') return 'low';
  return 'low';
}

/**
 * Continuous Dynamic Resolution Scaling (DRS): adjusts canvas scale smoothly
 * to hold ~55-60 FPS on slow laptops even when already on the Low tier.
 */
export function evaluateDynamicResolution(
  currentScale: number,
  avgFrameMs: number,
  minScale: number,
  maxScale: number,
): number {
  if (avgFrameMs > 22) {
    return Number(Math.max(minScale, currentScale - 0.06).toFixed(2));
  }
  if (avgFrameMs < 14 && currentScale < maxScale) {
    return Number(Math.min(maxScale, currentScale + 0.03).toFixed(2));
  }
  return currentScale;
}

export function computeEffectivePixelRatio(
  devicePixelRatio: number,
  config: QualityConfig,
  isSoftwareGl: boolean,
  dynamicScaleOverride?: number,
): number {
  if (isSoftwareGl) return 1;
  const clamped = Math.min(Math.max(1, devicePixelRatio || 1), config.maxPixelRatio);
  const scale = dynamicScaleOverride ?? config.renderScale;
  return Number(Math.max(0.5, clamped * scale).toFixed(2));
}
