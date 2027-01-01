import React, { useState } from 'react';
import {
  X,
  Volume2,
  VolumeX,
  Upload,
  Play,
  Trash2,
  Download,
  Camera,
  Check,
} from 'lucide-react';
import { LAYOUTS, LAYOUT_ORDER } from '../game/layouts';
import type {
  AudioSettings,
  CustomClipSlot,
  GameSnapshot,
  LayoutMode,
  Team,
} from '../game/types';

interface SettingsDrawerProps {
  open: boolean;
  snap: GameSnapshot;
  audio: AudioSettings;
  voices: SpeechSynthesisVoice[];
  clipNames: Partial<Record<CustomClipSlot, string>>;
  photos: [string | null, string | null];
  canInstall: boolean;
  isIOS: boolean;
  isInstalled: boolean;
  onInstall: () => void;
  onClose: () => void;
  onAudioChange: (next: AudioSettings) => void;
  onUploadClip: (slot: CustomClipSlot, file: File) => void;
  onRemoveClip: (slot: CustomClipSlot) => void;
  onTestClip: (slot: CustomClipSlot) => void;
  onPickPhoto: (team: Team, file: File) => void;
  onRemovePhoto: (team: Team) => void;
  onNamesChange: (names: [string, string]) => void;
  onTargetChange: (target: number) => void;
  onLayoutModeChange: (mode: LayoutMode) => void;
}

const CLIP_SLOTS: Array<{ slot: CustomClipSlot; label: string; hint: string }> = [
  { slot: 'messiGoal', label: 'Messi Goal Call', hint: 'Replaces voice on blue goal' },
  { slot: 'ronaldoGoal', label: 'Ronaldo Goal Call', hint: 'Replaces voice on red goal' },
  { slot: 'goalHorn', label: 'Goal Horn', hint: 'Plays on every goal' },
  { slot: 'win', label: 'Match Win Sound', hint: 'Plays when a side wins' },
  { slot: 'music', label: 'Background Music', hint: 'Loops during live play' },
];

export const SettingsDrawer: React.FC<SettingsDrawerProps> = ({
  open,
  snap,
  audio,
  voices,
  clipNames,
  photos,
  canInstall,
  isIOS,
  isInstalled,
  onInstall,
  onClose,
  onAudioChange,
  onUploadClip,
  onRemoveClip,
  onTestClip,
  onPickPhoto,
  onRemovePhoto,
  onNamesChange,
  onTargetChange,
  onLayoutModeChange,
}) => {
  const [tab, setTab] = useState<'audio' | 'arena' | 'players'>('audio');

  if (!open) return null;

  const setVol = (key: keyof AudioSettings, value: number) => {
    onAudioChange({ ...audio, [key]: value });
  };

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/65" onClick={onClose}>
      <div
        className="w-full max-w-[460px] max-h-[85dvh] flex flex-col rounded-t-2xl bg-[#0B2217] border-t border-white/15 animate-sheet-up"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10">
          <h2 className="font-display font-extrabold text-xl tracking-wide text-white">
            AUDIO & ARENA SETUP
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close setup"
            className="w-9 h-9 flex items-center justify-center rounded-lg bg-white/10 text-white hover:bg-white/20 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Segmented Tabs */}
        <div className="px-5 pt-3">
          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-black/30">
            {([
              ['audio', 'Audio'],
              ['arena', 'Arena'],
              ['players', 'Players'],
            ] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`min-h-[38px] rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  tab === id
                    ? 'bg-[#F5C438] text-[#061F14]'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Body */}
        <div className="p-5 drawer-scroll space-y-5">
          {tab === 'audio' && (
            <>
              {/* Master mute toggle */}
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-white">Master Sound</span>
                <button
                  type="button"
                  onClick={() => onAudioChange({ ...audio, muted: !audio.muted })}
                  className={`flex items-center gap-2 min-h-[38px] px-4 rounded-lg text-xs font-bold cursor-pointer ${
                    audio.muted
                      ? 'bg-red-500/20 text-red-300'
                      : 'bg-emerald-500/20 text-emerald-300'
                  }`}
                >
                  {audio.muted ? (
                    <>
                      <VolumeX className="w-4 h-4" /> Muted
                    </>
                  ) : (
                    <>
                      <Volume2 className="w-4 h-4" /> Sound On
                    </>
                  )}
                </button>
              </div>

              {/* Volume Sliders */}
              <div className="space-y-4">
                {([
                  ['commentatorVol', 'Commentator Voice'],
                  ['crowdVol', 'Stadium Crowd'],
                  ['sfxVol', 'SFX & Goal Horn'],
                  ['musicVol', 'Stadium Music'],
                ] as const).map(([key, label]) => (
                  <div key={key} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-200">{label}</span>
                      <span className="tabular-nums text-[#F5C438] font-bold">
                        {Math.round(audio[key] * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={Math.round(audio[key] * 100)}
                      onChange={(e) => setVol(key, Number(e.target.value) / 100)}
                      className="mixer-range w-full"
                    />
                  </div>
                ))}
              </div>

              {/* Commentator Voice Picker */}
              {voices.length > 0 && (
                <div className="space-y-1.5">
                  <label htmlFor="voice-select" className="block text-xs font-semibold text-slate-200">
                    Commentator Voice
                  </label>
                  <select
                    id="voice-select"
                    value={audio.voiceURI}
                    onChange={(e) => onAudioChange({ ...audio, voiceURI: e.target.value })}
                    className="w-full min-h-[42px] px-3 rounded-lg bg-black/35 border border-white/15 text-xs text-white focus:outline-none focus:border-[#F5C438]"
                  >
                    <option value="">Auto (Energetic Male English)</option>
                    {voices.map((v) => (
                      <option key={v.voiceURI} value={v.voiceURI}>
                        {v.name} ({v.lang})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Custom Audio Clips */}
              <div className="pt-2 border-t border-white/10 space-y-2.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Custom Audio Files (Saved Offline)
                </h3>
                {CLIP_SLOTS.map(({ slot, label, hint }) => {
                  const fileName = clipNames[slot];
                  return (
                    <div
                      key={slot}
                      className="flex items-center justify-between gap-2 py-2 border-b border-white/5 last:border-b-0"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-bold text-white flex items-center gap-1.5">
                          {fileName && <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                          <span className="truncate">{label}</span>
                        </div>
                        <div className="text-[11px] text-slate-400 truncate">
                          {fileName ? fileName : hint}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => onTestClip(slot)}
                          aria-label={`Test ${label}`}
                          className="w-9 h-9 flex items-center justify-center rounded-lg bg-white/10 text-white hover:bg-white/20 cursor-pointer"
                        >
                          <Play className="w-3.5 h-3.5 fill-current" />
                        </button>
                        <label className="w-9 h-9 flex items-center justify-center rounded-lg bg-[#29A8F2]/25 text-[#8FD9FF] hover:bg-[#29A8F2]/40 cursor-pointer">
                          <Upload className="w-3.5 h-3.5" />
                          <input
                            type="file"
                            accept="audio/*"
                            className="sr-only"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) onUploadClip(slot, file);
                              e.target.value = '';
                            }}
                          />
                        </label>
                        {fileName && (
                          <button
                            type="button"
                            onClick={() => onRemoveClip(slot)}
                            aria-label={`Remove ${label}`}
                            className="w-9 h-9 flex items-center justify-center rounded-lg bg-red-500/20 text-red-300 hover:bg-red-500/30 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}

          {tab === 'arena' && (
            <>
              <div className="space-y-1.5">
                <label htmlFor="target-input" className="block text-xs font-semibold text-slate-200">
                  Target Score (First to Win)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="target-input"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={99999}
                    value={snap.target}
                    onChange={(e) => onTargetChange(Number(e.target.value))}
                    className="flex-1 min-h-[44px] px-3 rounded-lg bg-black/35 border border-white/15 font-display font-bold text-2xl tabular-nums text-white focus:outline-none focus:border-[#F5C438]"
                  />
                  {[10, 50, 100, 1000].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => onTargetChange(preset)}
                      className={`min-h-[44px] px-3 rounded-lg text-xs font-bold tabular-nums cursor-pointer ${
                        snap.target === preset
                          ? 'bg-[#F5C438] text-[#061F14]'
                          : 'bg-white/10 text-slate-200 hover:bg-white/15'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-200">Obstacle Arena Layout</div>
                <button
                  type="button"
                  onClick={() => onLayoutModeChange('auto')}
                  className={`w-full text-left px-3.5 py-3 rounded-xl border transition-colors cursor-pointer ${
                    snap.layoutMode === 'auto'
                      ? 'bg-[#F5C438]/15 border-[#F5C438] text-white'
                      : 'bg-white/5 border-white/10 text-slate-200 hover:bg-white/10'
                  }`}
                >
                  <div className="text-xs font-bold">Auto-Rotate (Recommended)</div>
                  <div className="text-[11px] text-slate-400">
                    Changes arena every 10 goals · Currently {snap.activeLayoutLabel}
                  </div>
                </button>
                <div className="grid grid-cols-2 gap-2">
                  {LAYOUT_ORDER.map((id) => {
                    const lay = LAYOUTS[id];
                    const active = snap.layoutMode === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => onLayoutModeChange(id)}
                        className={`text-left px-3 py-2.5 rounded-xl border transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#F5C438]/15 border-[#F5C438] text-white'
                            : 'bg-white/5 border-white/10 text-slate-200 hover:bg-white/10'
                        }`}
                      >
                        <div className="text-xs font-bold">{lay.name}</div>
                        <div className="text-[10px] text-slate-400 leading-snug mt-0.5">
                          {lay.subtitle}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {tab === 'players' && (
            <>
              <div className="space-y-4">
                {([0, 1] as const).map((team) => {
                  const isBlue = team === 0;
                  const color = isBlue ? '#29A8F2' : '#EF3E3A';
                  return (
                    <div
                      key={team}
                      className="flex items-center gap-3 pb-4 border-b border-white/10 last:border-b-0"
                    >
                      <div
                        className="w-16 h-16 rounded-full shrink-0 overflow-hidden flex items-center justify-center"
                        style={{
                          border: `3px solid ${color}`,
                          backgroundColor: isBlue ? '#0D4E78' : '#7A1614',
                          backgroundImage: photos[team] ? `url(${photos[team]})` : undefined,
                          backgroundSize: 'cover',
                          backgroundPosition: 'center',
                        }}
                      >
                        {!photos[team] && (
                          <span className="font-display font-extrabold text-2xl text-white">
                            {isBlue ? '10' : '7'}
                          </span>
                        )}
                      </div>
                      <div className="flex-1 min-w-0 space-y-2">
                        <input
                          type="text"
                          value={snap.names[team]}
                          maxLength={14}
                          onChange={(e) => {
                            const next: [string, string] = [...snap.names] as [string, string];
                            next[team] = e.target.value;
                            onNamesChange(next);
                          }}
                          className="w-full min-h-[38px] px-3 rounded-lg bg-black/35 border border-white/15 text-sm font-bold text-white focus:outline-none focus:border-[#F5C438]"
                        />
                        <div className="flex items-center gap-2">
                          <label className="flex items-center gap-1.5 min-h-[34px] px-3 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold text-white cursor-pointer">
                            <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                            {photos[team] ? 'Change Photo' : 'Add Photo'}
                            <input
                              type="file"
                              accept="image/*"
                              className="sr-only"
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (file) onPickPhoto(team, file);
                                e.target.value = '';
                              }}
                            />
                          </label>
                          {photos[team] && (
                            <button
                              type="button"
                              onClick={() => onRemovePhoto(team)}
                              className="min-h-[34px] px-2.5 rounded-lg bg-red-500/20 text-red-300 text-xs font-semibold cursor-pointer"
                            >
                              Remove
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
              <p className="text-[11px] text-slate-400">
                Photos are saved on your device and appear on both the scoreboard and inside the rolling stadium balls.
              </p>
            </>
          )}

          {/* Install on Android / iOS */}
          {!isInstalled && (canInstall || isIOS) && (
            <div className="pt-3 border-t border-white/10">
              {canInstall ? (
                <button
                  type="button"
                  onClick={onInstall}
                  className="w-full flex items-center justify-center gap-2 min-h-[44px] rounded-xl bg-[#29A8F2] text-[#04141D] font-bold text-sm cursor-pointer"
                >
                  <Download className="w-4 h-4" aria-hidden="true" />
                  Install App on Phone
                </button>
              ) : (
                <p className="text-xs text-slate-300 text-center">
                  To install on iPhone/iPad, tap <strong>Share</strong> → <strong>Add to Home Screen</strong>.
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
