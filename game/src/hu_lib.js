// port of hu_lib.c (the heads-up text and input code).
// M12h ports lines 1-41 (header), HUlib_init (42-44), HUlib_clearTextLine
// (46-51), HUlib_initTextLine (53-66), HUlib_addCharToTextLine (68-84),
// HUlib_delCharFromTextLine (86-97), HUlib_drawTextLine (99-139),
// HUlib_eraseTextLine (143-174), HUlib_initSText (176-198),
// HUlib_addLineToSText (200-214), HUlib_addMessageToSText (216-229),
// HUlib_drawSText (231-252) and HUlib_eraseSText (254-267).
//
// TODO: chat — the IText code (hu_lib.c 269-353: HUlib_initIText,
// HUlib_addKeyToIText, HUlib_drawIText) is chat input; skipped for M12.
//
// Text line representation: hu_textline_t is a plain JS object (the C struct).
// C `char l[HU_MAXLINELENGTH+1]` becomes an array of single-character strings
// `l` plus an explicit `len` (JS arrays need no null terminator); C
// `patch_t** f` is an array of patch Uint8Arrays; C `boolean* on` becomes a
// getter function `on: () => boolean` (the st_lib.js M12a convention).

import { SCREENWIDTH } from './i_video.js';
import { V_DrawPatchDirect } from './v_video.js';
import { R_VideoErase, viewwindowx, viewwindowy } from './r_draw.js';
import { viewwidth, viewheight } from './r_main.js';
import { automapactive } from './g_game.js';

// hu_lib.h: HU_MAXLINELENGTH 80
export const HU_MAXLINELENGTH = 80;

const FG = 0; // C: screens[0] — visible screen

// SHORT(p->width) / SHORT(p->height): int16 at byte 0 / 2, little-endian
// (same read as st_lib.js / v_video.js patchHeader).
function patchShort(patchBytes, ofs) {
  const dv = new DataView(patchBytes.buffer, patchBytes.byteOffset, patchBytes.byteLength);
  return dv.getInt16(ofs, true);
}

// C: toupper(l->l[i]) — uppercase ASCII letters only (ctype.h toupper).
function toupper(ch) {
  return ch >= 'a' && ch <= 'z' ? ch.toUpperCase() : ch;
}

// port of hu_lib.c HUlib_init (42-44)
export function HUlib_init() {
}

// port of hu_lib.c HUlib_clearTextLine (46-51)
// C: t->len = 0; t->l[0] = 0; t->needsupdate = true;
// JS: the char array needs no null terminator, so clearing truncates it.
// C `needsupdate = true` is int 1 (the field is used as a countdown below).
export function HUlib_clearTextLine(t) {
  t.len = 0;
  if (!t.l) t.l = []; // C struct is zero-initialized; JS objects need the array
  t.l.length = 0;
  t.needsupdate = 1;
}

// port of hu_lib.c HUlib_initTextLine (53-66)
export function HUlib_initTextLine(t, x, y, f, sc) {
  t.x = x;
  t.y = y;
  t.f = f;
  t.sc = sc;
  HUlib_clearTextLine(t);
}

// port of hu_lib.c HUlib_addCharToTextLine (68-84)
// C also writes the null terminator t->l[t->len] = 0; JS arrays need none.
export function HUlib_addCharToTextLine(t, ch) {
  if (t.len === HU_MAXLINELENGTH) return false;
  t.l[t.len++] = ch;
  t.needsupdate = 4;
  return true;
}

// port of hu_lib.c HUlib_delCharFromTextLine (86-97)
export function HUlib_delCharFromTextLine(t) {
  if (!t.len) return false;
  t.len--;
  t.l.length = t.len; // C: t->l[--t.len] = 0 (null terminator)
  t.needsupdate = 4;
  return true;
}

// port of hu_lib.c HUlib_drawTextLine (99-139)
export function HUlib_drawTextLine(l, drawcursor) {
  let w;
  let x;

  // draw the new stuff
  x = l.x;
  for (let i = 0; i < l.len; i++) {
    const c = toupper(l.l[i]);
    const code = c.charCodeAt(0);
    if (code !== 32 /* ' ' */ && code >= l.sc && code <= 95 /* '_' */) {
      w = patchShort(l.f[code - l.sc], 0);
      if (x + w > SCREENWIDTH) break;
      V_DrawPatchDirect(x, l.y, FG, l.f[code - l.sc]);
      x += w;
    } else {
      x += 4;
      if (x >= SCREENWIDTH) break;
    }
  }

  // draw the cursor if requested
  if (drawcursor && x + patchShort(l.f[95 - l.sc], 0) <= SCREENWIDTH) {
    V_DrawPatchDirect(x, l.y, FG, l.f[95 - l.sc]);
  }
}

// C: static boolean lastautomapactive — assigned but never read in 1.10;
// kept for parity.
let lastautomapactive = true;

// port of hu_lib.c HUlib_eraseTextLine (143-174)
// sorta called by HU_Erase and just better darn get things straight
export function HUlib_eraseTextLine(l) {
  let lh;
  let y;
  let yoffset;

  // Only erases when NOT in automap and the screen is reduced,
  // and the text must either need updating or refreshing
  // (because of a recent change back from the automap)

  if (!automapactive && viewwindowx && l.needsupdate) {
    lh = patchShort(l.f[0], 2) + 1;
    for (y = l.y, yoffset = y * SCREENWIDTH; y < l.y + lh; y++, yoffset += SCREENWIDTH) {
      if (y < viewwindowy || y >= viewwindowy + viewheight) {
        R_VideoErase(yoffset, SCREENWIDTH); // erase entire line
      } else {
        R_VideoErase(yoffset, viewwindowx); // erase left border
        R_VideoErase(yoffset + viewwindowx + viewwidth, viewwindowx);
        // erase right border
      }
    }
  }

  lastautomapactive = automapactive;
  if (l.needsupdate) l.needsupdate--;
}

// port of hu_lib.c HUlib_initSText (176-198)
// C `boolean* on` becomes a getter function `on: () => boolean`.
export function HUlib_initSText(s, x, y, h, font, startchar, on) {
  s.h = h;
  s.on = on;
  s.laston = true;
  s.cl = 0;
  s.l = [];
  for (let i = 0; i < h; i++) {
    const t = { l: [] };
    HUlib_initTextLine(t, x, y - i * (patchShort(font[0], 2) + 1), font, startchar);
    s.l.push(t);
  }
}

// port of hu_lib.c HUlib_addLineToSText (200-214)
export function HUlib_addLineToSText(s) {
  // add a clear line
  if (++s.cl === s.h) s.cl = 0;
  HUlib_clearTextLine(s.l[s.cl]);

  // everything needs updating
  for (let i = 0; i < s.h; i++) s.l[i].needsupdate = 4;
}

// port of hu_lib.c HUlib_addMessageToSText (216-229)
// C takes char* prefix/msg; JS takes strings (a null/empty prefix is skipped).
export function HUlib_addMessageToSText(s, prefix, msg) {
  HUlib_addLineToSText(s);
  if (prefix) {
    for (let i = 0; i < prefix.length; i++) {
      HUlib_addCharToTextLine(s.l[s.cl], prefix[i]);
    }
  }
  for (let i = 0; i < msg.length; i++) {
    HUlib_addCharToTextLine(s.l[s.cl], msg[i]);
  }
}

// port of hu_lib.c HUlib_drawSText (231-252)
export function HUlib_drawSText(s) {
  if (!s.on()) return; // if not on, don't draw

  // draw everything
  for (let i = 0; i < s.h; i++) {
    let idx = s.cl - i;
    if (idx < 0) idx += s.h; // handle queue of lines

    const l = s.l[idx];

    // need a decision made here on whether to skip the draw
    HUlib_drawTextLine(l, false); // no cursor, please
  }
}

// port of hu_lib.c HUlib_eraseSText (254-267)
export function HUlib_eraseSText(s) {
  for (let i = 0; i < s.h; i++) {
    if (s.laston && !s.on()) s.l[i].needsupdate = 4;
    HUlib_eraseTextLine(s.l[i]);
  }
  s.laston = s.on();
}