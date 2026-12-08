import React, { useEffect, useState } from 'react';
import type { HudSnapshot } from '../game/arenaEngine';
import { ARENA_BOXES, ARENA_HALF_SIZE } from '../game/shared/arenaMap';
import { WEAPON_ORDER, WEAPONS } from '../game/shared/combatRules';
import { WEAPON_SKINS } from '../game/shared/weaponSkins';
import type { WeaponId } from '../game/shared/types';

interface ArenaHudProps {
  hud: HudSnapshot;
  muted: boolean;
  onToggleMute: () => void;
  onTogglePause: () => void;
  onSelectWeapon: (w: WeaponId) => void;
  onCycleSkin: () => void;
  onToggleScope: () => void;
  onReload: () => void;
}

const StaticArenaMapLayer = React.memo(function StaticArenaMapLayer() {
  return (
    <>
      <rect
        x={-ARENA_HALF_SIZE}
        y={-ARENA_HALF_SIZE}
        width={ARENA_HALF_SIZE * 2}
        height={ARENA_HALF_SIZE * 2}
        fill="#142032"
        stroke="rgba(255,255,255,0.18)"
        strokeWidth="1.2"
      />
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
    </>
  );
});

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
  onCycleSkin,
  onToggleScope,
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
    const url = `${window.location.origin}${window.location.pathname}?room=${encodeURIComponent(hud.roomId)}&mode=${hud.mode}`;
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

      {/* Full-Screen Optical Scope Lens Overlay (2x Pulse Carbine ACOG / 4x Solar Rail Sniper) */}
      {hud.alive && hud.scoped && (hud.weapon === 'pulse' || hud.weapon === 'rail') && (
        <div
          className="fixed inset-0 pointer-events-none flex items-center justify-center"
          aria-hidden="true"
        >
          {/* Matte black optical housing vignette */}
          <div
            className="absolute inset-0"
            style={{
              background:
                hud.weapon === 'rail'
                  ? 'radial-gradient(circle at center, rgba(16, 40, 52, 0.05) 0%, rgba(12, 32, 42, 0.08) 32%, rgba(4, 7, 12, 0.94) 41%, rgba(2, 4, 8, 0.99) 55%)'
                  : 'radial-gradient(circle at center, rgba(14, 38, 46, 0.04) 0%, rgba(12, 32, 40, 0.09) 38%, rgba(5, 9, 15, 0.88) 49%, rgba(3, 6, 10, 0.96) 66%)',
            }}
          />
          {/* Crisp Mil-Dot Tactical Scope Reticle */}
          <svg
            viewBox="0 0 600 600"
            className="relative w-[min(86vmin,760px)] h-[min(86vmin,760px)]"
          >
            {/* Outer optical tube bezel */}
            <circle
              cx="300"
              cy="300"
              r={hud.weapon === 'rail' ? 242 : 262}
              fill="none"
              stroke="#0a0f18"
              strokeWidth="12"
            />
            <circle
              cx="300"
              cy="300"
              r={hud.weapon === 'rail' ? 236 : 256}
              fill="none"
              stroke="rgba(148, 163, 184, 0.25)"
              strokeWidth="1.5"
            />

            {/* Outer thick stadia posts */}
            <line x1="40" y1="300" x2="215" y2="300" stroke="#090d14" strokeWidth="3.2" />
            <line x1="385" y1="300" x2="560" y2="300" stroke="#090d14" strokeWidth="3.2" />
            <line x1="300" y1="385" x2="300" y2="560" stroke="#090d14" strokeWidth="3.2" />
            {hud.weapon === 'rail' && (
              <line x1="300" y1="40" x2="300" y2="215" stroke="#090d14" strokeWidth="2.8" />
            )}

            {/* Fine inner hairlines */}
            <line x1="215" y1="300" x2="292" y2="300" stroke="#0f172a" strokeWidth="1.2" />
            <line x1="308" y1="300" x2="385" y2="300" stroke="#0f172a" strokeWidth="1.2" />
            <line x1="300" y1="215" x2="300" y2="292" stroke="#0f172a" strokeWidth="1.2" />
            <line x1="300" y1="308" x2="300" y2="385" stroke="#0f172a" strokeWidth="1.2" />

            {/* Mil-dot windage & elevation ballistic hash marks */}
            {[-64, -44, -24, 24, 44, 64].map((off) => (
              <g key={`h_${off}`} stroke="#0f172a" strokeWidth="1.2">
                <line x1={300 + off} y1="295" x2={300 + off} y2="305" />
                <line x1="295" y1={300 + off} x2="305" y2={300 + off} />
              </g>
            ))}

            {/* Illuminated tactical center dot / chevron */}
            {hud.weapon === 'pulse' ? (
              <path
                d="M293 305 L300 298 L307 305"
                fill="none"
                stroke="#ef4444"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ) : null}
            <circle cx="300" cy="300" r="2.6" fill="#ef4444" />

            {/* Hitmarker inside scope */}
            {hud.hitMarker.active && (
              <g
                stroke={hud.hitMarker.headshot || hud.hitMarker.ko ? '#facc15' : '#ffffff'}
                strokeWidth={hud.hitMarker.ko ? '3.2' : '2.4'}
                strokeLinecap="round"
              >
                <line x1="286" y1="286" x2="294" y2="294" />
                <line x1="314" y1="286" x2="306" y2="294" />
                <line x1="286" y1="314" x2="294" y2="306" />
                <line x1="314" y1="314" x2="306" y2="306" />
              </g>
            )}

            {/* Subtle zoom readout inside lower optic */}
            <text
              x="300"
              y={hud.weapon === 'rail' ? '485' : '500'}
              textAnchor="middle"
              fill="rgba(226, 232, 240, 0.72)"
              fontSize="13"
              fontFamily="JetBrains Mono, monospace"
              fontWeight="700"
              letterSpacing="2"
            >
              {hud.weapon === 'rail' ? '4.0x SNIPER OPTIC' : '2.0x TACTICAL OPTIC'}
            </text>
          </svg>
        </div>
      )}

      {/* Realistic Dynamic Tactical Crosshair (Hipfire + Scatter 1.4x Reflex Sight) */}
      {hud.alive && !(hud.scoped && (hud.weapon === 'pulse' || hud.weapon === 'rail')) && (
        (() => {
          const gap = 4.5 + hud.crosshairSpread * 11;
          const arm = hud.weapon === 'rail' ? 9 : 7.5;
          const scatterR = hud.scoped ? 10.5 : 14 + hud.crosshairSpread * 8;
          return (
            <div
              className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            >
              <svg viewBox="0 0 64 64" className="w-16 h-16">
                {hud.weapon === 'scatter' ? (
                  <>
                    {/* Crisp shotgun choke ring with dark outline for sunlit readability */}
                    <circle
                      cx="32"
                      cy="32"
                      r={scatterR}
                      fill="none"
                      stroke="rgba(8, 12, 20, 0.78)"
                      strokeWidth="3"
                      strokeDasharray="9 5"
                    />
                    <circle
                      cx="32"
                      cy="32"
                      r={scatterR}
                      fill="none"
                      stroke={hud.scoped ? '#f87171' : '#f8fafc'}
                      strokeWidth="1.5"
                      strokeDasharray="9 5"
                    />
                    <circle cx="32" cy="32" r={hud.scoped ? '2' : '1.5'} fill="#ef4444" />
                  </>
                ) : (
                  <>
                    {/* Dark contrast outline under hairlines */}
                    <g stroke="rgba(8, 12, 20, 0.8)" strokeWidth="3.2" strokeLinecap="square">
                      <line x1="32" y1={32 - gap - arm} x2="32" y2={32 - gap} />
                      <line x1="32" y1={32 + gap} x2="32" y2={32 + gap + arm} />
                      <line x1={32 - gap - arm} y1="32" x2={32 - gap} y2="32" />
                      <line x1={32 + gap} y1="32" x2={32 + gap + arm} y2="32" />
                    </g>
                    {/* Crisp 1.4px tactical crosshair ticks */}
                    <g stroke="#f8fafc" strokeWidth="1.4" strokeLinecap="square">
                      <line x1="32" y1={32 - gap - arm} x2="32" y2={32 - gap} />
                      <line x1="32" y1={32 + gap} x2="32" y2={32 + gap + arm} />
                      <line x1={32 - gap - arm} y1="32" x2={32 - gap} y2="32" />
                      <line x1={32 + gap} y1="32" x2={32 + gap + arm} y2="32" />
                    </g>
                    {/* Precision center red-dot pip */}
                    <circle cx="32" cy="32" r="1.4" fill="#ef4444" />
                  </>
                )}

                {/* Reload radial progress arc */}
                {hud.reloading && (
                  <circle
                    cx="32"
                    cy="32"
                    r="21"
                    fill="none"
                    stroke="#facc15"
                    strokeWidth="2.6"
                    strokeDasharray={`${Math.round(hud.reloadRatio * 132)} 132`}
                    transform="rotate(-90 32 32)"
                  />
                )}

                {/* Hitmarker X (gold on headshot/kill) */}
                {hud.hitMarker.active && (
                  <g
                    stroke={hud.hitMarker.headshot || hud.hitMarker.ko ? '#facc15' : '#ffffff'}
                    strokeWidth={hud.hitMarker.ko ? '2.8' : '2.1'}
                    strokeLinecap="round"
                  >
                    <line x1="21" y1="21" x2="27" y2="27" />
                    <line x1="43" y1="21" x2="37" y2="27" />
                    <line x1="21" y1="43" x2="27" y2="37" />
                    <line x1="43" y1="43" x2="37" y2="37" />
                  </g>
                )}
              </svg>
            </div>
          );
        })()
      )}

      {/* Top-Center Match Scoreboard & Timer Plaque */}
      <div className="fixed top-4 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2">
        {hud.mode === 'teams' ? (
          (() => {
            const redRoster = hud.standings.filter((s) => s.team === 'sun');
            const blueRoster = hud.standings.filter((s) => s.team === 'reef');
            const redPct = Math.min(100, (hud.sunScore / Math.max(1, hud.matchTargetTags)) * 100);
            const bluePct = Math.min(100, (hud.reefScore / Math.max(1, hud.matchTargetTags)) * 100);
            return (
              <div className="arena-plaque rounded-lg px-4 py-2 flex items-center gap-3.5 text-xs">
                {/* Red Team Block (4v4) */}
                <div className="flex flex-col items-end min-w-[104px]">
                  <div className="flex items-center gap-2">
                    <div className="flex items-center gap-1" aria-label={`Red team ${redRoster.length} players`}>
                      {Array.from({ length: Math.max(4, redRoster.length) }).map((_, idx) => {
                        const member = redRoster[idx];
                        const isAlive = member ? member.alive : false;
                        return (
                          <span
                            key={`r_${idx}`}
                            className={`w-2 h-2 rounded-[2px] ${
                              isAlive ? 'bg-[#ef4444]' : 'bg-slate-600/70'
                            }`}
                          />
                        );
                      })}
                    </div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#f87171]">
                      Red
                    </span>
                    <span className="font-mono-num text-xl font-bold text-white leading-none">
                      {hud.sunScore}
                    </span>
                  </div>
                  <div className="w-full h-1.5 rounded-xs bg-slate-800 overflow-hidden mt-1">
                    <div
                      className="h-full bg-[#ef4444] transition-all duration-150 ml-auto"
                      style={{ width: `${redPct}%` }}
                    />
                  </div>
                </div>

                {/* Center Clock & 60-Kill Milestone */}
                <div className="flex flex-col items-center px-2 border-x border-white/15">
                  <div className="font-mono-num text-lg font-bold text-white tracking-tight leading-none">
                    {formatClock(hud.matchTimeRemaining)}
                  </div>
                  <div className="font-mono-num text-[10px] font-semibold uppercase tracking-wider text-slate-300 mt-1 whitespace-nowrap">
                    4v4 · {hud.matchTargetTags} Kills
                  </div>
                </div>

                {/* Blue Team Block (4v4) */}
                <div className="flex flex-col items-start min-w-[104px]">
                  <div className="flex items-center gap-2">
                    <span className="font-mono-num text-xl font-bold text-white leading-none">
                      {hud.reefScore}
                    </span>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#60a5fa]">
                      Blue
                    </span>
                    <div className="flex items-center gap-1" aria-label={`Blue team ${blueRoster.length} players`}>
                      {Array.from({ length: Math.max(4, blueRoster.length) }).map((_, idx) => {
                        const member = blueRoster[idx];
                        const isAlive = member ? member.alive : false;
                        return (
                          <span
                            key={`b_${idx}`}
                            className={`w-2 h-2 rounded-[2px] ${
                              isAlive ? 'bg-[#3b82f6]' : 'bg-slate-600/70'
                            }`}
                          />
                        );
                      })}
                    </div>
                  </div>
                  <div className="w-full h-1.5 rounded-xs bg-slate-800 overflow-hidden mt-1">
                    <div
                      className="h-full bg-[#3b82f6] transition-all duration-150"
                      style={{ width: `${bluePct}%` }}
                    />
                  </div>
                </div>

                {/* Squad & Room Info */}
                <div className="hidden md:flex items-center gap-2 pl-2 border-l border-white/15 text-slate-300">
                  <span
                    className={`font-bold uppercase text-[11px] ${
                      hud.localTeam === 'sun' ? 'text-[#f87171]' : 'text-[#60a5fa]'
                    }`}
                  >
                    {hud.localTeam === 'sun' ? 'You: Red' : 'You: Blue'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-num font-semibold text-[#38bdf8]">{hud.roomId}</span>
                </div>
              </div>
            );
          })()
        ) : (
          <div className="arena-plaque rounded-lg px-4 py-2 flex items-center gap-3.5 text-xs">
            <div className="flex items-baseline gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#fbbf24]">Kills</span>
              <span className="font-mono-num text-xl font-bold text-white leading-none">
                {hud.tags}
              </span>
            </div>

            <div className="h-5 w-px bg-white/15" />

            <div className="flex flex-col items-center">
              <div className="font-mono-num text-lg font-bold text-white tracking-tight leading-none">
                {formatClock(hud.matchTimeRemaining)}
              </div>
              <div className="text-[9px] font-semibold uppercase tracking-wider text-slate-400 mt-0.5 whitespace-nowrap">
                Solo Master
              </div>
            </div>

            <div className="h-5 w-px bg-white/15 hidden sm:block" />

            <div className="hidden sm:flex items-center gap-2 text-slate-300">
              <span className="font-mono-num font-semibold text-[#38bdf8]">{hud.roomId}</span>
              <span aria-hidden="true">·</span>
              <span className="whitespace-nowrap">
                <span className="font-mono-num font-semibold text-white">{hud.totalCombatants}</span>
                <span className="font-mono-num text-slate-400">/{hud.maxPlayers}</span>
              </span>
              {topLeader && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="truncate max-w-[120px]">
                    Lead: <strong className="text-white">{topLeader.name}</strong> ({topLeader.tags})
                  </span>
                </>
              )}
            </div>
          </div>
        )}

        {/* Non-blocking aim hint when pointer is unlocked */}
        {!hud.pointerLocked && hud.alive && !hud.scoped && (
          <div className="px-3 py-1 rounded bg-[#0d1522]/80 text-[11px] font-medium text-slate-200 border border-white/10">
            Click arena to lock aim · Right-Click / V Scope · Drag or Q/E to turn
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
            <StaticArenaMapLayer />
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

        {/* 3-Weapon Selector Strip + Scope Toggle + Live Animated Skin Switcher */}
        <div className="flex items-center gap-1.5 pointer-events-auto">
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleScope();
            }}
            aria-label={hud.scoped ? 'Exit weapon scope' : 'Aim down scope'}
            aria-pressed={hud.scoped}
            title="Toggle Scope [Right-Click / V]"
            className={`px-2.5 py-1.5 rounded-md border transition-colors cursor-pointer ${
              hud.scoped
                ? 'bg-[#ef4444]/25 border-[#f87171] text-white'
                : 'bg-[#0d1522]/85 border-white/15 hover:border-white/40 text-slate-200 hover:text-white'
            }`}
          >
            <div className="flex items-center gap-1.5 whitespace-nowrap">
              <span className="font-mono-num text-[11px] font-bold text-[#f87171]">[V]</span>
              <span className="text-xs font-semibold">
                {hud.scoped ? `${hud.scopeZoom.toFixed(1)}x` : 'Scope'}
              </span>
            </div>
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onCycleSkin();
            }}
            aria-label={`Cycle blaster skin, current: ${WEAPON_SKINS[hud.weaponSkin].name}`}
            title="Cycle Blaster Skin [T]"
            className="px-2.5 py-1.5 rounded-md bg-[#0d1522]/85 border border-white/15 hover:border-white/40 text-slate-200 hover:text-white transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-1.5 whitespace-nowrap">
              <span
                className="w-3 h-3 rounded-xs shrink-0 border border-white/30"
                style={{ background: WEAPON_SKINS[hud.weaponSkin].swatchGradient }}
                aria-hidden="true"
              />
              <span className="font-mono-num text-[11px] font-bold text-slate-400">[T]</span>
              <span className="text-xs font-semibold">{WEAPON_SKINS[hud.weaponSkin].shortLabel}</span>
            </div>
          </button>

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
