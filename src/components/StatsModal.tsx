import { useEffect, useState } from 'react';
import { AvatarSvg } from '../assets';
import type { PlayerProfile } from '../types';

export type StatsModalProps = {
  isOpen: boolean;
  profile: PlayerProfile;
  onResetStats: () => void;
  onClose: () => void;
};

export function StatsModal({ isOpen, profile, onResetStats, onClose }: StatsModalProps) {
  const [confirmingReset, setConfirmingReset] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setConfirmingReset(false);

    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) {
    return null;
  }

  const { stats } = profile;
  const winRate =
    stats.gamesPlayed > 0 ? Math.round((stats.wins / stats.gamesPlayed) * 100) : 0;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="stats-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="luxury-modal stats-modal">
        <div className="luxury-modal-header">
          <div className="stats-player-heading">
            <div className="stats-avatar-ring">
              <AvatarSvg avatar={profile.avatar} size={44} />
            </div>
            <div>
              <span className="eyebrow-tag">Lifetime Ledger</span>
              <h2 id="stats-modal-title">{profile.name}</h2>
            </div>
          </div>
          <button
            type="button"
            className="modal-close-btn"
            onClick={onClose}
            aria-label="Close statistics modal"
          >
            ✕
          </button>
        </div>

        <div className="stats-grid">
          <div className="stat-tile">
            <span className="stat-label">Matches</span>
            <strong className="stat-value">{stats.gamesPlayed}</strong>
            <span className="stat-sub">{stats.wins} won</span>
          </div>
          <div className="stat-tile stat-tile-accent">
            <span className="stat-label">Win %</span>
            <strong className="stat-value">{winRate}%</strong>
            <span className="stat-sub">
              {stats.gamesPlayed === 0 ? 'No matches yet' : `${stats.gamesPlayed - stats.wins} lost`}
            </span>
          </div>
          <div className="stat-tile">
            <span className="stat-label">Win Streak</span>
            <strong className="stat-value">{stats.currentWinStreak}</strong>
            <span className="stat-sub">Current run</span>
          </div>
          <div className="stat-tile">
            <span className="stat-label">Best Streak</span>
            <strong className="stat-value">{stats.bestWinStreak}</strong>
            <span className="stat-sub">Personal record</span>
          </div>
          <div className="stat-tile">
            <span className="stat-label">Sequences Forged</span>
            <strong className="stat-value">{stats.sequencesForged}</strong>
            <span className="stat-sub">Lines locked</span>
          </div>
          <div className="stat-tile">
            <span className="stat-label">2-Eyed Wilds</span>
            <strong className="stat-value">{stats.twoEyedWilds}</strong>
            <span className="stat-sub">Wild placements</span>
          </div>
          <div className="stat-tile stat-tile-wide">
            <span className="stat-label">1-Eyed Removals</span>
            <strong className="stat-value">{stats.oneEyedRemovals}</strong>
            <span className="stat-sub">Opponent chips cleared</span>
          </div>
        </div>

        <div className="stats-modal-footer">
          {!confirmingReset ? (
            <button
              type="button"
              className="btn-danger-ghost"
              disabled={stats.gamesPlayed === 0 && stats.sequencesForged === 0}
              onClick={() => setConfirmingReset(true)}
            >
              Reset Stats
            </button>
          ) : (
            <div className="stats-reset-confirm">
              <span>Clear all lifetime stats?</span>
              <button
                type="button"
                className="btn-danger-solid"
                onClick={() => {
                  onResetStats();
                  setConfirmingReset(false);
                }}
              >
                Confirm Reset
              </button>
              <button
                type="button"
                className="btn-ghost-brass"
                onClick={() => setConfirmingReset(false)}
              >
                Cancel
              </button>
            </div>
          )}

          <button type="button" className="btn-gold-primary" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
