// T4: r_data.test.mjs (01-PLAN M4 / 07-TESTS section 2)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { W_InitFile } from '../src/w_wad.js';
import {
  R_InitData,
  R_TextureNumForName,
  R_CheckTextureNumForName,
  R_FlatNumForName,
  numtextures,
  numflats,
} from '../src/r_data.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const wadPath = ['wad/DOOM2.WAD', 'wad/doom2.wad', 'wad/freedoom2.wad']
  .map((p) => path.join(root, p))
  .find((p) => existsSync(p));

const facts = JSON.parse(readFileSync(path.join(root, 'game/tests/map01-facts.json'), 'utf8'));

test('r_data: WAD + R_InitData populate textures and flats', () => {
  assert.ok(wadPath, 'no WAD found in wad/');
  const buf = readFileSync(wadPath);
  const arrayBuffer = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  W_InitFile(arrayBuffer);
  R_InitData();
  assert.ok(numtextures > 0, 'numtextures > 0');
  assert.ok(numflats > 0, 'numflats > 0');
});

test('T4: every MAP01 wall texture resolves via R_TextureNumForName > 0', () => {
  for (const name of facts.wallTextures) {
    const n = R_TextureNumForName(name);
    assert.ok(n > 0, `texture ${name} should resolve to > 0, got ${n}`);
  }
});

test('T4: every MAP01 flat resolves via R_FlatNumForName >= 0', () => {
  for (const name of facts.flats) {
    const n = R_FlatNumForName(name);
    assert.ok(n >= 0, `flat ${name} should resolve to >= 0, got ${n}`);
  }
});

test('T4: R_TextureNumForName("-") === 0 (NoTexture marker)', () => {
  assert.equal(R_TextureNumForName('-'), 0);
  assert.equal(R_CheckTextureNumForName('-'), 0);
});
