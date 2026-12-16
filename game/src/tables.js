// port of tables.c (hand-written companion to the generated gen/tables.js) and the
// angle constants from doomdata.h / doomdef.h that index those tables.
import { FRACBITS } from './m_fixed.js';

// --- tables.c constants -----------------------------------------------------
// tables.c: #define SLOPERANGE 2048 / #define SLOPEBITS 11 / #define DBITS (FRACBITS-SLOPEBITS)
export const SLOPERANGE = 2048;
export const SLOPEBITS = 11;
export const DBITS = FRACBITS - SLOPEBITS; // 5

// --- doomdata.h angle constants (03-PORTING-RULES §4) -----------------------
export const ANG45 = 0x20000000;
export const ANG90 = 0x40000000;
export const ANG180 = 0x80000000;
export const ANG270 = 0xc0000000;

// --- doomdef.h fine-angle constants (03-PORTING-RULES §4) -------------------
export const FINEANGLES = 8192;
export const FINEMASK = FINEANGLES - 1;
export const ANGLETOFINESHIFT = 19;

// port of tables.c SlopeDiv
// Integer slope num/den scaled into the [0, SLOPERANGE] tantoangle index range.
// C params are `unsigned`; callers (R_PointToAngle) always pass non-negative values.
export function SlopeDiv(num, den) {
  let ans;

  if (den < 512) return SLOPERANGE;

  ans = ((num << 3) / (den >> 8)) | 0; // C integer division truncates toward zero

  return ans <= SLOPERANGE ? ans : SLOPERANGE;
}

// --- doomdef.h misc constants (M10a) -----------------------------------------
export const MAXPLAYERS = 4; // doomdef.h:119
export const MTF_AMBUSH = 8; // doomdef.h:145, mapthing option flag

// doomdef.h skill_t enum (lines 147-153)
export const sk_baby = 0;
export const sk_easy = 1;
export const sk_medium = 2;
export const sk_hard = 3;
export const sk_nightmare = 4;