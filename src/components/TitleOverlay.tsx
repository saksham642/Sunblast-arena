import React from 'react';
import type { GameMode } from '../game/shared/types';
import type { QualityPreset, ResolvedQualityTier } from '../game/shared/qualitySettings';
import { WEAPON_SKIN_ORDER, WEAPON_SKINS, type WeaponSkinId } from '../game/shared/weaponSkins';

interface TitleOverlayProps {
  playerName: string;
  roomId: string;
  mode: GameMode;
  matchDurationSec: number;
  qualityPreset: QualityPreset;
  activeQualityTier: ResolvedQualityTier;
  weaponSkin: WeaponSkinId;
  onPlayerNameChange: (v: string) => void;
  onRoomIdChange: (v: string) => void;
  onModeChange: (m: GameMode) => void;
  onMatchDurationChange: (sec: number) => void;
  onQualityChange: (q: QualityPreset) => void;
  onSkinChange: (s: WeaponSkinId) => void;
  onStart: () => void;
}

const QUALITY_OPTIONS: Array<{ id: QualityPreset; label: string }> = [
  { id: 'auto', label: 'Auto' },
  { id: 'low', label: 'Low' },
  { id: 'medium', label: 'Med' },
  { id: 'high', label: 'High' },
];

const SOLO_DURATION_OPTIONS: Array<{ sec: number; label: string }> = [
  { sec: 150, label: '2:30' },
  { sec: 180, label: '3:00' },
  { sec: 240, label: '4:00' },
  { sec: 300, label: '5:00' },
];

export const TitleOverlay: React.FC<TitleOverlayProps> = ({
  playerName,
  roomId,
  mode,
  matchDurationSec,
  qualityPreset,
  activeQualityTier,
  weaponSkin,
  onPlayerNameChange,
  onRoomIdChange,
  onModeChange,
  onMatchDurationChange,
  onQualityChange,
  onSkinChange,
  onStart,
}) => {
  const activeSkinSpec = WEAPON_SKINS[weaponSkin];
  return (
    <div
      className="fixed inset-0 z-20 flex flex-col justify-between pointer-events-none"
      style={{
        background:
          'linear-gradient(95deg, rgba(11, 18, 30, 0.88) 0%, rgba(11, 18, 30, 0.62) 38%, rgba(11, 18, 30, 0.08) 70%, rgba(11, 18, 30, 0) 100%)',
      }}
    >
      {/* Left-third anchored title lockup & compact lobby controls */}
      <div className="flex-1 flex items-center px-6 sm:px-12 lg:px-16">
        <div className="w-full max-w-[420px] pointer-events-auto">
          {/* Bespoke Inline SVG Sport-Arena Crest & Title Lockup */}
          <div className="flex items-center gap-4 mb-4">
            <svg
              viewBox="0 0 64 64"
              className="w-14 h-14 shrink-0"
              aria-hidden="true"
            >
              <polygon
                points="32,3 58,18 58,46 32,61 6,46 6,18"
                fill="#111b2c"
                stroke="#f59e0b"
                strokeWidth="3"
              />
              <polygon
                points="32,11 49,21 49,43 32,53 15,43 15,21"
                fill="none"
                stroke="#38bdf8"
                strokeWidth="2"
                strokeOpacity="0.8"
              />
              <circle cx="32" cy="32" r="9" fill="#f59e0b" />
              <path d="M32 14 L35 22 L29 22 Z" fill="#fef08a" />
              <path d="M32 50 L35 42 L29 42 Z" fill="#fef08a" />
              <path d="M14 32 L22 29 L22 35 Z" fill="#38bdf8" />
              <path d="M50 32 L42 29 L42 35 Z" fill="#38bdf8" />
            </svg>
            <div>
              <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-white leading-[0.95] hud-text-shadow">
                SUNBLAST
                <span className="block text-[#fbbf24]">ARENA</span>
              </h1>
            </div>
          </div>

          <p className="text-sm text-slate-200/90 leading-snug mb-4 max-w-[38ch]">
            All-ages 3D multiplayer FPS arena. Scope in with three tactical weapons and dominate Solo Master or 4v4 Team Clash.
          </p>

          {/* Compact Match Setup Controls */}
          <div className="space-y-2.5 mb-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="callsign-input"
                  className="block text-xs font-medium text-slate-300 mb-1"
                >
                  Player Name
                </label>
                <input
                  id="callsign-input"
                  type="text"
                  maxLength={16}
                  value={playerName}
                  onChange={(e) => onPlayerNameChange(e.target.value)}
                  placeholder="Blaster"
                  className="w-full h-10 px-3.5 rounded-lg bg-[#0d1522]/90 border border-white/20 text-sm font-medium text-white placeholder-slate-400 focus:outline-none focus:border-[#f59e0b]"
                />
              </div>

              <div>
                <label
                  htmlFor="room-input"
                  className="block text-xs font-medium text-slate-300 mb-1"
                >
                  Arena Room
                </label>
                <input
                  id="room-input"
                  type="text"
                  maxLength={12}
                  value={roomId}
                  onChange={(e) => onRoomIdChange(e.target.value.toUpperCase())}
                  placeholder="SUN-01"
                  className="w-full h-10 px-3.5 rounded-lg bg-[#0d1522]/90 border border-white/20 text-sm font-mono-num font-bold tracking-wider text-[#38bdf8] placeholder-slate-400 focus:outline-none focus:border-[#38bdf8]"
                />
              </div>
            </div>

            {/* Segmented Mode Switcher */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs font-medium text-slate-300">Battle Mode</span>
                <span className="text-[11px] font-semibold text-slate-300">
                  {mode === 'teams' ? '4v4 · First to 60 Kills' : 'Up to 30 Players · Most Kills Wins'}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-[#0d1522]/90 border border-white/15">
                <button
                  type="button"
                  onClick={() => onModeChange('ffa')}
                  className={`h-9 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    mode === 'ffa'
                      ? 'bg-[#f59e0b] text-[#0c1420]'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Solo Master
                </button>
                <button
                  type="button"
                  onClick={() => onModeChange('teams')}
                  className={`h-9 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    mode === 'teams'
                      ? 'bg-gradient-to-r from-[#ef4444] to-[#3b82f6] text-white'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Team Clash (Red vs Blue)
                </button>
              </div>
            </div>

            {/* Solo Master Match Time Picker (2:30 - 5:00) */}
            {mode === 'ffa' && (
              <div>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs font-medium text-slate-300">Match Time</span>
                  <span className="text-[11px] text-slate-400">2:30 – 5:00 · Highest Kills Wins</span>
                </div>
                <div className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-[#0d1522]/90 border border-white/15">
                  {SOLO_DURATION_OPTIONS.map((opt) => (
                    <button
                      key={opt.sec}
                      type="button"
                      onClick={() => onMatchDurationChange(opt.sec)}
                      className={`h-8 rounded-md font-mono-num text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                        matchDurationSec === opt.sec
                          ? 'bg-[#fbbf24] text-[#0c1420]'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Animated Blaster Skin Swatch Picker */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-xs font-medium text-slate-300">Animated Blaster Skin</span>
                <span className="text-[11px] font-semibold text-[#fbbf24]">
                  {activeSkinSpec.name}
                </span>
              </div>
              <div className="grid grid-cols-6 gap-1.5 p-1.5 rounded-lg bg-[#0d1522]/90 border border-white/15">
                {WEAPON_SKIN_ORDER.map((skinId) => {
                  const spec = WEAPON_SKINS[skinId];
                  const selected = weaponSkin === skinId;
                  return (
                    <button
                      key={skinId}
                      type="button"
                      onClick={() => onSkinChange(skinId)}
                      aria-label={`Select ${spec.name} blaster skin`}
                      aria-pressed={selected}
                      title={spec.name}
                      className={`h-8 rounded-md transition-transform cursor-pointer relative ${
                        selected
                          ? 'ring-2 ring-white scale-[1.04]'
                          : 'opacity-80 hover:opacity-100 border border-white/20'
                      }`}
                      style={{ background: spec.swatchGradient }}
                    />
                  );
                })}
              </div>
            </div>

            {/* Compact Graphics Preset Selector */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-xs font-medium text-slate-300">Graphics Quality</span>
                <span className="text-[11px] text-slate-400">
                  {qualityPreset === 'auto'
                    ? `Auto (${activeQualityTier === 'low' ? 'Low' : activeQualityTier === 'medium' ? 'Med' : 'High'})`
                    : activeQualityTier === 'low'
                      ? 'Max FPS'
                      : activeQualityTier === 'medium'
                        ? 'Balanced'
                        : 'Full Detail'}
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-[#0d1522]/90 border border-white/15">
                {QUALITY_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onQualityChange(opt.id)}
                    className={`h-8 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                      qualityPreset === opt.id
                        ? 'bg-white text-[#0c1420]'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Primary Start CTA */}
          <button
            type="button"
            data-start="true"
            onClick={onStart}
            className="w-full h-12 px-6 rounded-lg bg-[#f59e0b] hover:bg-[#fbbf24] active:translate-y-[1px] text-[#0c1420] font-display text-lg font-bold tracking-wide transition-colors cursor-pointer shadow-lg"
          >
            ENTER ARENA
          </button>
        </div>
      </div>

      {/* Bottom safe-margin flat control hint */}
      <div className="px-6 sm:px-12 lg:px-16 pb-5 text-xs text-slate-200/85 hud-text-shadow flex flex-wrap items-center gap-x-3 gap-y-1">
        <span>WASD Move</span>
        <span aria-hidden="true">·</span>
        <span>Space Jump</span>
        <span aria-hidden="true">·</span>
        <span>Left-Click Fire</span>
        <span aria-hidden="true">·</span>
        <span>Right-Click / V Scope</span>
        <span aria-hidden="true">·</span>
        <span>1–3 Weapons</span>
        <span aria-hidden="true">·</span>
        <span>T Skin</span>
        <span aria-hidden="true">·</span>
        <span>R Reload</span>
        <span aria-hidden="true">·</span>
        <span>P Pause</span>
      </div>
    </div>
  );
};
