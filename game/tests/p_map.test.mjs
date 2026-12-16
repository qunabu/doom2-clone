// M10d: p_map.test.mjs
// Loads MAP01 like p_mobj.test.mjs, then verifies (brief/13-M10-SMALL.md,
// task M10d): after loading MAP01 and spawning a player mobj at player 1
// start, P_TryMove into a solid wall returns false; P_TryMove into open space
// returns true.
//
// P_TryMove only checks the DESTINATION (it is not path-based; the path-based
// move is P_XYMovement/P_SlideMove in M10e), so the test probes candidate
// destinations around the spawn. P_CheckPosition is purely informative (it
// does not move the mobj), so the scan uses it to find one open point and one
// blocked point; the assertions below then use P_TryMove itself.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { W_InitFile } from '../src/w_wad.js';
import { R_InitData } from '../src/r_data.js';
import { P_SetupLevel } from '../src/p_setup.js';
import { FRACUNIT } from '../src/m_fixed.js';
import { P_SpawnMobj, P_RemoveMobj, ONFLOORZ } from '../src/p_mobj.js';
import { MT_PLAYER } from '../src/gen/info.js';
import { P_TryMove, P_CheckPosition } from '../src/p_map.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const wadPath = ['wad/DOOM2.WAD', 'wad/doom2.wad', 'wad/freedoom2.wad']
  .map((p) => path.join(root, p))
  .find((p) => existsSync(p));

// MAP01 player 1 start (map01-facts.json "player1Start"): x = -192, y = -192.
const SPAWN_X = (-192 << 16) | 0;
const SPAWN_Y = (-192 << 16) | 0;

// MAP01 vertex bounds in map units (map01-facts.json "bounds"). The scan is
// kept inside these so no probe point lands far outside the map, where the
// mobj bbox would cross no line and P_CheckPosition would wrongly say open.
const MINX = -248 * FRACUNIT;
const MAXX = 2176 * FRACUNIT;
const MINY = -1800 * FRACUNIT;
const MAXY = 1600 * FRACUNIT;

function dist2(p) {
  const dx = p.x - SPAWN_X;
  const dy = p.y - SPAWN_Y;
  return dx * dx + dy * dy;
}

before(() => {
  assert.ok(wadPath, 'no WAD found in wad/');
  const buf = readFileSync(wadPath);
  const arrayBuffer = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  W_InitFile(arrayBuffer);
  R_InitData();
  P_SetupLevel(0, 1, 1, 3);
});

test('M10d: P_TryMove — open space returns true, solid wall returns false', () => {
  const mo = P_SpawnMobj(SPAWN_X, SPAWN_Y, ONFLOORZ, MT_PLAYER);
  assert.ok(mo, 'spawned a player mobj at player 1 start');
  assert.equal(mo.type, MT_PLAYER);

  // Scan a grid around the spawn. P_CheckPosition does not move the mobj, so
  // it is safe to probe with it. Collect open and blocked destinations.
  const STEP = 8 * FRACUNIT;
  const RADIUS = 256 * FRACUNIT;
  const openPts = [];
  const wallPts = [];

  for (let dx = -RADIUS; dx <= RADIUS; dx += STEP) {
    for (let dy = -RADIUS; dy <= RADIUS; dy += STEP) {
      const px = SPAWN_X + dx;
      const py = SPAWN_Y + dy;
      if (px === SPAWN_X && py === SPAWN_Y) continue; // the mobj is already here
      if (px < MINX || px > MAXX || py < MINY || py > MAXY) continue; // outside map
      if (P_CheckPosition(mo, px, py)) openPts.push({ x: px, y: py });
      else wallPts.push({ x: px, y: py });
    }
  }

  // Nearest first: the closest open point is most likely in the spawn sector
  // (so P_TryMove's height / step-up checks pass), and the closest blocked
  // point is most likely a nearby wall rather than a distant thing.
  openPts.sort((a, b) => dist2(a) - dist2(b));
  wallPts.sort((a, b) => dist2(a) - dist2(b));

  assert.ok(openPts.length > 0, 'scan found an open-space point near the spawn');
  assert.ok(wallPts.length > 0, 'scan found a solid-wall point near the spawn');

  // P_TryMove into a solid wall returns false and does not move the mobj.
  const wall = wallPts[0];
  const beforeX = mo.x;
  const beforeY = mo.y;
  assert.equal(P_TryMove(mo, wall.x, wall.y), false, 'P_TryMove into a solid wall');
  assert.equal(mo.x, beforeX, 'mobj did not move on a blocked try');
  assert.equal(mo.y, beforeY, 'mobj did not move on a blocked try');

  // P_TryMove into open space returns true and moves the mobj there. Try the
  // open points nearest the spawn first; the first one P_TryMove accepts wins.
  let moved = null;
  for (const pt of openPts) {
    if (P_TryMove(mo, pt.x, pt.y)) {
      moved = pt;
      break;
    }
  }
  assert.ok(moved, 'P_TryMove into open space succeeded for at least one open point');
  assert.equal(mo.x, moved.x, 'mobj moved to the open point x');
  assert.equal(mo.y, moved.y, 'mobj moved to the open point y');

  P_RemoveMobj(mo);
});