// M16a: the M16 modules exist and import cleanly.
// An earlier aborted run left g_game.js importing ./wi_stuff.js and
// ./m_menu.js (which did not exist) and importing D_PageTicker from
// ./d_main.js (not exported), so every test file that imports g_game.js
// failed with ERR_MODULE_NOT_FOUND. This test proves the suite can load
// again and that the new GS_INTERMISSION constant has the agreed value.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync, existsSync } from 'node:fs';

import { GS_INTERMISSION, GS_DEMOPAUSE } from '../src/g_game.js';
import {
  WI_Start,
  WI_Ticker,
  WI_Drawer,
  WI_Responder,
  WI_End,
} from '../src/wi_stuff.js';
import {
  M_Init,
  M_StartControlPanel,
  M_Responder,
  M_Ticker,
  M_Drawer,
  menuactive,
  setMenuactive,
} from '../src/m_menu.js';
import { D_PageTicker } from '../src/d_main.js';
// M16b: G_SecretExitLevel checks for the MAP31 lump, so the WAD must be loaded;
// the S globals carry gameaction / secretexit.
import { W_InitFile, W_CacheLumpName } from '../src/w_wad.js';
import { S } from '../src/doomstat.js';
import { G_SecretExitLevel, ga_completed } from '../src/g_game.js';
// M16c: G_DoCompleted + ga_completed in G_Ticker. The test bootstraps a real
// level with G_InitNew (like g_game.test.mjs), so it needs R_InitData (sky
// flats/textures for P_SetupLevel) and HU_Init (HU_Start runs from
// G_DoLoadLevel).
import {
  G_InitNew,
  G_Ticker,
  G_ExitLevel,
  cpars,
  players,
  GS_LEVEL,
} from '../src/g_game.js';
// M16d: G_WorldDone / G_DoWorldDone + ga_worlddone in G_Ticker.
import { G_WorldDone, ga_worlddone } from '../src/g_game.js';
import { R_InitData } from '../src/r_data.js';
import { HU_Init } from '../src/hu_stuff.js';
// M16d: C D_DoomMain calls ST_Init (d_main.c:1113) after HU_Init; it loads
// the status-bar graphics and sets lu_palette, which ST_Stop (called by the
// second ST_Start of a level reload) needs. main.js does the same.
import { ST_Init } from '../src/st_stuff.js';
import { sk_medium } from '../src/tables.js';
// M16e: WI_loadData draws INTERPIC into screens[1]; the test checks the draw.
import { screens } from '../src/i_video.js';

test('M16a: M16 modules import and GS_INTERMISSION === 6', () => {
  assert.equal(GS_INTERMISSION, 6);
  // sanity: the pre-existing constants are untouched
  assert.equal(GS_DEMOPAUSE, 5);

  // the stubs are callable functions
  for (const fn of [WI_Start, WI_Ticker, WI_Drawer, WI_End]) {
    assert.equal(typeof fn, 'function');
  }
  assert.equal(WI_Responder({ type: 0 }), false);
  for (const fn of [M_Init, M_StartControlPanel, M_Ticker, M_Drawer]) {
    assert.equal(typeof fn, 'function');
  }
  assert.equal(M_Responder({ type: 0 }), false);
  assert.equal(typeof D_PageTicker, 'function');

  // menuactive starts false and the setter works
  assert.equal(menuactive, false);
  setMenuactive(true);
  assert.equal(menuactive, true);
  setMenuactive(false);
});

// ---- M16b: wminfo / cpars / G_PlayerFinishLevel / G_SecretExitLevel ----
// G_SecretExitLevel reads the MAP31 lump, so the WAD must be loaded first.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const wadPath = ['wad/DOOM2.WAD', 'wad/doom2.wad', 'wad/freedoom2.wad']
  .map((p) => path.join(root, p))
  .find((p) => existsSync(p));

before(() => {
  assert.ok(wadPath, 'no WAD found in wad/');
  const buf = readFileSync(wadPath);
  const arrayBuffer = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  W_InitFile(arrayBuffer);
  // M16c: G_InitNew -> G_DoLoadLevel -> P_SetupLevel needs R_InitData, and
  // G_DoLoadLevel calls HU_Start which needs the HU font (HU_Init), mirroring
  // g_game.test.mjs's before().
  R_InitData();
  HU_Init();
  // M16d: C D_DoomMain order — HU_Init then ST_Init (d_main.c:1110-1113).
  ST_Init();
});

test('M16b: G_SecretExitLevel sets ga_completed and secretexit (freedoom2 has MAP31)', () => {
  // start from a known state
  S.secretexit = false;
  S.gameaction = 0; // ga_nothing
  G_SecretExitLevel();
  assert.equal(S.gameaction, ga_completed);
  // freedoom2.wad ships MAP31, so the secret exit is available
  assert.equal(S.secretexit, true);
});

// ---- M16c: G_DoCompleted + ga_completed in G_Ticker ----
test('M16c: G_ExitLevel + G_Ticker -> GS_INTERMISSION with wminfo for MAP01', () => {
  // bootstrap a real level the way g_game.test.mjs does (episode 1, MAP01)
  G_InitNew(sk_medium, 1, 1);
  assert.equal(S.gamestate, GS_LEVEL);

  // the exit switch sets ga_completed; G_Ticker dispatches it to G_DoCompleted
  G_ExitLevel();
  assert.equal(S.gameaction, ga_completed);
  G_Ticker();

  assert.equal(S.gamestate, GS_INTERMISSION);
  assert.equal(S.gameaction, 0); // ga_nothing — G_DoCompleted resets it
  // MAP01 (gamemap 1, non-secret): wminfo.next = gamemap = 1 (0-based = MAP02)
  assert.equal(S.wminfo.next, 1);
  assert.equal(S.wminfo.last, 0);
  assert.equal(S.wminfo.epsd, 0); // gameepisode 1 - 1
  assert.equal(S.wminfo.partime, 35 * cpars[0]);
  assert.equal(S.wminfo.pnum, 0);
  // player 0's stats are copied into wminfo.plyr[0]
  assert.equal(S.wminfo.plyr[0].in, true);
  assert.equal(S.wminfo.plyr[0].skills, players[0].killcount);
  assert.equal(S.wminfo.plyr[0].stime, S.leveltime);
});

// ---- M16d: G_WorldDone + G_DoWorldDone + gamestate switch in G_Ticker ----
test('M16d: G_WorldDone + G_Ticker -> back in GS_LEVEL on MAP02', () => {
  // continue from the M16c test: the game sits in GS_INTERMISSION with
  // wminfo.next = 1 (MAP02).
  assert.equal(S.gamestate, GS_INTERMISSION);

  G_WorldDone();
  assert.equal(S.gameaction, ga_worlddone);
  // MAP01 is not a secretexit / finale map, so nothing else happened
  assert.equal(players[0].didsecret, false);

  // G_Ticker dispatches ga_worlddone to G_DoWorldDone: GS_LEVEL, gamemap =
  // wminfo.next + 1 = 2, level reloaded, ga_nothing.
  G_Ticker();
  assert.equal(S.gamestate, GS_LEVEL);
  assert.equal(S.gamemap, 2);
  assert.equal(S.gameaction, 0); // ga_nothing
});

// ---- M16e: wi_stuff.js variables, WI_loadData, WI_initVariables, WI_Start ----
test('M16e: WI_Start(S.wminfo) does not throw and draws the intermission background', () => {
  // WI_Start must not throw with the WAD loaded (before() above).
  screens[1].fill(0);
  WI_Start(S.wminfo);

  // WI_loadData cached the commercial lumps and drew INTERPIC into screens[1]
  // via V_DrawPatch(0, 0, 1, bg), so the background buffer is no longer blank.
  let nonZero = 0;
  for (let i = 0; i < screens[1].length; i++) {
    if (screens[1][i] !== 0) nonZero++;
  }
  assert.ok(nonZero > 0, 'INTERPIC drawn into screens[1]');

  // WI_initVariables clamps zero totals to 1 (S.wminfo was filled by G_DoCompleted
  // in M16c, but the clamp is idempotent and harmless).
  assert.ok(S.wminfo.maxkills >= 1);
  assert.ok(S.wminfo.maxitems >= 1);
  assert.ok(S.wminfo.maxsecret >= 1);
});

// ---- M16f: wi_stuff.js draw helpers ----
import {
  WI_drawNum,
  WI_drawPercent,
  WI_drawTime,
  WI_slamBackground,
  WI_drawLF,
  WI_drawEL,
} from '../src/wi_stuff.js';
import { patchHeader } from '../src/v_video.js';

test('M16f: WI_drawNum(100, 10, 42, 2) returns the x where the number starts', () => {
  // ensure the intermission patches (num[], percent, colon, sucks, lnames,
  // bg, finished, entering) are cached — WI_Start is idempotent and the
  // M16e test already ran it with the wminfo filled by G_DoCompleted.
  WI_Start(S.wminfo);

  // two digits of 42, each WINUM<digit> wide, drawn right-to-left from x=100
  const x = WI_drawNum(100, 10, 42, 2);
  const fontwidth = patchHeader(W_CacheLumpName('WINUM0')).width;
  assert.ok(x < 100, 'number starts left of 100');
  assert.equal(x, 100 - 2 * fontwidth);

  // the other five helpers run without throwing (wbs is set by WI_Start:
  // last = 0, next = 1 from the M16c G_DoCompleted run)
  WI_slamBackground();
  WI_drawLF();
  WI_drawEL();
  WI_drawPercent(100, 50, 42);
  WI_drawTime(100, 80, 125); // 2:05
  WI_drawTime(100, 110, 61 * 60); // over 61*59 -> "sucks" branch
});

// ---- M16g: WI_initStats / WI_updateStats / WI_drawStats / accelerate ----
import { WI_updateStats, WI_getCounts } from '../src/wi_stuff.js';

test('M16g: WI_updateStats counts kills up to the percent target', () => {
  // S.wminfo was filled by G_DoCompleted (M16c test); override the numbers
  // so the kill target is exactly 50%: skills 5 * 100 / maxkills 10 = 50.
  const wmi = S.wminfo;
  wmi.pnum = 0;
  wmi.plyr[0].skills = 5;
  wmi.plyr[0].sitems = 0;
  wmi.plyr[0].ssecret = 0;
  wmi.plyr[0].stime = 35; // 1 second
  wmi.maxkills = 10;
  wmi.maxitems = 1;
  wmi.maxsecret = 1;
  wmi.partime = 35;

  // WI_Start -> WI_initStats: cnt_kills[0] = -1, sp_state = 1, cnt_pause = 35.
  WI_Start(wmi);

  // sp_state 1 pauses TICRATE (35) tics, then sp_state 2 adds +2 per tic
  // until the target (50) is hit: -1 + 2*26 = 51 -> clamped to 50.
  // 35 + 26 = 61 tics, well under the 200-call budget.
  let i;
  for (i = 0; i < 200 && WI_getCounts().cnt_kills[0] !== 50; i++) {
    WI_updateStats();
  }
  assert.equal(WI_getCounts().cnt_kills[0], 50);
  assert.ok(i < 200, 'kill counter reached 50% within 200 tics');
});

// ---- M16h: WI_Ticker / WI_Drawer / NoState / ShowNextLoc / WI_End ----
// G_Ticker copies netcmds[0][buf] into players[0].cmd every tic, so the test
// presses BT_USE through netcmds (exported by g_game.js).
import { netcmds, BT_USE } from '../src/g_game.js';

test('M16h: intermission runs to completion -> GS_LEVEL on MAP02', () => {
  // fresh setup like M16c: MAP01, exit, intermission
  G_InitNew(sk_medium, 1, 1);
  G_ExitLevel();
  G_Ticker(); // ga_completed -> G_DoCompleted -> GS_INTERMISSION
  assert.equal(S.gamestate, GS_INTERMISSION);

  // WI_Drawer draws the StatCount screen without throwing
  WI_Drawer();

  // Run the intermission. BT_USE is pressed every 10th tic and released
  // otherwise (each press edge sets acceleratestage in WI_checkForAccelerate,
  // which skips the stat count to sp_state 10 and then advances
  // NoState -> WI_End + G_WorldDone; the next G_Ticker dispatches
  // ga_worlddone -> G_DoWorldDone -> GS_LEVEL on wminfo.next + 1 = MAP02).
  for (let i = 0; i < 2000; i++) {
    const press = i % 10 === 0;
    for (let b = 0; b < netcmds[0].length; b++) {
      if (press) netcmds[0][b].buttons |= BT_USE;
      else netcmds[0][b].buttons &= ~BT_USE;
    }
    G_Ticker();
    if (S.gamestate === GS_LEVEL) break;
  }

  assert.equal(S.gamestate, GS_LEVEL);
  assert.equal(S.gamemap, 2);
});

// ---- M16i: title loop (D_StartTitle / D_PageTicker / D_DoAdvanceDemo) ----
// D_PageTicker is already imported above (M16a); these are the rest.
import {
  D_StartTitle,
  D_DoAdvanceDemo,
  D_GetPagename,
} from '../src/d_main.js';
import { GS_DEMOSCENE } from '../src/g_game.js';

test('M16i: title loop advances from TITLEPIC to the next page', () => {
  D_StartTitle();
  // D_StartTitle flags advancedemo (and sets demosequence = -1); process it to
  // show the first page. demosequence becomes 0 -> TITLEPIC, pagetic = 35*11.
  if (S.advancedemo) D_DoAdvanceDemo();
  assert.equal(D_GetPagename(), 'TITLEPIC');
  assert.equal(S.gamestate, GS_DEMOSCENE);
  assert.equal(S.advancedemo, false);

  // One full TITLEPIC page is 35*11 tics. Run 35*11 + 1 D_PageTicker calls:
  // the last drives pagetic below 0, D_AdvanceDemo flags advancedemo and
  // D_DoAdvanceDemo moves to the next page in the sequence. Case 1 is the
  // G_DeferedPlayDemo("demo1") case, not ported — it shows CREDIT instead, so
  // the page name is no longer TITLEPIC.
  for (let i = 0; i < 35 * 11 + 1; i++) {
    D_PageTicker();
    if (S.advancedemo) D_DoAdvanceDemo();
  }
  assert.notEqual(D_GetPagename(), 'TITLEPIC');
});

// M16j: menu data tables + M_Init / M_SetupNextMenu / M_ClearMenus /
// M_StartControlPanel / M_Ticker (skull animation).
import {
  M_ClearMenus,
  MainDef,
  currentMenu,
  whichSkull,
} from '../src/m_menu.js';

test('M16j: M_StartControlPanel opens MainDef; M_Ticker flips whichSkull', () => {
  M_ClearMenus();
  M_StartControlPanel();
  assert.equal(menuactive, true);
  assert.equal(currentMenu, MainDef);

  // M_Ticker counts skullAnimCounter down and toggles whichSkull when it
  // reaches 0, then reloads the counter with 8 (m_menu.c:1832) — the skull
  // swaps every 8 tics. The first toggle lands within 10 tics; watch for it.
  const before = whichSkull;
  let flipped = false;
  for (let i = 0; i < 12 && !flipped; i++) {
    M_Ticker();
    if (whichSkull !== before) flipped = true;
  }
  assert.ok(flipped, 'M_Ticker flips whichSkull');
});

// M16k: menu drawing. M_Drawer draws the active menu (its draw routine, the
// item name patches and the skull cursor) straight into screens[0]. M_Init is
// called first — the real startup order (main.js calls it before the game
// loop) — so the tables are in the commercial state: the readthis slot is
// replaced by quitdoom and numitems drops to 5, which keeps the main menu on
// lumps freedoom2.wad ships (M_RDTHIS is not among them).
test('M16k: M_StartControlPanel + M_Drawer does not throw', () => {
  M_Init();
  M_StartControlPanel();
  assert.equal(menuactive, true);
  // draws M_DOOM + M_NGAME/M_OPTION/M_LOADG/M_SAVEG/M_QUITG + M_SKULL1;
  // W_CacheLumpName throws on a missing lump, so a throw here fails the test.
  M_Drawer();
});

// M16l: M_Responder (keyboard only). Escape opens the main menu from the
// game; the down arrow moves the skull from item 0 to item 1; Escape again
// closes it. The menu state is shared with the M16j/M16k tests above (M_Init
// has run there), so close the menu first with M_ClearMenus.
import { M_getItemOn } from '../src/m_menu.js';
import { ev_keydown, KEY_ESCAPE, KEY_DOWNARROW } from '../src/i_input.js';

test('M16l: Escape opens the menu; Down arrow moves itemOn 0 -> 1', () => {
  M_ClearMenus();
  assert.equal(menuactive, false);
  // C: pop-up menu — Escape with no menu up opens the control panel.
  assert.equal(M_Responder({ type: ev_keydown, data1: KEY_ESCAPE }), true);
  assert.equal(menuactive, true);
  assert.equal(currentMenu, MainDef);
  assert.equal(M_getItemOn(), 0); // MainDef.lastOn = 0 (main_newgame)
  // C: KEY_DOWNARROW — itemOn 0 -> 1 (M_OPTION, status 1, not skipped).
  assert.equal(M_Responder({ type: ev_keydown, data1: KEY_DOWNARROW }), true);
  assert.equal(M_getItemOn(), 1);
  // Escape again closes the menu (KEY_ESCAPE case inside the menu).
  assert.equal(M_Responder({ type: ev_keydown, data1: KEY_ESCAPE }), true);
  assert.equal(menuactive, false);
});

// M16m: menu actions + new game. M_ChooseSkill(2) defers a new game
// (G_DeferedInitNew -> ga_newgame) and clears the menus; G_Ticker then runs
// G_DoNewGame -> G_InitNew(2,1,1), loading MAP01 on skill 2.
import { M_ChooseSkill } from '../src/m_menu.js';
import { ga_newgame } from '../src/g_game.js';

test('M16m: M_ChooseSkill(2) + G_Ticker -> new game on MAP01, skill 2, menus closed', () => {
  // start from a closed menu
  M_ClearMenus();
  assert.equal(menuactive, false);

  // M_ChooseSkill(2): choice 2 != nightmare(4), so it defers the new game
  // (G_DeferedInitNew sets ga_newgame) and clears the menus.
  M_ChooseSkill(2);
  assert.equal(S.gameaction, ga_newgame);
  assert.equal(menuactive, false); // M_ClearMenus ran

  // G_Ticker dispatches ga_newgame to G_DoNewGame -> G_InitNew(2,1,1).
  G_Ticker();

  assert.equal(S.gamestate, GS_LEVEL);
  assert.equal(S.gameskill, 2);
  assert.equal(S.gamemap, 1);
  assert.equal(S.gameaction, 0); // ga_nothing
  assert.equal(menuactive, false);
});