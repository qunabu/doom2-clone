// port of r_draw.c
//
// M6c: R_DrawColumn + R_InitBuffer (the column draw path and the view-window
// offset tables). M7: R_DrawSpan. M8g: R_DrawFuzzColumn, R_DrawTranslatedColumn
// and R_InitTranslationTables (the stubs R_ExecuteSetViewSize assigned in M6b).
// C's R_DrawMasked lives in r_things.c, not r_draw.c — its port (and the stub
// it replaces) is in game/src/r_things.js.

import { FRACBITS } from './m_fixed.js';
import { SCREENWIDTH, SCREENHEIGHT, screens } from './i_video.js';
import { colormaps } from './r_data.js';
import { S } from './doomstat.js';
// centery / viewheight are r_main.c globals (extern in r_main.h, written only by
// R_ExecuteSetViewSize) that R_DrawColumn / R_DrawFuzzColumn need. The r_main
// <-> r_draw import cycle is safe: they are only read inside function bodies at
// call time, via the live ESM binding, never at module-evaluation time.
import { centery, viewheight } from './r_main.js';

// r_draw.c constants.
const SBARHEIGHT = 32;

// r_main.c globals written only by R_InitBuffer in this file (§6 -> module-level).
// C: int viewwindowx, viewwindowy.
export let viewwindowx = 0;
export let viewwindowy = 0;

// r_main.c offset tables written only by R_InitBuffer in this file (§6).
// C: int columnofs[MAXWIDTH]; byte* ylookup[MAXHEIGHT]. The port is fixed at
// 320x200, so the arrays are sized SCREENWIDTH/SCREENHEIGHT (R_InitBuffer only
// ever fills width <= SCREENWIDTH and height <= SCREENHEIGHT entries).
// ylookup holds integer offsets into screens[0] instead of byte* (§5).
export const columnofs = new Int32Array(SCREENWIDTH);
export const ylookup = new Int32Array(SCREENHEIGHT);

// port of r_draw.c R_InitBuffer
// Sets up the view window: viewwindowx/viewwindowy position the rendered view
// inside the screen, columnofs[] maps a view column to a screen column, and
// ylookup[] maps a view row to its first pixel offset in screens[0].
export function R_InitBuffer(width, height) {
  let i;

  // handle resize, eg smaller view windows with border and/or status bar
  viewwindowx = ((SCREENWIDTH - width) >> 1) | 0;

  // columnofs, for windows
  for (i = 0; i < width; i++) columnofs[i] = viewwindowx + i;

  // Samw with base row offset. [C typo kept]
  if (width === SCREENWIDTH) viewwindowy = 0;
  else viewwindowy = ((SCREENHEIGHT - SBARHEIGHT - height) >> 1) | 0;

  // Preclaculate all row offsets. [C typo kept]
  // NOTE: C stores byte* ylookup[i] = screens[0] + (i+viewwindowy)*SCREENWIDTH;
  // here ylookup[i] is the integer offset into screens[0] (§5), so the
  // screens[0] base is added back when the pointer is dereferenced.
  for (i = 0; i < height; i++) ylookup[i] = (i + viewwindowy) * SCREENWIDTH;
}

// port of r_draw.c R_DrawColumn
// Draws one vertical column of a wall texture into screens[0], applying the
// lighting/special-effects colormap. All state comes from the dc_* globals.
export function R_DrawColumn() {
  let count;
  let dest;
  let frac;
  let fracstep;

  count = S.dc_yh - S.dc_yl;

  // zero length, or the column does not exceed a pixel
  if (count < 0) return;

  // framebuffer destination address
  // NOTE: C uses byte* dest = ylookup[dc_yl] + columnofs[dc_x]; here ylookup[]
  // and columnofs[] hold integer offsets into screens[0], so dest is an index (§5).
  dest = ylookup[S.dc_yl] + columnofs[S.dc_x];

  // determine scaling, which is the only mapping to be done
  fracstep = S.dc_iscale;
  frac = (S.dc_texturemid + (S.dc_yl - centery) * fracstep) | 0;

  // inner loop that does the actual texture mapping, e.g. a DDA-like scaling
  do {
    // remap color indexes from wall texture column using a lighting/special
    // effects LUT.
    // NOTE §9.4: C reads dc_source[(frac>>FRACBITS)&127]; the &127 is replaced
    // by a positive modulo by the column height so non-128-tall textures do not
    // show "tutti-frutti" artifacts. dc_source is the (Uint8Array, offset) pair
    // (§5), so the texel is dc_source[dc_sourceOfs + row].
    const h = S.dc_sourceHeight;
    const row = (((frac >> FRACBITS) % h) + h) % h;
    const texel = S.dc_source[S.dc_sourceOfs + row];
    screens[0][dest] = colormaps[S.dc_colormapOfs + texel];

    dest += SCREENWIDTH;
    frac = (frac + fracstep) | 0;
  } while (count--);
}

// port of r_draw.c R_DrawSpan
// Draws one horizontal span (a row of floor/ceiling) into screens[0]. All state
// comes from the ds_* globals (S, §6). With DOOM-style view orientation the
// floors/ceilings are horizontal slices at constant z depth, but rotation about
// the world z axis means the flat texture is traversed at an angle, so the inner
// loop steps in texture space u,v (flats are 64x64 tiles, not stored by column).
export function R_DrawSpan() {
  let xfrac;
  let yfrac;
  let dest;
  let count;
  let spot;

  xfrac = S.ds_xfrac;
  yfrac = S.ds_yfrac;

  // framebuffer destination address
  // NOTE: C uses byte* dest = ylookup[ds_y] + columnofs[ds_x1]; ylookup[] and
  // columnofs[] hold integer offsets into screens[0], so dest is an index (§5).
  dest = ylookup[S.ds_y] + columnofs[S.ds_x1];

  // We do not check for zero spans here?
  count = S.ds_x2 - S.ds_x1;

  do {
    // Current texture index in u,v.
    // C: spot = ((yfrac>>(16-6))&(63*64)) + ((xfrac>>16)&63); yfrac/xfrac are
    // int32 fixed_t, >> is an arithmetic shift and & extracts the bits, matching
    // C's two's-complement behaviour for negative (wrapped) fractions.
    spot = ((yfrac >> 10) & (63 * 64)) + ((xfrac >> 16) & 63);

    // Lookup pixel from flat texture tile, re-index using light/colormap.
    // NOTE §5/§10: ds_source is the flat lump (Uint8Array, indexed from 0 by the
    // spot formula); ds_colormap is an integer offset into colormaps.
    screens[0][dest] = colormaps[S.ds_colormapOfs + S.ds_source[spot]];

    // Next step in u,v. fixed_t accumulation wraps at int32 (| 0), as in C.
    dest++;
    xfrac = (xfrac + S.ds_xstep) | 0;
    yfrac = (yfrac + S.ds_ystep) | 0;
  } while (count-- !== 0);
}

// r_draw.c lines 258-277: fuzz table for R_DrawFuzzColumn (spectre/
// invisibility postprocessing). C: #define FUZZTABLE 50, #define FUZZOFF
// (SCREENWIDTH); int fuzzoffset[FUZZTABLE] = {±FUZZOFF, ...}; int fuzzpos = 0.
// fuzzpos is written only by R_DrawFuzzColumn in this file -> module-level (§6).
const FUZZTABLE = 50;
const FUZZOFF = SCREENWIDTH;
const fuzzoffset = new Int32Array([
  FUZZOFF, -FUZZOFF, FUZZOFF, -FUZZOFF, FUZZOFF, FUZZOFF, -FUZZOFF,
  FUZZOFF, FUZZOFF, -FUZZOFF, FUZZOFF, FUZZOFF, FUZZOFF, -FUZZOFF,
  FUZZOFF, FUZZOFF, FUZZOFF, -FUZZOFF, -FUZZOFF, -FUZZOFF, -FUZZOFF,
  FUZZOFF, -FUZZOFF, -FUZZOFF, FUZZOFF, FUZZOFF, FUZZOFF, FUZZOFF, -FUZZOFF,
  FUZZOFF, -FUZZOFF, FUZZOFF, FUZZOFF, -FUZZOFF, -FUZZOFF, FUZZOFF,
  FUZZOFF, -FUZZOFF, -FUZZOFF, -FUZZOFF, -FUZZOFF, FUZZOFF, FUZZOFF,
  FUZZOFF, FUZZOFF, -FUZZOFF, FUZZOFF, FUZZOFF, -FUZZOFF, FUZZOFF,
]);
let fuzzpos = 0;

// port of r_draw.c R_DrawFuzzColumn (lines 285-384).
// Spectre/Invisibility: framebuffer postprocessing that copies pixels from
// adjacent rows and re-indexes them through colormap #6 (a bit brighter than
// average), creating a fuzzy image. The WATCOM VGA blocky-mode code and the
// RANGECHECK block are #ifdef'd out / commented out in the reference and are
// not ported.
export function R_DrawFuzzColumn() {
  let count;
  let dest;
  let frac;
  let fracstep;

  // Adjust borders. Low...
  if (!S.dc_yl) S.dc_yl = 1;

  // .. and high.
  if (S.dc_yh === viewheight - 1) S.dc_yh = viewheight - 2;

  count = S.dc_yh - S.dc_yl;

  // Zero length.
  if (count < 0) return;

  // Does not work with blocky mode.
  // NOTE: C uses byte* dest = ylookup[dc_yl] + columnofs[dc_x]; ylookup[] and
  // columnofs[] hold integer offsets into screens[0], so dest is an index (§5).
  dest = ylookup[S.dc_yl] + columnofs[S.dc_x];

  // Looks familiar.
  fracstep = S.dc_iscale;
  frac = (S.dc_texturemid + (S.dc_yl - centery) * fracstep) | 0;

  // Looks like an attempt at dithering, using the colormap #6 (of 0-31, a bit
  // brighter than average).
  do {
    // Lookup framebuffer, and retrieve a pixel that is either one column left
    // or right of the current one. Add index from colormap to index.
    // C: *dest = colormaps[6*256+dest[fuzzoffset[fuzzpos]]];
    screens[0][dest] = colormaps[6 * 256 + screens[0][dest + fuzzoffset[fuzzpos]]];

    // Clamp table lookup index.
    fuzzpos++;
    if (fuzzpos === FUZZTABLE) fuzzpos = 0;

    dest += SCREENWIDTH;

    frac = (frac + fracstep) | 0;
  } while (count--);
}

// port of r_draw.c R_DrawTranslatedColumn (lines 385-458).
// Used to draw player sprites with the green colorramp mapped to others.
// Could be used with different translation tables, e.g. the lighter colored
// version of the BaronOfHell / the HellKnight, which uses identical sprites,
// kinda brightened up. The WATCOM VGA blocky-mode code and the RANGECHECK
// block are #ifdef'd out / commented out in the reference and are not ported.
export function R_DrawTranslatedColumn() {
  let count;
  let dest;
  let frac;
  let fracstep;

  count = S.dc_yh - S.dc_yl;
  if (count < 0) return;

  // FIXME. As above.
  // NOTE: C uses byte* dest = ylookup[dc_yl] + columnofs[dc_x]; here dest is
  // an integer index into screens[0] (§5).
  dest = ylookup[S.dc_yl] + columnofs[S.dc_x];

  // Looks familiar.
  fracstep = S.dc_iscale;
  frac = (S.dc_texturemid + (S.dc_yl - centery) * fracstep) | 0;

  // Here we do an additional index re-mapping.
  do {
    // Translation tables are used to map certain colorramps to other ones,
    // used with PLAY sprites. Thus the "green" ramp of the player 0 sprite is
    // mapped to gray, red, black/indigo.
    // C: *dest = dc_colormap[dc_translation[dc_source[frac>>FRACBITS]]];
    // dc_colormap is an offset into colormaps, dc_translation an offset into
    // translationtables (base 0, §5), dc_source the (Uint8Array, offset) pair.
    // NOTE: the reference reads dc_source[frac>>FRACBITS] with no &127 mask —
    // ported exactly as written.
    const texel = S.dc_source[S.dc_sourceOfs + (frac >> FRACBITS)];
    screens[0][dest] = colormaps[S.dc_colormapOfs + translationtables[S.dc_translation + texel]];

    dest += SCREENWIDTH;

    frac = (frac + fracstep) | 0;
  } while (count--);
}

// TODO (high-detail path, detailLevel != 0): port of r_draw.c R_DrawColumnLow
export function R_DrawColumnLow() {}

// TODO (high-detail path, detailLevel != 0): port of r_draw.c R_DrawSpanLow
export function R_DrawSpanLow() {}

// NOTE: C's R_DrawMasked lives in r_things.c, not r_draw.c. The stub that sat
// here was replaced in M8g by the port in game/src/r_things.js (r_main.js now
// imports R_DrawMasked from there).

// M8c: r_draw.c line 383 `byte* translationtables`. In JS this is a flat
// Uint8Array holding the three 256-byte tables C keeps at offsets 0/256/512
// (the C 255-byte front padding and 256-byte alignment trick are no-ops in JS,
// so the base offset is 0 and S.dc_translation is an offset into this buffer).
// Empty until R_InitTranslationTables (M8g) fills it; written only by this
// file -> module-level let with a read-only getter (§6).
let translationtables = new Uint8Array(0);
export function getTranslationTables() {
  return translationtables;
}

// port of r_draw.c R_InitTranslationTables (lines 459-483).
// Creates the translation tables to map the green color ramp to gray, brown,
// red. Assumes a given structure of the PLAYPAL. Could be read from a lump
// instead.
// NOTE (§5): C does translationtables = Z_Malloc(256*3+255, PU_STATIC, 0) and
// then aligns the pointer up to a 256-byte boundary, so the three tables sit
// at offsets 0/256/512 from the aligned base. In JS the buffer base offset is
// 0 (the padding/alignment trick is a no-op), so S.dc_translation is an offset
// into this flat 768-byte buffer.
export function R_InitTranslationTables() {
  translationtables = new Uint8Array(256 * 3);

  // translate just the 16 green colors
  for (let i = 0; i < 256; i++) {
    if (i >= 0x70 && i <= 0x7f) {
      // map green ramp to gray, brown, red
      translationtables[i] = 0x60 + (i & 0xf);
      translationtables[i + 256] = 0x40 + (i & 0xf);
      translationtables[i + 512] = 0x20 + (i & 0xf);
    } else {
      // Keep all other colors as is.
      translationtables[i] = translationtables[i + 256] = translationtables[i + 512] = i;
    }
  }
}

// port of r_draw.c R_VideoErase (817-828)
// LFB copy: copy `count` bytes from screens[1] (BG) to screens[0] (FG) at
// offset `ofs`. C: memcpy(screens[0]+ofs, screens[1]+ofs, count). Needed by
// HUlib_eraseTextLine (hu_lib.c, M12h).
export function R_VideoErase(ofs, count) {
  screens[0].set(screens[1].subarray(ofs, ofs + count), ofs);
}