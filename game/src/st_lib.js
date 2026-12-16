// port of st_lib.c (the status bar widget library).
// M12a ports lines 1-57 (header), STlib_init (58-61), STlib_initNum (65-82),
// STlib_drawNum (90-148) and STlib_updateNum (152-158).
// M12b ports STlib_initPercent (162-174), STlib_updatePercent (179-188),
// STlib_initMultIcon (192-207), STlib_updateMultIcon (211-240),
// STlib_initBinIcon (244-259) and STlib_updateBinIcon (263-292).
//
// Widget representation: a widget is a plain JS object (the C struct). The C
// pointer fields `int* num` / `boolean* on` become getter functions
// `num: () => value` / `on: () => boolean` — this convention is used by every
// widget function from M12a on.
//
// Screen buffers: C uses screens[3] as the status bar background (BG) and
// screens[0] as the visible screen (FG); this port uses screens[1] (BG) and
// screens[0] (FG) per the M12 fact list (i_video.js only has two screens).
//
// The C header's `extern boolean automapactive` (AM_map.c) is not used by the
// M12a functions; S.automapactive arrives with a later task.

import { W_CacheLumpName } from './w_wad.js';
import { V_DrawPatch, V_CopyRect } from './v_video.js';

// st_stuff.h: with S.screenblocks = 10 the view is 168 rows tall, so the
// status bar covers y 168..199 (ST_Y = 168, ST_HEIGHT = 32). Defined here
// because st_lib.c gets ST_Y from st_stuff.h; st_stuff.js (M12c) imports it.
export const ST_Y = 168;

const BG = 1; // C: screens[3] — status bar background
const FG = 0; // C: screens[0] — visible screen

// C: patch_t* sttminus — "Hack display negative frags. Loads and store the
// stminus lump." (STTMINUS)
export let sttminus = null;

// SHORT(p->width) / SHORT(p->height): int16 at byte 0 / 2, little-endian
// (same read as v_video.js patchHeader).
function patchShort(patchBytes, ofs) {
  const dv = new DataView(patchBytes.buffer, patchBytes.byteOffset, patchBytes.byteLength);
  return dv.getInt16(ofs, true);
}

// port of st_lib.c STlib_init (58-61)
export function STlib_init() {
  sttminus = W_CacheLumpName('STTMINUS');
}

// port of st_lib.c STlib_initNum (65-82)
// C: patch_t** pl is an array of digit patches (STTNUM0..STTNUM9); num/on are
// getter functions (see the header note).
export function STlib_initNum(n, x, y, pl, num, on, width) {
  n.x = x;
  n.y = y;
  n.oldnum = 0;
  n.width = width;
  n.num = num;
  n.on = on;
  n.p = pl;
}

// port of st_lib.c STlib_drawNum (90-148)
// A fairly efficient way to draw a number based on differences from the old
// number. The C `refresh` argument is unused in 1.10; kept for parity.
export function STlib_drawNum(n, refresh) {
  let numdigits = n.width;
  let num = n.num();

  const w = patchShort(n.p[0], 0); // SHORT(n->p[0]->width)
  const h = patchShort(n.p[0], 2); // SHORT(n->p[0]->height)
  let x = n.x;

  n.oldnum = num;

  const neg = num < 0;

  if (neg) {
    if (numdigits === 2 && num < -9) num = -9;
    else if (numdigits === 3 && num < -99) num = -99;

    num = -num;
  }

  // clear the area
  x = n.x - numdigits * w;

  if (n.y - ST_Y < 0) throw new Error('drawNum: n->y - ST_Y < 0'); // C: I_Error

  V_CopyRect(x, n.y - ST_Y, BG, w * numdigits, h, n.x, n.y, FG);

  // if non-number, do not draw it
  if (num === 1994) return;

  x = n.x;

  // in the special case of 0, you draw 0
  if (!num) V_DrawPatch(x - w, n.y, FG, n.p[0]);

  // draw the new number
  while (num && numdigits-- > 0) {
    x -= w;
    V_DrawPatch(x, n.y, FG, n.p[num % 10]);
    num = (num / 10) | 0;
  }

  // draw a minus sign if necessary
  if (neg) V_DrawPatch(x - 8, n.y, FG, sttminus);
}

// port of st_lib.c STlib_updateNum (152-158)
export function STlib_updateNum(n, refresh) {
  if (n.on()) STlib_drawNum(n, refresh);
}

// port of st_lib.c STlib_initPercent (162-174)
// C: patch_t** pl is digit patches (STTNUM0-9); num/on are getter functions
// (see the header note). `percent` is the "%" patch (STTPRCNT). C embeds an
// st_num_t as p->n; in JS the sub-object is created here.
export function STlib_initPercent(p, x, y, pl, num, on, percent) {
  p.n = p.n || {}; // C: embedded st_num_t n
  STlib_initNum(p.n, x, y, pl, num, on, 3);
  p.p = percent;
}

// port of st_lib.c STlib_updatePercent (179-188)
export function STlib_updatePercent(per, refresh) {
  if (refresh && per.n.on()) V_DrawPatch(per.n.x, per.n.y, FG, per.p);

  STlib_updateNum(per.n, refresh);
}

// port of st_lib.c STlib_initMultIcon (192-207)
// C: patch_t** il is the icon array (e.g. keycards STKEYS0-5); inum/on are
// getter functions.
export function STlib_initMultIcon(i, x, y, il, inum, on) {
  i.x = x;
  i.y = y;
  i.oldinum = -1;
  i.inum = inum;
  i.on = on;
  i.p = il;
}

// port of st_lib.c STlib_updateMultIcon (211-240)
export function STlib_updateMultIcon(mi, refresh) {
  if (mi.on() && (mi.oldinum !== mi.inum() || refresh) && mi.inum() !== -1) {
    if (mi.oldinum !== -1) {
      // clear the old icon's box by copying the background over it
      const old = mi.p[mi.oldinum];
      const x = mi.x - patchShort(old, 4); // SHORT(p->leftoffset)
      const y = mi.y - patchShort(old, 6); // SHORT(p->topoffset)
      const w = patchShort(old, 0); // SHORT(p->width)
      const h = patchShort(old, 2); // SHORT(p->height)

      if (y - ST_Y < 0) throw new Error('updateMultIcon: y - ST_Y < 0'); // C: I_Error

      V_CopyRect(x, y - ST_Y, BG, w, h, x, y, FG);
    }
    V_DrawPatch(mi.x, mi.y, FG, mi.p[mi.inum()]);
    mi.oldinum = mi.inum();
  }
}

// port of st_lib.c STlib_initBinIcon (244-259)
// C: patch_t* i is a single on/off patch; val/on are getter functions.
export function STlib_initBinIcon(b, x, y, i, val, on) {
  b.x = x;
  b.y = y;
  b.oldval = 0;
  b.val = val;
  b.on = on;
  b.p = i;
}

// port of st_lib.c STlib_updateBinIcon (263-292)
export function STlib_updateBinIcon(bi, refresh) {
  if (bi.on() && (bi.oldval !== bi.val() || refresh)) {
    const x = bi.x - patchShort(bi.p, 4); // SHORT(p->leftoffset)
    const y = bi.y - patchShort(bi.p, 6); // SHORT(p->topoffset)
    const w = patchShort(bi.p, 0); // SHORT(p->width)
    const h = patchShort(bi.p, 2); // SHORT(p->height)

    if (y - ST_Y < 0) throw new Error('updateBinIcon: y - ST_Y < 0'); // C: I_Error

    if (bi.val()) V_DrawPatch(bi.x, bi.y, FG, bi.p);
    else V_CopyRect(x, y - ST_Y, BG, w, h, x, y, FG);

    bi.oldval = bi.val();
  }
}