// port of hu_stuff.c (the heads-up display: the pickup-message widget and
// the automap map title).
// M12i ports lines 1-386 (header/defines/statics), HU_Init (392-412),
// HU_Stop (414-417), HU_Start (419-484), HU_Drawer (486-494), HU_Erase
// (496-503) and HU_Ticker (505-578).
//
// TODO: chat — the chat queue (hu_stuff.c 587-615) and HU_Responder
// (617-759) are skipped; HU_Responder is a stub returning false. With them
// also skipped: the chat_macros / player_names tables, the shiftxform key
// translation tables (french_shiftxform / english_shiftxform), frenchKeyMap
// and ForeignTranslation, and the chat statics (chat_on, w_chat,
// chat_dest, w_inputbuffer, always_off, chat_char).
//
// Statics (hu_stuff.c 105-121): C `static player_t* plr` becomes a module
// `let plr` set in HU_Start; C `patch_t* hu_font[HU_FONTSIZE]` becomes an
// array of patch Uint8Arrays; C `hu_stext_t w_message` / `hu_textline_t
// w_title` are plain objects (the hu_lib.js convention); C `boolean* on`
// parameters become getter functions (the st_lib.js M12a convention).
// Shared globals live in S (doomstat.js §6): S.message_dontfuckwithme
// (hu_stuff.c global, written by m_menu.c M_ChangeMessages) and
// S.showMessages (m_menu.c global, defaulttable 1). automapactive is
// g_game.js's export, imported the same way hu_lib.js does.

import { W_CacheLumpName } from './w_wad.js';
import { players, consoleplayer, automapactive } from './g_game.js';
import { S } from './doomstat.js';
import { mapnames2 } from './dstrings.js';
import {
  HUlib_initSText,
  HUlib_initTextLine,
  HUlib_addCharToTextLine,
  HUlib_drawTextLine,
  HUlib_eraseTextLine,
  HUlib_addMessageToSText,
  HUlib_drawSText,
  HUlib_eraseSText,
} from './hu_lib.js';

// hu_stuff.h: HU_FONTSTART '!' (33), HU_FONTEND '_' (95), HU_FONTSIZE 63.
export const HU_FONTSTART = 33; // '!'
export const HU_FONTEND = 95; // '_'
export const HU_FONTSIZE = HU_FONTEND - HU_FONTSTART + 1; // 63
// hu_stuff.h: HU_BROADCAST 5 (chat — unused until chat is ported).
export const HU_BROADCAST = 5;
// hu_stuff.h: the message widget is one line at the top left.
export const HU_MSGX = 0;
export const HU_MSGY = 0;
export const HU_MSGHEIGHT = 1; // in lines
const TICRATE = 35; // doomdef.h (same local const as st_stuff.js)
export const HU_MSGTIMEOUT = 4 * TICRATE;
// hu_stuff.c:54-55: the map title sits at x 0, y 167 - font height.
const HU_TITLEX = 0;

// SHORT(p->height): int16 at byte 2, little-endian (same read as hu_lib.js).
function patchShort(patchBytes, ofs) {
  const dv = new DataView(patchBytes.buffer, patchBytes.byteOffset, patchBytes.byteLength);
  return dv.getInt16(ofs, true);
}

// C: patch_t* hu_font[HU_FONTSIZE] (hu_stuff.c:107) — the HU font patches,
// loaded by HU_Init.
export const hu_font = new Array(HU_FONTSIZE).fill(null);

// C: static hu_textline_t w_title (hu_stuff.c:108) — the map title line.
export const w_title = {};

// C: static boolean message_on (hu_stuff.c:118) — the message widget is up.
export let message_on = false;

// C: static boolean message_nottobefuckedwith (hu_stuff.c:119).
let message_nottobefuckedwith = false;

// C: static hu_stext_t w_message (hu_stuff.c:121) — the message widget.
export const w_message = {};

// C: static int message_counter (hu_stuff.c:122) — ticks down to 0.
export let message_counter = 0;

// C: static boolean headsupactive = false (hu_stuff.c:126).
export let headsupactive = false;

// C: static player_t* plr (hu_stuff.c:106) — set to &players[consoleplayer]
// by HU_Start; HU_Ticker reads plr->message.
export let plr = null;

// port of hu_stuff.c HU_Init (392-412)
// C also picks shiftxform (french_shiftxform / english_shiftxform, the chat
// key translation tables) based on the `french` variable; chat is skipped
// (TODO: chat), so the tables are not ported.
export function HU_Init() {
  // load the heads-up font: STCFN033..STCFN095 ('!'..'_' , HU_FONTSIZE 63)
  let j = HU_FONTSTART;
  for (let i = 0; i < HU_FONTSIZE; i++) {
    hu_font[i] = W_CacheLumpName('STCFN' + String(j++).padStart(3, '0'));
  }
}

// port of hu_stuff.c HU_Stop (414-417)
export function HU_Stop() {
  headsupactive = false;
}

// port of hu_stuff.c HU_Start (419-484)
export function HU_Start() {
  if (headsupactive) HU_Stop();

  plr = players[consoleplayer];
  message_on = false;
  S.message_dontfuckwithme = false;
  message_nottobefuckedwith = false;
  // TODO: chat — C also sets chat_on = false here.

  // create the message widget
  // C passes &message_on (boolean*); JS uses the getter () => message_on.
  HUlib_initSText(
    w_message,
    HU_MSGX,
    HU_MSGY,
    HU_MSGHEIGHT,
    hu_font,
    HU_FONTSTART,
    () => message_on
  );

  // create the map title widget
  // C: HU_TITLEY = (167 - SHORT(hu_font[0]->height)).
  HUlib_initTextLine(w_title, HU_TITLEX, 167 - patchShort(hu_font[0], 2), hu_font, HU_FONTSTART);

  // Map title: C switches on gamemode (shareware/registered/retail ->
  // HU_TITLE = mapnames[(gameepisode-1)*9+gamemap-1], pack_plut -> HU_TITLEP,
  // pack_tnt -> HU_TITLET, commercial/default -> HU_TITLE2 =
  // mapnames2[gamemap-1]). This port is Doom II only (S.gamemode = 2
  // commercial), so only the commercial case is ported; the mapnames /
  // mapnamesp / mapnamest tables (d_englsh.h HUSTR_E*M*, PHUSTR_*, THUSTR_*)
  // are not needed.
  const s = mapnames2[S.gamemap - 1];
  // C: while (*s) HUlib_addCharToTextLine(&w_title, *(s++));
  for (let i = 0; i < s.length; i++) {
    HUlib_addCharToTextLine(w_title, s[i]);
  }

  // TODO: chat — C creates the chat widget (HUlib_initIText(&w_chat,
  // HU_INPUTX, HU_INPUTY, ...)) and the per-player inputbuffer widgets here.

  headsupactive = true;
}

// port of hu_stuff.c HU_Drawer (486-494)
export function HU_Drawer() {
  HUlib_drawSText(w_message);
  // TODO: chat — C: HUlib_drawIText(&w_chat);
  if (automapactive) HUlib_drawTextLine(w_title, false);
}

// port of hu_stuff.c HU_Erase (496-503)
export function HU_Erase() {
  HUlib_eraseSText(w_message);
  // TODO: chat — C: HUlib_eraseIText(&w_chat);
  HUlib_eraseTextLine(w_title);
}

// port of hu_stuff.c HU_Ticker (505-578)
export function HU_Ticker() {
  // tick down message counter if message is up
  if (message_counter && !--message_counter) {
    message_on = false;
    message_nottobefuckedwith = false;
  }

  if (S.showMessages || S.message_dontfuckwithme) {
    // display message if necessary
    if (
      (plr.message && !message_nottobefuckedwith) ||
      (plr.message && S.message_dontfuckwithme)
    ) {
      // C passes 0 (NULL) as the prefix; hu_lib.js skips a null prefix.
      HUlib_addMessageToSText(w_message, null, plr.message);
      plr.message = null; // C: plr->message = 0
      message_on = true;
      message_counter = HU_MSGTIMEOUT;
      message_nottobefuckedwith = S.message_dontfuckwithme;
      S.message_dontfuckwithme = false; // C: message_dontfuckwithme = 0
    }
  } // else message_on = false;

  // TODO: chat — C checks for incoming chat characters here: the netgame
  // loop over players[i].cmd.chatchar (HU_BROADCAST / shiftxform /
  // HUlib_keyInIText / KEY_ENTER -> HUlib_addMessageToSText with
  // player_names[i], S_StartSound sfx_radio / sfx_tink).
}

// port of hu_stuff.c HU_Responder (617-759): chat key input — skipped.
// TODO: chat
export function HU_Responder() {
  return false;
}