import { useEffect, useRef, useState } from 'react';
import { ArenaEngine, type HudSnapshot } from './game/arenaEngine';
import type { GameMode, GamePhase, WeaponId } from './game/shared/types';
import type { QualityPreset } from './game/shared/qualitySettings';
import { TitleOverlay } from './components/TitleOverlay';
import { ArenaHud } from './components/ArenaHud';
import { StatusModal } from './components/StatusModal';

function getInitialQueryParams(): { roomId: string; autostart: boolean; mode: GameMode } {
  const params = new URLSearchParams(window.location.search);
  const rawRoom = params.get('room') || 'SUN-01';
  const roomId = rawRoom.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 12) || 'SUN-01';
  const autostart = params.get('autostart') === '1';
  const mode: GameMode = params.get('mode') === 'teams' ? 'teams' : 'ffa';
  return { roomId, autostart, mode };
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

export default function App() {
  const initial = useRef(getInitialQueryParams());
  const initialQuality = useRef(getSavedQuality());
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
  const [qualityPreset, setQualityPreset] = useState<QualityPreset>(initialQuality.current);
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
      (snapshot) => setHud(snapshot),
      (nextPhase) => setPhase(nextPhase),
    );
    engineRef.current = engine;

    if (initial.current.autostart) {
      engine.startGame({
        roomId: initial.current.roomId,
        playerName: localStorage.getItem('sunblast_name') || 'Blaster',
        mode: initial.current.mode,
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
    });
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
          qualityPreset={qualityPreset}
          activeQualityTier={activeTier}
          onPlayerNameChange={setPlayerName}
          onRoomIdChange={setRoomId}
          onModeChange={setMode}
          onQualityChange={handleQualityChange}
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
          onQualityChange={handleQualityChange}
          onResume={handleTogglePause}
          onRematch={handleRematch}
          onReturnTitle={handleReturnTitle}
        />
      )}
    </main>
  );
}
