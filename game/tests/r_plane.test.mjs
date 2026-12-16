// Verifies M6g: visplane storage. After R_ExecuteSetViewSize and R_ClearPlanes,
// R_FindPlane returns the same object for an identical (height, picnum, lightlevel)
// and allocates a new one otherwise, with lastvisplane tracking the count.
// R_CheckPlane on a fresh plane widens it in place and returns the same object.
//
// T7a/T7b (M7): after the MAP01 BSP walk fills the visplanes, R_DrawPlanes draws
// the floors/ceilings (and the sky where MAP01 has F_SKY1) into the framebuffer,
// and the visplane count stays below the §8 MAXVISPLANES cap (1024).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { W_InitFile } from '../src/w_wad.js';
import { P_SetupLevel, numnodes } from '../src/p_setup.js';
import { R_Init, R_ExecuteSetViewSize, R_PointInSubsector } from '../src/r_main.js';
import {
  R_ClearPlanes,
  R_FindPlane,
  R_CheckPlane,
  R_DrawPlanes,
  visplanes,
  floorclip,
  ceilingclip,
  getLastvisplane,
  MAXVISPLANES,
} from '../src/r_plane.js';
import { skyflatnum } from '../src/r_sky.js';
import { S } from '../src/doomstat.js';
import { screens } from '../src/i_video.js';
import { R_ClearClipSegs, R_ClearDrawSegs, R_RenderBSPNode } from '../src/r_bsp.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const wadPath = ['wad/DOOM2.WAD', 'wad/doom2.wad', 'wad/freedoom2.wad']
  .map((p) => path.join(root, p))
  .find((p) => existsSync(p));
const facts = JSON.parse(readFileSync(path.join(root, 'game/tests/map01-facts.json'), 'utf8'));

test('T6g: R_ClearPlanes seeds clips; R_FindPlane dedupes/allocates; R_CheckPlane widens in place', () => {
  assert.ok(wadPath, 'no WAD found in wad/');
  const buf = readFileSync(wadPath);
  const arrayBuffer = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  W_InitFile(arrayBuffer);

  // R_Init calls R_SetViewSize(10,0) (deferred); R_ExecuteSetViewSize applies it,
  // giving viewwidth = 320 and viewheight = 168.
  R_Init();
  R_ExecuteSetViewSize();
  R_ClearPlanes();

  // R_ClearPlanes: lastvisplane reset to 0, floorclip = viewheight, ceilingclip = -1.
  assert.equal(getLastvisplane(), 0, 'lastvisplane = 0 after R_ClearPlanes');
  assert.equal(floorclip[0], 168, 'floorclip[0] = viewheight');
  assert.equal(ceilingclip[0], -1, 'ceilingclip[0] = -1');

  // First R_FindPlane(0, 5, 160) allocates visplanes[0].
  const pl1 = R_FindPlane(0, 5, 160);
  assert.equal(pl1, visplanes[0], 'first R_FindPlane returns visplanes[0]');
  assert.equal(getLastvisplane(), 1, 'lastvisplane = 1 after first R_FindPlane');
  assert.equal(pl1.height, 0);
  assert.equal(pl1.picnum, 5);
  assert.equal(pl1.lightlevel, 160);
  assert.equal(pl1.minx, 320, 'fresh plane minx = SCREENWIDTH');
  assert.equal(pl1.maxx, -1, 'fresh plane maxx = -1');

  // Same (height, picnum, lightlevel) returns the same object; no new allocation.
  const pl2 = R_FindPlane(0, 5, 160);
  assert.equal(pl2, pl1, 'identical args return the same object');
  assert.equal(getLastvisplane(), 1, 'lastvisplane still 1 after dedup');

  // A different height allocates a new object.
  const pl3 = R_FindPlane(1, 5, 160);
  assert.equal(pl3, visplanes[1], 'different height returns a new object');
  assert.notEqual(pl3, pl1);
  assert.equal(getLastvisplane(), 2, 'lastvisplane = 2 after new allocation');

  // R_CheckPlane on a fresh plane (minx=320, maxx=-1, top all 0xff) widens it in
  // place and returns the same object (no new visplane).
  const fresh = R_FindPlane(2, 7, 0); // visplanes[2]
  assert.equal(fresh, visplanes[2]);
  const checked = R_CheckPlane(fresh, 10, 20);
  assert.equal(checked, fresh, 'R_CheckPlane on a fresh plane returns the same plane');
  assert.equal(checked.minx, 10);
  assert.equal(checked.maxx, 20);
  assert.equal(getLastvisplane(), 3, 'R_CheckPlane did not allocate a new visplane');
});

// ---------------------------------------------------------------------------
// M7: R_DrawPlanes (floors, ceilings, sky)
// ---------------------------------------------------------------------------

// Loads the WAD, sets up MAP01 and puts the view at the player 1 start, then
// walks the BSP so the visplanes and drawsegs are filled (walls drawn).
function setupMapView() {
  assert.ok(wadPath, 'no WAD found in wad/');
  const buf = readFileSync(wadPath);
  const arrayBuffer = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  W_InitFile(arrayBuffer);
  R_Init();
  R_ExecuteSetViewSize();
  P_SetupLevel(0, 1, 1, 3);

  const p1 = facts.player1Start;
  S.viewx = p1.x << 16;
  S.viewy = p1.y << 16;
  S.viewangle = (p1.angle << 24) >>> 0;
  S.viewz = R_PointInSubsector(p1.x << 16, p1.y << 16).sector.floorheight + (41 << 16);

  R_ClearClipSegs();
  R_ClearDrawSegs();
  R_ClearPlanes();
  R_RenderBSPNode(numnodes - 1);
}

test('T7a: R_DrawPlanes draws floors/ceilings after the MAP01 BSP walk', () => {
  setupMapView();

  const n = getLastvisplane();
  // The BSP walk must have created visplanes (floor/ceiling/sky).
  assert.ok(n > 0, `lastvisplane > 0 after the BSP walk (got ${n})`);
  // M7 console check: the visplane count stays below the §8 MAXVISPLANES cap.
  assert.ok(n < MAXVISPLANES, `lastvisplane (${n}) < MAXVISPLANES (${MAXVISPLANES})`);

  // Snapshot the framebuffer (walls only), then draw the planes and count the
  // pixels that R_DrawPlanes filled in (0 -> non-zero).
  const before = Uint8Array.from(screens[0]);
  R_DrawPlanes();

  let drawn = 0;
  for (let i = 0; i < screens[0].length; i++) {
    if (before[i] === 0 && screens[0][i] !== 0) drawn++;
  }
  assert.ok(drawn > 0, `R_DrawPlanes drew some pixels (got ${drawn})`);
});

test('T7b: MAP01 sky visplane, if visible from the start, is drawn by R_DrawPlanes', () => {
  setupMapView();

  // Find the sky visplane (picnum == skyflatnum) among the allocated planes.
  let sky = null;
  const n = getLastvisplane();
  for (let i = 0; i < n; i++) {
    if (visplanes[i].picnum === skyflatnum && visplanes[i].minx <= visplanes[i].maxx) {
      sky = visplanes[i];
      break;
    }
  }

  if (!sky) {
    // The player 1 start may not face the sky; the sky is exercised by the
    // browser screenshot check (M7) instead.
    console.log('T7b: no sky visplane visible from the player 1 start (skipped)');
    return;
  }

  // The sky visplane must have a valid top/bottom range for at least one column.
  let hasSpan = false;
  for (let x = sky.minx; x <= sky.maxx; x++) {
    if (sky.top[x + 1] <= sky.bottom[x + 1]) {
      hasSpan = true;
      break;
    }
  }
  assert.ok(hasSpan, 'sky visplane has at least one column with top <= bottom');

  // R_DrawPlanes must not throw and must draw the sky (some pixels change).
  const before = Uint8Array.from(screens[0]);
  R_DrawPlanes();
  let drawn = 0;
  for (let i = 0; i < screens[0].length; i++) {
    if (before[i] === 0 && screens[0][i] !== 0) drawn++;
  }
  assert.ok(drawn > 0, `R_DrawPlanes drew sky pixels (got ${drawn})`);
});