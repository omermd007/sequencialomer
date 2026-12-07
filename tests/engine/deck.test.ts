import { describe, expect, it } from 'vitest';
import {
  createDoubleDeck,
  csprngInt,
  csprngShuffle,
  generateNonce,
  generateRoomCode,
  getHandSizeForPlayerCount,
  getSequencesToWin,
  getValidPlayerCounts,
  sha256Hex,
  sha256HexFallback,
} from '../../src/engine/deck';

describe('deck, CSPRNG & crypto helpers', () => {
  it('csprngInt stays within [0, maxExclusive) and validates bounds', () => {
    expect(csprngInt(1)).toBe(0);
    for (let i = 0; i < 500; i += 1) {
      const val = csprngInt(7);
      expect(Number.isInteger(val)).toBe(true);
      expect(val).toBeGreaterThanOrEqual(0);
      expect(val).toBeLessThan(7);
    }
    expect(() => csprngInt(0)).toThrow();
    expect(() => csprngInt(-5)).toThrow();
    expect(() => csprngInt(2.5)).toThrow();
  });

  it('csprngShuffle preserves multiset without mutating input', () => {
    const source = Array.from({ length: 52 }, (_, i) => i);
    const snapshot = [...source];
    const shuffled = csprngShuffle(source);

    expect(source).toEqual(snapshot);
    expect(shuffled).toHaveLength(source.length);
    expect([...shuffled].sort((a, b) => a - b)).toEqual(source);
    expect(shuffled).not.toEqual(source);
  });

  it('generateRoomCode returns 6 unambiguous characters and generateNonce returns 32 hex chars', () => {
    const allowed = new Set('ABCDEFGHJKLMNPQRSTUVWXYZ23456789');
    for (let i = 0; i < 50; i += 1) {
      const code = generateRoomCode();
      expect(code).toHaveLength(6);
      for (const ch of code) {
        expect(allowed.has(ch)).toBe(true);
      }
    }

    const nonces = new Set<string>();
    for (let i = 0; i < 50; i += 1) {
      const nonce = generateNonce();
      expect(nonce).toMatch(/^[0-9a-f]{32}$/);
      nonces.add(nonce);
    }
    expect(nonces.size).toBe(50);
  });

  it('sha256Hex and pure-TS fallback match standard NIST test vectors and Unicode inputs', async () => {
    const vectors: Array<[string, string]> = [
      ['', 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'],
      ['abc', 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'],
      [
        'abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq',
        '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1',
      ],
    ];

    for (const [input, expected] of vectors) {
      expect(sha256HexFallback(input)).toBe(expected);
      expect(await sha256Hex(input)).toBe(expected);
    }

    const unicodeSample = 'AS:deadbeef♠♥♦♣';
    expect(sha256HexFallback(unicodeSample)).toBe(await sha256Hex(unicodeSample));

    // Verify fallback path when crypto.subtle is unavailable (insecure HTTP IP on LAN)
    const originalSubtle = globalThis.crypto.subtle;
    Object.defineProperty(globalThis.crypto, 'subtle', {
      value: undefined,
      configurable: true,
    });
    try {
      expect(await sha256Hex('abc')).toBe(
        'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
      );
      expect(await sha256Hex(unicodeSample)).toBe(sha256HexFallback(unicodeSample));
    } finally {
      Object.defineProperty(globalThis.crypto, 'subtle', {
        value: originalSubtle,
        configurable: true,
      });
    }
  });

  it('createDoubleDeck creates 104 cards (2 of each) with unique IDs and nonces', () => {
    const deck = createDoubleDeck();
    expect(deck).toHaveLength(104);

    const idSet = new Set(deck.map((c) => c.id));
    const nonceSet = new Set(deck.map((c) => c.nonce));
    expect(idSet.size).toBe(104);
    expect(nonceSet.size).toBe(104);

    const codeCounts = new Map<string, number>();
    for (const card of deck) {
      codeCounts.set(card.code, (codeCounts.get(card.code) ?? 0) + 1);
    }
    expect(codeCounts.size).toBe(52);
    for (const count of codeCounts.values()) {
      expect(count).toBe(2);
    }
  });

  it('returns official hand sizes, valid player counts, and sequences to win', () => {
    expect(getHandSizeForPlayerCount(2)).toBe(7);
    expect(getHandSizeForPlayerCount(3)).toBe(6);
    expect(getHandSizeForPlayerCount(4)).toBe(6);
    expect(getHandSizeForPlayerCount(6)).toBe(5);
    expect(getHandSizeForPlayerCount(8)).toBe(4);
    expect(getHandSizeForPlayerCount(9)).toBe(4);
    expect(getHandSizeForPlayerCount(10)).toBe(3);
    expect(getHandSizeForPlayerCount(12)).toBe(3);

    expect(getValidPlayerCounts(2)).toEqual([2, 4, 6, 8, 10, 12]);
    expect(getValidPlayerCounts(3)).toEqual([3, 6, 9, 12]);
    expect(getSequencesToWin(2)).toBe(2);
    expect(getSequencesToWin(3)).toBe(1);
  });
});
