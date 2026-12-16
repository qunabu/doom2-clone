// T8b/T8c: r_things.test.mjs (M8b, M8c)
// T8b: vissprite storage, R_ClearSprites, R_NewVisSprite:
// - after R_ClearSprites(), getVisspriteP() is 0;
// - 128 calls to R_NewVisSprite() return 128 distinct objects and
//   getVisspriteP() is 128;
// - the 129th call returns the overflowsprite object.
// T8c: R_DrawMaskedColumn clip handling on a fake column buffer, and
// R_DrawVisSprite on a real sprite lump does not throw.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  MAXVISSPRITES,
  vissprites,
  overflowsprite,
  R_ClearSprites,
  R_NewVisSprite,
  getVisspriteP,
  new_vissprite_t,
  R_DrawMaskedColumn,
  R_DrawVisSprite,
  R_InitSprites,
  // T8f (M8f): R_SortVisSprites / R_DrawSprite.
  R_SortVisSprites,
  R_DrawSprite,
  vsprsortedhead,
} from '../src/r_things.js';
import { spritenames } from '../src/gen/info.js';
import { W_InitFile } from '../src/w_wad.js';
import { R_InitData } from '../src/r_data.js';
import { S } from '../src/doomstat.js';
import { FRACUNIT } from '../src/m_fixed.js';
// T8d (M8d): R_AddSprites / R_ProjectSprite during the MAP01 BSP pass.
// T8g (M8g): full R_RenderPlayerView + translation tables.
import {
  R_Init,
  R_ExecuteSetViewSize,
  R_SetupFrame,
  R_PointInSubsector,
  R_RenderPlayerView,
} from '../src/r_main.js';
import { P_SetupLevel, numnodes } from '../src/p_setup.js';
import { P_SpawnDisplayMobjs } from '../src/p_display.js';
import { R_ClearClipSegs, R_ClearDrawSegs, R_RenderBSPNode } from '../src/r_bsp.js';
import { R_ClearPlanes } from '../src/r_plane.js';
import { ANG45 } from '../src/tables.js';
// T8g (M8g): framebuffer + translation tables.
import { screens } from '../src/i_video.js';
import { getTranslationTables } from '../src/r_draw.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const wadPath = ['wad/DOOM2.WAD', 'wad/doom2.wad', 'wad/freedoom2.wad']
  .map((p) => path.join(root, p))
  .find((p) => existsSync(p));
const facts = JSON.parse(
  readFileSync(path.join(root, 'game/tests/map01-facts.json'), 'utf8')
);

before(() => {
  assert.ok(wadPath, 'no WAD found in wad/');
  const buf = readFileSync(wadPath);
  const arrayBuffer = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  W_InitFile(arrayBuffer);
  R_InitData();
  // C: P_Init calls R_InitSprites(sprnames) (p_setup.c:704) once at startup.
  // The JS port has no P_Init yet, so the sprite definition tables are built
  // here (needs firstspritelump/lastspritelump from R_InitData above).
  R_InitSprites(spritenames);
});

test('T8b: R_ClearSprites resets vissprite_p; R_NewVisSprite hands out 128 distinct objects then overflows', () => {
  assert.equal(MAXVISSPRITES, 128);
  assert.equal(vissprites.length, 128);

  R_ClearSprites();
  assert.equal(getVisspriteP(), 0);

  const seen = new Set();
  for (let i = 0; i < MAXVISSPRITES; i++) {
    const vs = R_NewVisSprite();
    assert.ok(vs !== null && vs !== undefined, `call ${i} returned null`);
    assert.ok(!seen.has(vs), `call ${i} returned a duplicate object`);
    seen.add(vs);
  }
  assert.equal(seen.size, 128);
  assert.equal(getVisspriteP(), 128);

  // 129th call overflows
  assert.equal(R_NewVisSprite(), overflowsprite);
  assert.equal(getVisspriteP(), 128);

  // every handed-out object is one of the vissprites array objects
  for (const vs of seen) {
    assert.ok(vissprites.includes(vs));
  }

  // clearing again resets the counter
  R_ClearSprites();
  assert.equal(getVisspriteP(), 0);
});

// T8c: R_DrawMaskedColumn clamps dc_yl/dc_yh against mfloorclip/mceilingclip.
// A fake column buffer (topdelta 0, length 2, two pixels, 0xff terminator) is
// walked with extreme clip values so both clamp branches fire regardless of
// the spryscale/sprtopscreen state (0 at module init): dc_yl clamps to
// mceilingclip[dc_x]+1 = 32768 and dc_yh to mfloorclip[dc_x]-1 = -32769, so
// dc_yl > dc_yh and colfunc is NOT called; dc_texturemid is restored.
test('T8c: R_DrawMaskedColumn clamps dc_yl/dc_yh to the clip values', () => {
  const column = new Uint8Array([0x00, 0x02, 0x00, 0x2a, 0x2b, 0x00, 0xff]);
  const floorScratch = new Int16Array(320); // SCREENWIDTH
  const ceilScratch = new Int16Array(320);
  floorScratch[100] = -32768;
  ceilScratch[100] = 32767;
  S.mfloorclip = floorScratch;
  S.mfloorclipOfs = 0;
  S.mceilingclip = ceilScratch;
  S.mceilingclipOfs = 0;
  S.dc_x = 100;
  S.dc_texturemid = 12345;
  let colfuncCalls = 0;
  S.colfunc = () => {
    colfuncCalls++;
  };
  R_DrawMaskedColumn(column, 0);
  assert.equal(S.dc_yl, 32768, 'dc_yl clamped to mceilingclip[dc_x]+1');
  assert.equal(S.dc_yh, -32769, 'dc_yh clamped to mfloorclip[dc_x]-1');
  assert.equal(colfuncCalls, 0, 'dc_yl > dc_yh, colfunc not called');
  assert.equal(S.dc_texturemid, 12345, 'dc_texturemid restored to basetexturemid');
});

// T8c: R_DrawVisSprite on a real sprite lump does not throw. The vissprite
// points at the first sprite lump (patch 0 = firstspritelump + 0), colormap
// is non-null (not a shadow draw), mobjflags 0 (not a translation draw), one
// column (x1 = x2 = 0), frac 0, scale FRACUNIT. Clips are set so no clamping
// happens; colfunc is a no-op spy and must be reset to basecolfunc at the end.
test('T8c: R_DrawVisSprite on a real MAP01 sprite lump does not throw', () => {
  const vis = new_vissprite_t();
  vis.patch = 0;
  vis.colormap = 1;
  vis.mobjflags = 0;
  vis.x1 = 0;
  vis.x2 = 0;
  vis.startfrac = 0;
  vis.xiscale = 0;
  vis.scale = FRACUNIT;
  vis.texturemid = 0;
  const floorScratch = new Int16Array(320);
  const ceilScratch = new Int16Array(320);
  floorScratch.fill(32767); // never clamp
  ceilScratch.fill(-32768); // never clamp
  S.mfloorclip = floorScratch;
  S.mfloorclipOfs = 0;
  S.mceilingclip = ceilScratch;
  S.mceilingclipOfs = 0;
  const baseSpy = () => {};
  S.colfunc = baseSpy;
  S.basecolfunc = baseSpy;
  S.fuzzcolfunc = baseSpy;
  S.transcolfunc = baseSpy;
  R_DrawVisSprite(vis, 0, 0);
  assert.equal(S.colfunc, S.basecolfunc, 'colfunc reset to basecolfunc');
});

// T8d (M8d): R_AddSprites (called by R_Subsector during the BSP walk) projects
// the display mobjs spawned in M8a into vissprites. Setup copied from
// game/tests/r_bsp.test.mjs (M6h): R_Init + R_ExecuteSetViewSize +
// P_SetupLevel, then the view at the player 1 start. The view state is set up
// with R_SetupFrame + a fake player (the same shape main.js's ?cam=1 camera
// builds), because R_ProjectSprite needs S.viewsin/S.viewcos, which the
// wall-only M6h test does not set.
test('T8d: R_AddSprites projects vissprites during the MAP01 BSP pass', () => {
  R_Init();
  R_ExecuteSetViewSize();
  P_SetupLevel(0, 1, 1, 3);
  P_SpawnDisplayMobjs();

  const p1 = facts.player1Start;
  const x = p1.x << 16;
  const y = p1.y << 16;
  const fakePlayer = {
    mo: {
      x,
      y,
      // C P_SpawnMapThing: mo->angle = ANG45 * (mthing->angle/45)
      angle: (ANG45 * Math.floor(p1.angle / 45)) >>> 0,
    },
    // z = floor + 41*FRACUNIT (the eye height C's P_SetViewHeight uses)
    viewz: R_PointInSubsector(x, y).sector.floorheight + 41 * FRACUNIT,
    extralight: 0,
    fixedcolormap: 0,
  };
  // R_SetupFrame copies the view state into S and increments S.validcount
  // (sectors start at validcount 0, so R_AddSprites does not early-out).
  R_SetupFrame(fakePlayer);

  R_ClearSprites();
  R_ClearClipSegs();
  R_ClearDrawSegs();
  R_ClearPlanes();
  R_RenderBSPNode(numnodes - 1);

  assert.ok(
    getVisspriteP() > 0,
    `getVisspriteP() > 0 after the BSP pass (got ${getVisspriteP()})`
  );
});

// T8f (M8f): R_SortVisSprites orders the vissprites by the C sort key —
// scale, smallest (farthest) first — and R_DrawSprite on the sorted list
// does not throw. NOTE: brief/12-M8-SMALL.md describes the test key as
// "x1 for equal z", but r_things.c lines 806-841 sort by `ds->scale` only
// (strict <, so equal scales keep projection order); the port is faithful to
// the C and the test asserts the actual C key (scale, non-decreasing).
// Setup is the M8d BSP pass (copied from T8d above).
test('T8f: R_SortVisSprites sorts by scale; R_DrawSprite on the sorted list does not throw', () => {
  R_Init();
  R_ExecuteSetViewSize();
  P_SetupLevel(0, 1, 1, 3);
  P_SpawnDisplayMobjs();

  const p1 = facts.player1Start;
  const x = p1.x << 16;
  const y = p1.y << 16;
  const fakePlayer = {
    mo: {
      x,
      y,
      angle: (ANG45 * Math.floor(p1.angle / 45)) >>> 0,
    },
    viewz: R_PointInSubsector(x, y).sector.floorheight + 41 * FRACUNIT,
    extralight: 0,
    fixedcolormap: 0,
  };
  R_SetupFrame(fakePlayer);

  R_ClearSprites();
  R_ClearClipSegs();
  R_ClearDrawSegs();
  R_ClearPlanes();
  R_RenderBSPNode(numnodes - 1);

  assert.ok(getVisspriteP() > 0, `getVisspriteP() > 0 (got ${getVisspriteP()})`);

  R_SortVisSprites();

  // Walk the sorted list from vsprsortedhead.next (C: R_DrawMasked's loop).
  const sorted = [];
  let link = vsprsortedhead.next;
  while (link !== vsprsortedhead) {
    const vs = typeof link === 'number' ? vissprites[link] : link;
    sorted.push(vs);
    link = vs.next;
  }
  assert.equal(sorted.length, getVisspriteP(), 'sorted list holds every vissprite');

  // Non-decreasing scale (the C sort key).
  for (let i = 1; i < sorted.length; i++) {
    assert.ok(
      sorted[i].scale >= sorted[i - 1].scale,
      `scale non-decreasing at ${i}: ${sorted[i].scale} < ${sorted[i - 1].scale}`
    );
  }

  // R_DrawSprite on every sorted vissprite does not throw. colfunc is the
  // real R_DrawColumn wired by R_ExecuteSetViewSize; R_DrawSprite sets
  // S.mfloorclip/S.mceilingclip to its local clip arrays before drawing.
  for (const spr of sorted) {
    R_DrawSprite(spr);
  }
});

// T8g (M8g): R_DrawMasked via a full R_RenderPlayerView on MAP01, plus the
// translation tables. Setup copied from main.js's ?cam=1 camera branch:
// R_Init, R_ExecuteSetViewSize, P_SetupLevel, P_SpawnDisplayMobjs, then the
// fake player at the player 1 start (the same shape T8d/T8f build).
// NOTE: brief/12-M8-SMALL.md asks to "assert translationtables has 34
// entries", but the C table (r_draw.c R_InitTranslationTables) is 3*256 = 768
// bytes (240 distinct values); the test asserts the faithful facts instead.
test('T8g: full R_RenderPlayerView on MAP01 draws; translation tables filled', () => {
  R_Init();
  R_ExecuteSetViewSize();
  P_SetupLevel(0, 1, 1, 3);
  P_SpawnDisplayMobjs();

  const p1 = facts.player1Start;
  const x = p1.x << 16;
  const y = p1.y << 16;
  const fakePlayer = {
    mo: {
      x,
      y,
      // C P_SpawnMapThing: mo->angle = ANG45 * (mthing->angle/45)
      angle: (ANG45 * Math.floor(p1.angle / 45)) >>> 0,
    },
    // z = floor + 41*FRACUNIT (the eye height C's P_SetViewHeight uses)
    viewz: R_PointInSubsector(x, y).sector.floorheight + 41 * FRACUNIT,
    extralight: 0,
    fixedcolormap: 0,
  };

  screens[0].fill(0);
  // Full frame: R_SetupFrame + BSP walk + R_DrawPlanes + R_DrawMasked
  // (sort vissprites, draw them back to front, remaining masked mid textures).
  R_RenderPlayerView(fakePlayer);

  // View area rows 0-167 (viewheight = 200 - SBARHEIGHT 32).
  let nonzero = 0;
  for (let row = 0; row < 168; row++) {
    for (let col = 0; col < 320; col++) {
      if (screens[0][row * 320 + col] !== 0) nonzero++;
    }
  }
  assert.ok(nonzero >= 1000, `view area has >= 1000 non-zero pixels (got ${nonzero})`);

  // Translation tables: 3 x 256 entries; the 16 green colors (0x70-0x7f) map
  // to gray (0x60-0x6f), brown (0x40-0x4f), red (0x20-0x2f); everything else
  // is the identity.
  const tt = getTranslationTables();
  assert.equal(tt.length, 256 * 3, 'translationtables is 3 x 256 entries');
  for (let i = 0; i < 256; i++) {
    if (i >= 0x70 && i <= 0x7f) {
      assert.equal(tt[i], 0x60 + (i & 0xf), `gray ramp at ${i}`);
      assert.equal(tt[i + 256], 0x40 + (i & 0xf), `brown ramp at ${i}`);
      assert.equal(tt[i + 512], 0x20 + (i & 0xf), `red ramp at ${i}`);
    } else {
      assert.equal(tt[i], i, `identity table 1 at ${i}`);
      assert.equal(tt[i + 256], i, `identity table 2 at ${i}`);
      assert.equal(tt[i + 512], i, `identity table 3 at ${i}`);
    }
  }
});