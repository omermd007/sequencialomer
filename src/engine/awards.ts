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

interface PlayerMatchStats {
  uid: string;
  name: string;
  team: TeamId;
  placements: number;
  removals: number;
  wilds: number;
  deadSwaps: number;
  sequencesFormed: number;
  totalActionMs: number;
  actionCount: number;
  fastestMoveMs: number;
  slowestMoveMs: number;
  hearts: number;
  spades: number;
  diamonds: number;
  clubs: number;
  aces: number;
  faceCards: number;
  lowCards: number;
  highCards: number;
  cornerAdjacent: number;
  outerRing: number;
  innerCore: number;
  removalsAgainstWinner: number;
  firstMoveTurn: number;
}

const CORNER_ADJACENT_KEYS = new Set([
  '0,1',
  '1,0',
  '1,1',
  '0,8',
  '1,9',
  '1,8',
  '8,0',
  '9,1',
  '8,1',
  '8,9',
  '9,8',
  '8,8',
]);

function pickVariant<T>(items: readonly T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

function shuffleInPlace<T>(arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function bestBy(
  stats: PlayerMatchStats[],
  scoreFn: (s: PlayerMatchStats) => number,
  winnerTeam: TeamId | null,
  minValue = 1,
): PlayerMatchStats | null {
  let best: PlayerMatchStats | null = null;
  let bestScore = minValue - 1;
  for (const s of stats) {
    const val = scoreFn(s);
    if (val < minValue) continue;
    const isBetter =
      !best ||
      val > bestScore ||
      (val === bestScore && winnerTeam !== null && s.team === winnerTeam && best.team !== winnerTeam);
    if (isBetter) {
      best = s;
      bestScore = val;
    }
  }
  return best;
}

export function computeMatchAwards(
  moveHistory: MoveRecord[],
  players: Record<string, PlayerSeat>,
  winnerTeam: TeamId | null,
): MatchAward[] {
  if (moveHistory.length === 0) {
    return [];
  }

  const statsMap = new Map<string, PlayerMatchStats>();
  const ensure = (move: MoveRecord): PlayerMatchStats => {
    let entry = statsMap.get(move.uid);
    if (!entry) {
      const seat = players[move.uid];
      entry = {
        uid: move.uid,
        name: seat?.name ?? move.playerName,
        team: seat?.team ?? move.team,
        placements: 0,
        removals: 0,
        wilds: 0,
        deadSwaps: 0,
        sequencesFormed: 0,
        totalActionMs: 0,
        actionCount: 0,
        fastestMoveMs: Number.POSITIVE_INFINITY,
        slowestMoveMs: 0,
        hearts: 0,
        spades: 0,
        diamonds: 0,
        clubs: 0,
        aces: 0,
        faceCards: 0,
        lowCards: 0,
        highCards: 0,
        cornerAdjacent: 0,
        outerRing: 0,
        innerCore: 0,
        removalsAgainstWinner: 0,
        firstMoveTurn: move.turn,
      };
      statsMap.set(move.uid, entry);
    }
    return entry;
  };

  for (const move of moveHistory) {
    const s = ensure(move);
    const suit = move.card.slice(-1);
    const rank = move.card.slice(0, -1);

    if (suit === 'H') s.hearts += 1;
    else if (suit === 'S') s.spades += 1;
    else if (suit === 'D') s.diamonds += 1;
    else if (suit === 'C') s.clubs += 1;

    if (rank === 'A') s.aces += 1;
    if (rank === 'K' || rank === 'Q' || rank === 'J') s.faceCards += 1;
    if (rank === '2' || rank === '3' || rank === '4' || rank === '5') s.lowCards += 1;
    if (rank === '9' || rank === '10' || rank === 'Q' || rank === 'K' || rank === 'A') {
      s.highCards += 1;
    }

    s.sequencesFormed += move.formedSequenceIds.length;

    if (move.type === 'dead-swap') {
      s.deadSwaps += 1;
    } else {
      const dur = Math.max(0, move.durationMs);
      s.totalActionMs += dur;
      s.actionCount += 1;
      if (dur < s.fastestMoveMs) s.fastestMoveMs = dur;
      if (dur > s.slowestMoveMs) s.slowestMoveMs = dur;
    }

    if (move.type === 'place' || move.type === 'jack-wild') {
      s.placements += 1;
      if (move.type === 'jack-wild') s.wilds += 1;
      if (move.target) {
        const { row, col } = move.target;
        const key = `${row},${col}`;
        if (CORNER_ADJACENT_KEYS.has(key)) s.cornerAdjacent += 1;
        if (row === 0 || row === 9 || col === 0 || col === 9) s.outerRing += 1;
        if (row >= 3 && row <= 6 && col >= 3 && col <= 6) s.innerCore += 1;
      }
    } else if (move.type === 'jack-remove') {
      s.removals += 1;
      if (winnerTeam && move.removedTeam === winnerTeam) {
        s.removalsAgainstWinner += 1;
      }
    }
  }

  const allStats = Array.from(statsMap.values());
  const headlineAwards: MatchAward[] = [];
  const pool: MatchAward[] = [];

  // 1. Headline: Sequence Finisher (or Tabletop Stalemate MVP on a draw)
  if (winnerTeam) {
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
      const seat = players[finisherMove.uid];
      const totalSeqs = statsMap.get(finisherMove.uid)?.sequencesFormed ?? 0;
      const flavor = pickVariant([
        { title: 'Sequence Finisher', subtitle: 'Sealed the decisive line', icon: '👑' },
        { title: 'Clutch Closer', subtitle: 'Delivered the final blow', icon: '🏆' },
        { title: 'Checkmate Artist', subtitle: 'Closed out the board in style', icon: '👑' },
      ]);
      headlineAwards.push({
        id: 'finisher',
        title: flavor.title,
        subtitle: flavor.subtitle,
        icon: flavor.icon,
        winnerUid: finisherMove.uid,
        winnerName: seat?.name ?? finisherMove.playerName,
        team: seat?.team ?? winnerTeam,
        valueLabel: totalSeqs > 1 ? `${totalSeqs} sequences` : 'Winning shot',
      });
    }
  }

  // 2. Jack Assassin (most one-eyed Jack removals)
  const assassin = bestBy(allStats, (s) => s.removals, winnerTeam, 1);
  if (assassin) {
    const flavor = pickVariant([
      { title: 'Jack Assassin', subtitle: 'Most opponent chips launched', icon: '🗡️' },
      { title: 'Board Menace', subtitle: 'Relentless chip remover', icon: '💥' },
      { title: 'The Saboteur', subtitle: 'Wrecked enemy plans', icon: '🥷' },
    ]);
    pool.push({
      id: 'assassin',
      title: flavor.title,
      subtitle: flavor.subtitle,
      icon: flavor.icon,
      winnerUid: assassin.uid,
      winnerName: assassin.name,
      team: assassin.team,
      valueLabel: `${assassin.removals} ${assassin.removals === 1 ? 'removal' : 'removals'}`,
    });
  }

  // 3. Wild Architect (most two-eyed Jack wilds)
  const architect = bestBy(allStats, (s) => s.wilds, winnerTeam, 1);
  if (architect) {
    const flavor = pickVariant([
      { title: 'Wild Architect', subtitle: 'Master of two-eyed wilds', icon: '🃏' },
      { title: 'Master of Chaos', subtitle: 'Bent the board with wild Jacks', icon: '✨' },
      { title: 'Wildcard Wizard', subtitle: 'Turned wilds into gold', icon: '🎩' },
    ]);
    pool.push({
      id: 'architect',
      title: flavor.title,
      subtitle: flavor.subtitle,
      icon: flavor.icon,
      winnerUid: architect.uid,
      winnerName: architect.name,
      team: architect.team,
      valueLabel: `${architect.wilds} ${architect.wilds === 1 ? 'wild' : 'wilds'}`,
    });
  }

  // 4. Speed Demon (fastest average turn)
  const withTurns = allStats.filter((s) => s.actionCount > 0);
  if (withTurns.length > 0) {
    let fastest = withTurns[0];
    let fastestAvg = fastest.totalActionMs / fastest.actionCount;
    for (const s of withTurns) {
      const avg = s.totalActionMs / s.actionCount;
      if (
        avg < fastestAvg ||
        (avg === fastestAvg && winnerTeam && s.team === winnerTeam && fastest.team !== winnerTeam)
      ) {
        fastest = s;
        fastestAvg = avg;
      }
    }
    const flavor = pickVariant([
      { title: 'Speed Demon', subtitle: 'Fastest average turn', icon: '⚡' },
      { title: 'Turbo Tactician', subtitle: 'Played at lightning pace', icon: '🚀' },
      { title: 'No Hesitation', subtitle: 'Snappiest plays at the table', icon: '💨' },
    ]);
    pool.push({
      id: 'speedster',
      title: flavor.title,
      subtitle: flavor.subtitle,
      icon: flavor.icon,
      winnerUid: fastest.uid,
      winnerName: fastest.name,
      team: fastest.team,
      valueLabel: `${(fastestAvg / 1000).toFixed(1)}s avg`,
    });

    // 5. Grand Strategist (most thoughtful / longest average turn, when 2+ players)
    if (withTurns.length > 1) {
      let slowest = withTurns[0];
      let slowestAvg = slowest.totalActionMs / slowest.actionCount;
      for (const s of withTurns) {
        const avg = s.totalActionMs / s.actionCount;
        if (avg > slowestAvg) {
          slowest = s;
          slowestAvg = avg;
        }
      }
      if (slowest.uid !== fastest.uid && slowestAvg >= 2500) {
        const slowFlavor = pickVariant([
          { title: 'Grand Strategist', subtitle: 'Calculated every single angle', icon: '🧠' },
          { title: 'Deep Thinker', subtitle: 'Playing 4D Sequence', icon: '🦉' },
          { title: 'The Overthinker', subtitle: 'Took their sweet time', icon: '⏳' },
        ]);
        pool.push({
          id: 'strategist',
          title: slowFlavor.title,
          subtitle: slowFlavor.subtitle,
          icon: slowFlavor.icon,
          winnerUid: slowest.uid,
          winnerName: slowest.name,
          team: slowest.team,
          valueLabel: `${(slowestAvg / 1000).toFixed(1)}s avg`,
        });
      }
    }

    // 6. Quick Draw (single fastest move)
    let quickDraw = withTurns[0];
    for (const s of withTurns) {
      if (s.fastestMoveMs < quickDraw.fastestMoveMs) quickDraw = s;
    }
    if (Number.isFinite(quickDraw.fastestMoveMs)) {
      pool.push({
        id: 'quick-draw',
        title: 'Quick Draw',
        subtitle: 'Single fastest snap-play',
        icon: '🔫',
        winnerUid: quickDraw.uid,
        winnerName: quickDraw.name,
        team: quickDraw.team,
        valueLabel: `${(quickDraw.fastestMoveMs / 1000).toFixed(1)}s play`,
      });
    }
  }

  // 7. Corner Baron (placements adjacent to FREE corners)
  const cornerBaron = bestBy(allStats, (s) => s.cornerAdjacent, winnerTeam, 1);
  if (cornerBaron) {
    pool.push({
      id: 'corner-baron',
      title: pickVariant(['Corner Baron', 'Corner Gremlin', 'Free-Space Fanatic']),
      subtitle: 'Hunted the FREE corner spots',
      icon: '📐',
      winnerUid: cornerBaron.uid,
      winnerName: cornerBaron.name,
      team: cornerBaron.team,
      valueLabel: `${cornerBaron.cornerAdjacent} corner plays`,
    });
  }

  // 8. Center Stage (inner 4x4 board control)
  const centerKing = bestBy(allStats, (s) => s.innerCore, winnerTeam, 2);
  if (centerKing) {
    pool.push({
      id: 'center-stage',
      title: pickVariant(['Center Stage', 'Downtown Boss', 'Heart of the Board']),
      subtitle: 'Dominated the inner 4×4 core',
      icon: '🎯',
      winnerUid: centerKing.uid,
      winnerName: centerKing.name,
      team: centerKing.team,
      valueLabel: `${centerKing.innerCore} center chips`,
    });
  }

  // 9. Edge Runner (outer border placements)
  const edgeRunner = bestBy(allStats, (s) => s.outerRing, winnerTeam, 2);
  if (edgeRunner) {
    pool.push({
      id: 'edge-runner',
      title: pickVariant(['Edge Runner', 'Border Patrol', 'Perimeter Pro']),
      subtitle: 'Built along the outer rim',
      icon: '🧱',
      winnerUid: edgeRunner.uid,
      winnerName: edgeRunner.name,
      team: edgeRunner.team,
      valueLabel: `${edgeRunner.outerRing} edge chips`,
    });
  }

  // 10. Dead Card Alchemist
  const recycler = bestBy(allStats, (s) => s.deadSwaps, winnerTeam, 1);
  if (recycler) {
    pool.push({
      id: 'dead-alchemist',
      title: pickVariant(['Dead Card Alchemist', 'Master Recycler', 'Fresh Draw Magnet']),
      subtitle: 'Swapped dead cards like a pro',
      icon: '♻️',
      winnerUid: recycler.uid,
      winnerName: recycler.name,
      team: recycler.team,
      valueLabel: `${recycler.deadSwaps} ${recycler.deadSwaps === 1 ? 'swap' : 'swaps'}`,
    });
  }

  // 11. Suit Specialists (Hearts, Spades, Diamonds, Clubs)
  const heartMaster = bestBy(allStats, (s) => s.hearts, winnerTeam, 2);
  if (heartMaster) {
    pool.push({
      id: 'heartbreaker',
      title: 'Heartbreaker',
      subtitle: 'Most Hearts played',
      icon: '♥️',
      winnerUid: heartMaster.uid,
      winnerName: heartMaster.name,
      team: heartMaster.team,
      valueLabel: `${heartMaster.hearts} Hearts`,
    });
  }

  const spadeMaster = bestBy(allStats, (s) => s.spades, winnerTeam, 2);
  if (spadeMaster) {
    pool.push({
      id: 'spade-shark',
      title: 'Spade Shark',
      subtitle: 'Most Spades played',
      icon: '♠️',
      winnerUid: spadeMaster.uid,
      winnerName: spadeMaster.name,
      team: spadeMaster.team,
      valueLabel: `${spadeMaster.spades} Spades`,
    });
  }

  const diamondMaster = bestBy(allStats, (s) => s.diamonds, winnerTeam, 2);
  if (diamondMaster) {
    pool.push({
      id: 'diamond-tycoon',
      title: 'Diamond Tycoon',
      subtitle: 'Most Diamonds played',
      icon: '♦️',
      winnerUid: diamondMaster.uid,
      winnerName: diamondMaster.name,
      team: diamondMaster.team,
      valueLabel: `${diamondMaster.diamonds} Diamonds`,
    });
  }

  const clubMaster = bestBy(allStats, (s) => s.clubs, winnerTeam, 2);
  if (clubMaster) {
    pool.push({
      id: 'club-crusher',
      title: 'Club Crusher',
      subtitle: 'Most Clubs played',
      icon: '♣️',
      winnerUid: clubMaster.uid,
      winnerName: clubMaster.name,
      team: clubMaster.team,
      valueLabel: `${clubMaster.clubs} Clubs`,
    });
  }

  // 12. Royal Courtier (most K/Q/J played)
  const royal = bestBy(allStats, (s) => s.faceCards, winnerTeam, 2);
  if (royal) {
    pool.push({
      id: 'royal-courtier',
      title: pickVariant(['Royal Courtier', 'Noble Blood', 'Face-Card Royalty']),
      subtitle: 'Commanded Kings, Queens & Jacks',
      icon: '⚜️',
      winnerUid: royal.uid,
      winnerName: royal.name,
      team: royal.team,
      valueLabel: `${royal.faceCards} face cards`,
    });
  }

  // 13. Ace in the Hole
  const aceMaster = bestBy(allStats, (s) => s.aces, winnerTeam, 1);
  if (aceMaster) {
    pool.push({
      id: 'ace-high',
      title: 'Ace in the Hole',
      subtitle: 'Dropped the most Aces',
      icon: '🌟',
      winnerUid: aceMaster.uid,
      winnerName: aceMaster.name,
      team: aceMaster.team,
      valueLabel: `${aceMaster.aces} ${aceMaster.aces === 1 ? 'Ace' : 'Aces'}`,
    });
  }

  // 14. Jack of All Trades (total Jacks played)
  const jackHoarder = bestBy(allStats, (s) => s.wilds + s.removals, winnerTeam, 2);
  if (jackHoarder) {
    pool.push({
      id: 'jack-hoarder',
      title: 'Jack of All Trades',
      subtitle: 'Magnetic luck with Jacks',
      icon: '🎭',
      winnerUid: jackHoarder.uid,
      winnerName: jackHoarder.name,
      team: jackHoarder.team,
      valueLabel: `${jackHoarder.wilds + jackHoarder.removals} Jacks`,
    });
  }

  // 15. Low Roller (2–5) & High Roller (9–A)
  const lowRoller = bestBy(allStats, (s) => s.lowCards, winnerTeam, 2);
  if (lowRoller) {
    pool.push({
      id: 'low-roller',
      title: 'Low Roller',
      subtitle: 'Thrived on humble 2s through 5s',
      icon: '🎲',
      winnerUid: lowRoller.uid,
      winnerName: lowRoller.name,
      team: lowRoller.team,
      valueLabel: `${lowRoller.lowCards} low cards`,
    });
  }

  const highRoller = bestBy(allStats, (s) => s.highCards, winnerTeam, 3);
  if (highRoller) {
    pool.push({
      id: 'high-roller',
      title: 'High Roller',
      subtitle: 'Big-card VIP energy',
      icon: '💎',
      winnerUid: highRoller.uid,
      winnerName: highRoller.name,
      team: highRoller.team,
      valueLabel: `${highRoller.highCards} high cards`,
    });
  }

  // 16. Table Workhorse (most chips placed)
  const workhorse = bestBy(allStats, (s) => s.placements, winnerTeam, 3);
  if (workhorse) {
    pool.push({
      id: 'workhorse',
      title: pickVariant(['Table Workhorse', 'Chip Machine', 'Relentless Builder']),
      subtitle: 'Laid down the most chips',
      icon: '🏗️',
      winnerUid: workhorse.uid,
      winnerName: workhorse.name,
      team: workhorse.team,
      valueLabel: `${workhorse.placements} chips placed`,
    });
  }

  // 17. Double Sequence Legend
  const multiSeq = bestBy(allStats, (s) => s.sequencesFormed, winnerTeam, 2);
  if (multiSeq) {
    pool.push({
      id: 'double-legend',
      title: 'Sequence Machine',
      subtitle: 'Completed multiple sequences solo',
      icon: '🔥',
      winnerUid: multiSeq.uid,
      winnerName: multiSeq.name,
      team: multiSeq.team,
      valueLabel: `${multiSeq.sequencesFormed} sequences`,
    });
  }

  // 18. Spoilsport (removed chips from the winning team)
  const spoilsport = bestBy(allStats, (s) => s.removalsAgainstWinner, winnerTeam, 1);
  if (spoilsport && spoilsport.team !== winnerTeam) {
    pool.push({
      id: 'spoilsport',
      title: 'Spoilsport',
      subtitle: 'Made the winners sweat',
      icon: '😈',
      winnerUid: spoilsport.uid,
      winnerName: spoilsport.name,
      team: spoilsport.team,
      valueLabel: `${spoilsport.removalsAgainstWinner} blocked`,
    });
  }

  // 19. First Mover (opened the match)
  const openingMove = moveHistory[0];
  if (openingMove) {
    const seat = players[openingMove.uid];
    pool.push({
      id: 'first-blood',
      title: pickVariant(['Trailblazer', 'Opening Act', 'First Mover']),
      subtitle: 'Claimed the very first tile',
      icon: '🚩',
      winnerUid: openingMove.uid,
      winnerName: seat?.name ?? openingMove.playerName,
      team: seat?.team ?? openingMove.team,
      valueLabel: `Turn 1 · ${openingMove.card}`,
    });
  }

  // 20. Valiant Challenger (most active player on a non-winning team)
  if (winnerTeam) {
    const nonWinners = allStats.filter((s) => s.team !== winnerTeam);
    const challenger = bestBy(nonWinners, (s) => s.placements + s.removals, null, 2);
    if (challenger) {
      pool.push({
        id: 'challenger',
        title: pickVariant(['Valiant Challenger', 'Never Gave Up', 'Heart of a Lion']),
        subtitle: 'Fought tooth & nail till the end',
        icon: '🛡️',
        winnerUid: challenger.uid,
        winnerName: challenger.name,
        team: challenger.team,
        valueLabel: `${challenger.placements + challenger.removals} plays`,
      });
    }
  }

  // Shuffle the earned pool so every single match surfaces a fresh mix of Tabletop Honors!
  const MAX_HONORS = 6;
  const chosen: MatchAward[] = [...headlineAwards];
  const remaining = shuffleInPlace([...pool]);

  // First pass: prefer giving awards to different players for a fun spread
  const featuredUids = new Set(chosen.map((a) => a.winnerUid));
  const deferred: MatchAward[] = [];
  for (const award of remaining) {
    if (chosen.length >= MAX_HONORS) break;
    if (!featuredUids.has(award.winnerUid)) {
      chosen.push(award);
      featuredUids.add(award.winnerUid);
    } else {
      deferred.push(award);
    }
  }
  for (const award of deferred) {
    if (chosen.length >= MAX_HONORS) break;
    chosen.push(award);
  }

  return chosen;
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
