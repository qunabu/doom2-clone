// Verifies M6e: the light tables (zlight, scalelight) hold integer offsets
// (level*256) into colormaps, not colormaps.subarray() views. Every entry must
// be an integer, a multiple of 256, and within 0..31*256 (NUMCOLORMAPS-1 = 31).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { W_InitFile } from '../src/w_wad.js';
import { R_Init, R_ExecuteSetViewSize, zlight, scalelight } from '../src/r_main.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const wadPath = ['wad/DOOM2.WAD', 'wad/doom2.wad', 'wad/freedoom2.wad']
  .map((p) => path.join(root, p))
  .find((p) => existsSync(p));

test('T6e: zlight and scalelight hold integer colormaps offsets', () => {
  assert.ok(wadPath, 'no WAD found in wad/');
  const buf = readFileSync(wadPath);
  const arrayBuffer = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  W_InitFile(arrayBuffer);

  // R_Init calls R_InitData, R_InitTables, R_SetViewSize, R_InitPlanes,
  // R_InitLightTables (fills zlight), R_InitSkyMap, R_InitTranslationTables.
  R_Init();
  // R_ExecuteSetViewSize fills scalelight (R_Init only sets setsizeneeded).
  R_ExecuteSetViewSize();

  const check = (table, rows, cols, name) => {
    assert.equal(table.length, rows, `${name} has ${rows} rows`);
    for (let i = 0; i < rows; i++) {
      assert.equal(table[i].length, cols, `${name}[${i}] has ${cols} entries`);
      for (let j = 0; j < cols; j++) {
        const v = table[i][j];
        assert.ok(Number.isInteger(v), `${name}[${i}][${j}] is an integer, got ${v}`);
        assert.equal(v % 256, 0, `${name}[${i}][${j}] is a multiple of 256, got ${v}`);
        assert.ok(v >= 0 && v <= 31 * 256, `${name}[${i}][${j}] in 0..31*256, got ${v}`);
      }
    }
  };

  check(zlight, zlight.length, zlight[0].length, 'zlight');
  check(scalelight, scalelight.length, scalelight[0].length, 'scalelight');
  // Sanity: the tables are actually filled (not undefined holes).
  assert.ok(zlight[0][0] !== undefined, 'zlight[0][0] filled');
  assert.ok(scalelight[0][0] !== undefined, 'scalelight[0][0] filled');
});