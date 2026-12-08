import { useEffect, useRef, useState } from 'react';
import { ArenaEngine, type HudSnapshot } from './game/arenaEngine';
import type { GameMode, GamePhase, WeaponId } from './game/shared/types';
import type { QualityPreset } from './game/shared/qualitySettings';
import {
  DEFAULT_WEAPON_SKIN,
  isWeaponSkinId,
  type WeaponSkinId,
} from './game/shared/weaponSkins';
import { clampSoloDuration, SOLO_DEFAULT_DURATION_SEC } from './game/shared/combatRules';
import { TitleOverlay } from './components/TitleOverlay';
import { ArenaHud } from './components/ArenaHud';
import { StatusModal } from './components/StatusModal';

function getInitialQueryParams(): { roomId: string; autostart: boolean; mode: GameMode; durationSec: number } {
  const params = new URLSearchParams(window.location.search);
  const rawRoom = params.get('room') || 'SUN-01';
  const roomId = rawRoom.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 12) || 'SUN-01';
  const autostart = params.get('autostart') === '1';
  const mode: GameMode = params.get('mode') === 'teams' ? 'teams' : 'ffa';
  const rawTime = Number(params.get('time'));
  let savedTime = SOLO_DEFAULT_DURATION_SEC;
  try {
    const stored = Number(localStorage.getItem('sunblast_solo_duration'));
    if (Number.isFinite(stored) && stored > 0) savedTime = clampSoloDuration(stored);
  } catch {
    // ignore storage errors
  }
  const durationSec = Number.isFinite(rawTime) && rawTime > 0 ? clampSoloDuration(rawTime) : savedTime;
  return { roomId, autostart, mode, durationSec };
}

function getSavedQuality(): QualityPreset {
  try {
    const saved = localStorage.getItem('sunblast_quality');
    if (saved === 'auto' || saved === 'low' || saved === 'medium' || saved === 'high') {
      return saved;
    }
  } catch {
    // ignore storage errors
  }
  return 'auto';
}

function getSavedSkin(): WeaponSkinId {
  try {
    const saved = localStorage.getItem('sunblast_skin');
    if (isWeaponSkinId(saved)) return saved;
  } catch {
    // ignore storage errors
  }
  return DEFAULT_WEAPON_SKIN;
}

export default function App() {
  const initial = useRef(getInitialQueryParams());
  const initialQuality = useRef(getSavedQuality());
  const initialSkin = useRef(getSavedSkin());
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<ArenaEngine | null>(null);

  const [playerName, setPlayerName] = useState<string>(() => {
    try {
      return localStorage.getItem('sunblast_name') || 'Blaster';
    } catch {
      return 'Blaster';
    }
  });
  const [roomId, setRoomId] = useState<string>(initial.current.roomId);
  const [mode, setMode] = useState<GameMode>(initial.current.mode);
  const [matchDurationSec, setMatchDurationSec] = useState<number>(initial.current.durationSec);
  const [qualityPreset, setQualityPreset] = useState<QualityPreset>(initialQuality.current);
  const [weaponSkin, setWeaponSkin] = useState<WeaponSkinId>(initialSkin.current);
  const [phase, setPhase] = useState<GamePhase>('title');
  const [muted, setMuted] = useState<boolean>(false);
  const [hud, setHud] = useState<HudSnapshot | null>(null);

  // Mount Three.js ArenaEngine strictly once; never tear down canvas on HUD updates
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;
    document.body.dataset.state = 'title';

    const engine = new ArenaEngine(
      mount,
      initialQuality.current,
      initialSkin.current,
      (snapshot) => setHud(snapshot),
      (nextPhase) => setPhase(nextPhase),
      (nextSkin) => {
        setWeaponSkin(nextSkin);
        try {
          localStorage.setItem('sunblast_skin', nextSkin);
        } catch {
          // ignore storage errors
        }
      },
    );
    engineRef.current = engine;

    if (initial.current.autostart) {
      engine.startGame({
        roomId: initial.current.roomId,
        playerName: localStorage.getItem('sunblast_name') || 'Blaster',
        mode: initial.current.mode,
        matchDurationSec: initial.current.durationSec,
      });
    }

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleStart = () => {
    const cleanName = playerName.trim() || 'Blaster';
    const cleanRoom = roomId.trim().toUpperCase() || 'SUN-01';
    try {
      localStorage.setItem('sunblast_name', cleanName);
    } catch {
      // ignore storage quota errors
    }
    engineRef.current?.startGame({
      roomId: cleanRoom,
      playerName: cleanName,
      mode,
      matchDurationSec,
    });
  };

  const handleDurationChange = (sec: number) => {
    const clamped = clampSoloDuration(sec);
    setMatchDurationSec(clamped);
    try {
      localStorage.setItem('sunblast_solo_duration', String(clamped));
    } catch {
      // ignore storage errors
    }
  };

  const handleQualityChange = (next: QualityPreset) => {
    setQualityPreset(next);
    try {
      localStorage.setItem('sunblast_quality', next);
    } catch {
      // ignore storage errors
    }
    engineRef.current?.setQualityPreset(next);
  };

  const handleSkinChange = (next: WeaponSkinId) => {
    setWeaponSkin(next);
    try {
      localStorage.setItem('sunblast_skin', next);
    } catch {
      // ignore storage errors
    }
    engineRef.current?.setWeaponSkin(next, phase === 'playing');
  };

  const handleCycleSkin = () => {
    engineRef.current?.cycleSkin();
  };

  const handleToggleMute = () => {
    const engine = engineRef.current;
    if (!engine) return;
    const next = !engine.isMuted();
    engine.setMuted(next);
    setMuted(next);
  };

  const handleTogglePause = () => {
    engineRef.current?.togglePause();
  };

  const handleSelectWeapon = (w: WeaponId) => {
    engineRef.current?.selectWeapon(w);
  };

  const handleReload = () => {
    engineRef.current?.triggerReload();
  };

  const handleToggleScope = () => {
    engineRef.current?.toggleScope();
  };

  const handleRematch = () => {
    engineRef.current?.requestRematch();
  };

  const handleReturnTitle = () => {
    engineRef.current?.returnToTitle();
  };

  const activeTier = hud?.activeQualityTier ?? 'low';

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#0e1520]">
      {/* Isolated WebGL canvas host outside sibling React HUD overlays */}
      <div
        ref={canvasMountRef}
        className="absolute inset-0 w-full h-full"
        tabIndex={-1}
      />

      {phase === 'title' && (
        <TitleOverlay
          playerName={playerName}
          roomId={roomId}
          mode={mode}
          matchDurationSec={matchDurationSec}
          qualityPreset={qualityPreset}
          activeQualityTier={activeTier}
          weaponSkin={weaponSkin}
          onPlayerNameChange={setPlayerName}
          onRoomIdChange={setRoomId}
          onModeChange={setMode}
          onMatchDurationChange={handleDurationChange}
          onQualityChange={handleQualityChange}
          onSkinChange={handleSkinChange}
          onStart={handleStart}
        />
      )}

      {phase === 'playing' && hud && (
        <ArenaHud
          hud={hud}
          muted={muted}
          onToggleMute={handleToggleMute}
          onTogglePause={handleTogglePause}
          onSelectWeapon={handleSelectWeapon}
          onCycleSkin={handleCycleSkin}
          onToggleScope={handleToggleScope}
          onReload={handleReload}
        />
      )}

      {(phase === 'paused' || phase === 'gameover') && (
        <StatusModal
          phase={phase}
          results={hud?.results ?? null}
          roomId={hud?.roomId ?? roomId}
          qualityPreset={qualityPreset}
          activeQualityTier={activeTier}
          weaponSkin={weaponSkin}
          onQualityChange={handleQualityChange}
          onSkinChange={handleSkinChange}
          onResume={handleTogglePause}
          onRematch={handleRematch}
          onReturnTitle={handleReturnTitle}
        />
      )}
    </main>
  );
}
