// T1: w_wad.test.mjs (01-PLAN M1.4)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  W_InitFile,
  W_CheckNumForName,
  W_GetNumForName,
  W_LumpLength,
} from '../src/w_wad.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
// 01-PLAN: $WAD = first existing of these
const wadPath = ['wad/DOOM2.WAD', 'wad/doom2.wad', 'wad/freedoom2.wad']
  .map((p) => path.join(root, p))
  .find((p) => existsSync(p));

test('w_wad: WAD loads, MAP01 / PLAYPAL / COLORMAP found', () => {
  assert.ok(wadPath, 'no WAD found in wad/');
  const buf = readFileSync(wadPath);
  const arrayBuffer = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  W_InitFile(arrayBuffer);
  assert.ok(W_CheckNumForName('MAP01') >= 0);
  assert.equal(W_LumpLength(W_GetNumForName('PLAYPAL')), 10752);
  assert.equal(W_LumpLength(W_GetNumForName('COLORMAP')), 8704);
});