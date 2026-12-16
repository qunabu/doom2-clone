// M12 tests: st_lib / hu_lib (created by M12a, appended by later M12 tasks).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { W_InitFile, W_CacheLumpName } from '../src/w_wad.js';
import { screens } from '../src/i_video.js';
import {
  STlib_init,
  STlib_initNum,
  STlib_drawNum,
  STlib_initMultIcon,
  STlib_updateMultIcon,
  ST_Y,
} from '../src/st_lib.js';
import { NUMCARDS } from '../src/p_mobj.js';
import { G_PlayerReborn, G_InitNew, G_Ticker, players } from '../src/g_game.js';
import { M_Random } from '../src/m_random.js';
// M12g: G_InitNew needs the WAD + R_InitData (same setup as g_game.test.mjs).
import { R_InitData } from '../src/r_data.js';
import { sk_medium } from '../src/tables.js';
import {
  ST_Init,
  ST_Start,
  ST_calcPainOffset,
  ST_updateFaceWidget,
  st_faceindex,
  st_randomnumber,
  ST_NUMSTRAIGHTFACES,
  sbar,
  tallnum,
  shortnum,
  tallpercent,
  keys,
  armsbg,
  arms,
  faceback,
  faces,
  ST_NUMFACES,
  w_ready,
  w_health,
  w_armor,
  w_ammo,
  w_maxammo,
  st_stopped,
  st_clock,
  ST_Ticker,
  ST_Drawer,
  st_palette,
  STARTBONUSPALS,
  NUMBONUSPALS,
} from '../src/st_stuff.js';
// M12h: hu_lib.
import {
  HUlib_init,
  HUlib_initTextLine,
  HUlib_addCharToTextLine,
  HUlib_drawTextLine,
} from '../src/hu_lib.js';
// M12i: hu_stuff.
import {
  HU_Init,
  HU_Start,
  HU_Ticker,
  HU_Responder,
  HU_FONTSIZE,
  HU_MSGTIMEOUT,
  hu_font,
  w_message,
  message_on,
  headsupactive,
} from '../src/hu_stuff.js';
import { S } from '../src/doomstat.js';
import { new_player_t } from '../src/p_mobj.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const wadPath = ['wad/DOOM2.WAD', 'wad/doom2.wad', 'wad/freedoom2.wad']
  .map((p) => path.join(root, p))
  .find((p) => existsSync(p));

test('M12a: STlib_drawNum of 50 writes non-zero pixels in the expected box', () => {
  assert.ok(wadPath, 'no WAD found in wad/');
  const buf = readFileSync(wadPath);
  const arrayBuffer = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  W_InitFile(arrayBuffer);

  STlib_init(); // loads STTMINUS

  const digits = [];
  for (let i = 0; i <= 9; i++) digits.push(W_CacheLumpName(`STTNUM${i}`));
  for (const d of digits) assert.ok(d && d.length > 8, 'STTNUM0-9 patches loaded');

  // patch header: 0 int16 width, 2 int16 height, 4 int16 leftoffset, 6 int16 topoffset
  const dv = new DataView(digits[0].buffer, digits[0].byteOffset, digits[0].byteLength);
  const w = dv.getInt16(0, true);
  const h = dv.getInt16(2, true);
  const left = dv.getInt16(4, true);
  const top = dv.getInt16(6, true);
  assert.ok(w > 0 && h > 0, 'STTNUM patch has a size');

  const n = {};
  const x = 100;
  const y = ST_Y + 2; // inside the status bar (168..199)
  let value = 50;
  STlib_initNum(n, x, y, digits, () => value, () => true, 2);

  // blank both screens (FG visible, BG status bar background)
  screens[0].fill(0);
  screens[1].fill(0);

  STlib_drawNum(n, false);

  // expected box: the two digit cells, right-aligned at x. Each V_DrawPatch
  // covers columns [dx - left, dx - left + w) and rows [y - top, y - top + h).
  const x0 = x - 2 * w - left;
  const x1 = x - left;
  const y0 = y - top;
  const y1 = y - top + h;

  let inside = 0;
  let outside = 0;
  for (let py = 0; py < 200; py++) {
    for (let px = 0; px < 320; px++) {
      if (screens[0][py * 320 + px] !== 0) {
        if (px >= x0 && px < x1 && py >= y0 && py < y1) inside++;
        else outside++;
      }
    }
  }
  assert.ok(inside > 0, 'drawNum wrote non-zero pixels inside the expected box');
  assert.equal(outside, 0, 'no pixels written outside the expected box');
  assert.equal(n.oldnum, 50, 'oldnum updated to the drawn value');
});

test('M12b: STlib_updateMultIcon redraws when the index changes', () => {
  assert.ok(wadPath, 'no WAD found in wad/');
  const buf = readFileSync(wadPath);
  const arrayBuffer = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  W_InitFile(arrayBuffer);

  // Use the digit patches as a generic icon array (STTNUM0-9 always exist).
  const icons = [];
  for (let i = 0; i <= 9; i++) icons.push(W_CacheLumpName(`STTNUM${i}`));
  for (const d of icons) assert.ok(d && d.length > 8, 'icon patches loaded');

  const mi = {};
  const x = 100;
  const y = ST_Y + 16; // mid status bar; keeps y - topoffset >= ST_Y for the clear check
  let inum = 0;
  STlib_initMultIcon(mi, x, y, icons, () => inum, () => true);

  // blank both screens (FG visible, BG status bar background)
  screens[0].fill(0);
  screens[1].fill(0);

  // first draw: icon 0 (oldinum is -1, so no clear happens)
  STlib_updateMultIcon(mi, false);
  assert.equal(mi.oldinum, 0, 'oldinum set to the drawn index');
  const after0 = screens[0].slice();
  let nonzero0 = 0;
  for (let i = 0; i < after0.length; i++) if (after0[i] !== 0) nonzero0++;
  assert.ok(nonzero0 > 0, 'first icon drew non-zero pixels');

  // change the index -> update must clear the old icon box and draw the new one
  inum = 5;
  STlib_updateMultIcon(mi, false);
  assert.equal(mi.oldinum, 5, 'oldinum updated to the new index');
  const after5 = screens[0].slice();

  // the screen pixels must have changed (old box cleared + new icon drawn)
  let changed = 0;
  for (let i = 0; i < after0.length; i++) if (after0[i] !== after5[i]) changed++;
  assert.ok(changed > 0, 'screen pixels changed after the index change');
});

test('M12c: ST_Init loads STBAR and the 10 STTNUM patches (all non-null)', () => {
  assert.ok(wadPath, 'no WAD found in wad/');
  const buf = readFileSync(wadPath);
  const arrayBuffer = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  W_InitFile(arrayBuffer);

  ST_Init();

  // the task's check: STBAR + STTNUM0-9 all non-null
  assert.ok(sbar && sbar.length > 8, 'STBAR patch loaded');
  for (let i = 0; i < 10; i++) {
    assert.ok(tallnum[i] && tallnum[i].length > 8, `STTNUM${i} loaded`);
  }

  // the rest of ST_loadGraphics resolved too (a missing lump makes
  // W_CacheLumpName fail, so reaching here means every name was found)
  for (let i = 0; i < 10; i++) {
    assert.ok(shortnum[i] && shortnum[i].length > 8, `STYSNUM${i} loaded`);
  }
  assert.ok(tallpercent && tallpercent.length > 8, 'STTPRCNT loaded');
  for (let i = 0; i < NUMCARDS; i++) {
    assert.ok(keys[i] && keys[i].length > 8, `STKEYS${i} loaded`);
  }
  assert.ok(armsbg && armsbg.length > 8, 'STARMS loaded');
  for (let i = 0; i < 6; i++) {
    assert.ok(arms[i][0] && arms[i][0].length > 8, `STGNUM${i + 2} loaded`);
    assert.equal(arms[i][1], shortnum[i + 2], `arms[${i}][1] aliases shortnum[${i + 2}]`);
  }
  assert.ok(faceback && faceback.length > 8, 'STFB<consoleplayer> loaded');
  assert.equal(faces.length, ST_NUMFACES, 'ST_NUMFACES face slots');
  for (let i = 0; i < ST_NUMFACES; i++) {
    assert.ok(faces[i] && faces[i].length > 8, `face patch ${i} loaded`);
  }
});

test('M12d: after ST_Start the readyweapon ammo widget getter returns 50', () => {
  assert.ok(wadPath, 'no WAD found in wad/');
  const buf = readFileSync(wadPath);
  const arrayBuffer = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  W_InitFile(arrayBuffer);

  // create players[0] the way G_DoLoadLevel does (G_PlayerReborn via
  // P_SpawnPlayer): ammo[am_clip] = 50, readyweapon = wp_pistol.
  G_PlayerReborn(0);

  ST_Init(); // load the graphics ST_createWidgets wires into the widgets
  ST_Start();

  // the task's check: the ready-weapon ammo widget reads the pistol's ammo
  // (weaponinfo[wp_pistol].ammo === am_clip === 0) -> 50.
  assert.equal(w_ready.num(), 50, 'w_ready ammo getter returns 50');
  assert.equal(w_ready.data, 1, 'w_ready.data is the readyweapon (wp_pistol)');

  // the other widgets are wired to the same player / flag getters
  assert.equal(w_health.n.num(), 100, 'health widget reads plyr.health');
  assert.equal(w_armor.n.num(), 0, 'armor widget reads plyr.armorpoints');
  assert.equal(w_ammo[0].num(), 50, 'ammo[0] (clip) widget reads plyr.ammo[0]');
  assert.equal(w_ammo[1].num(), 0, 'ammo[1] (shell) widget reads plyr.ammo[1]');
  assert.equal(w_maxammo[0].num(), 200, 'maxammo[0] widget reads plyr.maxammo[0]');
  assert.equal(st_stopped, false, 'ST_Start cleared st_stopped');
});

test('M12e: health 100 and no damage -> faceindex in the straight-face range', () => {
  assert.ok(wadPath, 'no WAD found in wad/');
  const buf = readFileSync(wadPath);
  const arrayBuffer = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  W_InitFile(arrayBuffer);

  G_PlayerReborn(0);
  ST_Init();
  ST_Start();

  // health 100 -> pain offset 0 (C: ST_FACESTRIDE * (((100-100)*5)/101)).
  assert.equal(ST_calcPainOffset(), 0, 'ST_calcPainOffset is 0 at health 100');

  // ST_Ticker (M12f) feeds st_randomnumber from M_Random(); the face
  // widget only uses st_randomnumber % 3, so any byte keeps the face in
  // the straight-face range [0, ST_NUMSTRAIGHTFACES). Smoke-check the RNG
  // the face widget depends on:
  const r = M_Random();
  assert.ok(r >= 0 && r < 256, 'M_Random yields a byte');

  // No bonus / damage / attack / godmode and st_facecount starts at 0, so
  // the look-left/right branch fires:
  //   st_faceindex = ST_calcPainOffset() + (st_randomnumber % 3)
  ST_updateFaceWidget();
  assert.ok(
    st_faceindex >= 0 && st_faceindex < ST_NUMSTRAIGHTFACES,
    `faceindex ${st_faceindex} is in the straight-face range`
  );
  assert.equal(
    st_faceindex,
    ST_calcPainOffset() + (st_randomnumber % 3),
    'faceindex matches the C formula'
  );
});

test('M12f: bonuscount=6 -> after ST_Ticker the palette index is a bonus palette (9..12)', () => {
  assert.ok(wadPath, 'no WAD found in wad/');
  const buf = readFileSync(wadPath);
  const arrayBuffer = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  W_InitFile(arrayBuffer);

  G_PlayerReborn(0);
  ST_Init();
  ST_Start();

  // ST_initData reset st_palette to -1; any real palette must differ.
  assert.equal(st_palette, -1, 'ST_initData reset st_palette to -1');

  players[0].bonuscount = 6;

  // C sets the palette in ST_Drawer -> ST_doPaletteStuff (ST_Ticker itself
  // only ticks the clock / widgets). bonuscount 6 -> (6+7)>>3 = 1,
  // +STARTBONUSPALS (9) = 10, inside [9, 9+NUMBONUSPALS).
  ST_Ticker();
  ST_Drawer(false, false);

  assert.ok(
    st_palette >= STARTBONUSPALS && st_palette < STARTBONUSPALS + NUMBONUSPALS,
    `st_palette ${st_palette} is a bonus palette [${STARTBONUSPALS}, ${STARTBONUSPALS + NUMBONUSPALS})`
  );
  assert.equal(st_palette, 10, 'bonuscount 6 -> palette 10');
});

test('M12g: G_InitNew wires ST_Start, G_Ticker wires ST_Ticker, ST_Drawer draws the bar', () => {
  assert.ok(wadPath, 'no WAD found in wad/');
  const buf = readFileSync(wadPath);
  const arrayBuffer = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  W_InitFile(arrayBuffer);
  // G_DoLoadLevel needs the WAD (sky flats/textures) + R_InitData, same as
  // g_game.test.mjs.
  R_InitData();

  // main.js: C D_DoomMain calls ST_Init (d_main.c:1113) after R_Init and
  // before the game starts. M12j: HU_Init (d_main.c:1110) runs before it;
  // G_DoLoadLevel now calls HU_Start, which dereferences hu_font[0].
  HU_Init();
  ST_Init();

  // G_InitNew -> G_DoLoadLevel -> ST_Start. C calls ST_Start from
  // P_SpawnPlayer (p_mobj.c:696); the port calls it from G_DoLoadLevel right
  // after the mapthing spawn loop (which spawns the console player), because
  // p_mobj.js cannot import st_stuff.js (circular import).
  G_InitNew(sk_medium, 0, 0);
  assert.equal(st_stopped, false, 'G_DoLoadLevel called ST_Start (st_stopped cleared)');

  // G_Ticker's GS_LEVEL case -> ST_Ticker (C: g_game.c G_Ticker calls
  // P_Ticker then ST_Ticker). ST_Ticker increments st_clock unconditionally.
  const clock0 = st_clock;
  G_Ticker();
  assert.equal(st_clock, clock0 + 1, 'G_Ticker called ST_Ticker (st_clock incremented)');

  // D_Display's GS_LEVEL case -> ST_Drawer (C: d_main.c:249). ST_Start set
  // st_firsttime, so ST_Drawer does a full refresh: STBAR background copied
  // into screens[0] at (ST_X, ST_Y) by ST_refreshBackground, then all
  // widgets drawn on top (STlib_* draw into screens[0], the FG buffer).
  screens[0].fill(0);
  screens[1].fill(0);
  ST_Drawer(false, true); // fullscreen = false, redrawsbar = true
  let nonZero = 0;
  for (let y = ST_Y; y < 200; y++) {
    for (let x = 0; x < 320; x++) {
      if (screens[0][y * 320 + x] !== 0) nonZero++;
    }
  }
  assert.ok(
    nonZero > 100,
    `ST_Drawer wrote ${nonZero} non-zero pixels into the status bar region (y ${ST_Y}..199)`
  );
});

test('M12h: HUlib_drawTextLine draws "HELLO" at (0,0) into screens[0]', () => {
  assert.ok(wadPath, 'no WAD found in wad/');
  const buf = readFileSync(wadPath);
  const arrayBuffer = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  W_InitFile(arrayBuffer);

  HUlib_init();

  // HU font: STCFN033..STCFN095 ('!'..'_', HU_FONTSIZE 63), startchar '!'.
  const font = [];
  for (let c = 33; c <= 95; c++) {
    font.push(W_CacheLumpName('STCFN' + String(c).padStart(3, '0')));
  }

  const t = { l: [] };
  HUlib_initTextLine(t, 0, 0, font, '!'.charCodeAt(0));
  for (const ch of 'HELLO') HUlib_addCharToTextLine(t, ch);
  assert.equal(t.len, 5, 'addCharToTextLine added 5 chars');

  screens[0].fill(0);
  HUlib_drawTextLine(t, false);

  // HU font glyphs are 8 rows tall; "HELLO" is ~5*8 = 40 columns wide.
  let nonZero = 0;
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 48; x++) {
      if (screens[0][y * 320 + x] !== 0) nonZero++;
    }
  }
  assert.ok(
    nonZero > 20,
    `drawTextLine wrote ${nonZero} non-zero pixels for "HELLO" at (0,0)`
  );
});

test('M12i: HU_Ticker moves player.message "TEST" into the message widget', () => {
  assert.ok(wadPath, 'no WAD found in wad/');
  const buf = readFileSync(wadPath);
  const arrayBuffer = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  W_InitFile(arrayBuffer);

  // HU_Init loads the 63 HU font patches STCFN033..STCFN095 ('!'..'_').
  HU_Init();
  assert.equal(hu_font.length, HU_FONTSIZE, 'HU_FONTSIZE is 63');
  for (const p of hu_font) assert.ok(p && p.length > 8, 'HU font patch loaded');

  // HU_Start needs a console player and a map number (the title widget uses
  // mapnames2[S.gamemap-1] = "level 1: entryway"). Set them up directly
  // instead of G_InitNew; M12j wires HU_Start into G_DoLoadLevel.
  players[0] = new_player_t();
  S.gamemap = 1;
  HU_Start();
  assert.equal(headsupactive, true, 'HU_Start set headsupactive');
  assert.equal(S.showMessages, 1, 'showMessages defaults to 1 (m_misc defaulttable)');

  // The task's check: set player.message = "TEST"; after HU_Ticker the
  // message widget holds it.
  players[0].message = 'TEST';
  HU_Ticker();

  const line = w_message.l[w_message.cl];
  assert.equal(line.l.join(''), 'TEST', 'message widget holds "TEST"');
  assert.equal(message_on, true, 'message_on set');
  assert.equal(players[0].message, null, 'plr->message cleared (C: = 0)');

  // After HU_MSGTIMEOUT (4*35) more ticks the message turns off again.
  for (let i = 0; i < HU_MSGTIMEOUT; i++) HU_Ticker();
  assert.equal(message_on, false, 'message_on cleared after HU_MSGTIMEOUT ticks');

  // The chat stub always returns false.
  assert.equal(HU_Responder(), false, 'HU_Responder stub returns false');
});

test('M12j: G_InitNew wires HU_Start, G_Ticker wires HU_Ticker', () => {
  assert.ok(wadPath, 'no WAD found in wad/');
  const buf = readFileSync(wadPath);
  const arrayBuffer = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  W_InitFile(arrayBuffer);
  R_InitData();

  // main.js: C D_DoomMain calls HU_Init (d_main.c:1110) before ST_Init
  // (d_main.c:1113). HU_Start dereferences hu_font[0], so HU_Init must run
  // first (same order as main.js).
  HU_Init();
  ST_Init();

  // G_InitNew -> G_DoLoadLevel -> ST_Start + HU_Start (C: P_SpawnPlayer
  // p_mobj.c:696-698; the port calls both from G_DoLoadLevel right after the
  // spawn loop that spawns the console player).
  G_InitNew(sk_medium, 0, 0);
  assert.equal(st_stopped, false, 'G_DoLoadLevel called ST_Start (st_stopped cleared)');
  assert.equal(headsupactive, true, 'G_DoLoadLevel called HU_Start (headsupactive set)');

  // G_Ticker's GS_LEVEL case -> HU_Ticker after ST_Ticker (C: g_game.c
  // G_Ticker calls P_Ticker, ST_Ticker, AM_Ticker, HU_Ticker in that order).
  // A player message set before the tic is moved into the message widget.
  players[0].message = 'WIRE';
  G_Ticker();
  assert.equal(
    w_message.l[w_message.cl].l.join(''),
    'WIRE',
    'G_Ticker called HU_Ticker (message moved into w_message)'
  );
  assert.equal(message_on, true, 'message_on set by HU_Ticker');
});

test('M12k: state().player.sector >= 0 after load (via mo.subsector.sector.index)', async () => {
  assert.ok(wadPath, 'no WAD found in wad/');
  const buf = readFileSync(wadPath);
  const arrayBuffer = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  W_InitFile(arrayBuffer);
  R_InitData();
  HU_Init();
  ST_Init();
  G_InitNew(sk_medium, 0, 0);

  // The port never sets mo.sector (C P_SetThingPosition does), so the old
  // `mo.sector ? mo.sector.index : -1` in testapi state() always gave -1.
  const mo = players[0].mo;
  assert.equal(mo.sector, undefined, 'mo.sector is not set by this port');
  assert.ok(mo.subsector, 'P_SetThingPosition set mo.subsector');

  // Exercise the real fixed code: stub window, load testapi, call state().
  globalThis.window = globalThis.window || {};
  const { initTestApi } = await import('../src/testapi.js');
  initTestApi();
  const st = globalThis.window.__doom.state();
  assert.ok(st.player, 'state().player is present after G_InitNew');
  assert.ok(
    st.player.sector >= 0,
    `state().player.sector is ${st.player.sector}, expected >= 0`
  );
  assert.equal(
    st.player.sector,
    mo.subsector.sector.index,
    'state().player.sector matches mo.subsector.sector.index'
  );
});