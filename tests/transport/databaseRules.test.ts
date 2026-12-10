import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

type RulesTree = Record<string, any>;

function loadRules(): RulesTree {
  const filePath = resolve(process.cwd(), 'database.rules.json');
  const raw = readFileSync(filePath, 'utf-8');
  return JSON.parse(raw) as RulesTree;
}

describe('database.rules.json security structure', () => {
  it('denies root read/write by default and requires authentication inside rooms', () => {
    const doc = loadRules();
    expect(doc.rules['.read']).toBe(false);
    expect(doc.rules['.write']).toBe(false);

    const room = doc.rules.sequenceRooms.$code;
    expect(room).toBeDefined();
    expect(room.public['.read']).toContain('auth != null');
    expect(room.public['.write']).toContain('auth != null');
    expect(room.public['.write']).toContain("hostUid");
  });

  it('restricts private /hands/$uid reads to the owning player and writes to the host', () => {
    const doc = loadRules();
    const handsRule = doc.rules.sequenceRooms.$code.hands.$uid;

    expect(handsRule['.read']).toBe('auth != null && auth.uid === $uid');
    expect(handsRule['.write']).toContain('auth != null');
    expect(handsRule['.write']).toContain("child('hostUid').val()");
  });

  it('restricts /secret reads and writes strictly to the room host', () => {
    const doc = loadRules();
    const secretRule = doc.rules.sequenceRooms.$code.secret;

    expect(secretRule['.read']).toContain('auth != null');
    expect(secretRule['.read']).toContain("child('hostUid').val()");
    expect(secretRule['.write']).toContain('auth != null');
    expect(secretRule['.write']).toContain("child('hostUid').val()");
  });

  it('locks player team and seatIndex mutations once room status is playing', () => {
    const doc = loadRules();
    const playerRule = doc.rules.sequenceRooms.$code.public.players.$uid;

    expect(playerRule['.write']).toContain('auth.uid === $uid');
    expect(playerRule.team['.validate']).toContain("=== 'lobby'");
    expect(playerRule.team['.validate']).toContain('newData.val() === data.val()');
    expect(playerRule.seatIndex['.validate']).toContain("=== 'lobby'");
    expect(playerRule.seatIndex['.validate']).toContain('newData.val() === data.val()');
    expect(playerRule.connected['.write']).toContain('auth.uid === $uid');
    expect(playerRule.lastSeen['.write']).toContain('auth.uid === $uid');
  });

  it('allows host migration only when current host is disconnected and scopes /actions/$uid', () => {
    const doc = loadRules();
    const hostUidRule = doc.rules.sequenceRooms.$code.public.hostUid;
    expect(hostUidRule['.write']).toContain("child('connected').val() === false");
    expect(hostUidRule['.write']).toContain('newData.val() === auth.uid');

    const actionsRule = doc.rules.sequenceRooms.$code.actions.$uid;
    expect(actionsRule['.read']).toContain('auth.uid === $uid');
    expect(actionsRule['.read']).toContain("child('hostUid').val()");
    expect(actionsRule['.write']).toContain('auth.uid === $uid');
    expect(actionsRule['.write']).toContain("child('hostUid').val()");
  });
});
