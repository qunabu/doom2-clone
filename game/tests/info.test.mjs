// T2c: info.test.mjs (07-TESTS section 2)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mobjinfo, states, NUMSTATES, MT_PLAYER } from '../src/gen/info.js';

test('info: zombieman (doomednum 3004)', () => {
  const z = mobjinfo.find((m) => m.doomednum === 3004);
  assert.ok(z, 'no mobjinfo entry with doomednum 3004');
  assert.equal(z.spawnhealth, 20);
  assert.equal(z.radius, 20 * 65536);
  assert.equal(z.height, 56 * 65536);
});

test('info: imp (doomednum 3001)', () => {
  const imp = mobjinfo.find((m) => m.doomednum === 3001);
  assert.ok(imp, 'no mobjinfo entry with doomednum 3001');
  assert.equal(imp.spawnhealth, 60);
});

test('info: MT_PLAYER radius', () => {
  assert.equal(mobjinfo[MT_PLAYER].radius, 16 * 65536);
});

test('info: states length equals NUMSTATES', () => {
  assert.equal(states.length, NUMSTATES);
});