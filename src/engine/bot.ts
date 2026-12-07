import type {
  BoardChip,
  BotDifficulty,
  CardInstance,
  Coord,
  GameActionInput,
  LockedSequence,
  PublicGameState,
  TeamId,
} from '../types/game';
import { coordKey, getJackKind, getMatchingCoords, isCornerCoord } from './board';
import { csprngInt } from './deck';
import { getLegalTargets, isDeadCard } from './rules';
import {
  countSharedCells,
  detectNewSequences,
  LINES_BY_CELL_KEY,
  type SequenceLine,
} from './sequences';

type CandidateMove = {
  action: GameActionInput;
  score: number;
  isImmediateWin: boolean;
  isSequenceMove: boolean;
  isCriticalBlock: boolean;
};

function getOpponentTeams(team: TeamId, teamCount: 2 | 3): TeamId[] {
  const all: TeamId[] = teamCount === 3 ? ['blue', 'green', 'red'] : ['blue', 'green'];
  return all.filter((t) => t !== team);
}

function buildTeamSequenceKeysMap(
  lockedSequences: readonly LockedSequence[],
): Map<TeamId, Set<string>[]> {
  const map = new Map<TeamId, Set<string>[]>([
    ['blue', []],
    ['red', []],
    ['green', []],
  ]);
  for (const seq of lockedSequences) {
    const list = map.get(seq.team);
    if (list) {
      list.push(new Set(seq.cells.map(coordKey)));
    }
  }
  return map;
}

function isLineCompatibleWithTeam(
  line: SequenceLine,
  teamSeqKeys: readonly Set<string>[],
): boolean {
  for (const seqKeys of teamSeqKeys) {
    if (countSharedCells(line, seqKeys) > 1) {
      return false;
    }
  }
  return true;
}

function evaluatePlacementScore(params: {
  publicState: PublicGameState;
  botHand: readonly CardInstance[];
  card: CardInstance;
  target: Coord;
  botTeam: TeamId;
  opponentTeams: readonly TeamId[];
  teamSeqMap: Map<TeamId, Set<string>[]>;
  synergyKeys: ReadonlySet<string>;
  difficulty: BotDifficulty;
}): CandidateMove {
  const {
    publicState,
    botHand,
    card,
    target,
    botTeam,
    opponentTeams,
    teamSeqMap,
    synergyKeys,
    difficulty,
  } = params;
  const chips = publicState.chips;
  const targetKey = coordKey(target);
  const jackKind = getJackKind(card.code);
  const lines = LINES_BY_CELL_KEY.get(targetKey) ?? [];
  const botSeqKeys = teamSeqMap.get(botTeam) ?? [];

  let score = 0;
  let completesCandidateLine = false;
  let isCriticalBlock = false;
  let synergyMatched = false;

  for (const line of lines) {
    // 1. Evaluate offensive line potential for botTeam
    let oppOnLine = 0;
    let botOnLineBefore = 0;
    let hasCorner = false;
    let lineHasSynergy = false;

    for (const coord of line) {
      if (isCornerCoord(coord)) {
        hasCorner = true;
        botOnLineBefore += 1;
        continue;
      }
      const key = coordKey(coord);
      if (key === targetKey) {
        continue;
      }
      const chip = chips[key];
      if (!chip) {
        if (difficulty === 'shark' && synergyKeys.has(key)) {
          lineHasSynergy = true;
        }
        continue;
      }
      if (chip.team === botTeam) {
        botOnLineBefore += 1;
      } else {
        oppOnLine += 1;
      }
    }

    const botLineValid = oppOnLine === 0 && isLineCompatibleWithTeam(line, botSeqKeys);
    if (botLineValid) {
      if (botOnLineBefore === 4) {
        completesCandidateLine = true;
      } else if (botOnLineBefore === 3) {
        score += 950;
      } else if (botOnLineBefore === 2) {
        score += 230;
      } else if (botOnLineBefore === 1) {
        score += 55;
      } else {
        score += hasCorner ? 35 : 12;
      }
      if (lineHasSynergy && !synergyMatched) {
        score += 80;
        synergyMatched = true;
      }
    }

    // 2. Evaluate defensive block potential against each opponent team
    for (const oppTeam of opponentTeams) {
      let oppChips = 0;
      let otherChips = 0;
      for (const coord of line) {
        if (isCornerCoord(coord)) {
          oppChips += 1;
          continue;
        }
        const key = coordKey(coord);
        if (key === targetKey) {
          continue;
        }
        const chip = chips[key];
        if (!chip) {
          continue;
        }
        if (chip.team === oppTeam) {
          oppChips += 1;
        } else {
          otherChips += 1;
        }
      }
      if (otherChips > 0) {
        continue;
      }
      const oppSeqKeys = teamSeqMap.get(oppTeam) ?? [];
      if (!isLineCompatibleWithTeam(line, oppSeqKeys)) {
        continue;
      }
      if (oppChips === 4) {
        isCriticalBlock = true;
        const oppOneAway = publicState.scores[oppTeam] >= publicState.config.sequencesToWin - 1;
        score += oppOneAway ? 12_000 : 3_500;
      } else if (oppChips === 3) {
        score += difficulty === 'casual' ? 140 : 360;
      } else if (oppChips === 2) {
        score += 45;
      }
    }
  }

  let isImmediateWin = false;
  let isSequenceMove = false;
  if (completesCandidateLine) {
    const simulatedChips: Record<string, BoardChip> = {
      ...chips,
      [targetKey]: {
        team: botTeam,
        locked: false,
        placedByUid: card.id,
        turnPlaced: publicState.turnNumber,
      },
    };
    const { newSequences } = detectNewSequences(
      simulatedChips,
      publicState.lockedSequences,
      botTeam,
      publicState.turnNumber,
      card.id,
    );
    if (newSequences.length > 0) {
      isSequenceMove = true;
      const newScore = publicState.scores[botTeam] + newSequences.length;
      if (newScore >= publicState.config.sequencesToWin) {
        isImmediateWin = true;
        score += jackKind === 'two-eyed' ? 99_000 : 100_000;
      } else {
        score += newSequences.length * 15_000 - (jackKind === 'two-eyed' ? 500 : 0);
      }
    }
  }

  // Positional bonuses
  const centerBonus = (4.5 - Math.abs(target.row - 4.5)) + (4.5 - Math.abs(target.col - 4.5));
  score += centerBonus * 2;
  if (
    (target.row <= 1 || target.row >= 8) &&
    (target.col <= 1 || target.col >= 8) &&
    !isCornerCoord(target)
  ) {
    score += 18;
  }

  // Normal card duplicate/dead-risk awareness
  if (jackKind === null) {
    const matching = getMatchingCoords(card.code);
    const otherOccupied = matching.some(
      (c) => (c.row !== target.row || c.col !== target.col) && Boolean(chips[coordKey(c)]),
    );
    if (otherOccupied) {
      score += 15;
    }
    const copiesInHand = botHand.filter((c) => c.code === card.code).length;
    if (copiesInHand > 1) {
      score += 10;
    }
  }

  // Conserve Two-Eyed Jacks unless completing a sequence or making a critical block
  if (jackKind === 'two-eyed' && !isSequenceMove && !isCriticalBlock) {
    score -= difficulty === 'shark' ? 750 : difficulty === 'tactical' ? 550 : 250;
  }

  return {
    action: {
      type: 'PLAY_CARD',
      cardId: card.id,
      cardCode: card.code,
      nonce: card.nonce,
      target: { row: target.row, col: target.col },
    },
    score,
    isImmediateWin,
    isSequenceMove,
    isCriticalBlock,
  };
}

function evaluateRemovalScore(params: {
  publicState: PublicGameState;
  card: CardInstance;
  target: Coord;
  teamSeqMap: Map<TeamId, Set<string>[]>;
  difficulty: BotDifficulty;
}): CandidateMove {
  const { publicState, card, target, teamSeqMap, difficulty } = params;
  const chips = publicState.chips;
  const targetKey = coordKey(target);
  const targetChip = chips[targetKey];
  const victimTeam = targetChip.team;
  const victimSeqKeys = teamSeqMap.get(victimTeam) ?? [];
  const lines = LINES_BY_CELL_KEY.get(targetKey) ?? [];

  let score = 0;
  let maxVictimThreat = 0;
  let isCriticalBlock = false;

  for (const line of lines) {
    let victimCount = 0;
    let otherCount = 0;
    for (const coord of line) {
      if (isCornerCoord(coord)) {
        victimCount += 1;
        continue;
      }
      const chip = chips[coordKey(coord)];
      if (!chip) {
        continue;
      }
      if (chip.team === victimTeam) {
        victimCount += 1;
      } else {
        otherCount += 1;
      }
    }
    if (otherCount > 0 || !isLineCompatibleWithTeam(line, victimSeqKeys)) {
      continue;
    }
    if (victimCount > maxVictimThreat) {
      maxVictimThreat = victimCount;
    }
    if (victimCount === 4) {
      isCriticalBlock = true;
      const victimOneAway =
        publicState.scores[victimTeam] >= publicState.config.sequencesToWin - 1;
      score += victimOneAway ? 11_500 : 3_400;
    } else if (victimCount === 3) {
      score += difficulty === 'casual' ? 130 : 340;
    } else if (victimCount === 2) {
      score += 45;
    } else {
      score += 8;
    }
  }

  // Conserve One-Eyed Jacks unless breaking a 4-in-a-row threat
  if (maxVictimThreat < 4) {
    score -= difficulty === 'shark' ? 650 : difficulty === 'tactical' ? 500 : 250;
  }

  return {
    action: {
      type: 'PLAY_CARD',
      cardId: card.id,
      cardCode: card.code,
      nonce: card.nonce,
      target: { row: target.row, col: target.col },
    },
    score,
    isImmediateWin: false,
    isSequenceMove: false,
    isCriticalBlock,
  };
}

export function chooseBotAction(
  publicState: PublicGameState,
  botHand: CardInstance[],
  botUid: string,
  difficulty: BotDifficulty,
): GameActionInput | null {
  if (publicState.status !== 'playing') {
    return null;
  }
  if (publicState.seatOrder[publicState.currentSeatIndex] !== botUid) {
    return null;
  }
  const botSeat = publicState.players[botUid];
  if (!botSeat || botHand.length === 0) {
    return null;
  }

  const botTeam = botSeat.team;
  const opponentTeams = getOpponentTeams(botTeam, publicState.config.teamCount);
  const teamSeqMap = buildTeamSequenceKeysMap(publicState.lockedSequences);

  const synergyKeys = new Set<string>();
  if (difficulty === 'shark') {
    for (const card of botHand) {
      for (const coord of getMatchingCoords(card.code)) {
        if (!publicState.chips[coordKey(coord)]) {
          synergyKeys.add(coordKey(coord));
        }
      }
    }
  }

  const candidates: CandidateMove[] = [];
  for (const card of botHand) {
    const jackKind = getJackKind(card.code);
    const targets = getLegalTargets(card.code, botTeam, publicState.chips);
    for (const target of targets) {
      if (jackKind === 'one-eyed') {
        candidates.push(
          evaluateRemovalScore({
            publicState,
            card,
            target,
            teamSeqMap,
            difficulty,
          }),
        );
      } else {
        candidates.push(
          evaluatePlacementScore({
            publicState,
            botHand,
            card,
            target,
            botTeam,
            opponentTeams,
            teamSeqMap,
            synergyKeys,
            difficulty,
          }),
        );
      }
    }
  }

  // Dead card swap: prefer immediate win first on tactical/shark; otherwise always swap dead card first
  const immediateWin = candidates.find((c) => c.isImmediateWin);
  if (immediateWin && difficulty !== 'casual') {
    return immediateWin.action;
  }

  if (
    !publicState.deadSwappedThisTurn &&
    publicState.drawPileCount + publicState.discardPileCount > 0
  ) {
    const deadCard = botHand.find((card) => isDeadCard(card.code, publicState.chips));
    if (deadCard) {
      return {
        type: 'SWAP_DEAD',
        cardId: deadCard.id,
        cardCode: deadCard.code,
        nonce: deadCard.nonce,
      };
    }
  }

  if (candidates.length === 0) {
    return null;
  }

  if (difficulty === 'shark') {
    let best = candidates[0];
    for (let i = 1; i < candidates.length; i += 1) {
      if (candidates[i].score > best.score) {
        best = candidates[i];
      }
    }
    return best.action;
  }

  if (difficulty === 'tactical') {
    const noisy = candidates.map((c) => ({
      candidate: c,
      adjusted:
        c.isSequenceMove || c.isCriticalBlock ? c.score : c.score + csprngInt(25),
    }));
    noisy.sort((a, b) => b.adjusted - a.adjusted);
    return noisy[0].candidate.action;
  }

  // 'casual': wider random noise so casual bots make human-like suboptimal midgame plays
  const casualScored = candidates.map((c) => ({
    candidate: c,
    adjusted: c.isImmediateWin ? c.score : c.score + csprngInt(350),
  }));
  casualScored.sort((a, b) => b.adjusted - a.adjusted);
  return casualScored[0].candidate.action;
}
