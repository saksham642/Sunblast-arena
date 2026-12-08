import React, { useEffect, useState } from 'react';
import type { HudSnapshot } from '../game/arenaEngine';
import { ARENA_BOXES, ARENA_HALF_SIZE } from '../game/shared/arenaMap';
import { WEAPON_ORDER, WEAPONS } from '../game/shared/combatRules';
import type { WeaponId } from '../game/shared/types';

interface ArenaHudProps {
  hud: HudSnapshot;
  muted: boolean;
  onToggleMute: () => void;
  onTogglePause: () => void;
  onSelectWeapon: (w: WeaponId) => void;
  onReload: () => void;
}

function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem < 10 ? '0' : ''}${rem}`;
}

export const ArenaHud: React.FC<ArenaHudProps> = ({
  hud,
  muted,
  onToggleMute,
  onTogglePause,
  onSelectWeapon,
  onReload,
}) => {
  const [ghostHp, setGhostHp] = useState(hud.hp);
  const [copiedRoom, setCopiedRoom] = useState(false);

  // Delayed trailing damage ghost bar for health readability
  useEffect(() => {
    if (hud.hp >= ghostHp) {
      setGhostHp(hud.hp);
      return;
    }
    const timer = window.setTimeout(() => setGhostHp(hud.hp), 380);
    return () => window.clearTimeout(timer);
  }, [hud.hp, ghostHp]);

  const handleCopyInvite = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    const url = `${window.location.origin}${window.location.pathname}?room=${encodeURIComponent(hud.roomId)}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedRoom(true);
    window.setTimeout(() => setCopiedRoom(false), 1800);
  };

  const hpPct = Math.max(0, Math.min(100, (hud.hp / Math.max(1, hud.maxHp)) * 100));
  const ghostPct = Math.max(hpPct, Math.min(100, (ghostHp / Math.max(1, hud.maxHp)) * 100));
  const shieldCells = 5;
  const filledShieldCells = Math.round((hud.shield / Math.max(1, hud.maxShield)) * shieldCells);
  const activeSpec = WEAPONS[hud.weapon];
  const lowHp = hud.alive && hud.hp <= 30;
  const topLeader = hud.standings[0];

  return (
    <div className="fixed inset-0 z-10 pointer-events-none select-none overflow-hidden">
      {/* Peripheral Damage & Low-HP Vignette (never obstructs center) */}
      {(hud.damageFlash > 0.02 || lowHp) && (
        <div
          className="fixed inset-0 pointer-events-none transition-opacity duration-100"
          style={{
            boxShadow: `inset 0 0 ${lowHp ? '110px' : '85px'} rgba(239, 68, 68, ${Math.min(
              0.72,
              Math.max(hud.damageFlash * 0.65, lowHp ? 0.34 : 0),
            )})`,
          }}
        />
      )}

      {/* Exact Center Crosshair & Hitmarker */}
      {hud.alive && (
        <div
          className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none"
          aria-hidden="true"
        >
          <svg viewBox="0 0 48 48" className="w-11 h-11">
            {/* Outer weapon spread reticle */}
            {hud.weapon === 'scatter' ? (
              <circle
                cx="24"
                cy="24"
                r="13"
                fill="none"
                stroke="#ffffff"
                strokeWidth="2"
                strokeOpacity="0.88"
              />
            ) : (
              <>
                <line x1="24" y1="9" x2="24" y2="17" stroke="#ffffff" strokeWidth="2.2" strokeLinecap="round" />
                <line x1="24" y1="31" x2="24" y2="39" stroke="#ffffff" strokeWidth="2.2" strokeLinecap="round" />
                <line x1="9" y1="24" x2="17" y2="24" stroke="#ffffff" strokeWidth="2.2" strokeLinecap="round" />
                <line x1="31" y1="24" x2="39" y2="24" stroke="#ffffff" strokeWidth="2.2" strokeLinecap="round" />
              </>
            )}
            <circle cx="24" cy="24" r="2.2" fill={activeSpec.color} />

            {/* Reload radial progress arc */}
            {hud.reloading && (
              <circle
                cx="24"
                cy="24"
                r="18"
                fill="none"
                stroke="#facc15"
                strokeWidth="3"
                strokeDasharray={`${Math.round(hud.reloadRatio * 113)} 113`}
                transform="rotate(-90 24 24)"
              />
            )}

            {/* Hitmarker X (gold on headshot/KO) */}
            {hud.hitMarker.active && (
              <g
                stroke={hud.hitMarker.headshot || hud.hitMarker.ko ? '#facc15' : '#ffffff'}
                strokeWidth={hud.hitMarker.ko ? '3' : '2.4'}
                strokeLinecap="round"
              >
                <line x1="14" y1="14" x2="20" y2="20" />
                <line x1="34" y1="14" x2="28" y2="20" />
                <line x1="14" y1="34" x2="20" y2="28" />
                <line x1="34" y1="34" x2="28" y2="28" />
              </g>
            )}
          </svg>
        </div>
      )}

      {/* Top-Center Match Scoreboard & Timer Plaque */}
      <div className="fixed top-4 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2">
        <div className="arena-plaque rounded-lg px-4 py-2 flex items-center gap-4 text-xs">
          {hud.mode === 'teams' ? (
            <div className="flex items-center gap-3">
              <div className="flex items-baseline gap-1.5">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#fbbf24]">Sun</span>
                <span className="font-mono-num text-xl font-bold text-white leading-none">{hud.sunScore}</span>
              </div>
              <span className="text-slate-500 font-semibold">/</span>
              <div className="flex items-baseline gap-1.5">
                <span className="font-mono-num text-xl font-bold text-white leading-none">{hud.reefScore}</span>
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#38bdf8]">Reef</span>
              </div>
            </div>
          ) : (
            <div className="flex items-baseline gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">Tags</span>
              <span className="font-mono-num text-xl font-bold text-[#fbbf24] leading-none">
                {hud.tags}
              </span>
              <span className="font-mono-num text-xs text-slate-400">/ {hud.matchTargetTags}</span>
            </div>
          )}

          <div className="h-5 w-px bg-white/15" />

          <div className="font-mono-num text-lg font-bold text-white tracking-tight leading-none">
            {formatClock(hud.matchTimeRemaining)}
          </div>

          <div className="h-5 w-px bg-white/15 hidden sm:block" />

          <div className="hidden sm:flex items-center gap-2 text-slate-300">
            <span className="font-mono-num font-semibold text-[#38bdf8]">{hud.roomId}</span>
            <span aria-hidden="true">·</span>
            <span className="whitespace-nowrap">
              <span className="font-mono-num font-semibold text-white">{hud.humanCount}</span> Online
            </span>
            {topLeader && hud.mode === 'ffa' && (
              <>
                <span aria-hidden="true">·</span>
                <span className="truncate max-w-[110px]">
                  Lead: <strong className="text-white">{topLeader.name}</strong> ({topLeader.tags})
                </span>
              </>
            )}
          </div>
        </div>

        {/* Non-blocking aim hint when pointer is unlocked */}
        {!hud.pointerLocked && hud.alive && (
          <div className="px-3 py-1 rounded bg-[#0d1522]/80 text-[11px] font-medium text-slate-200 border border-white/10">
            Click arena to lock mouse aim · Drag or Q/E to turn
          </div>
        )}

        {/* Dynamic Tag / Pickup Banner */}
        {hud.tagBanner && (
          <div className="px-4 py-1.5 rounded bg-[#f59e0b] text-[#0c1420] font-display text-sm font-bold tracking-wide shadow-md">
            {hud.tagBanner}
          </div>
        )}
      </div>

      {/* Respawn Banner when Tagged Out */}
      {!hud.alive && (
        <div className="fixed inset-x-0 top-1/3 flex justify-center">
          <div className="arena-plaque-warm rounded-lg px-6 py-4 text-center">
            <div className="font-display text-xl font-bold text-[#fbbf24] tracking-wide">
              TAGGED OUT
            </div>
            <div className="font-mono-num text-sm text-slate-200 mt-1">
              Respawning in {hud.respawnTimer.toFixed(1)}s
            </div>
          </div>
        </div>
      )}

      {/* Top-Right Compact Utility Buttons + Live Tag Feed */}
      <div className="fixed top-4 right-4 flex flex-col items-end gap-2.5">
        <div className="flex items-center gap-2 pointer-events-auto">
          <button
            type="button"
            tabIndex={-1}
            onClick={handleCopyInvite}
            aria-label="Copy multiplayer room invite link"
            className="arena-plaque h-10 px-3 rounded-lg text-xs font-semibold text-slate-100 hover:border-[#38bdf8] transition-colors cursor-pointer whitespace-nowrap"
          >
            {copiedRoom ? 'Link Copied' : `Invite · ${hud.roomId}`}
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            title="Mute [M]"
            className="arena-plaque w-10 h-10 rounded-lg flex items-center justify-center text-slate-100 hover:border-[#fbbf24] transition-colors cursor-pointer"
          >
            <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M11 5L6 9H2v6h4l5 4V5z" />
              {muted ? (
                <path d="M22 9l-6 6M16 9l6 6" stroke="#f87171" />
              ) : (
                <path d="M15.5 8.5a5 5 0 010 7M19 5a9 9 0 010 14" stroke="#38bdf8" />
              )}
            </svg>
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onTogglePause();
            }}
            aria-label="Pause game"
            title="Pause [P]"
            className="arena-plaque w-10 h-10 rounded-lg flex items-center justify-center text-slate-100 hover:border-[#fbbf24] transition-colors cursor-pointer"
          >
            <svg viewBox="0 0 24 24" className="w-5 h-5" fill="currentColor">
              <rect x="6" y="5" width="4" height="14" rx="1" />
              <rect x="14" y="5" width="4" height="14" rx="1" />
            </svg>
          </button>
        </div>

        {/* Live Tag Feed */}
        {hud.killFeed.length > 0 && (
          <div className="flex flex-col items-end gap-1 max-w-[260px]">
            {hud.killFeed.slice(0, 3).map((item) => (
              <div
                key={item.id}
                className="px-2.5 py-1 rounded bg-[#0d1522]/82 border border-white/10 text-[11px] text-slate-200 whitespace-nowrap"
              >
                <span className="font-semibold text-[#fbbf24]">{item.attackerName}</span>
                <span className="text-slate-400 mx-1.5">{item.headshot ? 'critted' : 'tagged'}</span>
                <span className="font-semibold text-[#38bdf8]">{item.victimName}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Bottom-Left Cluster: Arena Radar Minimap + Vitality & Shield */}
      <div className="fixed bottom-4 left-4 flex items-end gap-3">
        {/* Live 2D Arena Radar Minimap projecting real ARENA_BOXES geometry */}
        <div className="hidden sm:block arena-plaque rounded-lg p-1.5">
          <svg
            viewBox={`${-ARENA_HALF_SIZE} ${-ARENA_HALF_SIZE} ${ARENA_HALF_SIZE * 2} ${ARENA_HALF_SIZE * 2}`}
            className="w-28 h-28 rounded bg-[#142032]"
            aria-label="Arena minimap"
          >
            {/* Court perimeter */}
            <rect
              x={-ARENA_HALF_SIZE}
              y={-ARENA_HALF_SIZE}
              width={ARENA_HALF_SIZE * 2}
              height={ARENA_HALF_SIZE * 2}
              fill="#142032"
              stroke="rgba(255,255,255,0.18)"
              strokeWidth="1.2"
            />
            {/* Real Arena Structures */}
            {ARENA_BOXES.map((b) => (
              <rect
                key={b.id}
                x={b.minX}
                y={b.minZ}
                width={b.maxX - b.minX}
                height={b.maxZ - b.minZ}
                fill={
                  b.theme === 'sun'
                    ? 'rgba(245, 158, 11, 0.35)'
                    : b.theme === 'reef'
                      ? 'rgba(6, 182, 212, 0.35)'
                      : 'rgba(148, 163, 184, 0.32)'
                }
                stroke="rgba(255,255,255,0.22)"
                strokeWidth="0.6"
              />
            ))}
            {/* Live Combatants */}
            {hud.minimapActors
              .filter((a) => a.alive)
              .map((a) => (
                <g key={a.id} transform={`translate(${a.x}, ${a.z})`}>
                  {a.isLocal ? (
                    <polygon
                      points="0,-4.2 3,3.2 -3,3.2"
                      fill="#facc15"
                      stroke="#0c1420"
                      strokeWidth="0.9"
                      transform={`rotate(${(-a.yaw * 180) / Math.PI})`}
                    />
                  ) : (
                    <circle r="2.5" fill={a.color} stroke="#0c1420" strokeWidth="0.8" />
                  )}
                </g>
              ))}
          </svg>
        </div>

        {/* Vitality & Shield Plaque */}
        <div className="arena-plaque rounded-lg px-4 py-3 min-w-[210px]">
          {/* Shield Discrete Cells */}
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-1.5">
              <svg viewBox="0 0 24 24" className="w-4 h-4 text-[#38bdf8]" fill="currentColor" aria-hidden="true">
                <path d="M12 2L4 5v6c0 5.25 3.4 10.15 8 11.5 4.6-1.35 8-6.25 8-11.5V5l-8-3z" />
              </svg>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">Shield</span>
            </div>
            <span className="font-mono-num text-sm font-bold text-[#38bdf8]">{hud.shield}</span>
          </div>
          <div className="grid grid-cols-5 gap-1 mb-3">
            {Array.from({ length: shieldCells }).map((_, idx) => (
              <div
                key={idx}
                className="h-2 rounded-xs"
                style={{
                  backgroundColor: idx < filledShieldCells ? '#38bdf8' : 'rgba(148, 163, 184, 0.2)',
                }}
              />
            ))}
          </div>

          {/* Health Continuous Bar with Trailing Damage Ghost */}
          <div className="flex items-baseline justify-between mb-1.5">
            <div className="flex items-center gap-1.5">
              <svg viewBox="0 0 24 24" className="w-4 h-4 text-[#22c55e]" fill="currentColor" aria-hidden="true">
                <path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z" />
              </svg>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">Health</span>
            </div>
            <span
              className={`font-mono-num text-2xl font-bold leading-none ${
                lowHp ? 'text-[#f87171]' : 'text-white'
              }`}
            >
              {hud.hp}
            </span>
          </div>
          <div className="relative h-2.5 w-full rounded-xs bg-slate-800 overflow-hidden">
            <div
              className="absolute inset-y-0 left-0 bg-[#f87171] transition-all duration-300"
              style={{ width: `${ghostPct}%` }}
            />
            <div
              className="absolute inset-y-0 left-0 transition-all duration-100"
              style={{
                width: `${hpPct}%`,
                backgroundColor: lowHp ? '#ef4444' : '#22c55e',
              }}
            />
          </div>
        </div>
      </div>

      {/* Bottom-Right Cluster: Active Ammo & 3-Blaster Selector */}
      <div className="fixed bottom-4 right-4 flex flex-col items-end gap-2">
        <div className="arena-plaque rounded-lg px-4 py-2.5 flex items-center gap-4">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
              {activeSpec.name}
            </div>
            <div className="text-[11px] text-slate-400">
              {hud.reloading ? 'Reloading...' : activeSpec.role}
            </div>
          </div>

          <div className="h-8 w-px bg-white/15" />

          <div className="flex items-baseline gap-1.5">
            <span
              className="font-mono-num text-3xl font-bold leading-none"
              style={{ color: hud.ammo <= Math.ceil(hud.magSize * 0.25) ? '#fbbf24' : '#ffffff' }}
            >
              {hud.ammo}
            </span>
            <span className="font-mono-num text-xs text-slate-400">/ {hud.magSize}</span>
          </div>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onReload();
            }}
            aria-label="Reload blaster"
            className="pointer-events-auto px-2.5 py-1.5 rounded bg-white/10 hover:bg-white/20 text-[11px] font-mono-num font-bold text-slate-100 cursor-pointer"
          >
            [R]
          </button>
        </div>

        {/* 3-Blaster Selector Strip */}
        <div className="flex items-center gap-1.5 pointer-events-auto">
          {WEAPON_ORDER.map((wId) => {
            const spec = WEAPONS[wId];
            const active = hud.weapon === wId;
            return (
              <button
                key={wId}
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onSelectWeapon(wId);
                }}
                className={`px-3 py-1.5 rounded-md text-left transition-colors cursor-pointer border ${
                  active
                    ? 'bg-[#172334] border-[#fbbf24] text-white'
                    : 'bg-[#0d1522]/82 border-white/12 text-slate-300 hover:text-white'
                }`}
              >
                <div className="flex items-center gap-1.5 whitespace-nowrap">
                  <span className="font-mono-num text-[11px] font-bold" style={{ color: spec.color }}>
                    [{spec.key}]
                  </span>
                  <span className="text-xs font-semibold">
                    {wId === 'pulse' ? 'Pulse' : wId === 'scatter' ? 'Scatter' : 'Rail'}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
