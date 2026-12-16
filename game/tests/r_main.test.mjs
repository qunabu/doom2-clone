// Verifies the ported point/angle math (T6a) and the M6b view-size tables
// (T6b). R_PointToAngle2 on the cardinal axes must reproduce the exact angle_t
// values the C code produces: the octant branches in R_PointToAngle subtract 1
// before the table lookup, so +Y yields ANG90-1 and -X yields ANG180-1 (not the
// exact ANG90/ANG180). Compared as unsigned (>>> 0).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { W_InitFile } from '../src/w_wad.js';
import { R_InitData } from '../src/r_data.js';
import {
  R_PointToAngle2,
  R_SetViewSize,
  R_ExecuteSetViewSize,
  viewwidth,
  viewheight,
  centerx,
  centery,
  centerxfrac,
  projection,
} from '../src/r_main.js';

test('T6a: R_PointToAngle2 cardinal axes match the C angle_t values', () => {
  // +X (east): octant 0 -> tantoangle[SlopeDiv(0, 1<<16)] = tantoangle[0] = 0
  assert.equal(R_PointToAngle2(0, 0, 1 << 16, 0) >>> 0, 0, '+X is angle 0');

  // +Y (north): octant 1 -> ANG90-1-tantoangle[0] = 0x3FFFFFFF
  assert.equal(R_PointToAngle2(0, 0, 0, 1 << 16) >>> 0, 0x3fffffff, '+Y is ANG90-1');

  // -X (west): octant 3 -> ANG180-1-tantoangle[0] = 0x7FFFFFFF
  assert.equal(R_PointToAngle2(0, 0, -(1 << 16), 0) >>> 0, 0x7fffffff, '-X is ANG180-1');
});

// T6b needs the WAD: R_ExecuteSetViewSize builds the light tables from the
// COLORMAP lump, so R_InitData (which caches COLORMAP) must run first.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const wadPath = ['wad/DOOM2.WAD', 'wad/doom2.wad', 'wad/freedoom2.wad']
  .map((p) => path.join(root, p))
  .find((p) => existsSync(p));

test('T6b: R_ExecuteSetViewSize with screenblocks 10 / detailLevel 0', () => {
  assert.ok(wadPath, 'no WAD found in wad/');
  const buf = readFileSync(wadPath);
  const arrayBuffer = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  W_InitFile(arrayBuffer);
  R_InitData();

  // screenblocks 10, detailLevel 0 -> setblocks 10, setdetail 0.
  R_SetViewSize(10, 0);
  R_ExecuteSetViewSize();

  assert.equal(viewwidth, 320, 'viewwidth');
  assert.equal(viewheight, 168, 'viewheight');
  assert.equal(centerx, 160, 'centerx');
  assert.equal(centery, 84, 'centery');
  assert.equal(centerxfrac, 160 << 16, 'centerxfrac');
  assert.equal(projection, centerxfrac, 'projection === centerxfrac');
});