// port of v_video.c
// NOTE: browser port. A patch is passed as a Uint8Array view into the WAD
// (patchBytes). V_DrawPatch / V_DrawPatchFlipped clip to the 320x200 screen per
// 01-PLAN M3.2 (the C version only range-checks under RANGECHECK and otherwise
// writes off-screen); only pixels covered by a post are written. dirtybox /
// V_MarkRect are not ported: I_FinishUpdate redraws the whole screen each frame.

import { SCREENWIDTH, SCREENHEIGHT, screens } from './i_video.js';

// Reads the patch header (width, height, leftoffset, topoffset) and returns a
// DataView over the lump for the columnofs[] lookups. Picture format:
// 0 int16 width, 2 int16 height, 4 int16 leftoffset, 6 int16 topoffset,
// 8 int32 columnofs[width].
// exported for M16f: wi_stuff.js needs SHORT(patch->width)/height for
// centering math (WI_drawLF / WI_drawEL / WI_drawNum / WI_drawTime).
export function patchHeader(patchBytes) {
  const dv = new DataView(patchBytes.buffer, patchBytes.byteOffset, patchBytes.byteLength);
  return {
    dv,
    width: dv.getInt16(0, true),
    height: dv.getInt16(2, true),
    leftoffset: dv.getInt16(4, true),
    topoffset: dv.getInt16(6, true),
  };
}

// port of v_video.c V_DrawPatch
export function V_DrawPatch(x, y, scrn, patchBytes) {
  const { dv, width, leftoffset, topoffset } = patchHeader(patchBytes);
  x -= leftoffset;
  y -= topoffset;
  const screen = screens[scrn];
  for (let col = 0; col < width; col++) {
    const sx = x + col;
    if (sx < 0 || sx >= SCREENWIDTH) continue; // clip columns off the left/right edge
    let p = dv.getInt32(8 + col * 4, true); // columnofs[col]
    // step through the posts in the column
    while (patchBytes[p] !== 0xff) {
      const topdelta = patchBytes[p];
      const length = patchBytes[p + 1];
      const sourceOfs = p + 3;
      for (let row = 0; row < length; row++) {
        const sy = y + topdelta + row;
        if (sy >= 0 && sy < SCREENHEIGHT) {
          screen[sy * SCREENWIDTH + sx] = patchBytes[sourceOfs + row];
        }
      }
      p += length + 4; // next post: 3 header bytes + length pixels + 1 trailing byte
    }
  }
}

// port of v_video.c V_DrawPatchFlipped (horizontal mirror, e.g. face)
export function V_DrawPatchFlipped(x, y, scrn, patchBytes) {
  const { dv, width, leftoffset, topoffset } = patchHeader(patchBytes);
  x -= leftoffset;
  y -= topoffset;
  const screen = screens[scrn];
  for (let col = 0; col < width; col++) {
    const sx = x + col;
    if (sx < 0 || sx >= SCREENWIDTH) continue;
    let p = dv.getInt32(8 + (width - 1 - col) * 4, true); // columnofs[w-1-col]
    while (patchBytes[p] !== 0xff) {
      const topdelta = patchBytes[p];
      const length = patchBytes[p + 1];
      const sourceOfs = p + 3;
      for (let row = 0; row < length; row++) {
        const sy = y + topdelta + row;
        if (sy >= 0 && sy < SCREENHEIGHT) {
          screen[sy * SCREENWIDTH + sx] = patchBytes[sourceOfs + row];
        }
      }
      p += length + 4;
    }
  }
}

// port of v_video.c V_DrawPatchDirect (on the PC this just calls V_DrawPatch)
export function V_DrawPatchDirect(x, y, scrn, patchBytes) {
  V_DrawPatch(x, y, scrn, patchBytes);
}

// port of v_video.c V_CopyRect
export function V_CopyRect(srcx, srcy, srcscrn, width, height, destx, desty, destscrn) {
  const src = screens[srcscrn];
  const dest = screens[destscrn];
  const row = new Uint8Array(width);
  for (let h = 0; h < height; h++) {
    const srcOfs = srcx + (srcy + h) * SCREENWIDTH;
    const destOfs = destx + (desty + h) * SCREENWIDTH;
    row.set(src.subarray(srcOfs, srcOfs + width));
    dest.set(row, destOfs);
  }
}
