import { useEffect, useRef, useState } from 'react';
import { GameHud } from './components/GameHud';
import { StatusModal } from './components/StatusModal';
import { TitleOverlay } from './components/TitleOverlay';
import { GameEngine } from './game/engine';
import {
  loadBestMass,
  loadColorId,
  loadMuted,
  loadPlayerName,
  saveColorId,
  savePlayerName,
} from './game/storage';
import { INITIAL_PLAYER_MASS, PLAYER_COLORS, TARGET_BOTS, type GamePhase, type HudSnapshot } from './game/types';

function createInitialHud(bestMass: number, muted: boolean): HudSnapshot {
  return {
    phase: 'title',
    mass: INITIAL_PLAYER_MASS,
    peakMass: INITIAL_PLAYER_MASS,
    bestMass,
    rank: 1,
    totalOrbs: TARGET_BOTS + 1,
    dotsEaten: 0,
    kills: 0,
    comboCount: 0,
    comboProgress: 0,
    dashCharge: 1,
    canEject: false,
    isCrownHolder: false,
    muted,
    elapsedSeconds: 0,
    leaderboard: [],
    minimapBlips: [],
    endRun: null,
  };
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);

  const [playerName, setPlayerName] = useState<string>(() => loadPlayerName());
  const [selectedColorId, setSelectedColorId] = useState<string>(() => loadColorId());
  const [phase, setPhase] = useState<GamePhase>('title');
  const [hud, setHud] = useState<HudSnapshot>(() => createInitialHud(loadBestMass(), loadMuted()));

  const nameRef = useRef(playerName);
  const colorRef = useRef(selectedColorId);
  nameRef.current = playerName;
  colorRef.current = selectedColorId;

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const engine = new GameEngine(container, {
      onHudUpdate: (snapshot) => {
        setHud(snapshot);
      },
      onPhaseChange: (nextPhase) => {
        setPhase(nextPhase);
      },
    });
    engine.setPlayerProfile(nameRef.current, colorRef.current);
    engineRef.current = engine;

    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      engine.startNewGame();
    }

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleNameChange = (nextName: string) => {
    setPlayerName(nextName);
    savePlayerName(nextName);
    engineRef.current?.setPlayerProfile(nextName, selectedColorId);
  };

  const handleColorChange = (nextColorId: string) => {
    setSelectedColorId(nextColorId);
    saveColorId(nextColorId);
    engineRef.current?.setPlayerProfile(playerName, nextColorId);
  };

  const handleStart = () => {
    engineRef.current?.setPlayerProfile(playerName, selectedColorId);
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    engineRef.current?.startNewGame();
  };

  const activeColor = PLAYER_COLORS.find((c) => c.id === selectedColorId) ?? PLAYER_COLORS[0];

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#E5E1D5]">
      {/* Isolated canvas mount node — React HUD updates never tear down canvas */}
      <div ref={mountRef} className="absolute inset-0 h-full w-full" />

      {phase === 'title' && (
        <TitleOverlay
          playerName={playerName}
          selectedColorId={selectedColorId}
          bestMass={hud.bestMass}
          onNameChange={handleNameChange}
          onColorChange={handleColorChange}
          onStart={handleStart}
        />
      )}

      {(phase === 'playing' || phase === 'paused') && (
        <GameHud
          hud={hud}
          onTogglePause={() => engineRef.current?.togglePause()}
          onToggleMute={() => engineRef.current?.toggleMute()}
          onRestart={handleStart}
          onDash={() => engineRef.current?.triggerDash()}
          onEject={() => engineRef.current?.triggerEject()}
        />
      )}

      {(phase === 'paused' || phase === 'gameover') && (
        <StatusModal
          phase={phase}
          currentMass={hud.mass}
          bestMass={hud.bestMass}
          elapsedSeconds={hud.elapsedSeconds}
          endRun={hud.endRun}
          playerAccentColor={activeColor.fill}
          onResume={() => engineRef.current?.togglePause()}
          onRestart={handleStart}
          onTitle={() => engineRef.current?.returnToTitle()}
        />
      )}
    </div>
  );
}
