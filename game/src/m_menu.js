// port of m_menu.c (M16)
// M16j: the menu data tables (MainMenu / NewGameMenu / OptionsMenu /
// SoundMenu) plus M_Init, M_SetupNextMenu, M_ClearMenus, M_StartControlPanel
// and M_Ticker (skull animation). The draw routines (M16k) and the menu
// action routines (M16m) are empty stubs for now. g_game.js imports
// M_StartControlPanel; the import cycle g_game <-> m_menu is fine in ES
// modules as long as neither module calls into the other at module top level.

// M16k imports: the draw routines below need the patch blitter + header reader
// (v_video.js), the WAD lump cache (w_wad.js), the HU font (hu_stuff.js), the
// screen width (i_video.js) and the shared state object S (doomstat.js). All
// are low-level modules that do not import m_menu.js, so no import cycle is
// introduced; every call happens at run time, never at module top level.
import { V_DrawPatchDirect, patchHeader } from './v_video.js';
import { W_CacheLumpName } from './w_wad.js';
import { hu_font, HU_FONTSTART, HU_FONTSIZE } from './hu_stuff.js';
import { SCREENWIDTH } from './i_video.js';
import { S } from './doomstat.js';
// M16l: M_Responder plays the menu move / confirm sounds (m_menu.c:1349).
// M16m: M_SfxVol / M_MusicVol push the new volume to the sound system
// (S_SetSfxVolume / S_SetMusicVolume, s_sound.c).
import { S_StartSound, S_SetSfxVolume, S_SetMusicVolume } from './s_sound.js';
import {
  sfx_pistol,
  sfx_pstop,
  sfx_stnmov,
  sfx_swtchn,
  sfx_swtchx,
} from './gen/sounds.js';
import {
  ev_keydown,
  KEY_ESCAPE,
  KEY_ENTER,
  KEY_BACKSPACE,
  KEY_UPARROW,
  KEY_DOWNARROW,
  KEY_LEFTARROW,
  KEY_RIGHTARROW,
} from './i_input.js';
// M16m: menu actions — the deferred new game (g_game.js G_DeferedInitNew),
// the title loop (d_main.js D_StartTitle, called by M_QuitDOOM), the quit /
// nightmare / load-save message strings (dstrings.js) and the nightmare skill
// constant (tables.js). g_game.js and d_main.js import from m_menu.js, so
// these are import cycles; they are safe because every call happens at run
// time inside a function, never at module top level (function declarations are
// hoisted, so the bindings resolve by the time any of them runs).
import { G_DeferedInitNew } from './g_game.js';
import { D_StartTitle } from './d_main.js';
import { PRESSKEY, NIGHTMARE } from './dstrings.js';
import { sk_nightmare } from './tables.js';

// doomdef.h:258-259: KEY_F2 (0x80+0x3c), KEY_F3 (0x80+0x3d) — i_input.js does
// not export the function keys, but M_Responder keeps F2/F3 (save/load).
const KEY_F2 = 0x80 + 0x3c;
const KEY_F3 = 0x80 + 0x3d;

// C: m_menu.c #define LINEHEIGHT 12 — vertical spacing between menu rows.
const LINEHEIGHT = 12;
// C: m_menu.c #define SKULLXOFF -30 — skull cursor x offset from the menu x.
const SKULLXOFF = -30;
// C: m_menu.c char* skullName[2] = {"M_SKULL1","M_SKULL2"} — cursor frames.
const skullName = ['M_SKULL1', 'M_SKULL2'];

// port of m_menu.c menuactive (m_menu.c:113): true while a menu is up.
export let menuactive = false;

export function setMenuactive(v) {
  menuactive = v;
}

// port of m_menu.c globals (m_menu.c:176-183): the skull cursor and the
// current menu. currentMenu / whichSkull are exported for the M16j test.
export let currentMenu = null;
let itemOn = 0; // menu item skull is on
let skullAnimCounter = 10; // skull animation counter (M_Init reloads 10)
export let whichSkull = 0; // which skull to draw

// Message state M_Init sets (m_menu.c:1735-1740); M_StartMessage /
// M_StopMessage (M16m) use messageToPrint / messageString.
let messageToPrint = 0;
let messageString = null;
let messageLastMenuActive = false;
// m_menu.c: messageRoutine / messageNeedsInput — set by M_StartMessage
// (M16m); M_Responder reads them when a message is on screen.
let messageRoutine = null;
let messageNeedsInput = false;
// C: screenSize = screenblocks - 3 and quickSaveSlot = -1 belong to the
// screen-size / quicksave menus, which this port does not have (M16j).

// ---- menuitem_t / menu_t tables (m_menu.c:236-500) ----------------------
// menuitem_t: { status, name, routine, alphaKey }
//   status: 0 = no cursor here, 1 = ok, 2 = arrows ok (left/right choice).
//   routine(choice): status 2 -> choice 0 = left arrow, 1 = right arrow.
// menu_t: { numitems, prevMenu, menuitems, routine, x, y, lastOn }
//   routine is the draw routine.
// C: EpisodeMenu / EpiDef, ReadDef1/2, LoadDef and SaveDef are not ported —
// the commercial build skips the episode menu and this port has no Read
// This / Load / Save menus (their routine names below are stubs).

// main_e (m_menu.c:236): newgame=0 options=1 loadgame=2 savegame=3
// readthis=4 quitdoom=5 main_end=6
const MainMenu = [
  { status: 1, name: 'M_NGAME', routine: M_NewGame, alphaKey: 'n' },
  { status: 1, name: 'M_OPTION', routine: M_Options, alphaKey: 'o' },
  { status: 1, name: 'M_LOADG', routine: M_LoadGame, alphaKey: 'l' },
  { status: 1, name: 'M_SAVEG', routine: M_SaveGame, alphaKey: 's' },
  { status: 1, name: 'M_RDTHIS', routine: M_ReadThis, alphaKey: 'r' },
  { status: 1, name: 'M_QUITG', routine: M_QuitDOOM, alphaKey: 'q' },
];

export const MainDef = {
  numitems: 6, // main_end
  prevMenu: null,
  menuitems: MainMenu,
  routine: M_DrawMainMenu,
  x: 97,
  y: 64,
  lastOn: 0,
};

// newgame_e (m_menu.c:290): killthings=0 toorough=1 hurtme=2 violence=3
// nightmare=4 newg_end=5
const NewGameMenu = [
  { status: 1, name: 'M_JKILL', routine: M_ChooseSkill, alphaKey: 'i' },
  { status: 1, name: 'M_ROUGH', routine: M_ChooseSkill, alphaKey: 'h' },
  { status: 1, name: 'M_HURT', routine: M_ChooseSkill, alphaKey: 'h' },
  { status: 1, name: 'M_ULTRA', routine: M_ChooseSkill, alphaKey: 'u' },
  { status: 1, name: 'M_NMARE', routine: M_ChooseSkill, alphaKey: 'n' },
];

const NewDef = {
  numitems: 5, // newg_end
  prevMenu: null, // C: &EpiDef; M_Init (commercial) points it at MainDef
  menuitems: NewGameMenu,
  routine: M_DrawNewGame,
  x: 48,
  y: 63,
  lastOn: 2, // hurtme
};

// options_e (m_menu.c:330): endgame=0 messages=1 detail=2 scrnsize=3
// option_empty1=4 mousesens=5 option_empty2=6 soundvol=7 opt_end=8
const OptionsMenu = [
  { status: 1, name: 'M_ENDGAM', routine: M_EndGame, alphaKey: 'e' },
  { status: 1, name: 'M_MESSG', routine: M_ChangeMessages, alphaKey: 'm' },
  { status: 1, name: 'M_DETAIL', routine: M_ChangeDetail, alphaKey: 'g' },
  { status: 2, name: 'M_SCRNSZ', routine: M_SizeDisplay, alphaKey: 's' },
  { status: -1, name: '', routine: null, alphaKey: 0 },
  { status: 2, name: 'M_MSENS', routine: M_ChangeSensitivity, alphaKey: 'm' },
  { status: -1, name: '', routine: null, alphaKey: 0 },
  { status: 1, name: 'M_SVOL', routine: M_Sound, alphaKey: 's' },
];

const OptionsDef = {
  numitems: 8, // opt_end
  prevMenu: MainDef,
  menuitems: OptionsMenu,
  routine: M_DrawOptions,
  x: 60,
  y: 37,
  lastOn: 0,
};

// sound_e (m_menu.c:470): sfx_vol=0 sfx_empty1=1 music_vol=2 sfx_empty2=3
// sound_end=4
const SoundMenu = [
  { status: 2, name: 'M_SFXVOL', routine: M_SfxVol, alphaKey: 's' },
  { status: -1, name: '', routine: null, alphaKey: 0 },
  { status: 2, name: 'M_MUSVOL', routine: M_MusicVol, alphaKey: 'm' },
  { status: -1, name: '', routine: null, alphaKey: 0 },
];

const SoundDef = {
  numitems: 4, // sound_end
  prevMenu: OptionsDef,
  menuitems: SoundMenu,
  routine: M_DrawSound,
  x: 80,
  y: 64,
  lastOn: 0,
};

// ---- menu action routines (M16m) and draw routines (M16k) ---------------
// Empty stubs so the tables above resolve; M16m / M16k fill them in.

// port of m_menu.c M_NewGame (m_menu.c:873)
function M_NewGame(choice) {
  // C: if (netgame && !demoplayback) { M_StartMessage(NEWGAME,NULL,false); return; }
  // — no netgame / demo playback in this port, skipped.
  // C: commercial -> M_SetupNextMenu(&NewDef); else -> &EpiDef (episode menu).
  // C: non-commercial branch not ported.
  M_SetupNextMenu(NewDef);
}

// port of m_menu.c M_Options (m_menu.c:968)
function M_Options(choice) {
  M_SetupNextMenu(OptionsDef);
}

// port of m_menu.c M_LoadGame — this port has no savegames (M16m): C opens the
// load menu, here it just says the feature is unavailable.
function M_LoadGame(choice) {
  M_StartMessage('NOT AVAILABLE IN THIS PORT\n\n' + PRESSKEY, null, false);
}

// port of m_menu.c M_SaveGame — this port has no savegames (M16m).
function M_SaveGame(choice) {
  M_StartMessage('NOT AVAILABLE IN THIS PORT\n\n' + PRESSKEY, null, false);
}

// port of m_menu.c M_ReadThis — replaced by Quit in M_Init (commercial), so it
// is never called; C's READTHIS1/2 message strings are not ported.
function M_ReadThis(choice) {
  // no-op (out of scope)
}

// port of m_menu.c M_QuitDOOM (m_menu.c:1104). C builds endstring from endmsg[]
// and calls M_StartMessage(endstring, M_QuitResponse, true); M_QuitResponse
// plays a quit sound, I_WaitVBL(105) and I_Quit. A browser tab cannot quit, so
// this port clears the menus and returns to the title screen instead (M16m).
// M_QuitResponse / I_Quit / the quit sounds are not ported.
function M_QuitDOOM(choice) {
  M_ClearMenus();
  D_StartTitle();
}

// port of m_menu.c M_VerifyNightmare (m_menu.c:896). The message routine for
// the NIGHTMARE confirmation: only 'y' starts the nightmare game. ch is the key
// code M_Responder passes (121 = 'y').
function M_VerifyNightmare(ch) {
  // C: if (ch != 'y') return;
  if (ch !== 121 /* 'y' */) return;
  // C: G_DeferedInitNew (nightmare, epi+1, 1); — commercial: epi is always 0
  // (no episode menu), so episode = 1.
  G_DeferedInitNew(sk_nightmare, 1, 1);
  M_ClearMenus();
}

// port of m_menu.c M_ChooseSkill (m_menu.c:903). choice is the skill index
// (0-4) M_Responder passes when Enter is pressed on a New Game item.
export function M_ChooseSkill(choice) {
  // C: if (choice == nightmare) { M_StartMessage(NIGHTMARE,M_VerifyNightmare,true); return; }
  if (choice === sk_nightmare) {
    M_StartMessage(NIGHTMARE, M_VerifyNightmare, true);
    return;
  }
  // C: G_DeferedInitNew (choice, epi+1, 1); — commercial: epi is always 0
  // (no episode menu), so episode = 1.
  G_DeferedInitNew(choice, 1, 1);
  M_ClearMenus();
}

// port of m_menu.c M_EndGame (m_menu.c:940) — not ported (out of scope): this
// port has no end-of-game screen.
function M_EndGame(choice) {
  // no-op (out of scope)
}

// port of m_menu.c M_ChangeMessages (m_menu.c:974) — not ported (out of scope):
// messages are fixed on in this port.
function M_ChangeMessages(choice) {
  // no-op (out of scope)
}

// port of m_menu.c M_ChangeDetail (m_menu.c:990) — not ported (out of scope):
// detail is fixed in this port.
function M_ChangeDetail(choice) {
  // no-op (out of scope)
}

// port of m_menu.c M_SizeDisplay (m_menu.c:1000) — not ported (out of scope):
// no screen-size menu.
function M_SizeDisplay(choice) {
  // no-op (out of scope)
}

// port of m_menu.c M_ChangeSensitivity (m_menu.c:1117)
function M_ChangeSensitivity(choice) {
  switch (choice) {
    case 0:
      if (S.mouseSensitivity) S.mouseSensitivity--;
      break;
    case 1:
      if (S.mouseSensitivity < 9) S.mouseSensitivity++;
      break;
  }
}

// port of m_menu.c M_Sound (m_menu.c:811)
function M_Sound(choice) {
  M_SetupNextMenu(SoundDef);
}

// port of m_menu.c M_SfxVol (m_menu.c:820)
function M_SfxVol(choice) {
  switch (choice) {
    case 0:
      if (S.snd_SfxVolume) S.snd_SfxVolume--;
      break;
    case 1:
      if (S.snd_SfxVolume < 15) S.snd_SfxVolume++;
      break;
  }
  // C: S_SetSfxVolume (snd_SfxVolume);
  S_SetSfxVolume(S.snd_SfxVolume);
}

// port of m_menu.c M_MusicVol (m_menu.c:830)
function M_MusicVol(choice) {
  switch (choice) {
    case 0:
      if (S.snd_MusicVolume) S.snd_MusicVolume--;
      break;
    case 1:
      if (S.snd_MusicVolume < 15) S.snd_MusicVolume++;
      break;
  }
  // C: S_SetMusicVolume (snd_MusicVolume);
  S_SetMusicVolume(S.snd_MusicVolume);
}

// port of m_menu.c M_StartMessage (m_menu.c:1227). Show a message; if input is
// true, M_Responder waits for a key and calls routine with it.
function M_StartMessage(string, routine, input) {
  // C: messageLastMenuActive = menuactive;
  messageLastMenuActive = menuactive;
  messageToPrint = 1;
  messageString = string;
  messageRoutine = routine;
  messageNeedsInput = input;
  menuactive = true;
}

// port of m_menu.c M_StopMessage (m_menu.c:1246).
function M_StopMessage() {
  menuactive = messageLastMenuActive;
  messageToPrint = 0;
}

// port of m_menu.c M_DrawThermo (m_menu.c:1182): draw a volume/sensitivity
// slider — left cap, thermWidth middle cells, right cap, then the dot.
function M_DrawThermo(x, y, thermWidth, thermDot) {
  let xx = x;
  V_DrawPatchDirect(xx, y, 0, W_CacheLumpName('M_THERML'));
  xx += 8;
  for (let i = 0; i < thermWidth; i++) {
    V_DrawPatchDirect(xx, y, 0, W_CacheLumpName('M_THERMM'));
    xx += 8;
  }
  V_DrawPatchDirect(xx, y, 0, W_CacheLumpName('M_THERMR'));
  V_DrawPatchDirect((x + 8) + thermDot * 8, y, 0, W_CacheLumpName('M_THERMO'));
}

// port of m_menu.c M_DrawEmptyCell (m_menu.c:1211) / M_DrawSelCell
// (m_menu.c:1218): the M_CELL1 / M_CELL2 item markers. C's M_Drawer does not
// call these (they are not referenced from the ported draw path), so the
// M_CELL lumps are only touched if a future caller asks for them.
function M_DrawEmptyCell(menu, item) {
  V_DrawPatchDirect(menu.x - 10, menu.y + item * LINEHEIGHT - 1, 0, W_CacheLumpName('M_CELL1'));
}
function M_DrawSelCell(menu, item) {
  V_DrawPatchDirect(menu.x - 10, menu.y + item * LINEHEIGHT - 1, 0, W_CacheLumpName('M_CELL2'));
}

// port of m_menu.c M_StringWidth (m_menu.c:1255): pixel width of a string in
// the HU font; characters outside the font range count as 4px (as in C).
function M_StringWidth(string) {
  let w = 0;
  for (let i = 0; i < string.length; i++) {
    const c = string[i].toUpperCase().charCodeAt(0) - HU_FONTSTART; // C: toupper(string[i]) - HU_FONTSTART
    if (c < 0 || c >= HU_FONTSIZE) w += 4;
    else w += patchHeader(hu_font[c]).width;
  }
  return w;
}

// port of m_menu.c M_StringHeight (m_menu.c:1277): one HU font height per
// line (a '\n' adds another line).
function M_StringHeight(string) {
  const height = patchHeader(hu_font[0]).height; // SHORT(hu_font[0]->height)
  let h = height;
  for (let i = 0; i < string.length; i++) {
    if (string[i] === '\n') h += height;
  }
  return h;
}

// port of m_menu.c M_WriteText (m_menu.c:1296): write a string with the HU
// font, wrapping to a new line (12px down, as in C) on '\n'.
function M_WriteText(x, y, string) {
  let cx = x;
  let cy = y;
  for (let i = 0; i < string.length; i++) {
    let c = string.charCodeAt(i);
    if (c === 0) break; // C: c = *ch++; if (!c) break;
    if (c === 0x0a) {
      // '\n'
      cx = x;
      cy += 12;
      continue;
    }
    c = String.fromCharCode(c).toUpperCase().charCodeAt(0) - HU_FONTSTART;
    if (c < 0 || c >= HU_FONTSIZE) {
      cx += 4;
      continue;
    }
    const w = patchHeader(hu_font[c]).width; // SHORT(hu_font[c]->width)
    if (cx + w > SCREENWIDTH) break;
    V_DrawPatchDirect(cx, cy, 0, hu_font[c]);
    cx += w;
  }
}

// port of m_menu.c M_DrawMainMenu (m_menu.c:856)
function M_DrawMainMenu() {
  V_DrawPatchDirect(94, 2, 0, W_CacheLumpName('M_DOOM'));
}

// port of m_menu.c M_DrawNewGame (m_menu.c:864)
function M_DrawNewGame() {
  V_DrawPatchDirect(96, 14, 0, W_CacheLumpName('M_NEWG'));
  V_DrawPatchDirect(54, 38, 0, W_CacheLumpName('M_SKILL'));
}

// port of m_menu.c M_DrawOptions (m_menu.c:951): the options title and the
// mouse-sensitivity slider. C also draws the detail / messages / screen-size
// rows; this port keeps only mouse sensitivity here (sound volume lives in the
// Sound menu, drawn by M_DrawSound), so those rows are skipped.
function M_DrawOptions() {
  V_DrawPatchDirect(108, 15, 0, W_CacheLumpName('M_OPTTTL'));
  // C: V_DrawPatchDirect(..., detailNames[detailLevel]) and msgNames[showMessages]
  // — not ported (this port keeps only mouse sensitivity + sound volume).
  // C: M_DrawThermo(..., LINEHEIGHT*(scrnsize+1), 9, screenSize) — not ported.
  // mousesens = 5 (options_e: endgame=0 messages=1 detail=2 scrnsize=3
  // option_empty1=4 mousesens=5 option_empty2=6 soundvol=7 opt_end=8).
  M_DrawThermo(OptionsDef.x, OptionsDef.y + LINEHEIGHT * (5 + 1), 10, S.mouseSensitivity);
}

// port of m_menu.c M_DrawSound (m_menu.c:800): the sound menu header and the
// sfx / music volume sliders.
function M_DrawSound() {
  V_DrawPatchDirect(60, 38, 0, W_CacheLumpName('M_SVOL'));
  // sound_e: sfx_vol=0 sfx_empty1=1 music_vol=2 sfx_empty2=3 sound_end=4
  M_DrawThermo(SoundDef.x, SoundDef.y + LINEHEIGHT * (0 + 1), 16, S.snd_SfxVolume);
  M_DrawThermo(SoundDef.x, SoundDef.y + LINEHEIGHT * (2 + 1), 16, S.snd_MusicVolume);
}

// ---- menu control (m_menu.c:1723-1893) ----------------------------------

// port of m_menu.c M_StartControlPanel (m_menu.c:1723): open the main menu.
export function M_StartControlPanel() {
  // intro might call this repeatedly
  if (menuactive) return;
  menuactive = true;
  currentMenu = MainDef;
  itemOn = currentMenu.lastOn;
}

// port of m_menu.c M_ClearMenus (m_menu.c:1811): close the menu.
export function M_ClearMenus() {
  menuactive = false;
  // C: sendpause = true when (!netgame && usergame && paused) — no netgame /
  // pause handling in this port.
}

// port of m_menu.c M_SetupNextMenu (m_menu.c:1822): switch to a menu.
export function M_SetupNextMenu(menudef) {
  currentMenu = menudef;
  itemOn = currentMenu.lastOn;
}

// port of m_menu.c M_Ticker (m_menu.c:1832): menu animation (skulls).
export function M_Ticker() {
  if (--skullAnimCounter <= 0) {
    whichSkull ^= 1;
    skullAnimCounter = 8;
  }
}

// port of m_menu.c M_Init (m_menu.c:1847): set up the menu tables.
export function M_Init() {
  currentMenu = MainDef;
  menuactive = false;
  itemOn = currentMenu.lastOn;
  whichSkull = 0;
  skullAnimCounter = 10;
  messageToPrint = 0;
  messageString = null;
  messageLastMenuActive = menuactive;
  // C: screenSize = screenblocks - 3; quickSaveSlot = -1 — not ported (no
  // screen-size / quicksave menus in this build).

  // C (m_menu.c:1868): switch (gamemode). This port is always commercial
  // (Doom II): DOOM 2 had only one HELP page, so the Read This slot is
  // replaced by Quit and the episode menu is skipped.
  // C: non-commercial branch not ported.
  MainMenu[4] = { ...MainMenu[5] }; // readthis -> quitdoom (main_e)
  MainDef.numitems--; // main_end 6 -> 5
  MainDef.y += 8; // 64 -> 72
  NewDef.prevMenu = MainDef; // skip the episode menu
  // C: ReadDef1.routine/x/y and ReadMenu1[0].routine — the Read This menu is
  // not ported (the readthis slot now shows Quit), so these are skipped.
}

// port of m_menu.c M_Responder (m_menu.c:1349): menu event handler.
// Keyboard only (M16l). Not ported: the joystick (ev_joystick) and mouse
// (ev_mouse) menu navigation (C's joywait / mousewait statics), the savegame
// string input (saveStringEnter — no savegames), devparm F1 screenshots, and
// the F1/F4-F12 function keys (help, sound volume, detail, quicksave, end
// game, messages, quickload, quit, gamma). F2/F3 are kept: they open the
// save/load menus, which in this port show "NOT AVAILABLE IN THIS PORT"
// through the M_SaveGame / M_LoadGame stubs (filled in M16m). The screen-size
// keys (-/+) are skipped too.
export function M_Responder(ev) {
  let ch = -1;

  // C: if (ev->type == ev_joystick && joywait < I_GetTime()) {...}
  //    else if (ev->type == ev_mouse && mousewait < I_GetTime()) {...}
  //    else — joystick / mouse menu navigation not ported (M16l).
  if (ev.type === ev_keydown) {
    ch = ev.data1;
  }

  // C: if (ch == -1) return false; — also bail when data1 is missing (the
  // M16a stub test posts {type: ev_keydown} with no data1).
  if (ch === -1 || ch === undefined) return false;

  // C: // Save Game string input — if (saveStringEnter) {...} — no savegames
  // in this port, skipped.

  // C: // Take care of any messages that need input
  if (messageToPrint) {
    // C: if (messageNeedsInput == true && !(ch == ' ' || ch == 'n' ||
    // ch == 'y' || ch == KEY_ESCAPE)) return false;
    if (
      messageNeedsInput &&
      !(
        ch === 32 /* ' ' */ ||
        ch === 110 /* 'n' */ ||
        ch === 121 /* 'y' */ ||
        ch === KEY_ESCAPE
      )
    )
      return false;

    menuactive = messageLastMenuActive;
    messageToPrint = 0;
    if (messageRoutine) messageRoutine(ch);

    menuactive = false;
    S_StartSound(0, sfx_swtchx);
    return true;
  }

  // C: if (devparm && ch == KEY_F1) { G_ScreenShot(); return true; } —
  // devparm / screenshots not ported, skipped.

  // C: // F-Keys — if (!menuactive) switch(ch) {...}. Only F2/F3 are kept
  // (see the header comment); F1, F4-F12 and the -/+ screen-size keys are
  // not ported.
  if (!menuactive) {
    switch (ch) {
      case KEY_F2: // Save
        M_StartControlPanel();
        S_StartSound(0, sfx_swtchn);
        M_SaveGame(0);
        return true;

      case KEY_F3: // Load
        M_StartControlPanel();
        S_StartSound(0, sfx_swtchn);
        M_LoadGame(0);
        return true;
    }
  }

  // C: // Pop-up menu?
  if (!menuactive) {
    if (ch === KEY_ESCAPE) {
      M_StartControlPanel();
      S_StartSound(0, sfx_swtchn);
      return true;
    }
    return false;
  }

  // C: // Keys usable within menu
  switch (ch) {
    case KEY_DOWNARROW:
      do {
        if (itemOn + 1 > currentMenu.numitems - 1) itemOn = 0;
        else itemOn++;
        S_StartSound(0, sfx_pstop);
      } while (currentMenu.menuitems[itemOn].status === -1);
      return true;

    case KEY_UPARROW:
      do {
        if (!itemOn) itemOn = currentMenu.numitems - 1;
        else itemOn--;
        S_StartSound(0, sfx_pstop);
      } while (currentMenu.menuitems[itemOn].status === -1);
      return true;

    case KEY_LEFTARROW:
      if (
        currentMenu.menuitems[itemOn].routine &&
        currentMenu.menuitems[itemOn].status === 2
      ) {
        S_StartSound(0, sfx_stnmov);
        currentMenu.menuitems[itemOn].routine(0);
      }
      return true;

    case KEY_RIGHTARROW:
      if (
        currentMenu.menuitems[itemOn].routine &&
        currentMenu.menuitems[itemOn].status === 2
      ) {
        S_StartSound(0, sfx_stnmov);
        currentMenu.menuitems[itemOn].routine(1);
      }
      return true;

    case KEY_ENTER:
      if (
        currentMenu.menuitems[itemOn].routine &&
        currentMenu.menuitems[itemOn].status
      ) {
        currentMenu.lastOn = itemOn;
        if (currentMenu.menuitems[itemOn].status === 2) {
          currentMenu.menuitems[itemOn].routine(1); // right arrow
          S_StartSound(0, sfx_stnmov);
        } else {
          currentMenu.menuitems[itemOn].routine(itemOn);
          S_StartSound(0, sfx_pistol);
        }
      }
      return true;

    case KEY_ESCAPE:
      currentMenu.lastOn = itemOn;
      M_ClearMenus();
      S_StartSound(0, sfx_swtchx);
      return true;

    case KEY_BACKSPACE:
      currentMenu.lastOn = itemOn;
      if (currentMenu.prevMenu) {
        currentMenu = currentMenu.prevMenu;
        itemOn = currentMenu.lastOn;
        S_StartSound(0, sfx_swtchn);
      }
      return true;

    default: {
      // C: alphaKey jump — the JS table stores alphaKey as a one-character
      // string ('n'), so compare against String.fromCharCode(ch). Empty items
      // carry alphaKey 0 (a number), which never matches a string.
      for (let i = itemOn + 1; i < currentMenu.numitems; i++) {
        if (currentMenu.menuitems[i].alphaKey === String.fromCharCode(ch)) {
          itemOn = i;
          S_StartSound(0, sfx_pstop);
          return true;
        }
      }
      for (let i = 0; i <= itemOn; i++) {
        if (currentMenu.menuitems[i].alphaKey === String.fromCharCode(ch)) {
          itemOn = i;
          S_StartSound(0, sfx_pstop);
          return true;
        }
      }
      break;
    }
  }

  return false;
}

// test-only getter (like WI_getCounts in M16g): the index the skull is on.
export function M_getItemOn() {
  return itemOn;
}

// port of m_menu.c M_Drawer (m_menu.c:1740): draw the centered message box
// (when a message is pending) or the active menu — its draw routine, the item
// name patches, and the skull cursor.
export function M_Drawer() {
  // C: inhelpscreens = false; — help screens are not ported (M16), skipped.

  // C: Horiz. & Vertically center string and print it.
  if (messageToPrint) {
    let start = 0;
    let y = 100 - ((M_StringHeight(messageString) / 2) | 0);
    // C: while(*(messageString+start)) — loop over the '\n'-separated lines.
    while (start < messageString.length && messageString[start] !== '\0') {
      let line = '';
      let i = 0;
      let hitNewline = false;
      // C: for (i=0;i<strlen(messageString+start);i++) if (... == '\n') { copy i
      // bytes; start += i+1; break; }
      for (; i < messageString.length - start; i++) {
        if (messageString[start + i] === '\n') {
          line = messageString.slice(start, start + i); // strncpy(string, messageString+start, i)
          start += i + 1;
          hitNewline = true;
          break;
        }
      }
      // C: if (i == strlen(messageString+start)) { strcpy(string, messageString+
      // start); start += i; } — start may already have advanced past the '\n'.
      if (i === messageString.length - start) {
        line = messageString.slice(start);
        start += i;
      }
      const x = 160 - ((M_StringWidth(line) / 2) | 0);
      M_WriteText(x, y, line);
      y += patchHeader(hu_font[0]).height; // SHORT(hu_font[0]->height)
    }
    return;
  }

  if (!menuactive) return;

  if (currentMenu.routine) currentMenu.routine(); // call Draw routine

  // DRAW MENU
  let x = currentMenu.x;
  let y = currentMenu.y;
  const max = currentMenu.numitems;
  for (let i = 0; i < max; i++) {
    if (currentMenu.menuitems[i].name[0]) {
      V_DrawPatchDirect(x, y, 0, W_CacheLumpName(currentMenu.menuitems[i].name));
    }
    y += LINEHEIGHT;
  }

  // DRAW SKULL
  V_DrawPatchDirect(
    x + SKULLXOFF,
    currentMenu.y - 5 + itemOn * LINEHEIGHT,
    0,
    W_CacheLumpName(skullName[whichSkull])
  );
}