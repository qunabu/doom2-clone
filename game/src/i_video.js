// Owns the canvas. Converts framebuffer indices through the current palette.
// Verbatim from 03-PORTING-RULES section 7 (replaces i_video.c / i_main.c).
export const SCREENWIDTH = 320, SCREENHEIGHT = 200;
export const screens = [new Uint8Array(320 * 200), new Uint8Array(320 * 200)]; // screens[0] = visible, screens[1] = status bar background
let ctx, img, img32, pal32 = new Uint32Array(256);
export function I_InitGraphics() {
  const canvas = document.getElementById('screen');
  ctx = canvas.getContext('2d', { alpha: false });
  img = ctx.createImageData(320, 200);
  img32 = new Uint32Array(img.data.buffer);
}
// palette: Uint8Array(768) slice of PLAYPAL (one of 14 palettes)
export function I_SetPalette(palette) {
  for (let i = 0; i < 256; i++) {
    const r = palette[i * 3], g = palette[i * 3 + 1], b = palette[i * 3 + 2];
    pal32[i] = (255 << 24) | (b << 16) | (g << 8) | r; // little-endian RGBA
  }
}
export function I_FinishUpdate() {
  const src = screens[0];
  for (let i = 0; i < 64000; i++) img32[i] = pal32[src[i]];
  ctx.putImageData(img, 0, 0);
}
