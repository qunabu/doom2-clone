// g_game.js — game-state globals + ticcmd builder (port of g_game.c).
// M10f: players[] / consoleplayer / playeringame / new_ticcmd_t only.
// M10h: G_Responder (key/mouse subset) + G_BuildTiccmd + the g_game.c input
// globals.
// M10i: G_DoLoadLevel / G_InitNew / G_Ticker / G_PlayerReborn / G_DoReborn
// (game flow).

import { MAXPLAYERS, sk_nightmare } from './tables.js';
import { S } from './doomstat.js';
import { ev_keydown, ev_keyup, ev_mouse } from './i_input.js';
// M10i: game flow. The g_game <-> p_tick and g_game <-> p_mobj import cycles
// are safe: both modules only declare functions at module top level, so no
// binding is read during module evaluation (03-PORTING-RULES §5).
// M12g: the g_game <-> st_stuff cycle is safe for the same reason — st_stuff
// only reads g_game bindings inside functions (its one top-level NUMWEAPONS
// read was deferred to ST_initData in M12g).
import { ST_Start, ST_Ticker, ST_Responder } from './st_stuff.js';
// M12j: heads-up text. The g_game <-> hu_stuff cycle is safe the same way:
// hu_stuff.js (and hu_lib.js) only read g_game bindings (players,
// consoleplayer, automapactive) inside function bodies.
import { HU_Start, HU_Ticker, HU_Responder } from './hu_stuff.js';
import { P_Ticker } from './p_tick.js';
import { P_SetupLevel, mapthings } from './p_setup.js';
import {
  P_SpawnMapThing,
  new_player_t,
  PST_LIVE,
  PST_DEAD,
  PST_REBORN,
  MF_SHADOW, // M16b: G_PlayerFinishLevel cancels invisibility
} from './p_mobj.js';
import { R_FlatNumForName, R_TextureNumForName } from './r_data.js';
import { setSkyflatnum, setSkytexture } from './r_sky.js';
import { M_ClearRandom } from './m_random.js';
import { FRACUNIT } from './m_fixed.js';
// M16b: G_SecretExitLevel checks for the MAP31 lump (g_game.c 1013).
import { W_CheckNumForName } from './w_wad.js';
import {
  states,
  mobjinfo,
  S_SARG_RUN1,
  S_SARG_PAIN2,
  MT_BRUISERSHOT,
  MT_HEADSHOT,
  MT_TROOPSHOT,
} from './gen/info.js';
// M15: C G_Ticker (g_game.c:710-712) calls S_PauseSound / S_ResumeSound on
// BTS_PAUSE. The g_game <-> s_sound cycle is safe for the same reason as the
// cycles above: s_sound.js only reads g_game bindings (players, consoleplayer,
// gameepisode) inside function bodies, and its module-load S_Init self-init
// touches none of them.
import { S_PauseSound, S_ResumeSound } from './s_sound.js';
// M16: game flow. The g_game <-> wi_stuff / m_menu / d_main import cycles are
// safe for the same reason as the cycles above: those modules only read g_game
// bindings (players, playeringame, consoleplayer, G_WorldDone, deathmatch,
// netgame, usergame, gamestate, G_DeferedInitNew, ...) inside function bodies,
// never during module evaluation. wi_stuff.js / m_menu.js top level only build
// their own menu/graphics tables from hoisted function declarations.
// G_DoCompleted calls WI_Start; G_Responder calls M_StartControlPanel;
// G_Ticker's GS_DEMOSCENE case calls D_PageTicker.
import { WI_Start, WI_Ticker } from './wi_stuff.js';
import { M_StartControlPanel } from './m_menu.js';
import { D_PageTicker } from './d_main.js';

// players[] — the module-level player_t array (d_player.h), exported (M10
// fact). consoleplayer is an index into it. C's players[] is a static
// zero-initialized array; in JS the entries are created on demand by
// P_SpawnPlayer (p_mobj.js) because JS has no address-of an empty slot.
export const players = new Array(MAXPLAYERS).fill(null);

// consoleplayer — the player whose viewpoint is rendered (index into
// players[]). Single player: always 0. (Reassigned by G_InitNew in M10i.)
export let consoleplayer = 0;

// playeringame[] — true for the players that are in the game. Single player:
// only player 0. (Netgame / multiplayer setup arrives with M16.)
export const playeringame = new Array(MAXPLAYERS).fill(false);
playeringame[0] = true;

// port of the ticcmd_t struct (d_ticcmd.h lines 36-44).
// The data sampled per tick (single player)
// and transmitted to other peers (multiplayer).
// Mainly movements/button commands per game tick,
// plus a checksum for internal state consistency.
export function new_ticcmd_t() {
  return {
    forwardmove: 0, // char — *2048 for move
    sidemove: 0, // char — *2048 for move
    angleturn: 0, // short — <<16 for angle delta
    consistancy: 0, // short — checks for net game
    chatchar: 0, // byte
    buttons: 0, // byte
  };
}

// ---- d_event.h button constants ----------------------------------------
// Defined locally (same convention as p_user.js) to avoid a circular import
// g_game -> p_user -> p_mobj -> g_game.
export const BT_ATTACK = 1;
export const BT_USE = 2;
export const BT_CHANGE = 4;
export const BT_SPECIAL = 128;
export const BT_SPECIALMASK = 3;
export const BT_WEAPONSHIFT = 3;
export const BTS_PAUSE = 1;
export const BTS_SAVEGAME = 2;
export const BTS_SAVESHIFT = 2;

// ---- doomdef.h gamestate_t / gameaction_t -------------------------------
// (gamestate/gameaction values live in S.gamestate / S.gameaction, §6.)
export const GS_FULL = 0;
export const GS_TITLE = 1;
export const GS_DEMOSCENE = 2;
export const GS_LEVEL = 3;
export const GS_FINALE = 4;
export const GS_DEMOPAUSE = 5;
// M16a: C's gamestate_t order is NOT used here (see the comment above); the
// intermission state is appended as 6 instead of C's GS_INTERMISSION = 3.
export const GS_INTERMISSION = 6;

export const ga_nothing = 0;
export const ga_loadlevel = 1;
export const ga_newgame = 2;
export const ga_loadgame = 3;
export const ga_savegame = 4;
export const ga_playdemo = 5;
export const ga_screenshot = 6;
export const ga_completed = 7;
export const ga_worlddone = 8;

// port of g_game.c cpars[32] (987-993) — the par time (seconds) for each map,
// index 0 = MAP01. Read by G_DoCompleted (M16c) to compute wminfo.partime.
export const cpars = [
  30, 90, 120, 120, 90, 150, 120, 120, 270, 90, // 1-10
  210, 150, 150, 150, 210, 150, 420, 150, 210, 150, // 11-20
  240, 150, 180, 150, 150, 300, 330, 420, 300, 180, // 21-30
  120, 30, // 31-32
];

// ---- g_game.c movement tables (g_game.c:175-179) ------------------------
// fixed_t in C, but the values are small move units (P_MovePlayer scales by
// <<16); plain numbers here.
export const forwardmove = [0x19, 0x32]; // {25, 50}: walk, run
export const sidemove = [0x18, 0x28]; // {24, 40}
export const angleturn = [640, 1280, 320]; // normal, run, + slow turn
export const MAXPLMOVE = forwardmove[1]; // g_game.c:171
export const SLOWTURNTICS = 6; // g_game.c:179
export const NUMKEYS = 256; // g_game.c:183
export const NUMWEAPONS = 7; // w_dothing.h
export const BACKUPTICS = 12; // d_net.h:49

// ---- g_game.c input state (g_game.c:184-206) ----------------------------
// All static in g_game.c (written by G_Responder / G_BuildTiccmd, read by
// G_BuildTiccmd) -> module-level, not exported, matching C.

// boolean gamekeydown[NUMKEYS] (g_game.c:186).
const gamekeydown = new Array(NUMKEYS).fill(false);

// boolean mousearray[4]; boolean* mousebuttons = &mousearray[1] (g_game.c:187,
// "allow [-1]"). Only indices 0..2 are used (mousebfire/mousebstrafe/
// mousebforward), so a 3-element array stands in for mousearray[1..3].
const mousebuttons = [false, false, false];

// boolean joyarray[5]; boolean* joybuttons = &joyarray[1] (g_game.c:204-205).
// No joystick in the browser: always false.
const joybuttons = [false, false, false, false];

// int joyxmove/joyymove (g_game.c:201-202) — no joystick driver: always 0.
const joyxmove = 0;
const joyymove = 0;

// joyb* config indices (m_misc.c); unused without a joystick.
const joybfire = 0;
const joybstrafe = 0;
const joybuse = 0;
const joybspeed = 0;

// int turnheld (g_game.c:184) — for accelerative turning.
let turnheld = 0;

// mouse values are used once (g_game.c:190-191).
let mousex = 0;
let mousey = 0;

// forward/strafe double-click state (g_game.c:193-198).
let dclicktime = 0;
let dclickstate = 0;
let dclicks = 0;
let dclicktime2 = 0;
let dclickstate2 = 0;
let dclicks2 = 0;

// boolean sendpause/sendsave; int savegameslot (g_game.c:105-106, 206).
let sendpause = false;
let sendsave = false;
let savegameslot = 0;

// short consistancy[MAXPLAYERS][BACKUPTICS] (g_game.c:140).
const consistancy = Array.from({ length: MAXPLAYERS }, () =>
  new Array(BACKUPTICS).fill(0),
);

// int maketic (g_game.c) — written by G_Ticker (M10i), read by G_BuildTiccmd.
let maketic = 0;

// port of m_chat.c HU_dequeueChatChar — chat input is M12; no chat yet.
function HU_dequeueChatChar() {
  return 0; // TODO M12: chat
}

// port of g_game.c G_Responder — M10h subset: key/mouse state only.
// The full C G_Responder also handles chat chars, menu keys and the menu loop
// (M12); those branches are TODO M12. Returns false = "not consumed by the
// menu", like C.
//   ev_keydown/ev_keyup -> gamekeydown[data1] = 1/0
//   ev_mouse            -> mousebuttons[0..2] from the data1 bitmask
//                           (bit0 left=fire, bit1 right=forward, bit2
//                           middle=strafe — 03-PORTING-RULES §7), mousex =
//                           data2, mousey = data3.
export function G_Responder(ev) {
  switch (ev.type) {
    case ev_keydown:
    case ev_keyup:
      gamekeydown[ev.data1] = ev.type === ev_keydown;
      break;
    case ev_mouse: {
      const b = ev.data1;
      mousebuttons[0] = (b & 1) !== 0; // left   = fire  (mousebfire)
      mousebuttons[1] = (b & 4) !== 0; // middle = strafe (mousebstrafe)
      mousebuttons[2] = (b & 2) !== 0; // right  = forward (mousebforward)
      mousex = ev.data2;
      mousey = ev.data3;
      break;
    }
    default:
      break;
  }

  // C (g_game.c:535-551): if (gamestate == GS_LEVEL) the HUD gets first
  // refusal on the event: HU_Responder (chat), then ST_Responder (cheats),
  // then AM_Responder (automap). HU_Responder is the chat stub (hu_stuff.js,
  // TODO: chat) and always returns false; ST_Responder (stub in st_stuff.js,
  // TODO M16: cheats) and AM_Responder (TODO M15) are not wired yet.
  if (S.gamestate === GS_LEVEL) {
    if (HU_Responder(ev)) return true; // chat ate the event
  }

  return false; // not handled (menu is M12)
}

// port of g_game.c G_BuildTiccmd (g_game.c:237-444).
// Reads the key/mouse state (set by G_Responder from the event queue) and
// fills cmd. Single player: base = I_BaseTiccmd() is an empty ticcmd (the
// external-driver case is i_main.c/i_end.c, not ported).
export function G_BuildTiccmd(cmd) {
  let strafe;
  let bstrafe;
  let speed;
  let tspeed;
  let forward;
  let side;

  // base = I_BaseTiccmd(); memcpy(cmd, base, sizeof(*cmd));
  cmd.forwardmove = 0;
  cmd.sidemove = 0;
  cmd.angleturn = 0;
  cmd.consistancy = 0;
  cmd.chatchar = 0;
  cmd.buttons = 0;

  cmd.consistancy = consistancy[consoleplayer][maketic % BACKUPTICS];

  strafe =
    gamekeydown[S.key_strafe] ||
    mousebuttons[S.mousebstrafe] ||
    joybuttons[joybstrafe];
  // C: `speed = gamekeydown[key_speed] || joybuttons[joybspeed]` is an int
  // 0/1 used as an array index. JS `||` yields a boolean, and `arr[false]`
  // is the property "false" (undefined), not arr[0] — so coerce to 0/1.
  speed = (gamekeydown[S.key_speed] || joybuttons[joybspeed]) ? 1 : 0;

  forward = 0;
  side = 0;

  // use two stage accelerative turning
  // on the keyboard and joystick
  if (
    joyxmove < 0 ||
    joyxmove > 0 ||
    gamekeydown[S.key_right] ||
    gamekeydown[S.key_left]
  ) {
    turnheld += S.ticdup;
  } else {
    turnheld = 0;
  }

  if (turnheld < SLOWTURNTICS) {
    tspeed = 2; // slow turn
  } else {
    tspeed = speed;
  }

  // let movement keys cancel each other out
  if (strafe) {
    if (gamekeydown[S.key_right]) {
      side += sidemove[speed];
    }
    if (gamekeydown[S.key_left]) {
      side -= sidemove[speed];
    }
    if (joyxmove > 0) side += sidemove[speed];
    if (joyxmove < 0) side -= sidemove[speed];
  } else {
    if (gamekeydown[S.key_right]) cmd.angleturn -= angleturn[tspeed];
    if (gamekeydown[S.key_left]) cmd.angleturn += angleturn[tspeed];
    if (joyxmove > 0) cmd.angleturn -= angleturn[tspeed];
    if (joyxmove < 0) cmd.angleturn += angleturn[tspeed];
  }

  if (gamekeydown[S.key_up]) {
    forward += forwardmove[speed];
  }
  if (gamekeydown[S.key_down]) {
    forward -= forwardmove[speed];
  }
  if (joyymove < 0) forward += forwardmove[speed];
  if (joyymove > 0) forward -= forwardmove[speed];
  if (gamekeydown[S.key_straferight]) side += sidemove[speed];
  if (gamekeydown[S.key_strafeleft]) side -= sidemove[speed];

  // buttons
  cmd.chatchar = HU_dequeueChatChar();

  if (gamekeydown[S.key_fire] || mousebuttons[S.mousebfire] || joybuttons[joybfire]) {
    cmd.buttons |= BT_ATTACK;
  }

  if (gamekeydown[S.key_use] || joybuttons[joybuse]) {
    cmd.buttons |= BT_USE;
    // clear double clicks if hit use button
    dclicks = 0;
  }

  // chainsaw overrides
  for (let i = 0; i < NUMWEAPONS - 1; i++) {
    if (gamekeydown[0x31 + i]) {
      // '1'+i
      cmd.buttons |= BT_CHANGE;
      cmd.buttons |= i << BT_WEAPONSHIFT;
      break;
    }
  }

  // mouse
  if (mousebuttons[S.mousebforward]) {
    forward += forwardmove[speed];
  }

  // forward double click
  // NOTE: C compares boolean mousebuttons[] against int dclickstate with `!=`
  // (numeric coercion); JS needs loose `!=` for the same semantics.
  if (mousebuttons[S.mousebforward] != dclickstate && dclicktime > 1) {
    dclickstate = mousebuttons[S.mousebforward] ? 1 : 0;
    if (dclickstate) dclicks++;
    if (dclicks === 2) {
      cmd.buttons |= BT_USE;
      dclicks = 0;
    } else {
      dclicktime = 0;
    }
  } else {
    dclicktime += S.ticdup;
    if (dclicktime > 20) {
      dclicks = 0;
      dclickstate = 0;
    }
  }

  // strafe double click
  bstrafe = mousebuttons[S.mousebstrafe] || joybuttons[joybstrafe];
  if (bstrafe != dclickstate2 && dclicktime2 > 1) {
    dclickstate2 = bstrafe ? 1 : 0;
    if (dclickstate2) dclicks2++;
    if (dclicks2 === 2) {
      cmd.buttons |= BT_USE;
      dclicks2 = 0;
    } else {
      dclicktime2 = 0;
    }
  } else {
    dclicktime2 += S.ticdup;
    if (dclicktime2 > 20) {
      dclicks2 = 0;
      dclickstate2 = 0;
    }
  }

  forward += mousey;
  if (strafe) side += mousex * 2;
  else cmd.angleturn -= mousex * 0x8;

  mousex = 0;
  mousey = 0;

  if (forward > MAXPLMOVE) forward = MAXPLMOVE;
  else if (forward < -MAXPLMOVE) forward = -MAXPLMOVE;
  if (side > MAXPLMOVE) side = MAXPLMOVE;
  else if (side < -MAXPLMOVE) side = -MAXPLMOVE;

  cmd.forwardmove += forward;
  cmd.sidemove += side;

  // special buttons
  if (sendpause) {
    sendpause = false;
    cmd.buttons = BT_SPECIAL | BTS_PAUSE;
  }

  if (sendsave) {
    sendsave = false;
    cmd.buttons = BT_SPECIAL | BTS_SAVEGAME | (savegameslot << BTS_SAVESHIFT);
  }
}

// ---- M10i module state (g_game.c statics / m_misc.c globals) --------------

// boolean netgame (g_game.c) — false in M10 (single player). Written by
// G_DoNewGame / netcode (M16). Exported for st_stuff.js (ST_refreshBackground,
// M12f).
export let netgame = false;

// boolean demoplayback / demorecording / netdemo / deathmatch — all false in
// M10. demoplayback/demorecording: M12 (demo); netdemo/deathmatch: M16 (net).
let demoplayback = false;
let demorecording = false;
let netdemo = false;
// Exported for st_stuff.js (ST_updateWidgets / ST_drawWidgets, M12f).
export let deathmatch = false;

// boolean usergame (g_game.c, extern) — true for a human game (G_InitNew);
// set false for a demo (M12). Exported for the M10j main loop.
export let usergame = false;

// M16i: setter for usergame — d_main.c D_DoAdvanceDemo (ported in d_main.js)
// sets usergame = false ("no save / end game here"). ES module imports are live
// bindings but not assignable from the importing side, so d_main.js calls this
// (same pattern as setMenuactive in m_menu.js).
export function setUsergame(v) {
  usergame = v;
}

// boolean automapactive / viewactive (g_game.c) — M12 (automap / view toggle).
// automapactive is exported for st_stuff.js (ST_Drawer, M12f).
export let automapactive = false;
let viewactive = false;

// boolean respawnparm / fastparm / nomonsters (m_misc.c command-line options,
// extern) — false in M10; M16 wires the -respawn/-fast/-nomonsters params.
let respawnparm = false;
export let fastparm = false;
let nomonsters = false;

// int d_skill / d_episode / d_map (g_game.c) — the skill / episode / map a
// deferred new game will start with. G_DeferedInitNew (called by the menu's
// M_ChooseSkill / M_VerifyNightmare and the command line) sets them and
// gameaction = ga_newgame; G_DoNewGame reads them on the next tic.
let d_skill = 0;
let d_episode = 1;
let d_map = 1;

// int gameepisode (m_misc.c, extern) — the episode G_InitNew loads; G_DoLoadLevel
// passes it to P_SetupLevel. Default 1 (episode 1).
export let gameepisode = 1;

// int displayplayer (g_game.c) — whose viewpoint is rendered; G_DoLoadLevel sets
// it to consoleplayer. M10j's D_Display reads it.
export let displayplayer = 0;

// int levelstarttic (g_game.c) — gametic at level load, for par-time calc (M12).
let levelstarttic = 0;

// int starttime (g_game.c) — I_GetTime() at level load (timing bar, M12).
// TODO M12: I_GetTime (i_system.js) does not exist yet.
let starttime = 0;

// gamestate_t wipegamestate — C: d_main.c:188 `gamestate_t wipegamestate =
// GS_DEMOSCREEN;`. G_DoLoadLevel forces a wipe (-1) when reloading a level;
// M10j's D_Display reads it. (The port's enum names the demo state
// GS_DEMOSCENE; C's GS_DEMOSCREEN.)
export let wipegamestate = GS_DEMOSCENE;

// port of d_net.c `ticcmd_t netcmds[MAXPLAYERS][BACKUPTICS]` (d_net.c:62).
// Single player: d_main.c builds each ticcmd into
// netcmds[consoleplayer][maketic%BACKUPTICS] (d_main.c:379) and G_Ticker copies
// netcmds[i][buf] into players[i].cmd (g_game.c:648).
export const netcmds = Array.from({ length: MAXPLAYERS }, () =>
  Array.from({ length: BACKUPTICS }, () => new_ticcmd_t()),
);

// #define TURBOTHRESHOLD 0x32 (g_game.c) — turbo-cheat forwardmove threshold.
const TURBOTHRESHOLD = 0x32;

// doomdef.h MAXHEALTH.
export const MAXHEALTH = 100;

// w_inventory.h weapontype_t (first two entries; defined locally, same
// convention as the BT_* constants above — p_user.js keeps its own copies).
const wp_fist = 0;
const wp_pistol = 1;

// doomdef.h ammotype_t: am_clip = 0, NUMAMMO = 4 (defined locally, same
// convention as the wp_* constants above).
const am_clip = 0;
const NUMAMMO = 4;

// p_user.c: int maxammo[NUMAMMO] = {200,50,300,50}; — copied into every
// player by G_PlayerReborn.
const maxammo = [200, 50, 300, 50];

// doomdef.h gamemode_t (defined locally; p_user.js keeps its own copies).
const shareware = 0;
const commercial = 2;
const retail = 3;

// port of g_game.c G_DoLoadLevel (445-503).
// Sets up the sky, resets the players, loads the level geometry + spawns the
// mapthings, and clears the ticcmd-building state.
export function G_DoLoadLevel() {
  // Set the sky map. First thing, we have a dummy sky texture name, a flat.
  // C: skyflatnum = R_FlatNumForName (SKYFLATNAME); — SKYFLATNAME is "F_SKY1".
  setSkyflatnum(R_FlatNumForName('F_SKY1'));

  // DOOM determines the sky texture to be used depending on the current
  // episode, and the game version.
  // C also checks pack_tnt / pack_plut here — TODO M16 (episode packs).
  if (S.gamemode === commercial) {
    let skytexture = R_TextureNumForName('SKY3');
    if (S.gamemap < 12) skytexture = R_TextureNumForName('SKY1');
    else if (S.gamemap < 21) skytexture = R_TextureNumForName('SKY2');
    setSkytexture(skytexture);
  }

  levelstarttic = S.gametic; // for time calculation

  if (wipegamestate === GS_LEVEL) wipegamestate = -1; // force a wipe

  S.gamestate = GS_LEVEL;

  for (let i = 0; i < MAXPLAYERS; i++) {
    if (playeringame[i] && players[i] && players[i].playerstate === PST_DEAD)
      players[i].playerstate = PST_REBORN;
    // C: memset (players[i].frags, 0, sizeof(players[i].frags)); — no frags
    // field yet; TODO M16 (multiplayer scoring).
  }

  // C: P_SetupLevel (gameepisode, gamemap, 0, gameskill);
  P_SetupLevel(gameepisode, S.gamemap, 0, S.gameskill);

  // C: P_SetupLevel's mapthing spawn loop (p_setup.c 307-346) — the port keeps
  // spawning out of P_SetupLevel (M10f), so G_DoLoadLevel runs it here:
  // player starts go through P_SpawnPlayer (which creates players[] entries),
  // monsters/items through the doomednum match. Skill filtering and the
  // totalkills / totalitems counting happen inside P_SpawnMapThing (M14b).
  // M14b: C resets totalkills / totalitems in P_SetupLevel (p_setup.c:594);
  // the port resets them here, right before the spawn loop, because the loop
  // (and the counting) lives here instead of in P_SetupLevel.
  S.totalkills = 0;
  S.totalitems = 0;
  for (const mt of mapthings) P_SpawnMapThing(mt);

  // C calls ST_Start / HU_Start from P_SpawnPlayer (p_mobj.c:694-699) when
  // the console player's start is spawned. p_mobj.js cannot import st_stuff.js
  // (st_stuff reads NUMCARDS from p_mobj at module top level -> TDZ in the
  // cycle), so the calls live here, right after the spawn loop that spawns
  // the console player. C order: ST_Start (p_mobj.c:696) then HU_Start
  // (p_mobj.c:698).
  if (playeringame[consoleplayer]) {
    ST_Start();
    HU_Start();
  }

  displayplayer = consoleplayer; // view the guy you are playing
  // C: starttime = I_GetTime (); — TODO M12: I_GetTime does not exist yet.
  S.gameaction = ga_nothing;
  // C: Z_CheckHeap (); — no z_zone (R12); nothing to check.

  // clear cmd building stuff
  gamekeydown.fill(false);
  // C: joyxmove = joyymove = 0; — no joystick driver: already const 0.
  mousex = 0;
  mousey = 0;
  sendpause = false;
  sendsave = false;
  S.paused = false;
  mousebuttons.fill(false);
  joybuttons.fill(false);
}

// port of g_game.c G_InitNew (1365-1484).
// Can be called by the startup code or the menu task; consoleplayer,
// displayplayer, playeringame[] should be set.
export function G_InitNew(skill, episode, map) {
  if (S.paused) {
    S.paused = false;
    // C: S_ResumeSound (); — TODO M15 (sound).
  }

  if (skill > sk_nightmare) skill = sk_nightmare;

  // This was quite messy with SPECIAL and commented parts. Supposedly hacks to
  // make the latest edition work. It might not work properly.
  if (episode < 1) episode = 1;

  if (S.gamemode === retail) {
    if (episode > 4) episode = 4;
  } else if (S.gamemode === shareware) {
    if (episode > 1) episode = 1; // only start episode 1 on shareware
  } else {
    if (episode > 3) episode = 3;
  }

  if (map < 1) map = 1;

  if (map > 9 && S.gamemode !== commercial) map = 9;

  M_ClearRandom();

  if (skill === sk_nightmare || respawnparm) S.respawnmonsters = true;
  else S.respawnmonsters = false;

  // fast monsters / nightmare transition: adjust the sergeant states + the
  // three "shot" mobj speeds. NOTE: reads the OLD S.gameskill (the transition
  // check) before it is overwritten below.
  if (fastparm || (skill === sk_nightmare && S.gameskill !== sk_nightmare)) {
    for (let i = S_SARG_RUN1; i <= S_SARG_PAIN2; i++) states[i].tics >>= 1;
    mobjinfo[MT_BRUISERSHOT].speed = 20 * FRACUNIT;
    mobjinfo[MT_HEADSHOT].speed = 20 * FRACUNIT;
    mobjinfo[MT_TROOPSHOT].speed = 20 * FRACUNIT;
  } else if (skill !== sk_nightmare && S.gameskill === sk_nightmare) {
    for (let i = S_SARG_RUN1; i <= S_SARG_PAIN2; i++) states[i].tics <<= 1;
    mobjinfo[MT_BRUISERSHOT].speed = 15 * FRACUNIT;
    mobjinfo[MT_HEADSHOT].speed = 10 * FRACUNIT;
    mobjinfo[MT_TROOPSHOT].speed = 10 * FRACUNIT;
  }

  // force players to be initialized upon first level load
  // C: players[] is a static array; the JS entries are created on demand (as
  // in P_SpawnPlayer) so the PST_REBORN flag forces G_PlayerReborn on the
  // first P_SpawnPlayer of each player.
  for (let i = 0; i < MAXPLAYERS; i++) {
    if (!players[i]) players[i] = new_player_t();
    players[i].playerstate = PST_REBORN;
  }

  usergame = true; // will be set false if a demo
  S.paused = false;
  demoplayback = false;
  automapactive = false;
  viewactive = true;
  gameepisode = episode;
  S.gamemap = map;
  S.gameskill = skill;

  viewactive = true;

  // set the sky map for the episode
  if (S.gamemode === commercial) {
    let skytexture = R_TextureNumForName('SKY3');
    if (S.gamemap < 12) skytexture = R_TextureNumForName('SKY1');
    else if (S.gamemap < 21) skytexture = R_TextureNumForName('SKY2');
    setSkytexture(skytexture);
  } else {
    switch (episode) {
      case 1:
        setSkytexture(R_TextureNumForName('SKY1'));
        break;
      case 2:
        setSkytexture(R_TextureNumForName('SKY2'));
        break;
      case 3:
        setSkytexture(R_TextureNumForName('SKY3'));
        break;
      case 4: // Special Edition sky
        setSkytexture(R_TextureNumForName('SKY4'));
        break;
      default:
        break;
    }
  }

  G_DoLoadLevel();
}

// port of g_game.c G_DoReborn (924-966).
export function G_DoReborn(playernum) {
  if (!netgame) {
    // reload the level from scratch
    S.gameaction = ga_loadlevel;
  } else {
    // C: netgame respawn — dissociate the corpse (mo->player = NULL),
    // G_DeathMatchSpawnPlayer / G_CheckSpot + playerstarts[] + P_SpawnPlayer,
    // teleport fog (MT_TFOG). TODO M16 (netgame). netgame is false in M10.
  }
}

// port of g_game.c G_ExitLevel (1002-1006). Called by P_UseSpecialLine case 11
// (the exit switch) and the other exit paths. M11o: needed so the exit switch
// sets S.gameaction = ga_completed.
export function G_ExitLevel() {
  // C: secretexit = false;
  S.secretexit = false;
  S.gameaction = ga_completed;
}

// port of g_game.c G_SecretExitLevel (1008-1018). "Here's for the german
// edition." — the secret exit leading to MAP31. C branches on
// `gamemode == commercial`; gamemode is always commercial in this port, so the
// condition reduces to the MAP31 lump check. // C: non-commercial branch not
// ported.
export function G_SecretExitLevel() {
  // C: if ((gamemode == commercial) && (W_CheckNumForName("map31") < 0))
  //      secretexit = false;
  //    else
  //      secretexit = true;
  if (W_CheckNumForName('MAP31') < 0) S.secretexit = false;
  else S.secretexit = true;
  S.gameaction = ga_completed;
}

// port of g_game.c G_PlayerFinishLevel (779-792). Clears the player's powerups,
// keys and visual effects at the end of a level. Called by G_DoCompleted (M16c)
// for every player in the game.
export function G_PlayerFinishLevel(player) {
  const p = players[player];
  // C: memset (p->powers, 0, sizeof (p->powers));
  p.powers.fill(0);
  // C: memset (p->cards, 0, sizeof (p->cards));
  p.cards.fill(0);
  // C: p->mo->flags &= ~MF_SHADOW; — cancel invisibility
  p.mo.flags &= ~MF_SHADOW;
  // C: p->extralight = 0; — cancel gun flashes
  p.extralight = 0;
  // C: p->fixedcolormap = 0; — cancel ir gogles
  p.fixedcolormap = 0;
  // C: p->damagecount = 0; — no palette changes
  p.damagecount = 0;
  // C: p->bonuscount = 0;
  p.bonuscount = 0;
}

// port of g_game.c G_DoCompleted (1020-1141). Commercial path only: the
// `gamemode != commercial` switch (gamemap 8 -> ga_victory, gamemap 9 ->
// didsecret) and the two `#if 0` blocks after it are dead / non-commercial
// code and not ported. // C: non-commercial branch not ported.
export function G_DoCompleted() {
  S.gameaction = ga_nothing;

  for (let i = 0; i < MAXPLAYERS; i++)
    if (playeringame[i]) G_PlayerFinishLevel(i); // take away cards and stuff

  // C: if (automapactive) AM_Stop (); — automap close is not ported (AM_Stop
  // is a M15 TODO); automapactive is forced false below anyway.

  S.wminfo.didsecret = players[consoleplayer].didsecret;
  S.wminfo.epsd = gameepisode - 1;
  S.wminfo.last = S.gamemap - 1;

  // wminfo.next is 0 biased, unlike gamemap
  // C: if (gamemode == commercial) — gamemode is always commercial here.
  if (S.secretexit) {
    switch (S.gamemap) {
      case 15:
        S.wminfo.next = 30;
        break;
      case 31:
        S.wminfo.next = 31;
        break;
    }
  } else {
    switch (S.gamemap) {
      case 31:
      case 32:
        S.wminfo.next = 15;
        break;
      default:
        S.wminfo.next = S.gamemap;
    }
  }

  S.wminfo.maxkills = S.totalkills;
  S.wminfo.maxitems = S.totalitems;
  S.wminfo.maxsecret = S.totalsecret;
  S.wminfo.maxfrags = 0;
  // C: commercial: wminfo.partime = 35*cpars[gamemap-1];
  // C: non-commercial branch not ported (35*pars[gameepisode][gamemap]).
  S.wminfo.partime = 35 * cpars[S.gamemap - 1];
  S.wminfo.pnum = consoleplayer;

  for (let i = 0; i < MAXPLAYERS; i++) {
    S.wminfo.plyr[i].in = playeringame[i];
    // C reads players[i] unconditionally (static zero-init array); in JS the
    // entries are created on demand, so a never-spawned slot keeps the zeroed
    // wminfo defaults.
    if (players[i]) {
      S.wminfo.plyr[i].skills = players[i].killcount;
      S.wminfo.plyr[i].sitems = players[i].itemcount;
      S.wminfo.plyr[i].ssecret = players[i].secretcount;
      S.wminfo.plyr[i].stime = S.leveltime;
      // C: memcpy (wminfo.plyr[i].frags, players[i].frags, sizeof(frags));
      S.wminfo.plyr[i].frags = players[i].frags.slice();
    }
  }

  S.gamestate = GS_INTERMISSION;
  // C: viewactive = false; automapactive = false; — in this port both are
  // module-level lets in g_game.js (the C globals), not S fields; G_DoLoadLevel
  // sets them the same way.
  automapactive = false;
  viewactive = false;

  // C: if (statcopy) memcpy (statcopy, &wminfo, sizeof(wminfo)); — statcopy is
  // the -statcopy debug dump, not ported.

  WI_Start(S.wminfo);
}

// port of g_game.c G_WorldDone (1147-1169). Called by the intermission
// (WI_End) when the player is done looking at the stats: moves on to the next
// world (level) or the finale.
export function G_WorldDone() {
  // C: gameaction = ga_worlddone;
  S.gameaction = ga_worlddone;

  // C: if (secretexit) players[consoleplayer].didsecret = true;
  if (S.secretexit) players[consoleplayer].didsecret = true;

  // C: if (gamemode == commercial) { switch (gamemap) { case 15/31 (secret
  // only), 6, 11, 20, 30: F_StartFinale (); } } — gamemode is always
  // commercial here. // C: non-commercial branch not ported.
  switch (S.gamemap) {
    case 15:
    case 31:
      if (!S.secretexit) break;
      // fall through: secret exits of 15/31 hit the finale cases too
    case 6:
    case 11:
    case 20:
    case 30:
      // C: F_StartFinale (); — TODO finale (not in scope): F_StartFinale is
      // not ported, so the finale maps do nothing here. MAP01 -> MAP02 must
      // just work (G_DoWorldDone below).
      break;
  }
}

// port of g_game.c G_DoWorldDone (1171-1178). Loads the next level after the
// intermission / finale.
export function G_DoWorldDone() {
  // C: gamestate = GS_LEVEL;
  S.gamestate = GS_LEVEL;
  // C: gamemap = wminfo.next+1; — wminfo.next is 0-biased
  S.gamemap = S.wminfo.next + 1;
  // C: G_DoLoadLevel ();
  G_DoLoadLevel();
  // C: gameaction = ga_nothing;
  S.gameaction = ga_nothing;
  // C: viewactive = true; — module-level let (the C global), as in
  // G_DoCompleted / G_DoLoadLevel.
  viewactive = true;
}

// port of g_game.c G_DeferedInitNew (1332-1343). The menu (M_ChooseSkill /
// M_VerifyNightmare) and the command line call this to defer a new game: it
// records skill / episode / map and sets gameaction = ga_newgame; G_Ticker
// dispatches it to G_DoNewGame on the next tic.
export function G_DeferedInitNew(skill, episode, map) {
  // C: d_skill = skill; d_episode = episode; d_map = map;
  d_skill = skill;
  d_episode = episode;
  d_map = map;
  // C: gameaction = ga_newgame;
  S.gameaction = ga_newgame;
}

// port of g_game.c G_DoNewGame (1346-1358). Runs from G_Ticker's ga_newgame
// case. C's demoplayback / netdemo / netgame / deathmatch resets are skipped
// (no demos / netgame / deathmatch in this port).
export function G_DoNewGame() {
  // C: playeringame[1] = playeringame[2] = playeringame[3] = 0;
  playeringame[1] = false;
  playeringame[2] = false;
  playeringame[3] = false;
  // C: respawnparm = false; fastparm = false; nomonsters = false;
  respawnparm = false;
  fastparm = false;
  nomonsters = false;
  // C: consoleplayer = 0;
  consoleplayer = 0;
  // C: G_InitNew (d_skill, d_episode, d_map); — loads the level (G_DoLoadLevel)
  G_InitNew(d_skill, d_episode, d_map);
  // C: gameaction = ga_nothing;
  S.gameaction = ga_nothing;
}

// port of g_game.c G_Ticker (605-760).
// M10: single player. The gameaction switch handles ga_loadlevel / ga_newgame
// (stub until M16m) / ga_completed (M16c) / ga_worlddone (M16d); the GS_LEVEL
// case calls P_Ticker + ST_Ticker + HU_Ticker (M12g/M12j); AM_Ticker (M15)
// TODO. M16d: the gamestate switch adds GS_INTERMISSION -> WI_Ticker and
// GS_DEMOSCENE -> D_PageTicker.
export function G_Ticker() {
  let i;
  let buf;

  // do player reborns if needed
  for (i = 0; i < MAXPLAYERS; i++)
    if (playeringame[i] && players[i] && players[i].playerstate === PST_REBORN)
      G_DoReborn(i);

  // do things to change the game state
  while (S.gameaction !== ga_nothing) {
    switch (S.gameaction) {
      case ga_loadlevel:
        G_DoLoadLevel();
        break;
      case ga_newgame:
        // C: G_DoNewGame ();
        G_DoNewGame();
        break;
      case ga_completed:
        G_DoCompleted();
        break;
      case ga_worlddone:
        // C: G_DoWorldDone (); — M16d.
        G_DoWorldDone();
        break;
      default:
        // C: ga_loadgame/ga_savegame/ga_playdemo/ga_victory/ga_screenshot —
        // TODO M12 (demo) / M16 (save, victory, screenshot). Reset to avoid
        // an infinite loop.
        S.gameaction = ga_nothing;
        break;
    }
  }

  // get commands, check consistancy, and build new consistancy check
  buf = Math.floor(S.gametic / S.ticdup) % BACKUPTICS;

  for (i = 0; i < MAXPLAYERS; i++) {
    if (playeringame[i] && players[i]) {
      const cmd = players[i].cmd;

      // C: memcpy (cmd, &netcmds[i][buf], sizeof(ticcmd_t));
      Object.assign(cmd, netcmds[i][buf]);

      // C: if (demoplayback) G_ReadDemoTiccmd (cmd); — TODO M12 (demo).
      // C: if (demorecording) G_WriteDemoTiccmd (cmd); — TODO M12 (demo).

      // check for turbo cheats
      // Unreachable in M10: G_BuildTiccmd clamps forwardmove to MAXPLMOVE (50)
      // and TURBOTHRESHOLD is 50, so `> TURBOTHRESHOLD` never fires.
      // TODO M16: player_names[] + player_t.message for the turbo message.
      if (
        cmd.forwardmove > TURBOTHRESHOLD &&
        !(S.gametic & 31) &&
        ((S.gametic >> 5) & 3) === i
      ) {
        // C: sprintf (turbomessage, "%s is turbo!", player_names[i]);
        // players[consoleplayer].message = turbomessage;
      }

      // C: if (netgame && !netdemo && !(gametic%ticdup)) { consistancy check
      // (I_Error on mismatch; consistancy[i][buf] = mo->x or rndindex); }
      // TODO M16 (netgame): the whole consistency block. netgame is false in
      // M10, so it never runs.
    }
  }

  // check for special buttons
  for (i = 0; i < MAXPLAYERS; i++) {
    if (playeringame[i] && players[i]) {
      if (players[i].cmd.buttons & BT_SPECIAL) {
        switch (players[i].cmd.buttons & BT_SPECIALMASK) {
          case BTS_PAUSE:
            // C: paused ^= 1; if (paused) S_PauseSound (); else S_ResumeSound ();
            S.paused = !S.paused;
            // M15: wired (C g_game.c:710-712). S_PauseSound/S_ResumeSound are
            // music stubs until M17 (mus_playing is always null).
            if (S.paused) S_PauseSound();
            else S_ResumeSound();
            break;

          case BTS_SAVEGAME:
            // C: savedescription / savegameslot = (buttons & BTS_SAVEMASK) >>
            // BTS_SAVESHIFT; gameaction = ga_savegame;
            // TODO M16 (savegames). Unreachable in M10 (sendsave is only set by
            // the M16 menu).
            break;
        }
      }
    }
  }

  // do main actions
  switch (S.gamestate) {
    case GS_LEVEL:
      P_Ticker();
      ST_Ticker();
      // C: AM_Ticker (); — TODO M15 (automap).
      HU_Ticker();
      break;

    case GS_INTERMISSION:
      // C: WI_Ticker (); — M16d wires it; the real body arrives in M16e-M16h
      // (currently a stub in wi_stuff.js).
      WI_Ticker();
      break;

    // C: case GS_FINALE: F_Ticker (); — TODO finale (not in scope).

    case GS_DEMOSCENE:
      // C: case GS_DEMOSCREEN: D_PageTicker ();
      D_PageTicker();
      break;

    default:
      break;
  }
}

// port of g_game.c G_PlayerReborn (800-896).
// Called after a player dies (via P_SpawnPlayer on the level reload): almost
// everything is cleared and initialized.
export function G_PlayerReborn(player) {
  // C: players[] is a static array; create the player_t on demand (as in
  // P_SpawnPlayer).
  let p = players[player];
  if (!p) p = players[player] = new_player_t();

  // C: memcpy (frags, players[player].frags, sizeof(frags)); — frags survive
  // the rebirth (M16 multiplayer scoring uses them).
  const frags = p.frags;
  const killcount = p.killcount;
  const itemcount = p.itemcount;
  const secretcount = p.secretcount;

  // C: p = &players[player]; memset (p, 0, sizeof(*p));
  // Reset every field in place (keeps the object reference; new_player_t()'s
  // defaults are the C zero-init values).
  Object.assign(p, new_player_t());

  // C: memcpy (players[player].frags, frags, sizeof(players[player].frags));
  // (new_player_t() allocated a fresh zero array, so the saved one is restored.)
  p.frags = frags;
  p.killcount = killcount;
  p.itemcount = itemcount;
  p.secretcount = secretcount;

  p.usedown = 1; // C: p->usedown = p->attackdown = true; (don't do anything
  p.attackdown = 1; // immediately)
  p.playerstate = PST_LIVE;
  p.health = MAXHEALTH;
  p.readyweapon = wp_pistol; // C: p->readyweapon = p->pendingweapon = wp_pistol;
  p.pendingweapon = wp_pistol;
  p.weaponowned[wp_fist] = true;
  p.weaponowned[wp_pistol] = true;
  // C: p->ammo[am_clip] = 50;
  p.ammo[am_clip] = 50;
  // C: for (i=0 ; i<NUMAMMO ; i++) p->maxammo[i] = maxammo[i];
  for (let i = 0; i < NUMAMMO; i++) p.maxammo[i] = maxammo[i];
}