// T5: p_setup.test.mjs (01-PLAN M5 / 07-TESTS section 2)
// Verifies MAP01 geometry loads with the exact counts from map01-facts.json and
// that the BSP lookup R_PointInSubsector places the player start in sector 0.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { W_InitFile } from '../src/w_wad.js';
import { R_InitData } from '../src/r_data.js';
import {
  P_SetupLevel,
  numvertexes,
  numlines,
  numsides,
  numsectors,
  numsegs,
  numsubsectors,
  numnodes,
  mapthings,
} from '../src/p_setup.js';
import { R_PointInSubsector } from '../src/r_main.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const wadPath = ['wad/DOOM2.WAD', 'wad/doom2.wad', 'wad/freedoom2.wad']
  .map((p) => path.join(root, p))
  .find((p) => existsSync(p));

const facts = JSON.parse(readFileSync(path.join(root, 'game/tests/map01-facts.json'), 'utf8'));

before(() => {
  assert.ok(wadPath, 'no WAD found in wad/');
  const buf = readFileSync(wadPath);
  const arrayBuffer = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  W_InitFile(arrayBuffer);
  R_InitData();
  P_SetupLevel(0, 1, 1, 3);
});

test('T5: map counts match map01-facts.json', () => {
  assert.equal(numvertexes, facts.counts.vertexes, 'vertexes');
  assert.equal(numlines, facts.counts.linedefs, 'linedefs');
  assert.equal(numsides, facts.counts.sidedefs, 'sidedefs');
  assert.equal(numsectors, facts.counts.sectors, 'sectors');
  assert.equal(numsegs, facts.counts.segs, 'segs');
  assert.equal(numsubsectors, facts.counts.ssectors, 'ssectors');
  assert.equal(numnodes, facts.counts.nodes, 'nodes');
  assert.equal(mapthings.length, facts.counts.things, 'things');
});

test('T5: R_PointInSubsector(player1Start) lands in the expected sector', () => {
  const p1 = facts.player1Start;
  const ss = R_PointInSubsector(p1.x << 16, p1.y << 16);
  assert.ok(ss, 'R_PointInSubsector returned a subsector');
  assert.equal(ss.sector.index, p1.sector, 'player start sector index');
});