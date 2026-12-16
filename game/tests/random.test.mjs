// T2d: random.test.mjs (07-TESTS section 2; expected values are rndtable[1..5]
// from references/DOOM/linuxdoom-1.10/m_random.c - the index is incremented
// before the read, so the first value after M_ClearRandom is rndtable[1])
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { P_Random, M_Random, M_ClearRandom } from '../src/m_random.js';
import { rndtable } from '../src/gen/rndtable.js';

test('random: P_Random after M_ClearRandom returns rndtable[1..5]', () => {
  M_ClearRandom();
  const got = [];
  for (let i = 0; i < 5; i++) got.push(P_Random());
  assert.deepEqual(got, [8, 109, 220, 222, 241]);
  assert.deepEqual(got, [rndtable[1], rndtable[2], rndtable[3], rndtable[4], rndtable[5]]);
});

test('random: M_Random has its own index, M_ClearRandom resets both', () => {
  M_ClearRandom();
  assert.equal(M_Random(), rndtable[1]);
  assert.equal(P_Random(), rndtable[1]); // prndindex was reset independently
  M_ClearRandom();
  assert.equal(P_Random(), rndtable[1]);
  assert.equal(M_Random(), rndtable[1]);
});