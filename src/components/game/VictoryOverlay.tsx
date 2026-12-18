import React, { useEffect, useMemo, useRef, useState } from 'react';
import { TEAM_META } from '../../assets';
import { soundEngine } from '../../audio';
import type { PublicGameState, ReplayFrame, TeamId } from '../../types';
import './table.css';

export interface VictoryOverlayProps {
  state: PublicGameState;
  isHost: boolean;
  replayFrames: ReplayFrame[];
  activeReplayIndex: number | null;
  onSelectReplayIndex: (index: number | null) => void;
  onRematch: () => void;
  onLeave: () => void;
}

interface ConfettiParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  color: string;
  rotation: number;
  vRot: number;
  tumblePhase: number;
  tumbleSpeed: number;
  kind: 'foil' | 'spark';
  alpha: number;
}

const GOLD_FOIL_COLORS = ['#f6d97e', '#d8b35e', '#fff3c4', '#e5bd5b'];

function createParticle(
  width: number,
  height: number,
  teamColors: readonly string[],
  burstMode: boolean,
): ConfettiParticle {
  const isSpark = Math.random() < 0.34;
  const palette = isSpark ? teamColors : GOLD_FOIL_COLORS;
  const color = palette[Math.floor(Math.random() * palette.length)];

  if (burstMode) {
    const originX = width * (0.28 + Math.random() * 0.44);
    const originY = height * (0.34 + Math.random() * 0.22);
    const angle = Math.random() * Math.PI * 2;
    const speed = 3.2 + Math.random() * 7.2;
    return {
      x: originX,
      y: originY,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 2.6,
      w: isSpark ? 4.5 : 7 + Math.random() * 6,
      h: isSpark ? 4.5 : 4 + Math.random() * 4,
      color,
      rotation: Math.random() * Math.PI * 2,
      vRot: (Math.random() - 0.5) * 0.16,
      tumblePhase: Math.random() * Math.PI * 2,
      tumbleSpeed: 0.08 + Math.random() * 0.12,
      kind: isSpark ? 'spark' : 'foil',
      alpha: 0.96,
    };
  }

  return {
    x: Math.random() * width,
    y: -20 - Math.random() * height * 0.35,
    vx: (Math.random() - 0.5) * 1.4,
    vy: 1.5 + Math.random() * 2.5,
    w: isSpark ? 3.5 : 6.5 + Math.random() * 5.5,
    h: isSpark ? 3.5 : 3.5 + Math.random() * 4,
    color,
    rotation: Math.random() * Math.PI * 2,
    vRot: (Math.random() - 0.5) * 0.12,
    tumblePhase: Math.random() * Math.PI * 2,
    tumbleSpeed: 0.06 + Math.random() * 0.1,
    kind: isSpark ? 'spark' : 'foil',
    alpha: 0.9,
  };
}

function seriesBannerSubtitle(state: PublicGameState, winnerTeam: TeamId | null): string {
  if (!winnerTeam) {
    return 'All cards exhausted — tabletop stalemate!';
  }
  const winnerName = TEAM_META[winnerTeam].label;
  if (state.series.seriesWinner) {
    return `${TEAM_META[state.series.seriesWinner].label} claims the championship series!`;
  }
  if (state.series.format === 3) {
    return `${winnerName} takes Game ${state.series.gamesPlayed} in the Best-of-3 series`;
  }
  if (state.series.format === 5) {
    return `${winnerName} takes Game ${state.series.gamesPlayed} in the Best-of-5 series`;
  }
  if (state.series.format === 0 && state.series.gamesPlayed > 1) {
    return `${winnerName} wins Match #${state.series.gamesPlayed}`;
  }
  return `${winnerName} forged ${state.config.sequencesToWin} winning ${
    state.config.sequencesToWin === 1 ? 'sequence' : 'sequences'
  }!`;
}

export function VictoryOverlay({
  state,
  isHost,
  replayFrames,
  activeReplayIndex,
  onSelectReplayIndex,
  onRematch,
  onLeave,
}: VictoryOverlayProps): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fanfareKeyRef = useRef<string | null>(null);
  const [autoPlaying, setAutoPlaying] = useState<boolean>(false);

  const isDraw = state.winnerTeam === null;
  const winnerTeam: TeamId | null = state.winnerTeam;
  const winnerMeta = winnerTeam
    ? TEAM_META[winnerTeam]
    : { label: 'Draw', hex: '#d8b35e', lightHex: '#f6d97e' };
  const isReplayActive = activeReplayIndex !== null;

  const activeTeams: TeamId[] = useMemo(
    () => (state.config.teamCount === 3 ? ['blue', 'green', 'red'] : ['blue', 'green']),
    [state.config.teamCount],
  );

  // Play victory fanfare once per completed match
  useEffect(() => {
    const key = `${state.roomCode}:${state.series.gamesPlayed}:${state.turnNumber}:${winnerTeam ?? 'draw'}`;
    if (fanfareKeyRef.current !== key) {
      fanfareKeyRef.current = key;
      soundEngine.playVictoryFanfare();
    }
  }, [state.roomCode, state.series.gamesPlayed, state.turnNumber, winnerTeam]);

  // 60fps Gold Foil Confetti & Team Sparkwork canvas shower when Trophy view is visible
  useEffect(() => {
    if (isReplayActive) {
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return;
    }

    const teamColors = [winnerMeta.hex, winnerMeta.lightHex, '#ffffff'];
    let width = window.innerWidth;
    let height = window.innerHeight;

    const resize = (): void => {
      width = window.innerWidth;
      height = window.innerHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener('resize', resize);

    const reducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const particles: ConfettiParticle[] = [];
    for (let i = 0; i < 64; i += 1) {
      particles.push(createParticle(width, height, teamColors, true));
    }
    for (let i = 0; i < 54; i += 1) {
      const p = createParticle(width, height, teamColors, false);
      p.y = Math.random() * height;
      particles.push(p);
    }

    const drawParticle = (p: ConfettiParticle): void => {
      ctx.save();
      ctx.globalAlpha = p.alpha;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);
      if (p.kind === 'spark') {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(0, 0, p.w * 0.5, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const scaleY = Math.max(0.22, Math.abs(Math.cos(p.tumblePhase)));
        ctx.scale(1, scaleY);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      }
      ctx.restore();
    };

    if (reducedMotion) {
      ctx.clearRect(0, 0, width, height);
      for (const p of particles) {
        drawParticle(p);
      }
      return () => {
        window.removeEventListener('resize', resize);
      };
    }

    let rafId = 0;
    const startTime = performance.now();
    let lastTime = startTime;
    const CONFETTI_DURATION_MS = 6500;

    const loop = (now: number): void => {
      const dt = Math.min(32, Math.max(8, now - lastTime)) / 16.67;
      lastTime = now;
      const spawning = now - startTime < CONFETTI_DURATION_MS;

      ctx.clearRect(0, 0, width, height);

      let aliveCount = 0;
      for (let i = 0; i < particles.length; i += 1) {
        const p = particles[i];
        if (p.alpha <= 0) continue;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 0.992;
        p.vy = Math.min(5.2, p.vy + 0.065 * dt);
        p.rotation += p.vRot * dt;
        p.tumblePhase += p.tumbleSpeed * dt;

        if (p.y > height + 24 || p.x < -30 || p.x > width + 30) {
          if (spawning) {
            particles[i] = createParticle(width, height, teamColors, false);
            aliveCount += 1;
            drawParticle(particles[i]);
          } else {
            p.alpha = 0;
          }
          continue;
        }

        aliveCount += 1;
        drawParticle(p);
      }

      if (aliveCount > 0) {
        rafId = window.requestAnimationFrame(loop);
      } else {
        rafId = 0;
      }
    };

    rafId = window.requestAnimationFrame(loop);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [isReplayActive, winnerMeta.hex, winnerMeta.lightHex]);

  // Stop auto-play if leaving replay mode
  useEffect(() => {
    if (!isReplayActive && autoPlaying) {
      setAutoPlaying(false);
    }
  }, [autoPlaying, isReplayActive]);

  // Auto-step timer in Replay Scrubber
  useEffect(() => {
    if (!isReplayActive || !autoPlaying || replayFrames.length === 0) {
      return;
    }
    const maxIndex = replayFrames.length - 1;
    if (activeReplayIndex >= maxIndex) {
      setAutoPlaying(false);
      return;
    }
    const timerId = window.setInterval(() => {
      const next = Math.min(maxIndex, activeReplayIndex + 1);
      onSelectReplayIndex(next);
      if (next >= maxIndex) {
        setAutoPlaying(false);
      }
    }, 700);
    return () => {
      window.clearInterval(timerId);
    };
  }, [activeReplayIndex, autoPlaying, isReplayActive, onSelectReplayIndex, replayFrames.length]);

  if (isReplayActive) {
    const maxIndex = Math.max(0, replayFrames.length - 1);
    const clampedIndex = Math.min(Math.max(0, activeReplayIndex), maxIndex);
    const frame = replayFrames[clampedIndex];

    return (
      <div className="replay-scrubber-bar" role="region" aria-label="Board replay scrubber">
        <div className="replay-scrubber__top">
          <div className="replay-scrubber__label">
            <span className="replay-scrubber__badge font-display">
              MOVE {replayFrames.length > 0 ? clampedIndex + 1 : 0} / {replayFrames.length}
            </span>
            <span className="replay-scrubber__move-text">
              {frame ? frame.label : 'No recorded moves'}
            </span>
          </div>

          <button
            type="button"
            className="victory-btn victory-btn--gold replay-scrubber__trophy-btn"
            onClick={() => {
              setAutoPlaying(false);
              onSelectReplayIndex(null);
            }}
          >
            Back to Trophy
          </button>
        </div>

        <div className="replay-scrubber__controls">
          <button
            type="button"
            className="replay-step-btn"
            disabled={clampedIndex <= 0}
            onClick={() => {
              setAutoPlaying(false);
              onSelectReplayIndex(Math.max(0, clampedIndex - 1));
            }}
          >
            ‹ Prev
          </button>

          <button
            type="button"
            className="replay-step-btn replay-step-btn--play"
            disabled={replayFrames.length <= 1}
            onClick={() => {
              if (clampedIndex >= maxIndex) {
                onSelectReplayIndex(0);
                setAutoPlaying(true);
              } else {
                setAutoPlaying((prev) => !prev);
              }
            }}
          >
            {autoPlaying ? 'Pause' : 'Play'}
          </button>

          <input
            type="range"
            className="replay-scrubber__range"
            aria-label="Replay move slider"
            min={0}
            max={maxIndex}
            value={clampedIndex}
            onChange={(e) => {
              setAutoPlaying(false);
              onSelectReplayIndex(Number(e.target.value));
            }}
          />

          <button
            type="button"
            className="replay-step-btn"
            disabled={clampedIndex >= maxIndex}
            onClick={() => {
              setAutoPlaying(false);
              onSelectReplayIndex(Math.min(maxIndex, clampedIndex + 1));
            }}
          >
            Next ›
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className="victory-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="victory-banner-title"
      style={
        {
          '--winner-color': winnerMeta.hex,
          '--winner-light': winnerMeta.lightHex,
        } as React.CSSProperties
      }
    >
      <canvas ref={canvasRef} className="victory-confetti-canvas" aria-hidden="true" />

      <div className="victory-modal">
        <div className="victory-banner">
          <span className="victory-crown" aria-hidden="true">
            {isDraw ? '🤝' : '👑'}
          </span>
          <div className="victory-eyebrow font-display">
            {state.series.seriesWinner
              ? 'SERIES CHAMPIONSHIP'
              : isDraw
                ? 'TABLETOP STALEMATE'
                : 'MATCH COMPLETE'}
          </div>
          <h2 id="victory-banner-title" className="victory-title font-display">
            {isDraw ? 'Match Draw!' : `${winnerMeta.label} Wins!`}
          </h2>
          <p className="victory-subtitle">{seriesBannerSubtitle(state, winnerTeam)}</p>
        </div>

        {/* Series & Match Scoreboard */}
        <div className="victory-scoreboard">
          {activeTeams.map((team) => {
            const meta = TEAM_META[team];
            const isWinner = team === winnerTeam;
            return (
              <div
                key={team}
                className={`victory-score-tile${isWinner ? ' victory-score-tile--winner' : ''}`}
                style={
                  {
                    '--tile-team-color': meta.hex,
                    '--tile-team-light': meta.lightHex,
                  } as React.CSSProperties
                }
              >
                <div className="victory-score-tile__team">
                  <span className="victory-score-tile__dot" aria-hidden="true" />
                  <span>{meta.label}</span>
                </div>
                <div className="victory-score-tile__numbers">
                  <span>
                    <strong>{state.scores[team] ?? 0}</strong> seq
                  </span>
                  {state.series.format !== 1 && (
                    <span className="victory-score-tile__series">
                      {state.series.wins[team] ?? 0} series W
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Post-Game Awards */}
        {state.awards.length > 0 && (
          <div className="victory-awards-section">
            <div className="victory-section-label font-display">TABLETOP HONORS</div>
            <div className="victory-awards-grid">
              {state.awards.map((award) => {
                const awardTeam = TEAM_META[award.team];
                return (
                  <div
                    key={award.id}
                    className="victory-award-card"
                    style={
                      {
                        '--award-team-color': awardTeam.hex,
                        '--award-team-light': awardTeam.lightHex,
                      } as React.CSSProperties
                    }
                  >
                    <div className="victory-award-card__head">
                      <span className="victory-award-card__icon" aria-hidden="true">
                        {award.icon}
                      </span>
                      <span className="victory-award-card__title font-display">{award.title}</span>
                    </div>
                    <div className="victory-award-card__winner">{award.winnerName}</div>
                    <div className="victory-award-card__meta">
                      <span>{award.valueLabel}</span>
                      <span className="victory-award-card__sub">{award.subtitle}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Primary Actions */}
        <div className="victory-actions">
          {isHost ? (
            <button
              type="button"
              className="victory-btn victory-btn--gold"
              onClick={onRematch}
            >
              {state.series.seriesWinner ? 'Start New Series' : 'Instant Rematch'}
            </button>
          ) : (
            <div className="victory-waiting-host">
              Waiting for host to deal rematch…
            </div>
          )}

          {replayFrames.length > 0 && (
            <button
              type="button"
              className="victory-btn victory-btn--secondary"
              onClick={() => onSelectReplayIndex(0)}
            >
              Inspect &amp; Replay Board
            </button>
          )}

          <button
            type="button"
            className="victory-btn victory-btn--ghost"
            onClick={onLeave}
          >
            Leave Table
          </button>
        </div>
      </div>
    </div>
  );
}
