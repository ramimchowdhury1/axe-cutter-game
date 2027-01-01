import React from 'react';
import { Play, SlidersHorizontal, Download } from 'lucide-react';
import type { GameSnapshot } from '../game/types';

interface TitleOverlayProps {
  snap: GameSnapshot;
  onStart: () => void;
  onOpenSettings: () => void;
  canInstall: boolean;
  onInstall: () => void;
}

export const TitleOverlay: React.FC<TitleOverlayProps> = ({
  snap,
  onStart,
  onOpenSettings,
  canInstall,
  onInstall,
}) => {
  const hasSavedProgress = snap.score[0] + snap.score[1] > 0;

  return (
    <div className="absolute inset-0 z-20 flex flex-col items-center justify-center px-6 text-center bg-gradient-to-b from-[#04110B]/70 via-[#04110B]/45 to-[#04110B]/85 animate-pop-in">
      {/* Bespoke Inline SVG Stadium Emblem */}
      <svg
        viewBox="0 0 280 96"
        className="w-64 max-w-[85%] mb-2 drop-shadow-[0_6px_18px_rgba(0,0,0,0.65)]"
        role="img"
        aria-label="AXE CUTTER LIVE"
      >
        <defs>
          <linearGradient id="goldGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#FFF0A6" />
            <stop offset="50%" stopColor="#F5C438" />
            <stop offset="100%" stopColor="#D97706" />
          </linearGradient>
        </defs>
        {/* Crossed stadium banner accents */}
        <path d="M24 20 H102" stroke="#29A8F2" strokeWidth="3" strokeLinecap="round" />
        <path d="M178 20 H256" stroke="#EF3E3A" strokeWidth="3" strokeLinecap="round" />
        <circle cx="140" cy="20" r="10" fill="url(#goldGrad)" />
        <path d="M135 20 L139 24 L146 16" stroke="#422006" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" fill="none" />
        <text
          x="140"
          y="62"
          textAnchor="middle"
          fill="#FFFFFF"
          fontFamily="'Barlow Condensed', system-ui, sans-serif"
          fontWeight="800"
          fontSize="44"
          letterSpacing="2"
        >
          AXE CUTTER
        </text>
        <text
          x="140"
          y="84"
          textAnchor="middle"
          fill="#F5C438"
          fontFamily="'Barlow Condensed', system-ui, sans-serif"
          fontWeight="700"
          fontSize="18"
          letterSpacing="5"
        >
          • LIVE •
        </text>
      </svg>

      <h1 className="font-display font-bold text-2xl sm:text-[26px] tracking-wide text-white/95 mb-1 text-balance">
        <span className="text-[#29A8F2]">{snap.names[0]}</span>
        <span className="text-white/45 mx-2">vs</span>
        <span className="text-[#EF3E3A]">{snap.names[1]}</span>
      </h1>
      <p className="text-xs font-medium text-slate-300/90 max-w-[280px] mb-7">
        Fair 50/50 stadium drop · First to {snap.target} · {snap.activeLayoutLabel}
      </p>

      <button
        type="button"
        onClick={onStart}
        className="flex items-center justify-center gap-2.5 min-h-[52px] px-9 rounded-xl bg-[#F5C438] text-[#061F14] font-display font-extrabold text-2xl tracking-wider shadow-[0_8px_28px_rgba(245,196,56,0.35)] active:scale-95 transition-transform cursor-pointer whitespace-nowrap"
      >
        <Play className="w-6 h-6 fill-current" aria-hidden="true" />
        {hasSavedProgress ? 'RESUME MATCH' : 'START MATCH'}
      </button>

      <div className="mt-4 flex items-center gap-3">
        <button
          type="button"
          onClick={onOpenSettings}
          className="flex items-center gap-2 min-h-[42px] px-4 rounded-lg bg-white/10 hover:bg-white/15 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
        >
          <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
          Audio & Setup
        </button>

        {canInstall && (
          <button
            type="button"
            onClick={onInstall}
            className="flex items-center gap-2 min-h-[42px] px-4 rounded-lg bg-[#29A8F2]/20 hover:bg-[#29A8F2]/30 text-[#8FD9FF] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            Install App
          </button>
        )}
      </div>

      <p className="mt-8 text-[11px] text-white/55 tracking-wide">
        Tap photos above to customize · Space to pause · F for fullscreen
      </p>
    </div>
  );
};
