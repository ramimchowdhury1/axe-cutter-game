import React from 'react';
import { Play, Trophy } from 'lucide-react';
import type { GameSnapshot } from '../game/types';
import { TEAM_COLORS } from '../game/types';

interface WinnerOverlayProps {
  snap: GameSnapshot;
  photo: string | null;
  onPlayAgain: () => void;
}

export const WinnerOverlay: React.FC<WinnerOverlayProps> = ({
  snap,
  photo,
  onPlayAgain,
}) => {
  if (snap.winner === null) return null;
  const w = snap.winner;
  const color = TEAM_COLORS[w];

  return (
    <div className="absolute inset-0 z-30 flex flex-col items-center justify-center px-6 text-center bg-[#04110B]/82 animate-pop-in">
      <div
        className="w-24 h-24 rounded-full mb-4 flex items-center justify-center relative overflow-hidden shadow-[0_0_40px_rgba(245,196,56,0.45)]"
        style={{
          border: `4px solid ${color}`,
          backgroundColor: w === 0 ? '#0D4E78' : '#7A1614',
          backgroundImage: photo ? `url(${photo})` : undefined,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
        }}
      >
        {!photo && (
          <Trophy className="w-11 h-11 text-[#F5C438]" aria-hidden="true" />
        )}
      </div>

      <div className="text-xs font-bold tracking-[0.22em] text-[#F5C438] uppercase mb-1">
        Match Champion
      </div>
      <h2
        className="font-display font-extrabold text-5xl tracking-wide leading-none mb-2"
        style={{ color }}
      >
        {snap.names[w].toUpperCase()} WINS!
      </h2>

      <div className="flex items-center gap-4 text-lg font-display font-bold tabular-nums text-white mb-5">
        <span className="text-[#29A8F2]">{snap.score[0]}</span>
        <span className="text-white/35">–</span>
        <span className="text-[#EF3E3A]">{snap.score[1]}</span>
        <span className="text-white/30 text-sm">·</span>
        <span className="text-slate-300 text-sm">
          Series {snap.matches[0]}–{snap.matches[1]}
        </span>
      </div>

      <button
        type="button"
        onClick={onPlayAgain}
        className="flex items-center justify-center gap-2 min-h-[50px] px-8 rounded-xl bg-[#F5C438] text-[#061F14] font-display font-extrabold text-xl tracking-wider active:scale-95 transition-transform cursor-pointer whitespace-nowrap"
      >
        <Play className="w-5 h-5 fill-current" aria-hidden="true" />
        PLAY AGAIN
      </button>

      <p className="mt-4 text-xs font-medium text-slate-300 tabular-nums">
        Next match starts automatically in {snap.autoRestartRemaining}s
      </p>
    </div>
  );
};
