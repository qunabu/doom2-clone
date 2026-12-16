// M10c: p_maputl.test.mjs (brief/13-M10-SMALL.md, task M10c)
// Loads MAP01 like p_setup.test.mjs, then verifies:
// - P_AproxDistance matches the C approximation (p_maputl.c 49-64);
// - P_PathTraverse over a short segment reports a line it crosses;
// - P_SetThingPosition / P_UnsetThingPosition update the sector thinglist.
//
// NOTE (brief expected value): the brief's check "P_AproxDistance(0,
// 3*FRACUNIT, 4*FRACUNIT, 0) === 5*FRACUNIT" cannot hold: P_AproxDistance
// takes (dx, dy) and returns dx+dy minus half the smaller one, so a 3-4
// vector gives 5.5*FRACUNIT (360448), not the exact Euclidean 5*FRACUNIT.
// The test asserts the C behavior instead (see PROGRESS.md M10c NOTE).
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { W_InitFile } from '../src/w_wad.js';
import { R_InitData } from '../src/r_data.js';
import { P_SetupLevel, lines } from '../src/p_setup.js';
import { R_PointInSubsector } from '../src/r_main.js';
import { FRACUNIT, FixedMul, FixedDiv } from '../src/m_fixed.js';
import {
  P_AproxDistance,
  P_PathTraverse,
  PT_ADDLINES,
  P_SetThingPosition,
  P_UnsetThingPosition,
} from '../src/p_maputl.js';
import { new_mobj_t } from '../src/p_mobj.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const wadPath = ['wad/DOOM2.WAD', 'wad/doom2.wad', 'wad/freedoom2.wad']
  .map((p) => path.join(root, p))
  .find((p) => existsSync(p));

// MAP01 player 1 start (map01-facts.json): x = -192, y = -192 map units.
const SPAWN_X = (-192 << 16) | 0;
const SPAWN_Y = (-192 << 16) | 0;

before(() => {
  assert.ok(wadPath, 'no WAD found in wad/');
  const buf = readFileSync(wadPath);
  const arrayBuffer = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  W_InitFile(arrayBuffer);
  R_InitData();
  P_SetupLevel(0, 1, 1, 3);
});

function inThingList(sector, mo) {
  for (let m = sector.thinglist; m; m = m.snext) if (m === mo) return true;
  return false;
}

test('M10c: P_AproxDistance matches the C approximation', () => {
  // C p_maputl.c 49-64: |dx|+|dy| minus half the smaller one.
  assert.equal(P_AproxDistance(0, 5 * FRACUNIT), 5 * FRACUNIT);
  assert.equal(P_AproxDistance(5 * FRACUNIT, 0), 5 * FRACUNIT);
  // 3-4 vector: 3F+4F-(3F>>1) = 360448 = 5.5*FRACUNIT (NOT the exact 5F).
  assert.equal(P_AproxDistance(3 * FRACUNIT, 4 * FRACUNIT), 360448);
  assert.equal(P_AproxDistance(-3 * FRACUNIT, -4 * FRACUNIT), 360448);
});

test('M10c: P_PathTraverse reports a line it crosses', () => {
  // Pick a non-degenerate line long enough for fixed-point precision.
  let ld = null;
  for (const l of lines) {
    const dx = l.v2.x - l.v1.x;
    const dy = l.v2.y - l.v1.y;
    if (P_AproxDistance(dx, dy) > 32 * FRACUNIT) {
      ld = l;
      break;
    }
  }
  assert.ok(ld, 'found a line in MAP01');

  // Midpoint of the line, plus/minus an 8-map-unit perpendicular offset.
  const mx = (ld.v1.x + ld.v2.x) >> 1;
  const my = (ld.v1.y + ld.v2.y) >> 1;
  const dx = ld.v2.x - ld.v1.x;
  const dy = ld.v2.y - ld.v1.y;
  const len = P_AproxDistance(dx, dy);
  const k = FixedDiv(8 * FRACUNIT, len); // fixed ratio ~ 8/len
  const ox = FixedMul(-dy, k);
  const oy = FixedMul(dx, k);

  let crossed = 0;
  const result = P_PathTraverse(
    mx + ox,
    my + oy,
    mx - ox,
    my - oy,
    PT_ADDLINES,
    (it) => {
      if (it.isalines && it.d.line === ld) crossed++;
      return true;
    }
  );
  assert.equal(result, true, 'P_PathTraverse returns true when all callbacks return true');
  assert.ok(crossed >= 1, 'the traced segment crosses the chosen line');
});

test('M10c: P_SetThingPosition / P_UnsetThingPosition update the sector thinglist', () => {
  const ss = R_PointInSubsector(SPAWN_X, SPAWN_Y);
  const sec = ss.sector;

  const mo = new_mobj_t();
  mo.x = SPAWN_X;
  mo.y = SPAWN_Y;
  // flags = 0 (no MF_NOSECTOR / MF_NOBLOCKMAP), links all null.

  assert.ok(!inThingList(sec, mo), 'not in the thinglist before P_SetThingPosition');
  P_SetThingPosition(mo);
  assert.equal(mo.subsector, ss, 'subsector set from x/y');
  assert.ok(inThingList(sec, mo), 'in the sector thinglist after P_SetThingPosition');

  P_UnsetThingPosition(mo);
  assert.ok(!inThingList(sec, mo), 'out of the sector thinglist after P_UnsetThingPosition');
});