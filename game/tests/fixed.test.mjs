// T2a: fixed.test.mjs (07-TESTS section 2, values from 03-PORTING-RULES section 3)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FixedMul, FixedDiv, MAXINT } from '../src/m_fixed.js';

test('fixed: FixedMul', () => {
  assert.equal(FixedMul(3 << 16, 5 << 16), 15 << 16);
  assert.equal(FixedMul(-(1 << 16), 1 << 15), -(1 << 15));
  assert.equal(FixedMul(-5 << 16, -(3 << 16)), 15 << 16);
  assert.equal(FixedMul(0x7fffffff, 1 << 16), 0x7fffffff);
});

test('fixed: FixedDiv', () => {
  assert.equal(FixedDiv(1 << 16, 2 << 16), 1 << 15);
  assert.equal(FixedDiv(MAXINT, 1), MAXINT);
});