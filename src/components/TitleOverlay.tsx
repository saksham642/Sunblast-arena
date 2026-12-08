import React from 'react';
import type { GameMode } from '../game/shared/types';
import type { QualityPreset, ResolvedQualityTier } from '../game/shared/qualitySettings';

interface TitleOverlayProps {
  playerName: string;
  roomId: string;
  mode: GameMode;
  qualityPreset: QualityPreset;
  activeQualityTier: ResolvedQualityTier;
  onPlayerNameChange: (v: string) => void;
  onRoomIdChange: (v: string) => void;
  onModeChange: (m: GameMode) => void;
  onQualityChange: (q: QualityPreset) => void;
  onStart: () => void;
}

const QUALITY_OPTIONS: Array<{ id: QualityPreset; label: string }> = [
  { id: 'auto', label: 'Auto' },
  { id: 'low', label: 'Low' },
  { id: 'medium', label: 'Med' },
  { id: 'high', label: 'High' },
];

export const TitleOverlay: React.FC<TitleOverlayProps> = ({
  playerName,
  roomId,
  mode,
  qualityPreset,
  activeQualityTier,
  onPlayerNameChange,
  onRoomIdChange,
  onModeChange,
  onQualityChange,
  onStart,
}) => {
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

          <p className="text-sm sm:text-[15px] text-slate-200/90 leading-relaxed mb-5 max-w-[36ch]">
            All-ages 3D multiplayer blaster arena. Launch across sunlit canyon decks, swap three sport blasters, and tag opponents to claim the crown.
          </p>

          {/* Compact Match Setup Controls */}
          <div className="space-y-3 mb-5">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="callsign-input"
                  className="block text-xs font-medium text-slate-300 mb-1.5"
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
                  className="w-full h-11 px-3.5 rounded-lg bg-[#0d1522]/90 border border-white/20 text-sm font-medium text-white placeholder-slate-400 focus:outline-none focus:border-[#f59e0b]"
                />
              </div>

              <div>
                <label
                  htmlFor="room-input"
                  className="block text-xs font-medium text-slate-300 mb-1.5"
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
                  className="w-full h-11 px-3.5 rounded-lg bg-[#0d1522]/90 border border-white/20 text-sm font-mono-num font-bold tracking-wider text-[#38bdf8] placeholder-slate-400 focus:outline-none focus:border-[#38bdf8]"
                />
              </div>
            </div>

            {/* Segmented Mode Switcher */}
            <div>
              <span className="block text-xs font-medium text-slate-300 mb-1.5">
                Battle Mode
              </span>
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
                  Free-For-All (15 Tags)
                </button>
                <button
                  type="button"
                  onClick={() => onModeChange('teams')}
                  className={`h-9 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    mode === 'teams'
                      ? 'bg-[#06b6d4] text-[#08131d]'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Team Clash (Sun vs Reef)
                </button>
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
        <span>Click Aim &amp; Fire</span>
        <span aria-hidden="true">·</span>
        <span>1–3 Switch Blaster</span>
        <span aria-hidden="true">·</span>
        <span>R Reload</span>
        <span aria-hidden="true">·</span>
        <span>P Pause</span>
      </div>
    </div>
  );
};
