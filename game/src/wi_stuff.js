// port of wi_stuff.c (M16)
// Intermission screen. M16a created stubs; M16e fills in the statics,
// WI_loadData, WI_initVariables and WI_Start. WI_Ticker / WI_Drawer / WI_End
// and the stats are filled in by M16f-M16h. g_game.js imports WI_Start; the
// import cycle g_game <-> wi_stuff is fine in ES modules as long as neither
// module calls into the other at module top level.

import { W_CacheLumpName } from './w_wad.js';
import { MAXPLAYERS } from './tables.js';
import { V_DrawPatch, patchHeader } from './v_video.js';
import { SCREENWIDTH, SCREENHEIGHT } from './i_video.js';
// M16g: WI_updateStats plays the stat-count sfx; WI_checkForAccelerate reads
// the player cmd/buttons. M16h: WI_Ticker starts the intermission music
// (S_ChangeMusic, s_sound.js stub until M17) and WI_updateNoState calls
// G_WorldDone (g_game.js). The g_game <-> wi_stuff import cycle is fine:
// both sides only call each other at run time, never at module top level.
import { S_StartSound, S_ChangeMusic } from './s_sound.js';
import { sfx_pistol, sfx_barexp, sfx_sgcock, mus_dm2int } from './gen/sounds.js';
import { players, playeringame, BT_ATTACK, BT_USE, G_WorldDone } from './g_game.js';

// stateenum_t (wi_stuff.c): the intermission state machine.
const NoState = -1;
const StatCount = 0;
const ShowNextLoc = 1;

// #define WI_TITLEY 2 (wi_stuff.c:80)
const WI_TITLEY = 2;

// doomdef.h: TICRATE = 35 (same local const as p_inter.js / st_stuff.js).
const TICRATE = 35;

// #define SHOWNEXTLOCDELAY 4 (wi_stuff.c:299)
const SHOWNEXTLOCDELAY = 4;

// wi_stuff.c:84-88, 285: single-player stats screen layout.
const SP_STATSX = 50;
const SP_STATSY = 50;
const SP_TIMEX = 16;
const SP_TIMEY = SCREENHEIGHT - 32;
const FB = 0;

// ---- statics (wi_stuff.c 300-400) ----

// used to accelerate or skip a stage
let acceleratestage = 0;

// single-player stat counting state (wi_stuff.c:310: static int sp_state = 1;)
let sp_state = 1;

// wbs->pnum
let me = 0;

// specifies current state
let state = NoState;

// contains information passed into intermission
let wbs = null;

// wbs->plyr[]
let plrs = null;

// used for general timing
let cnt = 0;

// used for timing of background animation
let bcnt = 0;

// signals to refresh everything for one frame
let firstrefresh = 0;

const cnt_kills = new Array(MAXPLAYERS).fill(0);
const cnt_items = new Array(MAXPLAYERS).fill(0);
const cnt_secret = new Array(MAXPLAYERS).fill(0);
let cnt_time = 0;
let cnt_par = 0;
let cnt_pause = 0;

// # of commercial levels
let NUMCMAPS = 0;

// ---- graphics (wi_stuff.c 344-400) ----
// A patch is the lump bytes from W_CacheLumpName (a Uint8Array view into the
// WAD); V_DrawPatch reads the picture header straight off those bytes.

// background (map of levels).
let bg = null;

// %, : graphics
let percent = null;
let colon = null;

// 0-9 graphic
const num = new Array(10).fill(null);

// minus sign
let wiminus = null;

// "Finished!" graphics
let finished = null;

// "Entering" graphic
let entering = null;

// "secret"
let sp_secret = null;

// "Kills", "Scrt", "Items"
let kills = null;
let secret = null;
let items = null;

// Time sucks.
let time = null;
let par = null;
let sucks = null;

// Name graphics of each level (centered)
let lnames = null;

// C: deathmatch/netgame-only patches (yah, splat, frags, killers, victims,
// total, star, bstar, p[], bp[]) not ported — the single-player commercial
// intermission does not display them.

// ---- code ----

// port of wi_stuff.c WI_loadData (wi_stuff.c:1538): cache the intermission
// graphics. Commercial (Doom II) branch only.
function WI_loadData() {
  let i;
  let name;

  // background: commercial uses INTERPIC (C: strcpy(name, "INTERPIC"))
  name = 'INTERPIC';
  bg = W_CacheLumpName(name);
  V_DrawPatch(0, 0, 1, bg);

  // commercial level names: CWILV00..CWILV31
  NUMCMAPS = 32;
  lnames = new Array(NUMCMAPS);
  for (i = 0; i < NUMCMAPS; i++) {
    name = 'CWILV' + String(i).padStart(2, '0');
    lnames[i] = W_CacheLumpName(name);
  }
  // C: non-commercial branch (WIMAP%d, WILV%d%d, WIURH0/1, WISPLAT, WIA
  // animations) not ported — gamemode is always commercial.

  // More hacks on minus sign.
  wiminus = W_CacheLumpName('WIMINUS');

  for (i = 0; i < 10; i++) {
    // numbers 0-9
    num[i] = W_CacheLumpName('WINUM' + i);
  }

  // percent sign
  percent = W_CacheLumpName('WIPCNT');

  // "finished"
  finished = W_CacheLumpName('WIF');

  // "entering"
  entering = W_CacheLumpName('WIENTER');

  // "kills"
  kills = W_CacheLumpName('WIOSTK');

  // "scrt"
  secret = W_CacheLumpName('WIOSTS');

  // "secret"
  sp_secret = W_CacheLumpName('WISCRT2');

  // "items" (C: french / netgame variants not ported)
  items = W_CacheLumpName('WIOSTI');

  // ":"
  colon = W_CacheLumpName('WICOLON');

  // "time"
  time = W_CacheLumpName('WITIME');

  // "sucks"
  sucks = W_CacheLumpName('WISUCKS');

  // "par"
  par = W_CacheLumpName('WIPAR');

  // C: deathmatch/netgame-only lumps (WIFRGS, WIKILRS, WIVCTMS, WIMSTT,
  // STFST01, STFDEAD0, STPB0-3, WIBP1-4) not ported — the single-player
  // commercial intermission does not display them.
}

// port of wi_stuff.c WI_slamBackground (wi_stuff.c:406): show the
// intermission background. C memcpy's the back buffer (screens[1], where
// WI_loadData drew INTERPIC) onto the front buffer (screens[0]) and calls
// V_MarkRect; this port has no dirty-box tracking (I_FinishUpdate redraws
// the whole screen every frame), so draw INTERPIC straight into screens[0].
export function WI_slamBackground() {
  V_DrawPatch(0, 0, 0, bg);
}

// port of wi_stuff.c WI_drawLF (wi_stuff.c:421): draws "<Levelname> Finished!"
export function WI_drawLF() {
  let y = WI_TITLEY;

  // draw <LevelName>
  V_DrawPatch(
    ((SCREENWIDTH - patchHeader(lnames[wbs.last]).width) / 2) | 0,
    y,
    0,
    lnames[wbs.last]
  );

  // draw "Finished!"
  y += ((5 * patchHeader(lnames[wbs.last]).height) / 4) | 0;

  V_DrawPatch(
    ((SCREENWIDTH - patchHeader(finished).width) / 2) | 0,
    y,
    0,
    finished
  );
}

// port of wi_stuff.c WI_drawEL (wi_stuff.c:439): draws "Entering <LevelName>"
export function WI_drawEL() {
  let y = WI_TITLEY;

  // draw "Entering"
  V_DrawPatch(
    ((SCREENWIDTH - patchHeader(entering).width) / 2) | 0,
    y,
    0,
    entering
  );

  // draw level
  y += ((5 * patchHeader(lnames[wbs.next]).height) / 4) | 0;

  V_DrawPatch(
    ((SCREENWIDTH - patchHeader(lnames[wbs.next]).width) / 2) | 0,
    y,
    0,
    lnames[wbs.next]
  );
}

// port of wi_stuff.c WI_drawNum (wi_stuff.c:611): draw n with `digits`
// digits (digits < 0 = as many as n needs, 1 for zero), right-aligned so the
// last digit ends at x; returns the x where the number starts.
export function WI_drawNum(x, y, n, digits) {
  const fontwidth = patchHeader(num[0]).width;
  let neg;
  let temp;

  if (digits < 0) {
    if (!n) {
      // make variable-length zeros 1 digit long
      digits = 1;
    } else {
      // figure out # of digits in #
      digits = 0;
      temp = n;

      while (temp) {
        temp = (temp / 10) | 0;
        digits++;
      }
    }
  }

  neg = n < 0;
  if (neg) n = -n;

  // if non-number, do not draw it
  if (n == 1994) return 0;

  // draw the new number
  while (digits--) {
    x -= fontwidth;
    V_DrawPatch(x, y, 0, num[n % 10]);
    n = (n / 10) | 0;
  }

  // draw a minus sign if necessary
  if (neg) {
    x -= 8;
    V_DrawPatch(x, y, 0, wiminus);
  }

  return x;
}

// port of wi_stuff.c WI_drawPercent (wi_stuff.c:676)
export function WI_drawPercent(x, y, p) {
  if (p < 0) return;

  V_DrawPatch(x, y, 0, percent);
  WI_drawNum(x, y, p, -1);
}

// port of wi_stuff.c WI_drawTime (wi_stuff.c:694): display level completion
// time and par, or "sucks" message if overflow.
export function WI_drawTime(x, y, t) {
  let div;
  let n;

  if (t < 0) return;

  if (t <= 61 * 59) {
    div = 1;

    do {
      n = ((t / div) | 0) % 60;
      x = WI_drawNum(x, y, n, 2) - patchHeader(colon).width;
      div *= 60;

      // draw
      if (div == 60 || ((t / div) | 0)) V_DrawPatch(x, y, 0, colon);
    } while ((t / div) | 0);
  } else {
    // "sucks"
    V_DrawPatch(x - patchHeader(sucks).width, y, 0, sucks);
  }
}

// port of wi_stuff.c WI_initNoState (wi_stuff.c:749): the "no state" screen
// after the stats finish — a 10-tic pause before G_WorldDone.
function WI_initNoState() {
  state = NoState;
  acceleratestage = 0;
  cnt = 10;

  // C: WI_initAnimatedBack(); — commercial has no animated background
  // (WI_initAnimatedBack / WI_updateAnimatedBack / WI_drawAnimatedBack
  // return early in commercial, M16h skips them).
}

// port of wi_stuff.c WI_updateNoState (wi_stuff.c:737): count down the 10
// tics, then leave the intermission and tell g_game the world is done.
function WI_updateNoState() {
  // C: WI_updateAnimatedBack(); — commercial: no animated background.

  if (!--cnt) {
    WI_End();
    G_WorldDone();
  }
}

// static boolean snl_pointeron = false; (wi_stuff.c:748) — the "Entering
// <level>" arrow blink flag.
let snl_pointeron = false;

// port of wi_stuff.c WI_initShowNextLoc (wi_stuff.c:752): the "Entering
// <level>" screen, shown for SHOWNEXTLOCDELAY * TICRATE tics.
function WI_initShowNextLoc() {
  state = ShowNextLoc;
  acceleratestage = 0;
  cnt = SHOWNEXTLOCDELAY * TICRATE;

  // C: WI_initAnimatedBack(); — commercial: no animated background.
}

// port of wi_stuff.c WI_updateShowNextLoc (wi_stuff.c:761): blink the arrow
// and leave for the NoState screen when the delay is over or the player
// accelerates.
function WI_updateShowNextLoc() {
  // C: WI_updateAnimatedBack(); — commercial: no animated background.

  if (!--cnt || acceleratestage) WI_initNoState();
  else snl_pointeron = (cnt & 31) < 20;
}

// port of wi_stuff.c WI_drawShowNextLoc (wi_stuff.c:769): draw the
// intermission background and "Entering <level>". Commercial: no splat map,
// no animated background; the EL is drawn unless the next map is MAP31
// (wbs->next == 30, 0-based).
function WI_drawShowNextLoc() {
  WI_slamBackground();

  // C: WI_drawAnimatedBack(); — commercial: no animated background.

  // C: if (gamemode != commercial) { epsd > 2 -> drawEL + return; splat the
  // taken cities / secret level; draw the flashing ptr on wbs->next }
  // C: non-commercial branch not ported.

  // draws which level you are entering..
  // C: if ( (gamemode != commercial) || wbs->next != 30) WI_drawEL ();
  if (wbs.next != 30) WI_drawEL();
}

// port of wi_stuff.c WI_drawNoState (wi_stuff.c:810): the NoState screen is
// the ShowNextLoc screen with the arrow forced on.
function WI_drawNoState() {
  snl_pointeron = true;
  WI_drawShowNextLoc();
}

// port of wi_stuff.c WI_initStats (wi_stuff.c:1318): single-player stats.
function WI_initStats() {
  state = StatCount;
  acceleratestage = 0;
  sp_state = 1;
  cnt_kills[0] = cnt_items[0] = cnt_secret[0] = -1;
  cnt_time = cnt_par = -1;
  cnt_pause = TICRATE;

  // C: WI_initAnimatedBack(); — commercial has no animated background
  // (M16h skips WI_initAnimatedBack / WI_updateAnimatedBack /
  // WI_drawAnimatedBack).
}

// port of wi_stuff.c WI_updateStats (wi_stuff.c:1332): advance the stat
// counters one tic.
export function WI_updateStats() {
  // C: WI_updateAnimatedBack(); — commercial: no animated background (M16h).

  if (acceleratestage && sp_state !== 10) {
    acceleratestage = 0;
    cnt_kills[0] = ((plrs[me].skills * 100) / wbs.maxkills) | 0;
    cnt_items[0] = ((plrs[me].sitems * 100) / wbs.maxitems) | 0;
    cnt_secret[0] = ((plrs[me].ssecret * 100) / wbs.maxsecret) | 0;
    cnt_time = (plrs[me].stime / TICRATE) | 0;
    cnt_par = (wbs.partime / TICRATE) | 0;
    S_StartSound(0, sfx_barexp);
    sp_state = 10;
  }

  if (sp_state === 2) {
    cnt_kills[0] += 2;

    if (!(bcnt & 3)) S_StartSound(0, sfx_pistol);

    const target = ((plrs[me].skills * 100) / wbs.maxkills) | 0;
    if (cnt_kills[0] >= target) {
      cnt_kills[0] = target;
      S_StartSound(0, sfx_barexp);
      sp_state++;
    }
  } else if (sp_state === 4) {
    cnt_items[0] += 2;

    if (!(bcnt & 3)) S_StartSound(0, sfx_pistol);

    const target = ((plrs[me].sitems * 100) / wbs.maxitems) | 0;
    if (cnt_items[0] >= target) {
      cnt_items[0] = target;
      S_StartSound(0, sfx_barexp);
      sp_state++;
    }
  } else if (sp_state === 6) {
    cnt_secret[0] += 2;

    if (!(bcnt & 3)) S_StartSound(0, sfx_pistol);

    const target = ((plrs[me].ssecret * 100) / wbs.maxsecret) | 0;
    if (cnt_secret[0] >= target) {
      cnt_secret[0] = target;
      S_StartSound(0, sfx_barexp);
      sp_state++;
    }
  } else if (sp_state === 8) {
    if (!(bcnt & 3)) S_StartSound(0, sfx_pistol);

    cnt_time += 3;
    const stime = (plrs[me].stime / TICRATE) | 0;
    if (cnt_time >= stime) cnt_time = stime;

    cnt_par += 3;
    const ptime = (wbs.partime / TICRATE) | 0;
    if (cnt_par >= ptime) {
      cnt_par = ptime;

      if (cnt_time >= stime) {
        S_StartSound(0, sfx_barexp);
        sp_state++;
      }
    }
  } else if (sp_state === 10) {
    if (acceleratestage) {
      S_StartSound(0, sfx_sgcock);

      // C: if (gamemode == commercial) WI_initNoState();
      //    else WI_initShowNextLoc();
      // C: non-commercial branch not ported.
      WI_initNoState();
    }
  } else if (sp_state & 1) {
    if (--cnt_pause === 0) {
      sp_state++;
      cnt_pause = TICRATE;
    }
  }
}

// port of wi_stuff.c WI_drawStats (wi_stuff.c:1443): draw the single-player
// stats screen.
function WI_drawStats() {
  // line height
  let lh;

  lh = ((3 * patchHeader(num[0]).height) / 2) | 0;

  WI_slamBackground();

  // C: WI_drawAnimatedBack(); — commercial: no animated background (M16h).

  WI_drawLF();

  V_DrawPatch(SP_STATSX, SP_STATSY, FB, kills);
  WI_drawPercent(SCREENWIDTH - SP_STATSX, SP_STATSY, cnt_kills[0]);

  V_DrawPatch(SP_STATSX, SP_STATSY + lh, FB, items);
  WI_drawPercent(SCREENWIDTH - SP_STATSX, SP_STATSY + lh, cnt_items[0]);

  V_DrawPatch(SP_STATSX, SP_STATSY + 2 * lh, FB, sp_secret);
  WI_drawPercent(SCREENWIDTH - SP_STATSX, SP_STATSY + 2 * lh, cnt_secret[0]);

  V_DrawPatch(SP_TIMEX, SP_TIMEY, FB, time);
  WI_drawTime(((SCREENWIDTH / 2) | 0) - SP_TIMEX, SP_TIMEY, cnt_time);

  if (wbs.epsd < 3) {
    // C: commercial is always epsd 0 (< 3), so the par row is always drawn.
    V_DrawPatch(((SCREENWIDTH / 2) | 0) + SP_TIMEX, SP_TIMEY, FB, par);
    WI_drawTime(SCREENWIDTH - SP_TIMEX, SP_TIMEY, cnt_par);
  }
}

// port of wi_stuff.c WI_checkForAccelerate (wi_stuff.c:1483): check for
// button presses to skip the stat delays.
function WI_checkForAccelerate() {
  let i;
  let player;

  // check for button presses to skip delays
  // C: for (i=0, player = players; i<MAXPLAYERS; i++, player++) — the JS port
  // indexes players[] instead of walking a pointer.
  for (i = 0; i < MAXPLAYERS; i++) {
    player = players[i];
    if (playeringame[i]) {
      if (player.cmd.buttons & BT_ATTACK) {
        if (!player.attackdown) acceleratestage = 1;
        player.attackdown = true;
      } else player.attackdown = false;
      if (player.cmd.buttons & BT_USE) {
        if (!player.usedown) acceleratestage = 1;
        player.usedown = true;
      } else player.usedown = false;
    }
  }
}

// test-only getter (M16g, brief/19): the stat counters for
// game/tests/m16.test.mjs.
export function WI_getCounts() {
  return {
    cnt_kills,
    cnt_items,
    cnt_secret,
    cnt_time,
    cnt_par,
    cnt_pause,
    sp_state,
    acceleratestage,
  };
}

// port of wi_stuff.c WI_initVariables (wi_stuff.c:1796)
function WI_initVariables(wbstartstruct) {
  wbs = wbstartstruct;
  // C: #ifdef RANGECHECKING RNGCHECK(...) — not ported (RANGECHECKING off).

  acceleratestage = 0;
  cnt = bcnt = 0;
  firstrefresh = 1;
  me = wbstartstruct.pnum;
  plrs = wbstartstruct.plyr;

  if (!wbstartstruct.maxkills) wbstartstruct.maxkills = 1;
  if (!wbstartstruct.maxitems) wbstartstruct.maxitems = 1;
  if (!wbstartstruct.maxsecret) wbstartstruct.maxsecret = 1;

  // C: if (gamemode != retail) if (wbs->epsd > 2) wbs->epsd -= 3;
  // Doom II commercial: epsd is always 0, so the retail episode remap never
  // fires. C: non-commercial branch not ported.
}

// port of wi_stuff.c WI_Start (wi_stuff.c:1838): begin the intermission.
export function WI_Start(wbstartstruct) {
  WI_initVariables(wbstartstruct);
  WI_loadData();

  // C: if (deathmatch) WI_initDeathmatchStats();
  //    else if (netgame) WI_initNetgameStats();
  //    else WI_initStats();
  // No netgame, no deathmatch in this port.
  WI_initStats();
}

// port of wi_stuff.c WI_Ticker (wi_stuff.c:1503): one intermission tic.
export function WI_Ticker() {
  // counter for general background animation
  bcnt++;

  if (bcnt == 1) {
    // intermission music
    // C: if ( gamemode == commercial ) S_ChangeMusic (mus_dm2int, true);
    //    else S_ChangeMusic (mus_inter, true);
    // C: non-commercial branch not ported.
    S_ChangeMusic(mus_dm2int, true);
  }

  WI_checkForAccelerate();

  switch (state) {
    case StatCount:
      // C: if (deathmatch) WI_updateDeathmatchStats ();
      //    else if (netgame) WI_updateNetgameStats ();
      //    else
      // No netgame, no deathmatch in this port.
      WI_updateStats();
      break;

    case ShowNextLoc:
      WI_updateShowNextLoc();
      break;

    case NoState:
      WI_updateNoState();
      break;
  }
}

// port of wi_stuff.c WI_Drawer (wi_stuff.c:1772): draw the intermission.
export function WI_Drawer() {
  switch (state) {
    case StatCount:
      // C: if (deathmatch) WI_drawDeathmatchStats ();
      //    else if (netgame) WI_drawNetgameStats ();
      //    else
      // No netgame, no deathmatch in this port.
      WI_drawStats();
      break;

    case ShowNextLoc:
      WI_drawShowNextLoc();
      break;

    case NoState:
      WI_drawNoState();
      break;
  }
}

// port of wi_stuff.c WI_Responder: menu-style event handler.
// TODO M16h: port the real responder (accelerate keys are handled in
// WI_checkForAccelerate, M16g; the C responder only handles the mouse).
export function WI_Responder(ev) {
  return false;
}

// port of wi_stuff.c WI_End (wi_stuff.c:724): leave the intermission.
export function WI_End() {
  // C: void WI_unloadData (void); WI_unloadData (); — WI_unloadData purges
  // the cached patches (bg, percent, num[], ...) with Z_ChangeTag /
  // Z_Purge; z_zone is not ported (R12), so there is nothing to free and the
  // patches stay cached.
}