// port of r_sky.c

import { FRACUNIT } from './m_fixed.js';
import { R_FlatNumForName, R_TextureNumForName } from './r_data.js';

export let skyflatnum = 0;
export let skytexture = 0;
export let skytexturemid = 0;

// port of r_sky.c R_InitSkyMap
// C's R_InitSkyMap only sets skytexturemid; skyflatnum and skytexture are
// assigned in g_game.c G_InitGame (g_game.c is not ported until M10+). The port
// sets them here so every init path (browser camera and the node tests, which
// both call R_Init -> R_InitSkyMap) gets the correct sky flat/texture before the
// first R_DrawPlanes. The WAD is commercial (Doom 2 rules), so G_InitGame picks
// SKY1 (g_game.c: `if (gamemode == commercial) skytexture = R_TextureNumForName
// ("SKY1")`).
export function R_InitSkyMap() {
  skyflatnum = R_FlatNumForName('F_SKY1');
  skytexture = R_TextureNumForName('SKY1');
  skytexturemid = 100 * FRACUNIT;
}

// Setters for g_game.c G_DoLoadLevel / G_InitNew, which assign the r_sky.c sky
// globals (C writes them directly; JS cannot assign imported bindings, so
// g_game.js calls these — the §6 cross-file-write problem, setter variant).
export function setSkyflatnum(v) {
  skyflatnum = v;
}

export function setSkytexture(v) {
  skytexture = v;
}
