# 03 — Porting rules: C (linuxdoom-1.10) -> JavaScript

The C source is in `references/DOOM/linuxdoom-1.10/`. Port file by file. These rules decide every translation question. If a case is not listed, keep the C behaviour and write a comment `// NOTE: <what you did>`.

## 1. File mapping

One JS module per C file, same base name, in `game/src/`. Examples:
`r_main.c -> src/r_main.js`, `p_map.c -> src/p_map.js`, `info.c -> src/gen/info.js` (generated, M2).

Files you port (all of them, in the milestone where `01-PLAN.md` names them):
`doomdef, doomstat, d_items, d_main (partial), dstrings, f_wipe (optional), g_game (partial), hu_lib, hu_stuff, info (generated), m_fixed, m_random, m_menu (partial), m_misc (partial), m_swap (not needed), p_ceilng, p_doors, p_enemy, p_floor, p_inter, p_lights, p_map, p_maputl, p_mobj, p_plats, p_pspr, p_setup, p_sight, p_spec, p_switch, p_telept, p_tick, p_user, r_bsp, r_data, r_draw, r_main, r_plane, r_segs, r_sky, r_things, s_sound, sounds, st_lib, st_stuff, tables (generated), v_video, w_wad, wi_stuff`.

Files you do NOT port: `am_map, d_net, i_net, i_main, i_system, i_video, i_sound, p_saveg, z_zone, m_argv, m_bbox (inline it), m_cheat (optional), f_finale`.
The `i_*` files are replaced by the platform layer in section 7.

## 2. Numbers

| C | JS |
|---|---|
| `int`, `fixed_t` | JS number kept in int32 range: end every arithmetic expression that can overflow with `| 0` |
| `unsigned`, `angle_t` | JS number in uint32 range: end with `>>> 0` |
| `short` | `(x << 16) >> 16` when C truncates to short |
| `byte` | `x & 0xFF` |
| `a >> n` on signed | `a >> n` (JS `>>` is arithmetic, same as C on x86) |
| `a >> n` on angle_t | `a >>> n` |
| integer division `a / b` | `(a / b) | 0` (truncates toward zero, same as C) |
| `boolean` | `true` / `false` |

## 3. Fixed point (put exactly this in `src/m_fixed.js`)

```js
// port of m_fixed.h / m_fixed.c
export const FRACBITS = 16;
export const FRACUNIT = 65536;
export const MAXINT = 0x7fffffff;
export const MININT = -0x80000000;

// Exact 64-bit (a*b)>>16 without BigInt: split a into high and low 16 bits.
export function FixedMul(a, b) {
  const ah = a >> 16;          // signed high part
  const al = a & 0xffff;       // unsigned low part
  return (ah * b + Math.floor((al * b) / 65536)) | 0;
}

export function FixedDiv(a, b) {
  if ((Math.abs(a) >> 14) >= Math.abs(b)) return (a ^ b) < 0 ? MININT : MAXINT;
  return FixedDiv2(a, b);
}

export function FixedDiv2(a, b) {
  const c = (a / b) * FRACUNIT;
  return Math.trunc(c) | 0;
}
```

Unit test (M2): `FixedMul(3 << 16, 5 << 16) === 15 << 16`, `FixedMul(-(1 << 16), 1 << 15) === -(1 << 15)`, `FixedDiv(1 << 16, 2 << 16) === 1 << 15`, `FixedDiv(MAXINT, 1) === MAXINT`.

## 4. Angles and tables

- `ANG45 = 0x20000000`, `ANG90 = 0x40000000`, `ANG180 = 0x80000000`, `ANG270 = 0xc0000000`.
- `FINEANGLES = 8192`, `FINEMASK = 8191`, `ANGLETOFINESHIFT = 19`. Fine index: `angle >>> ANGLETOFINESHIFT`.
- Tables come from `tables.c`, extracted by `tools/extract-tables.mjs` (M2) into `src/gen/tables.js` as `Int32Array`:
  `finesine` (10240 values), `finetangent` (4096), `tantoangle` (2049, store as `Uint32Array` because values exceed int32).
- `finecosine` = `finesine.subarray(FINEANGLES / 4)` (same memory, offset 2048), exactly like the C pointer.
- Never compute these tables with `Math.sin`. Use the extracted numbers.

## 5. Structs, pointers and arrays

| C | JS |
|---|---|
| `struct` instance | plain object created by a factory function `function new_sector_t() { return { floorheight: 0, ... } }` that lists every field of the C struct with its zero value |
| array of structs (`sectors`, `lines`, `segs`, `vertexes`, ...) | JS array of those objects |
| pointer to struct (`sector_t*`) | object reference; `NULL` -> `null` |
| pointer comparison / pointer minus array base (`line - lines`) | store an `index` field in each object when it is created and use it |
| `byte*` into a lump or buffer | pair `(Uint8Array, offset)`; name the offset variable `<name>Ofs`, e.g. `dc_source` + `dc_sourceOfs` |
| linked lists (`thinkercap`, `snext/sprev`, `bnext/bprev`) | keep them as linked lists with the same field names (`next`, `prev`, `snext`, `sprev`, `bnext`, `bprev`). Do not replace with arrays: removal order matters for 1:1 behaviour |
| function pointer (`thinker.function.acp1`, state `action`) | JS function reference; removed thinker = `thinker.func = -1` exactly like `(actionf_v)(-1)` |
| `memset(x, 0, ...)` | refill with zero / create a fresh object |
| `static` local variable | module-level `let` with the function name as prefix |
| `#define` constant | `export const` |
| `enum` | `export const` per member, numbered exactly like the C enum |

## 6. Globals

- A C global that is declared `extern` in any `.h` file and is written by more than one `.c` file goes into the single object `export const S = {}` in `src/doomstat.js` (example: `S.gametic`, `S.consoleplayer`, `S.players`, `S.gamemap`, `S.gameskill`, `S.viewx`).
- A global written only by its own `.c` file stays a module-level `export let` in the matching JS module. Other modules read it through an import (ES module live bindings make that work).
- Never write to an imported `let` from another module (JS forbids it). If you need to, the variable belongs in `S`.

## 7. Platform layer (replaces i_*.c)

### src/i_video.js
```js
// Owns the canvas. Converts framebuffer indices through the current palette.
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
```
Gamma: use gamma level 0 (no correction). Do not port `gammatable`.

### src/i_input.js
- Listen on `window` for `keydown`, `keyup`, `mousedown`, `mouseup`, `mousemove`.
- Call `event.preventDefault()` for every key in the table below (arrows and space scroll the page otherwise).
- Convert each browser event into a Doom `event_t` `{ type, data1, data2, data3 }` and push it into `D_PostEvent` (d_main.js). The game reads events only through `D_ProcessEvents` / `G_Responder`, exactly like the C code.
- Mouse: click on the canvas calls `canvas.requestPointerLock()`. While locked, `mousemove` posts `{ type: ev_mouse, data1: buttons, data2: movementX * 4, data3: -movementY * 4 }`. Vertical mouse movement is ignored by gameplay (`novert = 1`): set `data3 = 0`.
- Key mapping (`event.code` -> Doom key constant from doomdef.h):

| event.code | Doom key | default action |
|---|---|---|
| ArrowUp, KeyW | KEY_UPARROW | forward |
| ArrowDown, KeyS | KEY_DOWNARROW | backward |
| ArrowLeft | KEY_LEFTARROW | turn left |
| ArrowRight | KEY_RIGHTARROW | turn right |
| KeyA | `','` (key_strafeleft) | strafe left |
| KeyD | `'.'` (key_straferight) | strafe right |
| ControlLeft, ControlRight | KEY_RCTRL | fire |
| Space, KeyE | `' '` | use |
| ShiftLeft, ShiftRight | KEY_RSHIFT | run |
| AltLeft, AltRight | KEY_RALT | strafe modifier |
| Digit1..Digit7 | `'1'`..`'7'` | weapons |
| Escape | KEY_ESCAPE | menu |
| Enter | KEY_ENTER | menu select |
| Backspace | KEY_BACKSPACE | menu back |
| KeyY, KeyN | `'y'`, `'n'` | menu questions |
| Minus, Equal | KEY_MINUS, KEY_EQUALS | screen size (accepted, ignored: screenblocks stays 10) |

- Mouse button 0 (left) = fire (data1 bit 0), button 2 (right) = forward (bit 1, vanilla mouseb_forward), button 1 (middle) = strafe (bit 2).

### src/i_system.js — main loop
```js
const TIC_MS = 1000 / 35;
let accumulator = 0, last = 0;
export function I_StartLoop(runOneTic, display) {
  last = performance.now();
  function frame(now) {
    accumulator += now - last; last = now;
    let n = 0;
    while (accumulator >= TIC_MS && n < 8) { runOneTic(); accumulator -= TIC_MS; n++; }
    if (n === 8) accumulator = 0;           // tab was hidden: drop the backlog
    display();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
```
`runOneTic` = `I_StartTic` (nothing: events already queued) -> `D_ProcessEvents()` -> `G_BuildTiccmd(S.players[0].cmd)` (put the cmd into netcmds) -> `M_Ticker()` -> `G_Ticker()` -> `S.gametic++`. This replaces d_net.c TryRunTics for one local player.
`display` = `D_Display()` from d_main.js (without the wipe unless you port f_wipe.c).

### src/i_sound.js
- One `AudioContext`, created on the first user click/key (browsers block audio before that).
- `I_StartSound(sfxLumpBytes, vol 0..127, sep 0..255, pitch)`: decode DMX (02-WAD-FORMAT section 5) into an `AudioBuffer` once per sfx (cache by lump number), play with `AudioBufferSourceNode` -> `GainNode` (gain = vol/127 * sfxVolume/15) -> `StereoPannerNode` (pan = (sep - 128) / 128, clamp -1..1). Return a handle.
- `I_StopSound(handle)`, `I_SoundIsPlaying(handle)`, `I_UpdateSoundParams(handle, vol, sep)`.
- 8 channels: set `numChannels = 8` (the value in the DOS default.cfg; m_misc.c has 3 as the built-in fallback).

### src/i_music.js — only in milestone M16.

## 8. Static limits

Vanilla crashes when MAXVISPLANES (128), MAXDRAWSEGS (256), MAXVISSPRITES (128) or MAXOPENINGS overflow. Use these values instead and keep the C overflow check but throw `new Error('<NAME> overflow')`:
`MAXVISPLANES = 1024`, `MAXDRAWSEGS = 2048`, `MAXVISSPRITES = 1024`, `MAXOPENINGS = 320 * 64 * 4`, `MAXSEGS = 32` (r_bsp.c solidsegs) -> `MAXSEGS = 256`.

## 9. Texture composites

Do not port r_data.c R_GenerateComposite/R_GenerateLookup byte by byte. Do this instead:
1. For each texture build `pixels = new Uint8Array(width * height)` stored COLUMN-major (`pixels[x * height + y]`) and `opaque = new Uint8Array(width * height)` (1 = pixel set by a patch).
2. Draw each patch of the texture into it (posts, clipped to the texture rectangle). Later patches overwrite earlier ones.
3. `R_GetColumn(tex, col)` returns the offset `((col & texturewidthmask[tex]) * textureheight) ` into `pixels`; `texturewidthmask` = largest power of two <= width, minus 1 (same as C).
4. Solid wall columns (r_segs.c, R_DrawColumn): read `pixels[ofs + ((frac >> 16) mod height)]` where mod is positive modulo. Vanilla used `& 127`; positive modulo is the one allowed deviation (it removes the "tutti-frutti" glitch on textures whose height is not 128).
5. Masked mid-textures (two-sided lines, r_segs.c R_RenderMaskedSegRange): draw only pixels where `opaque` is 1.

## 10. Draw functions

- `R_DrawColumn`, `R_DrawSpan`, `R_DrawFuzzColumn`, `R_DrawTranslatedColumn` (r_draw.c) write into `screens[0]` with index `y * 320 + x`. Port them exactly with fixed-point `dc_iscale`, `dc_texturemid`, `ds_xstep`, `ds_ystep`.
- Flats in spans: index `((yfrac >> (16 - 6)) & (63 * 64)) + ((xfrac >> 16) & 63)`, exactly as C.
- Light: `dc_colormap` / `ds_colormap` = offset into the COLORMAP Uint8Array (multiple of 256). Pixel = `colormaps[dc_colormapOfs + texel]`.
- Fuzz (spectres, invisible player): port `fuzzoffset[]` and R_DrawFuzzColumn exactly (it reads neighbour pixels and applies colormap 6).
