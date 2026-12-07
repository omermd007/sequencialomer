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

  const firstDeadCard = useMemo(
    () => hand.find((c) => deadByCardId.get(c.id)) ?? null,
    [deadByCardId, hand],
  );

  const selectedActionHint = useMemo(() => {
    if (!selectedCard) {
      return null;
    }
    if (deadByCardId.get(selectedCard.id)) {
      return deadSwappedThisTurn ? 'Dead card (already swapped)' : 'Tap Swap to replace dead card';
    }
    const jackKind = getJackKind(selectedCard.code);
    if (jackKind === 'two-eyed') {
      return 'WILD — Tap any cyan open space';
    }
    if (jackKind === 'one-eyed') {
      return 'REMOVE — Tap any pink opponent chip';
    }
    return null;
  }, [deadByCardId, deadSwappedThisTurn, selectedCard]);

  return (
    <section
      className={`hand-tray game-surface${isMyTurn && !disabled ? ' hand-tray--active-turn' : ''}`}
      aria-label="Your playing hand"
      data-my-turn={isMyTurn ? 'true' : 'false'}
    >
      {/* Only show a floating micro-banner when needed (Dead swap or Jack hint) to save vertical board space */}
      {(selectedActionHint || (isMyTurn && !deadSwappedThisTurn && firstDeadCard && !disabled)) && (
        <div className="hand-tray__micro-alert">
          {isMyTurn && !deadSwappedThisTurn && firstDeadCard && !disabled ? (
            <button
              type="button"
              className="hand-tray__quick-swap-pill"
              onClick={() => onSwapDead(firstDeadCard)}
            >
              ↻ Swap Dead ({firstDeadCard.code})
            </button>
          ) : (
            <span className="hand-tray__hint">{selectedActionHint}</span>
          )}
        </div>
      )}

      <div className="hand-tray__rack" role="listbox" aria-label="Cards in hand">
        {hand.length === 0 ? (
          <div className="hand-tray__empty">No cards in hand</div>
        ) : (
          hand.map((card, index) => {
            const isSelected = card.id === selectedCardId;
            const isDead = Boolean(deadByCardId.get(card.id));
            const canSwapDead = isMyTurn && !deadSwappedThisTurn && isDead && !disabled;
            const jackKind = getJackKind(card.code);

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
                style={{ zIndex: isSelected ? 20 : index + 1 }}
              >
                <button
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  aria-label={describeCard(card.code, isDead)}
                  className="hand-card__btn"
                  disabled={disabled || !isMyTurn}
                  onClick={() => {
                    if (!disabled && isMyTurn) {
                      if (canSwapDead && isSelected) {
                        onSwapDead(card);
                      } else {
                        onSelectCard(card);
                      }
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
