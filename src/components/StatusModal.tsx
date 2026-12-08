import React from 'react';
import type { GamePhase, MatchResultsSnapshot } from '../game/shared/types';
import type { QualityPreset, ResolvedQualityTier } from '../game/shared/qualitySettings';
import { WEAPON_SKIN_ORDER, WEAPON_SKINS, type WeaponSkinId } from '../game/shared/weaponSkins';

interface StatusModalProps {
  phase: GamePhase;
  results: MatchResultsSnapshot | null;
  roomId: string;
  qualityPreset: QualityPreset;
  activeQualityTier: ResolvedQualityTier;
  weaponSkin: WeaponSkinId;
  onQualityChange: (q: QualityPreset) => void;
  onSkinChange: (s: WeaponSkinId) => void;
  onResume: () => void;
  onRematch: () => void;
  onReturnTitle: () => void;
}

const QUALITY_OPTIONS: Array<{ id: QualityPreset; label: string }> = [
  { id: 'auto', label: 'Auto' },
  { id: 'low', label: 'Low' },
  { id: 'medium', label: 'Med' },
  { id: 'high', label: 'High' },
];

export const StatusModal: React.FC<StatusModalProps> = ({
  phase,
  results,
  roomId,
  qualityPreset,
  activeQualityTier,
  weaponSkin,
  onQualityChange,
  onSkinChange,
  onResume,
  onRematch,
  onReturnTitle,
}) => {
  if (phase === 'paused') {
    return (
      <div
        className="fixed inset-0 z-30 flex items-center justify-center p-4"
        style={{ backgroundColor: 'rgba(8, 13, 22, 0.72)' }}
        role="dialog"
        aria-modal="true"
        aria-label="Game paused"
      >
        <div className="arena-plaque-warm rounded-xl w-full max-w-sm p-6 text-center">
          <h2 className="font-display text-3xl font-bold text-white tracking-tight mb-1">
            PAUSED
          </h2>
          <p className="text-xs text-slate-300 mb-5">
            Arena Room <span className="font-mono-num font-bold text-[#38bdf8]">{roomId}</span>
          </p>

          <div className="text-left mb-4">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs font-medium text-slate-300">Blaster Skin</span>
              <span className="text-[11px] font-semibold text-[#fbbf24]">
                {WEAPON_SKINS[weaponSkin].name}
              </span>
            </div>
            <div className="grid grid-cols-6 gap-1.5 p-1.5 rounded-lg bg-[#0d1522] border border-white/15">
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
                    className={`h-8 rounded-md transition-transform cursor-pointer ${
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

          <div className="text-left mb-5">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs font-medium text-slate-300">Graphics Quality</span>
              <span className="text-[11px] text-slate-400">
                Active: {activeQualityTier === 'low' ? 'Low' : activeQualityTier === 'medium' ? 'Med' : 'High'}
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-[#0d1522] border border-white/15">
              {QUALITY_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onQualityChange(opt.id)}
                  className={`h-8 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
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

          <div className="space-y-2.5">
            <button
              type="button"
              onClick={onResume}
              className="w-full h-11 rounded-lg bg-[#f59e0b] hover:bg-[#fbbf24] text-[#0c1420] font-display text-base font-bold tracking-wide transition-colors cursor-pointer"
            >
              RESUME MATCH
            </button>
            <button
              type="button"
              onClick={onRematch}
              className="w-full h-11 rounded-lg bg-[#192638] hover:bg-[#23344d] border border-white/15 text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              Restart Match
            </button>
            <button
              type="button"
              onClick={onReturnTitle}
              className="w-full h-11 rounded-lg bg-transparent hover:bg-white/10 border border-white/15 text-slate-200 text-sm font-semibold transition-colors cursor-pointer"
            >
              Back to Title
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (phase === 'gameover' && results) {
    const accuracy =
      results.localShotsFired > 0
        ? Math.round((results.localShotsHit / results.localShotsFired) * 100)
        : 0;
    const isVictory =
      results.mode === 'ffa'
        ? results.localRank === 1
        : results.standings.find((s) => s.id === results.localId)?.team === results.winnerTeam;

    return (
      <div
        className="fixed inset-0 z-30 flex items-center justify-center p-4"
        style={{ backgroundColor: 'rgba(8, 13, 22, 0.78)' }}
        role="dialog"
        aria-modal="true"
        aria-label="Match results"
      >
        <div className="arena-plaque-warm rounded-xl w-full max-w-lg p-6">
          <div className="text-center mb-5">
            <h2
              className={`font-display text-3xl sm:text-4xl font-bold tracking-tight ${
                isVictory ? 'text-[#fbbf24]' : 'text-[#38bdf8]'
              }`}
            >
              {isVictory ? 'ARENA VICTORY' : 'MATCH COMPLETE'}
            </h2>
            <p className="text-sm text-slate-200 mt-1">
              Winner: <strong className="text-white">{results.winnerName}</strong>
              {results.mode === 'teams' && (
                <span className="font-mono-num text-slate-300 ml-2">
                  (<span className="text-[#f87171] font-semibold">Red {results.sunScore}</span> –{' '}
                  <span className="text-[#60a5fa] font-semibold">{results.reefScore} Blue</span>)
                </span>
              )}
            </p>
          </div>

          {/* 3 Tabular Mastery Metrics */}
          <div className="grid grid-cols-3 gap-2.5 mb-5">
            <div className="rounded-lg bg-[#0d1522] border border-white/10 p-3 text-center">
              <div className="text-[11px] uppercase tracking-wider text-slate-400">Rank</div>
              <div className="font-mono-num text-2xl font-bold text-[#fbbf24]">#{results.localRank}</div>
            </div>
            <div className="rounded-lg bg-[#0d1522] border border-white/10 p-3 text-center">
              <div className="text-[11px] uppercase tracking-wider text-slate-400">Kills</div>
              <div className="font-mono-num text-2xl font-bold text-white">{results.localTags}</div>
            </div>
            <div className="rounded-lg bg-[#0d1522] border border-white/10 p-3 text-center">
              <div className="text-[11px] uppercase tracking-wider text-slate-400">Accuracy</div>
              <div className="font-mono-num text-2xl font-bold text-[#38bdf8]">{accuracy}%</div>
            </div>
          </div>

          {/* Compact Standings Table */}
          <div className="rounded-lg bg-[#0d1522] border border-white/10 overflow-y-auto max-h-60 mb-5">
            <table className="w-full text-xs text-left">
              <thead className="bg-white/5 text-slate-400 uppercase text-[10px]">
                <tr>
                  <th className="py-2 px-3">#</th>
                  <th className="py-2 px-3">Player</th>
                  <th className="py-2 px-3 text-right">Kills</th>
                  <th className="py-2 px-3 text-right">Best Streak</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {results.standings.slice(0, results.mode === 'teams' ? 8 : 10).map((row, idx) => (
                  <tr
                    key={row.id}
                    className={row.id === results.localId ? 'bg-[#f59e0b]/15 text-white font-semibold' : 'text-slate-200'}
                  >
                    <td className="py-1.5 px-3 font-mono-num">{idx + 1}</td>
                    <td className="py-1.5 px-3">
                      {results.mode === 'teams' && (
                        <span
                          className={`inline-block text-[10px] font-bold uppercase mr-2 ${
                            row.team === 'sun' ? 'text-[#f87171]' : 'text-[#60a5fa]'
                          }`}
                        >
                          {row.team === 'sun' ? 'RED' : 'BLUE'}
                        </span>
                      )}
                      {row.name}
                      {row.isBot ? <span className="text-slate-400 ml-1.5 text-[10px]">BOT</span> : null}
                    </td>
                    <td className="py-1.5 px-3 text-right font-mono-num font-bold">{row.tags}</td>
                    <td className="py-1.5 px-3 text-right font-mono-num text-slate-300">{row.bestStreak}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              data-start="true"
              onClick={onRematch}
              className="h-11 rounded-lg bg-[#f59e0b] hover:bg-[#fbbf24] text-[#0c1420] font-display text-base font-bold tracking-wide transition-colors cursor-pointer"
            >
              PLAY AGAIN
            </button>
            <button
              type="button"
              onClick={onReturnTitle}
              className="h-11 rounded-lg bg-[#192638] hover:bg-[#23344d] border border-white/15 text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              Back to Title
            </button>
          </div>
        </div>
      </div>
    );
  }

  return null;
};
