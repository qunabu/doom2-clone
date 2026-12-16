// T8a: p_display.test.mjs (M8a)
// Loads MAP01 like p_setup.test.mjs, spawns display mobjs and verifies:
// - the total number of display mobjs across all sectors equals the number of
//   mapthings whose type has a mobjinfo with matching doomednum;
// - each mobj's sprite/frame equals states[mobjinfo.spawnstate].sprite/frame
//   for its type (checked as a multiset of sprite:frame pairs);
// - the player-start type 1 is skipped (no mobjinfo claims doomednum 1).
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { W_InitFile } from '../src/w_wad.js';
import { R_InitData } from '../src/r_data.js';
import { P_SetupLevel, mapthings, sectors, numsectors } from '../src/p_setup.js';
import { P_SpawnDisplayMobjs, countDisplayMobjs } from '../src/p_display.js';
import { states, mobjinfo } from '../src/gen/info.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const wadPath = ['wad/DOOM2.WAD', 'wad/doom2.wad', 'wad/freedoom2.wad']
  .map((p) => path.join(root, p))
  .find((p) => existsSync(p));

// expected: mapthings whose type has a mobjinfo with matching doomednum
function expectedMobjPairs() {
  const pairs = [];
  for (const mt of mapthings) {
    const mi = mobjinfo.find((m) => m.doomednum === mt.type);
    if (mi) pairs.push(`${states[mi.spawnstate].sprite}:${states[mi.spawnstate].frame}`);
  }
  return pairs.sort();
}

function actualMobjPairs() {
  const pairs = [];
  for (let i = 0; i < numsectors; i++) {
    for (let m = sectors[i].thinglist; m; m = m.snext) {
      pairs.push(`${m.sprite}:${m.frame}`);
    }
  }
  return pairs.sort();
}

before(() => {
  assert.ok(wadPath, 'no WAD found in wad/');
  const buf = readFileSync(wadPath);
  const arrayBuffer = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  W_InitFile(arrayBuffer);
  R_InitData();
  P_SetupLevel(0, 1, 1, 3);
  P_SpawnDisplayMobjs();
});

test('T8a: display mobj count equals mapthings with a matching mobjinfo doomednum', () => {
  const expected = expectedMobjPairs().length;
  assert.ok(expected > 0, 'expected at least one spawnable mapthing');
  assert.equal(countDisplayMobjs(), expected, 'total display mobjs');
});

test('T8a: each mobj sprite/frame matches states[mobjinfo.spawnstate] for its type', () => {
  assert.deepEqual(actualMobjPairs(), expectedMobjPairs(), 'sprite:frame multiset');
});

test('T8a: player-start type 1 is skipped (no mobjinfo claims doomednum 1)', () => {
  assert.ok(!mobjinfo.some((m) => m.doomednum === 1), 'no mobjinfo with doomednum 1');
  assert.ok(mapthings.some((mt) => mt.type === 1), 'MAP01 has a type 1 mapthing');
  // the type-1 mapthing must not have produced a mobj: the count assertion above
  // already excludes it, and no mobj can carry a player-start sprite here.
});