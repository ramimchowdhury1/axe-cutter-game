import React from 'react';
import { X, Trash2, Trophy } from 'lucide-react';
import type { GameSnapshot } from '../game/types';
import { TEAM_COLORS } from '../game/types';

interface HistoryDrawerProps {
  open: boolean;
  snap: GameSnapshot;
  onClose: () => void;
  onClearHistory: () => void;
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

function formatTime(ts: number): string {
  try {
    return new Date(ts).toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export const HistoryDrawer: React.FC<HistoryDrawerProps> = ({
  open,
  snap,
  onClose,
  onClearHistory,
}) => {
  if (!open) return null;

  const totalDrops = snap.fairnessCounts[0] + snap.fairnessCounts[1];
  const leftPct = totalDrops > 0 ? Math.round((snap.fairnessCounts[0] / totalDrops) * 100) : 50;

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/65" onClick={onClose}>
      <div
        className="w-full max-w-[460px] max-h-[82dvh] flex flex-col rounded-t-2xl bg-[#0B2217] border-t border-white/15 animate-sheet-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
          <div className="flex items-center gap-2">
            <Trophy className="w-5 h-5 text-[#F5C438]" aria-hidden="true" />
            <h2 className="font-display font-extrabold text-xl tracking-wide text-white">
              MATCH HISTORY
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close history"
            className="w-9 h-9 flex items-center justify-center rounded-lg bg-white/10 text-white hover:bg-white/20 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 drawer-scroll space-y-5">
          {/* Summary Stats */}
          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="py-3 px-2 rounded-xl bg-white/5">
              <div className="text-[11px] text-slate-400 font-semibold">{snap.names[0]} Wins</div>
              <div className="font-display font-extrabold text-3xl text-[#29A8F2] tabular-nums">
                {snap.matches[0]}
              </div>
            </div>
            <div className="py-3 px-2 rounded-xl bg-white/5">
              <div className="text-[11px] text-slate-400 font-semibold">Best Streak</div>
              <div className="font-display font-extrabold text-3xl text-[#F5C438] tabular-nums">
                {Math.max(snap.bestStreak[0], snap.bestStreak[1])}
              </div>
            </div>
            <div className="py-3 px-2 rounded-xl bg-white/5">
              <div className="text-[11px] text-slate-400 font-semibold">{snap.names[1]} Wins</div>
              <div className="font-display font-extrabold text-3xl text-[#EF3E3A] tabular-nums">
                {snap.matches[1]}
              </div>
            </div>
          </div>

          {/* 50/50 Fairness Check */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-slate-300">
              <span className="font-semibold">Fair 50/50 Lane Balance</span>
              <span className="tabular-nums text-slate-400">
                {leftPct}% / {100 - leftPct}% ({totalDrops} drops)
              </span>
            </div>
            <div className="h-2 rounded-full overflow-hidden flex bg-white/10">
              <div className="h-full bg-[#29A8F2]" style={{ width: `${leftPct}%` }} />
              <div className="h-full bg-[#EF3E3A]" style={{ width: `${100 - leftPct}%` }} />
            </div>
            <p className="text-[11px] text-slate-400">
              Drop lanes alternate symmetrically every round with mirrored obstacles and flipping spinner direction.
            </p>
          </div>

          {/* Past Matches Log */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Completed Matches ({snap.history.length})
              </h3>
              {snap.history.length > 0 && (
                <button
                  type="button"
                  onClick={onClearHistory}
                  className="flex items-center gap-1 text-xs font-semibold text-red-400 hover:text-red-300 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  Clear
                </button>
              )}
            </div>

            {snap.history.length === 0 ? (
              <div className="py-8 text-center text-sm text-slate-400 rounded-xl bg-white/[0.03]">
                No completed matches yet. Finish a match to record it here.
              </div>
            ) : (
              <div className="divide-y divide-white/10 border-t border-b border-white/10">
                {snap.history.map((m) => (
                  <div key={m.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className="font-display font-bold text-lg leading-none"
                          style={{ color: TEAM_COLORS[m.winner] }}
                        >
                          {snap.names[m.winner]} Won
                        </span>
                        <span className="text-[11px] text-slate-400 tabular-nums">
                          · {formatDuration(m.durationSec)}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        {formatTime(m.completedAt)} · Best streak {Math.max(m.bestStreak[0], m.bestStreak[1])}
                      </div>
                    </div>
                    <div className="font-display font-extrabold text-2xl tabular-nums shrink-0">
                      <span className="text-[#29A8F2]">{m.score[0]}</span>
                      <span className="text-white/30 mx-1">–</span>
                      <span className="text-[#EF3E3A]">{m.score[1]}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
