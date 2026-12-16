// port of st_stuff.c (status bar code: face/direction indicator animation,
// palette indicators, widget setup).
//
// M12c scope: the #defines and statics of st_stuff.c 1-498, plus
// ST_loadGraphics (1124-1199), ST_loadData (1201-1205),
// ST_unloadGraphics/ST_unloadData (1207-1247), ST_initData (1249-1278) and
// ST_Init (1466-1471).
// M12d scope: ST_createWidgets (1282-1439), ST_Start (1444-1454),
// ST_Stop (1456-1464).
// M12e scope: ST_calcPainOffset (729-743), ST_updateFaceWidget (752-922).
// M12f scope: updateWidgets (924-986), ST_Ticker (988-996), doPaletteStuff
//         (1000-1052), ST_refreshBackground (499-512), drawWidgets (1054-1087),
//         doRefresh (1089-1100), diffDraw (1102-1106), ST_Drawer (1108-1122),
//         ST_Responder stub (517-725, TODO M16: cheats)
//
// Conventions (M12a): widgets are plain JS objects; C `int* num` /
// `boolean* on` become getter functions. C screens[4] (status bar BG) is
// screens[1] in JS. z_zone is not ported (R12): Z_Malloc/Z_ChangeTag are
// comments / no-ops.
//
// Skipped from the C header/statics (not needed by any ported function):
//   - cheat sequences (cheat_*_seq / cheatseq_t): ST_Responder is a stub
//     until M16 (cheats).
//   - ST_TOGGLECHAT, ST_MSGTEXTX/Y, ST_MSGWIDTH/HEIGHT, ST_OUTTEXTX/Y,
//     ST_OUTWIDTH/HEIGHT: chat/message window constants, unused in this
//     file (the C source marks ST_MSGTEXT* UNUSED; messages are hu_stuff).
//   - ST_MAPWIDTH / ST_MAPTITLEX/Y / ST_MAPHEIGHT: map title, needs
//     mapnames[] (dstrings) and gameepisode; unused in this file.
//   - ST_TALLNUMWIDTH (tallnum[0]->width): defined but never used in C.

import { W_CacheLumpName, W_GetNumForName, W_CacheLumpNum } from './w_wad.js';
import {
  players,
  consoleplayer,
  NUMWEAPONS,
  netgame,
  deathmatch,
  automapactive,
} from './g_game.js';
import { NUMCARDS } from './p_mobj.js';
import {
  ST_Y,
  STlib_init,
  STlib_initNum,
  STlib_initPercent,
  STlib_initMultIcon,
  STlib_initBinIcon,
  STlib_updateNum,
  STlib_updatePercent,
  STlib_updateMultIcon,
  STlib_updateBinIcon,
} from './st_lib.js';
import { I_SetPalette } from './i_video.js';
import { R_PointToAngle2 } from './r_main.js';
import { ANG45, ANG180, MAXPLAYERS } from './tables.js';
import { CF_GODMODE } from './p_spec.js';
import { M_Random } from './m_random.js';
import { V_DrawPatch, V_CopyRect } from './v_video.js';
// M13: the real d_items.c weaponinfo[] table (full ammo/up/down/ready/atk/
// flash columns) replaces the local ammo-only copy that M12d defined here.
import { weaponinfo, am_noammo } from './d_items.js';

const TICRATE = 35; // doomdef.h (not ported elsewhere yet)

// doomdef.h powertype_t: pw_invulnerability = 0. p_user.js has the same
// local constant (not exported there); ST_updateFaceWidget reads it.
const pw_invulnerability = 0;
// pw_strength / pw_ironfeet, read by ST_doPaletteStuff (M12f). Same local
// constants as p_user.js (not exported there) — the powers[] indices must
// match what p_user.js writes.
const pw_strength = 1;
const pw_ironfeet = 3;

// doomdef.h ammotype_t am_noammo is now imported from d_items.js (M13).
// ST_updateWidgets redirects w_ready to largeammo when the ready weapon has
// no ammo.

// st_stuff.h: status bar geometry. ST_HEIGHT = 32 per the M12 fact list;
// ST_WIDTH = SCREENWIDTH = 320. Used by ST_refreshBackground (M12f).
export const ST_WIDTH = 320;
export const ST_HEIGHT = 32;

// Screen indices for ST_refreshBackground (M12f): C uses screens[3] as the
// status bar background (BG) and screens[0] as the visible screen (FG); this
// port uses screens[1] (BG) and screens[0] (FG) per the M12 fact list.
// V_DrawPatch / V_CopyRect take the index, not the buffer (same as st_lib.js).
const BG = 1; // C: screens[3] — status bar background
const FG = 0; // C: screens[0] — visible screen

// st_stuff.h enums. Chat is skipped (TODO: chat), so only the initial
// values that ST_initData assigns are needed here.
const StartChatState = 0;
const FirstPersonState = 0;

//
// STATUS BAR DATA
//

// Palette indices.
// For damage/bonus red-/gold-shifts
export const STARTREDPALS = 1;
export const STARTBONUSPALS = 9;
export const NUMREDPALS = 8;
export const NUMBONUSPALS = 4;
// Radiation suit, green shift.
export const RADIATIONPAL = 13;

// N/256*100% probability
//  that the normal face state will change
export const ST_FACEPROBABILITY = 96;

// Location of status bar
export const ST_X = 0;
export const ST_X2 = 104;

export const ST_FX = 143;
export const ST_FY = 169;

// Number of status faces.
export const ST_NUMPAINFACES = 5;
export const ST_NUMSTRAIGHTFACES = 3;
export const ST_NUMTURNFACES = 2;
export const ST_NUMSPECIALFACES = 3;

export const ST_FACESTRIDE =
  ST_NUMSTRAIGHTFACES + ST_NUMTURNFACES + ST_NUMSPECIALFACES;

export const ST_NUMEXTRAFACES = 2;

export const ST_NUMFACES =
  ST_FACESTRIDE * ST_NUMPAINFACES + ST_NUMEXTRAFACES;

export const ST_TURNOFFSET = ST_NUMSTRAIGHTFACES;
export const ST_OUCHOFFSET = ST_TURNOFFSET + ST_NUMTURNFACES;
export const ST_EVILGRINOFFSET = ST_OUCHOFFSET + 1;
export const ST_RAMPAGEOFFSET = ST_EVILGRINOFFSET + 1;
export const ST_GODFACE = ST_NUMPAINFACES * ST_FACESTRIDE;
export const ST_DEADFACE = ST_GODFACE + 1;

export const ST_FACESX = 143;
export const ST_FACESY = 168;

export const ST_EVILGRINCOUNT = 2 * TICRATE;
export const ST_STRAIGHTFACECOUNT = (TICRATE / 2) | 0; // C int division
export const ST_TURNCOUNT = 1 * TICRATE;
export const ST_OUCHCOUNT = 1 * TICRATE;
export const ST_RAMPAGEDELAY = 2 * TICRATE;

export const ST_MUCHPAIN = 20;

// Location and size of statistics,
//  justified according to widget type.

// AMMO number pos.
export const ST_AMMOWIDTH = 3;
export const ST_AMMOX = 44;
export const ST_AMMOY = 171;

// HEALTH number pos.
export const ST_HEALTHWIDTH = 3;
export const ST_HEALTHX = 90;
export const ST_HEALTHY = 171;

// Weapon pos.
export const ST_ARMSX = 111;
export const ST_ARMSY = 172;
export const ST_ARMSBGX = 104;
export const ST_ARMSBGY = 168;
export const ST_ARMSXSPACE = 12;
export const ST_ARMSYSPACE = 10;

// Frags pos.
export const ST_FRAGSX = 138;
export const ST_FRAGSY = 171;
export const ST_FRAGSWIDTH = 2;

// ARMOR number pos.
export const ST_ARMORWIDTH = 3;
export const ST_ARMORX = 221;
export const ST_ARMORY = 171;

// Key icon positions.
export const ST_KEY0WIDTH = 8;
export const ST_KEY0HEIGHT = 5;
export const ST_KEY0X = 239;
export const ST_KEY0Y = 171;
export const ST_KEY1WIDTH = ST_KEY0WIDTH;
export const ST_KEY1X = 239;
export const ST_KEY1Y = 181;
export const ST_KEY2WIDTH = ST_KEY0WIDTH;
export const ST_KEY2X = 239;
export const ST_KEY2Y = 191;

// Ammunition counter.
export const ST_AMMO0WIDTH = 3;
export const ST_AMMO0HEIGHT = 6;
export const ST_AMMO0X = 288;
export const ST_AMMO0Y = 173;
export const ST_AMMO1WIDTH = ST_AMMO0WIDTH;
export const ST_AMMO1X = 288;
export const ST_AMMO1Y = 179;
export const ST_AMMO2WIDTH = ST_AMMO0WIDTH;
export const ST_AMMO2X = 288;
export const ST_AMMO2Y = 191;
export const ST_AMMO3WIDTH = ST_AMMO0WIDTH;
export const ST_AMMO3X = 288;
export const ST_AMMO3Y = 185;

// Indicate maximum ammunition.
// Only needed because backpack exists.
export const ST_MAXAMMO0WIDTH = 3;
export const ST_MAXAMMO0HEIGHT = 5;
export const ST_MAXAMMO0X = 314;
export const ST_MAXAMMO0Y = 173;
export const ST_MAXAMMO1WIDTH = ST_MAXAMMO0WIDTH;
export const ST_MAXAMMO1X = 314;
export const ST_MAXAMMO1Y = 179;
export const ST_MAXAMMO2WIDTH = ST_MAXAMMO0WIDTH;
export const ST_MAXAMMO2X = 314;
export const ST_MAXAMMO2Y = 191;
export const ST_MAXAMMO3WIDTH = ST_MAXAMMO0WIDTH;
export const ST_MAXAMMO3X = 314;
export const ST_MAXAMMO3Y = 185;

// pistol
export const ST_WEAPON0X = 110;
export const ST_WEAPON0Y = 172;

// shotgun
export const ST_WEAPON1X = 122;
export const ST_WEAPON1Y = 172;

// chain gun
export const ST_WEAPON2X = 134;
export const ST_WEAPON2Y = 172;

// missile launcher
export const ST_WEAPON3X = 110;
export const ST_WEAPON3Y = 181;

// plasma gun
export const ST_WEAPON4X = 122;
export const ST_WEAPON4Y = 181;

// bfg
export const ST_WEAPON5X = 134;
export const ST_WEAPON5Y = 181;

// WPNS title
export const ST_WPNSX = 109;
export const ST_WPNSY = 191;

// DETH title
export const ST_DETHX = 109;
export const ST_DETHY = 191;

//
// STATUS BAR STATIC STATE
//
// C `static` variables become module-level `export let` (same names).
// The widget slots are plain objects (M12a convention) filled in place by
// STlib_initNum/STlib_initPercent/STlib_initMultIcon/STlib_initBinIcon in
// ST_createWidgets (M12d), matching C's `STlib_initNum(&w_ready, ...)`.

// main player in game
export let plyr = null;

// ST_Start() has just been called
export let st_firsttime = false;

// used to execute ST_Init() only once
export let veryfirsttime = 1;

// lump number for PLAYPAL
export let lu_palette = -1;

// used for timing
export let st_clock = 0;

// used for making messages go away
export let st_msgcounter = 0;

// used when in chat
export let st_chatstate = StartChatState;

// whether in automap or first-person
export let st_gamestate = FirstPersonState;

// whether left-side main status bar is active
export let st_statusbaron = false;

// whether status bar chat is active
export let st_chat = false;

// value of st_chat before message popped up
export let st_oldchat = false;

// whether chat window has the cursor on
export let st_cursoron = false;

// !deathmatch
export let st_notdeathmatch = false;

// !deathmatch && st_statusbaron
export let st_armson = false;

// !deathmatch
export let st_fragson = false;

// main bar left
export let sbar = null;

// 0-9, tall numbers
export let tallnum = new Array(10).fill(null);

// tall % sign
export let tallpercent = null;

// 0-9, short, yellow (,different!) numbers
export let shortnum = new Array(10).fill(null);

// 3 key-cards, 3 skulls
// M12g: the array is (re)built in ST_loadGraphics, not here. g_game.js
// imports this module (ST_Start / ST_Ticker) and p_mobj.js imports g_game.js,
// so reading the p_mobj binding NUMCARDS at module top level would hit its
// TDZ while p_mobj.js is still in its import phase (03-PORTING-RULES §5: no
// binding may be read during module evaluation across a cycle).
export let keys = [];

// face status patches
export let faces = new Array(ST_NUMFACES).fill(null);

// face background
export let faceback = null;

// main bar right
export let armsbg = null;

// weapon ownership patches
export let arms = [];
for (let i = 0; i < 6; i++) arms.push([null, null]);

// ready-weapon widget
export const w_ready = {};

// in deathmatch only, summary of frags stats
export const w_frags = {};

// health widget
export const w_health = {};

// arms background
export const w_armsbg = {};

// weapon ownership widgets
export const w_arms = new Array(6).fill(null).map(() => ({}));

// face status widget
export const w_faces = {};

// keycard widgets
export const w_keyboxes = new Array(3).fill(null).map(() => ({}));

// armor widget
export const w_armor = {};

// ammo widgets
export const w_ammo = new Array(4).fill(null).map(() => ({}));

// max ammo widgets
export const w_maxammo = new Array(4).fill(null).map(() => ({}));

// number of frags so far in deathmatch
export let st_fragscount = 0;

// used to use appropriately pained face
export let st_oldhealth = -1;

// used for evil grin
// C: boolean oldweaponsowned[NUMWEAPONS]; — zero-initialized statics.
// M12g: the array is (re)built in ST_initData, not here: g_game.js imports
// this module (ST_Start / ST_Ticker), and reading the g_game binding
// NUMWEAPONS at module top level would hit its TDZ while g_game.js is still
// in its import phase (03-PORTING-RULES §5: no binding may be read during
// module evaluation across a cycle). NUMCARDS above is safe: p_mobj.js has
// no cycle back into st_stuff.js.
export let oldweaponsowned = [];

// count until face changes
export let st_facecount = 0;

// current face index, used by w_faces
export let st_faceindex = 0;

// holds key-type for each key box on bar
export let keyboxes = new Array(3).fill(0);

// a random number per tick
export let st_randomnumber = 0;

// used for palette changes; declared at st_stuff.c:998 (outside the M12c
// read range), written by doPaletteStuff (M12f), reset by ST_initData.
export let st_palette = 0;

// M13: weaponinfo[] now comes from d_items.js (the real d_items.c table with
// the full ammo/up/down/ready/atk/flash columns), imported above. ST_createWidgets
// reads weaponinfo[plyr->readyweapon].ammo; ST_updateFaceWidget /
// ST_updateWidgets read the .ammo column. The old local ammo-only copy was
// removed here so the two tables cannot diverge.

//
// STATUS BAR CODE
//

// port of st_stuff.c ST_loadGraphics (1124-1199)
export function ST_loadGraphics() {
  let i;
  let j;
  let facenum;

  // Load the numbers, tall and short
  for (i = 0; i < 10; i++) {
    tallnum[i] = W_CacheLumpName(`STTNUM${i}`);
    shortnum[i] = W_CacheLumpName(`STYSNUM${i}`);
  }

  // Load percent key.
  // Note: why not load STMINUS here, too?
  tallpercent = W_CacheLumpName('STTPRCNT');

  // key cards
  // M12g: rebuild the array here (the module-top-level array cannot read
  // NUMCARDS across the p_mobj -> g_game -> st_stuff import cycle — see the
  // declaration above). ST_loadGraphics runs from ST_Init, after all modules
  // are loaded, so NUMCARDS is initialized by now.
  keys = new Array(NUMCARDS).fill(null);
  for (i = 0; i < NUMCARDS; i++) {
    keys[i] = W_CacheLumpName(`STKEYS${i}`);
  }

  // arms background
  armsbg = W_CacheLumpName('STARMS');

  // arms ownership widgets
  for (i = 0; i < 6; i++) {
    // gray #
    arms[i][0] = W_CacheLumpName(`STGNUM${i + 2}`);

    // yellow #
    arms[i][1] = shortnum[i + 2];
  }

  // face backgrounds for different color players
  faceback = W_CacheLumpName(`STFB${consoleplayer}`);

  // status bar background bits
  sbar = W_CacheLumpName('STBAR');

  // face states
  facenum = 0;
  for (i = 0; i < ST_NUMPAINFACES; i++) {
    for (j = 0; j < ST_NUMSTRAIGHTFACES; j++) {
      faces[facenum++] = W_CacheLumpName(`STFST${i}${j}`);
    }
    faces[facenum++] = W_CacheLumpName(`STFTR${i}0`); // turn right
    faces[facenum++] = W_CacheLumpName(`STFTL${i}0`); // turn left
    faces[facenum++] = W_CacheLumpName(`STFOUCH${i}`); // ouch!
    faces[facenum++] = W_CacheLumpName(`STFEVL${i}`); // evil grin ;)
    faces[facenum++] = W_CacheLumpName(`STFKILL${i}`); // pissed off
  }
  faces[facenum++] = W_CacheLumpName('STFGOD0');
  faces[facenum++] = W_CacheLumpName('STFDEAD0');
}

// port of st_stuff.c ST_loadData (1201-1205)
export function ST_loadData() {
  lu_palette = W_GetNumForName('PLAYPAL');
  ST_loadGraphics();
}

// port of st_stuff.c ST_unloadGraphics / ST_unloadData (1207-1247).
// The C versions only Z_ChangeTag(..., PU_CACHE) the patches; z_zone is not
// ported (R12) and cached lumps live for the process lifetime, so there is
// nothing to free here.

// port of st_stuff.c ST_initData (1249-1278)
export function ST_initData() {
  let i;

  st_firsttime = true;
  plyr = players[consoleplayer];

  st_clock = 0;
  st_chatstate = StartChatState;
  st_gamestate = FirstPersonState;

  st_statusbaron = true;
  // C: st_oldchat = st_chat = false; (chained assignment, both become false)
  st_chat = false;
  st_oldchat = st_chat;
  st_cursoron = false;

  st_faceindex = 0;
  st_palette = -1;

  st_oldhealth = -1;

  // C: boolean oldweaponsowned[NUMWEAPONS]; is a zero-initialized static;
  // M12g rebuilds it here (the module-top-level array cannot read NUMWEAPONS
  // across the g_game import cycle — see the declaration above).
  oldweaponsowned = new Array(NUMWEAPONS).fill(false);
  for (i = 0; i < NUMWEAPONS; i++) oldweaponsowned[i] = plyr.weaponowned[i];

  for (i = 0; i < 3; i++) keyboxes[i] = -1;

  STlib_init();
}

// port of st_stuff.c ST_Init (1466-1471)
export function ST_Init() {
  veryfirsttime = 0;
  ST_loadData();
  // C: screens[4] = (byte *) Z_Malloc(ST_WIDTH*ST_HEIGHT, PU_STATIC, 0);
  // JS: the status bar background is screens[1], already allocated by
  // i_video.js (64000 bytes), so there is nothing to allocate (R12).
}

// st_stuff.c:1441, declared just above ST_Start (outside the M12c read
// range): static boolean st_stopped = true;
export let st_stopped = true;

// port of st_stuff.c ST_createWidgets (1282-1439)
// C passes &plyr->field / &st_flag pointers; per the M12a convention these
// become getter functions that read the live module bindings / player object.
export function ST_createWidgets() {
  // ready weapon ammo
  STlib_initNum(
    w_ready,
    ST_AMMOX,
    ST_AMMOY,
    tallnum,
    () => plyr.ammo[weaponinfo[plyr.readyweapon].ammo],
    () => st_statusbaron,
    ST_AMMOWIDTH
  );

  // the last weapon type
  // C: w_ready.data = plyr->readyweapon;
  w_ready.data = plyr.readyweapon;

  // health percentage
  STlib_initPercent(
    w_health,
    ST_HEALTHX,
    ST_HEALTHY,
    tallnum,
    () => plyr.health,
    () => st_statusbaron,
    tallpercent
  );

  // arms background
  STlib_initBinIcon(
    w_armsbg,
    ST_ARMSBGX,
    ST_ARMSBGY,
    armsbg,
    () => st_notdeathmatch,
    () => st_statusbaron
  );

  // weapons owned
  for (let i = 0; i < 6; i++) {
    STlib_initMultIcon(
      w_arms[i],
      ST_ARMSX + (i % 3) * ST_ARMSXSPACE,
      ST_ARMSY + ((i / 3) | 0) * ST_ARMSYSPACE,
      arms[i],
      // C: (int*)&plyr->weaponowned[i+1]; boolean is typedef int, so the
      // int* reads 0/1. weaponowned is a real boolean[] in JS, so coerce.
      () => (plyr.weaponowned[i + 1] ? 1 : 0),
      () => st_armson
    );
  }

  // frags sum
  STlib_initNum(w_frags, ST_FRAGSX, ST_FRAGSY, tallnum, () => st_fragscount, () => st_fragson, ST_FRAGSWIDTH);

  // faces
  STlib_initMultIcon(w_faces, ST_FACESX, ST_FACESY, faces, () => st_faceindex, () => st_statusbaron);

  // armor percentage - should be colored later
  STlib_initPercent(
    w_armor,
    ST_ARMORX,
    ST_ARMORY,
    tallnum,
    () => plyr.armorpoints,
    () => st_statusbaron,
    tallpercent
  );

  // keyboxes 0-2
  STlib_initMultIcon(w_keyboxes[0], ST_KEY0X, ST_KEY0Y, keys, () => keyboxes[0], () => st_statusbaron);

  STlib_initMultIcon(w_keyboxes[1], ST_KEY1X, ST_KEY1Y, keys, () => keyboxes[1], () => st_statusbaron);

  STlib_initMultIcon(w_keyboxes[2], ST_KEY2X, ST_KEY2Y, keys, () => keyboxes[2], () => st_statusbaron);

  // ammo count (all four kinds)
  STlib_initNum(w_ammo[0], ST_AMMO0X, ST_AMMO0Y, shortnum, () => plyr.ammo[0], () => st_statusbaron, ST_AMMO0WIDTH);

  STlib_initNum(w_ammo[1], ST_AMMO1X, ST_AMMO1Y, shortnum, () => plyr.ammo[1], () => st_statusbaron, ST_AMMO1WIDTH);

  STlib_initNum(w_ammo[2], ST_AMMO2X, ST_AMMO2Y, shortnum, () => plyr.ammo[2], () => st_statusbaron, ST_AMMO2WIDTH);

  STlib_initNum(w_ammo[3], ST_AMMO3X, ST_AMMO3Y, shortnum, () => plyr.ammo[3], () => st_statusbaron, ST_AMMO3WIDTH);

  // max ammo count (all four kinds)
  STlib_initNum(
    w_maxammo[0],
    ST_MAXAMMO0X,
    ST_MAXAMMO0Y,
    shortnum,
    () => plyr.maxammo[0],
    () => st_statusbaron,
    ST_MAXAMMO0WIDTH
  );

  STlib_initNum(
    w_maxammo[1],
    ST_MAXAMMO1X,
    ST_MAXAMMO1Y,
    shortnum,
    () => plyr.maxammo[1],
    () => st_statusbaron,
    ST_MAXAMMO1WIDTH
  );

  STlib_initNum(
    w_maxammo[2],
    ST_MAXAMMO2X,
    ST_MAXAMMO2Y,
    shortnum,
    () => plyr.maxammo[2],
    () => st_statusbaron,
    ST_MAXAMMO2WIDTH
  );

  STlib_initNum(
    w_maxammo[3],
    ST_MAXAMMO3X,
    ST_MAXAMMO3Y,
    shortnum,
    () => plyr.maxammo[3],
    () => st_statusbaron,
    ST_MAXAMMO3WIDTH
  );
}

// port of st_stuff.c ST_Start (1444-1454)
export function ST_Start() {
  if (!st_stopped) ST_Stop();

  ST_initData();
  ST_createWidgets();
  st_stopped = false;
}

// port of st_stuff.c ST_Stop (1456-1464)
export function ST_Stop() {
  if (st_stopped) return;

  // C: I_SetPalette (W_CacheLumpNum (lu_palette, PU_CACHE));
  // JS: I_SetPalette takes a 768-byte slice; the PU_CACHE tag is a no-op
  // (z_zone not ported, R12).
  I_SetPalette(W_CacheLumpNum(lu_palette).subarray(0, 768));

  st_stopped = true;
}

// C: function-local statics of ST_calcPainOffset (st_stuff.c:732-733).
// JS has no function-local statics, so they are module-level with the
// same names and initial values. `oldhealth` here is distinct from the
// file-scope `st_oldhealth` (st_stuff.c:384) read by ST_updateFaceWidget.
let lastcalc = 0;
let oldhealth = -1;

// port of st_stuff.c ST_calcPainOffset (729-743)
export function ST_calcPainOffset() {
  let health;

  health = plyr.health > 100 ? 100 : plyr.health;

  if (health !== oldhealth) {
    // C: ST_FACESTRIDE * (((100 - health) * ST_NUMPAINFACES) / 101);
    // the C division is integer -> | 0 (03-PORTING-RULES number rules).
    lastcalc = ST_FACESTRIDE * ((((100 - health) * ST_NUMPAINFACES) / 101) | 0);
    oldhealth = health;
  }
  return lastcalc;
}

// C: function-local statics of ST_updateFaceWidget (st_stuff.c:757-758);
// module-level here with the same names and initial values.
let lastattackdown = -1;
let priority = 0;

// port of st_stuff.c ST_updateFaceWidget (752-922)
export function ST_updateFaceWidget() {
  let i;
  let badguyangle;
  let diffang;
  let doevilgrin;

  if (priority < 10) {
    // dead
    if (!plyr.health) {
      priority = 9;
      st_faceindex = ST_DEADFACE;
      st_facecount = 1;
    }
  }

  if (priority < 9) {
    if (plyr.bonuscount) {
      // picking up bonus
      doevilgrin = false;

      for (i = 0; i < NUMWEAPONS; i++) {
        if (oldweaponsowned[i] !== plyr.weaponowned[i]) {
          doevilgrin = true;
          oldweaponsowned[i] = plyr.weaponowned[i];
        }
      }
      if (doevilgrin) {
        // evil grin if just picked up weapon
        priority = 8;
        st_facecount = ST_EVILGRINCOUNT;
        st_faceindex = ST_calcPainOffset() + ST_EVILGRINOFFSET;
      }
    }
  }

  if (priority < 8) {
    if (plyr.damagecount && plyr.attacker && plyr.attacker !== plyr.mo) {
      // being attacked
      priority = 7;

      if (plyr.health - st_oldhealth > ST_MUCHPAIN) {
        st_facecount = ST_TURNCOUNT;
        st_faceindex = ST_calcPainOffset() + ST_OUCHOFFSET;
      } else {
        badguyangle = R_PointToAngle2(plyr.mo.x, plyr.mo.y, plyr.attacker.x, plyr.attacker.y);

        if (badguyangle > plyr.mo.angle) {
          // whether right or left
          diffang = (badguyangle - plyr.mo.angle) >>> 0; // angle_t wrap
          i = diffang > ANG180 ? 1 : 0;
        } else {
          // whether left or right
          diffang = (plyr.mo.angle - badguyangle) >>> 0; // angle_t wrap
          i = diffang <= ANG180 ? 1 : 0;
        } // confusing, aint it?

        st_facecount = ST_TURNCOUNT;
        st_faceindex = ST_calcPainOffset();

        if (diffang < ANG45) {
          // head-on
          st_faceindex += ST_RAMPAGEOFFSET;
        } else if (i) {
          // turn face right
          st_faceindex += ST_TURNOFFSET;
        } else {
          // turn face left
          st_faceindex += ST_TURNOFFSET + 1;
        }
      }
    }
  }

  if (priority < 7) {
    // getting hurt because of your own damn stupidity
    if (plyr.damagecount) {
      if (plyr.health - st_oldhealth > ST_MUCHPAIN) {
        priority = 7;
        st_facecount = ST_TURNCOUNT;
        st_faceindex = ST_calcPainOffset() + ST_OUCHOFFSET;
      } else {
        priority = 6;
        st_facecount = ST_TURNCOUNT;
        st_faceindex = ST_calcPainOffset() + ST_RAMPAGEOFFSET;
      }
    }
  }

  if (priority < 6) {
    // rapid firing
    if (plyr.attackdown) {
      if (lastattackdown === -1) lastattackdown = ST_RAMPAGEDELAY;
      else if (!--lastattackdown) {
        priority = 5;
        st_faceindex = ST_calcPainOffset() + ST_RAMPAGEOFFSET;
        st_facecount = 1;
        lastattackdown = 1;
      }
    } else lastattackdown = -1;
  }

  if (priority < 5) {
    // invulnerability
    if ((plyr.cheats & CF_GODMODE) || plyr.powers[pw_invulnerability]) {
      priority = 4;

      st_faceindex = ST_GODFACE;
      st_facecount = 1;
    }
  }

  // look left or look right if the facecount has timed out
  if (!st_facecount) {
    // st_randomnumber is fed by M_Random() from ST_Ticker (M12f).
    st_faceindex = ST_calcPainOffset() + (st_randomnumber % 3);
    st_facecount = ST_STRAIGHTFACECOUNT;
    priority = 0;
  }

  st_facecount--;
}

// port of st_stuff.c ST_refreshBackground (499-512)
export function ST_refreshBackground() {
  if (st_statusbaron) {
    V_DrawPatch(ST_X, 0, BG, sbar);

    if (netgame) V_DrawPatch(ST_FX, 0, BG, faceback);

    V_CopyRect(ST_X, 0, BG, ST_WIDTH, ST_HEIGHT, ST_X, ST_Y, FG);
  }
}

// port of st_stuff.c ST_Responder (517-725) — stub.
// TODO M16: cheats (the C function is almost entirely the cheat-sequence
// state machine; it returns false for every non-cheat event).
export function ST_Responder(ev) {
  return false;
}

// C ST_updateWidgets has a function-local `static int largeammo = 1994;`
// (means "n/a"); JS has no function-local statics, so it is module-level.
let largeammo = 1994;

// port of st_stuff.c ST_updateWidgets (924-986)
export function ST_updateWidgets() {
  // must redirect the pointer if the ready weapon has changed.
  // C: w_ready.num = &largeammo / &plyr->ammo[...] — the widget's num is a
  // getter function (M12a convention), so the property is reassigned.
  if (weaponinfo[plyr.readyweapon].ammo === am_noammo) w_ready.num = () => largeammo;
  else w_ready.num = () => plyr.ammo[weaponinfo[plyr.readyweapon].ammo];

  w_ready.data = plyr.readyweapon;

  // update keycard multiple widgets
  for (let i = 0; i < 3; i++) {
    keyboxes[i] = plyr.cards[i] ? i : -1;

    if (plyr.cards[i + 3]) keyboxes[i] = i + 3;
  }

  // refresh everything if this is him coming back to life
  ST_updateFaceWidget();

  // used by the w_armsbg widget
  st_notdeathmatch = !deathmatch;

  // used by w_arms[] widgets
  st_armson = st_statusbaron && !deathmatch;

  // used by w_frags widget
  st_fragson = deathmatch && st_statusbaron;
  st_fragscount = 0;

  for (let i = 0; i < MAXPLAYERS; i++) {
    if (i !== consoleplayer) st_fragscount += plyr.frags[i];
    else st_fragscount -= plyr.frags[i];
  }

  // get rid of chat window if up because of message
  if (!--st_msgcounter) st_chat = st_oldchat;
}

// port of st_stuff.c ST_Ticker (988-996)
export function ST_Ticker() {
  st_clock++;
  st_randomnumber = M_Random();
  ST_updateWidgets();
  st_oldhealth = plyr.health;
}

// port of st_stuff.c ST_doPaletteStuff (1000-1052)
export function ST_doPaletteStuff() {
  let palette;

  let cnt = plyr.damagecount;

  if (plyr.powers[pw_strength]) {
    // slowly fade the berzerk out
    const bzc = 12 - (plyr.powers[pw_strength] >> 6);

    if (bzc > cnt) cnt = bzc;
  }

  if (cnt) {
    palette = (cnt + 7) >> 3;

    if (palette >= NUMREDPALS) palette = NUMREDPALS - 1;

    palette += STARTREDPALS;
  } else if (plyr.bonuscount) {
    palette = (plyr.bonuscount + 7) >> 3;

    if (palette >= NUMBONUSPALS) palette = NUMBONUSPALS - 1;

    palette += STARTBONUSPALS;
  } else if (plyr.powers[pw_ironfeet] > 4 * 32 || (plyr.powers[pw_ironfeet] & 8)) {
    palette = RADIATIONPAL;
  } else {
    palette = 0;
  }

  if (palette !== st_palette) {
    st_palette = palette;
    // C: pal = (byte *) W_CacheLumpNum (lu_palette, PU_CACHE)+palette*768;
    // I_SetPalette takes a 768-byte slice (M12 fact list); PU_CACHE is a
    // no-op (R12, z_zone not ported).
    I_SetPalette(W_CacheLumpNum(lu_palette).subarray(palette * 768, palette * 768 + 768));
  }
}

// port of st_stuff.c ST_drawWidgets (1054-1087)
export function ST_drawWidgets(refresh) {
  // used by w_arms[] widgets
  st_armson = st_statusbaron && !deathmatch;

  // used by w_frags widget
  st_fragson = deathmatch && st_statusbaron;

  STlib_updateNum(w_ready, refresh);

  for (let i = 0; i < 4; i++) {
    STlib_updateNum(w_ammo[i], refresh);
    STlib_updateNum(w_maxammo[i], refresh);
  }

  STlib_updatePercent(w_health, refresh);
  STlib_updatePercent(w_armor, refresh);

  STlib_updateBinIcon(w_armsbg, refresh);

  for (let i = 0; i < 6; i++) STlib_updateMultIcon(w_arms[i], refresh);

  STlib_updateMultIcon(w_faces, refresh);

  for (let i = 0; i < 3; i++) STlib_updateMultIcon(w_keyboxes[i], refresh);

  STlib_updateNum(w_frags, refresh);
}

// port of st_stuff.c ST_doRefresh (1089-1100)
export function ST_doRefresh() {
  st_firsttime = false;

  // draw status bar background to off-screen buff
  ST_refreshBackground();

  // and refresh all widgets
  ST_drawWidgets(true);
}

// port of st_stuff.c ST_diffDraw (1102-1106)
export function ST_diffDraw() {
  // update all widgets
  ST_drawWidgets(false);
}

// port of st_stuff.c ST_Drawer (1108-1122)
export function ST_Drawer(fullscreen, refresh) {
  st_statusbaron = !fullscreen || automapactive;
  st_firsttime = st_firsttime || refresh;

  // Do red-/gold-shifts from damage/items
  ST_doPaletteStuff();

  // If just after ST_Start(), refresh all
  if (st_firsttime) ST_doRefresh();
  // Otherwise, update as little as possible
  else ST_diffDraw();
}