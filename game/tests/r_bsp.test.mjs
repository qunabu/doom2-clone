// Verifies M6f: the r_bsp.c clip list. R_ClearClipSegs seeds solidsegs[0..1] and
// newend=2; R_ClipSolidWallSegment inserts a new clip range and bumps newend.
// T6h (M6h) additionally walks the MAP01 BSP from the player 1 start.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { W_InitFile } from '../src/w_wad.js';
import { P_SetupLevel, numnodes } from '../src/p_setup.js';
import { R_Init, R_ExecuteSetViewSize, R_PointInSubsector } from '../src/r_main.js';
import { R_ClearPlanes, R_FindPlane } from '../src/r_plane.js';
import { S } from '../src/doomstat.js';
import { screens } from '../src/i_video.js';
import {
  R_ClearClipSegs,
  R_ClearDrawSegs,
  R_ClipSolidWallSegment,
  R_RenderBSPNode,
  solidsegs,
  drawsegs,
  getNewend,
} from '../src/r_bsp.js';
// T8e (M8e): R_RenderMaskedSegRange.
import { R_RenderMaskedSegRange } from '../src/r_segs.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const wadPath = ['wad/DOOM2.WAD', 'wad/doom2.wad', 'wad/freedoom2.wad']
  .map((p) => path.join(root, p))
  .find((p) => existsSync(p));
const facts = JSON.parse(readFileSync(path.join(root, 'game/tests/map01-facts.json'), 'utf8'));

test('T6f: R_ClearClipSegs seeds the clip list; R_ClipSolidWallSegment inserts', () => {
  assert.ok(wadPath, 'no WAD found in wad/');
  const buf = readFileSync(wadPath);
  const arrayBuffer = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  W_InitFile(arrayBuffer);

  // R_Init calls R_SetViewSize(10,0) (deferred); R_ExecuteSetViewSize applies it,
  // giving viewwidth = 10*32 = 320.
  R_Init();
  R_ExecuteSetViewSize();

  R_ClearClipSegs();
  assert.deepEqual(solidsegs[0], { first: -0x7fffffff, last: -1 }, 'solidsegs[0] sentinel');
  assert.deepEqual(solidsegs[1], { first: 320, last: 0x7fffffff }, 'solidsegs[1] = viewwidth..max');
  assert.equal(getNewend(), 2, 'newend = 2 after clear');

  // M6j: R_StoreWallRange is now real and reads the globals that R_AddLine /
  // R_Subsector set in C (curline, frontsector, backsector, rw_angle1). Provide
  // a minimal single-sided setup so the clip-list unit test exercises the real
  // path instead of the old stub.
  S.curline = {
    angle: 0,
    offset: 0,
    v1: { x: 0, y: 0 },
    v2: { x: 100 << 16, y: 0 },
    sidedef: { midtexture: 0, rowoffset: 0, toptexture: 0, bottomtexture: 0, textureoffset: 0 },
    linedef: { flags: 0 },
  };
  S.frontsector = {
    ceilingheight: 128 << 16,
    floorheight: 0,
    floorpic: 0,
    ceilingpic: 0,
    lightlevel: 0,
  };
  S.backsector = null;
  S.rw_angle1 = 0;

  // M6k: R_StoreWallRange now calls R_CheckPlane on the floor/ceiling planes
  // when markfloor/markceiling are set. In real gameplay R_Subsector creates
  // these via R_FindPlane (floorplane when floorheight < viewz, ceilingplane
  // when ceilingheight > viewz) BEFORE R_AddLine -> R_StoreWallRange. This unit
  // test bypasses R_Subsector, so provide the planes the same way. viewz is set
  // between floorheight (0) and ceilingheight (128<<16) so both planes exist.
  S.viewx = 0;
  S.viewy = 0;
  S.viewangle = 0;
  S.viewz = 41 << 16;
  R_ClearPlanes();
  S.floorplane = R_FindPlane(0, 0, 0);
  S.ceilingplane = R_FindPlane(128 << 16, 0, 0);

  R_ClipSolidWallSegment(10, 20);
  assert.equal(getNewend(), 3, 'newend = 3 after inserting one range');
  assert.deepEqual(solidsegs[1], { first: 10, last: 20 }, 'solidsegs[1] = inserted range');
});

test('T6h: R_RenderBSPNode walks MAP01 from the player 1 start without throwing', () => {
  assert.ok(wadPath, 'no WAD found in wad/');
  const buf = readFileSync(wadPath);
  const arrayBuffer = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  W_InitFile(arrayBuffer);
  // R_Init() calls R_InitData() and defers R_SetViewSize(10,0); applying it
  // (R_ExecuteSetViewSize) fills scalelight[] and runs R_InitBuffer so
  // columnofs[]/ylookup[] are valid — required for R_DrawColumn to write real
  // pixels (M6k).
  R_Init();
  R_ExecuteSetViewSize();
  P_SetupLevel(0, 1, 1, 3);

  // Put the view at player 1 start (map01-facts.json); z = floor + 41*FRACUNIT.
  const p1 = facts.player1Start;
  S.viewx = p1.x << 16;
  S.viewy = p1.y << 16;
  S.viewangle = (p1.angle << 24) >>> 0;
  S.viewz = R_PointInSubsector(p1.x << 16, p1.y << 16).sector.floorheight + (41 << 16);

  R_ClearClipSegs();
  R_ClearDrawSegs();
  R_ClearPlanes();
  R_RenderBSPNode(numnodes - 1);

  assert.ok(S.sscount > 0, `sscount > 0 after the BSP walk (got ${S.sscount})`);
  // M6k: the second half of R_StoreWallRange advances the drawseg list (S.ds_p++).
  assert.ok(S.ds_p > 0, `S.ds_p > 0 after R_RenderBSPNode (got ${S.ds_p})`);

  // M6k: the view area of the framebuffer (rows 0-167) must contain drawn wall
  // pixels (R_RenderSegLoop -> colfunc -> R_DrawColumn wrote them).
  let nonzero = 0;
  for (let y = 0; y < 168; y++) {
    for (let x = 0; x < 320; x++) {
      if (screens[0][y * 320 + x] !== 0) nonzero++;
    }
  }
  assert.ok(nonzero >= 1000, `at least 1000 non-zero pixels in rows 0-167 (got ${nonzero})`);
});

test('T6i: r_segs.js imports cleanly (R_RenderSegLoop ported, M8/M6j stubs present)', async () => {
  const m = await import('../src/r_segs.js');
  assert.equal(typeof m.R_RenderSegLoop, 'function');
  assert.equal(typeof m.R_RenderMaskedSegRange, 'function');
  assert.equal(typeof m.R_StoreWallRange, 'function');
});

// T8e (M8e): R_RenderMaskedSegRange. After an M6h-style BSP pass, at least
// one drawseg with a masked texture has non-null sprtopclip / sprbottomclip
// (saved by R_StoreWallRange), and calling R_RenderMaskedSegRange on it sets
// S.mfloorclip / S.mceilingclip to those clip arrays (C lines 140-141) and
// consumes every column of its masked texture range (texturecolumn := MAXSHORT).
// NOTE: the view sits at (1024, 860) facing east instead of the player 1
// start — MAP01's masked midtextures (texture 814, the fenced south corridor)
// are not visible from the player 1 start, so the camera is moved to where
// they are (verified by scan: 4 masked drawsegs from this viewpoint).
test('T8e: R_RenderMaskedSegRange sets the clip globals and consumes masked columns', () => {
  assert.ok(wadPath, 'no WAD found in wad/');
  const buf = readFileSync(wadPath);
  const arrayBuffer = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  W_InitFile(arrayBuffer);
  R_Init();
  R_ExecuteSetViewSize();
  P_SetupLevel(0, 1, 1, 3);

  // M6h-style view setup (manual S.view* like T6h), moved to the south
  // corridor where MAP01's masked midtextures are visible.
  S.viewx = 1024 << 16;
  S.viewy = 860 << 16;
  S.viewangle = 0;
  S.viewz = R_PointInSubsector(1024 << 16, 860 << 16).sector.floorheight + (41 << 16);

  R_ClearClipSegs();
  R_ClearDrawSegs();
  R_ClearPlanes();
  R_RenderBSPNode(numnodes - 1);

  // Find a drawseg with a masked mid texture.
  let masked = null;
  for (let i = 0; i < S.ds_p; i++) {
    if (drawsegs[i].maskedtexturecol !== null) {
      masked = drawsegs[i];
      break;
    }
  }
  assert.ok(masked, 'MAP01 produces at least one masked drawseg');
  // R_StoreWallRange saved the sprite clip info for masked segs.
  assert.ok(masked.sprtopclip !== null, 'masked seg has non-null sprtopclip');
  assert.ok(masked.sprbottomclip !== null, 'masked seg has non-null sprbottomclip');

  // Reset the cross-file clip globals to prove the call sets them.
  S.mfloorclip = null;
  S.mfloorclipOfs = 0;
  S.mceilingclip = null;
  S.mceilingclipOfs = 0;

  R_RenderMaskedSegRange(masked, masked.x1, masked.x2);

  // C lines 140-141: mfloorclip = ds->sprbottomclip; mceilingclip = ds->sprtopclip.
  assert.equal(S.mfloorclip, masked.sprbottomclip, 'mfloorclip = sprbottomclip');
  assert.equal(S.mfloorclipOfs, masked.sprbottomclipOfs, 'mfloorclipOfs matches');
  assert.equal(S.mceilingclip, masked.sprtopclip, 'mceilingclip = sprtopclip');
  assert.equal(S.mceilingclipOfs, masked.sprtopclipOfs, 'mceilingclipOfs matches');

  // Every column in the range was consumed (texturecolumn reset to MAXSHORT).
  for (let x = masked.x1; x <= masked.x2; x++) {
    assert.equal(
      masked.maskedtexturecol[masked.maskedtexturecolOfs + x],
      32767,
      `column ${x} consumed (MAXSHORT)`
    );
  }
});