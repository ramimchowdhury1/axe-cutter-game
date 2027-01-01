import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  Volume2,
  VolumeX,
  Maximize,
  SlidersHorizontal,
  History,
  Gauge,
} from 'lucide-react';
import { BallDropEngine } from './game/engine';
import { StadiumAudioEngine } from './game/audio';
import {
  DEFAULT_AUDIO,
  deleteMediaFile,
  loadMediaFile,
  loadPersistedState,
  saveMediaFile,
} from './game/storage';
import type {
  AudioSettings,
  CustomClipSlot,
  GameSnapshot,
  LayoutMode,
  Team,
} from './game/types';
import { Scoreboard } from './components/Scoreboard';
import { TitleOverlay } from './components/TitleOverlay';
import { WinnerOverlay } from './components/WinnerOverlay';
import { SettingsDrawer } from './components/SettingsDrawer';
import { HistoryDrawer } from './components/HistoryDrawer';
import { usePWAInstall } from './hooks/usePWAInstall';

const INITIAL_SNAP: GameSnapshot = {
  phase: 'title',
  score: [0, 0],
  matches: [0, 0],
  target: 1000,
  speed: 1,
  layoutMode: 'auto',
  activeLayout: 'classic',
  activeLayoutLabel: 'Classic Arena',
  recentDrops: [],
  streakTeam: null,
  streakCount: 0,
  bestStreak: [0, 0],
  winner: null,
  autoRestartRemaining: 10,
  isGoldenDrop: false,
  isSlowMo: false,
  caption: '',
  lastScorer: null,
  lastPoints: 1,
  lastGoalId: 0,
  dropCount: 0,
  fairnessCounts: [0, 0],
  names: ['Messi', 'Ronaldo'],
  history: [],
  matchElapsedSec: 0,
};

const CLIP_SLOT_LIST: CustomClipSlot[] = [
  'messiGoal',
  'ronaldoGoal',
  'goalHorn',
  'win',
  'music',
];

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<BallDropEngine | null>(null);
  const audioRef = useRef<StadiumAudioEngine | null>(null);
  const photoUrlsRef = useRef<[string | null, string | null]>([null, null]);

  const [snap, setSnap] = useState<GameSnapshot>(INITIAL_SNAP);
  const [audio, setAudio] = useState<AudioSettings>(() => {
    try {
      return loadPersistedState().audio;
    } catch {
      return { ...DEFAULT_AUDIO };
    }
  });
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [photos, setPhotos] = useState<[string | null, string | null]>([null, null]);
  const [clipNames, setClipNames] = useState<Partial<Record<CustomClipSlot, string>>>({});
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [resetArmed, setResetArmed] = useState(false);
  const resetTimerRef = useRef<number | null>(null);

  const pwa = usePWAInstall();

  // Initialize physics engine + audio engine + load saved custom media
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const saved = loadPersistedState();
    const audioEngine = new StadiumAudioEngine(saved.audio);
    audioRef.current = audioEngine;
    setAudio(saved.audio);

    const engine = new BallDropEngine(canvas, audioEngine, (nextSnap) => {
      setSnap(nextSnap);
    });
    engineRef.current = engine;
    engine.startLoop();

    // Load speech voices (may populate asynchronously on Android)
    const refreshVoices = () => setVoices(audioEngine.getVoices());
    refreshVoices();
    const voiceTimer = window.setTimeout(refreshVoices, 800);

    // Load saved player photos & custom audio clips from IndexedDB
    let cancelled = false;
    (async () => {
      const [p0, p1] = await Promise.all([
        loadMediaFile('photo_0'),
        loadMediaFile('photo_1'),
      ]);
      if (cancelled) return;
      const nextPhotos: [string | null, string | null] = [null, null];
      if (p0) {
        const u0 = URL.createObjectURL(p0.blob);
        nextPhotos[0] = u0;
        engine.setPlayerImage(0, u0);
      }
      if (p1) {
        const u1 = URL.createObjectURL(p1.blob);
        nextPhotos[1] = u1;
        engine.setPlayerImage(1, u1);
      }
      photoUrlsRef.current = nextPhotos;
      setPhotos(nextPhotos);

      const loadedNames: Partial<Record<CustomClipSlot, string>> = {};
      for (const slot of CLIP_SLOT_LIST) {
        const clip = await loadMediaFile(`clip_${slot}`);
        if (cancelled || !clip) continue;
        const url = URL.createObjectURL(clip.blob);
        audioEngine.setCustomClip(slot, url);
        loadedNames[slot] = clip.name;
      }
      if (!cancelled) setClipNames(loadedNames);
    })();

    const onResize = () => engine.resize();
    const ro = new ResizeObserver(onResize);
    ro.observe(canvas);
    window.addEventListener('resize', onResize);

    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
      window.setTimeout(onResize, 60);
    };
    document.addEventListener('fullscreenchange', onFsChange);

    // Keep screen awake on supported Android browsers during live streams
    let wakeLock: { release?: () => Promise<void> } | null = null;
    if ('wakeLock' in navigator) {
      (navigator as unknown as { wakeLock: { request: (type: string) => Promise<{ release?: () => Promise<void> }> } }).wakeLock
        .request('screen')
        .then((wl) => {
          wakeLock = wl;
        })
        .catch(() => {});
    }

    return () => {
      cancelled = true;
      window.clearTimeout(voiceTimer);
      ro.disconnect();
      window.removeEventListener('resize', onResize);
      document.removeEventListener('fullscreenchange', onFsChange);
      engine.stopLoop();
      audioEngine.dispose();
      wakeLock?.release?.().catch(() => {});
      for (const u of photoUrlsRef.current) {
        if (u) URL.revokeObjectURL(u);
      }
    };
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.code === 'Space') {
        e.preventDefault();
        engineRef.current?.startOrToggle();
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        toggleFullscreen();
      } else if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        setAudio((prev) => {
          const next = { ...prev, muted: !prev.muted };
          engineRef.current?.updateAudioSettings(next);
          return next;
        });
      } else if (e.key === 'Escape') {
        setSettingsOpen(false);
        setHistoryOpen(false);
        if (isFullscreen) {
          setIsFullscreen(false);
          if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const handleAudioChange = useCallback((next: AudioSettings) => {
    setAudio(next);
    audioRef.current?.unlock();
    engineRef.current?.updateAudioSettings(next);
  }, []);

  const handleToggleMute = () => {
    handleAudioChange({ ...audio, muted: !audio.muted });
  };

  const handlePickPhoto = async (team: Team, file: File) => {
    await saveMediaFile(`photo_${team}`, file);
    const oldUrl = photoUrlsRef.current[team];
    if (oldUrl) URL.revokeObjectURL(oldUrl);
    const url = URL.createObjectURL(file);
    const next: [string | null, string | null] = [...photoUrlsRef.current] as [
      string | null,
      string | null,
    ];
    next[team] = url;
    photoUrlsRef.current = next;
    setPhotos(next);
    engineRef.current?.setPlayerImage(team, url);
  };

  const handleRemovePhoto = async (team: Team) => {
    await deleteMediaFile(`photo_${team}`);
    const oldUrl = photoUrlsRef.current[team];
    if (oldUrl) URL.revokeObjectURL(oldUrl);
    const next: [string | null, string | null] = [...photoUrlsRef.current] as [
      string | null,
      string | null,
    ];
    next[team] = null;
    photoUrlsRef.current = next;
    setPhotos(next);
    engineRef.current?.setPlayerImage(team, null);
  };

  const handleUploadClip = async (slot: CustomClipSlot, file: File) => {
    await saveMediaFile(`clip_${slot}`, file);
    const url = URL.createObjectURL(file);
    audioRef.current?.unlock();
    audioRef.current?.setCustomClip(slot, url);
    setClipNames((prev) => ({ ...prev, [slot]: file.name }));
    if (slot !== 'music') {
      audioRef.current?.testCustomClip(slot);
    }
  };

  const handleRemoveClip = async (slot: CustomClipSlot) => {
    await deleteMediaFile(`clip_${slot}`);
    audioRef.current?.setCustomClip(slot, null);
    setClipNames((prev) => {
      const next = { ...prev };
      delete next[slot];
      return next;
    });
  };

  const handleResetClick = () => {
    if (!resetArmed) {
      setResetArmed(true);
      if (resetTimerRef.current) window.clearTimeout(resetTimerRef.current);
      resetTimerRef.current = window.setTimeout(() => setResetArmed(false), 3000);
      return;
    }
    if (resetTimerRef.current) window.clearTimeout(resetTimerRef.current);
    setResetArmed(false);
    engineRef.current?.hardReset();
  };

  const toggleFullscreen = () => {
    const next = !isFullscreen;
    setIsFullscreen(next);
    if (next) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    }
    window.setTimeout(() => engineRef.current?.resize(), 60);
  };

  const handleCanvasTap = () => {
    if (isFullscreen) {
      setIsFullscreen(false);
      if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
      window.setTimeout(() => engineRef.current?.resize(), 60);
    }
  };

  const handleLayoutModeChange = (mode: LayoutMode) => {
    engineRef.current?.setLayoutMode(mode);
  };

  const isRunning = snap.phase === 'playing';

  return (
    <div className="h-[100dvh] w-full bg-[#040B07] flex items-center justify-center overflow-hidden">
      {/* Subtle vertical 9:16 broadcast stage */}
      <div
        className={`relative w-full h-full flex flex-col bg-[#061A11] overflow-hidden ${
          isFullscreen
            ? 'max-w-none'
            : 'max-w-[460px] sm:border-x sm:border-white/10 shadow-[0_0_60px_rgba(0,0,0,0.8)]'
        }`}
      >
        {/* Top Broadcast Scoreboard */}
        <div className="safe-pt shrink-0 z-10">
          <Scoreboard
            snap={snap}
            photos={photos}
            onPickPhoto={handlePickPhoto}
            compact={isFullscreen}
          />
        </div>

        {/* Isolated 60fps Stadium Physics Canvas */}
        <div className="relative flex-1 min-h-0 w-full bg-[#050E0A]">
          <canvas
            ref={canvasRef}
            onClick={handleCanvasTap}
            className="block w-full h-full cursor-pointer"
          />

          {/* Subtle tap hint when in fullscreen */}
          {isFullscreen && isRunning && (
            <div className="pointer-events-none absolute top-2 right-2 text-[10px] font-semibold text-white/40">
              Tap field to show controls
            </div>
          )}

          {/* Title Screen Overlay */}
          {snap.phase === 'title' && (
            <TitleOverlay
              snap={snap}
              onStart={() => engineRef.current?.startOrToggle()}
              onOpenSettings={() => {
                audioRef.current?.unlock();
                setVoices(audioRef.current?.getVoices() ?? []);
                setSettingsOpen(true);
              }}
              canInstall={pwa.isInstallable}
              onInstall={() => {
                pwa.install().catch(() => {});
              }}
            />
          )}

          {/* Winner Celebration Overlay */}
          {snap.phase === 'winner' && (
            <WinnerOverlay
              snap={snap}
              photo={snap.winner !== null ? photos[snap.winner] : null}
              onPlayAgain={() => engineRef.current?.startNextMatch(true)}
            />
          )}
        </div>

        {/* Compact Bottom Broadcast Controls (hidden in Fullscreen YouTube Live mode) */}
        {!isFullscreen && (
          <footer className="shrink-0 safe-pb px-2.5 pt-2 bg-[#071B12] border-t border-white/10 z-10">
            <div className="grid grid-cols-5 gap-1.5">
              {/* Start / Pause */}
              <button
                type="button"
                onClick={() => engineRef.current?.startOrToggle()}
                className={`col-span-2 flex items-center justify-center gap-1.5 min-h-[46px] rounded-xl font-display font-extrabold text-lg tracking-wider transition-transform active:scale-95 cursor-pointer whitespace-nowrap ${
                  isRunning
                    ? 'bg-white/12 text-white hover:bg-white/20'
                    : 'bg-[#F5C438] text-[#061F14]'
                }`}
              >
                {isRunning ? (
                  <>
                    <Pause className="w-5 h-5 fill-current" aria-hidden="true" />
                    PAUSE
                  </>
                ) : (
                  <>
                    <Play className="w-5 h-5 fill-current" aria-hidden="true" />
                    {snap.score[0] + snap.score[1] > 0 ? 'RESUME' : 'START'}
                  </>
                )}
              </button>

              {/* Speed Cycle */}
              <button
                type="button"
                onClick={() => engineRef.current?.cycleSpeed()}
                aria-label={`Speed ${snap.speed}x`}
                className="flex items-center justify-center gap-1 min-h-[46px] rounded-xl bg-white/10 hover:bg-white/15 text-white font-display font-bold text-base tabular-nums cursor-pointer whitespace-nowrap"
              >
                <Gauge className="w-4 h-4 text-[#F5C438]" aria-hidden="true" />
                {snap.speed}×
              </button>

              {/* Sound Toggle */}
              <button
                type="button"
                onClick={handleToggleMute}
                aria-label={audio.muted ? 'Unmute sound' : 'Mute sound'}
                className={`flex items-center justify-center min-h-[46px] rounded-xl cursor-pointer transition-colors ${
                  audio.muted
                    ? 'bg-red-500/20 text-red-300'
                    : 'bg-white/10 hover:bg-white/15 text-white'
                }`}
              >
                {audio.muted ? (
                  <VolumeX className="w-5 h-5" />
                ) : (
                  <Volume2 className="w-5 h-5" />
                )}
              </button>

              {/* Fullscreen for YouTube Live */}
              <button
                type="button"
                onClick={toggleFullscreen}
                aria-label="Enter fullscreen"
                className="flex items-center justify-center min-h-[46px] rounded-xl bg-white/10 hover:bg-white/15 text-white cursor-pointer"
              >
                <Maximize className="w-5 h-5" />
              </button>
            </div>

            {/* Quiet utility row */}
            <div className="mt-1.5 grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  audioRef.current?.unlock();
                  setVoices(audioRef.current?.getVoices() ?? []);
                  setSettingsOpen(true);
                }}
                className="flex items-center justify-center gap-1.5 min-h-[38px] rounded-lg bg-white/[0.06] hover:bg-white/12 text-slate-200 text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                Audio & Setup
              </button>

              <button
                type="button"
                onClick={() => setHistoryOpen(true)}
                className="flex items-center justify-center gap-1.5 min-h-[38px] rounded-lg bg-white/[0.06] hover:bg-white/12 text-slate-200 text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                <History className="w-3.5 h-3.5" aria-hidden="true" />
                History
              </button>

              <button
                type="button"
                onClick={handleResetClick}
                className={`flex items-center justify-center gap-1.5 min-h-[38px] rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                  resetArmed
                    ? 'bg-red-500/30 text-red-200'
                    : 'bg-white/[0.06] hover:bg-white/12 text-slate-200'
                }`}
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                {resetArmed ? 'Tap Again?' : 'Reset'}
              </button>
            </div>
          </footer>
        )}

        {/* Drawers */}
        <SettingsDrawer
          open={settingsOpen}
          snap={snap}
          audio={audio}
          voices={voices}
          clipNames={clipNames}
          photos={photos}
          canInstall={pwa.isInstallable}
          isIOS={pwa.isIOS}
          isInstalled={pwa.isInstalled}
          onInstall={() => {
            pwa.install().catch(() => {});
          }}
          onClose={() => setSettingsOpen(false)}
          onAudioChange={handleAudioChange}
          onUploadClip={handleUploadClip}
          onRemoveClip={handleRemoveClip}
          onTestClip={(slot) => audioRef.current?.testCustomClip(slot)}
          onPickPhoto={handlePickPhoto}
          onRemovePhoto={handleRemovePhoto}
          onNamesChange={(names) => engineRef.current?.setNames(names)}
          onTargetChange={(target) => engineRef.current?.setTarget(target)}
          onLayoutModeChange={handleLayoutModeChange}
        />

        <HistoryDrawer
          open={historyOpen}
          snap={snap}
          onClose={() => setHistoryOpen(false)}
          onClearHistory={() => engineRef.current?.clearHistory()}
        />
      </div>
    </div>
  );
}
