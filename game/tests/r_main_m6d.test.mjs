// Verifies the M6d frame setup (T6d): R_Init wires the renderer together and
// R_SetupFrame copies the player's view state into the S globals, including the
// fixedcolormap / walllights lighting branch. Kept in its own file so R_Init
// (which calls R_InitData) runs against a fresh module state, independent of the
// WAD/R_InitData already performed by r_main.test.mjs (T6b).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { W_InitFile } from '../src/w_wad.js';
import { P_SetupLevel } from '../src/p_setup.js';
import { S } from '../src/doomstat.js';
import { finesine, finecosine } from '../src/gen/tables.js';
import { ANGLETOFINESHIFT } from '../src/tables.js';
import {
  R_Init,
  R_SetupFrame,
  R_RenderPlayerView,
  viewplayer,
  framecount,
  scalelightfixed,
} from '../src/r_main.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const wadPath = ['wad/DOOM2.WAD', 'wad/doom2.wad', 'wad/freedoom2.wad']
  .map((p) => path.join(root, p))
  .find((p) => existsSync(p));

test('T6d: R_SetupFrame copies the player view into S (fixedcolormap off)', () => {
  const angle = 0x40000000; // ANG90
  const player = {
    mo: { x: 1 << 16, y: -(2 << 16), angle },
    viewz: 41 << 16,
    extralight: 0,
    fixedcolormap: 0,
  };
  R_SetupFrame(player);

  assert.equal(S.viewx, 1 << 16, 'viewx = mo->x');
  assert.equal(S.viewy, -(2 << 16), 'viewy = mo->y');
  assert.equal(S.viewangle >>> 0, angle, 'viewangle = mo->angle + viewangleoffset(0)');
  assert.equal(S.viewz, 41 << 16, 'viewz = player->viewz');
  assert.equal(S.extralight, 0, 'extralight = player->extralight');
  assert.equal(S.viewsin, finesine[angle >>> ANGLETOFINESHIFT], 'viewsin = finesine[angle>>shift]');
  assert.equal(S.viewcos, finecosine[angle >>> ANGLETOFINESHIFT], 'viewcos = finecosine[angle>>shift]');
  assert.equal(S.sscount, 0, 'sscount = 0');
  assert.equal(S.fixedcolormap, 0, 'fixedcolormap off -> 0');
  assert.equal(viewplayer, player, 'viewplayer = player');
});

test('T6d: R_Init wires the renderer; R_SetupFrame fixedcolormap branch', () => {
  assert.ok(wadPath, 'no WAD found in wad/');
  const buf = readFileSync(wadPath);
  const arrayBuffer = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  W_InitFile(arrayBuffer);

  // R_Init calls R_InitData, R_InitTables, R_SetViewSize, R_InitPlanes,
  // R_InitLightTables, R_InitSkyMap, R_InitTranslationTables, then framecount = 0.
  R_Init();
  assert.equal(framecount, 0, 'R_Init resets framecount');

  // fixedcolormap branch: player->fixedcolormap = 1 -> offset 1*256 into colormaps.
  const player = {
    mo: { x: 0, y: 0, angle: 0 },
    viewz: 0,
    extralight: 0,
    fixedcolormap: 1,
  };
  R_SetupFrame(player);
  assert.equal(S.fixedcolormap, 256, 'fixedcolormap = 1*256 (offset into colormaps)');
  assert.equal(S.walllights, scalelightfixed, 'walllights = scalelightfixed');
  assert.equal(scalelightfixed.length, 48, 'scalelightfixed has MAXLIGHTSCALE entries');
  assert.equal(scalelightfixed[0], 256, 'scalelightfixed[0] filled');
  assert.equal(scalelightfixed[47], 256, 'scalelightfixed[47] filled');
});

test('T6d: R_RenderPlayerView runs (calls R_SetupFrame + M6d stubs)', () => {
  const before = framecount;
  const player = {
    mo: { x: 0, y: 0, angle: 0 },
    viewz: 0,
    extralight: 0,
    fixedcolormap: 0,
  };
  // M6h: R_RenderBSPNode is the real walker now, so a level must be loaded
  // (C would crash on numnodes = 0). R_DrawPlanes / R_DrawMasked are still stubs.
  P_SetupLevel(0, 1, 1, 3);
  R_RenderPlayerView(player);
  assert.equal(framecount, before + 1, 'R_RenderPlayerView called R_SetupFrame (framecount++)');
});