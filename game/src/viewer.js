// Debug asset viewer (not part of the game). Renders one WAD asset to the
// framebuffer: ?tex=NAME, ?flat=NAME, or ?sprite=LUMPNAME (e.g. TROOA1).
// Only writes palette indices into screens[0] / uses V_DrawPatch, so it stays
// clear of the forbidden canvas drawing APIs (00-BRIEF rule TR).

import { W_InitFile, W_CacheLumpName, W_CacheLumpNum, W_CheckNumForName } from './w_wad.js';
import { I_InitGraphics, I_SetPalette, I_FinishUpdate, SCREENWIDTH, SCREENHEIGHT, screens } from './i_video.js';
import { V_DrawPatch } from './v_video.js';
import {
  R_InitData,
  R_TextureNumForName,
  R_FlatNumForName,
  textures,
  texturepixels,
  firstflat,
} from './r_data.js';

const WAD_URLS = ['../wad/DOOM2.WAD', '../wad/doom2.wad', '../wad/freedoom2.wad'];

function caption(text) {
  const el = document.getElementById('caption');
  if (el) el.textContent = text;
}

function fail(message) {
  const el = document.getElementById('error');
  el.textContent = message;
  el.hidden = false;
  caption('');
}

async function loadWad() {
  for (const url of WAD_URLS) {
    let response;
    try {
      response = await fetch(url);
    } catch {
      continue;
    }
    if (response.status !== 200) continue;
    W_InitFile(await response.arrayBuffer());
    return true;
  }
  return false;
}

function drawTexture(name) {
  const texnum = R_TextureNumForName(name);
  const tex = textures[texnum];
  const pixels = texturepixels[texnum];
  const ox = Math.max(0, (SCREENWIDTH - tex.width) >> 1);
  const oy = Math.max(0, (SCREENHEIGHT - tex.height) >> 1);
  for (let x = 0; x < tex.width; x++) {
    const sx = ox + x;
    if (sx < 0 || sx >= SCREENWIDTH) continue;
    for (let y = 0; y < tex.height; y++) {
      const sy = oy + y;
      if (sy < 0 || sy >= SCREENHEIGHT) continue;
      screens[0][sy * SCREENWIDTH + sx] = pixels[x * tex.height + y];
    }
  }
  caption(`texture ${name}  ${tex.width}x${tex.height}  (#${texnum})`);
}

function drawFlat(name) {
  const flatnum = R_FlatNumForName(name);
  const flat = W_CacheLumpNum(firstflat + flatnum);
  for (let y = 0; y < SCREENHEIGHT; y++) {
    for (let x = 0; x < SCREENWIDTH; x++) {
      screens[0][y * SCREENWIDTH + x] = flat[(y & 63) * 64 + (x & 63)];
    }
  }
  caption(`flat ${name}  64x64 tiled  (#${flatnum})`);
}

function drawSprite(lumpName) {
  if (W_CheckNumForName(lumpName) === -1) throw new Error(`sprite lump ${lumpName} not found`);
  const lump = W_CacheLumpName(lumpName);
  const dv = new DataView(lump.buffer, lump.byteOffset, lump.byteLength);
  const w = dv.getInt16(0, true);
  const h = dv.getInt16(2, true);
  V_DrawPatch((SCREENWIDTH - w) >> 1, (SCREENHEIGHT - h) >> 1, 0, lump);
  caption(`sprite ${lumpName}  ${w}x${h}`);
}

async function main() {
  if (!(await loadWad())) {
    fail('No WAD found. Put DOOM2.WAD or freedoom2.wad into doom2-clone/wad/');
    return;
  }
  I_InitGraphics();
  I_SetPalette(W_CacheLumpName('PLAYPAL').subarray(0, 768));
  R_InitData();
  screens[0].fill(0);

  const params = new URLSearchParams(location.search);
  const tex = params.get('tex');
  const flat = params.get('flat');
  const sprite = params.get('sprite');

  try {
    if (tex) drawTexture(tex);
    else if (flat) drawFlat(flat);
    else if (sprite) drawSprite(sprite);
    else caption('usage: viewer.html?tex=NAME | ?flat=NAME | ?sprite=LUMPNAME');
  } catch (err) {
    fail(String(err && err.message ? err.message : err));
    return;
  }
  I_FinishUpdate();
}

main();
