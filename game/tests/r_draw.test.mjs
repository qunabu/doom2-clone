// Verifies the M6c column draw path (T6c): R_InitBuffer builds the view-window
// offset tables, and R_DrawColumn writes one texture column into screens[0] with
// the lighting colormap applied. The expected pixel for each row is computed
// straight from the texture composite + COLORMAP (colormaps[dc_colormapOfs +
// texel]) and compared against the framebuffer, so a wrong column/row offset, a
// missing colormap, or a no-op draw all fail the test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { W_InitFile } from '../src/w_wad.js';
import {
  R_InitData,
  R_GetColumn,
  numtextures,
  textures,
  texturepixels,
  colormaps,
} from '../src/r_data.js';
import { R_SetViewSize, R_ExecuteSetViewSize, centery } from '../src/r_main.js';
import {
  R_DrawColumn,
  R_InitBuffer,
  viewwindowx,
  viewwindowy,
  columnofs,
  ylookup,
} from '../src/r_draw.js';
import { SCREENWIDTH, screens } from '../src/i_video.js';
import { S } from '../src/doomstat.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const wadPath = ['wad/DOOM2.WAD', 'wad/doom2.wad', 'wad/freedoom2.wad']
  .map((p) => path.join(root, p))
  .find((p) => existsSync(p));

test('T6c: R_InitBuffer + R_DrawColumn write colormap[texel] into the framebuffer', () => {
  assert.ok(wadPath, 'no WAD found in wad/');
  const buf = readFileSync(wadPath);
  const arrayBuffer = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  W_InitFile(arrayBuffer);
  R_InitData();

  // screenblocks 10, detailLevel 0 -> viewwidth 320, viewheight 168, centery 84.
  // R_ExecuteSetViewSize calls R_InitBuffer(320, 168) for us.
  R_SetViewSize(10, 0);
  R_ExecuteSetViewSize();

  // --- R_InitBuffer tables (full-width window: viewwindowx = viewwindowy = 0) ---
  assert.equal(viewwindowx, 0, 'viewwindowx');
  assert.equal(viewwindowy, 0, 'viewwindowy (width == SCREENWIDTH)');
  assert.equal(columnofs[0], 0, 'columnofs[0]');
  assert.equal(columnofs[100], 100, 'columnofs[100]');
  assert.equal(columnofs[SCREENWIDTH - 1], SCREENWIDTH - 1, 'columnofs[319]');
  assert.equal(ylookup[0], 0, 'ylookup[0]');
  assert.equal(ylookup[centery], centery * SCREENWIDTH, 'ylookup[centery]');
  assert.equal(ylookup[167], 167 * SCREENWIDTH, 'ylookup[167] (viewheight-1)');

  // --- pick a known texture: first one wide/tall enough for a 21px column ---
  let tex = -1;
  for (let i = 0; i < numtextures; i++) {
    if (textures[i].width >= 2 && textures[i].height >= 21) {
      tex = i;
      break;
    }
  }
  assert.ok(tex >= 0, 'need a texture with width>=2 and height>=21');
  const h = textures[tex].height;

  // Draw column 1 of the texture. R_GetColumn(tex, 1) = 1*h is the offset of that
  // column inside the column-major composite, so dc_sourceOfs must be honoured.
  const col = 1;
  const ofs = R_GetColumn(tex, col);
  assert.equal(ofs, h, 'R_GetColumn(tex,1) offset');

  // dc_* state exactly as r_segs.c would set it up for one segment column.
  // dc_iscale = FRACUNIT and dc_texturemid = centery<<16 make frac>>FRACBITS ==
  // the screen row r, so the texel row is r % h (== r here since h >= 21).
  const dc_x = 100;
  const dc_yl = 0;
  const dc_yh = 20;
  S.dc_source = texturepixels[tex];
  S.dc_sourceOfs = ofs;
  S.dc_sourceHeight = h;
  S.dc_colormapOfs = 256; // light level 1
  S.dc_x = dc_x;
  S.dc_yl = dc_yl;
  S.dc_yh = dc_yh;
  S.dc_iscale = 1 << 16;
  S.dc_texturemid = centery << 16;

  // Expected pixel per row, read directly from the texture + COLORMAP.
  const expected = [];
  for (let r = dc_yl; r <= dc_yh; r++) {
    const texel = texturepixels[tex][ofs + (r % h)];
    expected.push(colormaps[S.dc_colormapOfs + texel]);
  }
  // Guard against a vacuous pass: the expected pixels must differ from the
  // 0xff sentinel we pre-fill the framebuffer with.
  assert.ok(expected.some((e) => e !== 0xff), 'test would be vacuous (all expected == 0xff)');

  // Pre-fill with a sentinel so a no-op R_DrawColumn cannot pass, then draw.
  screens[0].fill(0xff);
  R_DrawColumn();

  // The column lands at screen x = columnofs[dc_x] = 100, row r at ylookup[r].
  for (let r = dc_yl; r <= dc_yh; r++) {
    const idx = ylookup[r] + columnofs[dc_x];
    assert.equal(screens[0][idx], expected[r - dc_yl], `row ${r} pixel`);
  }

  // Sanity: pixels just outside the drawn column were not touched.
  assert.equal(screens[0][ylookup[dc_yl] + columnofs[dc_x] - 1], 0xff, 'left neighbour untouched');
  assert.equal(screens[0][ylookup[dc_yh + 1] + columnofs[dc_x]], 0xff, 'row below untouched');
});