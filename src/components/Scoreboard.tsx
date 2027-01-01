import React, { useEffect, useState } from 'react';
import { Camera } from 'lucide-react';
import type { GameSnapshot, Team } from '../game/types';
import { TEAM_COLORS } from '../game/types';

interface ScoreboardProps {
  snap: GameSnapshot;
  photos: [string | null, string | null];
  onPickPhoto: (team: Team, file: File) => void;
  compact?: boolean;
}

export const Scoreboard: React.FC<ScoreboardProps> = ({
  snap,
  photos,
  onPickPhoto,
  compact = false,
}) => {
  const [bumpTeam, setBumpTeam] = useState<Team | null>(null);

  useEffect(() => {
    if (snap.lastGoalId === 0 || snap.lastScorer === null) return;
    setBumpTeam(snap.lastScorer);
    const t = window.setTimeout(() => setBumpTeam(null), 280);
    return () => window.clearTimeout(t);
  }, [snap.lastGoalId, snap.lastScorer]);

  const p0 = Math.min(100, (snap.score[0] / Math.max(1, snap.target)) * 100);
  const p1 = Math.min(100, (snap.score[1] / Math.max(1, snap.target)) * 100);
  const diff = snap.score[0] - snap.score[1];

  const renderPlayerSide = (team: Team) => {
    const isBlue = team === 0;
    const color = TEAM_COLORS[team];
    const hasStreak = snap.streakTeam === team && snap.streakCount >= 3;
    const isBumping = bumpTeam === team;

    return (
      <div
        className={`flex items-center gap-2.5 flex-1 min-w-0 ${
          isBlue ? 'flex-row' : 'flex-row-reverse text-right'
        }`}
      >
        <label
          title={`Tap to add ${snap.names[team]} photo`}
          className="relative shrink-0 rounded-full cursor-pointer group focus-within:ring-2 focus-within:ring-[#F5C438]"
          style={{
            width: compact ? 48 : 60,
            height: compact ? 48 : 60,
            border: `3px solid ${color}`,
            backgroundColor: isBlue ? '#0D4E78' : '#7A1614',
            backgroundImage: photos[team] ? `url(${photos[team]})` : undefined,
            backgroundSize: 'cover',
            backgroundPosition: 'center',
          }}
        >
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
          {!photos[team] && (
            <div className="w-full h-full flex flex-col items-center justify-center rounded-full text-white/95">
              <span className="font-display font-extrabold text-xl leading-none">
                {isBlue ? '10' : '7'}
              </span>
              {!compact && (
                <Camera className="w-3 h-3 opacity-70 mt-0.5" aria-hidden="true" />
              )}
            </div>
          )}
          <span
            className="sr-only"
          >
            Upload {snap.names[team]} photo
          </span>
        </label>

        <div className="flex flex-col min-w-0 flex-1">
          <div className={`flex items-baseline gap-1.5 ${isBlue ? '' : 'justify-end'}`}>
            <span className="text-[11px] font-bold tracking-wide text-slate-300 truncate uppercase">
              {snap.names[team]}
            </span>
            {hasStreak && (
              <span className="text-[10px] font-extrabold text-[#F5C438] whitespace-nowrap shrink-0">
                {snap.streakCount}×
              </span>
            )}
          </div>
          <div
            className={`font-display font-extrabold tabular-nums leading-none tracking-tight ${
              compact ? 'text-3xl' : 'text-[42px]'
            } ${isBumping ? 'animate-score-bump' : ''}`}
            style={{ color }}
          >
            {snap.score[team]}
          </div>
          {/* Thin target progress bar */}
          <div className="mt-1 h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
            <div
              className={`h-full w-full rounded-full transition-transform duration-300 ${
                isBlue ? 'origin-left' : 'origin-right'
              }`}
              style={{
                transform: `scaleX(${(isBlue ? p0 : p1) / 100})`,
                backgroundColor: color,
              }}
            />
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="w-full px-3 pt-2 pb-1.5 bg-[#071B12] border-b border-white/10">
      {/* Main Broadcast Title + Unboxed Match Metadata */}
      <div className="flex items-center justify-between mb-1.5">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-display font-extrabold text-[17px] tracking-wide text-white whitespace-nowrap">
            AXE CUTTER
          </span>
          <span className="text-white/30 text-xs" aria-hidden="true">•</span>
          <span className="font-display font-bold text-[15px] tracking-wider text-[#F5C438] whitespace-nowrap">
            LIVE
          </span>
        </div>
        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-300 tabular-nums whitespace-nowrap">
          <span>First to {snap.target}</span>
          <span aria-hidden="true" className="text-white/25">·</span>
          <span>
            Wins{' '}
            <span className="text-[#29A8F2]">{snap.matches[0]}</span>
            <span className="text-white/30">–</span>
            <span className="text-[#EF3E3A]">{snap.matches[1]}</span>
          </span>
        </div>
      </div>

      {/* Giant 2-side Scoreboard */}
      <div className="flex items-center gap-2.5">
        {renderPlayerSide(0)}

        <div className="flex flex-col items-center justify-center shrink-0 w-9">
          <span className="font-display font-extrabold text-sm tracking-widest text-white/45">
            VS
          </span>
          <span className="text-[10px] font-bold tabular-nums text-white/60 whitespace-nowrap">
            {diff === 0 ? 'TIE' : `+${Math.abs(diff)}`}
          </span>
        </div>

        {renderPlayerSide(1)}
      </div>

      {/* Recent goal dots + live commentator caption */}
      <div className="mt-1.5 flex items-center justify-between gap-2 min-h-[16px]">
        <div className="flex items-center gap-1 overflow-hidden shrink-0" aria-label="Recent goals">
          {snap.recentDrops.slice(-12).map((t, i) => (
            <span
              key={i}
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{ backgroundColor: TEAM_COLORS[t] }}
            />
          ))}
          {snap.recentDrops.length === 0 && (
            <span className="text-[10px] text-white/35">Drop results appear here</span>
          )}
        </div>
        {snap.caption && (
          <p className="text-[11px] font-semibold text-[#F5C438] truncate text-right flex-1 min-w-0">
            {snap.caption}
          </p>
        )}
      </div>
    </div>
  );
};
