import { useEffect, useState } from 'react';
import {
  BOARD_STYLES,
  CARD_STYLES,
  CHIP_STYLES,
  CasinoChipSvg,
  PlayingCardSvg,
  THEMES,
} from '../assets';
import { soundEngine } from '../audio';
import type { ProfileUpdatePatch } from '../storage/profileStore';
import type {
  BoardStyleId,
  CardStyleId,
  ChipStyleId,
  PlayerProfile,
  ThemeId,
} from '../types';
import '../screens/screens.css';

export interface CustomizeModalProps {
  isOpen: boolean;
  profile: PlayerProfile;
  onUpdateProfile: (patch: ProfileUpdatePatch) => void;
  onClose: () => void;
}

type CustomizeTab = 'cards' | 'coins' | 'board' | 'room';

const TABS: readonly { id: CustomizeTab; label: string }[] = [
  { id: 'cards', label: 'Cards' },
  { id: 'coins', label: 'Coins' },
  { id: 'board', label: 'Board' },
  { id: 'room', label: 'Room' },
];

export function CustomizeModal({
  isOpen,
  profile,
  onUpdateProfile,
  onClose,
}: CustomizeModalProps) {
  const [activeTab, setActiveTab] = useState<CustomizeTab>('cards');

  useEffect(() => {
    if (!isOpen) return;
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

  const pickTheme = (theme: ThemeId): void => {
    soundEngine.unlock();
    soundEngine.playCardSelect();
    onUpdateProfile({ theme });
  };

  const pickBoard = (boardStyle: BoardStyleId): void => {
    soundEngine.unlock();
    soundEngine.playCardSelect();
    onUpdateProfile({ boardStyle });
  };

  const pickCards = (cardStyle: CardStyleId): void => {
    soundEngine.unlock();
    soundEngine.playCardSnap();
    onUpdateProfile({ cardStyle });
  };

  const pickChips = (chipStyle: ChipStyleId): void => {
    soundEngine.unlock();
    soundEngine.playChipClack();
    onUpdateProfile({ chipStyle });
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="customize-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="luxury-modal customize-modal">
        <div className="luxury-modal-header">
          <div>
            <span className="eyebrow-tag">Tabletop Studio</span>
            <h2 id="customize-modal-title">Customize Table</h2>
          </div>
          <button
            type="button"
            className="modal-close-btn"
            onClick={onClose}
            aria-label="Close customize menu"
          >
            ✕
          </button>
        </div>

        {/* Live Tabletop Preview */}
        <div className="customize-preview-bezel">
          <div className="customize-preview-felt">
            <div className="customize-preview-grid" aria-label="Live style preview">
              <div className="customize-preview-tile">
                <PlayingCardSvg
                  code="KH"
                  variant="board"
                  cardStyle={profile.cardStyle}
                  className="customize-preview-svg"
                />
              </div>
              <div className="customize-preview-tile">
                <PlayingCardSvg
                  code="QS"
                  variant="board"
                  cardStyle={profile.cardStyle}
                  className="customize-preview-svg"
                />
              </div>
              <div className="customize-preview-tile">
                <PlayingCardSvg
                  code="9D"
                  variant="board"
                  hasChip
                  cardStyle={profile.cardStyle}
                  className="customize-preview-svg"
                />
                <span className="customize-preview-chip">
                  <CasinoChipSvg
                    team="blue"
                    chipStyle={profile.chipStyle}
                    className="customize-preview-chip-svg"
                  />
                </span>
              </div>
              <div className="customize-preview-tile">
                <PlayingCardSvg
                  code="7C"
                  variant="board"
                  hasChip
                  cardStyle={profile.cardStyle}
                  className="customize-preview-svg"
                />
                <span className="customize-preview-chip">
                  <CasinoChipSvg
                    team="green"
                    locked={true}
                    chipStyle={profile.chipStyle}
                    className="customize-preview-chip-svg"
                  />
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Live Board Card Shapes Dimmer Bar */}
        <div className="customize-dimmer">
          <div className="customize-dimmer__head">
            <label htmlFor="customize-board-dimmer" className="customize-dimmer__label">
              Board Card Shapes
            </label>
            <span className="customize-dimmer__value">
              {profile.boardArtOpacity}%
            </span>
          </div>
          <div className="customize-dimmer__row">
            <span className="customize-dimmer__edge">Subtle</span>
            <input
              id="customize-board-dimmer"
              type="range"
              min={15}
              max={100}
              step={1}
              value={profile.boardArtOpacity}
              onChange={(e) =>
                onUpdateProfile({ boardArtOpacity: Number(e.target.value) })
              }
              className="customize-dimmer__range"
              aria-label="Board card center shapes intensity"
            />
            <span className="customize-dimmer__edge">Bold</span>
          </div>
        </div>

        {/* Category Tabs */}
        <div className="customize-tabs" role="tablist" aria-label="Customization categories">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              className={`customize-tab-btn${activeTab === tab.id ? ' is-active' : ''}`}
              onClick={() => {
                soundEngine.unlock();
                setActiveTab(tab.id);
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* 1. Playing Cards Tab */}
        {activeTab === 'cards' && (
          <div className="customize-options-grid" role="tabpanel" aria-label="Playing card styles">
            {CARD_STYLES.map((item) => {
              const selected = profile.cardStyle === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`customize-option-card${selected ? ' is-selected' : ''}`}
                  aria-pressed={selected}
                  onClick={() => pickCards(item.id)}
                >
                  <div className="customize-card-thumbs" aria-hidden="true">
                    <PlayingCardSvg
                      code="KH"
                      variant="board"
                      cardStyle={item.id}
                      className="customize-thumb-card"
                    />
                    <PlayingCardSvg
                      code="AS"
                      variant="board"
                      cardStyle={item.id}
                      className="customize-thumb-card"
                    />
                  </div>
                  <strong>{item.name}</strong>
                  <small>{item.subtitle}</small>
                </button>
              );
            })}
          </div>
        )}

        {/* 2. Coins / Chips Tab */}
        {activeTab === 'coins' && (
          <div className="customize-options-grid" role="tabpanel" aria-label="Coin styles">
            {CHIP_STYLES.map((item) => {
              const selected = profile.chipStyle === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`customize-option-card${selected ? ' is-selected' : ''}`}
                  aria-pressed={selected}
                  onClick={() => pickChips(item.id)}
                >
                  <div className="customize-chip-thumbs" aria-hidden="true">
                    <CasinoChipSvg team="blue" size="md" chipStyle={item.id} />
                    <CasinoChipSvg team="green" size="md" chipStyle={item.id} />
                  </div>
                  <strong>{item.name}</strong>
                  <small>{item.subtitle}</small>
                </button>
              );
            })}
          </div>
        )}

        {/* 3. Board Frame Tab */}
        {activeTab === 'board' && (
          <div className="customize-options-grid" role="tabpanel" aria-label="Board frame styles">
            {BOARD_STYLES.map((item) => {
              const selected = profile.boardStyle === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`customize-option-card${selected ? ' is-selected' : ''}`}
                  aria-pressed={selected}
                  onClick={() => pickBoard(item.id)}
                >
                  <div
                    className="customize-board-swatch"
                    style={{
                      backgroundColor: item.feltColor,
                      borderColor: item.frameColor,
                    }}
                    aria-hidden="true"
                  >
                    <span className="customize-board-mini-cell" />
                    <span className="customize-board-mini-cell" />
                    <span className="customize-board-mini-cell" />
                    <span className="customize-board-mini-cell" />
                  </div>
                  <strong>{item.name}</strong>
                  <small>{item.subtitle}</small>
                </button>
              );
            })}
          </div>
        )}

        {/* 4. Room Background Theme Tab */}
        {activeTab === 'room' && (
          <div className="customize-options-grid" role="tabpanel" aria-label="Room background themes">
            {THEMES.map((item) => {
              const selected = profile.theme === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`customize-option-card${selected ? ' is-selected' : ''}`}
                  aria-pressed={selected}
                  onClick={() => pickTheme(item.id)}
                >
                  <span
                    className="customize-room-swatch"
                    style={{
                      backgroundColor: item.swatch,
                      borderColor: item.accent,
                    }}
                    aria-hidden="true"
                  />
                  <strong>{item.name}</strong>
                  <small>{item.subtitle}</small>
                </button>
              );
            })}
          </div>
        )}

        <div className="modal-actions-row">
          <button type="button" className="btn-gold-primary" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
