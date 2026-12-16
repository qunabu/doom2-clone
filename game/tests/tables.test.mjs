// T2b: tables.test.mjs (07-TESTS section 2; expected values verified against
// references/DOOM/linuxdoom-1.10/tables.c via the generated game/src/gen/tables.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { finetangent, finesine, tantoangle, finecosine } from '../src/gen/tables.js';

test('tables: lengths', () => {
  assert.equal(finesine.length, 10240);
  assert.equal(finetangent.length, 4096);
  assert.equal(tantoangle.length, 2049);
});

test('tables: finesine values', () => {
  assert.equal(finesine[0], 25);
  // The table is symmetric around 2047.5.
  assert.equal(finesine[2047], 65535);
  assert.equal(finesine[2048], 65535);
});

test('tables: finecosine is finesine offset by 2048', () => {
  assert.equal(finecosine[0], finesine[2048]);
});

test('tables: tantoangle[2048] is ANG45', () => {
  assert.equal(tantoangle[2048], 0x20000000);
});