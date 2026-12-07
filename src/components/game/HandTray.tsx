import React, { useMemo } from 'react';
import { PlayingCardSvg } from '../../assets';
import { getJackKind, isDeadCard } from '../../engine';
import type { BoardChip, CardCode, CardInstance } from '../../types';
import './table.css';

export interface HandTrayProps {
  hand: CardInstance[];
  chips: Record<string, BoardChip>;
  selectedCardId: string | null;
  isMyTurn: boolean;
  deadSwappedThisTurn: boolean;
  disabled?: boolean;
  onSelectCard: (card: CardInstance) => void;
  onSwapDead: (card: CardInstance) => void;
}

const SUIT_NAMES: Record<string, string> = {
  S: 'Spades',
  H: 'Hearts',
  D: 'Diamonds',
  C: 'Clubs',
};

function describeCard(code: CardCode, dead: boolean): string {
  const suit = SUIT_NAMES[code.slice(-1)] ?? '';
  const rank = code.slice(0, -1);
  const jackKind = getJackKind(code);
  const jackLabel =
    jackKind === 'two-eyed'
      ? ' (Two-Eyed Wild)'
      : jackKind === 'one-eyed'
        ? ' (One-Eyed Remove)'
        : '';
  return `${rank} of ${suit}${jackLabel}${dead ? ' — Dead card' : ''}`;
}

export function HandTray({
  hand,
  chips,
  selectedCardId,
  isMyTurn,
  deadSwappedThisTurn,
  disabled = false,
  onSelectCard,
  onSwapDead,
}: HandTrayProps): React.JSX.Element {
  const deadByCardId = useMemo(() => {
    const map = new Map<string, boolean>();
    for (const card of hand) {
      map.set(card.id, isDeadCard(card.code, chips));
    }
    return map;
  }, [chips, hand]);

  const selectedCard = useMemo(
    () => hand.find((c) => c.id === selectedCardId) ?? null,
    [hand, selectedCardId],
  );

  const selectedHint = useMemo(() => {
    if (!selectedCard) {
      return null;
    }
    if (deadByCardId.get(selectedCard.id)) {
      return deadSwappedThisTurn
        ? 'Dead card — already swapped once this turn'
        : 'Dead card — tap "Swap Dead Card" to replace it';
    }
    const jackKind = getJackKind(selectedCard.code);
    if (jackKind === 'two-eyed') {
      return 'Wild Jack — tap any open space on the board';
    }
    if (jackKind === 'one-eyed') {
      return 'One-Eyed Jack — tap an unlocked opponent chip to remove';
    }
    return 'Tap a highlighted card space on the board';
  }, [deadByCardId, deadSwappedThisTurn, selectedCard]);

  const firstDeadCard = useMemo(
    () => hand.find((c) => deadByCardId.get(c.id)) ?? null,
    [deadByCardId, hand],
  );

  const midIndex = (hand.length - 1) / 2;

  return (
    <section
      className={`hand-tray game-surface${isMyTurn && !disabled ? ' hand-tray--active-turn' : ''}`}
      aria-label="Your playing hand"
      data-my-turn={isMyTurn ? 'true' : 'false'}
    >
      <div className="hand-tray__status-row">
        <span
          className={`hand-tray__turn-pill${isMyTurn && !disabled ? ' hand-tray__turn-pill--live' : ''}`}
        >
          <span className="hand-tray__turn-dot" aria-hidden="true" />
          {disabled ? 'Table Paused' : isMyTurn ? 'Your Turn' : 'Waiting for Turn'}
        </span>

        {selectedHint ? (
          <span className="hand-tray__hint">{selectedHint}</span>
        ) : isMyTurn && !deadSwappedThisTurn && firstDeadCard && !disabled ? (
          <button
            type="button"
            className="hand-tray__quick-swap-pill"
            onClick={() => onSwapDead(firstDeadCard)}
          >
            ↻ Swap Dead Card ({firstDeadCard.code})
          </button>
        ) : (
          <span className="hand-tray__count">
            {hand.length} {hand.length === 1 ? 'card' : 'cards'}
          </span>
        )}
      </div>

      <div className="hand-tray__rack" role="listbox" aria-label="Cards in hand">
        {hand.length === 0 ? (
          <div className="hand-tray__empty">No cards in hand</div>
        ) : (
          hand.map((card, index) => {
            const isSelected = card.id === selectedCardId;
            const isDead = Boolean(deadByCardId.get(card.id));
            const canSwapDead = isMyTurn && !deadSwappedThisTurn && isDead && !disabled;
            const jackKind = getJackKind(card.code);

            // Subtle ergonomic fan angle that stays crisp across 3-7 cards
            const offset = index - midIndex;
            const fanAngle = isSelected ? 0 : offset * 1.45;
            const fanArchY = isSelected ? 0 : Math.abs(offset) * 1.25;

            return (
              <div
                key={card.id}
                className={[
                  'hand-card-slot',
                  isSelected ? 'hand-card-slot--selected' : '',
                  isDead ? 'hand-card-slot--dead' : '',
                  jackKind === 'two-eyed' ? 'hand-card-slot--wild' : '',
                  jackKind === 'one-eyed' ? 'hand-card-slot--remove' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                style={
                  {
                    '--fan-rotate': `${fanAngle.toFixed(2)}deg`,
                    '--fan-y': `${fanArchY.toFixed(2)}px`,
                    zIndex: isSelected ? 20 : index + 1,
                  } as React.CSSProperties
                }
              >
                {canSwapDead && (
                  <button
                    type="button"
                    className="hand-card__swap-pill"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSwapDead(card);
                    }}
                    aria-label={`Swap Dead Card ${card.code}`}
                  >
                    Swap Dead Card
                  </button>
                )}

                <button
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  aria-label={describeCard(card.code, isDead)}
                  className="hand-card__btn"
                  disabled={disabled || !isMyTurn}
                  onClick={() => {
                    if (!disabled && isMyTurn) {
                      onSelectCard(card);
                    }
                  }}
                >
                  <PlayingCardSvg
                    code={card.code}
                    variant="hand"
                    selected={isSelected}
                    isDead={isDead}
                    className="hand-card__svg"
                  />
                </button>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
