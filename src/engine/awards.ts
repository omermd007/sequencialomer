import type { MatchAward, MoveRecord, PlayerSeat, ReplayFrame, TeamId } from '../types/game';

function formatMoveLabel(move: MoveRecord): string {
  switch (move.type) {
    case 'place':
      return `Turn ${move.turn}: ${move.playerName} played ${move.card}`;
    case 'jack-wild':
      return `Turn ${move.turn}: ${move.playerName} placed wild ${move.card}`;
    case 'jack-remove':
      return `Turn ${move.turn}: ${move.playerName} removed ${move.removedTeam ?? 'opponent'} chip (${move.card})`;
    case 'dead-swap':
      return `Turn ${move.turn}: ${move.playerName} swapped dead ${move.card}`;
  }
}

export function computeMatchAwards(
  moveHistory: MoveRecord[],
  players: Record<string, PlayerSeat>,
  winnerTeam: TeamId,
): MatchAward[] {
  if (moveHistory.length === 0) {
    return [];
  }

  const awards: MatchAward[] = [];

  // 1. Sequence Finisher: player on winning team who closed the deciding sequence
  let finisherMove: MoveRecord | undefined;
  for (let i = moveHistory.length - 1; i >= 0; i -= 1) {
    const move = moveHistory[i];
    if (move.team === winnerTeam && move.formedSequenceIds.length > 0) {
      finisherMove = move;
      break;
    }
  }
  if (!finisherMove) {
    for (let i = moveHistory.length - 1; i >= 0; i -= 1) {
      if (moveHistory[i].team === winnerTeam) {
        finisherMove = moveHistory[i];
        break;
      }
    }
  }
  if (finisherMove) {
    const finisherUid = finisherMove.uid;
    const totalSequences = moveHistory
      .filter((m) => m.uid === finisherUid)
      .reduce((acc, m) => acc + m.formedSequenceIds.length, 0);
    const seat = players[finisherUid];
    awards.push({
      id: 'finisher',
      title: 'Sequence Finisher',
      subtitle: 'Sealed the decisive line',
      icon: '👑',
      winnerUid: finisherUid,
      winnerName: seat?.name ?? finisherMove.playerName,
      team: seat?.team ?? winnerTeam,
      valueLabel: totalSequences > 1 ? `${totalSequences} sequences` : 'Winning shot',
    });
  }

  // 2. Jack Assassin: most one-eyed Jack removals
  const removalCounts = new Map<string, { count: number; lastMove: MoveRecord }>();
  for (const move of moveHistory) {
    if (move.type === 'jack-remove') {
      const prev = removalCounts.get(move.uid);
      removalCounts.set(move.uid, {
        count: (prev?.count ?? 0) + 1,
        lastMove: move,
      });
    }
  }
  if (removalCounts.size > 0) {
    let bestUid = '';
    let bestCount = 0;
    let bestTeam: TeamId = winnerTeam;
    let bestName = '';
    for (const [uid, entry] of removalCounts.entries()) {
      const seat = players[uid];
      const team = seat?.team ?? entry.lastMove.team;
      const isBetter =
        entry.count > bestCount ||
        (entry.count === bestCount && team === winnerTeam && bestTeam !== winnerTeam);
      if (isBetter) {
        bestUid = uid;
        bestCount = entry.count;
        bestTeam = team;
        bestName = seat?.name ?? entry.lastMove.playerName;
      }
    }
    if (bestCount > 0) {
      awards.push({
        id: 'assassin',
        title: 'Jack Assassin',
        subtitle: 'Most opponent chips removed',
        icon: '🗡️',
        winnerUid: bestUid,
        winnerName: bestName,
        team: bestTeam,
        valueLabel: `${bestCount} ${bestCount === 1 ? 'removal' : 'removals'}`,
      });
    }
  }

  // 3. Wild Architect: most two-eyed Jack wild placements
  const wildCounts = new Map<string, { count: number; lastMove: MoveRecord }>();
  for (const move of moveHistory) {
    if (move.type === 'jack-wild') {
      const prev = wildCounts.get(move.uid);
      wildCounts.set(move.uid, {
        count: (prev?.count ?? 0) + 1,
        lastMove: move,
      });
    }
  }
  if (wildCounts.size > 0) {
    let bestUid = '';
    let bestCount = 0;
    let bestTeam: TeamId = winnerTeam;
    let bestName = '';
    for (const [uid, entry] of wildCounts.entries()) {
      const seat = players[uid];
      const team = seat?.team ?? entry.lastMove.team;
      const isBetter =
        entry.count > bestCount ||
        (entry.count === bestCount && team === winnerTeam && bestTeam !== winnerTeam);
      if (isBetter) {
        bestUid = uid;
        bestCount = entry.count;
        bestTeam = team;
        bestName = seat?.name ?? entry.lastMove.playerName;
      }
    }
    if (bestCount > 0) {
      awards.push({
        id: 'architect',
        title: 'Wild Architect',
        subtitle: 'Master of two-eyed wilds',
        icon: '🃏',
        winnerUid: bestUid,
        winnerName: bestName,
        team: bestTeam,
        valueLabel: `${bestCount} ${bestCount === 1 ? 'wild' : 'wilds'}`,
      });
    }
  }

  // 4. Speed Demon: fastest average turn duration
  const timingStats = new Map<
    string,
    { totalMs: number; count: number; team: TeamId; name: string }
  >();
  for (const move of moveHistory) {
    if (move.type === 'dead-swap') {
      continue;
    }
    const seat = players[move.uid];
    const prev = timingStats.get(move.uid);
    timingStats.set(move.uid, {
      totalMs: (prev?.totalMs ?? 0) + Math.max(0, move.durationMs),
      count: (prev?.count ?? 0) + 1,
      team: seat?.team ?? move.team,
      name: seat?.name ?? move.playerName,
    });
  }
  if (timingStats.size === 0) {
    for (const move of moveHistory) {
      const seat = players[move.uid];
      const prev = timingStats.get(move.uid);
      timingStats.set(move.uid, {
        totalMs: (prev?.totalMs ?? 0) + Math.max(0, move.durationMs),
        count: (prev?.count ?? 0) + 1,
        team: seat?.team ?? move.team,
        name: seat?.name ?? move.playerName,
      });
    }
  }

  let speedUid = '';
  let speedAvgMs = Number.POSITIVE_INFINITY;
  let speedTeam: TeamId = winnerTeam;
  let speedName = '';
  for (const [uid, stat] of timingStats.entries()) {
    const avg = stat.totalMs / stat.count;
    if (
      avg < speedAvgMs ||
      (avg === speedAvgMs && stat.team === winnerTeam && speedTeam !== winnerTeam)
    ) {
      speedUid = uid;
      speedAvgMs = avg;
      speedTeam = stat.team;
      speedName = stat.name;
    }
  }
  if (speedUid) {
    awards.push({
      id: 'speedster',
      title: 'Speed Demon',
      subtitle: 'Fastest average turn',
      icon: '⚡',
      winnerUid: speedUid,
      winnerName: speedName,
      team: speedTeam,
      valueLabel: `${(speedAvgMs / 1000).toFixed(1)}s avg`,
    });
  }

  return awards;
}

export function buildReplayFrames(moveHistory: MoveRecord[]): ReplayFrame[] {
  return moveHistory.map((move, index) => {
    const frame: ReplayFrame = {
      moveIndex: index,
      label: formatMoveLabel(move),
      chips: { ...(move.boardSnapshot ?? {}) },
      lockedCells: new Set((move.lockedSnapshot ?? []).flat()),
    };
    if (move.target) {
      frame.highlightCoord = { row: move.target.row, col: move.target.col };
    }
    return frame;
  });
}
